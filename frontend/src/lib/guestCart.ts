import { addCartItem, CART_UPDATED_EVENT, errMsg } from "./api";
import { getToken } from "./auth";

const KEY = "mavela_guest_cart";
const REPORT_KEY = "mavela_merge_report";
const MAX_QTY = 99;

export interface GuestCartItem {
  product_id: string;
  variant_id: string | null;
  quantity: number;
  title: string;
  image_url: string | null;
  unit_price: number;
  variant_label: string | null;
}

export interface MergeReport {
  added: number;
  failed: { title: string; message: string }[];
}

const isItem = (x: unknown): x is GuestCartItem => {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.product_id === "string" &&
    typeof o.quantity === "number" &&
    o.quantity >= 1 &&
    typeof o.title === "string" &&
    typeof o.unit_price === "number"
  );
};

const notify = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
};

export function getGuestCart(): GuestCartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}

function save(items: GuestCartItem[]) {
  try {
    if (items.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* حافظه مرورگر پر یا غیرفعال است */
  }
  notify();
}

export function guestCartCount(): number {
  return getGuestCart().reduce((sum, item) => sum + item.quantity, 0);
}

const same = (a: GuestCartItem, productId: string, variantId: string | null) =>
  a.product_id === productId && (a.variant_id ?? null) === (variantId ?? null);

export function addGuestItem(item: GuestCartItem) {
  const items = getGuestCart();
  const existing = items.find((x) => same(x, item.product_id, item.variant_id));
  if (existing) {
    existing.quantity = Math.min(MAX_QTY, existing.quantity + item.quantity);
    existing.unit_price = item.unit_price;
    existing.title = item.title;
    existing.image_url = item.image_url;
    existing.variant_label = item.variant_label;
  } else {
    items.push({ ...item, quantity: Math.min(MAX_QTY, Math.max(1, item.quantity)) });
  }
  save(items);
}

export function updateGuestItem(productId: string, variantId: string | null, quantity: number) {
  const items = getGuestCart();
  const target = items.find((x) => same(x, productId, variantId));
  if (!target) return;
  target.quantity = Math.min(MAX_QTY, Math.max(1, quantity));
  save(items);
}

export function removeGuestItem(productId: string, variantId: string | null) {
  save(getGuestCart().filter((x) => !same(x, productId, variantId)));
}

export function clearGuestCart() {
  save([]);
}

let merging: Promise<MergeReport> | null = null;

/** انتقال سبد مهمان به سبد حساب کاربر. هر قلم پس از پردازش از حافظه حذف می‌شود. */
export function mergeGuestCart(): Promise<MergeReport> {
  if (merging) return merging;
  merging = (async () => {
    const report: MergeReport = { added: 0, failed: [] };
    if (!getToken()) return report;
    for (const item of getGuestCart()) {
      try {
        await addCartItem({
          product_id: item.product_id,
          variant_id: item.variant_id,
          quantity: item.quantity,
        });
        report.added += 1;
      } catch (e) {
        report.failed.push({
          title: item.title,
          message: errMsg(e),
        });
      }
      removeGuestItem(item.product_id, item.variant_id);
    }
    return report;
  })().finally(() => {
    merging = null;
  });
  return merging;
}

export function takeMergeReport(): MergeReport | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(REPORT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(REPORT_KEY);
    return JSON.parse(raw) as MergeReport;
  } catch {
    return null;
  }
}

/** بعد از ورود یا ثبت‌نام صدا زده می‌شود؛ مسیر مقصد را برمی‌گرداند. */
export async function finishAuth(): Promise<string> {
  const report = await mergeGuestCart();
  const touched = report.added > 0 || report.failed.length > 0;
  if (touched) {
    try {
      sessionStorage.setItem(REPORT_KEY, JSON.stringify(report));
    } catch {
      /* ignore */
    }
  }
  const next = new URLSearchParams(window.location.search).get("next");
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) return next;
  return touched ? "/cart" : "/account";
}
