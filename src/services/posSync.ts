/**
 * Keeps the POS working with or without a connection.
 *
 * Products: the last catalog stays on this terminal. It is refreshed when the
 * server says something changed (WebSocket), every minute, when the connection
 * returns, and with the Refresh button.
 *
 * Sales: every sale is written to this terminal first, then sent. Each has its
 * own id (clientRef), so sending it again never records it twice.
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

const POLL_MS = 60_000;
const RETRY_FAILED_MS = 10 * 60_000;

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

interface PosState {
  catalog: Catalog | null;
  online: boolean | null; // null until the first answer
  checkedAt: number | null;
  refreshing: boolean;
  catalogError: string | null;
  unsent: UnsentSale[];
}

let state: PosState = {
  catalog: null,
  online: null,
  checkedAt: null,
  refreshing: false,
  catalogError: null,
  unsent: [],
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

/** Sends one stored sale. Throws when there is no usable connection. */
async function sendStored(row: OfflineTransaction): Promise<void> {
  try {
    await store
      .dispatch(
        transactionApi.endpoints.syncOfflineTransaction.initiate(
          parsePayload(row) as SalePayload,
        ),
      )
      .unwrap();
    await setTransactionStatus(row.id, "synced");
  } catch (err) {
    if (isConnectionError(err) || (err as ApiError)?.status === 401) throw err;
    await setTransactionStatus(row.id, "failed", errorText(err));
  }
}

async function doSync(everything: boolean): Promise<void> {
  const rows = await loadUnsent();
  // An older API has no protection against duplicates, and also no
  // get_catalog. Without a catalog answer nothing is sent.
  if (rows.length === 0 || !state.online) return;
  const retryFailed =
    everything || Date.now() - lastFailedRetry > RETRY_FAILED_MS;
  if (retryFailed) lastFailedRetry = Date.now();
  try {
    for (const row of rows) {
      const ref = parsePayload(row).clientRef;
      if (!ref || sending.has(ref)) continue;
      if (row.status === "failed" && !retryFailed) continue;
      await sendStored(row);
    }
  } catch (err) {
    if (isConnectionError(err)) set({ online: false });
  } finally {
    await loadUnsent();
  }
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
    .finally(() => (syncJob = null));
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
        if (refused) {
          if (id !== null) {
            await setTransactionStatus(id, "cancelled", errorText(err));
          }
          if (invoice) {
            await giveBackInvoice(branchId, invoice).catch(console.error);
          }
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

  if (branch !== branchId) set({ catalog: null, online: null });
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
    }
    await loadUnsent().catch(console.error);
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
