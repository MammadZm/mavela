'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, errMsg } from '@/lib/api';
import { setToken } from '@/lib/auth';
import type { TokenResponse, User } from '@/lib/types';
import { inputCls, labelCls, btnPrimary, ErrorBox } from '@/components/admin/ui';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api<TokenResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setToken(res.access_token);

      // نقش را همین‌جا بررسی می‌کنیم تا مشتری عادی وارد پنل نشود
      const me = await api<User>('/auth/me');
      if (me.role !== 'admin') {
        localStorage.removeItem('shop_admin_token');
        setError('این حساب دسترسی مدیریت ندارد');
        return;
      }
      router.replace('/admin');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-1 text-xl font-bold text-slate-900">ورود به پنل مدیریت</h1>
        <p className="mb-6 text-sm text-slate-500">با حساب مدیر وارد شوید.</p>

        <ErrorBox message={error} />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelCls} htmlFor="email">ایمیل</label>
            <input
              id="email"
              type="email"
              dir="ltr"
              required
              autoComplete="username"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="password">رمز عبور</label>
            <input
              id="password"
              type="password"
              dir="ltr"
              required
              autoComplete="current-password"
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" disabled={loading} className={`${btnPrimary} w-full`}>
            {loading ? 'در حال ورود...' : 'ورود'}
          </button>
        </form>
      </div>
    </div>
  );
}
