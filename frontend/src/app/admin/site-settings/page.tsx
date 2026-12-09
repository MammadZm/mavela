'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import type { SiteContact, SiteContactPhone } from '@/lib/types';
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
  const [phones, setPhones] = useState<SiteContactPhone[]>([]);
  const [phoneForm, setPhoneForm] = useState({ label: 'تماس با ما', phone_number: '' });
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState('');

  const loadPhones = async () => {
    try {
      setPhones(await api<SiteContactPhone[]>('/site-contact-phones'));
    } catch {
      setPhoneError('دریافت شماره‌های تلفن ناموفق بود');
    }
  };

  useEffect(() => {
    if (data) {
      setForm({
        contact_email: data.contact_email ?? '',
        instagram: data.instagram ?? '',
        telegram: data.telegram ?? '',
      });
    }
  }, [data]);

  useEffect(() => { void loadPhones(); }, []);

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

  const addPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneBusy(true);
    setPhoneError('');
    try {
      await api<SiteContactPhone>('/admin/site-contact-phones', {
        method: 'POST',
        body: {
          label: phoneForm.label.trim() || 'تماس با ما',
          phone_number: phoneForm.phone_number.trim(),
        },
      });
      setPhoneForm({ label: 'تماس با ما', phone_number: '' });
      await loadPhones();
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'ثبت شماره تلفن ناموفق بود');
    } finally {
      setPhoneBusy(false);
    }
  };

  const removePhone = async (id: string) => {
    if (!window.confirm('این شماره تلفن از فوتر حذف شود؟')) return;
    setPhoneError('');
    try {
      await api(`/admin/site-contact-phones/${id}`, { method: 'DELETE' });
      await loadPhones();
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'حذف شماره تلفن ناموفق بود');
    }
  };

  return (
    <div>
      <PageTitle
        title="تماس با ما"
        subtitle="اطلاعات تماس و شماره‌هایی که در فوتر سایت نمایش داده می‌شوند"
      />
      <ErrorBox message={error ?? action.error} />
      {action.ok && <p className="mb-3 text-sm text-emerald-700">{action.ok}</p>}

      {loading ? <Loading /> : (
        <Card>
          <form onSubmit={save} className="max-w-xl space-y-4">
            <div>
              <label className={labelCls}>ایمیل</label>
              <input className={inputCls} dir="ltr" type="email" placeholder="info@example.com"
                value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>آیدی اینستاگرام</label>
              <input className={inputCls} dir="ltr" placeholder="mavela.official"
                value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>آیدی تلگرام</label>
              <input className={inputCls} dir="ltr" placeholder="mavela_support"
                value={form.telegram} onChange={(e) => setForm({ ...form, telegram: e.target.value })} />
              <p className="mt-1 text-xs text-brand-bronze">فقط آیدی را بنویسید (با @ یا لینک کامل هم قبول است و خودکار اصلاح می‌شود).</p>
            </div>
            <div className="flex justify-end">
              <button type="submit" className={btnPrimary} disabled={action.busy}>
                {action.busy ? 'در حال ذخیره...' : 'ذخیره اطلاعات تماس'}
              </button>
            </div>
          </form>
        </Card>
      )}

      <div className="mt-6">
        <PageTitle title="شماره تلفن‌های فوتر" subtitle="می‌توانید چند شماره با عنوان جداگانه اضافه یا حذف کنید." />
        <ErrorBox message={phoneError} />
        <Card>
          <form onSubmit={addPhone} className="grid gap-3 md:grid-cols-3">
            <div>
              <label className={labelCls}>عنوان</label>
              <input className={inputCls} value={phoneForm.label}
                onChange={(e) => setPhoneForm({ ...phoneForm, label: e.target.value })}
                placeholder="پشتیبانی" maxLength={80} />
            </div>
            <div>
              <label className={labelCls}>شماره تلفن</label>
              <input className={inputCls} dir="ltr" type="tel" value={phoneForm.phone_number}
                onChange={(e) => setPhoneForm({ ...phoneForm, phone_number: e.target.value })}
                placeholder="02112345678" maxLength={20} required />
            </div>
            <div className="flex items-end">
              <button type="submit" className={btnPrimary} disabled={phoneBusy}>
                {phoneBusy ? 'در حال ثبت...' : 'افزودن شماره'}
              </button>
            </div>
          </form>
          <div className="mt-5 space-y-2">
            {phones.length === 0 ? <p className="text-sm text-brand-bronze">هنوز شماره‌ای ثبت نشده است.</p> :
              phones.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-sand/70 p-3">
                  <div>
                    <p className="font-semibold">{item.label}</p>
                    <p dir="ltr" className="text-sm text-brand-bronze">{item.phone_number}</p>
                  </div>
                  <button type="button" onClick={() => void removePhone(item.id)}
                    className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-700 hover:bg-rose-50">
                    حذف
                  </button>
                </div>
              ))
            }
          </div>
        </Card>
      </div>
    </div>
  );
}
