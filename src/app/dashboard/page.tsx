import React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/features/auth/actions';
import { getProfessionals, getServices } from '@/features/professionals/actions';
import { getClients } from '@/features/schedule/actions';
import ScheduleDashboard from '@/features/schedule/components/ScheduleDashboard';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  const resolvedSearchParams = await searchParams;
  const initialDateStr =
    typeof resolvedSearchParams?.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(resolvedSearchParams.date)
      ? resolvedSearchParams.date
      : undefined;

  const [allProfessionals, services, initialClients] = await Promise.all([
    getProfessionals(),
    getServices(),
    session.role === 'CUSTOMER' ? Promise.resolve([]) : getClients(),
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
      initialClients={initialClients}
      initialDateStr={initialDateStr}
    />
  );
}
