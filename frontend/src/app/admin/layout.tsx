'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ADMIN_NAV } from '@/lib/config';
import { api } from '@/lib/api';
import { clearToken, getToken } from '@/lib/auth';
import type { User } from '@/lib/types';
import { Loading } from '@/components/admin/ui';
import AdminNotificationBell from '@/components/admin/notifications/AdminNotificationBell';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isVerifying, setIsVerifying] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const isLoginPage = pathname === '/admin/login';

  useEffect(() => {
    if (isLoginPage) {
      setIsVerifying(false);
      return;
    }

    let alive = true;
    setIsVerifying(true);

    const token = getToken();

    if (!token) {
      router.replace('/admin/login');
      return;
    }

    api<User>('/auth/me')
      .then((user) => {
        if (!alive) return;

        if (!user || user.role !== 'admin') {
          clearToken();
          router.replace('/admin/login');
          return;
        }

        setCurrentUser(user);
        setIsVerifying(false);
      })
      .catch(() => {
        if (!alive) return;

        clearToken();
        router.replace('/admin/login');
      });

    return () => {
      alive = false;
    };
  }, [isLoginPage, router]);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [pathname]);

  const handleLogout = () => {
    clearToken();
    router.replace('/admin/login');
  };

  if (isLoginPage) {
    return <main className="min-h-screen bg-brand-cream/50">{children}</main>;
  }

  if (isVerifying || !currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-cream/50">
        <Loading text="در حال بررسی دسترسی مدیریت..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-brand-cream/50 text-brand-dark">
      {isMenuOpen && (
        <button
          type="button"
          aria-label="بستن منو"
          className="fixed inset-0 z-40 bg-brand-dark/40 md:hidden"
          onClick={() => setIsMenuOpen(false)}
        />
      )}

      <aside
        id="admin-sidebar"
        className={`fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col justify-between overflow-y-auto border-l border-brand-sand/60 bg-white p-5 shadow-xl transition-transform duration-300 md:static md:z-auto md:w-64 md:max-w-none md:translate-x-0 md:shadow-sm ${
          isMenuOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div>
          <div className="mb-6 flex items-center justify-between border-b border-brand-sand/60 pb-4">
            <div>
              <span className="text-xl font-black tracking-tight text-brand-dark">
                پنل ماولا
              </span>
              <p className="mt-0.5 text-xs text-brand-bronze">
                مدیریت فروشگاه
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-brand-bronze transition hover:text-brand-dark"
              >
                فروشگاه ↗
              </Link>

              <button
                type="button"
                aria-label="بستن منو"
                className="rounded-lg p-2 text-brand-deep hover:bg-brand-cream md:hidden"
                onClick={() => setIsMenuOpen(false)}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <path d="m18 6-12 12M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <nav aria-label="منوی مدیریت" className="space-y-1">
            {ADMIN_NAV.map((item) => {
              const isActive =
                item.href === '/admin'
                  ? pathname === '/admin'
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMenuOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center rounded-lg px-3 py-3 text-sm font-medium transition ${
                    isActive
                      ? 'bg-brand-sand/40 font-semibold text-brand-dark'
                      : 'text-brand-deep hover:bg-brand-cream hover:text-brand-dark'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-8 border-t border-brand-sand/60 pt-4">
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-medium text-brand-dark">
              {currentUser.full_name || currentUser.email}
            </p>
            <p className="text-xs text-brand-bronze">مدیر سیستم</p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            خروج از حساب
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-brand-sand/60 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
          <button
            type="button"
            aria-label="باز کردن منوی مدیریت"
            aria-expanded={isMenuOpen}
            aria-controls="admin-sidebar"
            onClick={() => setIsMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-brand-dark transition hover:bg-brand-cream"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <span className="hidden text-sm font-bold text-brand-dark sm:inline">
            پنل مدیریت ماولا
          </span>

          <div className="mr-auto flex items-center gap-2">
            <AdminNotificationBell />
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-brand-bronze"
            >
              فروشگاه
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
