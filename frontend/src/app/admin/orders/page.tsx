'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { formatDateTime, formatNumber, formatPrice } from '@/lib/format';
import { ORDER_STATUS_LABEL, STATUS_BADGE } from '@/lib/orderStatus';
import type { AdminOrderList, OrderStatus } from '@/lib/types';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnGhost, inputCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

const TABS: { key: OrderStatus | ''; label: string }[] = [
  { key: '', label: 'همه' },
  { key: 'awaiting_payment', label: 'در انتظار پرداخت' },
  { key: 'paid', label: 'پرداخت‌شده' },
  { key: 'processing', label: 'در حال آماده‌سازی' },
  { key: 'shipped', label: 'ارسال‌شده' },
  { key: 'delivered', label: 'تحویل‌شده' },
  { key: 'cancelled', label: 'لغوشده' },
];

export default function AdminOrdersPage() {
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [qInput]);

  const { data, error, loading } = useData<AdminOrderList>(
    () =>
      api<AdminOrderList>('/admin/orders/', {
        query: { status: status || undefined, q: q || undefined, page, page_size: 20 },
      }),
    [status, q, page]
  );

  const counts = data?.status_counts ?? {};
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div>
      <PageTitle title="سفارش‌ها" subtitle="پیگیری، آماده‌سازی و ارسال سفارش‌های مشتریان" />

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => {
          const n = t.key === '' ? allCount : counts[t.key] ?? 0;
          const active = status === t.key;
          return (
            <button
              key={t.key || 'all'}
              type="button"
              onClick={() => {
                setStatus(t.key);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                active ? 'border-brand-dark bg-brand-dark text-brand-cream' : 'border-brand-sand bg-white hover:bg-brand-sand/40'
              }`}
            >
              {t.label} ({formatNumber(n)})
            </button>
          );
        })}
      </div>

      <Card>
        <div className="mb-4">
          <input
            className={inputCls}
            placeholder="جستجو: شماره سفارش، نام، موبایل یا کد رهگیری"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            maxLength={100}
          />
        </div>

        <ErrorBox message={error} />
        {loading && !data ? (
          <Loading />
        ) : (
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>سفارش</th>
                  <th className={thCls}>مشتری</th>
                  <th className={thCls}>شهر</th>
                  <th className={thCls}>تعداد</th>
                  <th className={thCls}>مبلغ</th>
                  <th className={thCls}>وضعیت</th>
                  <th className={thCls}>تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items ?? []).map((o) => (
                  <tr key={o.id} className="hover:bg-brand-cream/50">
                    <td className={tdCls}>
                      <Link href={`/admin/orders/${o.id}`} className="text-indigo-600 hover:underline" dir="ltr">
                        {o.id.slice(0, 8)}
                      </Link>
                    </td>
                    <td className={tdCls}>
                      {o.customer_name ?? '—'}
                      <div className="text-xs text-brand-bronze" dir="ltr">{o.customer_phone ?? ''}</div>
                    </td>
                    <td className={tdCls}>{o.shipping_city ?? '—'}</td>
                    <td className={tdCls}>{formatNumber(o.items_count)}</td>
                    <td className={tdCls}>{formatPrice(o.payable_amount)}</td>
                    <td className={tdCls}>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={STATUS_BADGE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                        {o.receipt_pending && <Badge variant="warning">رسید در انتظار بررسی</Badge>}
                      </div>
                    </td>
                    <td className={tdCls}>{formatDateTime(o.created_at)}</td>
                  </tr>
                ))}
                {data && data.items.length === 0 && (
                  <tr><td className={tdCls} colSpan={7}>سفارشی پیدا نشد.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > data.page_size && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <button className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</button>
            <span>صفحه {formatNumber(page)} از {formatNumber(totalPages)}</span>
            <button className={btnGhost} disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>بعدی</button>
          </div>
        )}
      </Card>
    </div>
  );
}
