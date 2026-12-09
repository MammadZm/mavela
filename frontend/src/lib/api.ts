import { clearToken, getToken } from "./auth";
import type {
  Cart,
  CheckoutPayload,
  OrderDetail,
  OrderSummary,
  PlacedOrder,
  ProductVariant,
  ShippingCity,
  ShippingQuote,
} from "./types";

const BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message : "خطای نامشخص";

function extractMessage(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) => (d as { msg?: string })?.msg)
      .filter(Boolean)
      .join("؛ ");
    if (msgs) return msgs;
  }
  return status >= 500 ? "خطای داخلی سرور" : "درخواست ناموفق بود";
}

interface Options {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | null | undefined>;
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const q = qs.toString();
  const url = `${BASE}${path}${q ? `?${q}` : ""}`;

  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError("ارتباط با سرور برقرار نشد", 0);
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && token) {
      clearToken();
      if (window.location.pathname.startsWith("/admin") && window.location.pathname !== "/admin/login") {
        window.location.href = "/admin/login";
      } else if (window.location.pathname.startsWith("/account") && window.location.pathname !== "/account/login" && window.location.pathname !== "/account/register") {
        window.location.href = "/account/login";
      } else if (window.location.pathname.startsWith("/checkout") || window.location.pathname.startsWith("/orders")) {
        // نشست مشتری حین خرید منقضی شده؛ بعد از ورود به همین صفحه برمی‌گردد
        window.location.href = `/account/login?next=${encodeURIComponent(window.location.pathname)}`;
      }
    }
    throw new ApiError(extractMessage(data, res.status), res.status);
  }
  return data as T;
}


export async function uploadProductImage(
  productId: string,
  file: File
): Promise<ProductImageUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(
      `${BASE}/products/${encodeURIComponent(productId)}/image`,
      {
        method: "POST",
        headers,
        body: formData,
      }
    );
  } catch {
    throw new ApiError("ارتباط با سرور برقرار نشد", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && token) {
      clearToken();
      if (window.location.pathname.startsWith("/admin") && window.location.pathname !== "/admin/login") {
        window.location.href = "/admin/login";
      } else if (window.location.pathname.startsWith("/account") && window.location.pathname !== "/account/login" && window.location.pathname !== "/account/register") {
        window.location.href = "/account/login";
      }
    }
    throw new ApiError(extractMessage(data, res.status), res.status);
  }

  return data as ProductImageUploadResponse;
}

export interface ProductImageUploadResponse {
  image_url: string;
}


export async function uploadProductVariantImage(
  productId: string,
  variantId: string,
  file: File
): Promise<ProductVariant> {
  const formData = new FormData();
  formData.append("file", file);

  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(
      `${BASE}/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/image`,
      {
        method: "POST",
        headers,
        body: formData,
      }
    );
  } catch {
    throw new ApiError("ارتباط با سرور برقرار نشد", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && token) {
      clearToken();
      if (window.location.pathname.startsWith("/admin") && window.location.pathname !== "/admin/login") {
        window.location.href = "/admin/login";
      } else if (window.location.pathname.startsWith("/account") && window.location.pathname !== "/account/login" && window.location.pathname !== "/account/register") {
        window.location.href = "/account/login";
      }
    }
    throw new ApiError(extractMessage(data, res.status), res.status);
  }

  return data as ProductVariant;
}

/* Product multi-image galleries */

export interface ProductGalleryImage {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  image_url: string;
  sort_order: number;
  created_at: string;
}

async function uploadGalleryImage(
  path: string,
  file: File
): Promise<ProductGalleryImage> {
  const formData = new FormData();
  formData.append("file", file);

  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers,
      body: formData,
    });
  } catch {
    throw new ApiError("ارتباط با سرور برقرار نشد", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && token) {
      clearToken();
      if (window.location.pathname.startsWith("/admin") && window.location.pathname !== "/admin/login") {
        window.location.href = "/admin/login";
      } else if (window.location.pathname.startsWith("/account") && window.location.pathname !== "/account/login" && window.location.pathname !== "/account/register") {
        window.location.href = "/account/login";
      }
    }
    throw new ApiError(extractMessage(data, res.status), res.status);
  }

  return data as ProductGalleryImage;
}

export async function getProductGallery(
  productId: string
): Promise<ProductGalleryImage[]> {
  return api<ProductGalleryImage[]>(
    `/products/${encodeURIComponent(productId)}/images`
  );
}

export async function uploadProductGalleryImage(
  productId: string,
  file: File
): Promise<ProductGalleryImage> {
  return uploadGalleryImage(
    `/products/${encodeURIComponent(productId)}/images`,
    file
  );
}

export async function reorderProductGallery(
  productId: string,
  imageIds: string[]
): Promise<ProductGalleryImage[]> {
  return api<ProductGalleryImage[]>(
    `/products/${encodeURIComponent(productId)}/images/order`,
    { method: "PUT", body: { image_ids: imageIds } }
  );
}

export async function deleteProductGalleryImage(
  productId: string,
  imageId: string
): Promise<void> {
  return api<void>(
    `/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
    { method: "DELETE" }
  );
}

export async function getVariantGallery(
  productId: string,
  variantId: string
): Promise<ProductGalleryImage[]> {
  return api<ProductGalleryImage[]>(
    `/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/images`
  );
}

export async function uploadVariantGalleryImage(
  productId: string,
  variantId: string,
  file: File
): Promise<ProductGalleryImage> {
  return uploadGalleryImage(
    `/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/images`,
    file
  );
}

export async function reorderVariantGallery(
  productId: string,
  variantId: string,
  imageIds: string[]
): Promise<ProductGalleryImage[]> {
  return api<ProductGalleryImage[]>(
    `/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/images/order`,
    { method: "PUT", body: { image_ids: imageIds } }
  );
}

export async function deleteVariantGalleryImage(
  productId: string,
  variantId: string,
  imageId: string
): Promise<void> {
  return api<void>(
    `/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/images/${encodeURIComponent(imageId)}`,
    { method: "DELETE" }
  );
}


export const CART_UPDATED_EVENT = "mavela:cart-updated";

export async function getCart(): Promise<Cart> {
  return api<Cart>("/cart/");
}

export async function addCartItem(payload: {
  product_id: string;
  variant_id?: string | null;
  quantity: number;
}): Promise<Cart> {
  const cart = await api<Cart>("/cart/items", { method: "POST", body: payload });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  return cart;
}

export async function updateCartItem(itemId: string, quantity: number): Promise<Cart> {
  const cart = await api<Cart>(`/cart/items/${encodeURIComponent(itemId)}`, {
    method: "PUT",
    body: { quantity },
  });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  return cart;
}

export async function removeCartItem(itemId: string): Promise<Cart> {
  const cart = await api<Cart>(`/cart/items/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
  });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  return cart;
}

export async function applyCartDiscount(code: string): Promise<Cart> {
  const cart = await api<Cart>("/cart/apply-discount", { method: "POST", body: { code } });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  return cart;
}

export async function removeCartDiscount(): Promise<Cart> {
  const cart = await api<Cart>("/cart/discount", { method: "DELETE" });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  return cart;
}


/* ---------- Checkout / سفارش / پرداخت کارت‌به‌کارت ---------- */

export async function searchShippingCities(keyword: string): Promise<ShippingCity[]> {
  return api<ShippingCity[]>("/shipping/cities", { query: { keyword } });
}

export async function quoteShipping(toCityId: number): Promise<ShippingQuote> {
  return api<ShippingQuote>("/shipping/quote", { method: "POST", body: { to_city_id: toCityId } });
}

export async function placeOrder(payload: CheckoutPayload): Promise<PlacedOrder> {
  const order = await api<PlacedOrder>("/cart/checkout", { method: "POST", body: payload });
  // سبد خالی شده است؛ شمارنده‌ی هدر باید به‌روز شود
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  return order;
}

export async function getOrder(orderId: string): Promise<OrderDetail> {
  return api<OrderDetail>(`/orders/${encodeURIComponent(orderId)}`);
}

export async function listMyOrders(): Promise<OrderSummary[]> {
  return api<OrderSummary[]>("/orders/");
}

/** آپلود تصویر رسید؛ آدرس فایل ذخیره‌شده را برمی‌گرداند. */
export async function uploadReceiptImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);

  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${BASE}/payments/card/receipt-upload`, { method: "POST", headers, body: formData });
  } catch {
    throw new ApiError("ارتباط با سرور برقرار نشد", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) throw new ApiError(extractMessage(data, res.status), res.status);
  return (data as { receipt_image_url: string }).receipt_image_url;
}

export async function submitCardPayment(payload: {
  order_id: string;
  receipt_image_url: string;
  tracking_code?: string | null;
  source_card_last4?: string | null;
}): Promise<void> {
  await api("/payments/card/submit", { method: "POST", body: payload });
}


export async function cancelMyOrder(orderId: string): Promise<OrderDetail> {
  return api<OrderDetail>(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
}

/**
 * تصویر رسید فقط با توکن (مالک یا ادمین) قابل دریافت است؛ پس با fetch می‌گیریم
 * و به‌صورت blob URL برمی‌گردانیم. آدرس ذخیره‌شده‌ی /media/receipts/x به API نگاشت می‌شود.
 */
export async function fetchReceiptBlobUrl(storedUrl: string): Promise<string> {
  const m = /^\/media\/receipts\/([0-9a-f]{32}_[0-9a-f]{32}\.webp)$/.exec(storedUrl);
  if (!m) throw new ApiError("آدرس رسید نامعتبر است", 400);

  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${BASE}/payments/card/receipts/${m[1]}`, { headers });
  } catch {
    throw new ApiError("ارتباط با سرور برقرار نشد", 0);
  }
  if (!res.ok) throw new ApiError(res.status === 404 ? "تصویر رسید یافت نشد" : "دریافت رسید ناموفق بود", res.status);
  return URL.createObjectURL(await res.blob());
}
