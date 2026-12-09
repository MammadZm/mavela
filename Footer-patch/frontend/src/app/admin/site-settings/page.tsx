'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import type { SiteContact } from '@/lib/types';
import {
  Card, ErrorBox, Loading, PageTitle,
  btnPrimary, inputCls, labelCls,
} from '@/components/admin/ui';

export default function AdminSiteSettingsPage() {
  const { data, error, loading, reload } = useData<SiteContact>(() =>
    api<SiteContact>('/admin/site-settings')
  );
  const action = useAction();
  const [form, setForm] = useState({ contact_email: '', instagram: '', telegram: '' });

  useEffect(() => {
    if (data) {
      setForm({
        contact_email: data.contact_email ?? '',
        instagram: data.instagram ?? '',
        telegram: data.telegram ?? '',
      });
    }
  }, [data]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await action.run(
      () =>
        api('/admin/site-settings', {
          method: 'PUT',
          body: {
            contact_email: form.contact_email.trim() || null,
            instagram: form.instagram.trim() || null,
            telegram: form.telegram.trim() || null,
          },
        }),
      'اطلاعات تماس ذخیره شد'
    );
    if (ok) reload();
  };

  return (
    <div>
      <PageTitle
        title="تماس با ما"
        subtitle="اطلاعاتی که در فوتر سایت نمایش داده می‌شود؛ فیلد خالی نمایش داده نمی‌شود"
      />
      <ErrorBox message={error ?? action.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading ? (
        <Loading />
      ) : (
        <Card>
          <form onSubmit={save} className="max-w-xl space-y-4">
            <div>
              <label className={labelCls}>ایمیل</label>
              <input
                className={inputCls}
                dir="ltr"
                type="email"
                placeholder="info@example.com"
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
              />
            </div>
            <div>
              <label className={labelCls}>آیدی اینستاگرام</label>
              <input
                className={inputCls}
                dir="ltr"
                placeholder="mavela.official"
                value={form.instagram}
                onChange={(e) => setForm({ ...form, instagram: e.target.value })}
              />
            </div>
            <div>
              <label className={labelCls}>آیدی تلگرام</label>
              <input
                className={inputCls}
                dir="ltr"
                placeholder="mavela_support"
                value={form.telegram}
                onChange={(e) => setForm({ ...form, telegram: e.target.value })}
              />
              <p className="mt-1 text-xs text-brand-bronze">
                فقط آیدی را بنویسید (با @ یا لینک کامل هم قبول است و خودکار اصلاح می‌شود).
              </p>
            </div>
            <div className="flex justify-end">
              <button type="submit" className={btnPrimary} disabled={action.busy}>
                {action.busy ? 'در حال ذخیره...' : 'ذخیره'}
              </button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
