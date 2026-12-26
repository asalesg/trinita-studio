import React from 'react';
import { redirect } from 'next/navigation';
import { getAdminUsers, getSession } from '@/features/auth/actions';
import { getProfessionalsWithSummary } from '@/features/professionals/actions';
import TeamDirectory from '@/features/professionals/components/TeamDirectory';

export default async function TeamPage() {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  if (session.role === 'PROFESSIONAL' && session.professionalId) {
    redirect(`/dashboard/team/${session.professionalId}`);
  }

  if (session.role !== 'ADMIN') {
    redirect('/dashboard');
  }

  const [team, adminUsers] = await Promise.all([
    getProfessionalsWithSummary(),
    getAdminUsers(),
  ]);

  return <TeamDirectory initialTeam={team} initialAdmins={adminUsers} />;
}
