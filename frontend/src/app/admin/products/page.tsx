'use client';

import React, { useEffect, useState } from 'react';
import {
  api,
  uploadProductImage,
  uploadProductVariantImage,
  getProductGallery,
  getVariantGallery,
  uploadProductGalleryImage,
  uploadVariantGalleryImage,
  deleteProductGalleryImage,
  deleteVariantGalleryImage,
  reorderProductGallery,
  reorderVariantGallery,
  type ProductGalleryImage,
} from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import { formatNumber, formatPrice, parseNumber, slugify } from '@/lib/format';
import type { Category, Product, ProductVariant } from '@/lib/types';
import { Modal } from '@/components/admin/Modal';
import {
  Badge, Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls, tableCls, tdCls, thCls,
} from '@/components/admin/ui';

type DiscountMode = 'none' | 'percent' | 'price';

interface VariantDraft {
  id?: string;
  name: string;
  color_code: string;
  color_number: string;
  is_active: boolean;
  sort_order: number;
  stock_quantity: string;
  low_stock_threshold: string;
  reserved_quantity: number;
  available_quantity: number;
  image_url: string | null;
  imageFile: File | null;
  galleryImages: ProductGalleryImage[];
  pendingImages: File[];
  deletedImageIds: string[];
}

interface Form {
  title: string;
  slug: string;
  description: string;
  price: string;
  stock_quantity: string;
  low_stock_threshold: string;
  weight_grams: string;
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
  weight_grams: '',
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
        api<Product[]>('/products/admin-list', { query: { search } }),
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
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [deletedVariantIds, setDeletedVariantIds] = useState<string[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);

  const [productGalleryImages, setProductGalleryImages] = useState<ProductGalleryImage[]>([]);
  const [pendingProductImages, setPendingProductImages] = useState<File[]>([]);
  const [deletedProductImageIds, setDeletedProductImageIds] = useState<string[]>([]);

  useEffect(() => {
    if (!selectedImage) {
      setImagePreview(null);
      return;
    }

    const url = URL.createObjectURL(selectedImage);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  const products = data?.products ?? [];
  const categories = data?.categories ?? [];
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '—';

  const openNew = () => {
    setVariants([]);
    setDeletedVariantIds([]);
    setVariantsLoading(false);
    setProductGalleryImages([]);
    setPendingProductImages([]);
    setDeletedProductImageIds([]);
    setSelectedImage(null);
    setForm(emptyForm);
    setSlugTouched(false);
    setFormError(null);
    setEditing('new');
  };

  const openEdit = async (p: Product) => {
    setVariants([]);
    setDeletedVariantIds([]);
    setVariantsLoading(true);
    setProductGalleryImages([]);
    setPendingProductImages([]);
    setDeletedProductImageIds([]);
    setSelectedImage(null);
    const mode: DiscountMode =
      p.discount_percent !== null ? 'percent' : p.discount_price !== null ? 'price' : 'none';
    setForm({
      title: p.title,
      slug: p.slug,
      description: p.description ?? '',
      price: String(p.price),
      stock_quantity: String(p.stock_quantity ?? 0),
      low_stock_threshold: String(p.low_stock_threshold),
      weight_grams: p.weight_grams ? String(p.weight_grams) : '',
      is_active: p.is_active,
      category_id: p.category_id ?? '',
      mode,
      discount_value:
        mode === 'percent' ? String(p.discount_percent) : mode === 'price' ? String(p.discount_price) : '',
    });
    setSlugTouched(true);
    setFormError(null);
    setEditing(p);

    try {
      const [savedVariants, savedProductImages] = await Promise.all([
        api<ProductVariant[]>(`/products/${encodeURIComponent(p.id)}/variants/all`),
        getProductGallery(p.id),
      ]);

      const variantsWithImages = await Promise.all(
        savedVariants.map(async (v) => ({
          variant: v,
          images: await getVariantGallery(p.id, v.id),
        }))
      );

      setProductGalleryImages(savedProductImages);
      setVariants(variantsWithImages.map(({ variant: v, images }) => ({
        id: v.id,
        name: v.name ?? '',
        color_code: v.color_code ?? '',
        color_number: v.color_number ?? '',
        is_active: v.is_active,
        sort_order: v.sort_order,
        stock_quantity: String(v.stock_quantity ?? 0),
        low_stock_threshold: String(v.low_stock_threshold ?? 5),
        reserved_quantity: v.reserved_quantity ?? 0,
        available_quantity: v.available_quantity ?? Math.max(0, (v.stock_quantity ?? 0) - (v.reserved_quantity ?? 0)),
        image_url: v.image_url,
        imageFile: null,
        galleryImages: images,
        pendingImages: [],
        deletedImageIds: [],
      })));
    } catch (error) {
      setFormError(`دریافت رنگ‌های محصول ناموفق بود: ${error instanceof Error ? error.message : 'خطای نامشخص'}`);
    } finally {
      setVariantsLoading(false);
    }
  };

  const close = () => {
    setVariants([]);
    setDeletedVariantIds([]);
    setProductGalleryImages([]);
    setPendingProductImages([]);
    setDeletedProductImageIds([]);
    setSelectedImage(null);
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
    for (const [index, variant] of variants.entries()) {
      const variantStock = parseNumber(variant.stock_quantity);
      const variantThreshold = parseNumber(variant.low_stock_threshold);
      if (variantStock === null || variantStock < 0 || !Number.isInteger(variantStock)) {
        return setFormError(`موجودی رنگ ${index + 1} باید عدد صحیح و نامنفی باشد`);
      }
      if (variantStock < variant.reserved_quantity) {
        return setFormError(`موجودی رنگ ${index + 1} نمی‌تواند کمتر از تعداد رزروشده باشد`);
      }
      if (variantThreshold === null || variantThreshold < 0 || !Number.isInteger(variantThreshold)) {
        return setFormError(`آستانه هشدار رنگ ${index + 1} نامعتبر است`);
      }
    }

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
    const weightRaw = form.weight_grams.trim();
    const weight = weightRaw === '' ? null : parseNumber(weightRaw);
    if (weightRaw !== '' && (weight === null || !Number.isInteger(weight) || weight < 1 || weight > 100000)) {
      return setFormError('وزن محصول باید عدد صحیح بین ۱ تا ۱۰۰٬۰۰۰ گرم باشد');
    }
    setFormError(null);

    const productHadVariants = editing !== 'new' && (
      Boolean((editing as Product).variant_count) || deletedVariantIds.length > 0
    );
    const updateProductStockNow = variants.length === 0 && !productHadVariants;

    const body = {
      title: form.title.trim(),
      slug: form.slug.trim(),
      description: form.description.trim() || null,
      price,
      ...(updateProductStockNow ? { stock_quantity: stock, low_stock_threshold: threshold } : {}),
      weight_grams: weight,
      is_active: form.is_active,
      category_id: form.category_id || null,
      discount_percent,
      discount_price,
    };

    let savedProduct: Product | null = null;

    const ok = await action.run(async () => {
      savedProduct =
        editing === 'new'
          ? await api<Product>('/products/', { method: 'POST', body })
          : await api<Product>(`/products/${(editing as Product).id}`, {
              method: 'PUT',
              body,
            });

      if (!savedProduct) throw new Error('ذخیره محصول ناموفق بود');

      // محصول انتخاب‌شده باقی می‌ماند تا در صورت خطا بتوان دوباره تلاش کرد.
      setEditing(savedProduct);

      if (selectedImage) {
        await uploadProductImage(savedProduct.id, selectedImage);
      }

      // حذف تصاویر عمومی که کاربر علامت زده است.
      let currentProductImages = [...productGalleryImages];

      for (const imageId of deletedProductImageIds) {
        await deleteProductGalleryImage(savedProduct.id, imageId);
        currentProductImages = currentProductImages.filter((image) => image.id !== imageId);
        setProductGalleryImages(currentProductImages);
        setDeletedProductImageIds((current) => current.filter((id) => id !== imageId));
      }

      // آپلود تصاویر جدید محصول؛ پس از هر آپلود وضعیت به‌روز می‌شود.
      for (const file of pendingProductImages) {
        const uploaded = await uploadProductGalleryImage(savedProduct.id, file);
        currentProductImages = [...currentProductImages, uploaded];
        setProductGalleryImages(currentProductImages);
        setPendingProductImages((current) => current.filter((item) => item !== file));
      }

      if (currentProductImages.length > 0) {
        const ordered = await reorderProductGallery(
          savedProduct.id,
          currentProductImages.map((image) => image.id)
        );
        setProductGalleryImages(ordered);
      }

      // حذف رنگ‌هایی که کاربر برای حذف علامت زده است.
      for (const variantId of deletedVariantIds) {
        await api(
          `/products/${savedProduct.id}/variants/${variantId}`,
          { method: 'DELETE' }
        );
        setDeletedVariantIds((current) => current.filter((id) => id !== variantId));
      }

      // اگر آخرین رنگ‌ها حذف شده‌اند، موجودی سطح محصول را پس از حذف رنگ‌ها ثبت می‌کنیم.
      if (variants.length === 0 && productHadVariants) {
        await api(`/products/${savedProduct.id}`, {
          method: 'PUT',
          body: { stock_quantity: stock, low_stock_threshold: threshold },
        });
      }

      // ثبت یا ویرایش رنگ‌ها و سپس آپلود تصویر هر رنگ.
      for (let index = 0; index < variants.length; index++) {
        const draft = variants[index];
        const payload = {
          name: draft.name.trim() || null,
          color_code: draft.color_code.trim() || null,
          color_number: draft.color_number.trim() || null,
          is_active: draft.is_active,
          sort_order: draft.sort_order,
          stock_quantity: parseNumber(draft.stock_quantity) ?? 0,
          low_stock_threshold: parseNumber(draft.low_stock_threshold) ?? 5,
        };

        let savedVariant: ProductVariant;

        if (draft.id) {
          savedVariant = await api<ProductVariant>(
            `/products/${savedProduct.id}/variants/${draft.id}`,
            { method: 'PUT', body: payload }
          );
        } else {
          savedVariant = await api<ProductVariant>(
            `/products/${savedProduct.id}/variants`,
            { method: 'POST', body: payload }
          );

          // شناسه بلافاصله نگهداری می‌شود تا تلاش مجدد رنگ تکراری نسازد.
          setVariants((current) => current.map((item, i) =>
            i === index ? { ...item, id: savedVariant.id } : item
          ));
        }

        if (draft.imageFile) {
          savedVariant = await uploadProductVariantImage(
            savedProduct.id,
            savedVariant.id,
            draft.imageFile
          );
        }

        // مدیریت تصاویر گالری همین رنگ، مستقل از سایر رنگ‌ها.
        let currentVariantImages = [...draft.galleryImages];

        for (const imageId of draft.deletedImageIds) {
          await deleteVariantGalleryImage(savedProduct.id, savedVariant.id, imageId);
          currentVariantImages = currentVariantImages.filter((image) => image.id !== imageId);
          setVariants((current) => current.map((item, i) =>
            i === index
              ? {
                  ...item,
                  galleryImages: currentVariantImages,
                  deletedImageIds: item.deletedImageIds.filter((id) => id !== imageId),
                }
              : item
          ));
        }

        for (const file of draft.pendingImages) {
          const uploaded = await uploadVariantGalleryImage(
            savedProduct.id,
            savedVariant.id,
            file
          );
          currentVariantImages = [...currentVariantImages, uploaded];
          setVariants((current) => current.map((item, i) =>
            i === index
              ? {
                  ...item,
                  galleryImages: currentVariantImages,
                  pendingImages: item.pendingImages.filter((pending) => pending !== file),
                }
              : item
          ));
        }

        if (currentVariantImages.length > 0) {
          currentVariantImages = await reorderVariantGallery(
            savedProduct.id,
            savedVariant.id,
            currentVariantImages.map((image) => image.id)
          );
        }

        setVariants((current) => current.map((item, i) =>
          i === index
            ? {
                ...item,
                id: savedVariant.id,
                image_url: savedVariant.image_url,
                imageFile: null,
                galleryImages: currentVariantImages,
              }
            : item
        ));
      }

      return savedProduct;
    }, 'محصول و رنگ‌ها ذخیره شدند');

    if (ok) {
      close();
      reload();
    } else if (savedProduct) {
      // The product was saved, but image upload may have failed.
      // Retry will update this product instead of creating another one.
      setEditing(savedProduct);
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
                  <th className={thCls}>تصویر</th>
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
                    <td className={tdCls}>
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.title}
                          className="h-14 w-14 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="text-xs text-gray-400">بدون تصویر</span>
                      )}
                    </td>
                    <td className={tdCls}>{p.title}</td>
                    <td className={tdCls}>{catName(p.category_id)}</td>
                    <td className={tdCls}>{formatPrice(p.price)}</td>
                    <td className={tdCls}>{formatPrice(p.final_price)}</td>
                    <td className={tdCls}>
                      {p.variant_count ? (
                        <span className="text-xs text-brand-bronze">موجودی مستقل رنگ‌ها</span>
                      ) : stockEdit?.id === p.id ? (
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
                            onClick={() => setStockEdit({ id: p.id, value: String(p.stock_quantity ?? 0) })}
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
                  <tr><td className={tdCls} colSpan={8}>محصولی یافت نشد.</td></tr>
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
          <div className={`grid ${variants.length > 0 ? 'grid-cols-1' : 'grid-cols-3'} gap-3`}>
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
              <label className={labelCls}>وزن هر عدد (گرم، اختیاری)</label>
              <input
                className={inputCls}
                inputMode="numeric"
                placeholder="خالی = وزن پیش‌فرض ارسال"
                value={form.weight_grams}
                onChange={(e) => setForm((f) => ({ ...f, weight_grams: e.target.value }))}
              />
            </div>
            {variants.length === 0 && <>
              <div>
                <label className={labelCls}>موجودی محصول (بدون رنگ‌بندی)</label>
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
            </>}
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
          <div>
            <label className={labelCls}>تصویر محصول</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className={inputCls}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setSelectedImage(file);
              }}
            />
            <p className="mt-1 text-xs text-gray-500">
              فرمت‌های مجاز: JPG، PNG و WebP؛ حداکثر حجم ۵ مگابایت
            </p>

            {(imagePreview || (editing !== 'new' && editing?.image_url)) && (
              <div className="mt-3">
                <img
                  src={imagePreview ?? (editing && editing !== 'new' ? editing.image_url ?? undefined : undefined)}
                  alt="پیش‌نمایش تصویر محصول"
                  className="h-32 w-32 rounded-xl border object-cover"
                />
                {selectedImage && (
                  <button
                    type="button"
                    className={`${btnGhost} mt-2`}
                    onClick={() => setSelectedImage(null)}
                  >
                    لغو انتخاب تصویر جدید
                  </button>
                )}
              </div>
            )}
          </div>

          <section className="space-y-3 rounded-2xl border border-brand-sand p-4">
            <div>
              <h3 className="font-bold text-brand-dark">گالری تصاویر عمومی محصول</h3>
              <p className="mt-1 text-xs text-gray-500">
                این تصاویر زمانی نمایش داده می‌شوند که مشتری رنگی انتخاب نکرده باشد.
              </p>
            </div>

            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className={inputCls}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                setPendingProductImages((current) => [...current, ...files]);
                e.target.value = '';
              }}
            />

            <p className="text-xs text-gray-500">
              امکان انتخاب چند تصویر؛ JPG، PNG یا WebP؛ حداکثر ۵ مگابایت برای هر تصویر
            </p>

            {productGalleryImages.map((image, index) => (
              <div
                key={image.id}
                className="flex items-center gap-3 rounded-xl border border-brand-sand p-2"
              >
                <img
                  src={image.image_url}
                  alt={`تصویر عمومی ${index + 1}`}
                  className="h-16 w-16 rounded-lg border object-cover"
                />
                <span className="min-w-0 flex-1 text-xs text-gray-600">
                  تصویر {index + 1}
                  {deletedProductImageIds.includes(image.id) && (
                    <span className="block text-red-600">برای حذف علامت‌گذاری شده</span>
                  )}
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={index === 0 || deletedProductImageIds.includes(image.id)}
                    onClick={() => setProductGalleryImages((current) => {
                      const next = [...current];
                      [next[index - 1], next[index]] = [next[index], next[index - 1]];
                      return next;
                    })}
                  >↑</button>
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={index === productGalleryImages.length - 1 || deletedProductImageIds.includes(image.id)}
                    onClick={() => setProductGalleryImages((current) => {
                      const next = [...current];
                      [next[index], next[index + 1]] = [next[index + 1], next[index]];
                      return next;
                    })}
                  >↓</button>
                  <button
                    type="button"
                    className={btnDanger}
                    onClick={() => setDeletedProductImageIds((current) =>
                      current.includes(image.id)
                        ? current.filter((id) => id !== image.id)
                        : [...current, image.id]
                    )}
                  >
                    {deletedProductImageIds.includes(image.id) ? 'لغو حذف' : 'حذف'}
                  </button>
                </div>
              </div>
            ))}

            {pendingProductImages.map((file, index) => (
              <div
                key={`${file.name}-${file.size}-${index}`}
                className="flex items-center gap-2 rounded-lg bg-brand-cream p-2 text-xs"
              >
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <button
                  type="button"
                  className={btnDanger}
                  onClick={() => setPendingProductImages((current) =>
                    current.filter((_, i) => i !== index)
                  )}
                >
                  حذف
                </button>
              </div>
            ))}
          </section>

          <section className="space-y-3 rounded-2xl border border-brand-sand p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-brand-dark">رنگ‌بندی محصول</h3>
                <p className="mt-1 text-xs text-gray-500">
                  برای نمایش به مشتری، هر رنگ باید تصویر داشته باشد و فعال باشد.
                </p>
              </div>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => setVariants((current) => [...current, {
                  name: '',
                  color_code: '',
                  color_number: '',
                  is_active: true,
                  sort_order: current.length,
                  stock_quantity: '0',
                  low_stock_threshold: '5',
                  reserved_quantity: 0,
                  available_quantity: 0,
                  image_url: null,
                  imageFile: null,
                  galleryImages: [],
                  pendingImages: [],
                  deletedImageIds: [],
                }])}
              >
                افزودن رنگ +
              </button>
            </div>

            {variantsLoading && (
              <p className="text-sm text-gray-500">در حال دریافت رنگ‌های قبلی...</p>
            )}

            {!variantsLoading && variants.length === 0 && (
              <p className="rounded-xl bg-brand-cream p-3 text-sm text-brand-deep">
                هنوز رنگی برای این محصول ثبت نشده است.
              </p>
            )}

            {variants.map((variant, index) => (
              <div key={variant.id ?? `new-${index}`} className="space-y-3 rounded-xl bg-brand-cream p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">رنگ {index + 1}</span>
                  <button
                    type="button"
                    className={btnDanger}
                    onClick={() => {
                      if (variant.id) {
                        setDeletedVariantIds((current) => [...current, variant.id!]);
                      }
                      setVariants((current) => current.filter((_, i) => i !== index));
                    }}
                  >
                    حذف رنگ
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className={labelCls}>نام رنگ</label>
                    <input
                      className={inputCls}
                      value={variant.name}
                      placeholder="مثلاً قهوه‌ای"
                      onChange={(e) => setVariants((current) => current.map((v, i) =>
                        i === index ? { ...v, name: e.target.value } : v
                      ))}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>کد رنگ</label>
                    <div className="flex gap-2">
                      <input
                        className={`${inputCls} min-w-0`}
                        dir="ltr"
                        placeholder="#AABBCC"
                        value={variant.color_code}
                        onChange={(e) => setVariants((current) => current.map((v, i) =>
                          i === index ? { ...v, color_code: e.target.value } : v
                        ))}
                      />
                      <input
                        aria-label="انتخاب رنگ"
                        type="color"
                        className="h-11 w-12 shrink-0 rounded-lg border border-brand-sand bg-white p-1"
                        value={/^#(?:[0-9a-fA-F]{6})$/.test(variant.color_code) ? variant.color_code : '#DFC39D'}
                        onChange={(e) => setVariants((current) => current.map((v, i) =>
                          i === index ? { ...v, color_code: e.target.value } : v
                        ))}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>شماره رنگ</label>
                    <input
                      className={inputCls}
                      value={variant.color_number}
                      placeholder="اختیاری"
                      onChange={(e) => setVariants((current) => current.map((v, i) =>
                        i === index ? { ...v, color_number: e.target.value } : v
                      ))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>موجودی همین رنگ</label>
                    <input
                      className={inputCls}
                      inputMode="numeric"
                      value={variant.stock_quantity}
                      onChange={(e) => setVariants((current) => current.map((v, i) =>
                        i === index ? { ...v, stock_quantity: e.target.value } : v
                      ))}
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      رزروشده: {formatNumber(variant.reserved_quantity)} | قابل فروش پس از ثبت: {formatNumber(Math.max(0, (parseNumber(variant.stock_quantity) ?? 0) - variant.reserved_quantity))}
                    </p>
                  </div>
                  <div>
                    <label className={labelCls}>آستانه هشدار همین رنگ</label>
                    <input
                      className={inputCls}
                      inputMode="numeric"
                      value={variant.low_stock_threshold}
                      onChange={(e) => setVariants((current) => current.map((v, i) =>
                        i === index ? { ...v, low_stock_threshold: e.target.value } : v
                      ))}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelCls}>تصویر این رنگ</label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className={inputCls}
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setVariants((current) => current.map((v, i) =>
                        i === index ? { ...v, imageFile: file } : v
                      ));
                    }}
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    JPG، PNG یا WebP؛ حداکثر ۵ مگابایت
                  </p>
                  {(variant.imageFile || variant.image_url) && (
                    <div className="mt-2 flex items-center gap-3">
                      <img
                        src={variant.imageFile ? URL.createObjectURL(variant.imageFile) : variant.image_url ?? ''}
                        alt={variant.name || `رنگ ${index + 1}`}
                        className="h-20 w-20 rounded-lg border border-brand-sand bg-white object-cover"
                      />
                      {variant.imageFile && (
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => setVariants((current) => current.map((v, i) =>
                            i === index ? { ...v, imageFile: null } : v
                          ))}
                        >
                          لغو تصویر جدید
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-brand-sand bg-white p-3">
                  <div>
                    <h4 className="text-sm font-bold text-brand-dark">
                      گالری تصاویر {variant.name.trim() || `رنگ ${index + 1}`}
                    </h4>
                    <p className="mt-1 text-xs text-gray-500">
                      این تصاویر فقط پس از انتخاب همین رنگ به مشتری نمایش داده می‌شوند.
                    </p>
                  </div>

                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className={inputCls}
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      setVariants((current) => current.map((v, i) =>
                        i === index
                          ? { ...v, pendingImages: [...v.pendingImages, ...files] }
                          : v
                      ));
                      e.target.value = '';
                    }}
                  />

                  {variant.galleryImages.map((image, imageIndex) => (
                    <div
                      key={image.id}
                      className="flex items-center gap-2 rounded-lg border border-brand-sand p-2"
                    >
                      <img
                        src={image.image_url}
                        alt={`تصویر ${imageIndex + 1} ${variant.name}`}
                        className="h-14 w-14 rounded-lg border object-cover"
                      />
                      <span className="min-w-0 flex-1 text-xs text-gray-600">
                        تصویر {imageIndex + 1}
                        {variant.deletedImageIds.includes(image.id) && (
                          <span className="block text-red-600">برای حذف علامت‌گذاری شده</span>
                        )}
                      </span>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          className={btnGhost}
                          disabled={imageIndex === 0 || variant.deletedImageIds.includes(image.id)}
                          onClick={() => setVariants((current) => current.map((v, i) => {
                            if (i !== index) return v;
                            const next = [...v.galleryImages];
                            [next[imageIndex - 1], next[imageIndex]] =
                              [next[imageIndex], next[imageIndex - 1]];
                            return { ...v, galleryImages: next };
                          }))}
                        >↑</button>
                        <button
                          type="button"
                          className={btnGhost}
                          disabled={
                            imageIndex === variant.galleryImages.length - 1 ||
                            variant.deletedImageIds.includes(image.id)
                          }
                          onClick={() => setVariants((current) => current.map((v, i) => {
                            if (i !== index) return v;
                            const next = [...v.galleryImages];
                            [next[imageIndex], next[imageIndex + 1]] =
                              [next[imageIndex + 1], next[imageIndex]];
                            return { ...v, galleryImages: next };
                          }))}
                        >↓</button>
                        <button
                          type="button"
                          className={btnDanger}
                          onClick={() => setVariants((current) => current.map((v, i) =>
                            i === index
                              ? {
                                  ...v,
                                  deletedImageIds: v.deletedImageIds.includes(image.id)
                                    ? v.deletedImageIds.filter((id) => id !== image.id)
                                    : [...v.deletedImageIds, image.id],
                                }
                              : v
                          ))}
                        >
                          {variant.deletedImageIds.includes(image.id) ? 'لغو حذف' : 'حذف'}
                        </button>
                      </div>
                    </div>
                  ))}

                  {variant.pendingImages.map((file, fileIndex) => (
                    <div
                      key={`${file.name}-${file.size}-${fileIndex}`}
                      className="flex items-center gap-2 rounded-lg bg-brand-cream p-2 text-xs"
                    >
                      <span className="min-w-0 flex-1 truncate">{file.name}</span>
                      <button
                        type="button"
                        className={btnDanger}
                        onClick={() => setVariants((current) => current.map((v, i) =>
                          i === index
                            ? {
                                ...v,
                                pendingImages: v.pendingImages.filter((_, j) => j !== fileIndex),
                              }
                            : v
                        ))}
                      >
                        حذف
                      </button>
                    </div>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={variant.is_active}
                    onChange={(e) => setVariants((current) => current.map((v, i) =>
                      i === index ? { ...v, is_active: e.target.checked } : v
                    ))}
                  />
                  این رنگ فعال باشد
                </label>
              </div>
            ))}
          </section>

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
