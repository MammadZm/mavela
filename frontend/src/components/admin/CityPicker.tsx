"use client";

import React, { useState } from "react";
import { api, errMsg } from "@/lib/api";
import { btnGhost, inputCls } from "@/components/admin/ui";

export interface City {
  city_id: number;
  city_name: string;
  province_name: string;
  full_name: string;
}

export default function CityPicker({
  direction,
  onPick,
  placeholder = "نام شهر را بنویسید و جستجو کنید",
}: {
  direction: "to" | "from";
  onPick: (city: City) => void;
  placeholder?: string;
}) {
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<City[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    const q = keyword.trim();
    if (q.length < 2) {
      setError("حداقل ۲ حرف بنویسید");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const list = await api<City[]>("/admin/shipping/cities", { query: { keyword: q, direction } });
      setResults(list);
      if (list.length === 0) setError("شهری پیدا نشد");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex gap-2">
        <input
          className={inputCls}
          value={keyword}
          placeholder={placeholder}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
          }}
        />
        <button type="button" className={btnGhost} disabled={busy} onClick={() => void search()}>
          {busy ? "..." : "جستجو"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {results.length > 0 && (
        <ul className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-brand-sand bg-white text-sm">
          {results.map((c) => (
            <li key={c.city_id}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-right hover:bg-brand-sand/40"
                onClick={() => {
                  onPick(c);
                  setResults([]);
                  setKeyword("");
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
