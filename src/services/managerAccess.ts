/**
 * A terminal is signed in as Branch Manager while cashiers use it. The admin
 * pages open only after a manager entered their PIN: the server then gives a
 * token, which it also wants with every change. Kept for this window only.
 */
import { useSyncExternalStore } from "react";

const KEY = "manager_token";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((run) => run());

export const managerToken = () => sessionStorage.getItem(KEY);

export const saveManagerToken = (token: string) => {
  sessionStorage.setItem(KEY, token);
  changed();
};

export const clearManagerToken = () => {
  localStorage.removeItem("manager_session");
  if (!managerToken()) return;
  sessionStorage.removeItem(KEY);
  changed();
};

export const useManagerToken = () =>
  useSyncExternalStore((run) => {
    listeners.add(run);
    return () => listeners.delete(run);
  }, managerToken);
