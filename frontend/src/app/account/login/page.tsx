"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/api";
import { setToken } from "@/lib/auth";
import { finishAuth } from "@/lib/guestCart";
import type { TokenResponse } from "@/lib/types";

export default function CustomerLoginPage() {
  const router = useRouter();
  const [qs, setQs] = useState("");
  useEffect(() => { setQs(window.location.search); }, []);
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const result = await api<TokenResponse>("/auth/login", { method: "POST", body: { phone_number: phone, password } });
      setToken(result.access_token); router.replace(await finishAuth());
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }
  async function requestCode() {
    setBusy(true); setError(""); setMessage("");
    try { const result = await api<{message:string}>("/auth/otp/request", {method:"POST", body:{phone_number:phone}}); setSent(true); setMessage(result.message); }
    catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }
  async function verifyCode(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { const result = await api<TokenResponse>("/auth/otp/verify", {method:"POST", body:{phone_number:phone, code}}); setToken(result.access_token); router.replace(await finishAuth()); }
    catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  }

  return <main dir="rtl" className="min-h-screen bg-brand-cream px-4 py-12 text-brand-dark"><div className="mx-auto max-w-md rounded-3xl border border-brand-sand bg-white p-6 shadow-sm sm:p-8">
    <Link href="/" className="text-sm text-brand-bronze">بازگشت به فروشگاه</Link>
    <h1 className="mt-5 text-2xl font-bold">ورود به حساب ماوِلا</h1><p className="mt-2 text-sm text-brand-deep">برای مشاهده سفارش‌ها و پیگیری خرید وارد شوید.</p>
    <div className="mt-6 grid grid-cols-2 rounded-xl bg-brand-cream p-1"><button onClick={()=>{setMode("password");setError("");}} className={`rounded-lg p-3 text-sm ${mode==="password"?"bg-brand-dark text-white":""}`}>رمز عبور</button><button onClick={()=>{setMode("otp");setError("");}} className={`rounded-lg p-3 text-sm ${mode==="otp"?"bg-brand-dark text-white":""}`}>کد پیامکی</button></div>
    <label className="mt-5 block text-sm font-semibold">شماره موبایل</label><input dir="ltr" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="09123456789" className="mt-2 w-full rounded-xl border border-brand-sand p-3 outline-none focus:border-brand-bronze" />
    {mode==="password" ? <form onSubmit={submitPassword}><label className="mt-4 block text-sm font-semibold">رمز عبور</label><input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required className="mt-2 w-full rounded-xl border border-brand-sand p-3"/><button disabled={busy} className="mt-5 w-full rounded-xl bg-brand-dark p-3 font-bold text-white disabled:opacity-50">{busy?"لطفاً صبر کنید":"ورود"}</button></form> : <div>{sent ? <form onSubmit={verifyCode}><label className="mt-4 block text-sm font-semibold">کد ۶ رقمی پیامک‌شده</label><input dir="ltr" inputMode="numeric" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))} className="mt-2 w-full rounded-xl border border-brand-sand p-3 text-center tracking-[0.4em]"/><button disabled={busy||code.length!==6} className="mt-5 w-full rounded-xl bg-brand-dark p-3 font-bold text-white disabled:opacity-50">تأیید و ورود</button></form> : <button disabled={busy||phone.length<10} onClick={requestCode} className="mt-5 w-full rounded-xl bg-brand-dark p-3 font-bold text-white disabled:opacity-50">{busy?"در حال ارسال":"دریافت کد ورود"}</button>}</div>}
    {message&&<p className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}{error&&<p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <p className="mt-6 text-center text-sm">حساب ندارید؟ <Link className="font-bold text-brand-bronze" href={"/account/register" + qs}>ثبت‌نام کنید</Link></p>
  </div></main>;
}
