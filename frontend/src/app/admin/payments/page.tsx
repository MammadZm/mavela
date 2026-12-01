'use client';

import React from 'react';
import { PageTitle } from '@/components/admin/ui';
import PendingCardPayments from '@/components/admin/payments/PendingCardPayments';
import CardDestinations from '@/components/admin/payments/CardDestinations';
import GatewaySettingsForm from '@/components/admin/payments/GatewaySettingsForm';

export default function AdminPaymentsPage() {
  return (
    <div>
      <PageTitle
        title="پرداخت"
        subtitle="بررسی رسیدهای کارت‌به‌کارت، کارت‌های مقصد و تنظیمات درگاه"
      />
      <div className="space-y-6">
        <PendingCardPayments />
        <CardDestinations />
        <GatewaySettingsForm />
      </div>
    </div>
  );
}
