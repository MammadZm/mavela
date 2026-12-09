"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

interface SplashProps {
  onFinish: () => void;
  durationMs?: number;
}

export default function Splash({ onFinish, durationMs = 1500 }: SplashProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      onFinish();
    }, durationMs);
    return () => clearTimeout(timer);
  }, [durationMs, onFinish]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-dark transition-opacity duration-500">
      <div className="flex flex-col items-center gap-4">
        <Image
          src="/mavela-logo.png"
          alt="لوگوی ماوِلا"
          width={160}
          height={147}
          className="h-28 w-auto object-contain animate-pulse"
          priority
        />
        <p className="text-brand-cream text-sm tracking-wide">در حال بارگذاری...</p>
      </div>
    </div>
  );
}
