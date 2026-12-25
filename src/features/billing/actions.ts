'use strict';
'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { revalidatePath } from 'next/cache';
import { PayoutStatus } from '@prisma/client';

export interface BillingRecord {
  id: string;
  date: string;
  clientName: string;
  clientPhone: string;
  serviceName: string;
  professionalName: string;
  professionalId: string;
  grossPrice: number;
  salonShare: number;
  professionalShare: number;
  status: string;
  payoutStatus: string;
  paymentMethod: string | null;
}

export interface BillingSummary {
  grossTotal: number;
  salonTotal: number;
  professionalTotal: number;
  payoutPendingTotal: number; // commissions not yet paid out
  records: BillingRecord[];
}

export async function getBillingReport(
  period: 'daily' | 'weekly' | 'monthly',
  professionalId?: string
) {
  try {
    const session = await getSession();
    if (!session) {
      throw new Error('Não autenticado.');
    }

    if (session.role === 'CUSTOMER') {
      throw new Error('Acesso negado. Clientes não possuem acesso ao faturamento.');
    }

    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(now); // YYYY-MM-DD
    const [year, month, day] = todayStr.split('-').map(Number);

    const end = new Date(`${todayStr}T23:59:59.999-03:00`);
    let start: Date;

    if (period === 'daily') {
      start = new Date(`${todayStr}T00:00:00.000-03:00`);
    } else if (period === 'weekly') {
      const weekAgo = new Date(year, month - 1, day - 7);
      const y = weekAgo.getFullYear();
      const m = String(weekAgo.getMonth() + 1).padStart(2, '0');
      const d = String(weekAgo.getDate()).padStart(2, '0');
      start = new Date(`${y}-${m}-${d}T00:00:00.000-03:00`);
    } else {
      const m = String(month).padStart(2, '0');
      start = new Date(`${year}-${m}-01T00:00:00.000-03:00`);
    }

    // Dynamic database filter
    const whereClause: any = {
      date: {
        gte: start,
        lte: end,
      },
      status: 'CONFIRMED', // ONLY confirmed appointments count in faturamento
    };

    if (session.role === 'PROFESSIONAL') {
      if (!session.professionalId) {
        throw new Error('Perfil de profissional não associado ao usuário.');
      }
      whereClause.professionalId = session.professionalId;
    } else if (session.role === 'ADMIN' && professionalId && professionalId !== 'all') {
      whereClause.professionalId = professionalId;
    }

    const appointments = await db.appointment.findMany({
      where: whereClause,
      include: {
        professional: true,
        service: true,
      },
      orderBy: {
        date: 'desc',
      },
    });

    const records: BillingRecord[] = appointments.map((app) => {
      const gross = app.pricePaid;
      return {
        id: app.id,
        date: app.date.toISOString(),
        clientName: app.clientName,
        clientPhone: app.clientPhone,
        serviceName: app.service.name,
        professionalName: app.professional.name,
        professionalId: app.professionalId,
        grossPrice: gross,
        salonShare: gross * 0.4,
        professionalShare: gross * 0.6,
        status: app.status,
        payoutStatus: app.payoutStatus,
        paymentMethod: app.paymentMethod,
      };
    });

    const grossTotal = records.reduce((acc, curr) => acc + curr.grossPrice, 0);
    const salonTotal = records.reduce((acc, curr) => acc + curr.salonShare, 0);
    const professionalTotal = records.reduce((acc, curr) => acc + curr.professionalShare, 0);

    // Sum of unsettled commissions (60%)
    const payoutPendingTotal = appointments
      .filter((app) => app.payoutStatus === 'UNSETTLED')
      .reduce((acc, curr) => acc + curr.pricePaid * 0.6, 0);

    return {
      success: true,
      data: {
        grossTotal,
        salonTotal,
        professionalTotal,
        payoutPendingTotal,
        records,
      } as BillingSummary,
    };
  } catch (error: any) {
    console.error('Error fetching billing report:', error);
    return { success: false, error: error.message || 'Erro ao gerar relatório de faturamento.' };
  }
}

export async function getUnsettledAppointments(professionalId: string) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      throw new Error('Apenas administradores podem gerenciar pagamentos de profissionais.');
    }

    const startOfWeek = new Date();
    startOfWeek.setUTCDate(startOfWeek.getUTCDate() - 7); // Previous 7 days
    startOfWeek.setUTCHours(0, 0, 0, 0);

    const appointments = await db.appointment.findMany({
      where: {
        professionalId,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
        date: {
          gte: startOfWeek
        }
      },
      include: {
        service: true,
        professional: true,
      },
      orderBy: {
        date: 'asc',
      },
    });

    return { success: true, appointments };
  } catch (error: any) {
    console.error('Error fetching unsettled appointments:', error);
    return { success: false, error: error.message || 'Erro ao buscar atendimentos pendentes.' };
  }
}

export async function settlePayout(
  settlements: { id: string; pricePaid: number }[],
  paymentMethod: string
) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return { success: false, error: 'Apenas administradores podem liquidar pagamentos.' };
    }

    if (settlements.length === 0) {
      return { success: false, error: 'Nenhum atendimento para liquidar.' };
    }

    // Settle each appointment in a transaction
    await db.$transaction(
      settlements.map((item) =>
        db.appointment.update({
          where: { id: item.id },
          data: {
            pricePaid: item.pricePaid, // apply any corrections made by admin
            payoutStatus: 'SETTLED',
            paymentMethod: paymentMethod,
          },
        })
      )
    );

    revalidatePath('/dashboard/billing');
    return { success: true };
  } catch (error: any) {
    console.error('Error settling payout:', error);
    return { success: false, error: 'Erro ao registrar pagamento de comissão.' };
  }
}
