"use client";

import { useEffect, useState } from "react";
import AdminNotificationBell from "@/components/admin/notifications/AdminNotificationBell";
import { AUTH_CHANGE_EVENT, getToken } from "@/lib/auth";
import { api, CART_UPDATED_EVENT } from "@/lib/api";
import type { Cart } from "@/lib/types";
import Link from "next/link";
import { guestCartCount } from "@/lib/guestCart";

export default function Header() {
  const [hasSession, setHasSession] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  useEffect(() => {
    const syncSession = () => {
      const authenticated = Boolean(getToken());
      setHasSession(authenticated);
      if (!authenticated) {
        setCartCount(guestCartCount());
        return;
      }
      void api<Cart>("/cart/").then((cart) => {
        setCartCount(cart.items.reduce((sum, item) => sum + item.quantity, 0));
      }).catch(() => setCartCount(0));
    };

    syncSession();
    window.addEventListener(AUTH_CHANGE_EVENT, syncSession);
    window.addEventListener("storage", syncSession);
    window.addEventListener(CART_UPDATED_EVENT, syncSession);

    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, syncSession);
      window.removeEventListener("storage", syncSession);
      window.removeEventListener(CART_UPDATED_EVENT, syncSession);
    };
  }, []);

  return (
    <header className="w-full bg-brand-dark text-brand-cream shadow-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <button
          aria-label="باز کردن منو"
          className="flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-brand-deep"
          type="button"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <a href="/" aria-label="صفحه اصلی ماوِلا" className="flex items-center justify-center">
          <img src="/mavela-logo.png" alt="ماوِلا فراتر از زیبایی" className="h-14 w-auto object-contain" />
        </a>

        <div className="flex items-center gap-2">
          {hasSession && <AdminNotificationBell audience="customer" />}
          {(
            <Link
              href="/cart"
              aria-label={`سبد خرید، ${cartCount} کالا`}
              className="relative flex h-10 w-10 items-center justify-center rounded-full bg-brand-bronze text-brand-dark transition-colors hover:bg-brand-gold"
            >
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 3h2l2.2 11.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 2-1.6L22 7H6" />
                <circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" />
              </svg>
              {cartCount > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{cartCount > 99 ? "۹۹+" : cartCount.toLocaleString("fa-IR")}</span>}
            </Link>
          )}
          <a
            href="/account"
            aria-label="پروفایل کاربر"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-bronze text-brand-dark transition-colors hover:bg-brand-gold"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
            </svg>
          </a>
        </div>
      </div>
    </header>
  );
}
