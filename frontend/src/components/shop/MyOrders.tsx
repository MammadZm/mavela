"use client";

import Link from "next/link";
import { listMyOrders } from "@/lib/api";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE } from "@/lib/orderStatus";
import { useData } from "@/lib/useData";
import type { OrderSummary } from "@/lib/types";

export default function MyOrders() {
  const { data, error, loading } = useData<OrderSummary[]>(() => listMyOrders());
  const orders = data ?? [];

  return (
    <section className="mt-6">
      <h2 className="mb-3 text-lg font-bold">سفارش‌های من</h2>
      {loading ? (
        <p className="text-sm">در حال دریافت سفارش‌ها...</p>
      ) : error ? (
        <p className="text-sm text-red-700">{error}</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-brand-deep">هنوز سفارشی ثبت نکرده‌اید.</p>
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-sand p-3 text-sm hover:bg-brand-cream">
                <span>
                  {formatDateTime(o.created_at)} · {formatNumber(o.items_count)} کالا
                </span>
                <span className="font-semibold">{formatPrice(o.payable_amount)}</span>
                <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${ORDER_STATUS_TONE[o.status]}`}>
                  {o.status === "awaiting_payment" && o.receipt_submitted_at ? "در انتظار بررسی رسید" : ORDER_STATUS_LABEL[o.status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
