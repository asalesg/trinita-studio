'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { revalidatePath } from 'next/cache';
import { ProfessionalType } from '@prisma/client';
import { getSalonPayrollWeekRange } from '@/lib/format';
import {
  fromCents,
  getEffectiveCommissionRate,
  splitCommission,
  toCents,
} from '@/lib/money';

export interface AdvanceItem {
  id: string;
  professionalId: string;
  amount: number;
  reason: string | null;
  date: string;
  status: string;
  settledAt: string | null;
}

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
  clientPaymentMethod: string | null; // null for PROFESSIONAL
  paidAt: string | null;
}

export interface BillingSummary {
  weekLabel: string | null;
  grossTotal: number;
  salonTotal: number;
  professionalTotal: number;
  payoutPendingTotal: number; // commissions not yet paid out (before advances)
  unsettledAdvancesTotal: number;
  netPayoutPendingTotal: number; // commissions not yet paid out minus unsettled advances
  settledTotal: number; // settled commissions in period
  settledAdvancesTotal: number; // advances settled in period
  settledNetTotal: number; // settled commissions minus settled advances in period
  clientPaymentTotals: Record<string, number>; // ADMIN only
  unsettledAdvances: AdvanceItem[];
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
  unsettledAdvancesTotal: number;
  unsettledAdvancesCount: number;
  unsettledAdvances: AdvanceItem[];
  netToPay: number;
  oldestUnsettledDate: string | null;
  newestUnsettledDate: string | null;
  settledThisWeekCount: number;
  settledThisWeekCommission: number;
  settledThisWeekAdvances: number;
  settledThisWeekNet: number;
  lastPaymentMethod: string | null;
  lastPaidAt: string | null;
}

export interface WeeklyClosingSummary {
  weekLabel: string;
  weekStartStr: string;
  weekEndStr: string;
  weekOffset: number;
  unconfirmedWeekCount: number;
  unconfirmedWeekDates: string[];
  clientPaymentTotals: Record<string, number>;
  totalPendingCommission: number;
  totalPendingAdvances: number;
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

const ALLOWED_PAYMENT_METHODS = new Set(['PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD']);

function toSaoPauloDateStr(dt: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(dt);
}

export async function getBillingReport(
  period: 'daily' | 'weekly' | 'monthly',
  professionalId?: string,
  weekOffset = 0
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
    const todayStr = toSaoPauloDateStr(now);
    const [year, month] = todayStr.split('-').map(Number);

    let start: Date;
    let end: Date;
    let weekLabel: string | null = null;

    if (period === 'daily') {
      start = new Date(`${todayStr}T00:00:00.000-03:00`);
      end = new Date(`${todayStr}T23:59:59.999-03:00`);
    } else if (period === 'weekly') {
      const range = getSalonPayrollWeekRange(now, weekOffset);
      start = range.start;
      end = range.end;
      weekLabel = range.label;
    } else {
      const m = String(month).padStart(2, '0');
      start = new Date(`${year}-${m}-01T00:00:00.000-03:00`);
      end = new Date(`${todayStr}T23:59:59.999-03:00`);
    }

    const scopedProfessionalId =
      session.role === 'PROFESSIONAL'
        ? session.professionalId
        : isAdmin && professionalId && professionalId !== 'all'
          ? professionalId
          : undefined;

    if (session.role === 'PROFESSIONAL' && !scopedProfessionalId) {
      throw new Error('Perfil de profissional não associado ao usuário.');
    }

    const whereClause: Record<string, unknown> = {
      date: {
        gte: start,
        lte: end,
      },
      status: 'CONFIRMED', // ONLY confirmed appointments count in faturamento
    };

    if (scopedProfessionalId) {
      whereClause.professionalId = scopedProfessionalId;
    }

    const [appointments, rawAdvances] = await Promise.all([
      db.appointment.findMany({
        where: whereClause,
        include: {
          professional: true,
          service: true,
        },
        orderBy: {
          date: 'desc',
        },
      }),
      db.professionalAdvance
        ? db.professionalAdvance.findMany({
            where: scopedProfessionalId ? { professionalId: scopedProfessionalId } : undefined,
            orderBy: { date: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const advances = Array.isArray(rawAdvances) ? rawAdvances : [];

    let grossCents = 0;
    let salonCents = 0;
    let profCents = 0;
    let pendingCents = 0;
    let settledCents = 0;
    const clientMethodCents: Record<string, number> = {};

    const records: BillingRecord[] = appointments.map((app) => {
      const rate = getEffectiveCommissionRate(app);
      const split = splitCommission(app.pricePaid, rate);

      grossCents += split.grossCents;
      salonCents += split.salonCents;
      profCents += split.professionalCents;

      if (app.payoutStatus === 'UNSETTLED') {
        pendingCents += split.professionalCents;
      } else {
        settledCents += split.professionalCents;
      }

      if (isAdmin) {
        const bucket = app.clientPaymentMethod || 'UNSPECIFIED';
        clientMethodCents[bucket] = (clientMethodCents[bucket] ?? 0) + split.grossCents;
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
        grossPrice: isAdmin ? split.gross : null,
        salonShare: isAdmin ? split.salonShare : null,
        professionalShare: split.professionalShare,
        status: app.status,
        payoutStatus: app.payoutStatus,
        paymentMethod: app.paymentMethod,
        clientPaymentMethod: isAdmin ? app.clientPaymentMethod ?? null : null,
        paidAt: app.paidAt ? app.paidAt.toISOString() : null,
      };
    });

    const unsettledAdvancesList = advances.filter((adv) => adv.status === 'UNSETTLED');
    const unsettledAdvancesCents = unsettledAdvancesList.reduce(
      (acc, adv) => acc + toCents(adv.amount),
      0
    );

    const settledAdvancesInPeriod = advances.filter((adv) => {
      if (adv.status !== 'SETTLED') return false;
      const ref = adv.settledAt ?? adv.date;
      return ref >= start && ref <= end;
    });
    const settledAdvancesCents = settledAdvancesInPeriod.reduce(
      (acc, adv) => acc + toCents(adv.amount),
      0
    );

    const clientPaymentTotals: Record<string, number> = {};
    if (isAdmin) {
      for (const [k, cents] of Object.entries(clientMethodCents)) {
        clientPaymentTotals[k] = fromCents(cents);
      }
    }

    return {
      success: true,
      data: {
        weekLabel,
        grossTotal: isAdmin ? fromCents(grossCents) : 0,
        salonTotal: isAdmin ? fromCents(salonCents) : 0,
        professionalTotal: fromCents(profCents),
        payoutPendingTotal: fromCents(pendingCents),
        unsettledAdvancesTotal: fromCents(unsettledAdvancesCents),
        netPayoutPendingTotal: fromCents(pendingCents - unsettledAdvancesCents),
        settledTotal: fromCents(settledCents),
        settledAdvancesTotal: fromCents(settledAdvancesCents),
        settledNetTotal: fromCents(settledCents - settledAdvancesCents),
        clientPaymentTotals,
        unsettledAdvances: unsettledAdvancesList.map((adv) => ({
          id: adv.id,
          professionalId: adv.professionalId,
          amount: adv.amount,
          reason: adv.reason,
          date: adv.date.toISOString(),
          status: adv.status,
          settledAt: adv.settledAt ? adv.settledAt.toISOString() : null,
        })),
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

export async function getWeeklyClosingSummary(weekOffset = 0): Promise<{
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

    const weekRange = getSalonPayrollWeekRange(new Date(), weekOffset);
    const { start, end } = weekRange;

    const [professionals, unconfirmedApps] = await Promise.all([
      db.professional.findMany({
        include: {
          appointments: {
            where: {
              status: 'CONFIRMED',
              OR: [
                ...(weekOffset === 0 ? [{ payoutStatus: 'UNSETTLED' as const }] : []),
                { date: { gte: start, lte: end } },
                { paidAt: { gte: start, lte: end } },
              ],
            },
            orderBy: { date: 'asc' },
          },
          advances: {
            orderBy: { date: 'desc' },
          },
        },
      }),
      db.appointment.findMany({
        where: {
          status: 'PENDING',
          date: { gte: start, lte: end },
        },
        select: { date: true },
        orderBy: { date: 'asc' },
      }),
    ]);

    const unconfirmedDateSet = new Set<string>();
    if (Array.isArray(unconfirmedApps)) {
      for (const item of unconfirmedApps) {
        unconfirmedDateSet.add(toSaoPauloDateStr(item.date));
      }
    }

    let totalPendingCommissionCents = 0;
    let totalPendingAdvancesCents = 0;
    let totalPendingToPayCents = 0;
    let totalPendingProfessionals = 0;
    let totalPaidThisWeekCents = 0;
    const clientMethodCents: Record<string, number> = {};

    const rows: ProfessionalClosingRow[] = professionals
      .filter((p) => {
        const advList = Array.isArray(p.advances) ? p.advances : [];
        const hasOpenAdvances = advList.some((a) => a.status === 'UNSETTLED');
        return p.active || p.appointments.length > 0 || hasOpenAdvances;
      })
      .map((p) => {
        const liveRate = p.commissionRate ?? 0.6;
        const advList = Array.isArray(p.advances) ? p.advances : [];

        // Client payment breakdown counts confirmed services performed inside this Sat-Fri week
        for (const app of p.appointments) {
          if (app.date >= start && app.date <= end) {
            const bucket = app.clientPaymentMethod || 'UNSPECIFIED';
            clientMethodCents[bucket] = (clientMethodCents[bucket] ?? 0) + toCents(app.pricePaid);
          }
        }

        const unsettled = p.appointments.filter((a) => {
          if (a.payoutStatus !== 'UNSETTLED') return false;
          if (weekOffset === 0) return true; // Current week includes any open balance so nothing unpaid is missed
          return a.date >= start && a.date <= end;
        });

        const settledWeek = p.appointments.filter((a) => {
          if (a.payoutStatus !== 'SETTLED') return false;
          const inDate = a.date >= start && a.date <= end;
          const inPaidAt = a.paidAt ? a.paidAt >= start && a.paidAt <= end : false;
          return weekOffset === 0 ? inDate || inPaidAt : inDate;
        });

        let unsettledGrossCents = 0;
        let unsettledCommissionCents = 0;
        let unsettledSalonCents = 0;

        for (const app of unsettled) {
          const split = splitCommission(app.pricePaid, getEffectiveCommissionRate(app, liveRate));
          unsettledGrossCents += split.grossCents;
          unsettledCommissionCents += split.professionalCents;
          unsettledSalonCents += split.salonCents;
        }

        let settledWeekCommissionCents = 0;
        for (const app of settledWeek) {
          const split = splitCommission(app.pricePaid, getEffectiveCommissionRate(app, liveRate));
          settledWeekCommissionCents += split.professionalCents;
        }

        const unsettledAdvances =
          weekOffset === 0 ? advList.filter((a) => a.status === 'UNSETTLED') : [];
        const unsettledAdvancesCents = unsettledAdvances.reduce(
          (acc, a) => acc + toCents(a.amount),
          0
        );

        const settledWeekAdvances = advList.filter((a) => {
          if (a.status !== 'SETTLED') return false;
          const ref = a.settledAt ?? a.date;
          return ref >= start && ref <= end;
        });
        const settledWeekAdvancesCents = settledWeekAdvances.reduce(
          (acc, a) => acc + toCents(a.amount),
          0
        );

        const netToPayCents = unsettledCommissionCents - unsettledAdvancesCents;
        const settledWeekNetCents = settledWeekCommissionCents - settledWeekAdvancesCents;

        if (unsettled.length > 0 || unsettledAdvancesCents > 0) {
          totalPendingCommissionCents += unsettledCommissionCents;
          totalPendingAdvancesCents += unsettledAdvancesCents;
          totalPendingToPayCents += netToPayCents;
          if (unsettled.length > 0) {
            totalPendingProfessionals += 1;
          }
        }
        totalPaidThisWeekCents += settledWeekNetCents;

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
          commissionRate: liveRate,
          unsettledCount: unsettled.length,
          unsettledGross: fromCents(unsettledGrossCents),
          unsettledCommission: fromCents(unsettledCommissionCents),
          unsettledSalon: fromCents(unsettledSalonCents),
          unsettledAdvancesTotal: fromCents(unsettledAdvancesCents),
          unsettledAdvancesCount: unsettledAdvances.length,
          unsettledAdvances: unsettledAdvances.map((a) => ({
            id: a.id,
            professionalId: a.professionalId,
            amount: a.amount,
            reason: a.reason,
            date: a.date.toISOString(),
            status: a.status,
            settledAt: a.settledAt ? a.settledAt.toISOString() : null,
          })),
          netToPay: fromCents(netToPayCents),
          oldestUnsettledDate: unsettled[0]?.date.toISOString() ?? null,
          newestUnsettledDate:
            unsettled[unsettled.length - 1]?.date.toISOString() ?? null,
          settledThisWeekCount: settledWeek.length,
          settledThisWeekCommission: fromCents(settledWeekCommissionCents),
          settledThisWeekAdvances: fromCents(settledWeekAdvancesCents),
          settledThisWeekNet: fromCents(settledWeekNetCents),
          lastPaymentMethod: latestSettled?.paymentMethod ?? null,
          lastPaidAt: latestSettled
            ? (latestSettled.paidAt ?? latestSettled.updatedAt).toISOString()
            : null,
        };
      })
      .sort((a, b) => {
        if (a.unsettledCount > 0 && b.unsettledCount === 0) return -1;
        if (a.unsettledCount === 0 && b.unsettledCount > 0) return 1;
        const diff = (SPECIALTY_ORDER[a.type] ?? 9) - (SPECIALTY_ORDER[b.type] ?? 9);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    const clientPaymentTotals: Record<string, number> = {};
    for (const [k, cents] of Object.entries(clientMethodCents)) {
      clientPaymentTotals[k] = fromCents(cents);
    }

    return {
      success: true,
      data: {
        weekLabel: weekRange.label,
        weekStartStr: weekRange.startDateStr,
        weekEndStr: weekRange.endDateStr,
        weekOffset,
        unconfirmedWeekCount: Array.isArray(unconfirmedApps) ? unconfirmedApps.length : 0,
        unconfirmedWeekDates: Array.from(unconfirmedDateSet).sort(),
        clientPaymentTotals,
        totalPendingCommission: fromCents(totalPendingCommissionCents),
        totalPendingAdvances: fromCents(totalPendingAdvancesCents),
        totalPendingToPay: fromCents(totalPendingToPayCents),
        totalPendingProfessionals,
        totalPaidThisWeek: fromCents(totalPaidThisWeekCents),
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

    // Fetch ALL confirmed & unsettled appointments + open advances so nothing unpaid gets left behind
    const [appointments, rawAdvances] = await Promise.all([
      db.appointment.findMany({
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
      }),
      db.professionalAdvance
        ? db.professionalAdvance.findMany({
            where: {
              professionalId,
              status: 'UNSETTLED',
            },
            orderBy: {
              date: 'asc',
            },
          })
        : Promise.resolve([]),
    ]);

    const advances: AdvanceItem[] = (Array.isArray(rawAdvances) ? rawAdvances : []).map((a) => ({
      id: a.id,
      professionalId: a.professionalId,
      amount: a.amount,
      reason: a.reason,
      date: a.date.toISOString(),
      status: a.status,
      settledAt: a.settledAt ? a.settledAt.toISOString() : null,
    }));

    return { success: true, appointments, advances };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Erro ao buscar atendimentos pendentes.';
    console.error('Error fetching unsettled appointments:', error);
    return { success: false, error: message };
  }
}

export async function settlePayout(
  settlements: { id: string; pricePaid: number }[],
  paymentMethod: string,
  advanceIds: string[] = []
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

    // Freeze the professional's current contract rate on every settled appointment
    const targetIds = settlements.map((s) => s.id);
    const existingApps = await db.appointment.findMany({
      where: { id: { in: targetIds } },
      select: {
        id: true,
        professional: {
          select: { commissionRate: true },
        },
      },
    });
    const rateByAppId = new Map<string, number>();
    if (Array.isArray(existingApps)) {
      for (const app of existingApps) {
        rateByAppId.set(app.id, app.professional?.commissionRate ?? 0.6);
      }
    }

    const paidAt = new Date();
    const txOps = settlements.map((item) =>
      db.appointment.updateMany({
        where: {
          id: item.id,
          status: 'CONFIRMED',
          payoutStatus: 'UNSETTLED',
        },
        data: {
          pricePaid: fromCents(toCents(item.pricePaid)),
          payoutStatus: 'SETTLED',
          paymentMethod,
          commissionRateApplied: rateByAppId.get(item.id) ?? 0.6,
          paidAt,
        },
      })
    );

    if (advanceIds.length > 0 && db.professionalAdvance) {
      txOps.push(
        db.professionalAdvance.updateMany({
          where: {
            id: { in: advanceIds },
            status: 'UNSETTLED',
          },
          data: {
            status: 'SETTLED',
            settledAt: paidAt,
          },
        })
      );
    }

    // Atomic double-payment guard: only updates items still UNSETTLED
    await db.$transaction(txOps);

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
        commissionRateApplied: null,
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

export async function createProfessionalAdvance(input: {
  professionalId: string;
  amount: number;
  reason?: string;
}) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return {
        success: false,
        error: 'Apenas administradoras podem registrar vales ou adiantamentos.',
      };
    }

    if (!input.professionalId) {
      return { success: false, error: 'Selecione uma profissional.' };
    }

    if (
      typeof input.amount !== 'number' ||
      !Number.isFinite(input.amount) ||
      input.amount <= 0
    ) {
      return { success: false, error: 'Informe um valor de vale maior que zero.' };
    }

    const advance = await db.professionalAdvance.create({
      data: {
        professionalId: input.professionalId,
        amount: fromCents(toCents(input.amount)),
        reason: input.reason?.trim() || 'Adiantamento',
        status: 'UNSETTLED',
      },
    });

    revalidatePath('/dashboard/billing');
    revalidatePath('/dashboard/team', 'layout');
    return {
      success: true,
      advance: {
        id: advance.id,
        professionalId: advance.professionalId,
        amount: advance.amount,
        reason: advance.reason,
        date: advance.date.toISOString(),
        status: advance.status,
        settledAt: advance.settledAt ? advance.settledAt.toISOString() : null,
      } as AdvanceItem,
    };
  } catch (error) {
    console.error('Error creating professional advance:', error);
    return { success: false, error: 'Erro ao registrar vale/adiantamento.' };
  }
}

export async function deleteProfessionalAdvance(id: string) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return {
        success: false,
        error: 'Apenas administradoras podem remover vales.',
      };
    }

    const existing = await db.professionalAdvance.findUnique({ where: { id } });
    if (!existing) {
      return { success: false, error: 'Vale não encontrado.' };
    }
    if (existing.status === 'SETTLED') {
      return {
        success: false,
        error: 'Este vale já foi descontado em um fechamento pago e não pode ser apagado.',
      };
    }

    await db.professionalAdvance.delete({ where: { id } });

    revalidatePath('/dashboard/billing');
    revalidatePath('/dashboard/team', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Error deleting professional advance:', error);
    return { success: false, error: 'Erro ao remover vale.' };
  }
}
