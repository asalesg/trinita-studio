import React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/features/auth/actions';
import { getProfessionalProfileReport } from '@/features/professionals/actions';
import ProfessionalProfileView from '@/features/professionals/components/ProfessionalProfileView';

interface ProfessionalProfilePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string }>;
}

export default async function ProfessionalProfilePage({
  params,
  searchParams,
}: ProfessionalProfilePageProps) {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }

  const { id } = await params;
  const { year } = await searchParams;

  if (session.role === 'CUSTOMER') {
    redirect('/dashboard');
  }

  if (session.role === 'PROFESSIONAL' && session.professionalId !== id) {
    if (session.professionalId) {
      redirect(`/dashboard/team/${session.professionalId}`);
    }
    redirect('/dashboard');
  }

  const parsedYear = year ? parseInt(year, 10) : undefined;
  const result = await getProfessionalProfileReport(id, parsedYear);

  if (!result.success || !result.data) {
    redirect(session.role === 'ADMIN' ? '/dashboard/team' : '/dashboard');
  }

  return <ProfessionalProfileView session={session} initialReport={result.data} />;
}
