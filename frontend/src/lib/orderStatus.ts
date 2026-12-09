import type { OrderStatus } from "./types";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "در سبد خرید",
  awaiting_payment: "در انتظار پرداخت",
  paid: "پرداخت‌شده",
  processing: "در حال آماده‌سازی",
  shipped: "ارسال‌شده",
  delivered: "تحویل‌شده",
  cancelled: "لغوشده",
};

export const ORDER_STATUS_TONE: Record<OrderStatus, string> = {
  pending: "bg-gray-100 text-gray-700",
  awaiting_payment: "bg-amber-100 text-amber-800",
  paid: "bg-green-100 text-green-800",
  processing: "bg-blue-100 text-blue-800",
  shipped: "bg-blue-100 text-blue-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-red-100 text-red-700",
};

/** حروف عربی صفحه‌کلید (ي، ك) را به فارسی تبدیل می‌کند تا جستجوی شهر درست کار کند. */
export const normalizeFa = (s: string): string =>
  s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ").replace(/\s+/g, " ").trim();

/** نوع Badge در پنل ادمین برای هر وضعیت سفارش */
export const STATUS_BADGE: Record<OrderStatus, string> = {
  pending: "neutral",
  awaiting_payment: "warning",
  paid: "success",
  processing: "primary",
  shipped: "primary",
  delivered: "success",
  cancelled: "danger",
};

export const EVENT_LABEL: Record<string, string> = {
  created: "ثبت سفارش",
  receipt_submitted: "ارسال رسید توسط مشتری",
  payment_approved: "تأیید پرداخت",
  payment_rejected: "رد رسید پرداخت",
  expired: "انقضای مهلت ارسال رسید",
  cancelled_by_customer: "انصراف مشتری",
  status_changed: "تغییر وضعیت",
  note_updated: "ویرایش یادداشت مدیر",
};
