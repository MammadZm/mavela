"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/api";
import { setToken } from "@/lib/auth";
import type { TokenResponse } from "@/lib/types";

export default function CustomerRegisterPage() {
 const router=useRouter(); const [form,setForm]=useState({full_name:"",phone_number:"",password:"",confirm:"",province:"",city:"",address:"",postal_code:""}); const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 const update=(key:keyof typeof form,value:string)=>setForm(v=>({...v,[key]:value}));
 async function submit(e:React.FormEvent){e.preventDefault();setError("");if(form.password!==form.confirm){setError("تکرار رمز عبور مطابقت ندارد");return;}setBusy(true);try{await api("/auth/register",{method:"POST",body:{full_name:form.full_name,phone_number:form.phone_number,password:form.password,province:form.province||null,city:form.city||null,address:form.address||null,postal_code:form.postal_code||null}});const token=await api<TokenResponse>("/auth/login",{method:"POST",body:{phone_number:form.phone_number,password:form.password}});setToken(token.access_token);router.replace("/account");}catch(err){setError(errMsg(err));}finally{setBusy(false);}}
 const field=(key:keyof typeof form,label:string,required=false,type="text")=><label className="block text-sm font-semibold">{label}<input type={type} required={required} value={form[key]} onChange={e=>update(key,e.target.value)} className="mt-2 w-full rounded-xl border border-brand-sand p-3 font-normal outline-none focus:border-brand-bronze"/></label>;
 return <main dir="rtl" className="min-h-screen bg-brand-cream px-4 py-10 text-brand-dark"><div className="mx-auto max-w-2xl rounded-3xl border border-brand-sand bg-white p-6 shadow-sm sm:p-8"><Link href="/" className="text-sm text-brand-bronze">بازگشت به فروشگاه</Link><h1 className="mt-5 text-2xl font-bold">ساخت حساب مشتری ماوِلا</h1><p className="mt-2 text-sm text-brand-deep">با ثبت‌نام، سفارش‌ها و وضعیت ارسال را در حساب خود پیگیری می‌کنید.</p>
 <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">{field("full_name","نام و نام خانوادگی",true)}{field("phone_number","شماره موبایل",true,"tel")}{field("password","رمز عبور (حداقل ۸ کاراکتر)",true,"password")}{field("confirm","تکرار رمز عبور",true,"password")}{field("province","استان",true)}{field("city","شهر",true)}<div className="sm:col-span-2">{field("address","آدرس کامل",true)}</div>{field("postal_code","کد پستی",true)}<div className="sm:col-span-2"><button disabled={busy} className="w-full rounded-xl bg-brand-dark p-3 font-bold text-white disabled:opacity-50">{busy?"در حال ثبت‌نام":"ثبت‌نام و ایجاد حساب"}</button></div></form>
 {error&&<p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}<p className="mt-6 text-center text-sm">قبلاً ثبت‌نام کرده‌اید؟ <Link href="/account/login" className="font-bold text-brand-bronze">ورود</Link></p></div></main>;
}
