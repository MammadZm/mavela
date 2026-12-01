'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { useData } from '@/lib/useData';
import { useAction } from '@/lib/useAction';
import type { User } from '@/lib/types';
import {
  Card, ErrorBox, Loading, PageTitle,
  btnPrimary, inputCls, labelCls,
} from '@/components/admin/ui';

type NotifType = 'system' | 'order_update' | 'payment_update';

const NOTIF_LABEL: Record<NotifType, string> = {
  system: 'اطلاعیهٔ عمومی',
  order_update: 'به‌روزرسانی سفارش',
  payment_update: 'به‌روزرسانی پرداخت',
};

// حدسی: اگر نام فیلدهای EmailNotificationRequest در بک‌اند فرق دارد، فقط همین تابع را اصلاح کنید
function buildEmailBody(userId: string, subject: string, body: string) {
  return { user_id: userId || null, subject, body };
}

interface FormState {
  userId: string;
  title: string;
  message: string;
}

const emptyForm: FormState = { userId: '', title: '', message: '' };

function recipientLabel(userId: string, users: User[]): string {
  if (!userId) return 'همهٔ کاربران فعال';
  const u = users.find((x) => x.id === userId);
  return u ? `${u.full_name} (${u.email})` : 'کاربر انتخاب‌شده';
}

export default function AdminAnnouncementsPage() {
  const { data, error, loading } = useData<User[]>(() => api<User[]>('/users/'));
  const users = data ?? [];

  const notifAction = useAction();
  const emailAction = useAction();

  const [notif, setNotif] = useState<FormState>(emptyForm);
  const [notifType, setNotifType] = useState<NotifType>('system');
  const [email, setEmail] = useState<FormState>(emptyForm);
  const [notifFormError, setNotifFormError] = useState<string | null>(null);
  const [emailFormError, setEmailFormError] = useState<string | null>(null);

  const recipientSelect = (value: string, onChange: (v: string) => void) => (
    <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">همهٔ کاربران فعال</option>
      {users.map((u) => (
        <option key={u.id} value={u.id}>
          {u.full_name} — {u.email}
        </option>
      ))}
    </select>
  );

  const sendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notif.title.trim()) return setNotifFormError('عنوان را وارد کنید');
    if (!notif.message.trim()) return setNotifFormError('متن پیام را وارد کنید');
    setNotifFormError(null);

    const target = recipientLabel(notif.userId, users);
    if (!window.confirm(`اعلان برای «${target}» ارسال شود؟`)) return;

    const ok = await notifAction.run(
      () =>
        api('/notifications/send', {
          method: 'POST',
          body: {
            user_id: notif.userId || null,
            title: notif.title.trim(),
            message: notif.message.trim(),
            notif_type: notifType,
          },
        }),
      'اعلان ارسال شد'
    );
    if (ok) setNotif(emptyForm);
  };

  const sendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.title.trim()) return setEmailFormError('موضوع را وارد کنید');
    if (!email.message.trim()) return setEmailFormError('متن ایمیل را وارد کنید');
    setEmailFormError(null);

    const target = recipientLabel(email.userId, users);
    if (!window.confirm(`ایمیل برای «${target}» ارسال شود؟ این کار قابل بازگشت نیست.`)) return;

    const ok = await emailAction.run(
      () =>
        api('/notifications/send-email', {
          method: 'POST',
          body: buildEmailBody(email.userId, email.title.trim(), email.message.trim()),
        }),
      'ایمیل ارسال شد'
    );
    if (ok) setEmail(emptyForm);
  };

  return (
    <div>
      <PageTitle title="اطلاع‌رسانی" subtitle="ارسال اعلان داخلی و ایمیل به کاربران" />

      <ErrorBox message={error} />

      {loading ? (
        <Loading />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="اعلان داخلی">
            <ErrorBox message={notifFormError ?? notifAction.error} />
            {notifAction.ok && <p className="mb-3 text-sm text-emerald-700">{notifAction.ok}</p>}
            <form onSubmit={sendNotification} className="space-y-4">
              <div>
                <label className={labelCls}>گیرنده</label>
                {recipientSelect(notif.userId, (v) => setNotif((f) => ({ ...f, userId: v })))}
              </div>
              <div>
                <label className={labelCls}>نوع اعلان</label>
                <select
                  className={inputCls}
                  value={notifType}
                  onChange={(e) => setNotifType(e.target.value as NotifType)}
                >
                  {(Object.keys(NOTIF_LABEL) as NotifType[]).map((t) => (
                    <option key={t} value={t}>{NOTIF_LABEL[t]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>عنوان</label>
                <input
                  className={inputCls}
                  maxLength={200}
                  value={notif.title}
                  onChange={(e) => setNotif((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div>
                <label className={labelCls}>متن پیام</label>
                <textarea
                  className={inputCls}
                  rows={5}
                  value={notif.message}
                  onChange={(e) => setNotif((f) => ({ ...f, message: e.target.value }))}
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" className={btnPrimary} disabled={notifAction.busy}>
                  {notifAction.busy ? 'در حال ارسال...' : 'ارسال اعلان'}
                </button>
              </div>
            </form>
          </Card>

          <Card title="ایمیل">
            <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              نام فیلدهای این فرم حدسی است و با بک‌اند تطبیق داده نشده. در صورت خطای 422 فایل
              <span dir="ltr"> schemas/notification.py </span>
              را بفرستید. ارسال واقعی هم به تنظیمات SMTP در فایل <span dir="ltr">.env</span> بستگی دارد.
            </p>
            <ErrorBox message={emailFormError ?? emailAction.error} />
            {emailAction.ok && <p className="mb-3 text-sm text-emerald-700">{emailAction.ok}</p>}
            <form onSubmit={sendEmail} className="space-y-4">
              <div>
                <label className={labelCls}>گیرنده</label>
                {recipientSelect(email.userId, (v) => setEmail((f) => ({ ...f, userId: v })))}
              </div>
              <div>
                <label className={labelCls}>موضوع</label>
                <input
                  className={inputCls}
                  value={email.title}
                  onChange={(e) => setEmail((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div>
                <label className={labelCls}>متن ایمیل</label>
                <textarea
                  className={inputCls}
                  rows={6}
                  value={email.message}
                  onChange={(e) => setEmail((f) => ({ ...f, message: e.target.value }))}
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" className={btnPrimary} disabled={emailAction.busy}>
                  {emailAction.busy ? 'در حال ارسال...' : 'ارسال ایمیل'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
