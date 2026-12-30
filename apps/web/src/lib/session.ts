import type { UserRole } from "@repairflow/contracts";
import { api } from "./api";

// Only to send a signed-out visitor back to their own Shop's login page.
const KEY = "repairflow.shop";

/** Where a User lands after signing in: a Customer in the Portal, staff in their own pages. */
export const homePath = (role: UserRole) =>
  role === "CUSTOMER" ? "/portal" : "/work-orders";

export const rememberShop = (slug: string) => localStorage.setItem(KEY, slug);

export const loginPath = () => {
  const slug = localStorage.getItem(KEY);
  return slug ? `/s/${slug}/login` : "/";
};

/**
 * Ends the session and goes to `loginPage`. The access token lasts ten minutes and a
 * Suspended Shop gets no new one, so the refresh token is then what ends the session.
 */
export async function logOut(loginPage: string) {
  await api("POST", "/api/auth/logout")
    .catch(() => api("POST", "/api/auth/refresh/revoke"))
    .catch(() => {});
  // A full load, so nothing from this session stays in memory.
  window.location.assign(loginPage);
}
