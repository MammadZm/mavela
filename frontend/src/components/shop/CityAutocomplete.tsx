"use client";

import { useEffect, useRef, useState } from "react";
import { errMsg, searchShippingCities } from "@/lib/api";
import { normalizeFa } from "@/lib/orderStatus";
import type { ShippingCity } from "@/lib/types";

interface Props {
  value: ShippingCity | null;
  onChange: (city: ShippingCity | null) => void;
  initialKeyword?: string;
  id?: string;
}

/** جستجوی شهر مقصد (از فهرست پستکس) با تاخیر کوتاه حین تایپ. */
export default function CityAutocomplete({ value, onChange, initialKeyword = "", id }: Props) {
  const [keyword, setKeyword] = useState(initialKeyword);
  const [results, setResults] = useState<ShippingCity[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (value) return;
    const q = normalizeFa(keyword);
    if (q.length < 2) {
      setResults([]);
      setError("");
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const list = await searchShippingCities(q);
        if (mine !== seq.current) return;
        setResults(list);
        setOpen(true);
        if (list.length === 0) setError("شهری با این نام پیدا نشد");
      } catch (e) {
        if (mine === seq.current) setError(errMsg(e));
      } finally {
        if (mine === seq.current) setBusy(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [keyword, value]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-sand bg-brand-cream px-3 py-2 text-sm">
        <span className="font-semibold">{value.full_name || `${value.province_name} - ${value.city_name}`}</span>
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setKeyword("");
          }}
          className="text-xs text-brand-deep hover:underline"
        >
          تغییر شهر
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        id={id}
        value={keyword}
        autoComplete="off"
        placeholder="نام شهر را بنویسید؛ مثلاً زنجان"
        onChange={(e) => setKeyword(e.target.value)}
        onFocus={() => setOpen(true)}
        className="w-full rounded-lg border border-brand-sand px-3 py-2 text-sm"
      />
      {busy && <p className="mt-1 text-xs text-brand-deep/70">در حال جستجو...</p>}
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
      {open && results.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-brand-sand bg-white text-sm shadow-lg">
          {results.map((c) => (
            <li key={c.city_id}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-right hover:bg-brand-cream"
                onClick={() => {
                  onChange(c);
                  setResults([]);
                  setOpen(false);
                }}
              >
                {c.full_name || `${c.province_name} - ${c.city_name}`}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
