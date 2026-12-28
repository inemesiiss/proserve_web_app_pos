// Cashier session management utility
// Handles localStorage storage with 15-minute inactivity timeout

const CASHIER_ID_KEY = "cashierId";
const CASHIER_NAME_KEY = "cashierFullname";
const CASHIER_LAST_ACTIVITY_KEY = "cashierLastActivity";
const CASHIER_HAS_LOGIN_KEY = "cashierHasLogin";
const BREAK_KEY = "posBreak:"; // + cashier id
const LONGEST_BREAK_MS = 12 * 60 * 60 * 1000; // the server uses the same
const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes in milliseconds

export interface CashierSession {
  cashierId: number;
  cashierFullname: string;
  hasLogin?: boolean;
}

// Save cashier session to localStorage
export const saveCashierSession = (session: CashierSession): void => {
  try {
    localStorage.setItem(CASHIER_ID_KEY, session.cashierId.toString());
    localStorage.setItem(CASHIER_NAME_KEY, session.cashierFullname);
    localStorage.setItem(CASHIER_LAST_ACTIVITY_KEY, Date.now().toString());

    // Save hasLogin status
    if (session.hasLogin !== undefined) {
      localStorage.setItem(CASHIER_HAS_LOGIN_KEY, session.hasLogin.toString());
    }
  } catch (error) {
    console.error("Error saving cashier session:", error);
  }
};

/**
 * A break that was not ended yet. Kept for each cashier, so it survives the
 * 15 minutes of inactivity, a restart, and another cashier using the terminal.
 */
export interface CashierBreak {
  /** Id this terminal gave it, or null when it was started elsewhere */
  ref: string | null;
  /** Id on the server, when that is known */
  id: number | null;
  startedAt: string;
  until: string;
  cashierName: string;
}

export const saveCashierBreak = (userId: number, value: CashierBreak): void =>
  localStorage.setItem(BREAK_KEY + userId, JSON.stringify(value));

export const clearCashierBreak = (userId: number): void =>
  localStorage.removeItem(BREAK_KEY + userId);

export const cashierBreak = (userId: number): CashierBreak | null => {
  try {
    const saved = localStorage.getItem(BREAK_KEY + userId);
    const value: CashierBreak | null = saved ? JSON.parse(saved) : null;
    if (!value) return null;
    const age = Date.now() - new Date(value.startedAt).getTime();
    return age < LONGEST_BREAK_MS ? value : null;
  } catch {
    return null;
  }
};

/** Everyone who is on a break from this terminal */
export const breaksHere = (): CashierBreak[] =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith(BREAK_KEY))
    .map((key) => cashierBreak(Number(key.slice(BREAK_KEY.length))))
    .filter((b) => b !== null);

/** The signed-in cashier, also when the session is about to expire */
export const currentCashierId = (): number | null =>
  Number(localStorage.getItem(CASHIER_ID_KEY)) || null;

/** The break of the signed-in cashier, also when it takes too long */
export const currentBreak = (): CashierBreak | null => {
  const userId = currentCashierId();
  return userId ? cashierBreak(userId) : null;
};

export const breakTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

// Check if cashier has already logged in today (hasLogin = true means cash fund already set)
export const getHasLogin = (): boolean => {
  try {
    const hasLogin = localStorage.getItem(CASHIER_HAS_LOGIN_KEY);
    return hasLogin === "true";
  } catch (error) {
    console.error("Error getting hasLogin status:", error);
    return false;
  }
};

// Set hasLogin status
export const setHasLogin = (value: boolean): void => {
  try {
    localStorage.setItem(CASHIER_HAS_LOGIN_KEY, value.toString());
  } catch (error) {
    console.error("Error setting hasLogin status:", error);
  }
};

// Update last activity timestamp
export const updateCashierActivity = (): void => {
  try {
    const cashierId = localStorage.getItem(CASHIER_ID_KEY);
    if (cashierId) {
      localStorage.setItem(CASHIER_LAST_ACTIVITY_KEY, Date.now().toString());
    }
  } catch (error) {
    console.error("Error updating cashier activity:", error);
  }
};

// Check if session is expired based on inactivity
export const isSessionExpired = (): boolean => {
  try {
    const lastActivity = localStorage.getItem(CASHIER_LAST_ACTIVITY_KEY);
    if (!lastActivity) return true;

    const lastActivityTime = parseInt(lastActivity, 10);
    const currentTime = Date.now();
    return currentTime - lastActivityTime > SESSION_TIMEOUT_MS;
  } catch (error) {
    console.error("Error checking session expiry:", error);
    return true;
  }
};

// Get current cashier session if valid
export const getCashierSession = (): CashierSession | null => {
  try {
    // Check if session is expired
    if (isSessionExpired()) {
      clearCashierSession();
      return null;
    }

    const cashierId = localStorage.getItem(CASHIER_ID_KEY);
    const cashierFullname = localStorage.getItem(CASHIER_NAME_KEY);

    if (!cashierId || !cashierFullname) {
      return null;
    }

    return {
      cashierId: parseInt(cashierId, 10),
      cashierFullname,
    };
  } catch (error) {
    console.error("Error getting cashier session:", error);
    return null;
  }
};

// Clear cashier session from localStorage
export const clearCashierSession = (): void => {
  try {
    localStorage.removeItem(CASHIER_ID_KEY);
    localStorage.removeItem(CASHIER_NAME_KEY);
    localStorage.removeItem(CASHIER_LAST_ACTIVITY_KEY);
    localStorage.removeItem(CASHIER_HAS_LOGIN_KEY);
  } catch (error) {
    console.error("Error clearing cashier session:", error);
  }
};

// Get remaining session time in milliseconds
export const getSessionRemainingTime = (): number => {
  try {
    const lastActivity = localStorage.getItem(CASHIER_LAST_ACTIVITY_KEY);
    if (!lastActivity) return 0;

    const lastActivityTime = parseInt(lastActivity, 10);
    const currentTime = Date.now();
    const elapsed = currentTime - lastActivityTime;
    const remaining = SESSION_TIMEOUT_MS - elapsed;

    return remaining > 0 ? remaining : 0;
  } catch (error) {
    console.error("Error getting remaining session time:", error);
    return 0;
  }
};
