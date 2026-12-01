'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ADMIN_NAV } from '@/lib/config';
import { api } from '@/lib/api';
import { clearToken, getToken } from '@/lib/auth';
import type { User } from '@/lib/types';
import { Loading } from '@/components/admin/ui';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isVerifying, setIsVerifying] = useState(true);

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

  const handleLogout = () => {
    clearToken();
    router.replace('/admin/login');
  };

  if (isLoginPage) {
    return <main className="min-h-screen bg-slate-50">{children}</main>;
  }

  if (isVerifying || !currentUser) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <Loading text="در حال بررسی دسترسی مدیریت..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-800">
      <aside className="flex w-64 shrink-0 flex-col justify-between border-l border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <span className="text-xl font-black tracking-tight text-indigo-600">پنل ماولا</span>
              <p className="mt-0.5 text-xs text-slate-400">مدیریت فروشگاه</p>
            </div>
            <Link href="/" target="_blank" className="text-xs text-slate-500 transition hover:text-indigo-600">
              فروشگاه ↗
            </Link>
          </div>

          <nav className="space-y-1">
            {ADMIN_NAV.map((item) => {
              const isActive =
                item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-indigo-50 font-semibold text-indigo-600'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-medium text-slate-800">
              {currentUser.full_name || currentUser.email}
            </p>
            <p className="text-xs text-slate-400">مدیر سیستم</p>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            خروج از حساب
          </button>
        </div>
      </aside>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl p-8">{children}</div>
      </div>
    </div>
  );
}
