import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getProfessionals,
  getServices,
  createProfessional,
  createService,
  updateService,
  removeOrRestoreService,
  archiveOrDeleteProfessional,
  getProfessionalProfileReport,
  updateProfessionalCommissionRate,
} from './actions';
import { db } from '@/lib/db';
import * as auth from '@/features/auth/actions';

vi.mock('@/features/auth/actions', () => ({
  getSession: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

describe('Professionals & Services Server Actions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getProfessionals', () => {
    it('should fetch and group professionals: manicures first, then hairdressers', async () => {
      const mockList = [
        { id: '1', name: 'Zoe', type: 'HAIRDRESSER' },
        { id: '2', name: 'Laura', type: 'MANICURE' },
        { id: '3', name: 'Amanda', type: 'HAIRDRESSER' },
        { id: '4', name: 'Néia', type: 'MANICURE' },
      ];

      vi.spyOn(db.professional, 'findMany').mockResolvedValue(mockList as never);

      const res = await getProfessionals();
      expect(res).toHaveLength(4);
      // Verify manicures are sorted first
      expect(res[0].type).toBe('MANICURE');
      expect(res[1].type).toBe('MANICURE');
      expect(res[2].type).toBe('HAIRDRESSER');
      expect(res[3].type).toBe('HAIRDRESSER');
    });
  });

  describe('getServices', () => {
    it('should return list of services ordered by name', async () => {
      const mockList = [
        { id: 's1', name: 'Corte', price: 80.0 },
        { id: 's2', name: 'Manicure', price: 40.0 },
      ];
      vi.spyOn(db.service, 'findMany').mockResolvedValue(mockList as never);

      const res = await getServices();
      expect(res).toHaveLength(2);
      expect(res[0].name).toBe('Corte');
    });
  });

  describe('createProfessional', () => {
    it('should block non-ADMIN from creating professionals', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-1',
        username: 'sarah',
        name: 'Sarah',
        role: 'PROFESSIONAL',
        professionalId: 'p1',
      });

      const res = await createProfessional('Novo Prof', 'HAIRDRESSER');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Não autorizado');
    });

    it('should allow ADMIN to create professional and auto-generate credentials', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      const newProf = { id: 'prof-99', name: 'Camila', type: 'MANICURE' };
      vi.spyOn(db.professional, 'create').mockResolvedValue(newProf as never);
      vi.spyOn(db.user, 'create').mockResolvedValue({} as never);

      const res = await createProfessional('Camila', 'MANICURE');
      expect(res.success).toBe(true);
      expect(res.professional?.name).toBe('Camila');
      expect(res.username).toBeDefined();
    });

    it('should persist multiple specialties when creating a dual-specialty professional (e.g. Iram)', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      const createSpy = vi.spyOn(db.professional, 'create').mockResolvedValue({
        id: 'prof-iram',
        name: 'Iram',
        type: 'MANICURE',
        specialties: ['MANICURE', 'HAIRDRESSER'],
      } as never);
      vi.spyOn(db.user, 'create').mockResolvedValue({} as never);

      const res = await createProfessional('Iram', 'MANICURE', {
        specialties: ['MANICURE', 'HAIRDRESSER'],
      });

      expect(res.success).toBe(true);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'MANICURE',
            specialties: ['MANICURE', 'HAIRDRESSER'],
          }),
        })
      );
    });
  });

  describe('createService', () => {
    it('should block non-ADMIN from creating services', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-1',
        username: 'cliente',
        name: 'Cliente',
        role: 'CUSTOMER',
        professionalId: null,
      });

      const res = await createService('Plástica dos Pés', 60.0);
      expect(res.success).toBe(false);
      expect(res.error).toContain('Não autorizado');
    });

    it('should allow ADMIN to create service', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      const newServ = { id: 's99', name: 'Plástica dos Pés', price: 60.0 };
      vi.spyOn(db.service, 'create').mockResolvedValue(newServ as never);

      const res = await createService('Plástica dos Pés', 60.0);
      expect(res.success).toBe(true);
      expect(res.service?.price).toBe(60.0);
    });

    it('should return error for invalid price', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      const res = await createService('Serviço Grátis', -10);
      expect(res.success).toBe(false);
      expect(res.error).toBe('O valor do serviço deve ser maior que zero.');
    });

    it('should allow ADMIN to update service price and category', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      const updated = {
        id: 's1',
        name: 'Depilação Virilha',
        price: 80.0,
        category: 'DEPILATION',
      };
      vi.spyOn(db.service, 'update').mockResolvedValue(updated as never);

      const res = await updateService('s1', {
        name: 'Depilação Virilha',
        price: 80.0,
        category: 'DEPILATION',
        durationMinutes: 40,
      });
      expect(res.success).toBe(true);
      expect(res.service?.price).toBe(80.0);
    });
  });

  describe('getProfessionalProfileReport', () => {
    it('should block CUSTOMER and other professionals from viewing profile IR report', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-other',
        username: 'vivi',
        name: 'Vivi',
        role: 'PROFESSIONAL',
        professionalId: 'prof-vivi',
      });

      const res = await getProfessionalProfileReport('prof-thais');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Acesso restrito');
    });

    it('should calculate week, month, quarter, and annual IR metrics for the professional', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais Almeida',
        role: 'PROFESSIONAL',
        professionalId: 'prof-thais',
      });

      const now = new Date();
      vi.spyOn(db.professional, 'findUnique').mockResolvedValue({
        id: 'prof-thais',
        name: 'Thais Almeida',
        type: 'MANICURE',
        phone: '(11) 99124-3380',
        email: 'thais@trinitastudio.com.br',
        document: '34.812.904/0001-55',
        pixKey: 'thais@pix.com',
        bio: 'Manicure',
        commissionRate: 0.6,
        active: true,
        joinedAt: now,
        user: { username: 'thais' },
        appointments: [
          {
            id: 'a1',
            date: now,
            clientName: 'Alice',
            pricePaid: 100.0,
            payoutStatus: 'SETTLED',
            paymentMethod: 'PIX',
            service: { name: 'Fibra' },
          },
        ],
      } as never);

      const res = await getProfessionalProfileReport('prof-thais');
      expect(res.success).toBe(true);
      expect(res.data?.horizons.lastWeek.commission).toBe(60.0);
      expect(res.data?.horizons.annual.settledCommission).toBe(60.0);
      expect(res.data?.monthlyBreakdown).toHaveLength(12);
      // Professional must NEVER receive commissionRate or salon gross
      expect(res.data?.professional.commissionRate).toBeNull();
      expect(res.data?.horizons.lastWeek.gross).toBeNull();
      expect(res.data?.recentAppointments[0].grossPrice).toBeNull();
    });
  });

  describe('updateProfessionalCommissionRate', () => {
    it('should block PROFESSIONAL from changing commission rate', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'prof-thais',
      });

      const res = await updateProfessionalCommissionRate('prof-thais', 0.8);
      expect(res.success).toBe(false);
      expect(res.error).toContain('Não autorizado');
    });

    it('should allow ADMIN to set custom commission rate', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.professional, 'update').mockResolvedValue({
        id: 'prof-thais',
        commissionRate: 0.65,
      } as never);

      const res = await updateProfessionalCommissionRate('prof-thais', 0.65);
      expect(res.success).toBe(true);
      expect(res.professional?.commissionRate).toBe(0.65);
    });
  });

  describe('removeOrRestoreService', () => {
    it('should permanently delete service if it has 0 appointments', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'count').mockResolvedValue(0);
      vi.spyOn(db.service, 'delete').mockResolvedValue({ id: 's-unused' } as never);

      const res = await removeOrRestoreService('s-unused', 'remove');
      expect(res.success).toBe(true);
      expect(res.mode).toBe('deleted');
      expect(db.service.delete).toHaveBeenCalled();
    });

    it('should archive service instead of deleting when historical appointments exist', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'count').mockResolvedValue(12);
      vi.spyOn(db.service, 'update').mockResolvedValue({ id: 's-used', active: false } as never);

      const res = await removeOrRestoreService('s-used', 'remove');
      expect(res.success).toBe(true);
      expect(res.mode).toBe('archived');
      expect(res.appointmentsCount).toBe(12);
    });
  });

  describe('archiveOrDeleteProfessional', () => {
    it('should archive professional and cancel future pending appointments while keeping history', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.professional, 'findUnique').mockResolvedValue({
        id: 'p1',
        name: 'Dora Lima',
        user: { id: 'u-dora', role: 'PROFESSIONAL' },
        _count: { appointments: 15 },
      } as never);
      vi.spyOn(db.appointment, 'deleteMany').mockResolvedValue({ count: 2 } as never);
      vi.spyOn(db.professional, 'update').mockResolvedValue({ id: 'p1', active: false } as never);

      const res = await archiveOrDeleteProfessional('p1', 'archive');
      expect(res.success).toBe(true);
      expect(res.mode).toBe('archived');
      expect(res.cancelledFutureCount).toBe(2);
    });

    it('should block hard delete if confirmed appointments exist for audit safety', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.professional, 'findUnique').mockResolvedValue({
        id: 'p1',
        name: 'Thais',
        user: { id: 'u-thais', role: 'PROFESSIONAL' },
        _count: { appointments: 10 },
      } as never);
      vi.spyOn(db.appointment, 'count').mockResolvedValue(10);

      const res = await archiveOrDeleteProfessional('p1', 'delete');
      expect(res.success).toBe(false);
      expect(res.error).toContain('histórico fiscal');
    });
  });
});
