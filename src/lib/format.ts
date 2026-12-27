const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

const shortDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

const longDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Sao_Paulo',
});

export function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

export function formatPercent(rate: number): string {
  const pct = Math.round(rate * 1000) / 10;
  return Number.isInteger(pct) ? `${pct}%` : `${String(pct).replace('.', ',')}%`;
}

export function formatDateTime(date: Date | string): string {
  return dateTimeFormatter.format(typeof date === 'string' ? new Date(date) : date);
}

export function formatShortDate(date: Date | string): string {
  return shortDateFormatter.format(typeof date === 'string' ? new Date(date) : date);
}

export function formatLongDate(date: Date | string): string {
  const formatted = longDateFormatter.format(typeof date === 'string' ? new Date(date) : date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatTimeSlot(date: Date | string): string {
  return timeFormatter.format(typeof date === 'string' ? new Date(date) : date);
}

export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateInput(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function buildAppointmentIso(date: Date, slot: string): string {
  const [hours, minutes] = slot.split(':').map(Number);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  // Explicit America/Sao_Paulo (-03:00) offset so server and browser always agree
  return `${year}-${month}-${day}T${hh}:${mm}:00-03:00`;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão de Crédito',
  DEBIT_CARD: 'Cartão de Débito',
  CASH: 'Dinheiro',
};

export const SPECIALTY_LABELS: Record<string, string> = {
  MANICURE: 'Manicure',
  HAIRDRESSER: 'Cabeleireira',
  DEPILATION: 'Depilação',
};

export function getSpecialtyBadgeClass(type: string): string {
  if (type === 'MANICURE') {
    return 'bg-manicure-bg text-manicure-fg border-manicure-border';
  }
  if (type === 'DEPILATION') {
    return 'bg-depilation-bg text-depilation-fg border-depilation-border';
  }
  return 'bg-hair-bg text-hair-fg border-hair-border';
}

export function getProfessionalSpecialties<T extends string>(prof: {
  type: T;
  specialties?: T[] | null;
}): T[] {
  if (prof.specialties && prof.specialties.length > 0) {
    return Array.from(new Set(prof.specialties));
  }
  return [prof.type];
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(15, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function formatEndTime(startDate: Date | string, durationMinutes: number): string {
  const start = typeof startDate === 'string' ? new Date(startDate) : startDate;
  const end = new Date(start.getTime() + Math.max(15, durationMinutes) * 60_000);
  return formatTimeSlot(end);
}

export function slotToMinutes(slot: string): number {
  const [h, m] = slot.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToSlot(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface SalonPayrollWeekRange {
  start: Date;
  end: Date;
  startDateStr: string;
  endDateStr: string;
  label: string;
}

/**
 * Returns the salon's official weekly payroll cycle in America/Sao_Paulo:
 * Saturday 00:00:00.000-03:00 through Friday 23:59:59.999-03:00.
 * weekOffset = 0 is the current Sat-Fri cycle; -1 is previous week, etc.
 */
export function getSalonPayrollWeekRange(
  referenceDate: Date = new Date(),
  weekOffset = 0
): SalonPayrollWeekRange {
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(referenceDate); // YYYY-MM-DD
  const [y, m, d] = todayStr.split('-').map(Number);

  // Noon UTC on this calendar date avoids DST/offset shifts when computing day-of-week
  const anchorUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dayOfWeek = anchorUtc.getUTCDay(); // 0=Sun..5=Fri, 6=Sat
  const daysSinceSaturday = (dayOfWeek + 1) % 7; // Sat=0, Sun=1, ..., Fri=6

  const startUtc = new Date(anchorUtc);
  startUtc.setUTCDate(startUtc.getUTCDate() - daysSinceSaturday + weekOffset * 7);

  const endUtc = new Date(startUtc);
  endUtc.setUTCDate(endUtc.getUTCDate() + 6);

  const fmtIso = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
  const fmtBr = (dt: Date) =>
    `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;

  const startDateStr = fmtIso(startUtc);
  const endDateStr = fmtIso(endUtc);

  return {
    start: new Date(`${startDateStr}T00:00:00.000-03:00`),
    end: new Date(`${endDateStr}T23:59:59.999-03:00`),
    startDateStr,
    endDateStr,
    label: `Sáb ${fmtBr(startUtc)} a Sex ${fmtBr(endUtc)}`,
  };
}

