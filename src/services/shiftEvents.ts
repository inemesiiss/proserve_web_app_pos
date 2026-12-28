/**
 * Cash fund, breaks and End of Day, kept on this terminal until the server
 * has them. posSync sends them in the order they happened, between the sales.
 * Each has its own id (ref), so sending one again never records it twice.
 */
import { kvGet, kvUpdate } from "./localDb";

export type ShiftEventKind = "open" | "break_start" | "break_end" | "close";

export interface ShiftEvent {
  ref: string;
  kind: ShiftEventKind;
  /** When it happened, by the clock of this terminal */
  at: string;
  branchId: number;
  userId: number;
  cashierName: string;
  body: Record<string, unknown>;
  /** Total sales on a report that was printed offline */
  printedTotal?: number;
  /** Why the server did not take it */
  error: string | null;
}

const KEY = "shiftEvents";

export const loadShiftEvents = async () =>
  (await kvGet<ShiftEvent[]>(KEY)) ?? [];

/** Resolves once it is really on the disk. */
export async function saveShiftEvent(event: ShiftEvent): Promise<void> {
  await kvUpdate<ShiftEvent[]>(KEY, (old = []) =>
    old.some((e) => e.ref === event.ref) ? old : [...old, event],
  );
}

export async function removeShiftEvent(ref: string): Promise<void> {
  await kvUpdate<ShiftEvent[]>(KEY, (old = []) =>
    old.filter((e) => e.ref !== ref),
  );
}

export async function refuseShiftEvent(
  ref: string,
  error: string,
): Promise<void> {
  await kvUpdate<ShiftEvent[]>(KEY, (old = []) =>
    old.map((e) => (e.ref === ref ? { ...e, error } : e)),
  );
}

export const userShiftEvents = async (branchId: number, userId: number) =>
  (await loadShiftEvents()).filter(
    (e) => e.branchId === branchId && e.userId === userId,
  );
