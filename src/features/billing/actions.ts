'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { revalidatePath } from 'next/cache';

export interface BillingRecord {
  id: string;
  date: string;
  clientName: string;
  clientPhone: string;
  serviceName: string;
  professionalName: string;
  professionalId: string;
  commissionRate: number | null; // null for non-ADMIN so % is never exposed
  grossPrice: number | null; // null for PROFESSIONAL so % cannot be inferred
  salonShare: number | null; // null for PROFESSIONAL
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

    const isAdmin = session.role === 'ADMIN';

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

    const whereClause: Record<string, unknown> = {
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
    } else if (isAdmin && professionalId && professionalId !== 'all') {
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

    let grossTotal = 0;
    let salonTotal = 0;
    let professionalTotal = 0;
    let payoutPendingTotal = 0;

    const records: BillingRecord[] = appointments.map((app) => {
      const gross = app.pricePaid;
      const rate = app.professional?.commissionRate ?? 0.6;
      const profShare = gross * rate;
      const salShare = gross * (1 - rate);

      grossTotal += gross;
      salonTotal += salShare;
      professionalTotal += profShare;
      if (app.payoutStatus === 'UNSETTLED') {
        payoutPendingTotal += profShare;
      }

      return {
        id: app.id,
        date: app.date.toISOString(),
        clientName: app.clientName,
        clientPhone: app.clientPhone,
        serviceName: app.service.name,
        professionalName: app.professional.name,
        professionalId: app.professionalId,
        commissionRate: isAdmin ? rate : null,
        grossPrice: isAdmin ? gross : null,
        salonShare: isAdmin ? salShare : null,
        professionalShare: profShare,
        status: app.status,
        payoutStatus: app.payoutStatus,
        paymentMethod: app.paymentMethod,
      };
    });

    return {
      success: true,
      data: {
        grossTotal: isAdmin ? grossTotal : 0,
        salonTotal: isAdmin ? salonTotal : 0,
        professionalTotal,
        payoutPendingTotal,
        records,
      } as BillingSummary,
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao gerar relatório de faturamento.';
    console.error('Error fetching billing report:', error);
    return { success: false, error: message };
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
          gte: startOfWeek,
        },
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
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao buscar atendimentos pendentes.';
    console.error('Error fetching unsettled appointments:', error);
    return { success: false, error: message };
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

    await db.$transaction(
      settlements.map((item) =>
        db.appointment.update({
          where: { id: item.id },
          data: {
            pricePaid: item.pricePaid,
            payoutStatus: 'SETTLED',
            paymentMethod,
          },
        })
      )
    );

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/billing');
    revalidatePath('/dashboard/team');
    return { success: true };
  } catch (error) {
    console.error('Error settling payout:', error);
    return { success: false, error: 'Erro ao registrar pagamento de comissão.' };
  }
}
