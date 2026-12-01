'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { formatDate } from '@/lib/format';
import type { User } from '@/lib/types';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnPrimary, inputCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

export default function AdminUsersPage() {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');

  const { data, error, loading } = useData<User[]>(
    () => api<User[]>('/users/', { query: { search } }),
    [search]
  );

  return (
    <div>
      <PageTitle title="کاربران" subtitle="فهرست فقط‌خواندنی کاربران" />

      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(input.trim());
        }}
      >
        <input
          className={inputCls}
          placeholder="جست‌وجو در نام، ایمیل یا تلفن"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className={btnPrimary}>جست‌وجو</button>
      </form>

      <ErrorBox message={error} />
      {loading ? (
        <Loading />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>نام</th>
                  <th className={thCls}>ایمیل</th>
                  <th className={thCls}>تلفن</th>
                  <th className={thCls}>نقش</th>
                  <th className={thCls}>وضعیت</th>
                  <th className={thCls}>تاریخ عضویت</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((u) => (
                  <tr key={u.id}>
                    <td className={tdCls}>{u.full_name}</td>
                    <td className={tdCls} dir="ltr">{u.email}</td>
                    <td className={tdCls} dir="ltr">{u.phone_number ?? '—'}</td>
                    <td className={tdCls}>
                      <Badge variant={u.role === 'admin' ? 'primary' : 'neutral'}>
                        {u.role === 'admin' ? 'مدیر' : 'مشتری'}
                      </Badge>
                    </td>
                    <td className={tdCls}>
                      <Badge variant={u.is_active ? 'success' : 'danger'}>
                        {u.is_active ? 'فعال' : 'غیرفعال'}
                      </Badge>
                    </td>
                    <td className={tdCls}>{formatDate(u.created_at)}</td>
                  </tr>
                ))}
                {(data ?? []).length === 0 && (
                  <tr>
                    <td className={tdCls} colSpan={6}>کاربری یافت نشد.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
