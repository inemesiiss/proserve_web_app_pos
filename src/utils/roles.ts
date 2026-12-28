/** The same numbers as in core/access.py of the API */
export const CASHIER = 1;
export const MANAGER = 2;
export const CLIENT_ADMIN = 3;
export const SUPER_ADMIN = 4;
export const AREA_MANAGER = 5;

export const currentRole = () => Number(localStorage.getItem("role"));

/** Logins a terminal can have: a cashier may be using it */
export const isTerminalLogin = (role = currentRole()) =>
  role !== CLIENT_ADMIN && role !== SUPER_ADMIN && role !== AREA_MANAGER;

export const homePage = (role = currentRole()) =>
  isTerminalLogin(role) ? "/food/main" : "/bm/dashboard";
