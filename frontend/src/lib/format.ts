export const CURRENCY = "تومان";

const FA = "۰۱۲۳۴۵۶۷۸۹";
const AR = "٠١٢٣٤٥٦٧٨٩";

/** تبدیل ارقام لاتین به فارسی */
export const faDigits = (s: string | number): string =>
  String(s).replace(/\d/g, (d) => FA[Number(d)]);

/** تبدیل ارقام فارسی و عربی به لاتین */
export function toEnDigits(s: string): string {
  return s
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
}

/** تبدیل ورودی کاربر (با ارقام فارسی و جداکننده) به عدد؛ در صورت نامعتبر بودن null */
export function parseNumber(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  const cleaned = toEnDigits(input)
    .replace(/[,٬،\s]/g, "")
    .replace(/٫/g, ".");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** عدد با جداکننده هزارگان و ارقام فارسی، مثلاً ۱٬۲۵۰٬۰۰۰ */
export function formatNumber(
  value: string | number | null | undefined,
  fractionDigits = 0
): string {
  const n = parseNumber(value);
  if (n === null) return "—";
  const fixed = Math.abs(n).toFixed(fractionDigits);
  const [intPart, frac] = fixed.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  return faDigits(`${n < 0 ? "-" : ""}${grouped}${frac ? "٫" + frac : ""}`);
}

/** قیمت همراه با واحد (پیش‌فرض: تومان) */
export function formatPrice(
  value: string | number | null | undefined,
  unit: string = CURRENCY
): string {
  const n = parseNumber(value);
  if (n === null) return "—";
  return `${formatNumber(n)} ${unit}`;
}

/** قیمت ریالی */
export const formatRial = (value: string | number | null | undefined): string =>
  formatPrice(value, "ریال");

export const tomanToRial = (toman: number): number => toman * 10;
export const rialToToman = (rial: number): number => rial / 10;

function toDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** تاریخ شمسی، مثلاً ۱۰ آذر ۱۴۰۵ */
export function formatDate(iso: string | null | undefined): string {
  const d = toDate(iso);
  if (!d) return "—";
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "medium",
      timeZone: "Asia/Tehran",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** تاریخ و ساعت شمسی */
export function formatDateTime(iso: string | null | undefined): string {
  const d = toDate(iso);
  if (!d) return "—";
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Tehran",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

/** شماره کارت ۴تایی‌شده با ارقام فارسی */
export function formatCardNumber(value: string | null | undefined): string {
  if (!value) return "—";
  const digits = toEnDigits(value).replace(/\D/g, "");
  return faDigits(digits.replace(/(.{4})/g, "$1 ").trim());
}

/** ساخت slug از عنوان (حروف فارسی و لاتین مجاز است) */
export const slugify = (s: string): string =>
  toEnDigits(s)
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

/** تاریخ امروز در تقویم میلادی و ساعت تهران؛ برای ارسال به API */
export function todayGregorianTehran(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** مقدار تاریخ/ساعت محلی تهران را به ISO تبدیل می‌کند (بدون وابستگی به منطقه زمانی مرورگر). */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const normalized = value.length === 16 ? `${value}:00` : value;
  const d = new Date(`${normalized}+03:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** فقط آدرس‌های http/https را برای لینک امن می‌پذیرد */
export const isSafeUrl = (url: string | null | undefined): url is string =>
  !!url && /^https?:\/\//i.test(url);
