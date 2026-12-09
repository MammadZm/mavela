'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { getToken, clearToken } from '@/lib/auth';
import { useData } from '@/lib/useData';
import { Supplier, PurchaseReport } from '@/lib/purchase-types';
import { formatDate } from '@/lib/format';
import JalaliDatePicker from '@/components/admin/JalaliDatePicker';
import {
  Card, ErrorBox, Loading, PageTitle, StatCard,
  btnPrimary, btnSecondary, inputCls, labelCls, tableCls, thCls, tdCls,
} from '@/components/admin/ui';

const money = (v: string | number) =>
  Number(v || 0).toLocaleString('fa-IR', { maximumFractionDigits: 2 }) + ' تومان';

export default function AdminPurchaseReportsPage() {
  const suppliers = useData(() => api<Supplier[]>('/admin/purchases/suppliers'));
  const [supplierId, setSupplierId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('');
  const query = { supplier_id: supplierId || undefined, start_date: startDate || undefined,
    end_date: endDate || undefined, status: status || undefined };
  const report = useData(() => api<PurchaseReport>('/admin/purchases/reports', { query }),
    [supplierId, startDate, endDate, status]);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportExcel = async () => {
    setExportError(null);
    if (startDate && endDate && startDate > endDate) {
      setExportError('تاریخ شروع نباید بعد از تاریخ پایان باشد');
      return;
    }
    const qs = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => { if (v) qs.set(k, v); });
    const base = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api').replace(/\/$/, '');
    const token = getToken();
    const response = await fetch(`${base}/admin/purchases/reports/export.xlsx?${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      clearToken();
      window.location.href = '/admin/login';
      return;
    }
    if (!response.ok) {
      setExportError('دریافت فایل Excel ناموفق بود');
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mavela-purchase-report.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const summary = report.data?.summary;

  return (
    <div>
      <PageTitle title="گزارش تفصیلی خرید" subtitle="گزارش خرید، پرداخت‌ها و مانده بدهی تأمین‌کنندگان" />
      <ErrorBox message={report.error ?? suppliers.error ?? exportError} />

      <Card title="فیلتر گزارش">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className={labelCls}>تأمین‌کننده</label>
            <select className={inputCls} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">همه تأمین‌کنندگان</option>
              {(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div><label className={labelCls}>از تاریخ</label><JalaliDatePicker className={inputCls}
            value={startDate} onChange={setStartDate} placeholder="از تاریخ شمسی" /></div>
          <div><label className={labelCls}>تا تاریخ</label><JalaliDatePicker className={inputCls}
            value={endDate} onChange={setEndDate} placeholder="تا تاریخ شمسی" /></div>
          <div>
            <label className={labelCls}>وضعیت فاکتور</label>
            <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">همه وضعیت‌ها</option>
              <option value="draft">پیش‌نویس</option><option value="received">دریافت‌شده</option>
              <option value="cancelled">لغوشده</option>
            </select>
          </div>
          <div className="flex items-end"><button className={btnSecondary} onClick={() => {
            setSupplierId(''); setStartDate(''); setEndDate(''); setStatus('');
          }}>پاک‌کردن فیلترها</button></div>
        </div>
        <div className="mt-3"><button className={btnPrimary} onClick={exportExcel}>دانلود گزارش Excel</button></div>
      </Card>

      {report.loading ? <Loading /> : summary && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title="تعداد فاکتورها" value={summary.invoice_count.toLocaleString('fa-IR')} />
          <StatCard title="مجموع خرید" value={money(summary.purchase_total)} />
          <StatCard title="مجموع پرداخت" value={money(summary.paid_total)} />
          <StatCard title="مانده بدهی" value={money(summary.remaining_total)} />
        </div>
      )}

      <Card title="مانده حساب تأمین‌کنندگان">
        {report.loading ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead><tr><th className={thCls}>تأمین‌کننده</th><th className={thCls}>خرید</th>
                <th className={thCls}>پرداخت</th><th className={thCls}>مانده</th></tr></thead>
              <tbody>
                {(report.data?.suppliers ?? []).map((s) => <tr key={s.supplier_id}>
                  <td className={tdCls}>{s.supplier_name}</td><td className={tdCls}>{money(s.purchase_total)}</td>
                  <td className={tdCls}>{money(s.paid_total)}</td><td className={tdCls}>{money(s.remaining_total)}</td>
                </tr>)}
                {(report.data?.suppliers ?? []).length === 0 && <tr><td className={tdCls} colSpan={4}>داده‌ای برای این فیلتر وجود ندارد.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="جزئیات فاکتورها، اقلام و پرداخت‌ها">
        {report.loading ? <Loading /> : (
          <div className="space-y-4">
            {(report.data?.invoices ?? []).map((inv) => (
              <details key={inv.id} className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer">
                  <strong>{inv.supplier_name}</strong> — فاکتور {inv.invoice_number || 'بدون شماره'} — {formatDate(inv.invoice_date)}
                  <span className="mr-2">{money(inv.total_amount)}</span>
                </summary>
                <div className="mt-3 space-y-2 text-sm">
                  <p>تماس: {inv.supplier_phone || '—'} | ایمیل: {inv.supplier_email || '—'}</p>
                  <p>نشانی: {inv.supplier_address || '—'}</p>
                  <p>وضعیت: {inv.status} | تخفیف: {money(inv.discount_amount)} | هزینه اضافی: {money(inv.extra_cost)}</p>
                  <p>پرداخت‌شده: {money(inv.paid_amount)} | مانده: {money(inv.remaining_amount)}</p>
                  {inv.notes && <p>یادداشت فاکتور: {inv.notes}</p>}
                  <h4 className="font-semibold">اقلام</h4>
                  <div className="overflow-x-auto">
                    <table className={tableCls}><thead><tr>
                      <th className={thCls}>محصول</th><th className={thCls}>تعداد</th>
                      <th className={thCls}>قیمت واحد</th><th className={thCls}>تخفیف</th><th className={thCls}>جمع</th>
                    </tr></thead><tbody>
                      {inv.items.map((it, i) => <tr key={`${it.product_id}-${i}`}>
                        <td className={tdCls}>{it.product_title}{it.variant_name_snapshot ? ` — ${it.variant_name_snapshot}` : ''}{it.variant_color_number_snapshot ? ` (${it.variant_color_number_snapshot})` : ''}</td><td className={tdCls}>{it.quantity.toLocaleString('fa-IR')}</td>
                        <td className={tdCls}>{money(it.unit_cost)}</td><td className={tdCls}>{money(it.discount_amount)}</td>
                        <td className={tdCls}>{money(it.line_total)}</td>
                      </tr>)}
                    </tbody></table>
                  </div>
                  <h4 className="font-semibold">پرداخت‌ها</h4>
                  <div className="overflow-x-auto">
                    <table className={tableCls}><thead><tr>
                      <th className={thCls}>تاریخ</th><th className={thCls}>مبلغ</th>
                      <th className={thCls}>روش</th><th className={thCls}>پیگیری</th><th className={thCls}>یادداشت</th>
                    </tr></thead><tbody>
                      {inv.payments.map((p, i) => <tr key={`${formatDate(p.payment_date)}-${i}`}>
                        <td className={tdCls}>{formatDate(p.payment_date)}</td><td className={tdCls}>{money(p.amount)}</td>
                        <td className={tdCls}>{p.method}</td><td className={tdCls}>{p.reference || '—'}</td>
                        <td className={tdCls}>{p.notes || '—'}</td>
                      </tr>)}
                      {inv.payments.length === 0 && <tr><td className={tdCls} colSpan={5}>پرداختی ثبت نشده است.</td></tr>}
                    </tbody></table>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
