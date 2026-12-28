import { fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { logout } from "../auth/authSlice";
import { clearManagerToken, managerToken } from "@/services/managerAccess";
import {
  sessionExpiryManager,
  parseTokenExpiryError,
} from "@/utils/sessionExpiry";

const baseUrl = `${import.meta.env.VITE_API_DOMAIN}/api`;

const baseQuery = fetchBaseQuery({
  baseUrl,
  credentials: "include",
  prepareHeaders: (headers) => {
    const token = managerToken();
    if (token) headers.set("X-Manager-Token", token);
    return headers;
  },
});

// Refresh token lock variables (outside the function to share across calls)
let isRefreshing = false;
let refreshPromise: Promise<any> | null = null;

export const baseQueryWithReauth: BaseQueryFn<any, unknown, unknown> = async (
  args,
  api,
  extraOptions
) => {
  let result = await baseQuery(args, api, extraOptions);

  // If the request failed with 401 Unauthorized
  if (result.error && result.error.status === 401) {
    // Don't try to refresh during login
    if (args.url === "/user/login/") {
      return result;
    }

    // Lock logic: only one refresh request allowed at a time
    if (!isRefreshing) {
      isRefreshing = true;

      refreshPromise = Promise.resolve(
        baseQuery(
          { url: "/user/refresh-token/", method: "POST" },
          api,
          extraOptions
        )
      ).finally(() => {
        isRefreshing = false;
      });
    }

    const refreshResult = await refreshPromise;

    if (
      refreshResult?.error &&
      refreshResult.error.status !== 401 &&
      refreshResult.error.status !== 403
    ) {
      // The connection dropped or the server is restarting. That is not an
      // expired session, so do not sign the cashier out.
      return refreshResult;
    }

    if (refreshResult?.error) {
      // Notify user about session expiration before logging out
      const errorMessage = parseTokenExpiryError(refreshResult.error);
      sessionExpiryManager.notifyExpiry(errorMessage);

      api.dispatch(logout());
      return refreshResult;
    }

    // Optional: wait to ensure cookie/token is ready
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Retry the original request
    result = await baseQuery(args, api, extraOptions);
  }

  // Many forms ignore errors, so say it here when something is not allowed
  if (result.error?.status === 403) {
    const data = result.error.data as
      | { message?: string; code?: string }
      | undefined;
    // The PIN is too long ago, or the manager was deactivated
    if (data?.code === "manager_pin") clearManagerToken();
    toast.error(data?.message || "You do not have access to this.", {
      id: "no-access",
    });
  }

  return result;
};

/**
 * For the admin forms, which show nothing themselves when a request fails.
 */
export const adminBaseQuery: BaseQueryFn<any, unknown, unknown> = async (
  args,
  api,
  extraOptions,
) => {
  const result = await baseQueryWithReauth(args, api, extraOptions);
  const error = result.error as
    | { status?: number | string; data?: { message?: string } }
    | undefined;
  if (
    error &&
    api.type === "mutation" &&
    api.endpoint !== "activateAccount" && // has its own message
    error.status !== 401 &&
    error.status !== 403
  ) {
    toast.error(
      typeof error.status === "number"
        ? error.data?.message ||
            "This could not be saved. Check the fields and try again."
        : "No answer from the server. Check the connection, then look in the list whether it was saved.",
      { id: "not-saved" },
    );
  }
  return result;
};
