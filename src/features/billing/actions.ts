'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { revalidatePath } from 'next/cache';
import { ProfessionalType } from '@prisma/client';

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
  paidAt: string | null;
}

export interface BillingSummary {
  grossTotal: number;
  salonTotal: number;
  professionalTotal: number;
  payoutPendingTotal: number; // commissions not yet paid out
  records: BillingRecord[];
}

export interface ProfessionalClosingRow {
  professionalId: string;
  name: string;
  type: ProfessionalType;
  active: boolean;
  pixKey: string | null;
  phone: string | null;
  commissionRate: number;
  unsettledCount: number;
  unsettledGross: number;
  unsettledCommission: number;
  unsettledSalon: number;
  oldestUnsettledDate: string | null;
  newestUnsettledDate: string | null;
  settledThisWeekCount: number;
  settledThisWeekCommission: number;
  lastPaymentMethod: string | null;
  lastPaidAt: string | null;
}

export interface WeeklyClosingSummary {
  totalPendingToPay: number;
  totalPendingProfessionals: number;
  totalPaidThisWeek: number;
  rows: ProfessionalClosingRow[];
}

const SPECIALTY_ORDER: Record<ProfessionalType, number> = {
  MANICURE: 0,
  HAIRDRESSER: 1,
  DEPILATION: 2,
};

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
        paidAt: app.paidAt ? app.paidAt.toISOString() : null,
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

export async function getWeeklyClosingSummary(): Promise<{
  success: boolean;
  data?: WeeklyClosingSummary;
  error?: string;
}> {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return {
        success: false,
        error: 'Apenas administradoras podem acessar o fechamento semanal de repasses.',
      };
    }

    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(now);
    const [year, month, day] = todayStr.split('-').map(Number);
    const weekAgo = new Date(year, month - 1, day - 7);
    const y = weekAgo.getFullYear();
    const m = String(weekAgo.getMonth() + 1).padStart(2, '0');
    const d = String(weekAgo.getDate()).padStart(2, '0');
    const weekStart = new Date(`${y}-${m}-${d}T00:00:00.000-03:00`);

    const professionals = await db.professional.findMany({
      include: {
        appointments: {
          where: {
            status: 'CONFIRMED',
            OR: [
              { payoutStatus: 'UNSETTLED' },
              {
                payoutStatus: 'SETTLED',
                OR: [{ paidAt: { gte: weekStart } }, { date: { gte: weekStart } }],
              },
            ],
          },
          orderBy: { date: 'asc' },
        },
      },
    });

    let totalPendingToPay = 0;
    let totalPendingProfessionals = 0;
    let totalPaidThisWeek = 0;

    const rows: ProfessionalClosingRow[] = professionals
      .filter((p) => p.active || p.appointments.length > 0)
      .map((p) => {
        const rate = p.commissionRate ?? 0.6;
        const unsettled = p.appointments.filter((a) => a.payoutStatus === 'UNSETTLED');
        const settledWeek = p.appointments.filter((a) => a.payoutStatus === 'SETTLED');

        const unsettledGross = unsettled.reduce((acc, cur) => acc + cur.pricePaid, 0);
        const unsettledCommission = unsettledGross * rate;
        const unsettledSalon = unsettledGross * (1 - rate);

        const settledThisWeekCommission = settledWeek.reduce(
          (acc, cur) => acc + cur.pricePaid * rate,
          0
        );

        if (unsettledCommission > 0) {
          totalPendingToPay += unsettledCommission;
          totalPendingProfessionals += 1;
        }
        totalPaidThisWeek += settledThisWeekCommission;

        const latestSettled =
          settledWeek.length > 0
            ? [...settledWeek].sort((a, b) => {
                const ta = (a.paidAt ?? a.updatedAt).getTime();
                const tb = (b.paidAt ?? b.updatedAt).getTime();
                return tb - ta;
              })[0]
            : null;

        return {
          professionalId: p.id,
          name: p.name,
          type: p.type,
          active: p.active,
          pixKey: p.pixKey,
          phone: p.phone,
          commissionRate: rate,
          unsettledCount: unsettled.length,
          unsettledGross,
          unsettledCommission,
          unsettledSalon,
          oldestUnsettledDate: unsettled[0]?.date.toISOString() ?? null,
          newestUnsettledDate:
            unsettled[unsettled.length - 1]?.date.toISOString() ?? null,
          settledThisWeekCount: settledWeek.length,
          settledThisWeekCommission,
          lastPaymentMethod: latestSettled?.paymentMethod ?? null,
          lastPaidAt: latestSettled
            ? (latestSettled.paidAt ?? latestSettled.updatedAt).toISOString()
            : null,
        };
      })
      .sort((a, b) => {
        // Pending payouts first, then specialty order, then name
        if (a.unsettledCount > 0 && b.unsettledCount === 0) return -1;
        if (a.unsettledCount === 0 && b.unsettledCount > 0) return 1;
        const diff = (SPECIALTY_ORDER[a.type] ?? 9) - (SPECIALTY_ORDER[b.type] ?? 9);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    return {
      success: true,
      data: {
        totalPendingToPay,
        totalPendingProfessionals,
        totalPaidThisWeek,
        rows,
      },
    };
  } catch (error) {
    console.error('Error loading weekly closing summary:', error);
    return { success: false, error: 'Erro ao carregar folha de fechamento semanal.' };
  }
}

export async function getUnsettledAppointments(professionalId: string) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      throw new Error('Apenas administradores podem gerenciar pagamentos de profissionais.');
    }

    // Fetch ALL confirmed & unsettled appointments so nothing unpaid ever gets left behind
    const appointments = await db.appointment.findMany({
      where: {
        professionalId,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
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

const ALLOWED_PAYMENT_METHODS = new Set(['PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD']);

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
      return { success: false, error: 'Selecione ao menos um atendimento para liquidar.' };
    }

    if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) {
      return { success: false, error: 'Forma de pagamento inválida.' };
    }

    if (
      settlements.some(
        (s) => typeof s.pricePaid !== 'number' || !Number.isFinite(s.pricePaid) || s.pricePaid <= 0
      )
    ) {
      return {
        success: false,
        error: 'Todos os atendimentos liquidados devem ter um valor válido maior que zero.',
      };
    }

    const paidAt = new Date();

    // Atomic double-payment guard: only updates appointments still UNSETTLED
    await db.$transaction(
      settlements.map((item) =>
        db.appointment.updateMany({
          where: {
            id: item.id,
            status: 'CONFIRMED',
            payoutStatus: 'UNSETTLED',
          },
          data: {
            pricePaid: item.pricePaid,
            payoutStatus: 'SETTLED',
            paymentMethod,
            paidAt,
          },
        })
      )
    );

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/billing');
    revalidatePath('/dashboard/team', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error settling payout:', error);
    return { success: false, error: 'Erro ao registrar pagamento de comissão.' };
  }
}

export async function reopenPayout(appointmentId: string) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return { success: false, error: 'Apenas administradoras podem reabrir um repasse.' };
    }

    await db.appointment.update({
      where: { id: appointmentId },
      data: {
        payoutStatus: 'UNSETTLED',
        paymentMethod: null,
        paidAt: null,
      },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/billing');
    revalidatePath('/dashboard/team', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error reopening payout:', error);
    return { success: false, error: 'Erro ao reabrir repasse.' };
  }
}
