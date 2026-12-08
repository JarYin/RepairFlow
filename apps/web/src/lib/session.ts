// Only to send a signed-out visitor back to their own Shop's login page.
const KEY = "repairflow.shop";

export const rememberShop = (slug: string) => localStorage.setItem(KEY, slug);

export const loginPath = () => {
  const slug = localStorage.getItem(KEY);
  return slug ? `/s/${slug}/login` : "/";
};
