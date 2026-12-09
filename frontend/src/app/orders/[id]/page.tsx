"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Header from "@/components/Header";
import ReceiptTimer from "@/components/shop/ReceiptTimer";
import OnlinePayButton from "@/components/shop/OnlinePayButton";
import { ApiError, cancelMyOrder, errMsg, getOrder, submitCardPayment, uploadReceiptImage } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { formatCardNumber, formatDateTime, formatNumber, formatPrice, toEnDigits } from "@/lib/format";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from "@/lib/orderStatus";
import type { OrderDetail } from "@/lib/types";

const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const inputCls = "w-full rounded-lg border border-brand-sand px-3 py-2 text-sm outline-none focus:border-brand-bronze";

export default function OrderPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id ?? "";
  const router = useRouter();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [last4, setLast4] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [copied, setCopied] = useState("");
  const uploaded = useRef<{ file: File; url: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getOrder(orderId);
      setOrder(data);
      setOffsetMs(Date.parse(data.server_time) - Date.now());
      setError("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (!getToken()) {
      router.replace(`/account/login?next=/orders/${orderId}`);
      return;
    }
    void load();
  }, [load, orderId, router]);

  /* ---------- وضعیت‌ها ---------- */
  const awaiting = order?.status === "awaiting_payment";
  const receiptSent = !!order?.receipt_submitted_at;
  const deadlineMs = order?.receipt_deadline_at ? Date.parse(order.receipt_deadline_at) : null;
  const canPay = awaiting && !receiptSent && deadlineMs !== null && !expired;

  // بعد از پایان مهلت منتظر لغو خودکار (worker) می‌مانیم؛ بعد از ثبت رسید منتظر تصمیم مدیر
  const pollMs = awaiting && receiptSent ? 15000 : awaiting && expired ? 4000 : 0;
  useEffect(() => {
    if (!pollMs) return;
    const timer = setInterval(() => void load(), pollMs);
    return () => clearInterval(timer);
  }, [pollMs, load]);

  const onExpire = useCallback(() => {
    setExpired(true);
    void load();
  }, [load]);

  /* ---------- انتخاب فایل ---------- */
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pickFile = (f: File | null) => {
    setFormError("");
    if (!f) {
      setFile(null);
      return;
    }
    if (!f.type.startsWith("image/")) {
      setFormError("فقط فایل تصویر (JPEG، PNG یا WebP) پذیرفته می‌شود");
      return;
    }
    if (f.size > MAX_RECEIPT_BYTES) {
      setFormError("حجم تصویر رسید نباید بیشتر از ۴ مگابایت باشد");
      return;
    }
    setFile(f);
  };

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? "" : c)), 1500);
    } catch {
      /* مرورگر اجازه‌ی کپی نداد؛ کاربر می‌تواند دستی کپی کند */
    }
  };

  const submit = async () => {
    if (!order || submitting) return;
    if (!file) {
      setFormError("تصویر رسید پرداخت را انتخاب کنید");
      return;
    }
    const last = toEnDigits(last4).trim();
    if (last && !/^\d{4}$/.test(last)) {
      setFormError("چهار رقم آخر کارت باید ۴ رقم باشد");
      return;
    }
    setSubmitting(true);
    setFormError("");
    try {
      // اگر ثبت قبلی بعد از آپلود شکست خورده، همان فایل دوباره آپلود نمی‌شود
      let url = uploaded.current && uploaded.current.file === file ? uploaded.current.url : null;
      if (!url) {
        url = await uploadReceiptImage(file);
        uploaded.current = { file, url };
      }
      await submitCardPayment({
        order_id: order.id,
        receipt_image_url: url,
        tracking_code: toEnDigits(tracking).trim() || null,
        source_card_last4: last || null,
      });
      await load();
    } catch (e) {
      setFormError(errMsg(e));
      // مهلت تمام شده یا وضعیت سفارش عوض شده: صفحه را با وضعیت واقعی تازه کن
      if (e instanceof ApiError && e.status === 409) void load();
    } finally {
      setSubmitting(false);
    }
  };

  const cancelOrder = async () => {
    if (!order || submitting) return;
    if (!window.confirm("از این سفارش انصراف می‌دهید؟ موجودی رزروشده آزاد می‌شود و این کار قابل بازگشت نیست.")) return;
    setSubmitting(true);
    setFormError("");
    try {
      const updated = await cancelMyOrder(order.id);
      setOrder(updated);
      setOffsetMs(Date.parse(updated.server_time) - Date.now());
    } catch (e) {
      setFormError(errMsg(e));
      if (e instanceof ApiError && e.status === 409) void load();
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------- نمایش ---------- */
  const wrap = (body: ReactNode) => (
    <main dir="rtl" className="min-h-screen bg-brand-cream text-brand-dark">
      <Header />
      <div className="mx-auto max-w-3xl px-4 py-8">{body}</div>
    </main>
  );

  if (loading) return wrap(<div className="rounded-2xl bg-white p-8 text-center">در حال دریافت سفارش...</div>);
  if (error && !order)
    return wrap(
      <div role="alert" className="rounded-2xl bg-red-50 p-6 text-red-700">
        <p>{error}</p>
        <Link href="/account" className="mt-3 inline-block underline">بازگشت به حساب کاربری</Link>
      </div>,
    );
  if (!order) return null;

  const rejected = order.payment?.status === "rejected";
  const paidStatuses = ["paid", "processing", "shipped", "delivered"];

  const summary = (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold">خلاصه سفارش</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {order.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">
              {i.product_title}
              {i.variant_name_snapshot ? ` (${i.variant_name_snapshot})` : ""} × {formatNumber(i.quantity)}
            </span>
            <span className="shrink-0">{formatPrice(Number(i.unit_price) * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <div className="my-3 border-t border-brand-sand" />
      <div className="space-y-1 text-sm">
        {Number(order.discount_amount) > 0 && (
          <div className="flex justify-between text-green-700"><span>تخفیف</span><span>−{formatPrice(order.discount_amount)}</span></div>
        )}
        <div className="flex justify-between"><span>مبلغ کالاها</span><span>{formatPrice(order.total_amount)}</span></div>
        <div className="flex justify-between">
          <span>هزینه ارسال{order.shipping_service_name ? ` (${order.shipping_service_name})` : ""}</span>
          <span>{formatPrice(order.shipping_cost)}</span>
        </div>
        <div className="flex justify-between pt-1 text-base font-bold"><span>مبلغ قابل پرداخت</span><span>{formatPrice(order.payable_amount)}</span></div>
      </div>
      <div className="my-3 border-t border-brand-sand" />
      <p className="text-sm leading-7 text-brand-deep">
        گیرنده: {order.recipient_name} · {order.recipient_phone}
        <br />
        {order.shipping_province}، {order.shipping_city}، {order.shipping_address}
        <br />
        کد پستی: {order.shipping_postal_code ? formatNumber(order.shipping_postal_code).replace(/٬/g, "") : "—"}
        {order.shipping_eta ? <><br />زمان تحویل تقریبی: {order.shipping_eta}</> : null}
      </p>
    </section>
  );

  const header = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">سفارش شما</h1>
        <p className="mt-1 text-xs text-brand-deep/70" dir="ltr">{order.id}</p>
      </div>
      <span className={`rounded-full px-3 py-1 text-sm font-semibold ${ORDER_STATUS_TONE[order.status]}`}>
        {ORDER_STATUS_LABEL[order.status]}
      </span>
    </div>
  );

  /* --- لغو یا منقضی --- */
  if (order.status === "cancelled")
    return wrap(
      <>
        {header}
        <div role="status" className="mb-5 rounded-2xl bg-red-50 p-5 text-red-800">
          <p className="font-bold">
            {rejected
              ? "رسید پرداخت تایید نشد و سفارش لغو شد."
              : order.cancel_reason === "انصراف مشتری"
                ? "این سفارش به درخواست شما لغو شد."
                : order.cancel_reason && order.cancel_reason !== "پایان مهلت ارسال رسید"
                  ? `سفارش لغو شد. دلیل: ${order.cancel_reason}`
                  : "مهلت ارسال رسید به پایان رسید و سفارش لغو شد."}
          </p>
          <p className="mt-2 text-sm">موجودی آزاد شد. برای خرید، لطفاً سفارش جدیدی ثبت کنید.</p>
          <Link href="/cart" className="mt-4 inline-block rounded-xl bg-brand-dark px-5 py-2 text-sm text-white">رفتن به سبد خرید</Link>
        </div>
        {summary}
      </>,
    );

  /* --- پرداخت‌شده و بعد از آن --- */
  if (paidStatuses.includes(order.status))
    return wrap(
      <>
        {header}
        <div role="status" className="mb-5 rounded-2xl bg-green-50 p-5 text-green-800">
          <p className="font-bold">پرداخت شما تایید شد. سفارش در مرحله «{ORDER_STATUS_LABEL[order.status]}» است.</p>
          {order.tracking_code && (
            <p className="mt-2 text-sm">
              کد رهگیری مرسوله: <span className="font-bold" dir="ltr">{order.tracking_code}</span>
              {order.shipped_at ? ` (ارسال: ${formatDateTime(order.shipped_at)})` : ""}
            </p>
          )}
          {order.delivered_at && <p className="mt-1 text-sm">تحویل: {formatDateTime(order.delivered_at)}</p>}
        </div>
        {summary}
      </>,
    );

  /* --- رسید ثبت شده، منتظر بررسی --- */
  if (awaiting && receiptSent)
    return wrap(
      <>
        {header}
        <div role="status" className="mb-5 rounded-2xl bg-amber-50 p-5 text-amber-900">
          <p className="font-bold">رسید شما ثبت شد و در انتظار بررسی مدیر فروشگاه است.</p>
          <p className="mt-2 text-sm">
            ثبت رسید: {formatDateTime(order.receipt_submitted_at)}. نتیجه همین‌جا و در اعلان‌های شما نمایش داده می‌شود.
          </p>
        </div>
        {summary}
      </>,
    );

  /* --- مهلت تمام شده؛ منتظر لغو خودکار --- */
  if (awaiting && (expired || deadlineMs === null))
    return wrap(
      <>
        {header}
        <div role="status" className="mb-5 rounded-2xl bg-red-50 p-5 text-red-800">
          <p className="font-bold">مهلت ارسال رسید به پایان رسید.</p>
          <p className="mt-2 text-sm">سفارش به‌زودی به‌صورت خودکار لغو می‌شود؛ در صورت نیاز سفارش جدیدی ثبت کنید.</p>
        </div>
        {summary}
      </>,
    );

  /* --- فرم پرداخت --- */
  return wrap(
    <>
      {header}
      {canPay && deadlineMs !== null && (
        <section className="mb-5 rounded-2xl bg-white p-5 shadow-sm">
          <ReceiptTimer
            deadlineMs={deadlineMs}
            offsetMs={offsetMs}
            windowMs={order.receipt_window_seconds * 1000}
            onExpire={onExpire}
          />
          <p className="mt-3 text-xs leading-6 text-brand-deep/80">
            موجودی سفارش تا پایان این مهلت برای شما رزرو است. اگر تا آن زمان رسید ارسال نشود، سفارش لغو می‌شود.
          </p>
        </section>
      )}

      {canPay && <OnlinePayButton orderId={order.id} />}
      <section className="mb-5 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">پرداخت کارت‌به‌کارت</h2>
        {order.destination ? (
          <div className="mt-4 space-y-3 text-sm">
            <div className="rounded-xl bg-brand-cream p-4">
              <p className="text-xs text-brand-deep/80">مبلغ دقیق قابل واریز</p>
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="text-lg font-bold">{formatPrice(order.payable_amount)}</span>
                <button type="button" onClick={() => void copy("amount", String(Math.round(order.payable_amount)))} className="rounded-lg border border-brand-sand bg-white px-3 py-1 text-xs">
                  {copied === "amount" ? "کپی شد" : "کپی مبلغ"}
                </button>
              </div>
            </div>
            <div className="rounded-xl bg-brand-cream p-4">
              <p className="text-xs text-brand-deep/80">شماره کارت مقصد</p>
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="text-lg font-bold tracking-wider" dir="ltr">{formatCardNumber(order.destination.card_number)}</span>
                <button type="button" onClick={() => void copy("card", order.destination!.card_number.replace(/\D/g, ""))} className="rounded-lg border border-brand-sand bg-white px-3 py-1 text-xs">
                  {copied === "card" ? "کپی شد" : "کپی شماره کارت"}
                </button>
              </div>
              <p className="mt-2">به نام {order.destination.owner_name}{order.destination.bank_name ? ` · ${order.destination.bank_name}` : ""}</p>
            </div>
          </div>
        ) : (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">
            کارت مقصد در حال حاضر در دسترس نیست. لطفاً با پشتیبانی فروشگاه تماس بگیرید.
          </p>
        )}
      </section>

      {canPay && (
        <section className="mb-5 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">ارسال تصویر رسید</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="rc-file" className="mb-1 block text-sm font-semibold">تصویر رسید (JPEG، PNG یا WebP، حداکثر ۴ مگابایت)</label>
              <input id="rc-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
              {preview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="پیش‌نمایش رسید" className="mt-3 max-h-64 rounded-xl border border-brand-sand object-contain" />
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="rc-track" className="mb-1 block text-sm font-semibold">کد پیگیری (اختیاری)</label>
                <input id="rc-track" dir="ltr" className={`${inputCls} text-right`} value={tracking} maxLength={100} onChange={(e) => setTracking(e.target.value)} />
              </div>
              <div>
                <label htmlFor="rc-last4" className="mb-1 block text-sm font-semibold">۴ رقم آخر کارت مبدأ (اختیاری)</label>
                <input id="rc-last4" dir="ltr" inputMode="numeric" className={`${inputCls} text-right`} value={last4} maxLength={4} onChange={(e) => setLast4(e.target.value)} />
              </div>
            </div>
            {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
            <button
              type="button"
              disabled={submitting || !order.destination}
              onClick={() => void submit()}
              className="block w-full rounded-xl bg-brand-dark px-5 py-3 font-semibold text-white disabled:opacity-50"
            >
              {submitting ? "در حال ارسال رسید..." : "ثبت رسید پرداخت"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void cancelOrder()}
              className="block w-full rounded-xl border border-red-300 px-5 py-2 text-sm text-red-700 disabled:opacity-50"
            >
              انصراف از سفارش
            </button>
          </div>
        </section>
      )}

      {summary}
    </>,
  );
}
