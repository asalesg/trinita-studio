import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getBillingReport,
  getWeeklyClosingSummary,
  getUnsettledAppointments,
  settlePayout,
  reopenPayout,
  createProfessionalAdvance,
  deleteProfessionalAdvance,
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
      vi.spyOn(db.professionalAdvance, 'findMany').mockResolvedValue([] as never);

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
          commissionRateApplied: 0.7,
          paymentMethod: 'PIX',
          professional: { name: 'Thais', commissionRate: 0.7 },
          service: { name: 'Aplicação de F1' },
        },
      ] as never);
      vi.spyOn(db.professionalAdvance, 'findMany').mockResolvedValue([] as never);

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
      vi.spyOn(db.professionalAdvance, 'findMany').mockResolvedValue([] as never);
      const res = await getUnsettledAppointments('laura-id');
      expect(res.success).toBe(true);
      expect(db.appointment.findMany).toHaveBeenCalled();
    });
  });

  describe('settlePayout', () => {
    it('should freeze commissionRateApplied and settle selected advances atomically', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        { id: 'app-1', professional: { commissionRate: 0.65 } },
        { id: 'app-2', professional: { commissionRate: 0.65 } },
      ] as never);
      const updateAppSpy = vi.spyOn(db.appointment, 'updateMany').mockResolvedValue({ count: 1 } as never);
      const updateAdvSpy = vi.spyOn(db.professionalAdvance, 'updateMany').mockResolvedValue({ count: 1 } as never);
      vi.spyOn(db, '$transaction').mockResolvedValue([] as never);

      const res = await settlePayout(
        [
          { id: 'app-1', pricePaid: 100.0 },
          { id: 'app-2', pricePaid: 45.0 },
        ],
        'PIX',
        ['adv-1']
      );

      expect(res.success).toBe(true);
      expect(db.$transaction).toHaveBeenCalled();
      expect(updateAppSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            payoutStatus: 'SETTLED',
            paymentMethod: 'PIX',
            commissionRateApplied: 0.65,
          }),
        })
      );
      expect(updateAdvSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['adv-1'] }, status: 'UNSETTLED' },
          data: expect.objectContaining({ status: 'SETTLED' }),
        })
      );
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
      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([] as never);
      vi.spyOn(db.professional, 'findMany').mockResolvedValue([
        {
          id: 'p-dora',
          name: 'Dora',
          type: 'HAIRDRESSER',
          active: true,
          pixKey: 'dora@pix',
          phone: null,
          commissionRate: 0.5,
          advances: [],
          appointments: [
            {
              id: 'a-paid',
              date: now,
              updatedAt: now,
              paidAt: now,
              pricePaid: 100,
              payoutStatus: 'SETTLED',
              commissionRateApplied: 0.5,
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
          phone: '(11) 98888-2222',
          commissionRate: 0.65,
          advances: [
            {
              id: 'adv-1',
              professionalId: 'p-thais',
              amount: 30,
              reason: 'Adiantamento quarta',
              date: now,
              status: 'UNSETTLED',
              settledAt: null,
            },
          ],
          appointments: [
            {
              id: 'a-open',
              date: now,
              updatedAt: now,
              paidAt: null,
              pricePaid: 200,
              payoutStatus: 'UNSETTLED',
              commissionRateApplied: null,
              paymentMethod: null,
            },
          ],
        },
      ] as never);

      const res = await getWeeklyClosingSummary();
      expect(res.success).toBe(true);
      expect(res.data?.totalPendingCommission).toBe(130); // 200 * 0.65
      expect(res.data?.totalPendingAdvances).toBe(30);
      expect(res.data?.totalPendingToPay).toBe(100); // 130 - 30 vale
      expect(res.data?.totalPendingProfessionals).toBe(1);
      expect(res.data?.totalPaidThisWeek).toBe(50); // 100 * 0.5
      // Pending professional sorted first
      expect(res.data?.rows[0].name).toBe('Thais');
      expect(res.data?.rows[0].unsettledCommission).toBe(130);
      expect(res.data?.rows[0].unsettledAdvancesTotal).toBe(30);
      expect(res.data?.rows[0].netToPay).toBe(100);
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
          data: {
            payoutStatus: 'UNSETTLED',
            paymentMethod: null,
            commissionRateApplied: null,
            paidAt: null,
          },
        })
      );
    });
  });

  describe('Professional Advances (Vales)', () => {
    it('should restrict creating and deleting advances to ADMIN only', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'p-thais',
      });

      const createRes = await createProfessionalAdvance({
        professionalId: 'p-thais',
        amount: 50,
      });
      expect(createRes.success).toBe(false);

      const deleteRes = await deleteProfessionalAdvance('adv-1');
      expect(deleteRes.success).toBe(false);
    });

    it('should allow ADMIN to create an advance and block deleting an already-settled advance', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      const now = new Date();
      vi.spyOn(db.professionalAdvance, 'create').mockResolvedValue({
        id: 'adv-new',
        professionalId: 'p-thais',
        amount: 45,
        reason: 'Almoço',
        date: now,
        status: 'UNSETTLED',
        settledAt: null,
      } as never);

      const created = await createProfessionalAdvance({
        professionalId: 'p-thais',
        amount: 45,
        reason: 'Almoço',
      });
      expect(created.success).toBe(true);
      expect(created.advance?.amount).toBe(45);

      vi.spyOn(db.professionalAdvance, 'findUnique').mockResolvedValue({
        id: 'adv-settled',
        status: 'SETTLED',
      } as never);

      const blocked = await deleteProfessionalAdvance('adv-settled');
      expect(blocked.success).toBe(false);
      expect(blocked.error).toContain('já foi descontado');
    });
  });
});
