import React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/features/auth/actions';
import { getProfessionals } from '@/features/professionals/actions';
import BillingDashboard from '@/features/billing/components/BillingDashboard';

export default async function BillingPage() {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  // Customers are blocked from billing reports
  if (session.role === 'CUSTOMER') {
    redirect('/dashboard');
  }

  const professionals = await getProfessionals(true);

  return (
    <BillingDashboard 
      session={session} 
      professionals={professionals} 
    />
  );
}
