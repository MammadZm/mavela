const KEY = "shop_admin_token";

export const AUTH_CHANGE_EVENT = "mavela:auth-change";

const notifyAuthChange = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
};

export const getToken = (): string | null =>
  typeof window === "undefined" ? null : localStorage.getItem(KEY);

export const setToken = (token: string) => {
  localStorage.setItem(KEY, token);
  notifyAuthChange();
};

export const clearToken = () => {
  localStorage.removeItem(KEY);
  notifyAuthChange();
};
