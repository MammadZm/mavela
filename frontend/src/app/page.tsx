"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import Splash from "@/components/Splash";
import { api, errMsg } from "@/lib/api";
import type { Product } from "@/lib/types";

type StoreCategory = {
  id: string;
  name: string;
  slug: string;
  parent_id?: string | null;
};

const formatPrice = (price: number) =>
  new Intl.NumberFormat("fa-IR").format(price) + " تومان";

export default function HomePage() {
  const [showSplash, setShowSplash] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadStore() {
    setLoading(true);
    setError("");

    try {
      const [productData, categoryData] = await Promise.all([
        api<Product[]>("/products/", {
          query: { is_active: "true" },
        }),
        api<StoreCategory[]>("/categories/"),
      ]);

      setProducts(Array.isArray(productData) ? productData : []);
      setCategories(Array.isArray(categoryData) ? categoryData : []);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStore();
  }, []);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("fa");

    return products.filter((product) => {
      const matchesCategory =
        !selectedCategory || product.category_id === selectedCategory;

      const matchesSearch =
        !term ||
        product.title.toLocaleLowerCase("fa").includes(term) ||
        (product.description ?? "").toLocaleLowerCase("fa").includes(term);

      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, search]);

  if (showSplash) {
    return <Splash onFinish={() => setShowSplash(false)} />;
  }

  return (
    <main className="min-h-screen bg-brand-cream">
      <Header />

      <section className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <div className="mb-8 rounded-2xl bg-brand-dark px-5 py-8 text-brand-cream sm:px-10 sm:py-12">
          <p className="mb-3 text-sm text-brand-gold">
            فروشگاه محصولات مراقبت و زیبایی
          </p>

          <h1 className="text-2xl font-bold leading-relaxed sm:text-4xl">
            به ماوِلا خوش آمدید
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-7 text-brand-sand sm:text-base">
            محصولات مورد علاقه‌تان را پیدا کنید و با خیال راحت انتخاب کنید.
          </p>
        </div>

        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-brand-dark">
              محصولات فروشگاه
            </h2>
            <p className="mt-1 text-sm text-brand-deep">
              {loading
                ? "در حال دریافت محصولات..."
                : `${filteredProducts.length.toLocaleString("fa-IR")} محصول`}
            </p>
          </div>

          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="جست‌وجوی محصول..."
            aria-label="جست‌وجوی محصولات"
            className="w-full rounded-xl border border-brand-sand bg-white px-4 py-3 text-sm text-brand-dark outline-none transition focus:border-brand-bronze focus:ring-2 focus:ring-brand-gold/40 sm:max-w-sm"
          />
        </div>

        {categories.length > 0 && (
          <div className="mb-8 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("")}
              className={`rounded-full px-4 py-2 text-sm transition ${
                selectedCategory === ""
                  ? "bg-brand-dark text-brand-cream"
                  : "border border-brand-sand bg-white/60 text-brand-deep hover:bg-brand-sand/40"
              }`}
            >
              همه محصولات
            </button>

            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setSelectedCategory(category.id)}
                className={`rounded-full px-4 py-2 text-sm transition ${
                  selectedCategory === category.id
                    ? "bg-brand-dark text-brand-cream"
                    : "border border-brand-sand bg-white/60 text-brand-deep hover:bg-brand-sand/40"
                }`}
              >
                {category.name}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadStore()}
              className="mt-3 rounded-lg bg-red-100 px-4 py-2 font-medium hover:bg-red-200"
            >
              تلاش دوباره
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div
                key={index}
                className="animate-pulse overflow-hidden rounded-2xl border border-brand-sand/70 bg-white/60"
              >
                <div className="aspect-square bg-brand-sand/40" />
                <div className="space-y-3 p-4">
                  <div className="h-4 rounded bg-brand-sand/50" />
                  <div className="h-4 w-2/3 rounded bg-brand-sand/40" />
                </div>
              </div>
            ))}
          </div>
        ) : !error && filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-brand-sand bg-white/50 px-6 py-12 text-center">
            <p className="text-lg font-semibold text-brand-dark">
              محصولی پیدا نشد
            </p>
            <p className="mt-2 text-sm text-brand-deep">
              عبارت جست‌وجو یا دسته‌بندی انتخاب‌شده را تغییر دهید.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {filteredProducts.map((product) => (
              <article
                key={product.id}
                className="group overflow-hidden rounded-2xl border border-brand-sand/80 bg-white/80 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <Link
                  href={`/products/${product.id}`}
                  className="block"
                  aria-label={`مشاهده ${product.title}`}
                >
                  <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-brand-sand/20">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.title}
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.onerror = null;
                          event.currentTarget.src = "/mavela-logo.png";
                        }}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <img
                        src="/mavela-logo.png"
                        alt="لوگوی ماوِلا"
                        loading="lazy"
                        className="h-full w-full object-contain p-8"
                      />
                    )}

                    {product.is_out_of_stock && (
                      <span className="absolute right-2 top-2 rounded-full bg-brand-dark/90 px-3 py-1 text-xs text-white">
                        ناموجود
                      </span>
                    )}
                  </div>

                  <div className="p-3 sm:p-4">
                    <h3 className="line-clamp-2 min-h-12 text-sm font-semibold leading-6 text-brand-dark sm:text-base">
                      {product.title}
                    </h3>

                    <div className="mt-3">
                      {product.final_price < product.price && (
                        <p className="text-xs text-gray-500 line-through">
                          {formatPrice(product.price)}
                        </p>
                      )}

                      <p className="mt-1 text-sm font-bold text-brand-deep sm:text-base">
                        {formatPrice(product.final_price)}
                      </p>
                    </div>
                  </div>
                </Link>

                <div className="px-3 pb-3 sm:px-4 sm:pb-4">
                  <Link
                    href={`/products/${product.id}`}
                    className="block rounded-xl bg-brand-dark px-3 py-2.5 text-center text-xs font-medium text-brand-cream transition hover:bg-brand-deep sm:text-sm"
                  >
                    مشاهده محصول
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

    </main>
  );
}
