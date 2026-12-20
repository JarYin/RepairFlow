import type { UserRole } from "@repairflow/contracts";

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
