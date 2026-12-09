"use client";

export default function Header() {
  return (
    <header className="w-full bg-brand-dark text-brand-cream shadow-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        {/* آیکون منو - سه‌خط - سمت راست در چیدمان RTL */}
        <button
          aria-label="باز کردن منو"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-brand-deep transition-colors"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <a
          href="/"
          aria-label="صفحه اصلی ماوِلا"
          className="flex items-center justify-center"
        >
          <img
            src="/mavela-logo.png"
            alt="ماوِلا فراتر از زیبایی"
            className="h-14 w-auto object-contain"
          />
        </a>

        {/* آیکون کاربر - سمت چپ در چیدمان RTL */}
        <a
          href="/account"
          aria-label="پروفایل کاربر"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-bronze text-brand-dark hover:bg-brand-gold transition-colors"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
          </svg>
        </a>
      </div>
    </header>
  );
}
