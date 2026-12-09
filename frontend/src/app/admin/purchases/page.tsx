'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { Product, ProductVariant } from '@/lib/types';
import { formatDate, todayGregorianTehran } from '@/lib/format';
import JalaliDatePicker from '@/components/admin/JalaliDatePicker';
import { Supplier, PurchaseInvoice } from '@/lib/purchase-types';
import {
  Card, ErrorBox, Loading, PageTitle, Badge,
  btnPrimary, btnSecondary, btnGhost, inputCls, labelCls,
  tableCls, thCls, tdCls,
} from '@/components/admin/ui';

type ItemForm = { product_id: string; variant_id: string; quantity: string; unit_cost: string; discount_amount: string };
const blankItem = (): ItemForm => ({ product_id: '', variant_id: '', quantity: '1', unit_cost: '0', discount_amount: '0' });

const money = (v: string | number) =>
  Number(v || 0).toLocaleString('fa-IR', { maximumFractionDigits: 2 }) + ' تومان';

const statusText: Record<string, string> = {
  draft: 'پیش‌نویس', received: 'دریافت‌شده', cancelled: 'لغوشده',
};

export default function AdminPurchasesPage() {
  const suppliers = useData(() => api<Supplier[]>('/admin/purchases/suppliers', {
    query: { active_only: 'true' },
  }));
  const products = useData(() => api<Product[]>('/products/', {
    query: { is_active: 'true' },
  }));
  const invoices = useData(() => api<PurchaseInvoice[]>('/admin/purchases/invoices'));
  const action = useAction();
  const [variantsByProduct, setVariantsByProduct] = useState<Record<string, ProductVariant[]>>({});
  const [loadingVariants, setLoadingVariants] = useState<string[]>([]);

  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayGregorianTehran());
  const [discount, setDiscount] = useState('0');
  const [extraCost, setExtraCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ItemForm[]>([blankItem()]);
  const [paymentFor, setPaymentFor] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayGregorianTehran());
  const [paymentMethod, setPaymentMethod] = useState('bank');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const itemTotal = items.reduce((sum, item) => {
    return sum + Math.max(0, Number(item.quantity || 0) * Number(item.unit_cost || 0)
      - Number(item.discount_amount || 0));
  }, 0);
  const total = Math.max(0, itemTotal - Number(discount || 0) + Number(extraCost || 0));

  const updateItem = (index: number, patch: Partial<ItemForm>) =>
    setItems((old) => old.map((item, i) => i === index ? { ...item, ...patch } : item));

  const selectProduct = async (index: number, productId: string) => {
    updateItem(index, { product_id: productId, variant_id: '' });
    if (!productId || variantsByProduct[productId] || loadingVariants.includes(productId)) return;
    setLoadingVariants((current) => [...current, productId]);
    try {
      const rows = await api<ProductVariant[]>(`/products/${encodeURIComponent(productId)}/variants/all`);
      setVariantsByProduct((current) => ({ ...current, [productId]: rows }));
    } catch (error) {
      action.setError(error instanceof Error ? error.message : 'دریافت رنگ‌های محصول ناموفق بود');
    } finally {
      setLoadingVariants((current) => current.filter((id) => id !== productId));
    }
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) {
      action.setError('ابتدا تأمین‌کننده را انتخاب کن');
      return;
    }
    if (!invoiceDate) {
      action.setError('تاریخ فاکتور را انتخاب کن');
      return;
    }
    if (items.some((i) => !i.product_id || Number(i.quantity) <= 0 || Number(i.unit_cost) < 0)) {
      action.setError('محصول، تعداد و قیمت اقلام را بررسی کن');
      return;
    }

    const ok = await action.run(() => api('/admin/purchases/invoices', {
      method: 'POST',
      body: {
        supplier_id: supplierId,
        invoice_number: invoiceNumber.trim() || null,
        invoice_date: invoiceDate,
        discount_amount: Number(discount || 0),
        extra_cost: Number(extraCost || 0),
        notes: notes.trim() || null,
        items: items.map((i) => ({
          product_id: i.product_id,
          variant_id: i.variant_id || null,
          quantity: Number(i.quantity),
          unit_cost: Number(i.unit_cost),
          discount_amount: Number(i.discount_amount || 0),
        })),
      },
    }), 'فاکتور خرید ثبت شد؛ برای افزایش موجودی باید آن را دریافت کنی.');

    if (ok) {
      setInvoiceNumber('');
      setDiscount('0');
      setExtraCost('0');
      setNotes('');
      setItems([blankItem()]);
      invoices.reload();
    }
  };

  const receive = async (invoice: PurchaseInvoice) => {
    if (!window.confirm(`فاکتور ${invoice.invoice_number || 'بدون شماره'} دریافت شود و موجودی اقلام افزایش یابد؟`)) return;
    const ok = await action.run(
      () => api(`/admin/purchases/invoices/${invoice.id}/receive`, { method: 'POST' }),
      'فاکتور دریافت شد و موجودی به‌روزرسانی شد'
    );
    if (ok) invoices.reload();
  };

  const addPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentFor || Number(paymentAmount) <= 0 || !paymentDate) {
      action.setError('مبلغ و تاریخ پرداخت را بررسی کن');
      return;
    }
    const ok = await action.run(() => api(
      `/admin/purchases/invoices/${paymentFor}/payments`,
      {
        method: 'POST',
        body: {
          amount: Number(paymentAmount),
          payment_date: paymentDate,
          method: paymentMethod,
          reference: paymentReference.trim() || null,
          notes: paymentNotes.trim() || null,
        },
      }
    ), 'پرداخت ثبت شد');

    if (ok) {
      setPaymentFor(null);
      setPaymentAmount('');
      setPaymentReference('');
      setPaymentNotes('');
      invoices.reload();
    }
  };

  return (
    <div>
      <PageTitle title="فاکتورهای خرید" subtitle="ثبت خرید از تأمین‌کنندگان، دریافت کالا و پرداخت فاکتور" />
      <ErrorBox message={action.error ?? suppliers.error ?? products.error ?? invoices.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      <Card title="ثبت فاکتور خرید">
        {suppliers.loading || products.loading ? <Loading /> : (
          <form onSubmit={createInvoice} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={labelCls}>تأمین‌کننده *</label>
                <select className={inputCls} required value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">انتخاب تأمین‌کننده</option>
                  {(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>شماره فاکتور</label>
                <input className={inputCls} value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>تاریخ فاکتور *</label>
                <JalaliDatePicker className={inputCls} value={invoiceDate} onChange={setInvoiceDate} placeholder="تاریخ شمسی فاکتور" />
              </div>
              <div>
                <label className={labelCls}>تخفیف کل فاکتور</label>
                <input className={inputCls} type="number" min="0" step="0.01" value={discount}
                  onChange={(e) => setDiscount(e.target.value)} />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-medium">اقلام فاکتور</h3>
                <button type="button" className={btnSecondary}
                  onClick={() => setItems((old) => [...old, blankItem()])}>افزودن قلم</button>
              </div>
              {items.map((item, index) => (
                <div key={index} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="lg:col-span-2">
                    <label className={labelCls}>محصول</label>
                    <select className={inputCls} required value={item.product_id}
                      onChange={(e) => void selectProduct(index, e.target.value)}>
                      <option value="">انتخاب محصول</option>
                      {(products.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                  </div>
                  {item.product_id && (loadingVariants.includes(item.product_id) ? (
                    <div className="text-xs text-slate-500">در حال دریافت رنگ‌ها...</div>
                  ) : (variantsByProduct[item.product_id] ?? []).length > 0 ? (
                    <div>
                      <label className={labelCls}>رنگ / تنوع *</label>
                      <select className={inputCls} required value={item.variant_id}
                        onChange={(e) => updateItem(index, { variant_id: e.target.value })}>
                        <option value="">انتخاب رنگ فعال</option>
                        {(variantsByProduct[item.product_id] ?? []).filter((variant) => variant.is_active).map((variant) => (
                          <option key={variant.id} value={variant.id}>{variant.name || 'بدون نام'}{variant.color_number ? ` - ${variant.color_number}` : ''}</option>
                        ))}
                      </select>
                      {!(variantsByProduct[item.product_id] ?? []).some((variant) => variant.is_active) && (
                        <p className="mt-1 text-xs text-rose-600">این محصول رنگ فعال ندارد؛ ابتدا یک رنگ را فعال کنید.</p>
                      )}
                    </div>
                  ) : <div className="self-end text-xs text-slate-500">این محصول رنگ‌بندی ندارد</div>)}
                  <div>
                    <label className={labelCls}>تعداد</label>
                    <input className={inputCls} type="number" min="1" step="1" required
                      value={item.quantity} onChange={(e) => updateItem(index, { quantity: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>قیمت خرید واحد</label>
                    <input className={inputCls} type="number" min="0" step="0.01" required
                      value={item.unit_cost} onChange={(e) => updateItem(index, { unit_cost: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelCls}>تخفیف قلم</label>
                    <div className="flex gap-1">
                      <input className={inputCls} type="number" min="0" step="0.01"
                        value={item.discount_amount}
                        onChange={(e) => updateItem(index, { discount_amount: e.target.value })} />
                      {items.length > 1 && <button type="button" className={btnGhost}
                        onClick={() => setItems((old) => old.filter((_, i) => i !== index))}>حذف</button>}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>هزینه اضافی (حمل و ...)</label>
                <input className={inputCls} type="number" min="0" step="0.01" value={extraCost}
                  onChange={(e) => setExtraCost(e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>یادداشت</label>
                <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <div className="flex items-end justify-between rounded-lg bg-slate-50 p-3">
                <span className="text-sm">مبلغ نهایی تقریبی</span>
                <strong>{money(total)}</strong>
              </div>
            </div>
            <button className={btnPrimary} type="submit" disabled={action.busy}>
              {action.busy ? 'در حال ثبت...' : 'ثبت فاکتور (بدون تغییر موجودی)'}
            </button>
          </form>
        )}
      </Card>

      <Card title="فاکتورهای ثبت‌شده">
        {invoices.loading ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead><tr>
                <th className={thCls}>شماره</th><th className={thCls}>تاریخ</th>
                <th className={thCls}>وضعیت</th><th className={thCls}>مبلغ</th>
                <th className={thCls}>پرداخت‌ها</th><th className={thCls}>عملیات</th>
              </tr></thead>
              <tbody>
                {(invoices.data ?? []).map((inv) => {
                  const paid = (inv.payments ?? []).reduce((s, p) => s + Number(p.amount), 0);
                  return <tr key={inv.id}>
                    <td className={tdCls}>{inv.invoice_number || '—'}</td>
                    <td className={tdCls}>{formatDate(inv.invoice_date)}</td>
                    <td className={tdCls}><Badge>{statusText[inv.status] ?? inv.status}</Badge></td>
                    <td className={tdCls}>{money(inv.total_amount)}</td>
                    <td className={tdCls}>{money(paid)}</td>
                    <td className={tdCls}>
                      <div className="flex flex-wrap gap-1">
                        {inv.status === 'draft' && <button className={btnSecondary} onClick={() => receive(inv)}>دریافت کالا</button>}
                        {inv.status !== 'cancelled' && paid < Number(inv.total_amount) && (
                          <button className={btnGhost} onClick={() => setPaymentFor(paymentFor === inv.id ? null : inv.id)}>ثبت پرداخت</button>
                        )}
                      </div>
                      {paymentFor === inv.id && (
                        <form onSubmit={addPayment} className="mt-2 min-w-64 space-y-2 rounded border p-2">
                          <input className={inputCls} type="number" min="0.01" step="0.01" required
                            placeholder="مبلغ پرداخت" value={paymentAmount}
                            onChange={(e) => setPaymentAmount(e.target.value)} />
                          <JalaliDatePicker className={inputCls} value={paymentDate} onChange={setPaymentDate} placeholder="تاریخ شمسی پرداخت" />
                          <select className={inputCls} value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value)}>
                            <option value="bank">کارت/بانک</option><option value="cash">نقدی</option>
                            <option value="cheque">چک</option><option value="other">سایر</option>
                          </select>
                          <input className={inputCls} placeholder="شماره پیگیری/چک"
                            value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
                          <input className={inputCls} placeholder="یادداشت پرداخت"
                            value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} />
                          <button className={btnPrimary} type="submit" disabled={action.busy}>ذخیره پرداخت</button>
                        </form>
                      )}
                    </td>
                  </tr>;
                })}
                {(invoices.data ?? []).length === 0 && <tr><td className={tdCls} colSpan={6}>فاکتوری ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
