'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatCardNumber, toEnDigits } from '@/lib/format';
import type { CardDestination } from '@/lib/types';
import { Modal } from '@/components/admin/Modal';
import {
  Badge, Card, ErrorBox, Loading,
  btnDanger, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

interface Form {
  card_number: string;
  owner_name: string;
  bank_name: string;
  is_active: boolean;
}

const emptyForm: Form = { card_number: '', owner_name: '', bank_name: '', is_active: true };

export default function CardDestinations() {
  const { data, error, loading, reload } = useData<CardDestination[]>(() =>
    api<CardDestination[]>('/payments/card/destinations/all')
  );
  const action = useAction();

  const [editing, setEditing] = useState<CardDestination | 'new' | null>(null);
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

  const openEdit = (d: CardDestination) => {
    setForm({
      card_number: d.card_number,
      owner_name: d.owner_name,
      bank_name: d.bank_name ?? '',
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
    const digits = toEnDigits(form.card_number).replace(/\D/g, '');
    if (digits.length !== 16) return setFormError('شماره کارت باید ۱۶ رقم باشد');
    if (!form.owner_name.trim()) return setFormError('نام صاحب کارت را وارد کنید');
    setFormError(null);

    const base = {
      card_number: digits,
      owner_name: form.owner_name.trim(),
      bank_name: form.bank_name.trim() || null,
    };
    const ok = await action.run(
      () =>
        isNew
          ? api('/payments/card/destinations', { method: 'POST', body: base })
          : api(`/payments/card/destinations/${(editing as CardDestination).id}`, {
              method: 'PUT',
              body: { ...base, is_active: form.is_active },
            }),
      'ذخیره شد'
    );
    if (ok) {
      close();
      reload();
    }
  };

  const toggle = async (d: CardDestination) => {
    const ok = await action.run(
      () =>
        api(`/payments/card/destinations/${d.id}`, {
          method: 'PUT',
          body: { is_active: !d.is_active },
        }),
      d.is_active ? 'غیرفعال شد' : 'فعال شد'
    );
    if (ok) reload();
  };

  const remove = async (d: CardDestination) => {
    if (!window.confirm('این کارت مقصد حذف شود؟')) return;
    const ok = await action.run(
      () => api(`/payments/card/destinations/${d.id}`, { method: 'DELETE' }),
      'حذف شد'
    );
    if (ok) reload();
  };

  return (
    <Card
      title="کارت‌های مقصد (کارت‌به‌کارت)"
      action={<button className={btnPrimary} onClick={openNew}>کارت جدید</button>}
    >
      <ErrorBox message={error ?? (editing ? null : action.error)} />
      {action.ok && !editing && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto">
          <table className={tableCls}>
            <thead>
              <tr>
                <th className={thCls}>شماره کارت</th>
                <th className={thCls}>صاحب کارت</th>
                <th className={thCls}>بانک</th>
                <th className={thCls}>وضعیت</th>
                <th className={thCls}>عملیات</th>
              </tr>
            </thead>
            <tbody>
              {list.map((d) => (
                <tr key={d.id}>
                  <td className={tdCls}>{formatCardNumber(d.card_number)}</td>
                  <td className={tdCls}>{d.owner_name}</td>
                  <td className={tdCls}>{d.bank_name ?? '—'}</td>
                  <td className={tdCls}>
                    <Badge variant={d.is_active ? 'success' : 'neutral'}>
                      {d.is_active ? 'فعال' : 'غیرفعال'}
                    </Badge>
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
                <tr><td className={tdCls} colSpan={5}>کارت مقصدی ثبت نشده است.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={editing !== null}
        title={isNew ? 'کارت مقصد جدید' : 'ویرایش کارت مقصد'}
        onClose={close}
      >
        <ErrorBox message={formError ?? action.error} />
        <form onSubmit={save} className="space-y-4">
          <div>
            <label className={labelCls}>شماره کارت (۱۶ رقم)</label>
            <input
              className={inputCls}
              dir="ltr"
              inputMode="numeric"
              required
              value={form.card_number}
              onChange={(e) => setForm((f) => ({ ...f, card_number: e.target.value }))}
            />
          </div>
          <div>
            <label className={labelCls}>نام صاحب کارت</label>
            <input
              className={inputCls}
              required
              value={form.owner_name}
              onChange={(e) => setForm((f) => ({ ...f, owner_name: e.target.value }))}
            />
          </div>
          <div>
            <label className={labelCls}>نام بانک (اختیاری)</label>
            <input
              className={inputCls}
              value={form.bank_name}
              onChange={(e) => setForm((f) => ({ ...f, bank_name: e.target.value }))}
            />
          </div>
          {!isNew && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              />
              کارت فعال باشد (به مشتری نمایش داده شود)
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
    </Card>
  );
}
