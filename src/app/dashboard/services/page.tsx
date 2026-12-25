import React from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/features/auth/actions';
import { getServices } from '@/features/professionals/actions';
import ServicesCatalog from '@/features/professionals/components/ServicesCatalog';

export default async function ServicesPage() {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  const services = await getServices();

  return <ServicesCatalog session={session} initialServices={services} />;
}
