import { invoke } from "@tauri-apps/api/core";
import { isDesktop } from "./platform";
import { dbRun } from "./localDb";

/**
 * Sales kept on this terminal until the server has them.
 * Desktop app: SQLite file. Web: IndexedDB.
 */
export type SaleStatus = "pending" | "failed" | "synced" | "cancelled";

export interface OfflineTransaction {
  id: number;
  payload: string;
  status: SaleStatus;
  created_at: string;
  synced_at: string | null;
  error_msg: string | null;
}

type StoredSale = OfflineTransaction & { client_ref: string };

/** Save a sale. Saving the same clientRef again keeps the first copy. */
export async function saveOfflineTransaction(
  clientRef: string,
  payload: unknown,
): Promise<number> {
  const json = JSON.stringify(payload);
  if (isDesktop) {
    return invoke<number>("save_sale", { clientRef, payload: json });
  }
  const sale: Omit<StoredSale, "id"> = {
    client_ref: clientRef,
    payload: json,
    status: "pending",
    created_at: new Date().toISOString(),
    synced_at: null,
    error_msg: null,
  };
  return (await dbRun("sales", "readwrite", (s) => s.add(sale))) as number;
}

/** Every sale the server does not have yet, oldest first. */
export async function getUnsentTransactions(): Promise<OfflineTransaction[]> {
  if (isDesktop) return invoke("get_unsent_sales");
  const all = await dbRun<StoredSale[]>("sales", "readonly", (s) => s.getAll());
  return all.filter((s) => s.status === "pending" || s.status === "failed");
}

export async function setTransactionStatus(
  id: number,
  status: SaleStatus,
  error: string | null = null,
): Promise<void> {
  if (isDesktop) return invoke("set_sale_status", { id, status, error });
  const sale = await dbRun<StoredSale | undefined>("sales", "readonly", (s) =>
    s.get(id),
  );
  if (!sale) return;
  await dbRun("sales", "readwrite", (s) =>
    s.put({
      ...sale,
      status,
      error_msg: error,
      synced_at: status === "synced" ? new Date().toISOString() : null,
    }),
  );
}
