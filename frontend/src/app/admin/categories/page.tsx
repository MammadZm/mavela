'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { slugify } from '@/lib/format';
import type { Category } from '@/lib/types';
import { Modal } from '@/components/admin/Modal';
import {
  Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

interface Form {
  name: string;
  slug: string;
  parent_id: string;
}

const emptyForm: Form = { name: '', slug: '', parent_id: '' };

export default function AdminCategoriesPage() {
  const { data, error, loading, reload } = useData<Category[]>(() => api<Category[]>('/categories/'));
  const action = useAction();

  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);

  const list = data ?? [];
  const nameOf = (id: string | null) => list.find((c) => c.id === id)?.name ?? '—';

  const openNew = () => {
    setForm(emptyForm);
    setSlugTouched(false);
    setEditing('new');
  };

  const openEdit = (c: Category) => {
    setForm({ name: c.name, slug: c.slug, parent_id: c.parent_id ?? '' });
    setSlugTouched(true);
    setEditing(c);
  };

  const close = () => {
    setEditing(null);
    action.setError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      parent_id: form.parent_id || null,
    };
    const ok = await action.run(
      () =>
        editing === 'new'
          ? api('/categories/', { method: 'POST', body })
          : api(`/categories/${(editing as Category).id}`, { method: 'PUT', body }),
      'ذخیره شد'
    );
    if (ok) {
      close();
      reload();
    }
  };

  const remove = async (c: Category) => {
    if (!window.confirm(`دسته‌بندی «${c.name}» حذف شود؟`)) return;
    const ok = await action.run(() => api(`/categories/${c.id}`, { method: 'DELETE' }), 'حذف شد');
    if (ok) reload();
  };

  return (
    <div>
      <PageTitle
        title="دسته‌بندی‌ها"
        action={<button className={btnPrimary} onClick={openNew}>دسته‌بندی جدید</button>}
      />

      <ErrorBox message={error ?? (editing ? null : action.error)} />
      {action.ok && !editing && (
        <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>
      )}

      {loading ? (
        <Loading />
      ) : (
        <Card>
          <table className={tableCls}>
            <thead>
              <tr>
                <th className={thCls}>نام</th>
                <th className={thCls}>شناسه آدرس (Slug)</th>
                <th className={thCls}>والد</th>
                <th className={thCls}>عملیات</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td className={tdCls}>{c.name}</td>
                  <td className={tdCls} dir="ltr">{c.slug}</td>
                  <td className={tdCls}>{c.parent_id ? nameOf(c.parent_id) : '—'}</td>
                  <td className={tdCls}>
                    <div className="flex gap-2">
                      <button className={btnGhost} onClick={() => openEdit(c)}>ویرایش</button>
                      <button className={btnDanger} disabled={action.busy} onClick={() => remove(c)}>حذف</button>
                    </div>
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr><td className={tdCls} colSpan={4}>دسته‌بندی‌ای ثبت نشده است.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      <Modal
        open={editing !== null}
        title={editing === 'new' ? 'دسته‌بندی جدید' : 'ویرایش دسته‌بندی'}
        onClose={close}
      >
        <ErrorBox message={action.error} />
        <form onSubmit={save} className="space-y-4">
          <div>
            <label className={labelCls}>نام</label>
            <input
              className={inputCls}
              required
              value={form.name}
              onChange={(e) => {
                const name = e.target.value;
                setForm((f) => ({ ...f, name, slug: slugTouched ? f.slug : slugify(name) }));
              }}
            />
          </div>
          <div>
            <label className={labelCls}>شناسه آدرس (Slug)</label>
            <input
              className={inputCls}
              dir="ltr"
              required
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setForm((f) => ({ ...f, slug: e.target.value }));
              }}
            />
            <p className="mt-1 text-xs leading-6 text-slate-500">
              این مقدار برای ساخت آدرس اینترنتی دسته استفاده می‌شود، نه نام نمایشی آن.
              هنگام وارد کردن نام دسته، به‌صورت خودکار ساخته می‌شود و در صورت نیاز قابل ویرایش است.
            </p>
          </div>
          <div>
            <label className={labelCls}>دسته‌بندی والد</label>
            <select
              className={inputCls}
              value={form.parent_id}
              onChange={(e) => setForm((f) => ({ ...f, parent_id: e.target.value }))}
            >
              <option value="">بدون والد</option>
              {list
                .filter((c) => editing === 'new' || c.id !== (editing as Category | null)?.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          </div>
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
