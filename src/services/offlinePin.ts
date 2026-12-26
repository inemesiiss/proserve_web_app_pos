/**
 * Lets a cashier or manager whose PIN was recently accepted on this terminal
 * use it again while the server cannot be reached. Only a salted hash of the PIN is kept.
 */
import type { UserOption, VerifiedUser } from "@/store/api/User";
import { kvGet, kvSet } from "./localDb";

const VALID_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_WRONG = 5;
const LONGEST_SHIFT_MS = 16 * 60 * 60 * 1000;

interface SavedPin {
  salt: Uint8Array<ArrayBuffer>;
  hash: string;
  savedAt: number;
  wrong: number;
  user: VerifiedUser;
  shiftDay: string; // day hasLogin belongs to
  shiftAt?: number; // the same as a time, for a shift over midnight
}

const pinKey = (branchId: number, userId: number) =>
  `pin:${branchId}:${userId}`;
const today = () => new Date().toLocaleDateString("en-CA");

async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 310_000 },
    key,
    256,
  );
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

export async function rememberPin(
  branchId: number,
  userId: number,
  pin: string,
  user: VerifiedUser,
) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saved: SavedPin = {
    salt,
    hash: await hashPin(pin, salt),
    savedAt: Date.now(),
    wrong: 0,
    user,
    shiftDay: today(),
    shiftAt: Date.now(),
  };
  await kvSet(pinKey(branchId, userId), saved);
}

/** Throws an Error with a message for the cashier when it is not allowed. */
export async function verifyPinOffline(
  branchId: number,
  userId: number,
  pin: string,
): Promise<VerifiedUser> {
  const key = pinKey(branchId, userId);
  const saved = await kvGet<SavedPin>(key);
  if (!saved || Date.now() - saved.savedAt > VALID_MS) {
    throw new Error(
      "No connection. This PIN must be used online on this terminal first.",
    );
  }
  if (saved.wrong >= MAX_WRONG) {
    throw new Error("Too many wrong PINs. Connect to the internet to sign in.");
  }
  if ((await hashPin(pin, saved.salt)) !== saved.hash) {
    await kvSet(key, { ...saved, wrong: saved.wrong + 1 });
    throw new Error("Incorrect PIN");
  }
  await kvSet(key, { ...saved, wrong: 0 });
  return {
    ...saved.user,
    hasLogin:
      saved.user.hasLogin &&
      (saved.shiftDay === today() ||
        Date.now() - (saved.shiftAt ?? 0) < LONGEST_SHIFT_MS),
  };
}

/** Keep the offline copy right after a shift opens or closes. */
export async function rememberShift(
  branchId: number,
  userId: number,
  hasLogin: boolean,
) {
  const key = pinKey(branchId, userId);
  const saved = await kvGet<SavedPin>(key);
  if (saved) {
    await kvSet(key, {
      ...saved,
      user: { ...saved.user, hasLogin },
      shiftDay: today(),
      shiftAt: Date.now(),
    });
  }
}

/** People to choose from on the PIN screen while there is no connection */
type PinRole = "cashiers" | "managers";
const usersKey = (role: PinRole, branchId: number) => `${role}:${branchId}`;
export const savePinUsers = (
  role: PinRole,
  branchId: number,
  users: UserOption[],
) => kvSet(usersKey(role, branchId), users);
export const loadPinUsers = async (role: PinRole, branchId: number) =>
  (await kvGet<UserOption[]>(usersKey(role, branchId))) ?? [];
