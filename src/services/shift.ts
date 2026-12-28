/**
 * What a cashier does in a shift besides selling: cash fund, breaks and End
 * of Day. Everything is written to this terminal first, so it works the same
 * with and without a connection.
 */
import type { CashFundData } from "@/components/food/components/cashier/CashFundModal";
import type { VerifiedUser } from "@/store/api/User";
import {
  cashierBreak,
  clearCashierBreak,
  saveCashierBreak,
  setHasLogin,
} from "@/utils/cashierSession";
import { rememberShift } from "./offlinePin";
import { queueShiftEvent, sendShiftEvent } from "./posSync";
import { removeShiftEvent, userShiftEvents } from "./shiftEvents";
import { closeLocalShift, openLocalShift } from "./shiftReport";

interface Cashier {
  branchId: number;
  userId: number;
  cashierName: string;
}

/** Tell every open part of the screen that a break started or ended. */
export const breakChanged = () =>
  window.dispatchEvent(new Event("breakStatusChanged"));

/**
 * After a PIN was accepted: what happened on this terminal and is not on the
 * server yet is newer than what the server said.
 */
export async function withLocalShift(
  branchId: number,
  user: VerifiedUser,
  fromServer: boolean,
): Promise<VerifiedUser> {
  const events = await userShiftEvents(branchId, user.userId);
  const last = events.filter((e) => e.kind === "open" || e.kind === "close");
  const hasLogin = last.length
    ? last[last.length - 1].kind === "open"
    : user.hasLogin;
  if (hasLogin !== user.hasLogin) {
    await rememberShift(branchId, user.userId, hasLogin);
  }

  const breakWaiting = events.some((e) => e.kind !== "open");
  if (fromServer && !breakWaiting) {
    const here = cashierBreak(user.userId);
    if (user.breakUntil) {
      saveCashierBreak(user.userId, {
        ref: here?.ref ?? null,
        id: user.breakId,
        until: user.breakUntil,
        startedAt: here?.startedAt ?? new Date().toISOString(),
        cashierName: user.fullName,
      });
    } else {
      clearCashierBreak(user.userId);
    }
  }
  return { ...user, hasLogin };
}

/** Open a shift. Rejects with a readable message when it is not possible. */
export async function startShift(
  who: Cashier,
  fund: CashFundData,
): Promise<{ offline: boolean }> {
  const ref = crypto.randomUUID();
  await openLocalShift(who.branchId, who.userId, ref, fund.totalAmount);
  await queueShiftEvent({
    ...who,
    ref,
    kind: "open",
    at: new Date().toISOString(),
    body: { ...fund.denominations, img: fund.photoData },
    error: null,
  });
  const refused = await sendShiftEvent(ref);
  if (refused) {
    await removeShiftEvent(ref);
    await closeLocalShift(who.branchId, who.userId);
    throw new Error(refused);
  }
  setHasLogin(true);
  await rememberShift(who.branchId, who.userId, true);
  const waiting = await userShiftEvents(who.branchId, who.userId);
  return { offline: waiting.some((e) => e.ref === ref) };
}

export async function startBreak(who: Cashier, minutes: number, img: string) {
  if (cashierBreak(who.userId)) return; // a double tap is one break
  const ref = crypto.randomUUID();
  const now = new Date();
  await queueShiftEvent({
    ...who,
    ref,
    kind: "break_start",
    at: now.toISOString(),
    body: { bHours: minutes, img: img || undefined },
    error: null,
  });
  saveCashierBreak(who.userId, {
    ref,
    id: null,
    startedAt: now.toISOString(),
    until: new Date(now.getTime() + minutes * 60_000).toISOString(),
    cashierName: who.cashierName,
  });
  breakChanged();
  void sendShiftEvent(ref);
}

export async function endBreak(who: Cashier, img: string) {
  const current = cashierBreak(who.userId);
  if (!current) return breakChanged();
  const ref = crypto.randomUUID();
  await queueShiftEvent({
    ...who,
    ref,
    kind: "break_end",
    at: new Date().toISOString(),
    body: {
      breakRef: current.ref ?? undefined,
      breakId: current.id ?? undefined,
      img: img || undefined,
    },
    error: null,
  });
  clearCashierBreak(who.userId);
  breakChanged();
  void sendShiftEvent(ref);
}

/** End the shift on this terminal. The server gets it with the next sync. */
export async function endShiftOffline(
  who: Cashier,
  ref: string,
  at: string,
  printedTotal: number,
) {
  await queueShiftEvent({
    ...who,
    ref,
    kind: "close",
    at,
    body: {},
    printedTotal,
    error: null,
  });
  await shiftEnded(who);
  void sendShiftEvent(ref);
}

/** Forget the shift here: the next one starts with a new cash fund. */
export async function shiftEnded({ branchId, userId }: Cashier) {
  setHasLogin(false);
  clearCashierBreak(userId);
  await rememberShift(branchId, userId, false);
  await closeLocalShift(branchId, userId);
}
