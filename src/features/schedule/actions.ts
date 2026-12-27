'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { revalidatePath } from 'next/cache';
import { RecurrenceType, AppointmentStatus } from '@prisma/client';
import { getEffectiveCommissionRate, splitCommission } from '@/lib/money';

const ALLOWED_CLIENT_PAYMENT_METHODS = new Set([
  'PIX',
  'CASH',
  'DEBIT_CARD',
  'CREDIT_CARD',
]);

export interface ClientOption {
  id: string;
  name: string;
  phone: string;
}

export async function getClients(search?: string): Promise<ClientOption[]> {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return [];
    }

    const q = search?.trim().toLowerCase() ?? '';
    const [savedClients, pastAppointments] = await Promise.all([
      db.client.findMany({
        orderBy: { name: 'asc' },
      }),
      db.appointment.findMany({
        select: { clientName: true, clientPhone: true },
        orderBy: { date: 'desc' },
        take: 500,
      }),
    ]);

    const byKey = new Map<string, ClientOption>();

    for (const c of savedClients) {
      const key = `${c.name.trim().toLowerCase()}|${c.phone.replace(/\D/g, '')}`;
      byKey.set(key, { id: c.id, name: c.name, phone: c.phone });
    }

    for (const app of pastAppointments) {
      if (!app.clientName.trim() || !app.clientPhone.trim()) continue;
      const key = `${app.clientName.trim().toLowerCase()}|${app.clientPhone.replace(/\D/g, '')}`;
      if (!byKey.has(key)) {
        byKey.set(key, {
          id: `hist-${key}`,
          name: app.clientName,
          phone: app.clientPhone,
        });
      }
    }

    const all = Array.from(byKey.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );

    if (!q) return all;

    return all.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '__no_digits__')
    );
  } catch (error) {
    console.error('Error fetching clients:', error);
    return [];
  }
}

export async function createQuickClient(input: { name: string; phone: string }) {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return { success: false, error: 'Não autorizado para cadastrar clientes.' };
    }

    const name = input.name.trim();
    const phone = input.phone.trim();

    if (!name) {
      return { success: false, error: 'O nome da cliente é obrigatório.' };
    }
    if (!phone || phone.replace(/\D/g, '').length < 8) {
      return { success: false, error: 'Informe um telefone válido com DDD.' };
    }

    const client = await db.client.upsert({
      where: { phone },
      update: { name },
      create: { name, phone },
    });

    revalidatePath('/dashboard');
    return {
      success: true,
      client: { id: client.id, name: client.name, phone: client.phone } as ClientOption,
    };
  } catch (error) {
    console.error('Error creating quick client:', error);
    return { success: false, error: 'Erro ao cadastrar cliente.' };
  }
}

export async function getAppointments(dateStr: string) {
  try {
    const session = await getSession();
    const isVisitor = !session || session.role === 'CUSTOMER';

    // Expects YYYY-MM-DD in America/Sao_Paulo (-03:00)
    const cleanDate = dateStr.slice(0, 10);
    const startOfDay = new Date(`${cleanDate}T00:00:00.000-03:00`);
    const endOfDay = new Date(`${cleanDate}T23:59:59.999-03:00`);

    const whereClause: Record<string, unknown> = {
      date: {
        gte: startOfDay,
        lte: endOfDay,
      },
    };

    // Strict RBAC isolation: a professional only receives her own appointments
    if (session?.role === 'PROFESSIONAL' && session.professionalId) {
      whereClause.professionalId = session.professionalId;
    }

    const appointments = await db.appointment.findMany({
      where: whereClause,
      include: {
        professional: true,
        service: true,
      },
      orderBy: {
        date: 'asc',
      },
    });

    if (isVisitor) {
      return appointments.map((app) => ({
        ...app,
        clientName: 'Horário Reservado',
        clientPhone: '',
        pricePaid: 0,
        commissionRateApplied: null,
        clientPaymentMethod: null,
        ...(app.professional
          ? {
              professional: {
                ...app.professional,
                commissionRate: 0,
              },
            }
          : {}),
      }));
    }

    if (session?.role === 'PROFESSIONAL') {
      return appointments.map((app) => {
        const rate = getEffectiveCommissionRate(app);
        const split = splitCommission(app.pricePaid ?? 0, rate);
        return {
          ...app,
          settledCommissionAmount: split.professionalShare,
          pricePaid: 0,
          commissionRateApplied: null,
          clientPaymentMethod: null,
          ...(app.professional
            ? {
                professional: {
                  ...app.professional,
                  commissionRate: 0, // Never expose % to professional
                },
              }
            : {}),
        };
      });
    }

    return appointments.map((app) => {
      const rate = getEffectiveCommissionRate(app);
      const split = splitCommission(app.pricePaid ?? 0, rate);
      return {
        ...app,
        settledCommissionAmount: split.professionalShare,
      };
    });
  } catch (error) {
    console.error('Error fetching appointments:', error);
    return [];
  }
}

function normalizeDuration(minutes?: number | null): number {
  const raw = typeof minutes === 'number' && !isNaN(minutes) ? minutes : 30;
  const snapped = Math.round(raw / 15) * 15;
  return Math.max(15, Math.min(480, snapped));
}

async function findIntervalConflict(
  professionalId: string,
  startDate: Date,
  durationMinutes: number,
  excludeId?: string
) {
  const newStart = startDate.getTime();
  const newEnd = newStart + durationMinutes * 60_000;
  const windowStart = new Date(newStart - 12 * 60 * 60_000);
  const windowEnd = new Date(newEnd + 12 * 60 * 60_000);

  const nearby = await db.appointment.findMany({
    where: {
      professionalId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      date: {
        gte: windowStart,
        lte: windowEnd,
      },
    },
  });

  if (!Array.isArray(nearby)) return null;

  for (const app of nearby) {
    const appStart = app.date.getTime();
    const appDuration = app.durationMinutes ?? 30;
    const appEnd = appStart + appDuration * 60_000;
    if (appStart < newEnd && appEnd > newStart) {
      return app;
    }
  }

  return null;
}

export async function createAppointment(formData: {
  dateIso: string;
  clientName: string;
  clientPhone: string;
  professionalId: string;
  serviceId: string;
  recurrence?: RecurrenceType;
  durationMinutes?: number;
}) {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: 'Você precisa estar logado para agendar.' };
    }

    if (session.role === 'CUSTOMER') {
      return { success: false, error: 'Clientes possuem apenas permissão de visualização (leitura) da agenda.' };
    }

    const {
      dateIso,
      clientName,
      clientPhone,
      professionalId,
      serviceId,
      recurrence = 'NONE',
    } = formData;

    if (session.role === 'PROFESSIONAL' && professionalId !== session.professionalId) {
      return {
        success: false,
        error: 'Você só pode registrar agendamentos na sua própria agenda.',
      };
    }

    if (!clientName.trim() || !clientPhone.trim()) {
      return { success: false, error: 'Nome e telefone do cliente são obrigatórios.' };
    }

    const date = new Date(dateIso);

    // Check for exact start conflict on base date
    const conflict = await db.appointment.findFirst({
      where: {
        date,
        professionalId,
      },
    });

    if (conflict) {
      return { success: false, error: 'Horário já ocupado para este profissional.' };
    }

    const service = await db.service.findUnique({
      where: { id: serviceId },
    });

    if (!service || service.active === false) {
      return { success: false, error: 'Serviço não encontrado ou arquivado.' };
    }

    const durationMinutes = normalizeDuration(
      formData.durationMinutes ?? service.durationMinutes ?? 30
    );

    // Check interval overlap with neighboring appointments
    const overlap = await findIntervalConflict(professionalId, date, durationMinutes);
    if (overlap) {
      return {
        success: false,
        error: 'Este intervalo conflita com outro agendamento já marcado para esta profissional.',
      };
    }

    // Create the base appointment
    const appointment = await db.appointment.create({
      data: {
        date,
        durationMinutes,
        clientName,
        clientPhone,
        professionalId,
        serviceId,
        pricePaid: service.price,
        status: 'PENDING',
        recurrence,
        payoutStatus: 'UNSETTLED',
      },
    });

    // Handle Recurrence creation in database
    if (recurrence && recurrence !== 'NONE') {
      let recurrenceCount = 0;
      let intervalDays = 7;

      if (recurrence === 'WEEKLY') {
        recurrenceCount = 4; // 4 weeks
        intervalDays = 7;
      } else if (recurrence === 'BIWEEKLY') {
        recurrenceCount = 3; // 6 weeks (every 2 weeks)
        intervalDays = 14;
      } else if (recurrence === 'MONTHLY') {
        recurrenceCount = 3; // 3 months
        intervalDays = 30;
      }

      for (let i = 1; i <= recurrenceCount; i++) {
        const nextDate = new Date(date);
        nextDate.setUTCDate(date.getUTCDate() + intervalDays * i);

        const futureConflict = await db.appointment.findFirst({
          where: {
            date: nextDate,
            professionalId,
          },
        });
        const futureOverlap = futureConflict
          ? futureConflict
          : await findIntervalConflict(professionalId, nextDate, durationMinutes);

        if (!futureOverlap) {
          await db.appointment.create({
            data: {
              date: nextDate,
              durationMinutes,
              clientName,
              clientPhone,
              professionalId,
              serviceId,
              pricePaid: service.price,
              status: 'PENDING',
              recurrence: 'NONE', // Prevent infinite propagation
              payoutStatus: 'UNSETTLED',
            },
          });
        }
      }
    }

    revalidatePath('/dashboard');
    return { success: true, appointment };
  } catch (error) {
    console.error('Error creating appointment:', error);
    return { success: false, error: 'Erro interno ao realizar agendamento.' };
  }
}

export async function updateAppointmentDuration(id: string, durationMinutes: number) {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return { success: false, error: 'Não autorizado.' };
    }

    const existing = await db.appointment.findUnique({
      where: { id },
    });

    if (!existing) {
      return { success: false, error: 'Agendamento não encontrado.' };
    }

    if (
      session.role === 'PROFESSIONAL' &&
      existing.professionalId !== session.professionalId
    ) {
      return {
        success: false,
        error: 'Você só pode ajustar a duração dos seus próprios atendimentos.',
      };
    }

    const safeDuration = normalizeDuration(durationMinutes);

    const overlap = await findIntervalConflict(
      existing.professionalId,
      existing.date,
      safeDuration,
      existing.id
    );

    if (overlap) {
      const conflictTime = new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'America/Sao_Paulo',
      }).format(overlap.date);
      return {
        success: false,
        error: `Não é possível esticar: conflita com ${overlap.clientName} às ${conflictTime}.`,
      };
    }

    const updated = await db.appointment.update({
      where: { id },
      data: { durationMinutes: safeDuration },
    });

    revalidatePath('/dashboard');
    return { success: true, appointment: updated };
  } catch (error) {
    console.error('Error updating appointment duration:', error);
    return { success: false, error: 'Erro ao atualizar a duração do agendamento.' };
  }
}

export async function deleteAppointment(id: string) {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: 'Não autorizado' };
    }

    if (session.role === 'CUSTOMER') {
      return { success: false, error: 'Clientes não podem excluir agendamentos.' };
    }

    const appointment = await db.appointment.findUnique({
      where: { id },
    });

    if (!appointment) {
      return { success: false, error: 'Agendamento não encontrado.' };
    }

    if (session.role === 'PROFESSIONAL' && appointment.professionalId !== session.professionalId) {
      return { success: false, error: 'Você só pode gerenciar os seus próprios agendamentos.' };
    }

    if (appointment.payoutStatus === 'SETTLED') {
      return {
        success: false,
        error:
          'Este atendimento já teve o repasse fechado e pago. Reabra o repasse no Financeiro antes de cancelar.',
      };
    }

    await db.appointment.delete({
      where: { id },
    });

    revalidatePath('/dashboard');
    return { success: true };
  } catch (error) {
    console.error('Error deleting appointment:', error);
    return { success: false, error: 'Erro ao cancelar agendamento.' };
  }
}

export async function confirmAppointmentOccurrence(id: string, status: AppointmentStatus) {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return { success: false, error: 'Não autorizado.' };
    }

    if (session.role === 'PROFESSIONAL' || status === 'PENDING') {
      const appointment = await db.appointment.findUnique({
        where: { id },
      });

      if (!appointment) {
        return { success: false, error: 'Agendamento não encontrado.' };
      }

      if (
        session.role === 'PROFESSIONAL' &&
        appointment.professionalId !== session.professionalId
      ) {
        return { success: false, error: 'Você só pode confirmar os seus próprios atendimentos.' };
      }

      if (status === 'PENDING' && appointment.payoutStatus === 'SETTLED') {
        return {
          success: false,
          error:
            'Este atendimento já teve o repasse fechado e pago. Reabra o repasse no Financeiro antes de voltar para pendente.',
        };
      }
    }

    const updated = await db.appointment.update({
      where: { id },
      data: { status },
    });

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/billing');
    return { success: true, appointment: updated };
  } catch (error) {
    console.error('Error confirming appointment occurrence:', error);
    return { success: false, error: 'Erro ao confirmar ocorrência do atendimento.' };
  }
}

export async function confirmDayAppointmentsBatch(
  items: { id: string; pricePaid: number; clientPaymentMethod: string }[]
) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return {
        success: false,
        error: 'Apenas administradoras podem fechar o dia em lote.',
      };
    }

    if (!Array.isArray(items) || items.length === 0) {
      return {
        success: false,
        error: 'Selecione ao menos um atendimento pendente para confirmar.',
      };
    }

    for (const item of items) {
      if (
        typeof item.pricePaid !== 'number' ||
        !Number.isFinite(item.pricePaid) ||
        item.pricePaid <= 0
      ) {
        return {
          success: false,
          error: 'Todos os atendimentos marcados precisam ter um valor válido maior que zero.',
        };
      }
      if (!ALLOWED_CLIENT_PAYMENT_METHODS.has(item.clientPaymentMethod)) {
        return {
          success: false,
          error: 'Informe uma forma de pagamento válida para cada atendimento.',
        };
      }
    }

    const results = await db.$transaction(
      items.map((item) =>
        db.appointment.updateMany({
          where: {
            id: item.id,
            status: 'PENDING',
            payoutStatus: 'UNSETTLED',
          },
          data: {
            status: 'CONFIRMED',
            pricePaid: Math.round(item.pricePaid * 100) / 100,
            clientPaymentMethod: item.clientPaymentMethod,
          },
        })
      )
    );

    const confirmedCount = results.reduce((acc, r) => acc + (r?.count ?? 0), 0);

    revalidatePath('/dashboard');
    revalidatePath('/dashboard/billing');
    revalidatePath('/dashboard/team', 'layout');
    return { success: true, confirmedCount };
  } catch (error) {
    console.error('Error confirming day appointments in batch:', error);
    return { success: false, error: 'Erro ao fechar os atendimentos do dia.' };
  }
}

export async function markWhatsAppSent(
  appointmentId: string,
  kind: 'confirmation' | 'reminder'
) {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return { success: false, error: 'Não autorizado.' };
    }

    const existing = await db.appointment.findUnique({
      where: { id: appointmentId },
    });

    if (!existing) {
      return { success: false, error: 'Agendamento não encontrado.' };
    }

    if (
      session.role === 'PROFESSIONAL' &&
      existing.professionalId !== session.professionalId
    ) {
      return { success: false, error: 'Você só pode atualizar seus próprios agendamentos.' };
    }

    const now = new Date();
    const updated = await db.appointment.update({
      where: { id: appointmentId },
      data:
        kind === 'confirmation'
          ? { confirmationSentAt: now }
          : { reminderSentAt: now, reminderNotifiedAt: existing.reminderNotifiedAt ?? now },
    });

    revalidatePath('/dashboard');
    return { success: true, appointment: updated };
  } catch (error) {
    console.error('Error marking WhatsApp notification sent:', error);
    return { success: false, error: 'Erro ao registrar envio do WhatsApp.' };
  }
}
