'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatDateTime, formatNumber, formatPrice } from '@/lib/format';
import { EVENT_LABEL, ORDER_STATUS_LABEL, STATUS_BADGE } from '@/lib/orderStatus';
import ReceiptViewerButton from '@/components/ReceiptViewerButton';
import type { AdminOrderDetail, OrderStatus } from '@/lib/types';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnGhost, btnPrimary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  processing: 'شروع آماده‌سازی',
  shipped: 'ثبت ارسال و کد رهگیری',
  delivered: 'ثبت تحویل به مشتری',
  cancelled: 'لغو سفارش',
};

const PAYMENT_LABEL: Record<string, string> = {
  pending_review: 'در انتظار بررسی',
  approved: 'تأیید‌شده',
  rejected: 'ردشده',
};

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-4 border-b border-brand-sand/50 py-1.5 text-sm">
    <span className="text-brand-bronze">{label}</span>
    <span className="text-left">{children}</span>
  </div>
);

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const { data: order, error, loading, reload } = useData<AdminOrderDetail>(
    () => api<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(id)}`),
    [id]
  );
  const action = useAction();
  const noteAction = useAction();

  const [panel, setPanel] = useState<OrderStatus | null>(null);
  const [tracking, setTracking] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState<string | null>(null);

  if (loading && !order) return <Loading />;
  if (!order) return <ErrorBox message={error ?? 'سفارش یافت نشد'} />;

  const noteValue = note ?? order.admin_note ?? '';

  const submitStatus = async (target: OrderStatus) => {
    if (target === 'shipped' && !tracking.trim() && !order.tracking_code) return;
    if (target === 'cancelled' && reason.trim().length < 3) return;
    const ok = await action.run(
      () =>
        api(`/admin/orders/${order.id}/status`, {
          method: 'POST',
          body: {
            status: target,
            tracking_code: target === 'shipped' ? tracking.trim() || undefined : undefined,
            reason: target === 'cancelled' ? reason.trim() : undefined,
          },
        }),
      'وضعیت سفارش به‌روز شد'
    );
    if (ok) {
      setPanel(null);
      setTracking('');
      setReason('');
      reload();
    }
  };

  const onAction = (target: OrderStatus) => {
    if (target === 'shipped' || target === 'cancelled') {
      setPanel(panel === target ? null : target);
      return;
    }
    if (window.confirm(`«${ACTION_LABEL[target]}» ثبت شود؟ این تغییر به مشتری اعلان می‌شود.`)) {
      void submitStatus(target);
    }
  };

  const saveNote = async () => {
    const ok = await noteAction.run(
      () => api(`/admin/orders/${order.id}/note`, { method: 'PATCH', body: { admin_note: noteValue } }),
      'یادداشت ذخیره شد'
    );
    if (ok) {
      setNote(null);
      reload();
    }
  };

  const pkg = order.shipping_package as Record<string, unknown> | null;
  const waitingReview = order.status === 'awaiting_payment' && order.payments.some((p) => p.status === 'pending_review');

  return (
    <div>
      <PageTitle
        title={`سفارش ${order.id.slice(0, 8)}`}
        subtitle={`ثبت‌شده در ${formatDateTime(order.created_at)}`}
        action={<Link href="/admin/orders" className={btnGhost}>بازگشت به فهرست</Link>}
      />
      <ErrorBox message={error ?? action.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="وضعیت و اقدامات">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge variant={STATUS_BADGE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
              {order.tracking_code && <span className="text-sm" dir="ltr">کد رهگیری: {order.tracking_code}</span>}
              {order.cancel_reason && <span className="text-sm text-red-700">دلیل لغو: {order.cancel_reason}</span>}
            </div>

            {waitingReview && (
              <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                رسید این سفارش منتظر بررسی است. تأیید یا رد آن از{' '}
                <Link href="/admin/payments" className="underline">صفحه پرداخت</Link> انجام می‌شود.
              </p>
            )}

            {order.allowed_transitions.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {order.allowed_transitions.map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={action.busy}
                    onClick={() => onAction(t)}
                    className={t === 'cancelled' ? btnDanger : btnPrimary}
                  >
                    {ACTION_LABEL[t] ?? ORDER_STATUS_LABEL[t]}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-brand-bronze">برای این وضعیت اقدام دستی دیگری وجود ندارد.</p>
            )}

            {panel === 'shipped' && (
              <div className="mt-4 rounded-lg border border-brand-sand p-3">
                <label className={labelCls} htmlFor="trk">کد رهگیری مرسوله (پستکس / پست)</label>
                <input id="trk" dir="ltr" className={inputCls} value={tracking} maxLength={100} onChange={(e) => setTracking(e.target.value)} />
                <button
                  className={`${btnPrimary} mt-3`}
                  disabled={action.busy || (!tracking.trim() && !order.tracking_code)}
                  onClick={() => window.confirm('سفارش به‌عنوان ارسال‌شده ثبت و کد رهگیری برای مشتری فرستاده شود؟') && submitStatus('shipped')}
                >
                  ثبت ارسال
                </button>
              </div>
            )}

            {panel === 'cancelled' && (
              <div className="mt-4 rounded-lg border border-red-200 p-3">
                <label className={labelCls} htmlFor="rsn">دلیل لغو (برای مشتری نمایش داده می‌شود)</label>
                <textarea id="rsn" rows={2} className={inputCls} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
                <p className="mt-2 text-xs text-brand-bronze">
                  {order.inventory_status === 'consumed'
                    ? 'موجودی کالاها به انبار برمی‌گردد. بازگرداندن وجه مشتری دستی انجام می‌شود.'
                    : 'رزرو موجودی آزاد می‌شود.'}
                </p>
                <button
                  className={`${btnDanger} mt-3`}
                  disabled={action.busy || reason.trim().length < 3}
                  onClick={() => window.confirm('سفارش لغو شود؟ این کار قابل بازگشت نیست.') && submitStatus('cancelled')}
                >
                  تأیید لغو سفارش
                </button>
              </div>
            )}
          </Card>

          <Card title="اقلام سفارش">
            <div className="overflow-x-auto">
              <table className={tableCls}>
                <thead>
                  <tr>
                    <th className={thCls}>محصول</th>
                    <th className={thCls}>قیمت واحد</th>
                    <th className={thCls}>تعداد</th>
                    <th className={thCls}>جمع</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      <td className={tdCls}>
                        {i.product_title ?? '—'}
                        {i.variant_name_snapshot ? ` (${i.variant_name_snapshot})` : ''}
                      </td>
                      <td className={tdCls}>{formatPrice(i.unit_price)}</td>
                      <td className={tdCls}>{formatNumber(i.quantity)}</td>
                      <td className={tdCls}>{formatPrice(i.unit_price * i.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3">
              {order.discount_amount > 0 && (
                <Row label={`تخفیف${order.discount_code ? ` (${order.discount_code})` : ''}`}>−{formatPrice(order.discount_amount)}</Row>
              )}
              <Row label="جمع کالاها">{formatPrice(order.total_amount)}</Row>
              <Row label="هزینه ارسال">{formatPrice(order.shipping_cost)}</Row>
              <Row label="مبلغ کل"><strong>{formatPrice(order.payable_amount)}</strong></Row>
            </div>
          </Card>

          <Card title="پرداخت">
            {order.payments.length === 0 ? (
              <p className="text-sm text-brand-bronze">هنوز رسیدی ثبت نشده است.</p>
            ) : (
              <div className="space-y-3">
                {order.payments.map((p) => (
                  <div key={p.id} className="rounded-lg border border-brand-sand p-3">
                    <Row label="وضعیت"><Badge variant={p.status === 'approved' ? 'success' : p.status === 'rejected' ? 'danger' : 'warning'}>{PAYMENT_LABEL[p.status] ?? p.status}</Badge></Row>
                    <Row label="مبلغ">{formatPrice(p.amount)}</Row>
                    <Row label="کارت مقصد"><span dir="ltr">{p.destination_card_number ?? '—'}</span></Row>
                    <Row label="۴ رقم آخر کارت مبدأ"><span dir="ltr">{p.source_card_last4 ?? '—'}</span></Row>
                    <Row label="کد پیگیری"><span dir="ltr">{p.tracking_code ?? '—'}</span></Row>
                    <Row label="ثبت رسید">{formatDateTime(p.created_at)}</Row>
                    <div className="pt-2 text-sm"><ReceiptViewerButton url={p.receipt_image_url} /></div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="تاریخچه سفارش">
            <ol className="space-y-2 text-sm">
              {order.events.map((e, idx) => (
                <li key={idx} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-brand-sand/50 pb-2">
                  <span>
                    {EVENT_LABEL[e.action] ?? e.action}
                    {e.action === 'status_changed' && e.to_status
                      ? `: ${ORDER_STATUS_LABEL[e.to_status as OrderStatus] ?? e.to_status}`
                      : ''}
                    <span className="mr-2 text-xs text-brand-bronze">
                      ({e.actor_role === 'admin' ? 'مدیر' : e.actor_role === 'customer' ? 'مشتری' : 'سیستم'})
                    </span>
                    {e.note && <span className="mr-2 text-xs text-brand-bronze">— {e.note}</span>}
                  </span>
                  <span className="text-xs text-brand-bronze">{formatDateTime(e.created_at)}</span>
                </li>
              ))}
              {order.events.length === 0 && <li className="text-brand-bronze">رویدادی ثبت نشده است.</li>}
            </ol>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="مشتری و گیرنده">
            <Row label="حساب مشتری">{order.customer_name ?? '—'}</Row>
            <Row label="موبایل حساب"><span dir="ltr">{order.customer_phone ?? '—'}</span></Row>
            <Row label="گیرنده">{order.recipient_name ?? '—'}</Row>
            <Row label="موبایل گیرنده"><span dir="ltr">{order.recipient_phone ?? '—'}</span></Row>
            <p className="mt-3 text-sm leading-7">
              {order.shipping_province}، {order.shipping_city}، {order.shipping_address}
              <br />
              کد پستی: <span dir="ltr">{order.shipping_postal_code ?? '—'}</span>
            </p>
          </Card>

          <Card title="ارسال">
            <Row label="سرویس">{order.shipping_service_name ?? '—'}</Row>
            <Row label="زمان تحویل">{order.shipping_eta ?? '—'}</Row>
            <Row label="روش تحویل به پستکس">{order.shipping_collection_type ?? '—'}</Row>
            {pkg && (
              <Row label="بسته">
                <span dir="ltr">
                  {String(pkg.length ?? '?')}×{String(pkg.width ?? '?')}×{String(pkg.height ?? '?')} cm · {formatNumber(Number(pkg.weight_grams ?? 0))} g
                </span>
              </Row>
            )}
            <Row label="تاریخ ارسال">{order.shipped_at ? formatDateTime(order.shipped_at) : '—'}</Row>
            <Row label="تاریخ تحویل">{order.delivered_at ? formatDateTime(order.delivered_at) : '—'}</Row>
          </Card>

          <Card title="یادداشت مدیر (برای مشتری نمایش داده نمی‌شود)">
            <ErrorBox message={noteAction.error} />
            <textarea className={inputCls} rows={4} maxLength={1000} value={noteValue} onChange={(e) => setNote(e.target.value)} />
            <button className={`${btnPrimary} mt-3`} disabled={noteAction.busy || note === null} onClick={saveNote}>
              ذخیره یادداشت
            </button>
            {noteAction.ok && <span className="mr-3 text-sm text-emerald-700">{noteAction.ok}</span>}
          </Card>
        </div>
      </div>
    </div>
  );
}
