import { clearToken, getToken } from "./auth";
import type { ProductVariant } from "./types";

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
