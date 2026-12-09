"use client";

import { useEffect, useRef, useState } from "react";
import { faDigits } from "@/lib/format";

interface Props {
  /** پایان مهلت بر حسب ساعت سرور (میلی‌ثانیه) */
  deadlineMs: number;
  /** اختلاف ساعت سرور و دستگاه: serverNow - deviceNow */
  offsetMs: number;
  /** طول کل مهلت (میلی‌ثانیه) */
  windowMs: number;
  onExpire?: () => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** تایمر خطی مهلت ارسال رسید؛ بر پایه‌ی ساعت سرور تا تغییر ساعت دستگاه اثر نگذارد. */
export default function ReceiptTimer({ deadlineMs, offsetMs, windowMs, onExpire }: Props) {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  const expiredRef = useRef(false);

  useEffect(() => {
    expiredRef.current = false;
    setNow(Date.now() + offsetMs);
    const timer = setInterval(() => setNow(Date.now() + offsetMs), 1000);
    return () => clearInterval(timer);
  }, [deadlineMs, offsetMs]);

  const remainingMs = Math.max(0, deadlineMs - now);
  const percent = windowMs > 0 ? Math.min(100, (remainingMs / windowMs) * 100) : 0;
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const label = faDigits(`${pad(Math.floor(totalSeconds / 60))}:${pad(totalSeconds % 60)}`);

  useEffect(() => {
    if (remainingMs <= 0 && !expiredRef.current) {
      expiredRef.current = true;
      onExpire?.();
    }
  }, [remainingMs, onExpire]);

  const tone =
    remainingMs <= 2 * 60_000 ? "bg-red-500" : remainingMs <= 10 * 60_000 ? "bg-amber-500" : "bg-emerald-500";

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span className="font-semibold">زمان باقی‌مانده برای ارسال رسید</span>
        <span className={`font-bold tabular-nums ${remainingMs <= 2 * 60_000 ? "text-red-600" : ""}`} dir="ltr">
          {label}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="زمان باقی‌مانده برای ارسال رسید"
        aria-valuemin={0}
        aria-valuemax={Math.round(windowMs / 1000)}
        aria-valuenow={totalSeconds}
        className="h-3 w-full overflow-hidden rounded-full bg-brand-sand/60"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${tone}`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
