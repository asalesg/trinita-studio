'use strict';
'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { ProfessionalType } from '@prisma/client';
import { revalidatePath } from 'next/cache';

export async function getProfessionals() {
  try {
    const list = await db.professional.findMany({
      orderBy: { name: 'asc' },
    });

    // Custom sort to ensure MANICURES come first, then HAIRDRESSERS
    return list.sort((a, b) => {
      if (a.type === 'MANICURE' && b.type !== 'MANICURE') return -1;
      if (a.type !== 'MANICURE' && b.type === 'MANICURE') return 1;
      return 0;
    });
  } catch (error) {
    console.error('Error fetching professionals:', error);
    return [];
  }
}

export async function getServices() {
  try {
    return await db.service.findMany({
      orderBy: { name: 'asc' },
    });
  } catch (error) {
    console.error('Error fetching services:', error);
    return [];
  }
}

export async function createProfessional(name: string, type: ProfessionalType) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return { success: false, error: 'Não autorizado. Apenas administradores podem cadastrar profissionais.' };
  }

  if (!name.trim()) {
    return { success: false, error: 'O nome do profissional é obrigatório.' };
  }

  try {
    const newProfessional = await db.professional.create({
      data: { name, type },
    });

    // Automatically create a user for this professional with role PROFESSIONAL and random/simple username
    const username = name.toLowerCase().split(' ')[0] + Math.floor(Math.random() * 1000);
    await db.user.create({
      data: {
        username,
        name: `${name} (${type === 'MANICURE' ? 'Manicure' : 'Cabeleireira'})`,
        role: 'PROFESSIONAL',
        professionalId: newProfessional.id,
      },
    });

    revalidatePath('/dashboard');
    return { success: true, professional: newProfessional, username };
  } catch (error) {
    console.error('Error creating professional:', error);
    return { success: false, error: 'Erro ao cadastrar profissional.' };
  }
}

export async function createService(name: string, price: number) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return { success: false, error: 'Não autorizado. Apenas administradores podem cadastrar serviços.' };
  }

  if (!name.trim()) {
    return { success: false, error: 'O nome do serviço é obrigatório.' };
  }

  if (price <= 0) {
    return { success: false, error: 'O valor do serviço deve ser maior que zero.' };
  }

  try {
    const newService = await db.service.create({
      data: { name, price },
    });

    revalidatePath('/dashboard');
    return { success: true, service: newService };
  } catch (error) {
    console.error('Error creating service:', error);
    return { success: false, error: 'Erro ao cadastrar serviço.' };
  }
}
