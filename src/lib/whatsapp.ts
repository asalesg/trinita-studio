import {
  formatCurrency,
  formatEndTime,
  formatShortDate,
  formatTimeSlot,
  PAYMENT_METHOD_LABELS,
} from '@/lib/format';
import { RecurrenceType } from '@prisma/client';

export interface WhatsAppAppointmentPayload {
  clientName: string;
  clientPhone: string;
  professionalName: string;
  serviceName: string;
  date: Date | string;
  durationMinutes?: number | null;
  recurrence?: RecurrenceType | null;
}

/**
 * Normalizes Brazilian phone numbers into E.164 digits only (e.g. "5511988881111")
 * for wa.me links. Returns null if the phone does not have enough digits.
 */
export function normalizeBrazilPhone(rawPhone: string): string | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return null;

  // 10 (landline) or 11 (mobile with 9) digits -> prepend Brazil DDI 55
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  // Already has DDI 55 + 10 or 11 digits
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    return digits;
  }

  // International number with explicit length
  if (digits.length >= 12 && digits.length <= 15) {
    return digits;
  }

  return null;
}

const RECURRENCE_LABELS: Record<RecurrenceType, string> = {
  NONE: '',
  WEEKLY: 'Horário recorrente semanal reservado.',
  BIWEEKLY: 'Horário recorrente quinzenal reservado.',
  MONTHLY: 'Horário recorrente mensal reservado.',
};

export function buildConfirmationMessage(app: WhatsAppAppointmentPayload): string {
  const firstName = app.clientName.trim().split(/\s+/)[0] || app.clientName.trim();
  const dateLabel = formatShortDate(app.date);
  const startLabel = formatTimeSlot(app.date);
  const endLabel = formatEndTime(app.date, app.durationMinutes ?? 30);
  const recurrenceNote =
    app.recurrence && app.recurrence !== 'NONE'
      ? `\n- ${RECURRENCE_LABELS[app.recurrence]}`
      : '';

  return [
    `Olá, *${firstName}*! Tudo bem?`,
    `Seu horário no *Trinitá Studio* está confirmado:`,
    `- Data: *${dateLabel}*`,
    `- Horário: *${startLabel} às ${endLabel}*`,
    `- Procedimento: *${app.serviceName}* (com *${app.professionalName}*)${recurrenceNote}`,
    `Qualquer imprevisto, nos avise por aqui. Te esperamos!`,
  ].join('\n');
}

export function buildReminderMessage(app: WhatsAppAppointmentPayload): string {
  const firstName = app.clientName.trim().split(/\s+/)[0] || app.clientName.trim();
  const startLabel = formatTimeSlot(app.date);
  const endLabel = formatEndTime(app.date, app.durationMinutes ?? 30);

  return [
    `Oi, *${firstName}*! Passando para lembrar do seu horário *hoje às ${startLabel}* (até ${endLabel}) aqui no *Trinitá Studio*.`,
    `- Procedimento: *${app.serviceName}* com *${app.professionalName}*.`,
    `Estamos te esperando! Se precisar ajustar algo, é só responder por aqui.`,
  ].join('\n');
}

export function buildConfirmationWhatsAppUrl(app: WhatsAppAppointmentPayload): string | null {
  const e164 = normalizeBrazilPhone(app.clientPhone);
  if (!e164) return null;
  const text = buildConfirmationMessage(app);
  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}

export function buildReminderWhatsAppUrl(app: WhatsAppAppointmentPayload): string | null {
  const e164 = normalizeBrazilPhone(app.clientPhone);
  if (!e164) return null;
  const text = buildReminderMessage(app);
  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}

export interface ProfessionalPayoutReceiptPayload {
  professionalName: string;
  professionalPhone: string | null;
  weekLabel: string;
  servicesCount: number;
  commissionTotal: number;
  advancesDeducted: number;
  netPaid: number;
  paymentMethod?: string | null;
}

/**
 * Generates a clean weekly payout receipt for the professional via WhatsApp.
 * Strictly NEVER includes commission percentage or salon gross/share.
 */
export function buildProfessionalPayoutReceiptMessage(
  receipt: ProfessionalPayoutReceiptPayload
): string {
  const firstName = receipt.professionalName.trim().split(/\s+/)[0] || receipt.professionalName;
  const methodLabel = receipt.paymentMethod
    ? PAYMENT_METHOD_LABELS[receipt.paymentMethod] || receipt.paymentMethod
    : 'Repasse confirmado';

  const lines = [
    `Olá, *${firstName}*! Segue o resumo do seu fechamento no *Trinitá Studio*:`,
    `- Período: *${receipt.weekLabel}*`,
    `- Atendimentos realizados: *${receipt.servicesCount}*`,
    `- Total dos seus repasses: *${formatCurrency(receipt.commissionTotal)}*`,
  ];

  if (receipt.advancesDeducted > 0) {
    lines.push(`- Vales/adiantamentos descontados: *-${formatCurrency(receipt.advancesDeducted)}*`);
  }

  lines.push(`- Valor líquido pago: *${formatCurrency(receipt.netPaid)}* (${methodLabel})`);
  lines.push(`Qualquer dúvida, fale com a gente por aqui. Obrigada pela semana!`);

  return lines.join('\n');
}

export function buildProfessionalPayoutReceiptUrl(
  receipt: ProfessionalPayoutReceiptPayload
): string | null {
  if (!receipt.professionalPhone) return null;
  const e164 = normalizeBrazilPhone(receipt.professionalPhone);
  if (!e164) return null;
  const text = buildProfessionalPayoutReceiptMessage(receipt);
  return `https://wa.me/${e164}?text=${encodeURIComponent(text)}`;
}
