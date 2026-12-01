'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import type { GatewaySettings } from '@/lib/types';
import {
  Card, ErrorBox, Loading,
  btnPrimary, inputCls, labelCls,
} from '@/components/admin/ui';

interface Form {
  gateway_name: string;
  merchant_id: string;
  callback_url: string;
  is_sandbox: boolean;
  is_active: boolean;
}

export default function GatewaySettingsForm() {
  const { data, error, loading, reload } = useData<GatewaySettings>(() =>
    api<GatewaySettings>('/payments/online/settings')
  );
  const action = useAction();
  const [form, setForm] = useState<Form | null>(null);

  useEffect(() => {
    if (data) {
      setForm({
        gateway_name: data.gateway_name,
        merchant_id: data.merchant_id ?? '',
        callback_url: data.callback_url ?? '',
        is_sandbox: data.is_sandbox,
        is_active: data.is_active,
      });
    }
  }, [data]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const ok = await action.run(
      () =>
        api('/payments/online/settings', {
          method: 'PUT',
          body: {
            gateway_name: form.gateway_name.trim() || 'sandbox',
            merchant_id: form.merchant_id.trim() || null,
            callback_url: form.callback_url.trim() || null,
            is_sandbox: form.is_sandbox,
            is_active: form.is_active,
          },
        }),
      'تنظیمات ذخیره شد'
    );
    if (ok) reload();
  };

  return (
    <Card title="تنظیمات درگاه پرداخت آنلاین">
      <ErrorBox message={error ?? action.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading || !form ? (
        <Loading />
      ) : (
        <form onSubmit={save} className="space-y-4">
          <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            در کد فعلی فقط درگاه نمونهٔ sandbox پیاده‌سازی شده و همیشه «پرداخت موفق» برمی‌گرداند. این
            تنظیمات هنوز روی رفتار درگاه اثری ندارند و تا اتصال درگاه واقعی، آن‌ها را برای فروش واقعی
            استفاده نکنید.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>نام درگاه</label>
              <input
                className={inputCls}
                dir="ltr"
                value={form.gateway_name}
                onChange={(e) => setForm({ ...form, gateway_name: e.target.value })}
              />
            </div>
            <div>
              <label className={labelCls}>Merchant ID</label>
              <input
                className={inputCls}
                dir="ltr"
                value={form.merchant_id}
                onChange={(e) => setForm({ ...form, merchant_id: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>آدرس بازگشت (Callback URL)</label>
            <input
              className={inputCls}
              dir="ltr"
              value={form.callback_url}
              onChange={(e) => setForm({ ...form, callback_url: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.is_sandbox}
                onChange={(e) => setForm({ ...form, is_sandbox: e.target.checked })}
              />
              حالت آزمایشی (sandbox)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              درگاه فعال باشد
            </label>
          </div>
          <div className="flex justify-end">
            <button type="submit" className={btnPrimary} disabled={action.busy}>
              {action.busy ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}
