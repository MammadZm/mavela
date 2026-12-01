'use client';

import React from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatDateTime, formatPrice, isSafeUrl } from '@/lib/format';
import type { CardPayment } from '@/lib/types';
import {
  Card, ErrorBox, Loading,
  btnDanger, btnPrimary, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

export default function PendingCardPayments() {
  const { data, error, loading, reload } = useData<CardPayment[]>(() =>
    api<CardPayment[]>('/payments/card/pending')
  );
  const action = useAction();

  const list = data ?? [];

  const review = async (p: CardPayment, approve: boolean) => {
    const msg = approve
      ? 'با تایید این رسید، وضعیت سفارش «پرداخت‌شده» می‌شود. ادامه می‌دهید؟'
      : 'این رسید رد شود؟';
    if (!window.confirm(msg)) return;
    const ok = await action.run(
      () => api(`/payments/card/${p.id}/review`, { method: 'POST', body: { approve } }),
      approve ? 'رسید تایید شد' : 'رسید رد شد'
    );
    if (ok) reload();
  };

  return (
    <Card title={`رسیدهای در انتظار بررسی (${list.length.toLocaleString('fa-IR')})`}>
      <ErrorBox message={error ?? action.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto">
          <table className={tableCls}>
            <thead>
              <tr>
                <th className={thCls}>سفارش</th>
                <th className={thCls}>مبلغ</th>
                <th className={thCls}>کد پیگیری</th>
                <th className={thCls}>رسید</th>
                <th className={thCls}>تاریخ ثبت</th>
                <th className={thCls}>عملیات</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td className={tdCls} dir="ltr">{p.order_id.slice(0, 8)}</td>
                  <td className={tdCls}>{formatPrice(p.amount)}</td>
                  <td className={tdCls} dir="ltr">{p.tracking_code ?? '—'}</td>
                  <td className={tdCls}>
                    {isSafeUrl(p.receipt_image_url) ? (
                      <a
                        href={p.receipt_image_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-indigo-600 hover:underline"
                      >
                        مشاهدهٔ رسید
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={tdCls}>{formatDateTime(p.created_at)}</td>
                  <td className={tdCls}>
                    <div className="flex gap-2">
                      <button className={btnPrimary} disabled={action.busy} onClick={() => review(p, true)}>
                        تایید
                      </button>
                      <button className={btnDanger} disabled={action.busy} onClick={() => review(p, false)}>
                        رد
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr><td className={tdCls} colSpan={6}>رسید در انتظار بررسی وجود ندارد.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
