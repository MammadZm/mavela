"use client";

import { useEffect, useState } from "react";
import { api, errMsg } from "@/lib/api";

const NOTICES: Record<string, string> = {
  failed: "پرداخت انجام نشد یا لغو شد. اگر مبلغی کسر شده، تا چند دقیقه دیگر به حساب شما برمی‌گردد؛ می‌توانید دوباره تلاش کنید.",
  unverified: "نتیجه پرداخت هنوز تأیید نشد. اگر مبلغ از حساب شما کسر شده، با پشتیبانی فروشگاه تماس بگیرید.",
};

export default function OnlinePayButton({ orderId }: { orderId: string }) {
  const [state, setState] = useState<{ enabled: boolean; sandbox: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    api<{ enabled: boolean; sandbox: boolean }>("/payments/online/available")
      .then(setState)
      .catch(() => setState({ enabled: false, sandbox: false }));
    const p = new URLSearchParams(window.location.search).get("payment");
    if (p && NOTICES[p]) setNotice(NOTICES[p]);
  }, []);

  if (!state?.enabled) return null;

  const pay = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ payment_url: string }>("/payments/online/initiate", {
        method: "POST",
        body: { order_id: orderId },
      });
      window.location.href = res.payment_url; // تا لحظه‌ی رفتن به درگاه، دکمه غیرفعال می‌ماند
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  };

  return (
    <section className="mb-5 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold">پرداخت آنلاین</h2>
      <p className="mt-2 text-sm text-brand-deep/80">
        پرداخت امن با کارت‌های عضو شتاب از طریق درگاه زیبال؛ بعد از پرداخت، سفارش خودکار تأیید می‌شود.
      </p>
      {state.sandbox && (
        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          درگاه در حالت آزمایشی است و پولی جابه‌جا نمی‌شود.
        </p>
      )}
      {notice && <p role="status" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={() => void pay()}
        className="mt-4 block w-full rounded-xl bg-brand-dark px-5 py-3 font-semibold text-white disabled:opacity-50"
      >
        {busy ? "در حال انتقال به درگاه..." : "پرداخت آنلاین"}
      </button>
    </section>
  );
}
