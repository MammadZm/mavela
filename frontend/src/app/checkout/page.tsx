"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Header from "@/components/Header";
import CityAutocomplete from "@/components/shop/CityAutocomplete";
import { ApiError, errMsg, getCart, placeOrder, quoteShipping, searchShippingCities, api } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { formatNumber, formatPrice, toEnDigits } from "@/lib/format";
import { normalizeFa } from "@/lib/orderStatus";
import type { Cart, ShippingCity, ShippingOption, User } from "@/lib/types";

const inputCls = "w-full rounded-lg border border-brand-sand px-3 py-2 text-sm outline-none focus:border-brand-bronze";
const labelCls = "mb-1 block text-sm font-semibold";

export default function CheckoutPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [profile, setProfile] = useState<User | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState<ShippingCity | null>(null);
  const [saveToProfile, setSaveToProfile] = useState(false);

  const [options, setOptions] = useState<ShippingOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const quoteSeq = useRef(0);

  /* ---------- بارگذاری سبد و پروفایل ---------- */
  useEffect(() => {
    if (!getToken()) {
      router.replace("/account/login?next=/checkout");
      return;
    }
    let alive = true;
    (async () => {
      try {
        const [c, me] = await Promise.all([getCart(), api<User>("/auth/me")]);
        if (!alive) return;
        setCart(c);
        setProfile(me);
        setName(me.full_name ?? "");
        setPhone(me.phone_number ?? "");
        setAddress(me.address ?? "");
        setPostalCode(me.postal_code ?? "");
        setSaveToProfile(!me.address);
      } catch (e) {
        if (alive) setLoadError(errMsg(e));
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [router]);

  /* ---------- انتخاب خودکار شهر پروفایل (فقط اگر نتیجه یکتا باشد) ---------- */
  useEffect(() => {
    if (!profile?.city) return;
    let alive = true;
    const wantCity = normalizeFa(profile.city);
    const wantProvince = profile.province ? normalizeFa(profile.province) : "";
    searchShippingCities(wantCity)
      .then((list) => {
        if (!alive) return;
        const sameCity = list.filter((c) => normalizeFa(c.city_name) === wantCity);
        const exact = wantProvince
          ? sameCity.filter((c) => normalizeFa(c.province_name) === wantProvince)
          : sameCity;
        const pick = exact.length === 1 ? exact[0] : sameCity.length === 1 ? sameCity[0] : null;
        if (pick) setCity((current) => current ?? pick);
      })
      .catch(() => {
        /* انتخاب دستی کافی است */
      });
    return () => {
      alive = false;
    };
  }, [profile]);

  /* ---------- قیمت‌گیری ارسال برای شهر انتخاب‌شده ---------- */
  const loadQuote = useCallback(async (cityId: number) => {
    const mine = ++quoteSeq.current;
    setQuoting(true);
    setQuoteError("");
    setOptions([]);
    setSelectedId("");
    try {
      const quote = await quoteShipping(cityId);
      if (mine !== quoteSeq.current) return;
      setOptions(quote.options);
      // ارزان‌ترین گزینه از قبل انتخاب می‌شود
      const cheapest = quote.options.reduce<ShippingOption | null>(
        (best, o) => (best === null || o.price < best.price ? o : best),
        null,
      );
      setSelectedId(cheapest?.id ?? "");
    } catch (e) {
      if (mine === quoteSeq.current) setQuoteError(errMsg(e));
    } finally {
      if (mine === quoteSeq.current) setQuoting(false);
    }
  }, []);

  useEffect(() => {
    if (city) void loadQuote(city.city_id);
    else {
      quoteSeq.current++;
      setOptions([]);
      setSelectedId("");
      setQuoteError("");
      setQuoting(false);
    }
  }, [city, loadQuote]);

  const selected = options.find((o) => o.id === selectedId) ?? null;
  const cheapestPrice = useMemo(
    () => (options.length ? Math.min(...options.map((o) => o.price)) : null),
    [options],
  );
  const subtotal = useMemo(
    () => cart?.items.reduce((sum, i) => sum + Number(i.unit_price) * i.quantity, 0) ?? 0,
    [cart],
  );
  const goodsTotal = Number(cart?.total_amount ?? 0);
  const payable = goodsTotal + (selected?.price ?? 0);

  /* ---------- ثبت سفارش ---------- */
  const validate = (): string | null => {
    if (name.trim().length < 2) return "نام و نام خانوادگی گیرنده را وارد کنید";
    if (!/^09\d{9}$/.test(toEnDigits(phone).replace(/\s|-/g, ""))) return "شماره موبایل گیرنده معتبر نیست (مثلاً ۰۹۱۲۱۲۳۴۵۶۷)";
    if (!city) return "شهر مقصد را انتخاب کنید";
    if (address.trim().length < 8) return "آدرس کامل را وارد کنید (حداقل ۸ نویسه)";
    if (!/^\d{10}$/.test(toEnDigits(postalCode).trim())) return "کد پستی باید ۱۰ رقم باشد";
    if (!selected) return "یکی از گزینه‌های ارسال را انتخاب کنید";
    return null;
  };

  const submit = async () => {
    if (submitting) return;
    const problem = validate();
    if (problem) {
      setFormError(problem);
      return;
    }
    if (!city || !selected) return;
    setSubmitting(true);
    setFormError("");
    try {
      const order = await placeOrder({
        recipient_name: name.trim(),
        recipient_phone: toEnDigits(phone).replace(/\s|-/g, ""),
        province: city.province_name,
        city: city.city_name,
        city_id: city.city_id,
        address: address.trim(),
        postal_code: toEnDigits(postalCode).trim(),
        shipping_option_id: selected.id,
        save_to_profile: saveToProfile,
      });
      router.push(`/orders/${order.id}`);
    } catch (e) {
      setFormError(errMsg(e));
      // اگر گزینه ارسال یا سبد تغییر کرده، قیمت‌ها را تازه کن
      if (e instanceof ApiError && e.status === 409 && city) void loadQuote(city.city_id);
      setSubmitting(false);
    }
  };

  /* ---------- نمایش ---------- */
  const shell = (body: ReactNode) => (
    <main dir="rtl" className="min-h-screen bg-brand-cream text-brand-dark">
      <Header />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-7 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">تکمیل سفارش</h1>
          <Link href="/cart" className="text-sm text-brand-deep hover:underline">بازگشت به سبد خرید</Link>
        </div>
        {body}
      </div>
    </main>
  );

  if (!ready) return shell(<div className="rounded-2xl bg-white p-8 text-center">در حال آماده‌سازی...</div>);
  if (loadError) return shell(<div role="alert" className="rounded-2xl bg-red-50 p-6 text-red-700">{loadError}</div>);
  if (!cart || cart.items.length === 0)
    return shell(
      <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
        <p className="text-lg font-semibold">سبد خرید شما خالی است</p>
        <Link href="/" className="mt-5 inline-block rounded-xl bg-brand-dark px-6 py-3 text-white">مشاهده محصولات</Link>
      </div>,
    );

  return shell(
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        {/* گیرنده و آدرس */}
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold">اطلاعات گیرنده و آدرس</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ck-name" className={labelCls}>نام و نام خانوادگی گیرنده</label>
              <input id="ck-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
            <div>
              <label htmlFor="ck-phone" className={labelCls}>شماره موبایل گیرنده</label>
              <input id="ck-phone" dir="ltr" inputMode="tel" className={`${inputCls} text-right`} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ck-city" className={labelCls}>شهر مقصد</label>
              <CityAutocomplete id="ck-city" value={city} onChange={setCity} initialKeyword={profile?.city ?? ""} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ck-address" className={labelCls}>آدرس کامل (محله، خیابان، پلاک، واحد)</label>
              <textarea id="ck-address" rows={3} className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" />
            </div>
            <div>
              <label htmlFor="ck-postal" className={labelCls}>کد پستی (۱۰ رقم)</label>
              <input id="ck-postal" dir="ltr" inputMode="numeric" maxLength={10} className={`${inputCls} text-right`} value={postalCode} onChange={(e) => setPostalCode(e.target.value)} autoComplete="postal-code" />
            </div>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={saveToProfile} onChange={(e) => setSaveToProfile(e.target.checked)} />
            این آدرس در پروفایل من ذخیره شود
          </label>
        </section>

        {/* گزینه‌های ارسال */}
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-lg font-bold">نحوه ارسال</h2>
          <p className="mb-4 text-xs text-brand-deep/80">هزینه ارسال بر اساس شهر مقصد و وزن سفارش از پستکس محاسبه می‌شود.</p>
          {!city && <p className="rounded-lg bg-brand-cream p-4 text-sm">برای دیدن گزینه‌های ارسال، ابتدا شهر مقصد را انتخاب کنید.</p>}
          {city && quoting && <p className="rounded-lg bg-brand-cream p-4 text-sm">در حال محاسبه هزینه ارسال...</p>}
          {city && !quoting && quoteError && (
            <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
              <p>{quoteError}</p>
              <button type="button" onClick={() => void loadQuote(city.city_id)} className="mt-2 font-semibold underline">تلاش دوباره</button>
            </div>
          )}
          {options.length > 0 && (
            <div role="radiogroup" aria-label="گزینه‌های ارسال" className="space-y-2">
              {options.map((o) => {
                const active = o.id === selectedId;
                return (
                  <label
                    key={o.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition-colors ${active ? "border-brand-dark bg-brand-cream" : "border-brand-sand hover:bg-brand-cream/60"}`}
                  >
                    <input type="radio" name="shipping-option" checked={active} onChange={() => setSelectedId(o.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{o.name}</span>
                      {o.price === cheapestPrice && options.length > 1 && (
                        <span className="mr-2 rounded-full bg-green-100 px-2 py-0.5 text-[11px] text-green-800">ارزان‌ترین</span>
                      )}
                      {o.eta && <span className="mt-0.5 block text-xs text-brand-deep/80">زمان تحویل تقریبی: {o.eta}</span>}
                    </span>
                    <span className="shrink-0 font-bold">{formatPrice(o.price)}</span>
                  </label>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* خلاصه */}
      <aside className="h-fit rounded-2xl bg-white p-5 shadow-sm lg:sticky lg:top-4">
        <h2 className="text-lg font-bold">خلاصه سفارش</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {cart.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{i.product_title} × {formatNumber(i.quantity)}</span>
              <span className="shrink-0">{formatPrice(Number(i.unit_price) * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="my-4 border-t border-brand-sand" />
        <div className="flex justify-between text-sm"><span>جمع کالاها</span><span>{formatPrice(subtotal)}</span></div>
        {Number(cart.discount_amount) > 0 && (
          <div className="mt-2 flex justify-between text-sm text-green-700"><span>تخفیف</span><span>−{formatPrice(Number(cart.discount_amount))}</span></div>
        )}
        <div className="mt-2 flex justify-between text-sm">
          <span>هزینه ارسال</span>
          <span>{selected ? formatPrice(selected.price) : "پس از انتخاب شهر"}</span>
        </div>
        <div className="my-4 border-t border-brand-sand" />
        <div className="flex justify-between font-bold"><span>مبلغ قابل پرداخت</span><span>{formatPrice(payable)}</span></div>

        {formError && <p role="alert" className="mt-4 text-sm text-red-600">{formError}</p>}

        <button
          type="button"
          disabled={submitting || quoting}
          onClick={() => void submit()}
          className="mt-5 block w-full rounded-xl bg-brand-dark px-5 py-4 text-center font-semibold text-white disabled:opacity-50"
        >
          {submitting ? "در حال ثبت سفارش..." : "ثبت سفارش و رفتن به پرداخت"}
        </button>
        <p className="mt-3 text-xs leading-6 text-brand-deep/80">
          با ثبت سفارش، موجودی برای شما رزرو می‌شود و تا ۱ ساعت فرصت دارید مبلغ را کارت‌به‌کارت واریز و تصویر رسید را ارسال کنید.
        </p>
      </aside>
    </div>,
  );
}
