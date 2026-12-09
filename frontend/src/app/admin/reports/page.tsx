'use client';

import React, { useState } from 'react';
import DatePicker from 'react-multi-date-picker';
import DateObject from 'react-date-object';
import persian from 'react-date-object/calendars/persian';
import persian_fa from 'react-date-object/locales/persian_fa';
import gregorian from 'react-date-object/calendars/gregorian';
import gregorian_en from 'react-date-object/locales/gregorian_en';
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

function latinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const fa = '۰۱۲۳۴۵۶۷۸۹';
    const ar = '٠١٢٣٤٥٦٧٨٩';
    const index = fa.indexOf(digit);
    return String(index >= 0 ? index : ar.indexOf(digit));
  });
}

function tehranToday(): string {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month').padStart(2, '0')}-${get('day').padStart(2, '0')}`;
}

function jalaliToGregorian(value: string): string {
  const date = new DateObject({
    date: latinDigits(value),
    format: 'YYYY-MM-DD',
    calendar: persian,
    locale: persian_fa,
  });

  return date
    .convert(gregorian, gregorian_en)
    .format('YYYY-MM-DD');
}

function jalaliYearNow(): number {
  return Number(tehranToday().split('-')[0]);
}

interface Query {
  period: Period;
  start: string;
  end: string;
  year: number;
}

export default function AdminReportsPage() {
  const today = tehranToday();
  const todayDate = new DateObject({
    date: today,
    format: 'YYYY-MM-DD',
    calendar: persian,
    locale: persian_fa,
  });
  const startDate = new DateObject({
    date: today,
    format: 'YYYY-MM-DD',
    calendar: persian,
    locale: persian_fa,
  }).subtract(29, 'days');
  const initialStart = startDate.format('YYYY-MM-DD');
  const initialEnd = todayDate.format('YYYY-MM-DD');
  const currentYear = jalaliYearNow();

  const [period, setPeriod] = useState<Period>('daily');
  const [start, setStart] = useState(latinDigits(initialStart));
  const [end, setEnd] = useState(latinDigits(initialEnd));
  const [year, setYear] = useState(String(currentYear));
  const [applied, setApplied] = useState<Query>({
    period: 'daily',
    start: latinDigits(initialStart),
    end: latinDigits(initialEnd),
    year: currentYear,
  });
  const [formError, setFormError] = useState<string | null>(null);

  const { data, error, loading } = useData<SalesRow[]>(() => {
    if (applied.period === 'daily') {
      return api<SalesRow[]>('/reports/sales/daily', {
        query: {
          start_date: jalaliToGregorian(applied.start),
          end_date: jalaliToGregorian(applied.end),
        },
      });
    }

    if (applied.period === 'monthly') {
      return api<SalesRow[]>('/reports/sales/monthly', {
        query: { year: applied.year },
      });
    }

    return api<SalesRow[]>('/reports/sales/yearly');
  }, [applied]);

  const apply = (e: React.FormEvent) => {
    e.preventDefault();

    if (period === 'daily') {
      if (!start || !end) {
        return setFormError('بازهٔ تاریخ را کامل وارد کنید');
      }

      if (jalaliToGregorian(start) > jalaliToGregorian(end)) {
        return setFormError('تاریخ شروع نباید بعد از تاریخ پایان باشد');
      }
    }

    const y = Number(latinDigits(year));
    if (period === 'monthly' && (!Number.isInteger(y) || y < 1200 || y > 1600)) {
      return setFormError('سال شمسی نامعتبر است');
    }

    setFormError(null);
    setApplied({
      period,
      start,
      end,
      year: y || currentYear,
    });
  };

  const rows = data ?? [];
  const totalSales = rows.reduce((s, r) => s + r.total_sales, 0);
  const totalOrders = rows.reduce((s, r) => s + r.orders_count, 0);
  const average = totalOrders > 0 ? totalSales / totalOrders : 0;

  return (
    <div>
      <PageTitle
        title="گزارش فروش"
        subtitle="فروش سفارش‌های پرداخت‌شده بر اساس تقویم شمسی و ساعت تهران"
      />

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
              <label className={labelCls}>از تاریخ شمسی</label>
              <DatePicker
                value={start}
                onChange={(date) => {
                  if (date) setStart(latinDigits(date.format('YYYY-MM-DD')));
                }}
                calendar={persian}
                locale={persian_fa}
                format="YYYY-MM-DD"
                inputClass={inputCls}
                calendarPosition="bottom-right"
              />
            </div>

            <div>
              <label className={labelCls}>تا تاریخ شمسی</label>
              <DatePicker
                value={end}
                onChange={(date) => {
                  if (date) setEnd(latinDigits(date.format('YYYY-MM-DD')));
                }}
                calendar={persian}
                locale={persian_fa}
                format="YYYY-MM-DD"
                inputClass={inputCls}
                calendarPosition="bottom-right"
              />
            </div>
          </>
        )}

        {period === 'monthly' && (
          <div>
            <label className={labelCls}>سال شمسی</label>
            <input
              dir="ltr"
              inputMode="numeric"
              className={inputCls}
              value={year}
              onChange={(e) => setYear(latinDigits(e.target.value))}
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
                    <th className={thCls}>دوره شمسی</th>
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
