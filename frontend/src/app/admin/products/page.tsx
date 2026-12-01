'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatNumber, formatPrice, parseNumber, slugify } from '@/lib/format';
import type { Category, Product } from '@/lib/types';
import { Modal } from '@/components/admin/Modal';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

type DiscountMode = 'none' | 'percent' | 'price';

interface Form {
  title: string;
  slug: string;
  description: string;
  price: string;
  stock_quantity: string;
  low_stock_threshold: string;
  is_active: boolean;
  category_id: string;
  mode: DiscountMode;
  discount_value: string;
}

const emptyForm: Form = {
  title: '',
  slug: '',
  description: '',
  price: '',
  stock_quantity: '0',
  low_stock_threshold: '5',
  is_active: true,
  category_id: '',
  mode: 'none',
  discount_value: '',
};

export default function AdminProductsPage() {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');

  const { data, error, loading, reload } = useData(
    async () => {
      const [products, categories] = await Promise.all([
        api<Product[]>('/products/', { query: { search } }),
        api<Category[]>('/categories/'),
      ]);
      return { products, categories };
    },
    [search]
  );
  const action = useAction();

  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [stockEdit, setStockEdit] = useState<{ id: string; value: string } | null>(null);

  const products = data?.products ?? [];
  const categories = data?.categories ?? [];
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '—';

  const openNew = () => {
    setForm(emptyForm);
    setSlugTouched(false);
    setFormError(null);
    setEditing('new');
  };

  const openEdit = (p: Product) => {
    const mode: DiscountMode =
      p.discount_percent !== null ? 'percent' : p.discount_price !== null ? 'price' : 'none';
    setForm({
      title: p.title,
      slug: p.slug,
      description: p.description ?? '',
      price: String(p.price),
      stock_quantity: String(p.stock_quantity),
      low_stock_threshold: String(p.low_stock_threshold),
      is_active: p.is_active,
      category_id: p.category_id ?? '',
      mode,
      discount_value:
        mode === 'percent' ? String(p.discount_percent) : mode === 'price' ? String(p.discount_price) : '',
    });
    setSlugTouched(true);
    setFormError(null);
    setEditing(p);
  };

  const close = () => {
    setEditing(null);
    action.setError(null);
    setFormError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseNumber(form.price);
    const stock = parseNumber(form.stock_quantity);
    const threshold = parseNumber(form.low_stock_threshold);
    if (price === null || price <= 0) return setFormError('قیمت باید بزرگ‌تر از صفر باشد');
    if (stock === null || stock < 0 || !Number.isInteger(stock)) return setFormError('موجودی باید عدد صحیح و نامنفی باشد');
    if (threshold === null || threshold < 0 || !Number.isInteger(threshold)) return setFormError('آستانهٔ هشدار نامعتبر است');

    let discount_percent: number | null = null;
    let discount_price: number | null = null;
    if (form.mode !== 'none') {
      const v = parseNumber(form.discount_value);
      if (v === null || v < 0) return setFormError('مقدار تخفیف نامعتبر است');
      if (form.mode === 'percent') {
        if (v > 100) return setFormError('درصد تخفیف نباید بیشتر از ۱۰۰ باشد');
        discount_percent = v;
      } else {
        discount_price = v;
      }
    }
    setFormError(null);

    const body = {
      title: form.title.trim(),
      slug: form.slug.trim(),
      description: form.description.trim() || null,
      price,
      stock_quantity: stock,
      low_stock_threshold: threshold,
      is_active: form.is_active,
      category_id: form.category_id || null,
      discount_percent,
      discount_price,
    };

    const ok = await action.run(
      () =>
        editing === 'new'
          ? api('/products/', { method: 'POST', body })
          : api(`/products/${(editing as Product).id}`, { method: 'PUT', body }),
      'ذخیره شد'
    );
    if (ok) {
      close();
      reload();
    }
  };

  const remove = async (p: Product) => {
    if (!window.confirm(`محصول «${p.title}» حذف شود؟`)) return;
    const ok = await action.run(() => api(`/products/${p.id}`, { method: 'DELETE' }), 'حذف شد');
    if (ok) reload();
  };

  const saveStock = async () => {
    if (!stockEdit) return;
    const n = parseNumber(stockEdit.value);
    if (n === null || n < 0 || !Number.isInteger(n)) {
      action.setError('موجودی باید عدد صحیح و نامنفی باشد');
      return;
    }
    const ok = await action.run(
      () => api(`/products/${stockEdit.id}/stock`, { method: 'PATCH', body: { stock_quantity: n } }),
      'موجودی به‌روز شد'
    );
    if (ok) {
      setStockEdit(null);
      reload();
    }
  };

  return (
    <div>
      <PageTitle
        title="محصولات"
        action={<button className={btnPrimary} onClick={openNew}>محصول جدید</button>}
      />

      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(input.trim());
        }}
      >
        <input
          className={inputCls}
          placeholder="جست‌وجو در عنوان محصول"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className={btnSecondary}>جست‌وجو</button>
      </form>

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
                  <th className={thCls}>عنوان</th>
                  <th className={thCls}>دسته</th>
                  <th className={thCls}>قیمت</th>
                  <th className={thCls}>قیمت نهایی</th>
                  <th className={thCls}>موجودی</th>
                  <th className={thCls}>وضعیت</th>
                  <th className={thCls}>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className={tdCls}>{p.title}</td>
                    <td className={tdCls}>{catName(p.category_id)}</td>
                    <td className={tdCls}>{formatPrice(p.price)}</td>
                    <td className={tdCls}>{formatPrice(p.final_price)}</td>
                    <td className={tdCls}>
                      {stockEdit?.id === p.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            className={`${inputCls} w-24`}
                            inputMode="numeric"
                            value={stockEdit.value}
                            onChange={(e) => setStockEdit({ id: p.id, value: e.target.value })}
                          />
                          <button className={btnPrimary} disabled={action.busy} onClick={saveStock}>ثبت</button>
                          <button className={btnGhost} onClick={() => setStockEdit(null)}>×</button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span>{formatNumber(p.stock_quantity)}</span>
                          {p.is_out_of_stock && <Badge variant="danger">تمام‌شده</Badge>}
                          {p.is_low_stock && <Badge variant="warning">کم‌موجود</Badge>}
                          <button
                            className={btnGhost}
                            onClick={() => setStockEdit({ id: p.id, value: String(p.stock_quantity) })}
                          >
                            تغییر
                          </button>
                        </div>
                      )}
                    </td>
                    <td className={tdCls}>
                      <Badge variant={p.is_active ? 'success' : 'neutral'}>
                        {p.is_active ? 'فعال' : 'غیرفعال'}
                      </Badge>
                    </td>
                    <td className={tdCls}>
                      <div className="flex gap-2">
                        <button className={btnGhost} onClick={() => openEdit(p)}>ویرایش</button>
                        <button className={btnDanger} disabled={action.busy} onClick={() => remove(p)}>حذف</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {products.length === 0 && (
                  <tr><td className={tdCls} colSpan={7}>محصولی یافت نشد.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={editing !== null}
        title={editing === 'new' ? 'محصول جدید' : 'ویرایش محصول'}
        onClose={close}
      >
        <ErrorBox message={formError ?? action.error} />
        <form onSubmit={save} className="space-y-4">
          <div>
            <label className={labelCls}>عنوان</label>
            <input
              className={inputCls}
              required
              value={form.title}
              onChange={(e) => {
                const title = e.target.value;
                setForm((f) => ({ ...f, title, slug: slugTouched ? f.slug : slugify(title) }));
              }}
            />
          </div>
          <div>
            <label className={labelCls}>slug</label>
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
          </div>
          <div>
            <label className={labelCls}>توضیحات</label>
            <textarea
              className={inputCls}
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>قیمت (تومان)</label>
              <input
                className={inputCls}
                inputMode="decimal"
                required
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>موجودی</label>
              <input
                className={inputCls}
                inputMode="numeric"
                value={form.stock_quantity}
                onChange={(e) => setForm((f) => ({ ...f, stock_quantity: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>آستانهٔ هشدار</label>
              <input
                className={inputCls}
                inputMode="numeric"
                value={form.low_stock_threshold}
                onChange={(e) => setForm((f) => ({ ...f, low_stock_threshold: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>دسته‌بندی</label>
            <select
              className={inputCls}
              value={form.category_id}
              onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
            >
              <option value="">بدون دسته‌بندی</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>نوع تخفیف (فقط یکی)</label>
              <select
                className={inputCls}
                value={form.mode}
                onChange={(e) =>
                  setForm((f) => ({ ...f, mode: e.target.value as DiscountMode, discount_value: '' }))
                }
              >
                <option value="none">بدون تخفیف</option>
                <option value="percent">درصدی</option>
                <option value="price">قیمت ثابت تخفیف‌خورده</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>
                {form.mode === 'percent' ? 'درصد تخفیف' : 'قیمت پس از تخفیف'}
              </label>
              <input
                className={inputCls}
                inputMode="decimal"
                disabled={form.mode === 'none'}
                value={form.discount_value}
                onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            محصول فعال باشد
          </label>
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
