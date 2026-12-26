/**
 * Invoice numbers in sequence, also without a connection.
 *
 * Each terminal has its own series in a branch: 12-03-000045 is sale 45 of
 * terminal 3 in branch 12. The server gives the terminal its number once.
 * After that the terminal counts by itself, so two terminals never use the
 * same number.
 */
import { store } from "@/store";
import { transactionApi } from "@/store/api/Transaction";
import { kvGet, kvUpdate } from "./localDb";

interface Series {
  prefix: string;
  last: number;
}

const seriesKey = (branchId: number) => `invoices:${branchId}`;
let registered = 0; // branch the server answered for since the start

/** This installed app or browser. Never changes. */
export const deviceId = () =>
  kvUpdate<string>("deviceId", (old) => old ?? crypto.randomUUID());

/** Ask for the series of this terminal, once after each start. */
export async function registerTerminal(branchId: number): Promise<void> {
  if (!branchId || registered === branchId) return;
  const { prefix, last } = await store
    .dispatch(
      transactionApi.endpoints.registerDevice.initiate({
        branchId,
        deviceId: await deviceId(),
      }),
    )
    .unwrap();
  // The highest wins: sales made offline are not on the server yet
  await kvUpdate<Series>(seriesKey(branchId), (old) => ({
    prefix,
    last: Math.max(last, old?.prefix === prefix ? old.last : 0),
  }));
  registered = branchId;
}

/** The next number, or null when this terminal has no series yet. */
export async function takeInvoice(branchId: number): Promise<string | null> {
  const key = seriesKey(branchId);
  if (!(await kvGet<Series>(key))) return null;
  const { prefix, last } = await kvUpdate<Series>(key, (old) => ({
    ...old!,
    last: old!.last + 1,
  }));
  return prefix + String(last).padStart(6, "0");
}

/** The sale was refused: use its number for the next one, without a gap. */
export async function giveBackInvoice(
  branchId: number,
  invoice: string,
): Promise<void> {
  const key = seriesKey(branchId);
  if (!(await kvGet<Series>(key))) return;
  await kvUpdate<Series>(key, (old) =>
    old!.prefix + String(old!.last).padStart(6, "0") === invoice
      ? { ...old!, last: old!.last - 1 }
      : old!,
  );
}
