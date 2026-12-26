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

    it('should use each professional custom commissionRate and hide % from PROFESSIONAL role', async () => {
      // 1. Test ADMIN with mixed custom rates (50% and 70%)
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-50',
          date: new Date(),
          clientName: 'Alice',
          clientPhone: '123',
          professionalId: 'p-50',
          pricePaid: 100.0,
          status: 'CONFIRMED',
          payoutStatus: 'UNSETTLED',
          paymentMethod: null,
          professional: { name: 'Iram', commissionRate: 0.5 },
          service: { name: 'Pé e Mão' },
        },
        {
          id: 'app-70',
          date: new Date(),
          clientName: 'Beatriz',
          clientPhone: '456',
          professionalId: 'p-70',
          pricePaid: 200.0,
          status: 'CONFIRMED',
          payoutStatus: 'SETTLED',
          paymentMethod: 'PIX',
          professional: { name: 'Thais', commissionRate: 0.7 },
          service: { name: 'Aplicação de F1' },
        },
      ] as any);

      const adminRes = await getBillingReport('daily', 'all');
      expect(adminRes.success).toBe(true);
      expect(adminRes.data?.grossTotal).toBe(300.0);
      expect(adminRes.data?.professionalTotal).toBe(190.0); // 50 + 140
      expect(adminRes.data?.salonTotal).toBe(110.0); // 50 + 60
      expect(adminRes.data?.payoutPendingTotal).toBe(50.0); // only app-50 unsettled
      expect(adminRes.data?.records[0].commissionRate).toBe(0.5);
      expect(adminRes.data?.records[1].commissionRate).toBe(0.7);

      // 2. Test PROFESSIONAL: only sees her own repasse in R$, with commissionRate & gross hidden
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'p-70',
      });

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-70',
          date: new Date(),
          clientName: 'Beatriz',
          clientPhone: '456',
          professionalId: 'p-70',
          pricePaid: 200.0,
          status: 'CONFIRMED',
          payoutStatus: 'SETTLED',
          paymentMethod: 'PIX',
          professional: { name: 'Thais', commissionRate: 0.7 },
          service: { name: 'Aplicação de F1' },
        },
      ] as any);

      const profRes = await getBillingReport('daily', 'p-50'); // tries to request p-50, server overrides to p-70
      expect(profRes.success).toBe(true);
      expect(profRes.data?.professionalTotal).toBe(140.0);
      expect(profRes.data?.grossTotal).toBe(0);
      expect(profRes.data?.salonTotal).toBe(0);
      expect(profRes.data?.records[0].commissionRate).toBeNull();
      expect(profRes.data?.records[0].grossPrice).toBeNull();
      expect(profRes.data?.records[0].salonShare).toBeNull();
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
