const KEY = "shop_admin_token";

export const getToken = (): string | null =>
  typeof window === "undefined" ? null : localStorage.getItem(KEY);

export const setToken = (token: string) => localStorage.setItem(KEY, token);

export const clearToken = () => localStorage.removeItem(KEY);
