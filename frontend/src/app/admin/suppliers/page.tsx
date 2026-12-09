'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { Supplier } from '@/lib/purchase-types';
import { Modal } from '@/components/admin/Modal';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnGhost, btnPrimary, btnSecondary, inputCls, labelCls,
  tableCls, tdCls, thCls,
} from '@/components/admin/ui';

type SupplierForm = {
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  is_active: boolean;
};

const emptyForm: SupplierForm = {
  name: '', phone: '', email: '', address: '', notes: '', is_active: true,
};

export default function AdminSuppliersPage() {
  const { data, error, loading, reload } = useData(
    () => api<Supplier[]>('/admin/purchases/suppliers')
  );
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<SupplierForm>(emptyForm);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    action.setError(null);
    setOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s.id);
    setForm({
      name: s.name,
      phone: s.phone ?? '',
      email: s.email ?? '',
      address: s.address ?? '',
      notes: s.notes ?? '',
      is_active: s.is_active,
    });
    action.setError(null);
    setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      action.setError('نام تأمین‌کننده باید حداقل دو حرف باشد');
      return;
    }

    const body = {
      name: form.name.trim(),
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      notes: form.notes.trim() || null,
      is_active: form.is_active,
    };

    const ok = await action.run(
      () => api(
        editing
          ? `/admin/purchases/suppliers/${editing}`
          : '/admin/purchases/suppliers',
        { method: editing ? 'PUT' : 'POST', body }
      ),
      editing ? 'اطلاعات تأمین‌کننده ویرایش شد' : 'تأمین‌کننده ثبت شد'
    );

    if (ok) {
      setOpen(false);
      reload();
    }
  };

  return (
    <div>
      <PageTitle
        title="مدیریت تأمین‌کنندگان"
        subtitle="ثبت اطلاعات تماس، نشانی و وضعیت تأمین‌کنندگان کالا"
        action={<button className={btnPrimary} onClick={openNew}>تأمین‌کننده جدید</button>}
      />

      <ErrorBox message={error ?? action.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      <Card title={`فهرست تأمین‌کنندگان (${data?.length ?? 0})`}>
        {loading ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>نام</th>
                  <th className={thCls}>تلفن</th>
                  <th className={thCls}>ایمیل</th>
                  <th className={thCls}>نشانی</th>
                  <th className={thCls}>وضعیت</th>
                  <th className={thCls}>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {(data ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className={tdCls}>{s.name}</td>
                    <td className={tdCls} dir="ltr">{s.phone ?? '—'}</td>
                    <td className={tdCls} dir="ltr">{s.email ?? '—'}</td>
                    <td className={tdCls}>{s.address ?? '—'}</td>
                    <td className={tdCls}>
                      <Badge variant={s.is_active ? 'success' : 'neutral'}>
                        {s.is_active ? 'فعال' : 'غیرفعال'}
                      </Badge>
                    </td>
                    <td className={tdCls}>
                      <button className={btnGhost} onClick={() => openEdit(s)}>ویرایش</button>
                    </td>
                  </tr>
                ))}
                {(data ?? []).length === 0 && (
                  <tr><td className={tdCls} colSpan={6}>تأمین‌کننده‌ای ثبت نشده است.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title={editing ? 'ویرایش تأمین‌کننده' : 'ثبت تأمین‌کننده'} onClose={() => setOpen(false)}>
        <ErrorBox message={action.error} />
        <form onSubmit={save} className="space-y-3">
          <div>
            <label className={labelCls}>نام تأمین‌کننده *</label>
            <input className={inputCls} required minLength={2} value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>شماره تماس</label>
              <input className={inputCls} dir="ltr" value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>ایمیل</label>
              <input className={inputCls} type="email" dir="ltr" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div>
            <label className={labelCls}>نشانی</label>
            <textarea className={inputCls} rows={2} value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <label className={labelCls}>یادداشت</label>
            <textarea className={inputCls} rows={2} value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          {editing && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              تأمین‌کننده فعال باشد
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={btnSecondary} onClick={() => setOpen(false)}>انصراف</button>
            <button type="submit" className={btnPrimary} disabled={action.busy}>
              {action.busy ? 'در حال ذخیره...' : 'ذخیره'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
