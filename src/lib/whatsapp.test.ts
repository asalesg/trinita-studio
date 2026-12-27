import { describe, it, expect } from 'vitest';
import {
  normalizeBrazilPhone,
  buildConfirmationWhatsAppUrl,
  buildReminderWhatsAppUrl,
  buildProfessionalPayoutReceiptUrl,
} from './whatsapp';

describe('WhatsApp wa.me Helper', () => {
  it('normalizes Brazilian phone numbers with or without formatting and DDI 55', () => {
    expect(normalizeBrazilPhone('(11) 98888-1111')).toBe('5511988881111');
    expect(normalizeBrazilPhone('11988881111')).toBe('5511988881111');
    expect(normalizeBrazilPhone('+55 11 98888-1111')).toBe('5511988881111');
    expect(normalizeBrazilPhone('1133334444')).toBe('551133334444');
    expect(normalizeBrazilPhone('12345')).toBeNull();
    expect(normalizeBrazilPhone('')).toBeNull();
  });

  it('builds a valid confirmation wa.me URL with Sao Paulo date/time and service info', () => {
    const url = buildConfirmationWhatsAppUrl({
      clientName: 'Alice Ribeiro',
      clientPhone: '(11) 98888-1111',
      professionalName: 'Thais',
      serviceName: 'Esmaltação em Gel',
      date: '2026-12-26T14:00:00-03:00',
      durationMinutes: 60,
      recurrence: 'WEEKLY',
    });

    expect(url).toMatch(/^https:\/\/wa\.me\/5511988881111\?text=/);
    const decoded = decodeURIComponent(url!.split('text=')[1]);
    expect(decoded).toContain('Alice');
    expect(decoded).toContain('14:00 às 15:00');
    expect(decoded).toContain('Esmaltação em Gel');
    expect(decoded).toContain('Thais');
    expect(decoded).toContain('semanal');
    expect(decoded).not.toMatch(/[\uD800-\uDFFF\uFFFD]/);
  });

  it('builds a valid 2-hour reminder wa.me URL and returns null for invalid phone', () => {
    const url = buildReminderWhatsAppUrl({
      clientName: 'Juliana Paes',
      clientPhone: '11977776666',
      professionalName: 'Rosa',
      serviceName: 'Virilha Completa',
      date: '2026-12-26T16:30:00-03:00',
      durationMinutes: 45,
    });

    expect(url).toMatch(/^https:\/\/wa\.me\/5511977776666\?text=/);
    const decoded = decodeURIComponent(url!.split('text=')[1]);
    expect(decoded).toContain('Juliana');
    expect(decoded).toContain('hoje às 16:30');
    expect(decoded).toContain('Virilha Completa');

    const invalid = buildReminderWhatsAppUrl({
      clientName: 'Sem Telefone',
      clientPhone: '123',
      professionalName: 'Rosa',
      serviceName: 'Buço',
      date: '2026-12-26T16:30:00-03:00',
    });
    expect(invalid).toBeNull();
  });

  it('builds a clean weekly payout receipt URL with zero % or non-BMP emojis', () => {
    const url = buildProfessionalPayoutReceiptUrl({
      professionalName: 'Thais',
      professionalPhone: '(11) 98888-2222',
      weekLabel: 'Sáb 26/12 a Sex 01/01',
      servicesCount: 8,
      commissionTotal: 420.5,
      advancesDeducted: 50,
      netPaid: 370.5,
      paymentMethod: 'PIX',
    });

    expect(url).toMatch(/^https:\/\/wa\.me\/5511988882222\?text=/);
    const decoded = decodeURIComponent(url!.split('text=')[1]);
    expect(decoded).toContain('Thais');
    expect(decoded).toContain('Sáb 26/12 a Sex 01/01');
    expect(decoded).toContain('8');
    expect(decoded).toContain('420,50');
    expect(decoded).toContain('50,00');
    expect(decoded).toContain('370,50');
    expect(decoded).toContain('PIX');
    // Strictly never leak % or non-BMP broken emojis
    expect(decoded).not.toContain('%');
    expect(decoded).not.toMatch(/[\uD800-\uDFFF\uFFFD]/);
  });
});
