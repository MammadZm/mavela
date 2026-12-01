'use client';

import React, { useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { formatNumber, formatPrice } from '@/lib/format';
import type { SalesRow } from '@/lib/types';
import {
  Card, ErrorBox, Loading, PageTitle, StatCard,
  btnPrimary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

type Period = 'daily' | 'monthly' | 'yearly';

const PERIOD_LABEL: Record<Period, string> = {
  daily: 'روزانه',
  monthly: 'ماهانه',
  yearly: 'سالانه',
};

function toIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d + n);
  return toIsoDate(date);
}

interface Query {
  period: Period;
  start: string;
  end: string;
  year: number;
}

export default function AdminReportsPage() {
  const today = new Date();
  const [period, setPeriod] = useState<Period>('daily');
  const [start, setStart] = useState(toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)));
  const [end, setEnd] = useState(toIsoDate(today));
  const [year, setYear] = useState(String(today.getFullYear()));
  const [applied, setApplied] = useState<Query>({
    period: 'daily',
    start: toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)),
    end: toIsoDate(today),
    year: today.getFullYear(),
  });
  const [formError, setFormError] = useState<string | null>(null);

  const { data, error, loading } = useData<SalesRow[]>(() => {
    if (applied.period === 'daily') {
      // بک‌اند با شرط created_at <= end_date روز پایانی را حذف می‌کند؛
      // پس یک روز به انتها اضافه می‌کنیم تا روز انتخاب‌شده هم بیاید
      return api<SalesRow[]>('/reports/sales/daily', {
        query: { start_date: applied.start, end_date: addDays(applied.end, 1) },
      });
    }
    if (applied.period === 'monthly') {
      return api<SalesRow[]>('/reports/sales/monthly', { query: { year: applied.year } });
    }
    return api<SalesRow[]>('/reports/sales/yearly');
  }, [applied]);

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (period === 'daily') {
      if (!start || !end) return setFormError('بازهٔ تاریخ را کامل وارد کنید');
      if (start > end) return setFormError('تاریخ شروع نباید بعد از تاریخ پایان باشد');
    }
    const y = Number(year);
    if (period === 'monthly' && (!Number.isInteger(y) || y < 2000 || y > 2100)) {
      return setFormError('سال میلادی نامعتبر است');
    }
    setFormError(null);
    setApplied({ period, start, end, year: y || today.getFullYear() });
  };

  const rows = data ?? [];
  const totalSales = rows.reduce((s, r) => s + r.total_sales, 0);
  const totalOrders = rows.reduce((s, r) => s + r.orders_count, 0);
  const average = totalOrders > 0 ? totalSales / totalOrders : 0;

  return (
    <div>
      <PageTitle title="گزارش فروش" subtitle="فروش سفارش‌های پرداخت‌شده بر اساس تقویم میلادی" />

      <form onSubmit={apply} className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className={labelCls}>نوع گزارش</label>
          <select
            className={inputCls}
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
          >
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
              <option key={p} value={p}>{PERIOD_LABEL[p]}</option>
            ))}
          </select>
        </div>

        {period === 'daily' && (
          <>
            <div>
              <label className={labelCls}>از تاریخ</label>
              <input type="date" dir="ltr" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>تا تاریخ</label>
              <input type="date" dir="ltr" className={inputCls} value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </>
        )}

        {period === 'monthly' && (
          <div>
            <label className={labelCls}>سال (میلادی)</label>
            <input
              dir="ltr"
              inputMode="numeric"
              className={inputCls}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </div>
        )}

        <button type="submit" className={btnPrimary}>نمایش گزارش</button>
      </form>

      <ErrorBox message={formError ?? error} />

      {loading ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard title="جمع فروش" value={formatPrice(totalSales)} />
            <StatCard title="تعداد سفارش" value={formatNumber(totalOrders)} />
            <StatCard title="میانگین هر سفارش" value={formatPrice(Math.round(average))} />
          </div>

          <Card title={`نمودار فروش ${PERIOD_LABEL[applied.period]}`}>
            {rows.length === 0 ? (
              <p className="text-sm text-slate-500">در این بازه فروشی ثبت نشده است.</p>
            ) : (
              <div dir="ltr" className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows} margin={{ top: 8, right: 16, left: 16, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v: number) => v.toLocaleString('en-US')}
                      width={90}
                    />
                    <Tooltip
                      formatter={(v: number) => [formatPrice(v), 'فروش']}
                      labelFormatter={(l: string) => String(l)}
                    />
                    <Bar dataKey="total_sales" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card title="جدول جزئیات">
            <div className="overflow-x-auto">
              <table className={tableCls}>
                <thead>
                  <tr>
                    <th className={thCls}>دوره</th>
                    <th className={thCls}>تعداد سفارش</th>
                    <th className={thCls}>جمع فروش</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.period}>
                      <td className={tdCls} dir="ltr">{r.period}</td>
                      <td className={tdCls}>{formatNumber(r.orders_count)}</td>
                      <td className={tdCls}>{formatPrice(r.total_sales)}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr><td className={tdCls} colSpan={3}>داده‌ای وجود ندارد.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
