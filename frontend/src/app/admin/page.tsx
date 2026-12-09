'use client';

import React from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { formatNumber, formatPrice } from '@/lib/format';
import type { CardPayment, Product, SalesRow } from '@/lib/types';
import { Card, ErrorBox, Loading, PageTitle, StatCard } from '@/components/admin/ui';

interface DashboardData {
  lowStock: Product[];
  outOfStock: Product[];
  pending: CardPayment[];
  monthly: SalesRow[];
}

export default function AdminDashboardPage() {
  const yearPart = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
  })
    .formatToParts(new Date())
    .find((part) => part.type === 'year')?.value;

  const year = Number(yearPart);

  const { data, error, loading } = useData<DashboardData>(async () => {
    const [lowStock, outOfStock, pending, monthly] = await Promise.all([
      api<Product[]>('/products/low-stock'),
      api<Product[]>('/products/out-of-stock'),
      api<CardPayment[]>('/payments/card/pending'),
      api<SalesRow[]>('/reports/sales/monthly', { query: { year } }),
    ]);
    return { lowStock, outOfStock, pending, monthly };
  });

  if (loading) return <Loading />;
  if (error) return <ErrorBox message={error} />;
  if (!data) return null;

  const totalSales = data.monthly.reduce((s, r) => s + r.total_sales, 0);
  const totalOrders = data.monthly.reduce((s, r) => s + r.orders_count, 0);

  return (
    <div>
      <PageTitle title="داشبورد" subtitle="خلاصهٔ وضعیت فروشگاه" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="محصولات کم‌موجود" value={formatNumber(data.lowStock.length)} />
        <StatCard title="محصولات تمام‌شده" value={formatNumber(data.outOfStock.length)} />
        <StatCard title="پرداخت‌های در انتظار بررسی" value={formatNumber(data.pending.length)} />
        <StatCard
          title={`فروش امسال (شمسی ${year})`}
          value={formatPrice(totalSales)}
          subtitle={`${formatNumber(totalOrders)} سفارش پرداخت‌شده`}
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="نیازمند اقدام">
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/admin/inventory" className="text-indigo-600 hover:underline">
                بررسی موجودی و ثبت سفارش خرید
              </Link>
            </li>
            <li>
              <Link href="/admin/payments" className="text-indigo-600 hover:underline">
                تایید یا رد رسیدهای کارت‌به‌کارت
              </Link>
            </li>
            <li>
              <Link href="/admin/reports" className="text-indigo-600 hover:underline">
                گزارش کامل فروش
              </Link>
            </li>
          </ul>
        </Card>

        <Card title="فروش ماهانه">
          {data.monthly.length === 0 ? (
            <p className="text-sm text-slate-500">هنوز فروشی ثبت نشده است.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {data.monthly.map((r) => (
                <li key={r.period} className="flex justify-between">
                  <span dir="ltr">{r.period}</span>
                  <span>{formatPrice(r.total_sales)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
