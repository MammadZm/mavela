'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatDateTime, formatNumber, formatPrice, localInputToIso, parseNumber } from '@/lib/format';
import type { DiscountCode } from '@/lib/types';
import { Modal } from '@/components/admin/Modal';
import JalaliDatePicker from '@/components/admin/JalaliDatePicker';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

interface Form {
  code: string;
  discount_type: 'percent' | 'fixed';
  value: string;
  min_purchase_amount: string;
  max_uses: string;
  expires_at: string; // مقدار datetime-local
  is_active: boolean;
}

const emptyForm: Form = {
  code: '',
  discount_type: 'percent',
  value: '',
  min_purchase_amount: '0',
  max_uses: '',
  expires_at: '',
  is_active: true,
};

/** ISO را به مقدار قابل‌قبول برای input از نوع datetime-local (به وقت محلی مرورگر) تبدیل می‌کند */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export default function AdminDiscountsPage() {
  const { data, error, loading, reload } = useData<DiscountCode[]>(() =>
    api<DiscountCode[]>('/discount-codes/')
  );
  const action = useAction();

  const [editing, setEditing] = useState<DiscountCode | 'new' | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);

  const list = data ?? [];
  const isNew = editing === 'new';

  const openNew = () => {
    setForm(emptyForm);
    setFormError(null);
    action.setError(null);
    setEditing('new');
  };

  const openEdit = (d: DiscountCode) => {
    setForm({
      code: d.code,
      discount_type: d.discount_type,
      value: String(d.discount_type === 'percent' ? d.percent_off ?? '' : d.amount_off ?? ''),
      min_purchase_amount: String(d.min_purchase_amount),
      max_uses: d.max_uses === null ? '' : String(d.max_uses),
      expires_at: isoToLocalInput(d.expires_at),
      is_active: d.is_active,
    });
    setFormError(null);
    action.setError(null);
    setEditing(d);
  };

  const close = () => {
    setEditing(null);
    setFormError(null);
    action.setError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();

    let maxUses: number | null = null;
    if (form.max_uses.trim() !== '') {
      const m = parseNumber(form.max_uses);
      if (m === null || m <= 0 || !Number.isInteger(m)) {
        return setFormError('حداکثر استفاده باید عدد صحیح و بزرگ‌تر از صفر باشد');
      }
      maxUses = m;
    }
    const expiresAt = localInputToIso(form.expires_at);

    if (!isNew) {
      // بک‌اند در ویرایش فقط این سه فیلد را می‌پذیرد
      setFormError(null);
      const target = editing as DiscountCode;
      const ok = await action.run(
        () =>
          api(`/discount-codes/${target.id}`, {
            method: 'PUT',
            body: { is_active: form.is_active, max_uses: maxUses, expires_at: expiresAt },
          }),
        'ذخیره شد'
      );
      if (ok) {
        close();
        reload();
      }
      return;
    }

    const value = parseNumber(form.value);
    const min = parseNumber(form.min_purchase_amount);
    if (!form.code.trim()) return setFormError('کد تخفیف را وارد کنید');
    if (value === null || value <= 0) return setFormError('مقدار تخفیف باید بزرگ‌تر از صفر باشد');
    if (form.discount_type === 'percent' && value > 100) {
      return setFormError('درصد تخفیف نباید بیشتر از ۱۰۰ باشد');
    }
    if (min === null || min < 0) return setFormError('حداقل خرید نامعتبر است');
    setFormError(null);

    const body = {
      code: form.code.trim(),
      discount_type: form.discount_type,
      percent_off: form.discount_type === 'percent' ? value : null,
      amount_off: form.discount_type === 'fixed' ? value : null,
      min_purchase_amount: min,
      max_uses: maxUses,
      expires_at: expiresAt,
    };
    const ok = await action.run(
      () => api('/discount-codes/', { method: 'POST', body }),
      'کد تخفیف ساخته شد'
    );
    if (ok) {
      close();
      reload();
    }
  };

  const toggle = async (d: DiscountCode) => {
    const ok = await action.run(
      () => api(`/discount-codes/${d.id}`, { method: 'PUT', body: { is_active: !d.is_active } }),
      d.is_active ? 'غیرفعال شد' : 'فعال شد'
    );
    if (ok) reload();
  };

  const remove = async (d: DiscountCode) => {
    if (!window.confirm(`کد «${d.code}» حذف شود؟`)) return;
    const ok = await action.run(() => api(`/discount-codes/${d.id}`, { method: 'DELETE' }), 'حذف شد');
    if (ok) reload();
  };

  const isExpired = (d: DiscountCode) => !!d.expires_at && new Date(d.expires_at) < new Date();

  return (
    <div>
      <PageTitle
        title="تخفیف و جشنواره"
        subtitle="کدهای تخفیف درصدی یا مبلغ ثابت"
        action={<button className={btnPrimary} onClick={openNew}>کد تخفیف جدید</button>}
      />

      <ErrorBox message={error ?? (editing ? null : action.error)} />
      {action.ok && !editing && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading ? (
        <Loading />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>کد</th>
                  <th className={thCls}>مقدار</th>
                  <th className={thCls}>حداقل خرید</th>
                  <th className={thCls}>استفاده</th>
                  <th className={thCls}>انقضا</th>
                  <th className={thCls}>وضعیت</th>
                  <th className={thCls}>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {list.map((d) => (
                  <tr key={d.id}>
                    <td className={tdCls} dir="ltr">{d.code}</td>
                    <td className={tdCls}>
                      {d.discount_type === 'percent'
                        ? `${formatNumber(d.percent_off, 2).replace(/٫00$/, '')}٪`
                        : formatPrice(d.amount_off)}
                    </td>
                    <td className={tdCls}>{formatPrice(d.min_purchase_amount)}</td>
                    <td className={tdCls}>
                      {formatNumber(d.used_count)}
                      {d.max_uses !== null && ` / ${formatNumber(d.max_uses)}`}
                    </td>
                    <td className={tdCls}>{d.expires_at ? formatDateTime(d.expires_at) : 'بدون انقضا'}</td>
                    <td className={tdCls}>
                      {isExpired(d) ? (
                        <Badge variant="danger">منقضی</Badge>
                      ) : (
                        <Badge variant={d.is_active ? 'success' : 'neutral'}>
                          {d.is_active ? 'فعال' : 'غیرفعال'}
                        </Badge>
                      )}
                    </td>
                    <td className={tdCls}>
                      <div className="flex gap-2">
                        <button className={btnGhost} disabled={action.busy} onClick={() => toggle(d)}>
                          {d.is_active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                        </button>
                        <button className={btnGhost} onClick={() => openEdit(d)}>ویرایش</button>
                        <button className={btnDanger} disabled={action.busy} onClick={() => remove(d)}>حذف</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {list.length === 0 && (
                  <tr><td className={tdCls} colSpan={7}>کد تخفیفی ثبت نشده است.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={editing !== null}
        title={isNew ? 'کد تخفیف جدید' : 'ویرایش کد تخفیف'}
        onClose={close}
      >
        <ErrorBox message={formError ?? action.error} />
        <form onSubmit={save} className="space-y-4">
          {!isNew && (
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              بک‌اند در ویرایش فقط فعال‌بودن، حداکثر استفاده و تاریخ انقضا را می‌پذیرد. برای تغییر کد، نوع یا مقدار
              تخفیف، کد را غیرفعال کنید و کد جدید بسازید.
            </p>
          )}
          <div>
            <label className={labelCls}>کد</label>
            <input
              className={inputCls}
              dir="ltr"
              required
              disabled={!isNew}
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>نوع تخفیف</label>
              <select
                className={inputCls}
                disabled={!isNew}
                value={form.discount_type}
                onChange={(e) =>
                  setForm((f) => ({ ...f, discount_type: e.target.value as 'percent' | 'fixed' }))
                }
              >
                <option value="percent">درصدی</option>
                <option value="fixed">مبلغ ثابت</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>
                {form.discount_type === 'percent' ? 'درصد تخفیف' : 'مبلغ تخفیف (تومان)'}
              </label>
              <input
                className={inputCls}
                inputMode="decimal"
                disabled={!isNew}
                value={form.value}
                onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>حداقل مبلغ خرید (تومان)</label>
              <input
                className={inputCls}
                inputMode="decimal"
                disabled={!isNew}
                value={form.min_purchase_amount}
                onChange={(e) => setForm((f) => ({ ...f, min_purchase_amount: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>حداکثر دفعات استفاده</label>
              <input
                className={inputCls}
                inputMode="numeric"
                placeholder="نامحدود"
                value={form.max_uses}
                onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>تاریخ انقضا (اختیاری)</label>
            <JalaliDatePicker
              className={inputCls}
              value={form.expires_at}
              withTime
              placeholder="تاریخ و ساعت شمسی"
              onChange={(value) => setForm((f) => ({ ...f, expires_at: value }))}
            />
          </div>
          {!isNew && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              />
              کد فعال باشد
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={close}>انصراف</button>
            <button type="submit" className={btnPrimary} disabled={action.busy}>
              {action.busy ? 'در حال ذخیره...' : 'ذخیره'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
