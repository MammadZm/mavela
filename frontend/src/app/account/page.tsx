"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, errMsg } from "@/lib/api";
import { getToken, clearToken } from "@/lib/auth";
import type { User } from "@/lib/types";
import MyOrders from "@/components/shop/MyOrders";
import ChangePassword from "@/components/shop/ChangePassword";
import AdminNotificationBell from "@/components/admin/notifications/AdminNotificationBell";
export default function AccountPage(){const [user,setUser]=useState<User|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(true);useEffect(()=>{if(!getToken()){location.replace("/account/login");return;}api<User>("/auth/me").then(setUser).catch(e=>setError(errMsg(e))).finally(()=>setBusy(false));},[]);return <main dir="rtl" className="min-h-screen bg-brand-cream px-4 py-10 text-brand-dark"><div className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow-sm"><div className="flex items-center justify-between"><h1 className="text-2xl font-bold">حساب کاربری ماوِلا</h1><AdminNotificationBell audience="customer" /><Link href="/" className="text-sm text-brand-bronze">فروشگاه</Link></div>{busy?<p className="mt-6">در حال دریافت اطلاعات...</p>:error?<p className="mt-6 text-red-700">{error}</p>:user&&<><p className="mt-5">سلام {user.full_name}</p><div className="mt-5 grid gap-3 rounded-xl bg-brand-cream p-4 sm:grid-cols-2"><p>موبایل: {user.phone_number}</p><p>استان: {user.province||"ثبت نشده"}</p><p>شهر: {user.city||"ثبت نشده"}</p><p>کد پستی: {user.postal_code||"ثبت نشده"}</p><p className="sm:col-span-2">آدرس: {user.address||"ثبت نشده"}</p></div><MyOrders /><ChangePassword /></>}<button onClick={()=>{clearToken();location.replace("/account/login");}} className="mt-6 rounded-xl border border-brand-sand px-4 py-2 text-sm">خروج از حساب</button></div></main>}
