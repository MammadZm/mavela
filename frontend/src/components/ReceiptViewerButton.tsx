"use client";

import { useEffect, useState } from "react";
import { errMsg, fetchReceiptBlobUrl } from "@/lib/api";

/** دکمه‌ی مشاهده‌ی رسید: تصویر با توکن گرفته می‌شود و در یک پنجره‌ی روی صفحه نمایش داده می‌شود. */
export default function ReceiptViewerButton({
  url,
  className = "text-indigo-600 hover:underline",
  label = "مشاهدهٔ رسید",
}: {
  url: string | null;
  className?: string;
  label?: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  useEffect(() => {
    if (!blobUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBlobUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blobUrl]);

  if (!url) return <span>—</span>;

  const open = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setBlobUrl(await fetchReceiptBlobUrl(url));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => void open()} disabled={busy} className={className}>
        {busy ? "در حال بارگذاری..." : label}
      </button>
      {error && <span role="alert" className="mr-2 text-xs text-red-600">{error}</span>}
      {blobUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تصویر رسید"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setBlobUrl(null)}
        >
          <div className="max-h-full max-w-3xl overflow-auto rounded-xl bg-white p-3" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={blobUrl} alt="تصویر رسید پرداخت" className="max-h-[80vh] max-w-full object-contain" />
            <div className="mt-3 text-center">
              <button type="button" onClick={() => setBlobUrl(null)} className="rounded-lg border border-gray-300 px-4 py-1.5 text-sm">
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
