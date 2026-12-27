'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { hashPassword } from '@/lib/password';
import { ProfessionalType, ServiceCategory } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { fromCents, getEffectiveCommissionRate, splitCommission } from '@/lib/money';

const SPECIALTY_ORDER: Record<ProfessionalType, number> = {
  MANICURE: 0,
  HAIRDRESSER: 1,
  DEPILATION: 2,
};

const SPECIALTY_LABEL: Record<ProfessionalType, string> = {
  MANICURE: 'Manicure',
  HAIRDRESSER: 'Cabeleireira',
  DEPILATION: 'Depilação',
};

const MONTH_LABELS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function slugifyFirstName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-z0-9]/g, '');
}

export async function getProfessionals(includeInactive = false) {
  try {
    const list = await db.professional.findMany({
      ...(includeInactive ? {} : { where: { active: true } }),
      orderBy: { name: 'asc' },
    });

    return list.sort((a, b) => {
      const diff = (SPECIALTY_ORDER[a.type] ?? 9) - (SPECIALTY_ORDER[b.type] ?? 9);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  } catch (error) {
    console.error('Error fetching professionals:', error);
    return [];
  }
}

export interface ProfessionalTeamSummary {
  id: string;
  name: string;
  type: ProfessionalType;
  specialties: ProfessionalType[];
  phone: string | null;
  email: string | null;
  document: string | null;
  pixKey: string | null;
  bio: string | null;
  commissionRate: number;
  active: boolean;
  joinedAt: string;
  username: string | null;
  hasPassword?: boolean;
  totalAppointmentsCount: number;
  monthGross: number;
  monthCommission: number;
  monthCount: number;
  pendingCommission: number;
}

export async function getProfessionalsWithSummary(): Promise<ProfessionalTeamSummary[]> {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return [];
  }

  try {
    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(now);
    const [year, month] = todayStr.split('-').map(Number);
    const mStr = String(month).padStart(2, '0');
    const monthStart = new Date(`${year}-${mStr}-01T00:00:00.000-03:00`);
    const monthEnd = new Date(`${todayStr}T23:59:59.999-03:00`);

    const professionals = await db.professional.findMany({
      include: {
        user: true,
        _count: {
          select: { appointments: true },
        },
        appointments: {
          where: {
            status: 'CONFIRMED',
          },
          select: {
            date: true,
            pricePaid: true,
            payoutStatus: true,
            commissionRateApplied: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const sorted = professionals.sort((a, b) => {
      const diff = (SPECIALTY_ORDER[a.type] ?? 9) - (SPECIALTY_ORDER[b.type] ?? 9);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'pt-BR');
    });

    return sorted.map((p) => {
      const rate = p.commissionRate ?? 0.6;
      const monthApps = p.appointments.filter(
        (a) => a.date >= monthStart && a.date <= monthEnd
      );
      let monthGrossCents = 0;
      let monthCommissionCents = 0;
      for (const app of monthApps) {
        const split = splitCommission(app.pricePaid, getEffectiveCommissionRate(app, rate));
        monthGrossCents += split.grossCents;
        monthCommissionCents += split.professionalCents;
      }

      let pendingCommissionCents = 0;
      for (const app of p.appointments) {
        if (app.payoutStatus !== 'UNSETTLED') continue;
        const split = splitCommission(app.pricePaid, getEffectiveCommissionRate(app, rate));
        pendingCommissionCents += split.professionalCents;
      }

      return {
        id: p.id,
        name: p.name,
        type: p.type,
        specialties: p.specialties && p.specialties.length > 0 ? p.specialties : [p.type],
        phone: p.phone,
        email: p.email || p.user?.email || null,
        document: p.document,
        pixKey: p.pixKey,
        bio: p.bio,
        commissionRate: rate,
        active: p.active,
        joinedAt: p.joinedAt.toISOString(),
        username: p.user?.username ?? null,
        hasPassword: Boolean(p.user?.passwordHash),
        totalAppointmentsCount: p._count.appointments,
        monthGross: fromCents(monthGrossCents),
        monthCommission: fromCents(monthCommissionCents),
        monthCount: monthApps.length,
        pendingCommission: fromCents(pendingCommissionCents),
      };
    });
  } catch (error) {
    console.error('Error fetching team summary:', error);
    return [];
  }
}

export interface ProfessionalInputExtra {
  specialties?: ProfessionalType[];
  phone?: string;
  email?: string;
  accessPassword?: string;
  document?: string;
  pixKey?: string;
  bio?: string;
  commissionRate?: number;
}

function normalizeSpecialties(
  primaryType: ProfessionalType,
  specialties?: ProfessionalType[]
): ProfessionalType[] {
  const list = specialties && specialties.length > 0 ? specialties : [primaryType];
  const unique = Array.from(new Set(list));
  if (!unique.includes(primaryType)) {
    unique.unshift(primaryType);
  }
  return unique;
}

export async function createProfessional(
  name: string,
  type: ProfessionalType,
  extra?: ProfessionalInputExtra
) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradores podem cadastrar profissionais.',
    };
  }

  if (!name.trim()) {
    return { success: false, error: 'O nome da profissional é obrigatório.' };
  }

  try {
    const rate =
      extra?.commissionRate && extra.commissionRate > 0 && extra.commissionRate <= 1
        ? extra.commissionRate
        : 0.6;
    const normalizedSpecialties = normalizeSpecialties(type, extra?.specialties);
    const normalizedEmail = extra?.email?.trim().toLowerCase() || null;
    const rawPassword = extra?.accessPassword?.trim() || '';

    if (rawPassword && rawPassword.length < 4) {
      return { success: false, error: 'A senha de acesso deve ter pelo menos 4 caracteres.' };
    }

    if (normalizedEmail) {
      const existingEmailUser = await db.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      });
      if (existingEmailUser) {
        return {
          success: false,
          error: 'Este e-mail já está vinculado a outro usuário no sistema.',
        };
      }
    }

    const newProfessional = await db.professional.create({
      data: {
        name: name.trim(),
        type: normalizedSpecialties[0],
        specialties: normalizedSpecialties,
        phone: extra?.phone?.trim() || null,
        email: normalizedEmail,
        document: extra?.document?.trim() || null,
        pixKey: extra?.pixKey?.trim() || null,
        bio: extra?.bio?.trim() || null,
        commissionRate: rate,
      },
    });

    const baseSlug = slugifyFirstName(name) || 'prof';
    const username = `${baseSlug}${Math.floor(100 + Math.random() * 900)}`;

    await db.user.create({
      data: {
        username,
        email: normalizedEmail,
        passwordHash: rawPassword ? hashPassword(rawPassword) : null,
        name: `${name.trim()} (${SPECIALTY_LABEL[type]})`,
        role: 'PROFESSIONAL',
        professionalId: newProfessional.id,
      },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/team');
    revalidatePath('/login');
    return { success: true, professional: newProfessional, username };
  } catch (error) {
    console.error('Error creating professional:', error);
    return { success: false, error: 'Erro ao cadastrar profissional.' };
  }
}

export async function updateProfessional(
  id: string,
  data: {
    name: string;
    type: ProfessionalType;
    specialties?: ProfessionalType[];
    phone?: string;
    email?: string;
    accessPassword?: string;
    document?: string;
    pixKey?: string;
    bio?: string;
    commissionRate?: number;
    active?: boolean;
  }
) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradoras podem editar o cadastro.',
    };
  }

  if (!data.name.trim()) {
    return { success: false, error: 'O nome da profissional é obrigatório.' };
  }

  try {
    const rate =
      data.commissionRate && data.commissionRate > 0 && data.commissionRate <= 1
        ? data.commissionRate
        : 0.6;
    const normalizedSpecialties = normalizeSpecialties(data.type, data.specialties);
    const normalizedEmail = data.email?.trim().toLowerCase() || null;
    const rawPassword = data.accessPassword?.trim() || '';

    if (rawPassword && rawPassword.length < 4) {
      return { success: false, error: 'A senha de acesso deve ter pelo menos 4 caracteres.' };
    }

    if (normalizedEmail) {
      const existingEmailUser = await db.user.findFirst({
        where: {
          email: { equals: normalizedEmail, mode: 'insensitive' },
          NOT: { professionalId: id },
        },
      });
      if (existingEmailUser) {
        return {
          success: false,
          error: 'Este e-mail já está vinculado a outro usuário no sistema.',
        };
      }
    }

    const updated = await db.professional.update({
      where: { id },
      data: {
        name: data.name.trim(),
        type: normalizedSpecialties[0],
        specialties: normalizedSpecialties,
        phone: data.phone?.trim() || null,
        email: normalizedEmail,
        document: data.document?.trim() || null,
        pixKey: data.pixKey?.trim() || null,
        bio: data.bio?.trim() || null,
        commissionRate: rate,
        ...(typeof data.active === 'boolean' ? { active: data.active } : {}),
      },
    });

    // Keep linked User login email & optional password in sync with profile
    await db.user.updateMany({
      where: { professionalId: id },
      data: {
        name: data.name.trim(),
        email: normalizedEmail,
        ...(rawPassword ? { passwordHash: hashPassword(rawPassword) } : {}),
      },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/team');
    revalidatePath(`/dashboard/team/${id}`);
    revalidatePath('/login');
    return { success: true, professional: updated };
  } catch (error) {
    console.error('Error updating professional:', error);
    return { success: false, error: 'Erro ao atualizar perfil da profissional.' };
  }
}

export async function archiveOrDeleteProfessional(
  id: string,
  action: 'archive' | 'restore' | 'delete'
) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradoras podem arquivar ou remover profissionais.',
    };
  }

  try {
    const prof = await db.professional.findUnique({
      where: { id },
      include: {
        user: true,
        _count: { select: { appointments: true } },
      },
    });

    if (!prof) {
      return { success: false, error: 'Profissional não encontrada.' };
    }

    if (action === 'restore') {
      await db.professional.update({
        where: { id },
        data: { active: true },
      });
      revalidatePath('/dashboard');
      revalidatePath('/dashboard/team');
      revalidatePath(`/dashboard/team/${id}`);
      revalidatePath('/dashboard/billing');
      return { success: true, mode: 'restored' as const };
    }

    if (action === 'delete') {
      const confirmedCount = await db.appointment.count({
        where: { professionalId: id, status: 'CONFIRMED' },
      });

      if (confirmedCount > 0) {
        return {
          success: false,
          error: `Esta profissional possui ${confirmedCount} atendimentos realizados no histórico fiscal. Arquive o perfil para remover da agenda sem perder dados de auditoria/IR.`,
        };
      }

      if (prof.user && prof.user.role !== 'ADMIN') {
        await db.user.delete({ where: { id: prof.user.id } });
      }
      await db.professional.delete({ where: { id } });

      revalidatePath('/dashboard');
      revalidatePath('/dashboard/team');
      revalidatePath('/dashboard/billing');
      return { success: true, mode: 'deleted' as const };
    }

    // action === 'archive': preserve confirmed history, cancel future unperformed PENDING appointments
    const now = new Date();
    const cancelledFuture = await db.appointment.deleteMany({
      where: {
        professionalId: id,
        status: 'PENDING',
        date: { gte: now },
      },
    });

    await db.professional.update({
      where: { id },
      data: { active: false },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/team');
    revalidatePath(`/dashboard/team/${id}`);
    revalidatePath('/dashboard/billing');
    return {
      success: true,
      mode: 'archived' as const,
      cancelledFutureCount: cancelledFuture.count,
    };
  } catch (error) {
    console.error('Error archiving/deleting professional:', error);
    return { success: false, error: 'Erro ao processar remoção da profissional.' };
  }
}

export async function updateProfessionalCommissionRate(id: string, commissionRate: number) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradoras podem alterar a porcentagem de repasse.',
    };
  }

  if (isNaN(commissionRate) || commissionRate <= 0 || commissionRate > 1) {
    return {
      success: false,
      error: 'Informe uma porcentagem válida entre 1% e 100%.',
    };
  }

  try {
    const updated = await db.professional.update({
      where: { id },
      data: { commissionRate },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/team');
    revalidatePath(`/dashboard/team/${id}`);
    revalidatePath('/dashboard/billing');
    return { success: true, professional: updated };
  } catch (error) {
    console.error('Error updating commission rate:', error);
    return { success: false, error: 'Erro ao atualizar porcentagem de repasse.' };
  }
}

export interface HorizonMetrics {
  gross: number | null; // null for non-ADMIN so % cannot be inferred
  commission: number;
  salon: number | null;
  count: number;
}

export interface MonthlyIRRow {
  monthIndex: number;
  monthLabel: string;
  count: number;
  gross: number | null;
  commission: number;
  settledCommission: number;
  pendingCommission: number;
}

export interface ProfessionalProfileReport {
  professional: {
    id: string;
    name: string;
    type: ProfessionalType;
    specialties: ProfessionalType[];
    phone: string | null;
    email: string | null;
    document: string | null;
    pixKey: string | null;
    bio: string | null;
    commissionRate: number | null; // ONLY populated for ADMIN
    active: boolean;
    joinedAt: string;
    username: string | null;
  };
  selectedYear: number;
  availableYears: number[];
  horizons: {
    lastWeek: HorizonMetrics;
    lastMonth: HorizonMetrics;
    lastQuarter: HorizonMetrics;
    annual: HorizonMetrics & {
      settledCommission: number;
      pendingCommission: number;
    };
  };
  monthlyBreakdown: MonthlyIRRow[];
  recentAppointments: {
    id: string;
    date: string;
    clientName: string;
    serviceName: string;
    grossPrice: number | null;
    commission: number;
    payoutStatus: string;
    paymentMethod: string | null;
  }[];
}

export async function getProfessionalProfileReport(
  professionalId: string,
  requestedYear?: number
): Promise<{ success: boolean; data?: ProfessionalProfileReport; error?: string }> {
  const session = await getSession();
  if (!session) {
    return { success: false, error: 'Não autenticado.' };
  }

  const canAccess =
    session.role === 'ADMIN' ||
    (session.role === 'PROFESSIONAL' && session.professionalId === professionalId);

  if (!canAccess) {
    return { success: false, error: 'Acesso restrito ao perfil desta profissional.' };
  }

  try {
    const prof = await db.professional.findUnique({
      where: { id: professionalId },
      include: {
        user: true,
        appointments: {
          where: { status: 'CONFIRMED' },
          include: { service: true },
          orderBy: { date: 'desc' },
        },
      },
    });

    if (!prof) {
      return { success: false, error: 'Profissional não encontrada.' };
    }

    const isAdmin = session.role === 'ADMIN';
    const rate = prof.commissionRate ?? 0.6;
    const now = new Date();
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
    }).format(now);
    const [curYear, curMonth, curDay] = todayStr.split('-').map(Number);
    const endToday = new Date(`${todayStr}T23:59:59.999-03:00`);

    const makeStartOffsetDays = (days: number) => {
      const d = new Date(curYear, curMonth - 1, curDay - days);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return new Date(`${y}-${m}-${day}T00:00:00.000-03:00`);
    };

    const startWeek = makeStartOffsetDays(7);
    const startMonth = makeStartOffsetDays(30);
    const startQuarter = makeStartOffsetDays(90);

    const summarize = (items: typeof prof.appointments): HorizonMetrics => {
      let grossCents = 0;
      let commissionCents = 0;
      let salonCents = 0;
      for (const cur of items) {
        const split = splitCommission(cur.pricePaid, getEffectiveCommissionRate(cur, rate));
        grossCents += split.grossCents;
        commissionCents += split.professionalCents;
        salonCents += split.salonCents;
      }
      return {
        gross: isAdmin ? fromCents(grossCents) : null,
        commission: fromCents(commissionCents),
        salon: isAdmin ? fromCents(salonCents) : null,
        count: items.length,
      };
    };

    const yearsSet = new Set<number>([curYear]);
    prof.appointments.forEach((app) => {
      const y = Number(
        new Intl.DateTimeFormat('en-CA', {
          year: 'numeric',
          timeZone: 'America/Sao_Paulo',
        }).format(app.date)
      );
      if (!isNaN(y)) yearsSet.add(y);
    });
    const availableYears = Array.from(yearsSet).sort((a, b) => b - a);
    const selectedYear =
      requestedYear && yearsSet.has(requestedYear) ? requestedYear : curYear;

    const yearStart = new Date(`${selectedYear}-01-01T00:00:00.000-03:00`);
    const yearEnd = new Date(`${selectedYear}-12-31T23:59:59.999-03:00`);

    const weekApps = prof.appointments.filter(
      (a) => a.date >= startWeek && a.date <= endToday
    );
    const monthApps = prof.appointments.filter(
      (a) => a.date >= startMonth && a.date <= endToday
    );
    const quarterApps = prof.appointments.filter(
      (a) => a.date >= startQuarter && a.date <= endToday
    );
    const yearApps = prof.appointments.filter(
      (a) => a.date >= yearStart && a.date <= yearEnd
    );

    const annualBase = summarize(yearApps);
    let annualSettledCents = 0;
    let annualPendingCents = 0;
    for (const cur of yearApps) {
      const split = splitCommission(cur.pricePaid, getEffectiveCommissionRate(cur, rate));
      if (cur.payoutStatus === 'SETTLED') {
        annualSettledCents += split.professionalCents;
      } else {
        annualPendingCents += split.professionalCents;
      }
    }

    const monthlyBreakdown: MonthlyIRRow[] = MONTH_LABELS.map((label, idx) => {
      const mApps = yearApps.filter((a) => {
        const parts = new Intl.DateTimeFormat('en-CA', {
          month: '2-digit',
          timeZone: 'America/Sao_Paulo',
        }).format(a.date);
        return Number(parts) === idx + 1;
      });
      let grossCents = 0;
      let commissionCents = 0;
      let settledCents = 0;
      let pendingCents = 0;
      for (const cur of mApps) {
        const split = splitCommission(cur.pricePaid, getEffectiveCommissionRate(cur, rate));
        grossCents += split.grossCents;
        commissionCents += split.professionalCents;
        if (cur.payoutStatus === 'SETTLED') {
          settledCents += split.professionalCents;
        } else {
          pendingCents += split.professionalCents;
        }
      }

      return {
        monthIndex: idx,
        monthLabel: label,
        count: mApps.length,
        gross: isAdmin ? fromCents(grossCents) : null,
        commission: fromCents(commissionCents),
        settledCommission: fromCents(settledCents),
        pendingCommission: fromCents(pendingCents),
      };
    });

    const recentAppointments = prof.appointments.slice(0, 15).map((a) => {
      const split = splitCommission(a.pricePaid, getEffectiveCommissionRate(a, rate));
      return {
        id: a.id,
        date: a.date.toISOString(),
        clientName: a.clientName,
        serviceName: a.service.name,
        grossPrice: isAdmin ? split.gross : null,
        commission: split.professionalShare,
        payoutStatus: a.payoutStatus,
        paymentMethod: a.paymentMethod,
      };
    });

    return {
      success: true,
      data: {
        professional: {
          id: prof.id,
          name: prof.name,
          type: prof.type,
          specialties:
            prof.specialties && prof.specialties.length > 0 ? prof.specialties : [prof.type],
          phone: prof.phone,
          email: prof.email,
          document: prof.document,
          pixKey: prof.pixKey,
          bio: prof.bio,
          commissionRate: isAdmin ? rate : null,
          active: prof.active,
          joinedAt: prof.joinedAt.toISOString(),
          username: prof.user?.username ?? null,
        },
        selectedYear,
        availableYears,
        horizons: {
          lastWeek: summarize(weekApps),
          lastMonth: summarize(monthApps),
          lastQuarter: summarize(quarterApps),
          annual: {
            ...annualBase,
            settledCommission: fromCents(annualSettledCents),
            pendingCommission: fromCents(annualPendingCents),
          },
        },
        monthlyBreakdown,
        recentAppointments,
      },
    };
  } catch (error) {
    console.error('Error building professional profile report:', error);
    return { success: false, error: 'Erro ao carregar dados financeiros do perfil.' };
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

export async function createService(
  name: string,
  price: number,
  extra?: {
    category?: ServiceCategory;
    durationMinutes?: number;
    description?: string;
  }
) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradores podem cadastrar serviços.',
    };
  }

  if (!name.trim()) {
    return { success: false, error: 'O nome do serviço é obrigatório.' };
  }

  if (price <= 0) {
    return { success: false, error: 'O valor do serviço deve ser maior que zero.' };
  }

  try {
    const newService = await db.service.create({
      data: {
        name: name.trim(),
        price,
        category: extra?.category || 'MANICURE',
        durationMinutes: extra?.durationMinutes || 45,
        description: extra?.description?.trim() || null,
      },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/services');
    revalidatePath('/dashboard/billing');
    return { success: true, service: newService };
  } catch (error) {
    console.error('Error creating service:', error);
    return { success: false, error: 'Erro ao cadastrar serviço.' };
  }
}

export async function updateService(
  id: string,
  data: {
    name: string;
    price: number;
    category: ServiceCategory;
    durationMinutes?: number;
    description?: string;
    active?: boolean;
  }
) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradoras podem editar serviços.',
    };
  }

  if (!data.name.trim()) {
    return { success: false, error: 'O nome do serviço é obrigatório.' };
  }

  if (data.price <= 0) {
    return { success: false, error: 'O valor do serviço deve ser maior que zero.' };
  }

  try {
    const updated = await db.service.update({
      where: { id },
      data: {
        name: data.name.trim(),
        price: data.price,
        category: data.category,
        durationMinutes: data.durationMinutes || 45,
        description: data.description?.trim() || null,
        ...(typeof data.active === 'boolean' ? { active: data.active } : {}),
      },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/services');
    revalidatePath('/dashboard/billing');
    return { success: true, service: updated };
  } catch (error) {
    console.error('Error updating service:', error);
    return { success: false, error: 'Erro ao atualizar serviço.' };
  }
}

export async function removeOrRestoreService(
  id: string,
  action: 'remove' | 'restore' = 'remove'
) {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    return {
      success: false,
      error: 'Não autorizado. Apenas administradoras podem remover serviços.',
    };
  }

  try {
    if (action === 'restore') {
      await db.service.update({
        where: { id },
        data: { active: true },
      });
      revalidatePath('/dashboard');
      revalidatePath('/dashboard/services');
      return { success: true, mode: 'restored' as const };
    }

    const appointmentsCount = await db.appointment.count({
      where: { serviceId: id },
    });

    if (appointmentsCount === 0) {
      await db.service.delete({ where: { id } });
      revalidatePath('/dashboard');
      revalidatePath('/dashboard/services');
      return { success: true, mode: 'deleted' as const, appointmentsCount: 0 };
    }

    await db.service.update({
      where: { id },
      data: { active: false },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/services');
    return {
      success: true,
      mode: 'archived' as const,
      appointmentsCount,
    };
  } catch (error) {
    console.error('Error removing service:', error);
    return { success: false, error: 'Erro ao remover serviço.' };
  }
}
