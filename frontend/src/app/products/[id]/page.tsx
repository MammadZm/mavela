"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import {
  api,
  addCartItem,
  errMsg,
  getProductGallery,
  getVariantGallery,
  type ProductGalleryImage,
} from "@/lib/api";
import type { Product, ProductVariant } from "@/lib/types";
import { getToken } from "@/lib/auth";
import { addGuestItem } from "@/lib/guestCart";

const formatPrice = (price: number) =>
  new Intl.NumberFormat("fa-IR").format(price) + " تومان";

export default function ProductDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [productGalleryImages, setProductGalleryImages] = useState<ProductGalleryImage[]>([]);
  const [variantGalleries, setVariantGalleries] = useState<
    Record<string, ProductGalleryImage[]>
  >({});
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const dragStartX = useRef<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [addingToCart, setAddingToCart] = useState(false);
  const [cartMessage, setCartMessage] = useState("");
  const [addedOpen, setAddedOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProduct() {
      setLoading(true);
      setError("");
      setProductGalleryImages([]);
      setVariantGalleries({});
      setActiveImageIndex(0);

      try {
        const data = await api<Product>(
          `/products/${encodeURIComponent(params.id)}`
        );

        if (cancelled) return;

        setProduct(data);
        setQuantity(1);
        setVariants([]);
        setSelectedVariantId(null);

        const [variantResult, galleryResult] = await Promise.all([
          api<ProductVariant[]>(
            `/products/${encodeURIComponent(params.id)}/variants`
          ).catch(() => [] as ProductVariant[]),
          getProductGallery(params.id).catch(() => [] as ProductGalleryImage[]),
        ]);

        if (cancelled) return;

        const activeVariants = variantResult.filter(
          (variant) => variant.is_active
        );

        setVariants(activeVariants);
        setProductGalleryImages(galleryResult);

        const galleryEntries = await Promise.all(
          activeVariants.map(async (variant) => {
            const images = await getVariantGallery(params.id, variant.id)
              .catch(() => [] as ProductGalleryImage[]);
            return [variant.id, images] as const;
          })
        );

        if (!cancelled) {
          setVariantGalleries(Object.fromEntries(galleryEntries));
        }
      } catch (e) {
        if (!cancelled) setError(errMsg(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadProduct();

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  const unavailable = !product?.is_active || product?.is_out_of_stock;
  const selectedVariant = variants.find(
    (variant) => variant.id === selectedVariantId
  );
  const activeImageUrls = selectedVariant
    ? variantGalleries[selectedVariant.id]?.length
      ? variantGalleries[selectedVariant.id].map((image) => image.image_url)
      : selectedVariant.image_url
        ? [selectedVariant.image_url]
        : []
    : productGalleryImages.length
      ? productGalleryImages.map((image) => image.image_url)
      : product?.image_url
        ? [product.image_url]
        : [];

  const displayImage = activeImageUrls[activeImageIndex] || "/mavela-logo.png";

  const handleAddToCart = async () => {
    if (!product) return;
    if (variants.length > 0 && !selectedVariantId) {
      setCartMessage("ابتدا رنگ موردنظر را انتخاب کنید");
      return;
    }
    setAddingToCart(true);
    setCartMessage("");
    try {
      if (getToken()) {
        await addCartItem({
          product_id: product.id,
          variant_id: selectedVariantId,
          quantity,
        });
      } else {
        const label = selectedVariant
          ? [selectedVariant.name, selectedVariant.color_number].filter(Boolean).join(" · ")
          : "";
        addGuestItem({
          product_id: product.id,
          variant_id: selectedVariantId,
          quantity,
          title: product.title,
          image_url: selectedVariant?.image_url || product.image_url,
          unit_price: product.final_price,
          variant_label: label || null,
        });
      }
      setAddedOpen(true);
    } catch (e) {
      setCartMessage(errMsg(e));
    } finally {
      setAddingToCart(false);
    }
  };

  const changeImage = (direction: number) => {
    if (activeImageUrls.length < 2) return;
    setActiveImageIndex(
      (current) =>
        (current + direction + activeImageUrls.length) % activeImageUrls.length
    );
  };

  return (
    <main className="min-h-screen bg-brand-cream text-brand-dark" dir="rtl">
      <Header />

      <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-brand-deep transition hover:text-brand-bronze"
        >
          <span aria-hidden="true">→</span>
          بازگشت به فروشگاه
        </Link>

        {loading ? (
          <div className="mt-8 grid animate-pulse gap-8 md:grid-cols-2">
            <div className="aspect-square rounded-3xl bg-brand-sand/50" />
            <div className="space-y-5 py-4">
              <div className="h-8 w-2/3 rounded bg-brand-sand/50" />
              <div className="h-5 w-1/2 rounded bg-brand-sand/40" />
              <div className="h-24 rounded bg-brand-sand/40" />
              <div className="h-12 w-1/2 rounded bg-brand-sand/50" />
            </div>
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="font-semibold text-red-700">
              دریافت اطلاعات محصول ناموفق بود
            </p>
            <p className="mt-2 text-sm text-red-600">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-xl bg-brand-dark px-5 py-3 text-sm text-white"
            >
              تلاش دوباره
            </button>
          </div>
        ) : !product || !product.is_active ? (
          <div className="mt-8 rounded-2xl border border-brand-sand bg-white/70 p-10 text-center">
            <h1 className="text-xl font-bold">محصول در دسترس نیست</h1>
            <p className="mt-3 text-sm text-brand-deep">
              این محصول پیدا نشد یا در حال حاضر برای فروش فعال نیست.
            </p>
          </div>
        ) : (
          <section className="mt-6 grid items-start gap-8 md:grid-cols-2 md:gap-12">
            <div className="overflow-hidden rounded-3xl border border-brand-sand/70 bg-white/70">
              <div
                className="relative flex aspect-square items-center justify-center bg-brand-sand/20"
                onPointerDown={(event) => {
                  dragStartX.current = event.clientX;
                }}
                onPointerUp={(event) => {
                  if (dragStartX.current === null) return;
                  const distance = event.clientX - dragStartX.current;
                  dragStartX.current = null;
                  if (Math.abs(distance) > 40) {
                    changeImage(distance > 0 ? -1 : 1);
                  }
                }}
                onPointerCancel={() => {
                  dragStartX.current = null;
                }}
                style={{ touchAction: "pan-y" }}
              >
                <img
                  src={displayImage}
                  alt={product.title}
                  draggable={false}
                  onError={(event) => {
                    if (!event.currentTarget.src.endsWith("/mavela-logo.png")) {
                      event.currentTarget.src = "/mavela-logo.png";
                    }
                  }}
                  className="h-full w-full select-none object-contain"
                />

                {activeImageUrls.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="تصویر قبلی"
                      onClick={() => changeImage(-1)}
                      className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl shadow transition hover:bg-white"
                    >
                      ›
                    </button>
                    <button
                      type="button"
                      aria-label="تصویر بعدی"
                      onClick={() => changeImage(1)}
                      className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl shadow transition hover:bg-white"
                    >
                      ‹
                    </button>
                    <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-dark/75 px-3 py-1 text-xs text-white">
                      {(activeImageIndex + 1).toLocaleString("fa-IR")} از {activeImageUrls.length.toLocaleString("fa-IR")}
                    </span>
                  </>
                )}

                {product.final_price < product.price && (
                  <span className="absolute right-4 top-4 rounded-full bg-brand-dark px-4 py-2 text-sm font-bold text-brand-gold">
                    تخفیف ویژه
                  </span>
                )}

                {product.is_out_of_stock && (
                  <span className="absolute bottom-4 right-4 rounded-full bg-red-700 px-4 py-2 text-sm text-white">
                    ناموجود
                  </span>
                )}
              </div>

              {activeImageUrls.length > 1 && (
                <div className="flex gap-2 overflow-x-auto p-3" dir="rtl">
                  {activeImageUrls.map((imageUrl, index) => (
                    <button
                      key={`${imageUrl}-${index}`}
                      type="button"
                      onClick={() => setActiveImageIndex(index)}
                      aria-label={`نمایش تصویر ${index + 1}`}
                      aria-pressed={activeImageIndex === index}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                        activeImageIndex === index
                          ? "border-brand-dark ring-2 ring-brand-gold"
                          : "border-brand-sand hover:border-brand-bronze"
                      }`}
                    >
                      <img
                        src={imageUrl}
                        alt={`تصویر ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-brand-sand/70 bg-white/70 p-5 sm:p-8">
              <p className="text-sm text-brand-bronze">
                فروشگاه محصولات مراقبت و زیبایی ماوِلا
              </p>

              <h1 className="mt-3 text-2xl font-bold leading-relaxed text-brand-dark sm:text-3xl">
                {product.title}
              </h1>

              <div className="mt-5 h-px bg-brand-sand/70" />

              {variants.length > 0 && (
                <div className="mt-6">
                  <h2 className="font-bold text-brand-deep">انتخاب رنگ</h2>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {variants.map((variant, index) => (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={variant.is_out_of_stock}
                        onClick={() => {
                          setSelectedVariantId(variant.id);
                          setActiveImageIndex(0);
                        }}
                        aria-pressed={selectedVariantId === variant.id}
                        aria-label={`${variant.name || `رنگ ${index + 1}`}${variant.is_out_of_stock ? '، تمام شده' : ''}`}
                        className={`group flex min-w-24 flex-col items-center gap-2 rounded-xl border p-2 transition ${
                          variant.is_out_of_stock
                            ? "cursor-not-allowed border-slate-200 bg-slate-100 opacity-50 grayscale"
                            : selectedVariantId === variant.id
                              ? "border-brand-dark bg-brand-cream ring-2 ring-brand-gold"
                              : "border-brand-sand bg-white hover:border-brand-bronze"
                        }`}
                      >
                        <span className="h-16 w-16 overflow-hidden rounded-lg bg-brand-sand/30">
                          <img
                            src={
                              variantGalleries[variant.id]?.[0]?.image_url ||
                              variant.image_url ||
                              "/mavela-logo.png"
                            }
                            alt={variant.name || `رنگ ${index + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </span>
                        <span className="flex items-center gap-1.5 text-xs font-medium text-brand-dark">
                          {variant.color_code && (
                            <span
                              aria-hidden="true"
                              className="h-3 w-3 rounded-full border border-black/10"
                              style={{ backgroundColor: variant.color_code }}
                            />
                          )}
                          {variant.name?.trim() || `رنگ ${index + 1}`}
                        </span>
                        {variant.is_out_of_stock && <span className="text-[10px] font-semibold text-slate-500">تمام شده</span>}
                      </button>
                    ))}
                  </div>
                  {selectedVariant && (
                    <div className="mt-3 space-y-1 text-xs text-brand-deep">
                      <p>
                        رنگ انتخاب‌شده: {selectedVariant.name?.trim() || "رنگ محصول"}
                      </p>
                      {selectedVariant.color_code && (
                        <p>
                          کد رنگ: <span dir="ltr">{selectedVariant.color_code}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="mt-6">
                <h2 className="font-bold text-brand-deep">توضیحات محصول</h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-brand-dark/80">
                  {product.description?.trim() || "توضیحاتی برای این محصول ثبت نشده است."}
                </p>
              </div>

              <div className="mt-7 rounded-2xl bg-brand-cream p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-brand-deep">قیمت محصول</span>
                  <div className="text-left">
                    {product.final_price < product.price && (
                      <p className="text-xs text-gray-500 line-through">
                        {formatPrice(product.price)}
                      </p>
                    )}
                    <p className="mt-1 text-xl font-bold text-brand-dark">
                      {formatPrice(product.final_price)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between text-sm">
                <span className="text-brand-deep">وضعیت موجودی</span>
                {variants.length > 0 ? (
                  selectedVariant?.is_out_of_stock ? (
                    <span className="font-semibold text-red-600">این رنگ تمام شده است</span>
                  ) : selectedVariant ? (
                    <span className="font-semibold text-green-700">این رنگ موجود است</span>
                  ) : (
                    <span className="font-semibold text-brand-deep">برای مشاهده وضعیت، رنگ را انتخاب کنید</span>
                  )
                ) : product.is_out_of_stock ? (
                  <span className="font-semibold text-red-600">ناموجود</span>
                ) : (
                  <span className="font-semibold text-green-700">موجود</span>
                )}
              </div>

              {!product.is_out_of_stock && (variants.length === 0 || (selectedVariant && !selectedVariant.is_out_of_stock)) && (
                <div className="mt-6">
                  <label className="mb-3 block text-sm font-semibold">
                    تعداد
                  </label>
                  <div className="flex w-fit items-center overflow-hidden rounded-xl border border-brand-sand bg-white">
                    <button
                      type="button"
                      aria-label="افزایش تعداد"
                      disabled={quantity >= 99}
                      onClick={() => setQuantity((current) => Math.min(current + 1, 99))}
                      className="h-11 w-12 text-lg transition hover:bg-brand-sand/40 disabled:opacity-40"
                    >
                      +
                    </button>
                    <span className="min-w-12 text-center font-bold">
                      {quantity.toLocaleString("fa-IR")}
                    </span>
                    <button
                      type="button"
                      aria-label="کاهش تعداد"
                      disabled={quantity <= 1}
                      onClick={() =>
                        setQuantity((current) => Math.max(1, current - 1))
                      }
                      className="h-11 w-12 text-lg transition hover:bg-brand-sand/40 disabled:opacity-40"
                    >
                      −
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={addingToCart || unavailable || (variants.length > 0 && !selectedVariant)}
                className="mt-7 w-full rounded-xl bg-brand-dark px-5 py-4 font-semibold text-brand-cream transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-50"
              >
                {addingToCart ? "در حال افزودن..." : "افزودن به سبد خرید"}
              </button>
              {cartMessage && (
                <p role="status" className={`mt-3 text-center text-sm ${cartMessage.includes("موفقیت") ? "text-green-700" : "text-red-600"}`}>
                  {cartMessage}
                </p>
              )}
            </div>
          </section>
        )}
      </div>

      {addedOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="محصول به سبد اضافه شد"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setAddedOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg font-bold text-brand-dark">محصول به سبد خرید اضافه شد</p>
            <p className="mt-2 text-sm text-brand-deep">{product?.title}</p>
            <div className="mt-6 grid gap-3">
              <Link
                href="/cart"
                className="rounded-xl bg-brand-dark px-5 py-3 font-semibold text-brand-cream"
              >
                مشاهده سبد و پرداخت
              </Link>
              <Link
                href="/"
                className="rounded-xl border border-brand-sand px-5 py-3 font-semibold text-brand-dark"
              >
                ادامه خرید
              </Link>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
