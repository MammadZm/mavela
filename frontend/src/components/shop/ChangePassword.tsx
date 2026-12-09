"use client";

import { useState } from "react";
import { api, errMsg } from "@/lib/api";
import { setToken } from "@/lib/auth";
import type { TokenResponse } from "@/lib/types";

const inputCls = "w-full rounded-lg border border-brand-sand px-3 py-2 text-sm outline-none focus:border-brand-bronze";

/** تغییر رمز عبور توسط خود کاربر؛ بعد از موفقیت همه‌ی نشست‌های قبلی باطل می‌شوند. */
export default function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const validate = (): string | null => {
    if (!current) return "رمز عبور فعلی را وارد کنید";
    if (next.length < 8) return "رمز جدید باید حداقل ۸ نویسه باشد";
    if (next.length > 72) return "رمز جدید نباید بیشتر از ۷۲ نویسه باشد";
    if (!/[0-9]/.test(next)) return "رمز جدید باید حداقل یک عدد انگلیسی داشته باشد";
    if (!/[!@#$%^&*()_+\-=]/.test(next)) return "رمز جدید باید حداقل یکی از نمادهای !@#$%^&*()_+-= را داشته باشد";
    if (next !== repeat) return "تکرار رمز جدید با آن یکسان نیست";
    return null;
  };

  const submit = async () => {
    if (busy) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<TokenResponse>("/auth/change-password", {
        method: "POST",
        body: { current_password: current, new_password: next },
      });
      setToken(result.access_token); // توکن‌های قبلی باطل شده‌اند؛ نشست جاری با توکن تازه ادامه دارد
      setCurrent("");
      setNext("");
      setRepeat("");
      setDone(true);
      setOpen(false);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-brand-sand p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">رمز عبور</h2>
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setDone(false); }} className="rounded-lg border border-brand-sand px-3 py-1.5 text-sm hover:bg-brand-cream">
            تغییر رمز عبور
          </button>
        )}
      </div>
      {done && (
        <p role="status" className="mt-3 text-sm text-green-700">
          رمز عبور تغییر کرد. در سایر دستگاه‌ها باید دوباره وارد شوید.
        </p>
      )}
      {open && (
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="cp-current" className="mb-1 block text-sm font-semibold">رمز عبور فعلی</label>
            <input id="cp-current" type="password" autoComplete="current-password" className={inputCls} value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div>
            <label htmlFor="cp-new" className="mb-1 block text-sm font-semibold">رمز عبور جدید</label>
            <input id="cp-new" type="password" autoComplete="new-password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} />
            <p className="mt-1 text-xs text-brand-deep/70">حداقل ۸ نویسه، شامل یک عدد انگلیسی و یک نماد.</p>
          </div>
          <div>
            <label htmlFor="cp-repeat" className="mb-1 block text-sm font-semibold">تکرار رمز جدید</label>
            <input id="cp-repeat" type="password" autoComplete="new-password" className={inputCls} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void submit()} className="rounded-xl bg-brand-dark px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? "در حال ذخیره..." : "ذخیره رمز جدید"}
            </button>
            <button type="button" disabled={busy} onClick={() => { setOpen(false); setError(""); }} className="rounded-xl border border-brand-sand px-4 py-2 text-sm">
              انصراف
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
