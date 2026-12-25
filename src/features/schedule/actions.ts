'use strict';
'use server';

import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { revalidatePath } from 'next/cache';
import { RecurrenceType, AppointmentStatus } from '@prisma/client';

export async function getAppointments(dateStr: string) {
  try {
    const session = await getSession();
    const isVisitor = !session || session.role === 'CUSTOMER';

    // Expects YYYY-MM-DD in America/Sao_Paulo (-03:00)
    const cleanDate = dateStr.slice(0, 10);
    const startOfDay = new Date(`${cleanDate}T00:00:00.000-03:00`);
    const endOfDay = new Date(`${cleanDate}T23:59:59.999-03:00`);

    const appointments = await db.appointment.findMany({
      where: {
        date: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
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
      }));
    }

    return appointments;
  } catch (error) {
    console.error('Error fetching appointments:', error);
    return [];
  }
}

export async function createAppointment(formData: {
  dateIso: string;
  clientName: string;
  clientPhone: string;
  professionalId: string;
  serviceId: string;
  recurrence?: RecurrenceType;
}) {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: 'Você precisa estar logado para agendar.' };
    }

    if (session.role === 'CUSTOMER') {
      return { success: false, error: 'Clientes possuem apenas permissão de visualização (leitura) da agenda.' };
    }

    const { dateIso, clientName, clientPhone, professionalId, serviceId, recurrence = 'NONE' } = formData;

    if (!clientName.trim() || !clientPhone.trim()) {
      return { success: false, error: 'Nome e telefone do cliente são obrigatórios.' };
    }

    const date = new Date(dateIso);

    // Check for conflict on base date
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

    if (!service) {
      return { success: false, error: 'Serviço não encontrado.' };
    }

    // Create the base appointment
    const appointment = await db.appointment.create({
      data: {
        date,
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
        nextDate.setUTCDate(date.getUTCDate() + (intervalDays * i));

        // Check for conflicts on future date
        const futureConflict = await db.appointment.findFirst({
          where: {
            date: nextDate,
            professionalId,
          },
        });

        // Save recurrent appointment if no conflict
        if (!futureConflict) {
          await db.appointment.create({
            data: {
              date: nextDate,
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

export async function deleteAppointment(id: string) {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: 'Não autorizado' };
    }

    if (session.role === 'CUSTOMER') {
      return { success: false, error: 'Clientes não podem excluir agendamentos.' };
    }

    if (session.role === 'PROFESSIONAL') {
      const appointment = await db.appointment.findUnique({
        where: { id },
      });
      if (appointment?.professionalId !== session.professionalId) {
        return { success: false, error: 'Você só pode gerenciar os seus próprios agendamentos.' };
      }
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

    if (session.role === 'PROFESSIONAL') {
      const appointment = await db.appointment.findUnique({
        where: { id },
      });
      if (appointment?.professionalId !== session.professionalId) {
        return { success: false, error: 'Você só pode confirmar os seus próprios atendimentos.' };
      }
    }

    const updated = await db.appointment.update({
      where: { id },
      data: { status },
    });

    revalidatePath('/dashboard');
    return { success: true, appointment: updated };
  } catch (error) {
    console.error('Error confirming appointment occurrence:', error);
    return { success: false, error: 'Erro ao confirmar ocorrência do atendimento.' };
  }
}
