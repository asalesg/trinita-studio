import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getBillingReport, getUnsettledAppointments, settlePayout } from './actions';
import { db } from '@/lib/db';
import * as auth from '@/features/auth/actions';

vi.mock('@/features/auth/actions', () => ({
  getSession: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

describe('Billing & Commissions Server Actions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getBillingReport', () => {
    it('should throw error if user not authenticated', async () => {
      vi.mocked(auth.getSession).mockResolvedValue(null);
      const res = await getBillingReport('daily');
      expect(res.success).toBe(false);
      expect(res.error).toBe('Não autenticado.');
    });

    it('should block customer from access', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-c',
        username: 'client',
        name: 'Client',
        role: 'CUSTOMER',
        professionalId: null,
      });

      const res = await getBillingReport('daily');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Acesso negado');
    });

    it('should compute totals based on CONFIRMED status appointments only', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      const mockApps = [
        {
          id: 'app-1',
          date: new Date(),
          clientName: 'Alice',
          clientPhone: '123',
          professionalId: 'p1',
          pricePaid: 100.0,
          status: 'CONFIRMED',
          payoutStatus: 'UNSETTLED',
          paymentMethod: null,
          professional: { name: 'Laura' },
          service: { name: 'Manicure' }
        },
        {
          id: 'app-2',
          date: new Date(),
          clientName: 'Beatriz',
          clientPhone: '456',
          professionalId: 'p1',
          pricePaid: 50.0,
          status: 'CONFIRMED',
          payoutStatus: 'SETTLED',
          paymentMethod: 'PIX',
          professional: { name: 'Laura' },
          service: { name: 'Pedicure' }
        }
      ];

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue(mockApps as any);

      const res = await getBillingReport('daily', 'all');
      expect(res.success).toBe(true);
      expect(res.data?.grossTotal).toBe(150.0);
      expect(res.data?.salonTotal).toBe(60.0); // 150 * 0.4
      expect(res.data?.professionalTotal).toBe(90.0); // 150 * 0.6
      expect(res.data?.payoutPendingTotal).toBe(60.0); // only app-1 is unsettled (100 * 0.6)
    });
  });

  describe('getUnsettledAppointments', () => {
    it('should query unsettled and confirmed appointments for a professional', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([] as any);
      const res = await getUnsettledAppointments('laura-id');
      expect(res.success).toBe(true);
      expect(db.appointment.findMany).toHaveBeenCalled();
    });
  });

  describe('settlePayout', () => {
    it('should execute transaction and mark appointments as settled', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db, '$transaction').mockResolvedValue([] as any);

      const res = await settlePayout(
        [
          { id: 'app-1', pricePaid: 100.0 },
          { id: 'app-2', pricePaid: 45.0 }
        ],
        'PIX'
      );

      expect(res.success).toBe(true);
      expect(db.$transaction).toHaveBeenCalled();
    });
  });
});
