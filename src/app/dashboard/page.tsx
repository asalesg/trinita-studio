import React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/features/auth/actions';
import { getProfessionals, getServices } from '@/features/professionals/actions';
import ScheduleDashboard from '@/features/schedule/components/ScheduleDashboard';

export default async function DashboardPage() {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  // Load database entities
  const [professionals, services] = await Promise.all([
    getProfessionals(),
    getServices(),
  ]);

  return (
    <ScheduleDashboard
      session={session}
      initialProfessionals={professionals}
      initialServices={services}
    />
  );
}
