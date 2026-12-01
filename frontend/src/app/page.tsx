"use client";

import { useState } from "react";
import Splash from "@/components/Splash";
import Header from "@/components/Header";

export default function HomePage() {
  const [showSplash, setShowSplash] = useState(true);

  if (showSplash) {
    return <Splash onFinish={() => setShowSplash(false)} />;
  }

  return (
    <main className="min-h-screen bg-brand-cream">
      <Header />
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-xl border border-brand-sand bg-white/40 p-8 text-center">
          <h2 className="text-xl font-semibold text-brand-dark">
            اسکلت اولیه فروشگاه
          </h2>
          <p className="mt-2 text-brand-deep">
            این صفحه فقط ساختار پایه است؛ منطق محصولات و سبد خرید در فاز بعدی اضافه می‌شود.
          </p>
        </div>
      </section>
    </main>
  );
}
