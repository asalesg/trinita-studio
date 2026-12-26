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

  if (session.role === 'CUSTOMER') {
    redirect('/dashboard');
  }

  // Only ADMIN receives the list of professionals (and their commission rates)
  const professionals = session.role === 'ADMIN' ? await getProfessionals(true) : [];

  return <BillingDashboard session={session} professionals={professionals} />;
}
