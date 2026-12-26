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

  const [allProfessionals, services] = await Promise.all([
    getProfessionals(),
    getServices(),
  ]);

  // Strict server-side RBAC isolation & % hiding
  const safeProfessionals =
    session.role === 'ADMIN'
      ? allProfessionals
      : session.role === 'PROFESSIONAL'
        ? allProfessionals
            .filter((p) => p.id === session.professionalId)
            .map((p) => ({ ...p, commissionRate: 0 }))
        : allProfessionals.map((p) => ({ ...p, commissionRate: 0 }));

  return (
    <ScheduleDashboard
      session={session}
      initialProfessionals={safeProfessionals}
      initialServices={services}
    />
  );
}
