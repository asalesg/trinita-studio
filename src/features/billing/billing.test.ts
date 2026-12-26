import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getBillingReport,
  getWeeklyClosingSummary,
  getUnsettledAppointments,
  settlePayout,
  reopenPayout,
} from './actions';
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

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue(mockApps as never);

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
      ] as never);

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
      ] as never);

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

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([] as never);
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

      vi.spyOn(db, '$transaction').mockResolvedValue([] as never);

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

  describe('getWeeklyClosingSummary & reopenPayout', () => {
    it('should restrict weekly closing board to ADMIN only', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'p-thais',
      });

      const res = await getWeeklyClosingSummary();
      expect(res.success).toBe(false);
      expect(res.error).toContain('Apenas administradoras');
    });

    it('should aggregate unsettled and paid totals per professional sorted with pending first', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      const now = new Date();
      vi.spyOn(db.professional, 'findMany').mockResolvedValue([
        {
          id: 'p-dora',
          name: 'Dora',
          type: 'HAIRDRESSER',
          active: true,
          pixKey: 'dora@pix',
          phone: null,
          commissionRate: 0.5,
          appointments: [
            {
              id: 'a-paid',
              date: now,
              updatedAt: now,
              paidAt: now,
              pricePaid: 100,
              payoutStatus: 'SETTLED',
              paymentMethod: 'PIX',
            },
          ],
        },
        {
          id: 'p-thais',
          name: 'Thais',
          type: 'MANICURE',
          active: true,
          pixKey: 'thais@pix',
          phone: null,
          commissionRate: 0.65,
          appointments: [
            {
              id: 'a-open',
              date: now,
              updatedAt: now,
              paidAt: null,
              pricePaid: 200,
              payoutStatus: 'UNSETTLED',
              paymentMethod: null,
            },
          ],
        },
      ] as never);

      const res = await getWeeklyClosingSummary();
      expect(res.success).toBe(true);
      expect(res.data?.totalPendingToPay).toBe(130); // 200 * 0.65
      expect(res.data?.totalPendingProfessionals).toBe(1);
      expect(res.data?.totalPaidThisWeek).toBe(50); // 100 * 0.5
      // Pending professional sorted first
      expect(res.data?.rows[0].name).toBe('Thais');
      expect(res.data?.rows[0].unsettledCommission).toBe(130);
      expect(res.data?.rows[1].name).toBe('Dora');
      expect(res.data?.rows[1].settledThisWeekCommission).toBe(50);
    });

    it('should allow ADMIN to reopen a settled payout if marked by mistake', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'update').mockResolvedValue({ id: 'a-paid', payoutStatus: 'UNSETTLED' } as never);

      const res = await reopenPayout('a-paid');
      expect(res.success).toBe(true);
      expect(db.appointment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'a-paid' },
          data: { payoutStatus: 'UNSETTLED', paymentMethod: null, paidAt: null },
        })
      );
    });
  });
});
