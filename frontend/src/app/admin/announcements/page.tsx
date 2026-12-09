'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import type { NotificationCategory, User } from '@/lib/types';
import {
  Card, ErrorBox, Loading, PageTitle,
  btnDanger, btnPrimary, btnSecondary, inputCls, labelCls,
} from '@/components/admin/ui';

interface FormState {
  userId: string;
  title: string;
  message: string;
}

type RecipientAudience = 'all' | 'customers' | 'admins' | 'user';

const emptyForm: FormState = { userId: '', title: '', message: '' };

function recipientLabel(userId: string, users: User[]): string {
  if (!userId) return 'همهٔ کاربران فعال';
  const user = users.find((item) => item.id === userId);
  return user ? `${user.full_name} (${user.email})` : 'کاربر انتخاب‌شده';
}

function notificationRecipientLabel(audience: RecipientAudience, userId: string, users: User[]): string {
  if (audience === 'customers') return 'فقط مشتریان فعال';
  if (audience === 'admins') return 'فقط مدیران فعال';
  if (audience === 'user') return recipientLabel(userId, users);
  return 'همهٔ کاربران فعال';
}

export default function AdminAnnouncementsPage() {
  const { data, error, loading } = useData<User[]>(() => api<User[]>('/users/'));
  const users = data ?? [];
  const notifAction = useAction();
  const emailAction = useAction();

  const [categories, setCategories] = useState<NotificationCategory[]>([]);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [notif, setNotif] = useState<FormState>(emptyForm);
  const [notifAudience, setNotifAudience] = useState<RecipientAudience>('all');
  const [categoryId, setCategoryId] = useState('');
  const [email, setEmail] = useState<FormState>(emptyForm);
  const [notifFormError, setNotifFormError] = useState<string | null>(null);
  const [emailFormError, setEmailFormError] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      const rows = await api<NotificationCategory[]>('/notifications/types');
      setCategories(rows);
      setCategoriesError(null);
      setCategoryId((current) => current || rows[0]?.id || '');
    } catch (e) {
      setCategoriesError(e instanceof Error ? e.message : 'دریافت نوع‌های اطلاعیه ناموفق بود');
    }
  }, []);

  useEffect(() => { void loadCategories(); }, [loadCategories]);

  const recipientSelect = (value: string, onChange: (value: string) => void) => (
    <select className={inputCls} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">همهٔ کاربران فعال</option>
      {users.map((user) => (
        <option key={user.id} value={user.id}>{user.full_name} — {user.email}</option>
      ))}
    </select>
  );

  const addCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newCategoryName.trim();
    if (name.length < 2) return setCategoriesError('نام نوع اطلاعیه حداقل دو نویسه باشد');
    setCategoryBusy(true);
    try {
      const created = await api<NotificationCategory>('/notifications/types', {
        method: 'POST', body: { name },
      });
      setCategories((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name, 'fa')));
      setCategoryId(created.id);
      setNewCategoryName('');
      setCategoriesError(null);
    } catch (e) {
      setCategoriesError(e instanceof Error ? e.message : 'ثبت نوع اطلاعیه ناموفق بود');
    } finally {
      setCategoryBusy(false);
    }
  };

  const deactivateCategory = async (category: NotificationCategory) => {
    if (!window.confirm(`نوع «${category.name}» از فهرست انتخاب غیرفعال شود؟ اعلان‌های قبلی با همین عنوان حفظ می‌شوند.`)) return;
    setCategoryBusy(true);
    try {
      await api(`/notifications/types/${category.id}`, { method: 'DELETE' });
      setCategories((current) => current.filter((item) => item.id !== category.id));
      if (categoryId === category.id) setCategoryId('');
    } catch (e) {
      setCategoriesError(e instanceof Error ? e.message : 'غیرفعال‌کردن نوع ناموفق بود');
    } finally {
      setCategoryBusy(false);
    }
  };

  const sendNotification = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!categoryId) return setNotifFormError('ابتدا یک نوع اطلاعیه انتخاب کنید');
    if (!notif.title.trim()) return setNotifFormError('عنوان را وارد کنید');
    if (!notif.message.trim()) return setNotifFormError('متن پیام را وارد کنید');
    setNotifFormError(null);
    if (notifAudience === 'user' && !notif.userId) {
      return setNotifFormError('ابتدا کاربر موردنظر را انتخاب کنید');
    }
    const target = notificationRecipientLabel(notifAudience, notif.userId, users);
    if (!window.confirm(`اعلان برای «${target}» ارسال شود؟`)) return;

    const ok = await notifAction.run(
      () => api('/notifications/send', {
        method: 'POST',
        body: {
          user_id: notifAudience === 'user' ? notif.userId : null,
          audience: notifAudience === 'user' ? 'all' : notifAudience,
          title: notif.title.trim(),
          message: notif.message.trim(),
          category_id: categoryId,
          notif_type: 'system',
        },
      }),
      'اعلان ارسال شد'
    );
    if (ok) {
      setNotif(emptyForm);
      setNotifAudience('all');
    }
  };

  const sendEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.title.trim()) return setEmailFormError('موضوع را وارد کنید');
    if (!email.message.trim()) return setEmailFormError('متن ایمیل را وارد کنید');
    setEmailFormError(null);
    const target = recipientLabel(email.userId, users);
    if (!window.confirm(`ایمیل برای «${target}» ارسال شود؟ این کار قابل بازگشت نیست.`)) return;
    const ok = await emailAction.run(
      () => api('/notifications/send-email', {
        method: 'POST',
        body: { user_id: email.userId || null, subject: email.title.trim(), body: email.message.trim() },
      }),
      'ایمیل ارسال شد'
    );
    if (ok) setEmail(emptyForm);
  };

  return (
    <div>
      <PageTitle title="اطلاع‌رسانی" subtitle="مدیریت نوع اطلاعیه‌ها و ارسال اعلان داخلی و ایمیل" />
      <ErrorBox message={error ?? categoriesError} />
      {loading ? <Loading /> : (
        <div className="space-y-6">
          <Card title="مدیریت نوع اطلاعیه‌ها">
            <form onSubmit={addCategory} className="flex flex-col gap-2 sm:flex-row">
              <input className={inputCls} maxLength={80} placeholder="مثلاً جشنواره فروش، اطلاعیه ارسال، موجودی جدید"
                value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} />
              <button className={btnPrimary} type="submit" disabled={categoryBusy}>افزودن نوع اطلاعیه</button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.map((category) => (
                <span key={category.id} className="inline-flex items-center gap-2 rounded-full border border-brand-sand bg-brand-cream px-3 py-1.5 text-xs">
                  {category.name}
                  <button type="button" className="font-bold text-rose-700" disabled={categoryBusy}
                    aria-label={`غیرفعال‌کردن ${category.name}`} onClick={() => void deactivateCategory(category)}>×</button>
                </span>
              ))}
              {categories.length === 0 && <p className="text-xs text-brand-bronze">هنوز نوع فعالی ثبت نشده است.</p>}
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="ارسال اعلان داخلی">
              <ErrorBox message={notifFormError ?? notifAction.error} />
              {notifAction.ok && <p className="mb-3 text-sm text-emerald-700">{notifAction.ok}</p>}
              <form onSubmit={sendNotification} className="space-y-4">
                <div>
                  <label className={labelCls}>گیرنده</label>
                  <select
                    className={inputCls}
                    value={notifAudience}
                    onChange={(event) => {
                      setNotifAudience(event.target.value as RecipientAudience);
                      setNotif((form) => ({ ...form, userId: '' }));
                    }}
                  >
                    <option value="all">همهٔ کاربران فعال</option>
                    <option value="customers">فقط مشتریان فعال</option>
                    <option value="admins">فقط مدیران فعال</option>
                    <option value="user">یک کاربر مشخص</option>
                  </select>
                  {notifAudience === 'user' && (
                    <div className="mt-2">
                      {recipientSelect(notif.userId, (value) => setNotif((form) => ({ ...form, userId: value })))}
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelCls}>نوع اطلاعیه</label>
                  <select className={inputCls} required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                    <option value="">انتخاب نوع اطلاعیه</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </div>
                <div><label className={labelCls}>عنوان</label><input className={inputCls} maxLength={200} required value={notif.title}
                  onChange={(event) => setNotif((form) => ({ ...form, title: event.target.value }))} /></div>
                <div><label className={labelCls}>متن پیام</label><textarea className={inputCls} rows={5} required value={notif.message}
                  onChange={(event) => setNotif((form) => ({ ...form, message: event.target.value }))} /></div>
                <div className="flex justify-end"><button type="submit" className={btnPrimary} disabled={notifAction.busy || !categories.length}>
                  {notifAction.busy ? 'در حال ارسال...' : 'ارسال اعلان'}</button></div>
              </form>
            </Card>

            <Card title="ارسال ایمیل">
              <ErrorBox message={emailFormError ?? emailAction.error} />
              {emailAction.ok && <p className="mb-3 text-sm text-emerald-700">{emailAction.ok}</p>}
              <form onSubmit={sendEmail} className="space-y-4">
                <div><label className={labelCls}>گیرنده</label>{recipientSelect(email.userId, (value) => setEmail((form) => ({ ...form, userId: value })))}</div>
                <div><label className={labelCls}>موضوع</label><input className={inputCls} required value={email.title}
                  onChange={(event) => setEmail((form) => ({ ...form, title: event.target.value }))} /></div>
                <div><label className={labelCls}>متن ایمیل</label><textarea className={inputCls} rows={6} required value={email.message}
                  onChange={(event) => setEmail((form) => ({ ...form, message: event.target.value }))} /></div>
                <div className="flex justify-end"><button type="submit" className={btnPrimary} disabled={emailAction.busy}>
                  {emailAction.busy ? 'در حال ارسال...' : 'ارسال ایمیل'}</button></div>
              </form>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
