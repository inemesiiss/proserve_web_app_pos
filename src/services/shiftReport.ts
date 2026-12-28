/**
 * What this terminal knows about the open shift of a cashier, so End of Day
 * also works without a connection.
 *
 * It is the last summary of the server (base) plus the sales made here that
 * the server had not counted in it yet.
 */
import { store } from "@/store";
import {
  transactionApi,
  type ConfirmEodResponse,
  type EodDetailsResponse,
  type EodProductBreakdown,
  type PaymentMethod,
  type SalePayload,
} from "@/store/api/Transaction";
import { round2 } from "@/context/food/orderTotals";
import { kvGet, kvSet, kvUpdate } from "./localDb";
import { userShiftEvents } from "./shiftEvents";

export type ShiftSummary = NonNullable<EodDetailsResponse["data"]>;
export type ClosedShift = NonNullable<ConfirmEodResponse["data"]>;

/** Amounts of a sale that are on the End of Day report */
export interface SaleFigures {
  discount: number;
  vatExempt: number;
  /** What is paid for each item that was not removed, in order */
  paid: number[];
}

interface ShiftSale extends Omit<SaleFigures, "paid"> {
  ref: string;
  at: string;
  invoice: string;
  total: number;
  method: PaymentMethod;
  items: EodProductBreakdown[];
  synced: boolean;
}

interface LocalShift {
  /** Null when only sales are known, until the server answers */
  fund: number | null;
  trackingNum: string;
  base: ShiftSummary | null;
  baseAt: number;
  sales: ShiftSale[];
}

const REFRESH_MS = 5 * 60_000;
const shiftKey = (branchId: number, userId: number) =>
  `shift:${branchId}:${userId}`;
const nothing = (): LocalShift => ({
  fund: null,
  trackingNum: "",
  base: null,
  baseAt: 0,
  sales: [],
});

/** The number the server gives a shift that was opened with this ref */
export const reportNumber = (ref: string) =>
  `SR-${String(parseInt(ref.slice(0, 8), 16) % 1e8).padStart(8, "0")}`;

export const openLocalShift = (
  branchId: number,
  userId: number,
  ref: string,
  fund: number,
) =>
  kvSet(shiftKey(branchId, userId), {
    ...nothing(),
    fund,
    trackingNum: reportNumber(ref),
  } satisfies LocalShift);

export const closeLocalShift = (branchId: number, userId: number) =>
  kvSet(shiftKey(branchId, userId), null);

export async function addShiftSale(
  payload: SalePayload,
  figures: SaleFigures,
): Promise<void> {
  const live = payload.items.filter((i) => !i.is_voided);
  const sale: ShiftSale = {
    ref: payload.clientRef!,
    at: payload.soldAt!,
    invoice: payload.clientInvoice ?? "",
    total: payload.purchase.grandTotal,
    method: payload.purchase.paymentMethod ?? "cash",
    discount: figures.discount,
    vatExempt: figures.vatExempt,
    items: live.map((item, i) => ({
      branch_prod__id: item.branchProdId,
      branch_prod__prod_name: item.productName,
      total_qty: item.quantity,
      total_sales: figures.paid[i] ?? 0,
    })),
    synced: false,
  };
  await kvUpdate<LocalShift>(
    shiftKey(payload.branchId!, payload.purchase.cashierId),
    (old) => ({
      ...(old ?? nothing()),
      sales: [...(old?.sales ?? []).filter((s) => s.ref !== sale.ref), sale],
    }),
  );
}

/** The server has the sale, or refused it for good. */
export async function updateShiftSale(
  payload: Partial<SalePayload>,
  result: "synced" | "cancelled",
  invoice?: string,
): Promise<void> {
  const { branchId, clientRef } = payload;
  const userId = payload.purchase?.cashierId;
  if (!branchId || !clientRef || !userId) return;
  const key = shiftKey(branchId, userId);
  if (!(await kvGet<LocalShift | null>(key))) return;
  await kvUpdate<LocalShift | null>(key, (old) =>
    old
      ? {
          ...old,
          sales:
            result === "cancelled"
              ? old.sales.filter((s) => s.ref !== clientRef)
              : old.sales.map((s) =>
                  s.ref === clientRef
                    ? { ...s, synced: true, invoice: invoice || s.invoice }
                    : s,
                ),
        }
      : null,
  );
}

/** Keep a summary the server just made. */
async function keepBase(
  branchId: number,
  userId: number,
  data: ShiftSummary,
  counted: Set<string>,
) {
  await kvUpdate<LocalShift | null>(shiftKey(branchId, userId), (old) => {
    const invoices = new Set(data.purchases?.map((p) => p.invoice_num));
    const sales = (old?.sales ?? []).filter(
      (s) => !counted.has(s.ref) && !invoices.has(s.invoice),
    );
    if (!data.on_shift) return sales.length ? { ...nothing(), sales } : null;
    return {
      fund: data.init_cash_fund,
      trackingNum: data.tracking_num ?? "",
      base: data,
      baseAt: Date.now(),
      sales,
    };
  });
}

/** Ask the server for the summary, and keep it for when it is needed. */
export async function fetchShift(
  branchId: number,
  userId: number,
): Promise<EodDetailsResponse> {
  const key = shiftKey(branchId, userId);
  const before = await kvGet<LocalShift | null>(key);
  const counted = new Set(
    before?.sales.filter((s) => s.synced).map((s) => s.ref),
  );
  const res = await store
    .dispatch(
      transactionApi.endpoints.getEodDetails.initiate(
        { branchId, cashierId: userId },
        { forceRefetch: true, subscribe: false },
      ),
    )
    .unwrap();
  // Older servers do not send on_shift. Then there is nothing to keep.
  if (res.data?.on_shift === undefined) return res;
  // A shift that was opened or ended here is not on the server yet
  const waiting = await userShiftEvents(branchId, userId);
  if (!waiting.some((e) => e.kind === "open" || e.kind === "close")) {
    await keepBase(branchId, userId, res.data, counted);
  }
  return res;
}

/** Now and then while online, so refunds are in it too. */
export async function refreshShift(
  branchId: number,
  userId: number,
): Promise<void> {
  const saved = await kvGet<LocalShift | null>(shiftKey(branchId, userId));
  if (saved?.base && Date.now() - saved.baseAt < REFRESH_MS) return;
  await fetchShift(branchId, userId);
}

/** The End of Day figures of this terminal, or null when it has none. */
export async function localReport(
  branchId: number,
  userId: number,
): Promise<{ summary: ShiftSummary; closed: ClosedShift } | null> {
  const shift = await kvGet<LocalShift | null>(shiftKey(branchId, userId));
  if (!shift || shift.fund === null) return null;
  const { base, sales, fund } = shift;

  const of = (...methods: PaymentMethod[]) =>
    sales
      .filter((s) => methods.includes(s.method))
      .reduce((sum, s) => sum + s.total, 0);
  const cash = round2((base?.total_cash ?? 0) + of("cash"));
  const gcash = round2((base?.total_gcash ?? 0) + of("gcash"));
  const maya = round2((base?.total_maya ?? 0) + of("maya"));
  const cashless = round2(
    (base?.total_cashless_received ?? 0) + of("gcash", "maya"),
  );
  const total = round2(
    (base?.total_sales ?? 0) + of("cash", "gcash", "maya"),
  );
  const discount = round2(
    (base?.total_discount ?? 0) + sales.reduce((n, s) => n + s.discount, 0),
  );
  const refunds = base?.cash_refunds ?? 0;
  const inDrawer = round2(fund + cash - refunds);

  const products = new Map<number, EodProductBreakdown>();
  for (const p of [
    ...(base?.product_breakdown ?? []),
    ...sales.flatMap((s) => s.items),
  ]) {
    const old = products.get(p.branch_prod__id);
    products.set(p.branch_prod__id, {
      ...p,
      total_qty: Number(old?.total_qty ?? 0) + Number(p.total_qty),
      total_sales: round2(
        Number(old?.total_sales ?? 0) + Number(p.total_sales),
      ),
    });
  }
  const purchases = [
    ...(base?.purchases ?? []),
    ...sales.map((s) => ({
      id: 0,
      cashier: userId,
      grand_total: s.total.toFixed(2),
      invoice_num: s.invoice,
      vat_exempt_sales: s.vatExempt.toFixed(2),
      total_items_discount: s.discount.toFixed(2),
      total_discount: s.discount.toFixed(2),
      completed_at: s.at,
    })),
  ];

  return {
    summary: {
      init_cash_fund: fund,
      total_sales: total,
      total_discount: discount,
      total_cash_received: inDrawer,
      total_cashless_received: cashless,
      num_transactions: purchases.length,
      expected_cash: inDrawer,
      cash_refunds: refunds,
      product_breakdown: [...products.values()].sort(
        (a, b) => b.total_sales - a.total_sales,
      ),
    },
    closed: {
      sales_report_id: 0,
      tracking_num: shift.trackingNum,
      total_sales: total,
      total_cash: cash,
      total_cashless: cashless,
      total_gcash: gcash,
      total_maya: maya,
      total_discount: discount,
      net_sales: total,
      init_cash_fund: fund,
      cash_refunds: refunds,
      purchases,
    },
  };
}
