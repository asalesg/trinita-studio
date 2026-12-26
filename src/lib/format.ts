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

