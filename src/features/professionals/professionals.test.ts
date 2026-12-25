import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getProfessionals, getServices, createProfessional, createService } from './actions';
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

      vi.spyOn(db.professional, 'findMany').mockResolvedValue(mockList as any);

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
      vi.spyOn(db.service, 'findMany').mockResolvedValue(mockList as any);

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
      vi.spyOn(db.professional, 'create').mockResolvedValue(newProf as any);
      vi.spyOn(db.user, 'create').mockResolvedValue({} as any);

      const res = await createProfessional('Camila', 'MANICURE');
      expect(res.success).toBe(true);
      expect(res.professional?.name).toBe('Camila');
      expect(res.username).toBeDefined();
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
      vi.spyOn(db.service, 'create').mockResolvedValue(newServ as any);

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
  });
});
