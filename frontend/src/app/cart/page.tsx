"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import { applyCartDiscount, errMsg, getCart, removeCartDiscount, removeCartItem, updateCartItem } from "@/lib/api";
import { getToken } from "@/lib/auth";
import {
  getGuestCart,
  mergeGuestCart,
  removeGuestItem,
  takeMergeReport,
  updateGuestItem,
  type GuestCartItem,
  type MergeReport,
} from "@/lib/guestCart";
import type { Cart } from "@/lib/types";

const formatPrice = (value: number) => new Intl.NumberFormat("fa-IR").format(value) + " تومان";

export default function CartPage() {
  const [cart, setCart] = useState<Cart | null>(null);
  const [guestItems, setGuestItems] = useState<GuestCartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [discountCode, setDiscountCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [report, setReport] = useState<MergeReport | null>(null);

  const loadCart = useCallback(async () => {
    const pending = takeMergeReport();
    if (pending) setReport(pending);

    if (!getToken()) {
      setAuthenticated(false);
      setCart(null);
      setGuestItems(getGuestCart());
      setLoading(false);
      return;
    }
    setAuthenticated(true);
    setError("");
    try {
      if (getGuestCart().length > 0) {
        const merged = await mergeGuestCart();
        if (merged.added > 0 || merged.failed.length > 0) setReport(merged);
      }
      setGuestItems([]);
      setCart(await getCart());
    } catch (e) {
      setError(errMsg(e));
      if (!getToken()) setAuthenticated(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadCart(); }, [loadCart]);

  const subtotal = useMemo(
    () => cart?.items.reduce((sum, item) => sum + Number(item.unit_price) * item.quantity, 0) ?? 0,
    [cart],
  );
  const guestSubtotal = useMemo(
    () => guestItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0),
    [guestItems],
  );

  const mutateItem = async (itemId: string, action: () => Promise<Cart>) => {
    setBusyItem(itemId);
    setError("");
    try { setCart(await action()); }
    catch (e) { setError(errMsg(e)); }
    finally { setBusyItem(null); }
  };

  const changeGuest = (item: GuestCartItem, quantity: number) => {
    updateGuestItem(item.product_id, item.variant_id, quantity);
    setGuestItems(getGuestCart());
  };
  const deleteGuest = (item: GuestCartItem) => {
    removeGuestItem(item.product_id, item.variant_id);
    setGuestItems(getGuestCart());
  };

  const applyDiscount = async () => {
    if (!discountCode.trim()) return;
    setMessage(""); setError("");
    try {
      setCart(await applyCartDiscount(discountCode.trim()));
      setMessage("کد تخفیف با موفقیت اعمال شد");
    } catch (e) { setError(errMsg(e)); }
  };

  const clearDiscount = async () => {
    setMessage(""); setError("");
    try { setCart(await removeCartDiscount()); setDiscountCode(""); setMessage("کد تخفیف حذف شد"); }
    catch (e) { setError(errMsg(e)); }
  };

  const reportBox = report && (
    <div role="status" className="mb-5 rounded-2xl bg-white p-4 text-sm shadow-sm">
      {report.added > 0 && (
        <p className="text-green-700">{report.added.toLocaleString("fa-IR")} کالا از انتخاب‌های قبل از ورود به سبد شما اضافه شد.</p>
      )}
      {report.failed.map((f, i) => (
        <p key={`${f.title}-${i}`} className="mt-1 text-red-600">«{f.title}» اضافه نشد: {f.message}</p>
      ))}
    </div>
  );

  const guestView = (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="space-y-3">
        {guestItems.map((item) => (
          <article key={`${item.product_id}:${item.variant_id ?? ""}`} className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-sm sm:flex-row sm:items-center">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-brand-cream">
              {item.image_url ? <img src={item.image_url} alt={item.title} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-brand-deep">ماوِلا</div>}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-bold">{item.title}</h2>
              {item.variant_label && <p className="mt-1 text-sm text-brand-deep">{item.variant_label}</p>}
              <p className="mt-2 text-sm">{formatPrice(item.unit_price)}</p>
            </div>
            <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
              <div className="flex items-center overflow-hidden rounded-lg border border-brand-sand">
                <button type="button" aria-label="افزایش تعداد" disabled={item.quantity >= 99} onClick={() => changeGuest(item, item.quantity + 1)} className="h-9 w-9 disabled:opacity-40">+</button>
                <span className="min-w-9 text-center text-sm font-bold">{item.quantity.toLocaleString("fa-IR")}</span>
                <button type="button" aria-label="کاهش تعداد" disabled={item.quantity <= 1} onClick={() => changeGuest(item, item.quantity - 1)} className="h-9 w-9 disabled:opacity-40">−</button>
              </div>
              <button type="button" onClick={() => deleteGuest(item)} className="text-sm text-red-600 hover:underline">حذف</button>
            </div>
          </article>
        ))}
      </section>
      <aside className="h-fit rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">خلاصه سفارش</h2>
        <div className="mt-5 flex justify-between text-sm"><span>جمع کالاها</span><span>{formatPrice(guestSubtotal)}</span></div>
        <p className="mt-4 text-xs leading-6 text-brand-deep/80">برای ادامه خرید وارد حساب شوید یا ثبت‌نام کنید. سبد شما حفظ می‌شود و موجودی و قیمت نهایی بعد از ورود بررسی می‌شود.</p>
        <Link href="/account/login?next=/cart" className="mt-5 block w-full rounded-xl bg-brand-dark px-5 py-3 text-center font-semibold text-white">ورود و ادامه خرید</Link>
        <Link href="/account/register?next=/cart" className="mt-3 block w-full rounded-xl border border-brand-sand px-5 py-3 text-center font-semibold">ساخت حساب جدید</Link>
      </aside>
    </div>
  );

  return (
    <main dir="rtl" className="min-h-screen bg-brand-cream text-brand-dark">
      <Header />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-7 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">سبد خرید</h1>
          <Link href="/" className="text-sm text-brand-deep hover:underline">ادامه خرید</Link>
        </div>
        {reportBox}
        {loading ? <div className="rounded-2xl bg-white p-8 text-center">در حال دریافت سبد خرید...</div>
        : !authenticated ? (guestItems.length === 0
            ? <div className="rounded-2xl bg-white p-10 text-center shadow-sm"><p className="text-lg font-semibold">سبد خرید شما خالی است</p><Link href="/" className="mt-5 inline-block rounded-xl bg-brand-dark px-6 py-3 text-white">مشاهده محصولات</Link></div>
            : guestView)
        : error && !cart ? <div role="alert" className="rounded-2xl bg-red-50 p-6 text-red-700">{error}</div>
        : !cart || cart.items.length === 0 ? <div className="rounded-2xl bg-white p-10 text-center shadow-sm"><p className="text-lg font-semibold">سبد خرید شما خالی است</p><Link href="/" className="mt-5 inline-block rounded-xl bg-brand-dark px-6 py-3 text-white">مشاهده محصولات</Link></div>
        : <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <section className="space-y-3">
            {cart.items.map((item) => (
              <article key={item.id} className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-sm sm:flex-row sm:items-center">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-brand-cream">
                  {item.product_image_url ? <img src={item.product_image_url} alt={item.product_title} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-brand-deep">ماوِلا</div>}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bold">{item.product_title}</h2>
                  {(item.variant_name_snapshot || item.variant_color_number_snapshot) && <p className="mt-1 text-sm text-brand-deep">{[item.variant_name_snapshot, item.variant_color_number_snapshot].filter(Boolean).join(" · ")}</p>}
                  <p className="mt-2 text-sm">{formatPrice(Number(item.unit_price))}</p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                  <div className="flex items-center overflow-hidden rounded-lg border border-brand-sand">
                    <button type="button" aria-label="افزایش تعداد" disabled={busyItem === item.id || item.quantity >= 99} onClick={() => void mutateItem(item.id, () => updateCartItem(item.id, item.quantity + 1))} className="h-9 w-9 disabled:opacity-40">+</button>
                    <span className="min-w-9 text-center text-sm font-bold">{item.quantity.toLocaleString("fa-IR")}</span>
                    <button type="button" aria-label="کاهش تعداد" disabled={busyItem === item.id || item.quantity <= 1} onClick={() => void mutateItem(item.id, () => updateCartItem(item.id, item.quantity - 1))} className="h-9 w-9 disabled:opacity-40">−</button>
                  </div>
                  <button type="button" disabled={busyItem === item.id} onClick={() => void mutateItem(item.id, () => removeCartItem(item.id))} className="text-sm text-red-600 hover:underline disabled:opacity-40">حذف</button>
                </div>
              </article>
            ))}
          </section>
          <aside className="h-fit rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">خلاصه سفارش</h2>
            <div className="mt-5 flex justify-between text-sm"><span>جمع کالاها</span><span>{formatPrice(subtotal)}</span></div>
            <div className="mt-3 flex justify-between text-sm"><span>تخفیف</span><span>{formatPrice(Number(cart.discount_amount))}</span></div>
            <div className="my-4 border-t border-brand-sand" />
            <div className="flex justify-between font-bold"><span>جمع کالاها پس از تخفیف</span><span>{formatPrice(Number(cart.total_amount))}</span></div>
            <div className="mt-6">
              <label htmlFor="discount-code" className="mb-2 block text-sm font-semibold">کد تخفیف</label>
              <div className="flex gap-2">
                <input id="discount-code" value={discountCode} onChange={(e) => setDiscountCode(e.target.value)} placeholder="کد تخفیف" className="min-w-0 flex-1 rounded-lg border border-brand-sand px-3 py-2 text-sm" />
                <button type="button" onClick={() => void applyDiscount()} className="rounded-lg bg-brand-deep px-3 py-2 text-sm text-white">اعمال</button>
              </div>
              {Number(cart.discount_amount) > 0 && <button type="button" onClick={() => void clearDiscount()} className="mt-2 text-xs text-red-600 hover:underline">حذف کد تخفیف</button>}
            </div>
            {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
            {message && <p role="status" className="mt-4 text-sm text-green-700">{message}</p>}
            <Link href="/checkout" className="mt-6 block w-full rounded-xl bg-brand-dark px-5 py-4 text-center font-semibold text-white">ادامه و ثبت آدرس</Link>
            <p className="mt-3 text-center text-xs leading-6 text-brand-deep/70">هزینه ارسال در مرحله بعد، بر اساس شهر مقصد محاسبه می‌شود.</p>
          </aside>
        </div>}
      </div>
    </main>
  );
}
