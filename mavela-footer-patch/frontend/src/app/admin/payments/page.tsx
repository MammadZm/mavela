'use client';

import React from 'react';
import { PageTitle } from '@/components/admin/ui';
import PendingCardPayments from '@/components/admin/payments/PendingCardPayments';
import CardDestinations from '@/components/admin/payments/CardDestinations';

export default function AdminPaymentsPage() {
  return (
    <div>
      <PageTitle
        title="پرداخت"
        subtitle="بررسی رسیدهای کارت‌به‌کارت و کارت‌های مقصد"
      />
      <div className="space-y-6">
        <PendingCardPayments />
        <CardDestinations />
      </div>
    </div>
  );
}
