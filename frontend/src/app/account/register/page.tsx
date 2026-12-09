"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/api";
import { setToken } from "@/lib/auth";
import { finishAuth } from "@/lib/guestCart";
import type { TokenResponse } from "@/lib/types";

export default function CustomerRegisterPage() {
  const router = useRouter();
  const [qs, setQs] = useState("");
  useEffect(() => { setQs(window.location.search); }, []);
  const [form, setForm] = useState({ full_name:"", phone_number:"", password:"", confirm:"", province:"", city:"", address:"", postal_code:"" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const update = (key: keyof typeof form, value: string) => setForm(v => ({...v, [key]:value}));
  const passwordChecks = [
    { label:"حداقل ۸ نویسه", ok: form.password.length >= 8 },
    { label:"حداقل یک عدد انگلیسی (0 تا 9)", ok: /[0-9]/.test(form.password) },
    { label:"حداقل یک نماد مانند @ # $ ! % &", ok: /[!@#$%^&*()_+\-=]/.test(form.password) },
  ];
  const passwordValid = passwordChecks.every(x => x.ok);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setPasswordTouched(true);
    if (!passwordValid) { setError("رمز عبور با سیاست امنیتی مطابقت ندارد."); return; }
    if (form.password !== form.confirm) { setError("تکرار رمز عبور مطابقت ندارد"); return; }
    setBusy(true);
    try {
      await api("/auth/register", {method:"POST", body:{full_name:form.full_name, phone_number:form.phone_number, password:form.password, province:form.province, city:form.city, address:form.address, postal_code:form.postal_code}});
      const token = await api<TokenResponse>("/auth/login", {method:"POST", body:{phone_number:form.phone_number, password:form.password}});
      setToken(token.access_token); router.replace(await finishAuth());
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }
  const field = (key:keyof typeof form, label:string, required=false, type="text") => <label className="block text-sm font-semibold">{label}<input type={type} required={required} value={form[key]} onChange={e=>update(key,e.target.value)} className="mt-2 w-full rounded-xl border border-brand-sand p-3 font-normal outline-none focus:border-brand-bronze" /></label>;
  const showPasswordIssues = passwordTouched || (!passwordFocused && form.password.length > 0);
  return <main dir="rtl" className="min-h-screen bg-brand-cream px-4 py-10 text-brand-dark"><div className="mx-auto max-w-2xl rounded-3xl border border-brand-sand bg-white p-6 shadow-sm sm:p-8"><Link href="/" className="text-sm text-brand-bronze">بازگشت به فروشگاه</Link><h1 className="mt-5 text-2xl font-bold">ساخت حساب مشتری ماوِلا</h1><p className="mt-2 text-sm text-brand-deep">با ثبت‌نام، سفارش‌ها و وضعیت ارسال را در حساب خود پیگیری می‌کنید.</p>
  <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">{field("full_name","نام و نام خانوادگی",true)}{field("phone_number","شماره موبایل",true,"tel")}
  <div><label className="block text-sm font-semibold">رمز عبور<input type="password" required value={form.password} onFocus={()=>setPasswordFocused(true)} onBlur={()=>{setPasswordFocused(false);setPasswordTouched(true);}} onChange={e=>update("password",e.target.value)} className="mt-2 w-full rounded-xl border border-brand-sand p-3 font-normal outline-none focus:border-brand-bronze" autoComplete="new-password" /></label>
  {(passwordFocused || form.password.length > 0) && <ul className="mt-2 space-y-1 text-xs" aria-live="polite">{(passwordFocused || !showPasswordIssues ? passwordChecks : passwordChecks.filter(item => !item.ok)).map(item=><li key={item.label} className={`flex items-center gap-2 ${item.ok?"text-emerald-700":"text-rose-700"}`}><span className="inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px]">{item.ok?"✓":"✕"}</span><span>{item.label}</span></li>)}{showPasswordIssues && passwordValid && <li className="text-emerald-700">✓ رمز عبور قابل قبول است</li>}</ul>}
  </div>{field("confirm","تکرار رمز عبور",true,"password")}{field("province","استان",true)}{field("city","شهر",true)}<div className="sm:col-span-2">{field("address","آدرس کامل",true)}</div>{field("postal_code","کد پستی",true)}<div className="sm:col-span-2"><button disabled={busy || !passwordValid} className="w-full rounded-xl bg-brand-dark p-3 font-bold text-white disabled:opacity-50">{busy?"در حال ثبت‌نام":"ثبت‌نام و ایجاد حساب"}</button></div></form>
  {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}<p className="mt-6 text-center text-sm">قبلاً ثبت‌نام کرده‌اید؟ <Link href={"/account/login" + qs} className="font-bold text-brand-bronze">ورود</Link></p></div></main>;
}
