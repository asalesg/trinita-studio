'use server';

import * as webpush from 'web-push';
import { db } from '@/lib/db';
import { getSession } from '@/features/auth/actions';
import { formatTimeSlot } from '@/lib/format';

function configureVapid(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:asalesg@gmail.com';

  if (!publicKey || !privateKey) {
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export async function savePushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
}) {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return { success: false, error: 'Não autorizado.' };
    }

    if (!input.endpoint || !input.p256dh || !input.auth) {
      return { success: false, error: 'Assinatura de notificação inválida.' };
    }

    const existing = await db.pushSubscription.findFirst({
      where: { endpoint: input.endpoint },
    });

    if (existing) {
      await db.pushSubscription.update({
        where: { id: existing.id },
        data: {
          p256dh: input.p256dh,
          auth: input.auth,
          userId: session.id,
          role: session.role,
          professionalId: session.professionalId,
        },
      });
    } else {
      await db.pushSubscription.create({
        data: {
          endpoint: input.endpoint,
          p256dh: input.p256dh,
          auth: input.auth,
          userId: session.id,
          role: session.role,
          professionalId: session.professionalId,
        },
      });
    }

    return { success: true };
  } catch (error) {
    console.error('Error saving push subscription:', error);
    return { success: false, error: 'Erro ao salvar permissão de alerta.' };
  }
}

export async function removePushSubscription(endpoint: string) {
  try {
    const session = await getSession();
    if (!session || session.role === 'CUSTOMER') {
      return { success: false, error: 'Não autorizado.' };
    }

    await db.pushSubscription.deleteMany({
      where: {
        endpoint,
        userId: session.id,
      },
    });

    return { success: true };
  } catch (error) {
    console.error('Error removing push subscription:', error);
    return { success: false, error: 'Erro ao desativar alerta.' };
  }
}

export async function sendPushForAppointment(appointment: {
  id: string;
  date: Date;
  clientName: string;
  professionalId: string;
  professionalName: string;
  serviceName: string;
}) {
  if (!configureVapid()) {
    return { sent: 0, skipped: true };
  }

  // Only ADMIN subscribers and the specific PROFESSIONAL of this appointment receive the push
  const subscriptions = await db.pushSubscription.findMany({
    where: {
      OR: [
        { role: 'ADMIN' },
        { role: 'PROFESSIONAL', professionalId: appointment.professionalId },
      ],
    },
  });

  if (subscriptions.length === 0) {
    return { sent: 0, skipped: false };
  }

  const timeLabel = formatTimeSlot(appointment.date);
  const payload = JSON.stringify({
    title: `Lembrete 2h antes: ${appointment.clientName} às ${timeLabel}`,
    body: `${appointment.serviceName} com ${appointment.professionalName}. Toque para abrir o WhatsApp.`,
    url: `/dashboard?reminder=${appointment.id}`,
    tag: `reminder-${appointment.id}`,
  });

  let sent = 0;

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload
      );
      sent += 1;
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0;
      // Clean up expired / unsubscribed browser endpoints
      if (statusCode === 404 || statusCode === 410) {
        await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
      } else {
        console.error('Push delivery error:', err);
      }
    }
  }

  return { sent, skipped: false };
}

/**
 * Finds appointments starting in ~2 hours (window: 90 to 135 minutes from now)
 * that have not yet triggered a push alert or had a WhatsApp reminder sent,
 * dispatches Web Push notifications, and marks reminderNotifiedAt for idempotency.
 */
export async function runTwoHourReminderSweep(referenceNow = new Date()) {
  const windowStart = new Date(referenceNow.getTime() + 90 * 60_000); // +1h30
  const windowEnd = new Date(referenceNow.getTime() + 135 * 60_000); // +2h15

  const dueAppointments = await db.appointment.findMany({
    where: {
      date: {
        gte: windowStart,
        lte: windowEnd,
      },
      reminderNotifiedAt: null,
      reminderSentAt: null,
    },
    include: {
      professional: true,
      service: true,
    },
    orderBy: { date: 'asc' },
  });

  let notifiedCount = 0;
  let pushDelivered = 0;

  for (const app of dueAppointments) {
    const pushResult = await sendPushForAppointment({
      id: app.id,
      date: app.date,
      clientName: app.clientName,
      professionalId: app.professionalId,
      professionalName: app.professional.name,
      serviceName: app.service.name,
    });

    await db.appointment.update({
      where: { id: app.id },
      data: { reminderNotifiedAt: referenceNow },
    });

    notifiedCount += 1;
    pushDelivered += pushResult.sent;
  }

  return {
    checkedWindowStart: windowStart.toISOString(),
    checkedWindowEnd: windowEnd.toISOString(),
    notifiedCount,
    pushDelivered,
  };
}
