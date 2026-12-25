import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getAppointments, createAppointment, deleteAppointment, confirmAppointmentOccurrence } from './actions';
import { db } from '@/lib/db';
import * as auth from '@/features/auth/actions';

vi.mock('@/features/auth/actions', () => ({
  getSession: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

describe('Schedule Slice Server Actions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getAppointments', () => {
    it('should strip clientPhone and clientName when accessed by CUSTOMER visitor', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-c',
        username: 'cliente',
        name: 'Visitante',
        role: 'CUSTOMER',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-1',
          clientName: 'Alice Ribeiro',
          clientPhone: '(11) 98888-1111',
          professionalId: 'p1',
        },
      ] as any);

      const res = await getAppointments('2026-12-25');
      expect(res).toHaveLength(1);
      expect(res[0].clientPhone).toBe('');
      expect(res[0].clientName).toBe('Horário Reservado');
    });

    it('should return full client details for ADMIN', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-a',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-1',
          clientName: 'Alice Ribeiro',
          clientPhone: '(11) 98888-1111',
          professionalId: 'p1',
        },
      ] as any);

      const res = await getAppointments('2026-12-25');
      expect(res[0].clientPhone).toBe('(11) 98888-1111');
      expect(res[0].clientName).toBe('Alice Ribeiro');
    });
  });

  describe('createAppointment', () => {
    it('should prevent scheduling if not logged in', async () => {
      vi.mocked(auth.getSession).mockResolvedValue(null);

      const res = await createAppointment({
        dateIso: '2026-05-30T10:00:00Z',
        clientName: 'Alice',
        clientPhone: '123',
        professionalId: 'p1',
        serviceId: 's1',
      });
      expect(res.success).toBe(false);
      expect(res.error).toBe('Você precisa estar logado para agendar.');
    });

    it('should prevent scheduling if customer role', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-c',
        username: 'client',
        name: 'Client',
        role: 'CUSTOMER',
        professionalId: null,
      });

      const res = await createAppointment({
        dateIso: '2026-05-30T10:00:00Z',
        clientName: 'Alice',
        clientPhone: '123',
        professionalId: 'p1',
        serviceId: 's1',
      });
      expect(res.success).toBe(false);
      expect(res.error).toContain('Clientes possuem apenas permissão de visualização');
    });

    it('should check for conflicts before saving', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findFirst').mockResolvedValue({ id: 'conflicting-id' } as any);

      const res = await createAppointment({
        dateIso: '2026-05-30T10:00:00Z',
        clientName: 'Alice',
        clientPhone: '123',
        professionalId: 'p1',
        serviceId: 's1',
      });
      expect(res.success).toBe(false);
      expect(res.error).toBe('Horário já ocupado para este profissional.');
    });

    it('should create base appointment and recurring ones if WEEKLY selected', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findFirst').mockResolvedValue(null);
      vi.spyOn(db.service, 'findUnique').mockResolvedValue({ id: 's1', price: 40.0 } as any);
      vi.spyOn(db.appointment, 'create').mockResolvedValue({ id: 'app-new' } as any);

      const res = await createAppointment({
        dateIso: '2026-05-30T10:00:00Z',
        clientName: 'Alice',
        clientPhone: '123',
        professionalId: 'p1',
        serviceId: 's1',
        recurrence: 'WEEKLY'
      });

      expect(res.success).toBe(true);
      // Confirms base creation and checks that create was called for recurrence items
      expect(db.appointment.create).toHaveBeenCalled();
    });
  });

  describe('deleteAppointment', () => {
    it('should restrict professional from deleting other professional\'s appointments', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-prof',
        username: 'laura',
        name: 'Laura',
        role: 'PROFESSIONAL',
        professionalId: 'laura-id',
      });

      vi.spyOn(db.appointment, 'findUnique').mockResolvedValue({
        id: 'app-1',
        professionalId: 'neia-id' // different ID
      } as any);

      const res = await deleteAppointment('app-1');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Você só pode gerenciar os seus próprios agendamentos');
    });

    it('should allow professional to delete their own appointments', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-prof',
        username: 'laura',
        name: 'Laura',
        role: 'PROFESSIONAL',
        professionalId: 'laura-id',
      });

      vi.spyOn(db.appointment, 'findUnique').mockResolvedValue({
        id: 'app-1',
        professionalId: 'laura-id'
      } as any);
      vi.spyOn(db.appointment, 'delete').mockResolvedValue({} as any);

      const res = await deleteAppointment('app-1');
      expect(res.success).toBe(true);
    });
  });

  describe('confirmAppointmentOccurrence', () => {
    it('should toggle status of the appointment', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'update').mockResolvedValue({ id: 'app-1', status: 'CONFIRMED' } as any);

      const res = await confirmAppointmentOccurrence('app-1', 'CONFIRMED');
      expect(res.success).toBe(true);
      expect(res.appointment?.status).toBe('CONFIRMED');
    });
  });
});
