/**
 * Keeps the POS working with or without a connection.
 *
 * Products: the last catalog stays on this terminal. It is refreshed when the
 * server says something changed (WebSocket), every minute, when the connection
 * returns, and with the Refresh button.
 *
 * Sales: every sale is written to this terminal first, then sent. Each has its
 * own id (clientRef), so sending it again never records it twice.
 *
 * Cash fund, breaks and End of Day wait in the same line (shiftEvents), so the
 * server gets a day that was offline in the order it happened.
 */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { store } from "@/store";
import {
  categorizeProduct,
  transactionApi,
  type PosCatalog,
  type SalePayload,
} from "@/store/api/Transaction";
import { formatCurrency } from "@/function/reusables/reuseables";
import type { CategorizedProduct, ProductCategory } from "@/types/transaction";
import type { BranchDiscount } from "@/store/api/Discounts";
import { stockApi, type StockLeft } from "@/store/api/Stock";
import { takeFrom } from "./stockLeft";
import { currentCashierId } from "@/utils/cashierSession";
import { kvGet, kvSet } from "./localDb";
import {
  deviceId,
  giveBackInvoice,
  registerTerminal,
  takeInvoice,
} from "./invoiceNumber";
import {
  getUnsentTransactions,
  saveOfflineTransaction,
  setTransactionStatus,
  type OfflineTransaction,
} from "./offlineTransactionService";
import {
  loadShiftEvents,
  refuseShiftEvent,
  removeShiftEvent,
  saveShiftEvent,
  type ShiftEvent,
} from "./shiftEvents";
import {
  addShiftSale,
  refreshShift,
  updateShiftSale,
  type SaleFigures,
} from "./shiftReport";

const POLL_MS = 60_000;
const RETRY_FAILED_MS = 10 * 60_000;
const SEND_WAIT_MS = 12_000; // then the cashier goes on, it is saved anyway

export interface CatalogProduct extends CategorizedProduct {
  barcode: string | null;
  branchCategory: number | null;
  vatable: boolean;
}

export interface Catalog {
  branchId: number;
  version: string;
  updatedAt: number;
  products: CatalogProduct[];
  categories: ProductCategory[];
  discounts: BranchDiscount[];
}

export interface UnsentSale {
  id: number;
  soldAt: string;
  total: number;
  invoice: string;
  error: string | null;
  /** Saved by the old version of the app. May already be on the server. */
  needsReview: boolean;
}

export type UnsentEvent = Pick<
  ShiftEvent,
  "ref" | "kind" | "at" | "cashierName" | "error"
>;

interface PosState {
  catalog: Catalog | null;
  online: boolean | null; // null until the first answer
  checkedAt: number | null;
  refreshing: boolean;
  catalogError: string | null;
  unsent: UnsentSale[];
  unsentEvents: UnsentEvent[];
  /** Only products that are counted in this branch */
  stock: StockLeft;
}

let state: PosState = {
  catalog: null,
  online: null,
  checkedAt: null,
  refreshing: false,
  catalogError: null,
  unsent: [],
  unsentEvents: [],
  stock: {},
};
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function set(patch: Partial<PosState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

/** Re-renders only when the selected part changes. */
export function usePos<T>(select: (s: PosState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

// ─── Errors ───

interface ApiError {
  status?: number | string;
  data?: { message?: string; detail?: string };
  error?: string;
}

/** No usable answer: the server may or may not have received the request. */
export function isConnectionError(err: unknown): boolean {
  const status = (err as ApiError)?.status;
  return (
    status === "FETCH_ERROR" ||
    status === "TIMEOUT_ERROR" ||
    [408, 429, 502, 503, 504].includes(status as number)
  );
}

function errorText(err: unknown): string {
  const e = err as ApiError;
  return (
    e?.data?.message ||
    e?.data?.detail ||
    (typeof e?.status === "number" ? `Server error ${e.status}` : "") ||
    e?.error ||
    String((err as Error)?.message ?? err)
  );
}

// ─── Products ───

const catalogKey = (branchId: number) => `catalog:${branchId}`;
let branch = 0;
let refreshJob: Promise<boolean> | null = null;
let refreshAgain = false;

function toCatalog(
  branchId: number,
  version: string,
  data: PosCatalog,
): Catalog {
  return {
    branchId,
    version,
    updatedAt: Date.now(),
    products: data.products.map((p) => ({
      ...categorizeProduct(p),
      barcode: p.barcode,
      branchCategory: p.category,
      vatable: p.vatable !== false, // older servers do not send it
    })),
    categories: data.categories,
    discounts: data.discounts,
  };
}

function announceChanges(before: Catalog, after: Catalog) {
  const old = new Map(before.products.map((p) => [p.branch_prod_id, p]));
  const prices = after.products.filter((p) => {
    const o = old.get(p.branch_prod_id);
    return o && o.basePrice !== p.basePrice;
  });
  if (prices.length === 0) {
    toast.info("Products updated", { duration: 4000 });
    return;
  }
  const lines = prices
    .slice(0, 3)
    .map(
      (p) =>
        `${p.prod_name}: ${formatCurrency(old.get(p.branch_prod_id)!.basePrice)} → ${formatCurrency(p.basePrice)}`,
    );
  if (prices.length > 3) lines.push(`and ${prices.length - 3} more`);
  toast.info(
    prices.length === 1 ? "1 price updated" : `${prices.length} prices updated`,
    {
      description: `${lines.join(", ")}. Items already in the order keep their price.`,
      duration: 10000,
    },
  );
}

async function doRefresh(branchId: number): Promise<boolean> {
  set({ refreshing: true });
  try {
    const known = state.catalog?.branchId === branchId ? state.catalog : null;
    const res = await store
      .dispatch(
        transactionApi.endpoints.getCatalog.initiate(
          { branchId, version: known?.version },
          { forceRefetch: true, subscribe: false },
        ),
      )
      .unwrap();
    if (branchId !== branch) return false;

    if (res.changed && res.data) {
      const next = toCatalog(branchId, res.version, res.data);
      // Keep it for the next offline start. The screen updates either way.
      await kvSet(catalogKey(branchId), next).catch((e) =>
        console.error("Catalog could not be saved on this device:", e),
      );
      set({ catalog: next });
      if (known) announceChanges(known, next);
    }
    set({ online: true, checkedAt: Date.now(), catalogError: null });
    return true;
  } catch (err) {
    if (branchId === branch) {
      set({
        online: isConnectionError(err) ? false : state.online,
        catalogError: isConnectionError(err)
          ? "No connection to the server"
          : errorText(err),
      });
    }
    return false;
  } finally {
    set({ refreshing: false });
  }
}

/** Get the newest products and prices. Resolves false when that failed. */
export function refreshCatalog(): Promise<boolean> {
  if (!branch) return Promise.resolve(false);
  if (refreshJob) {
    refreshAgain = true; // something changed while loading: check once more
    return refreshJob;
  }
  refreshJob = doRefresh(branch).finally(() => {
    refreshJob = null;
    if (refreshAgain) {
      refreshAgain = false;
      void refreshCatalog();
    }
  });
  return refreshJob;
}

// ─── Stock ───

const stockKey = (branchId: number) => `stock:${branchId}`;

async function setStock(branchId: number, stock: StockLeft) {
  if (branchId !== branch) return;
  set({ stock });
  await kvSet(stockKey(branchId), stock);
}

/** Only for warnings, so a failure keeps the numbers it has. */
async function refreshStock(branchId: number): Promise<void> {
  try {
    let stock = await store
      .dispatch(
        stockApi.endpoints.getStockLeft.initiate(branchId, {
          forceRefetch: true,
          subscribe: false,
        }),
      )
      .unwrap();
    // The server does not know about these yet
    for (const row of await getUnsentTransactions()) {
      const sale = parsePayload(row);
      if (sale.clientRef && sale.branchId === branchId && sale.items) {
        stock = takeFrom(stock, sale.items);
      }
    }
    await setStock(branchId, stock);
  } catch (err) {
    console.error("Stock could not be refreshed:", err);
  }
}

/** Same rules as the server search: product name or barcode. */
export function filterProducts(
  products: CatalogProduct[],
  category: number | null,
  search: string,
): CatalogProduct[] {
  const text = search.trim().toLowerCase();
  const inCategory = category
    ? products.filter((p) => p.branchCategory === category)
    : products;
  if (!text) return inCategory;
  const exact = inCategory.filter((p) => p.barcode?.toLowerCase() === text);
  if (exact.length > 0) return exact; // a scanned code is one product
  return inCategory.filter(
    (p) =>
      p.prod_name?.toLowerCase().includes(text) ||
      p.barcode?.toLowerCase().includes(text),
  );
}

/** The product a scanner read, in any category. */
export function findByBarcode(
  products: CatalogProduct[],
  code: string,
): CatalogProduct | undefined {
  const text = code.trim().toLowerCase();
  return products.find((p) => p.barcode?.trim().toLowerCase() === text);
}

// ─── Sales ───

const sending = new Set<string>(); // sales being sent by the checkout
let syncJob: Promise<void> | null = null;
let lastFailedRetry = 0;

/** Only for a terminal that has no invoice series yet (older server). */
const INVOICE_CHARS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function randomInvoice(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return "POS-" + Array.from(bytes, (b) => INVOICE_CHARS[b % 32]).join("");
}

const parsePayload = (t: OfflineTransaction): Partial<SalePayload> => {
  try {
    return JSON.parse(t.payload);
  } catch {
    return {};
  }
};

async function loadUnsent(): Promise<OfflineTransaction[]> {
  const rows = await getUnsentTransactions();
  set({
    unsent: rows.map((row) => {
      const p = parsePayload(row);
      return {
        id: row.id,
        soldAt: p.soldAt ?? row.created_at.replace(" ", "T"),
        total: Number(p.purchase?.grandTotal ?? 0),
        invoice: p.clientInvoice ?? "",
        error: row.error_msg,
        needsReview: !p.clientRef,
      };
    }),
  });
  return rows;
}

async function loadUnsentEvents(): Promise<ShiftEvent[]> {
  const events = await loadShiftEvents();
  set({
    unsentEvents: events.map(({ ref, kind, at, cashierName, error }) => ({
      ref,
      kind,
      at,
      cashierName,
      error,
    })),
  });
  return events;
}

/** Sends one stored sale. Throws when there is no usable connection. */
async function sendStored(row: OfflineTransaction): Promise<void> {
  const payload = parsePayload(row) as SalePayload;
  try {
    const { invoiceNum } = await store
      .dispatch(
        transactionApi.endpoints.syncOfflineTransaction.initiate({
          ...payload,
          sentAt: new Date().toISOString(),
        }),
      )
      .unwrap();
    await setTransactionStatus(row.id, "synced");
    await updateShiftSale(payload, "synced", invoiceNum).catch(console.error);
  } catch (err) {
    if (isConnectionError(err) || (err as ApiError)?.status === 401) throw err;
    await setTransactionStatus(row.id, "failed", errorText(err));
  }
}

function postEvent(e: ShiftEvent) {
  const api = transactionApi.endpoints;
  const { branchId, userId } = e;
  const body = {
    ...e.body,
    branchId,
    userId,
    clientRef: e.ref,
    at: e.at,
    sentAt: new Date().toISOString(),
  };
  switch (e.kind) {
    case "open":
      return store.dispatch(api.createCashFund.initiate(body)).unwrap();
    case "break_start":
      return store
        .dispatch(api.createTimeRecord.initiate({ ...body, types: 3 }))
        .unwrap();
    case "break_end":
      return store
        .dispatch(api.createTimeRecord.initiate({ ...body, types: 4 }))
        .unwrap();
    case "close":
      return store
        .dispatch(api.confirmEod.initiate({ ...body, cashierId: userId }))
        .unwrap();
  }
}

/** Sends one shift event. Throws when there is no usable connection. */
async function sendEvent(e: ShiftEvent): Promise<boolean> {
  try {
    const res = await postEvent(e);
    await removeShiftEvent(e.ref);
    const recorded = (res.data as { total_sales?: number } | undefined)
      ?.total_sales;
    if (
      e.printedTotal !== undefined &&
      recorded !== undefined &&
      Math.abs(recorded - e.printedTotal) >= 0.01
    ) {
      toast.warning(`End of Day of ${e.cashierName} differs`, {
        description: `The offline report says ${formatCurrency(e.printedTotal)}, the server has ${formatCurrency(recorded)}. A refund or a sale on another terminal can cause this. The sales report on the server is the right one.`,
        duration: Infinity,
        closeButton: true,
      });
    }
    return true;
  } catch (err) {
    if (isConnectionError(err) || (err as ApiError)?.status === 401) throw err;
    await refuseShiftEvent(e.ref, errorText(err));
    return false;
  }
}

async function doSync(everything: boolean): Promise<void> {
  const rows = await loadUnsent();
  const events = await loadUnsentEvents();
  // An older API has no protection against duplicates, and also no
  // get_catalog. Without a catalog answer nothing is sent.
  if ((rows.length === 0 && events.length === 0) || !state.online) return;
  const retryFailed =
    everything || Date.now() - lastFailedRetry > RETRY_FAILED_MS;
  if (retryFailed) lastFailedRetry = Date.now();
  // In the order it happened: a sale belongs on the report before its End of
  // Day, and a cash fund comes before the End of Day of that shift.
  const line = [
    ...rows.map((row) => ({ at: parsePayload(row).soldAt ?? "", row })),
    ...events.map((event) => ({ at: event.at, event })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const notOpened = new Set<number>(); // the server refused the cash fund
  try {
    for (const next of line) {
      if ("row" in next) {
        const ref = parsePayload(next.row).clientRef;
        if (!ref) continue;
        if (sending.has(ref)) break; // the checkout is still busy with it
        if (next.row.status === "failed" && !retryFailed) continue;
        await sendStored(next.row);
        continue;
      }
      const { event } = next;
      if (notOpened.has(event.userId)) continue;
      const sent =
        event.error && !retryFailed ? false : await sendEvent(event);
      if (!sent && event.kind === "open") notOpened.add(event.userId);
    }
  } catch (err) {
    if (isConnectionError(err)) set({ online: false });
  } finally {
    await loadUnsent();
    await loadUnsentEvents();
  }
}

/** Keep a shift event on this terminal, to be sent. */
export async function queueShiftEvent(event: ShiftEvent): Promise<void> {
  await saveShiftEvent(event);
  await loadUnsentEvents();
}

/**
 * Try to send a queued event now. Resolves with the reason when the server
 * refused it, and with null when it was sent or waits for a connection.
 */
export async function sendShiftEvent(ref: string): Promise<string | null> {
  const mine = async () => (await loadShiftEvents()).find((e) => e.ref === ref);
  const send = async () => {
    await syncSales();
    // A sync that was already running did not have it yet
    const e = await mine();
    if (e && !e.error && state.online) await syncSales();
  };
  await Promise.race([
    send(),
    new Promise((resolve) => setTimeout(resolve, SEND_WAIT_MS)),
  ]);
  return (await mine())?.error ?? null;
}

/**
 * Sales of this version the server does not have, read fresh from the disk.
 * waiting: need a connection. refused: the server gave a reason not to take
 * them. Those stay on this terminal and are tried again.
 */
export async function unsentSales() {
  const rows = (await loadUnsent()).filter((r) => parsePayload(r).clientRef);
  const refused = rows.filter((r) => r.status === "failed");
  return {
    waiting: rows.length - refused.length,
    refused: state.unsent.filter((s) => refused.some((r) => r.id === s.id)),
  };
}

/** Send the sales waiting on this terminal. */
export function syncSales(everything = false): Promise<void> {
  syncJob ??= doSync(everything)
    .catch((e) => console.error("Sales sync failed:", e))
    .finally(() => {
      syncJob = null;
      // Not part of the job: End of Day waits for it, and not for this
      if (state.online && branch) void refreshStock(branch);
    });
  return syncJob;
}

/**
 * Send one sale saved by the old version of the app, after someone checked
 * that it is not in the sales report yet.
 */
export async function sendReviewedSale(id: number): Promise<void> {
  const row = (await getUnsentTransactions()).find((r) => r.id === id);
  if (!row) return;
  const device = await deviceId();
  const payload = {
    ...parsePayload(row),
    clientRef: `old-${device}-${id}`,
    soldAt: new Date(row.created_at.replace(" ", "T")).toISOString(),
  };
  try {
    await sendStored({ ...row, payload: JSON.stringify(payload) });
  } finally {
    await loadUnsent();
  }
}

export async function dismissReviewedSale(id: number): Promise<void> {
  await setTransactionStatus(id, "cancelled", "Already recorded");
  await loadUnsent();
}

export interface SaleResult {
  invoiceNum: string;
  orderNum: string;
  offline: boolean;
}

/**
 * Record a sale. Resolves once it is safe: on the server, or on this
 * terminal's disk. Rejects with a readable message when it is neither.
 */
export async function recordSale(
  sale: Pick<SalePayload, "purchase" | "items">,
  figures: SaleFigures,
): Promise<SaleResult> {
  const clientRef = crypto.randomUUID();
  const soldAt = new Date().toISOString();
  const branchId = branch;
  const invoice = await takeInvoice(branchId).catch((err) => {
    console.error("No invoice number on this device:", err);
    return null;
  });
  const payload: SalePayload = {
    ...sale,
    clientRef,
    clientInvoice: invoice ?? randomInvoice(),
    soldAt,
    branchId,
  };
  sending.add(clientRef);
  try {
    let id: number | null = null;
    let saveError: unknown = null;
    try {
      id = await saveOfflineTransaction(clientRef, payload);
    } catch (err) {
      saveError = err;
      console.error("Sale could not be saved on this device:", err);
    }

    await addShiftSale(payload, figures).catch(console.error);
    const before = state.stock;
    await setStock(branchId, takeFrom(before, payload.items)).catch(
      console.error,
    );

    // Known to be offline: do not make the customer wait for a timeout.
    if (state.online !== false || id === null) {
      try {
        const res = await store
          .dispatch(
            transactionApi.endpoints.createCashierTransaction.initiate(payload),
          )
          .unwrap();
        if (id !== null) {
          await setTransactionStatus(id, "synced").catch(console.error);
        }
        await updateShiftSale(payload, "synced", res.invoiceNum).catch(
          console.error,
        );
        // Ingredients are shared, so other products can be low now too
        void refreshStock(branchId);
        return {
          invoiceNum: res.invoiceNum || payload.clientInvoice!,
          orderNum: res.orderNum || "",
          offline: false,
        };
      } catch (err) {
        const status = (err as ApiError)?.status;
        const refused =
          typeof status === "number" &&
          status >= 400 &&
          status < 500 &&
          status !== 401 &&
          !isConnectionError(err);
        if (refused || id === null) {
          await updateShiftSale(payload, "cancelled").catch(console.error);
        }
        if (refused) {
          if (id !== null) {
            await setTransactionStatus(id, "cancelled", errorText(err));
          }
          if (invoice) {
            await giveBackInvoice(branchId, invoice).catch(console.error);
          }
          await setStock(branchId, before).catch(console.error);
          throw new Error(errorText(err));
        }
        if (id === null) {
          throw new Error(
            `The sale was not saved: ${errorText(err)}. This device could not store it either (${errorText(saveError)}).`,
          );
        }
        if (isConnectionError(err)) set({ online: false });
      }
    }
    return {
      invoiceNum: payload.clientInvoice!,
      orderNum: "",
      offline: true,
    };
  } finally {
    sending.delete(clientRef);
    void loadUnsent().catch(console.error);
  }
}

// ─── Running ───

function socketUrl(): string | null {
  const url = import.meta.env.VITE_WS_URL as string | undefined;
  return url ? url.replace(/\/ws\/.*$/, "").replace(/\/$/, "") + "/ws/catalog/" : null;
}

/** Start syncing for a branch. Returns the function that stops it. */
export function startPosSync(branchId: number): () => void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let changed: ReturnType<typeof setTimeout> | undefined;
  let wait = 3000;

  if (branch !== branchId) set({ catalog: null, online: null, stock: {} });
  branch = branchId;

  const cycle = async () => {
    if (stopped) return;
    await refreshCatalog();
    if (!stopped && state.online) {
      await registerTerminal(branchId).catch((err) =>
        console.error("No invoice series from the server:", err),
      );
    }
    if (!stopped) await syncSales();
    const cashier = currentCashierId();
    if (!stopped && state.online && cashier) {
      await refreshShift(branchId, cashier).catch((err) =>
        console.error("No shift summary from the server:", err),
      );
    }
  };

  const connect = () => {
    const url = socketUrl();
    if (stopped || !url) return;
    socket = new WebSocket(url);
    socket.onopen = () => {
      wait = 3000;
      void cycle(); // catch up on anything missed while disconnected
    };
    socket.onmessage = (e) => {
      let msg: { event?: string; branch_id?: number | null };
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.event !== "catalog_changed") return;
      if (msg.branch_id && msg.branch_id !== branchId) return;
      // One update sends many messages, and many terminals hear them:
      // wait until it is quiet and spread the requests out a little.
      clearTimeout(changed);
      changed = setTimeout(cycle, 800 + Math.random() * 1200);
    };
    socket.onclose = () => {
      if (stopped) return;
      reconnect = setTimeout(connect, wait);
      wait = Math.min(wait * 2, 60_000);
    };
  };

  const onOnline = () => void cycle();
  const onOffline = () => set({ online: false });
  const onVisible = () => {
    if (document.visibilityState === "visible") void cycle();
  };

  void (async () => {
    if (!state.catalog) {
      const saved = await kvGet<Catalog>(catalogKey(branchId)).catch(
        () => undefined,
      );
      if (!stopped && saved && !state.catalog) set({ catalog: saved });
      const stock = await kvGet<StockLeft>(stockKey(branchId)).catch(
        () => undefined,
      );
      if (!stopped && stock) set({ stock });
    }
    await loadUnsent().catch(console.error);
    await loadUnsentEvents().catch(console.error);
    await cycle();
    connect();
  })();
  void navigator.storage?.persist?.();

  const poll = setInterval(cycle, POLL_MS);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    stopped = true;
    clearInterval(poll);
    clearTimeout(reconnect);
    clearTimeout(changed);
    socket?.close();
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
