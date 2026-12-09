'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { AppNotification } from '@/lib/types';
import { Card, ErrorBox, Loading, PageTitle, btnDanger, btnSecondary } from '@/components/admin/ui';

const legacyTypeLabel: Record<AppNotification['notif_type'], string> = {
  system: 'سیستمی',
  order_update: 'سفارش',
  payment_update: 'پرداخت',
};

export default function AdminNotificationsPage() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await api<AppNotification[]>('/notifications/');
      setItems([...data].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'دریافت اعلان‌ها ناموفق بود');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const markRead = async (id: string) => {
    try {
      const updated = await api<AppNotification>(`/notifications/mark-read/${encodeURIComponent(id)}`, { method: 'POST' });
      setItems((current) => current.map((item) => item.id === id ? updated : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'علامت‌گذاری اعلان ناموفق بود');
    }
  };

  const removeNotification = async (item: AppNotification) => {
    const allRecipients = Boolean(item.group_id);
    const prompt = allRecipients
      ? 'این اعلان برای تمام گیرندگان حذف می‌شود. ادامه می‌دهید؟'
      : 'این اعلان حذف شود؟';
    if (!window.confirm(prompt)) return;
    setBusyIds((current) => [...current, item.id]);
    try {
      if (item.group_id) {
        await api(`/notifications/admin/groups/${encodeURIComponent(item.group_id)}`, { method: 'DELETE' });
        setItems((current) => current.filter((row) => row.group_id !== item.group_id));
      } else {
        await api(`/notifications/admin/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        setItems((current) => current.filter((row) => row.id !== item.id));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حذف اعلان ناموفق بود');
    } finally {
      setBusyIds((current) => current.filter((id) => id !== item.id));
    }
  };

  const unreadCount = items.filter((item) => !item.is_read).length;

  return (
    <div>
      <PageTitle
        title="اعلان‌های مدیریت"
        subtitle={`${new Intl.NumberFormat('fa-IR').format(unreadCount)} اعلان خوانده‌نشده`}
        action={<button type="button" onClick={() => void load()} className={btnSecondary}>بروزرسانی</button>}
      />
      <ErrorBox message={error} />
      {loading ? <Loading text="در حال دریافت اعلان‌ها..." /> : (
        <div className="space-y-3">
          {items.length === 0 ? (
            <Card><p className="py-5 text-center text-sm text-brand-bronze">هنوز اعلانی ثبت نشده است.</p></Card>
          ) : items.map((item) => (
            <Card key={item.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-brand-dark">{item.title}</h2>
                    <span className="rounded-full bg-brand-cream px-2 py-0.5 text-[11px] text-brand-bronze">
                      {item.category_name || legacyTypeLabel[item.notif_type]}
                    </span>
                    {!item.is_read && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">جدید</span>}
                  </div>
                  {item.message && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-brand-deep">{item.message}</p>}
                  <p className="mt-2 text-xs text-brand-bronze">{formatDateTime(item.created_at)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!item.is_read && <button type="button" onClick={() => void markRead(item.id)} className={btnSecondary}>خواندم</button>}
                  <button type="button" disabled={busyIds.includes(item.id)} onClick={() => void removeNotification(item)} className={btnDanger}>
                    {busyIds.includes(item.id) ? 'در حال حذف...' : item.group_id ? 'حذف برای همه گیرندگان' : 'حذف اعلان'}
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
