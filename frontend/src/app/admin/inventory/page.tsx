'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatDate, formatNumber, parseNumber } from '@/lib/format';
import type { Product, ProductVariant, PurchaseItem, PurchaseStatus } from '@/lib/types';
import { Modal } from '@/components/admin/Modal';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

const STATUS_LABEL: Record<PurchaseStatus, string> = {
  draft: 'پیش‌نویس',
  ordered: 'سفارش‌داده‌شده',
  received: 'دریافت‌شده',
  cancelled: 'لغوشده',
};

const STATUS_VARIANT: Record<PurchaseStatus, 'neutral' | 'primary' | 'success' | 'danger'> = {
  draft: 'neutral',
  ordered: 'primary',
  received: 'success',
  cancelled: 'danger',
};

interface Form {
  product_id: string;
  variant_id: string;
  requested_quantity: string;
  supplier_name: string;
  supplier_contact: string;
  note: string;
}

const emptyForm: Form = {
  product_id: '',
  variant_id: '',
  requested_quantity: '',
  supplier_name: '',
  supplier_contact: '',
  note: '',
};

export default function AdminInventoryPage() {
  const { data, error, loading, reload } = useData(async () => {
    const [low, out, purchases, products] = await Promise.all([
      api<Product[]>('/products/low-stock'),
      api<Product[]>('/products/out-of-stock'),
      api<PurchaseItem[]>('/purchase-lists/'),
      api<Product[]>('/products/admin-list'),
    ]);
    return { low, out, purchases, products };
  });
  const action = useAction();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);

  const products = data?.products ?? [];
  const productName = (id: string) => products.find((p) => p.id === id)?.title ?? id;

  const openNew = async (productId = '') => {
    setForm({ ...emptyForm, product_id: productId });
    setVariants([]);
    setFormError(null);
    if (productId) {
      setVariantsLoading(true);
      try {
        const rows = await api<ProductVariant[]>(`/products/${encodeURIComponent(productId)}/variants/all`);
        setVariants(rows.filter((variant) => variant.is_active));
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'دریافت رنگ‌ها ناموفق بود');
      } finally {
        setVariantsLoading(false);
      }
    }
    action.setError(null);
    setOpen(true);
  };

  const selectInventoryProduct = async (productId: string) => {
    setForm((current) => ({ ...current, product_id: productId, variant_id: '' }));
    setVariants([]);
    if (!productId) return;
    setVariantsLoading(true);
    try {
      const rows = await api<ProductVariant[]>(`/products/${encodeURIComponent(productId)}/variants/all`);
      setVariants(rows.filter((variant) => variant.is_active));
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'دریافت رنگ‌ها ناموفق بود');
    } finally {
      setVariantsLoading(false);
    }
  };

  const close = () => {
    setOpen(false);
    setFormError(null);
    action.setError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseNumber(form.requested_quantity);
    if (!form.product_id) return setFormError('محصول را انتخاب کنید');
    const selectedProduct = products.find((product) => product.id === form.product_id);
    if (selectedProduct?.variant_count && !form.variant_id) return setFormError('برای این محصول باید یک رنگ فعال انتخاب کنید');
    if (qty === null || qty <= 0 || !Number.isInteger(qty)) {
      return setFormError('تعداد باید عدد صحیح و بزرگ‌تر از صفر باشد');
    }
    setFormError(null);

    const body = {
      product_id: form.product_id,
      variant_id: form.variant_id || null,
      requested_quantity: qty,
      supplier_name: form.supplier_name.trim() || null,
      supplier_contact: form.supplier_contact.trim() || null,
      note: form.note.trim() || null,
    };
    const ok = await action.run(
      () => api('/purchase-lists/', { method: 'POST', body }),
      'سفارش خرید ثبت شد'
    );
    if (ok) {
      close();
      reload();
    }
  };

  const changeStatus = async (item: PurchaseItem, status: PurchaseStatus) => {
    if (status === item.status) return;
    if (status === 'received') {
      const ok = window.confirm(
        `با تغییر به «دریافت‌شده»، ${formatNumber(item.requested_quantity)} عدد به موجودی «${productName(item.product_id)}${item.variant_name_snapshot ? ` - ${item.variant_name_snapshot}` : ''}» اضافه می‌شود و این کار قابل برگشت نیست. ادامه می‌دهید؟`
      );
      if (!ok) return;
    }
    const done = await action.run(
      () => api(`/purchase-lists/${item.id}`, { method: 'PUT', body: { status } }),
      'وضعیت به‌روز شد'
    );
    if (done) reload();
  };

  const stockTable = (rows: Product[], empty: string) => (
    <table className={tableCls}>
      <thead>
        <tr>
          <th className={thCls}>محصول</th>
          <th className={thCls}>موجودی</th>
          <th className={thCls}>آستانه</th>
          <th className={thCls}></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.id}>
            <td className={tdCls}>{p.title}</td>
            <td className={tdCls}>{p.variant_count ? 'موجودی مستقل رنگ‌ها' : formatNumber(p.stock_quantity)}</td>
            <td className={tdCls}>{p.variant_count ? '—' : formatNumber(p.low_stock_threshold)}</td>
            <td className={tdCls}>
              <button className={btnGhost} onClick={() => openNew(p.id)}>ثبت سفارش خرید</button>
            </td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr><td className={tdCls} colSpan={4}>{empty}</td></tr>
        )}
      </tbody>
    </table>
  );

  return (
    <div>
      <PageTitle
        title="هشدار موجودی"
        subtitle="محصولات کم‌موجود، تمام‌شده و سفارش‌های خرید از تامین‌کننده"
        action={<button className={btnPrimary} onClick={() => openNew()}>سفارش خرید جدید</button>}
      />

      <ErrorBox message={error ?? (open ? null : action.error)} />
      {action.ok && !open && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <Card title={`کم‌موجود (${formatNumber(data?.low.length ?? 0)})`}>
            {stockTable(data?.low ?? [], 'محصول کم‌موجودی وجود ندارد.')}
          </Card>

          <Card title={`تمام‌شده (${formatNumber(data?.out.length ?? 0)})`}>
            {stockTable(data?.out ?? [], 'محصول تمام‌شده‌ای وجود ندارد.')}
          </Card>

          <Card title="سفارش‌های خرید">
            <div className="overflow-x-auto">
              <table className={tableCls}>
                <thead>
                  <tr>
                    <th className={thCls}>محصول</th>
                    <th className={thCls}>تعداد</th>
                    <th className={thCls}>تامین‌کننده</th>
                    <th className={thCls}>یادداشت</th>
                    <th className={thCls}>تاریخ</th>
                    <th className={thCls}>وضعیت</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.purchases ?? []).map((item) => {
                    const final = item.status === 'received' || item.status === 'cancelled';
                    return (
                      <tr key={item.id}>
                        <td className={tdCls}>{productName(item.product_id)}{item.variant_name_snapshot ? ` — ${item.variant_name_snapshot}` : ''}{item.variant_color_number_snapshot ? ` (${item.variant_color_number_snapshot})` : ''}</td>
                        <td className={tdCls}>{formatNumber(item.requested_quantity)}</td>
                        <td className={tdCls}>
                          {item.supplier_name ?? '—'}
                          {item.supplier_contact && (
                            <div className="text-xs text-slate-500" dir="ltr">{item.supplier_contact}</div>
                          )}
                        </td>
                        <td className={tdCls}>{item.note ?? '—'}</td>
                        <td className={tdCls}>{formatDate(item.created_at)}</td>
                        <td className={tdCls}>
                          {final ? (
                            <Badge variant={STATUS_VARIANT[item.status]}>{STATUS_LABEL[item.status]}</Badge>
                          ) : (
                            <select
                              className={inputCls}
                              disabled={action.busy}
                              value={item.status}
                              onChange={(e) => changeStatus(item, e.target.value as PurchaseStatus)}
                            >
                              {(Object.keys(STATUS_LABEL) as PurchaseStatus[]).map((s) => (
                                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                              ))}
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {(data?.purchases ?? []).length === 0 && (
                    <tr><td className={tdCls} colSpan={6}>سفارش خریدی ثبت نشده است.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <Modal open={open} title="سفارش خرید جدید" onClose={close}>
        <ErrorBox message={formError ?? action.error} />
        <form onSubmit={save} className="space-y-4">
          <div>
            <label className={labelCls}>محصول</label>
            <select
              className={inputCls}
              required
              value={form.product_id}
              onChange={(e) => void selectInventoryProduct(e.target.value)}
            >
              <option value="">انتخاب کنید</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.variant_count ? 'موجودی مستقل رنگ‌ها' : `موجودی: ${formatNumber(p.stock_quantity)}`})
                </option>
              ))}
            </select>
          </div>
          {variantsLoading ? <p className="text-xs text-slate-500">در حال دریافت رنگ‌ها...</p> : products.find((product) => product.id === form.product_id)?.variant_count ? (
            variants.length > 0 ? (
              <div>
                <label className={labelCls}>رنگ محصول *</label>
                <select className={inputCls} required value={form.variant_id}
                  onChange={(e) => setForm((current) => ({ ...current, variant_id: e.target.value }))}>
                  <option value="">انتخاب رنگ</option>
                  {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name || 'بدون نام'}{variant.color_number ? ` - ${variant.color_number}` : ''}</option>)}
                </select>
              </div>
            ) : <p className="text-xs text-rose-600">این محصول رنگ فعال ندارد؛ ابتدا یک رنگ را در مدیریت محصولات فعال کنید.</p>
          ) : null}
          <div>
            <label className={labelCls}>تعداد درخواستی</label>
            <input
              className={inputCls}
              inputMode="numeric"
              required
              value={form.requested_quantity}
              onChange={(e) => setForm((f) => ({ ...f, requested_quantity: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>نام تامین‌کننده</label>
              <input
                className={inputCls}
                value={form.supplier_name}
                onChange={(e) => setForm((f) => ({ ...f, supplier_name: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>راه ارتباطی</label>
              <input
                className={inputCls}
                dir="ltr"
                value={form.supplier_contact}
                onChange={(e) => setForm((f) => ({ ...f, supplier_contact: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>یادداشت</label>
            <textarea
              className={inputCls}
              rows={3}
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={close}>انصراف</button>
            <button type="submit" className={btnPrimary} disabled={action.busy}>
              {action.busy ? 'در حال ثبت...' : 'ثبت'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
