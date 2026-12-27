import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getAppointments,
  getClients,
  createQuickClient,
  createAppointment,
  updateAppointmentDuration,
  deleteAppointment,
  confirmAppointmentOccurrence,
  confirmDayAppointmentsBatch,
} from './actions';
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
      ] as never);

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
      ] as never);

      const res = await getAppointments('2026-12-25');
      expect(res[0].clientPhone).toBe('(11) 98888-1111');
      expect(res[0].clientName).toBe('Alice Ribeiro');
    });

    it('should isolate appointments to own professionalId and strip commissionRate for PROFESSIONAL', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'prof-thais',
      });

      const findManySpy = vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-thais',
          clientName: 'Alice Ribeiro',
          clientPhone: '(11) 98888-1111',
          professionalId: 'prof-thais',
          pricePaid: 200.0,
          professional: { id: 'prof-thais', name: 'Thais', commissionRate: 0.65 },
          service: { id: 's1', name: 'Aplicação de F1' },
        },
      ] as never);

      const res = await getAppointments('2026-12-25');
      expect(findManySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ professionalId: 'prof-thais' }),
        })
      );
      expect(res[0].professional.commissionRate).toBe(0);
      expect(res[0].pricePaid).toBe(0);
      expect((res[0] as { settledCommissionAmount?: number }).settledCommissionAmount).toBe(130.0); // 200 * 0.65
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

    it('should prevent PROFESSIONAL from booking on another professional calendar', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'prof-thais',
      });

      const res = await createAppointment({
        dateIso: '2026-05-30T10:00:00-03:00',
        clientName: 'Alice',
        clientPhone: '(11) 99999-1111',
        professionalId: 'prof-iram',
        serviceId: 's1',
      });
      expect(res.success).toBe(false);
      expect(res.error).toContain('sua própria agenda');
    });

    it('should check for conflicts before saving', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'admin',
        name: 'Admin',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findFirst').mockResolvedValue({ id: 'conflicting-id' } as never);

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
      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([] as never);
      vi.spyOn(db.service, 'findUnique').mockResolvedValue({ id: 's1', price: 40.0 } as never);
      vi.spyOn(db.appointment, 'create').mockResolvedValue({ id: 'app-new' } as never);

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

    it('should reject overlapping appointments based on durationMinutes', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findFirst').mockResolvedValue(null);
      vi.spyOn(db.service, 'findUnique').mockResolvedValue({
        id: 's1',
        price: 180.0,
        durationMinutes: 90,
      } as never);
      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-existing',
          date: new Date('2026-05-30T11:00:00-03:00'),
          durationMinutes: 60,
          clientName: 'Juliana',
        },
      ] as never);

      // 10:00 + 90m = 11:30 overlaps with 11:00–12:00
      const res = await createAppointment({
        dateIso: '2026-05-30T10:00:00-03:00',
        durationMinutes: 90,
        clientName: 'Alice',
        clientPhone: '(11) 99999-1111',
        professionalId: 'p1',
        serviceId: 's1',
      });

      expect(res.success).toBe(false);
      expect(res.error).toContain('conflita com outro agendamento');
    });
  });

  describe('updateAppointmentDuration', () => {
    it('should block CUSTOMER and other PROFESSIONAL from resizing an appointment', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-c',
        username: 'cliente',
        name: 'Visitante',
        role: 'CUSTOMER',
        professionalId: null,
      });

      const resCustomer = await updateAppointmentDuration('app-1', 60);
      expect(resCustomer.success).toBe(false);

      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'prof-thais',
      });
      vi.spyOn(db.appointment, 'findUnique').mockResolvedValue({
        id: 'app-1',
        professionalId: 'prof-iram',
        date: new Date('2026-05-30T09:00:00-03:00'),
        durationMinutes: 30,
      } as never);

      const resOther = await updateAppointmentDuration('app-1', 60);
      expect(resOther.success).toBe(false);
      expect(resOther.error).toContain('seus próprios atendimentos');
    });

    it('should reject stretching into the next appointment and allow valid 15-min stretch', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-admin',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findUnique').mockResolvedValue({
        id: 'app-1',
        professionalId: 'prof-iram',
        date: new Date('2026-05-30T09:00:00-03:00'),
        durationMinutes: 30,
      } as never);

      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        {
          id: 'app-2',
          professionalId: 'prof-iram',
          date: new Date('2026-05-30T10:00:00-03:00'),
          durationMinutes: 30,
          clientName: 'Beatriz',
        },
      ] as never);

      const conflictRes = await updateAppointmentDuration('app-1', 90);
      expect(conflictRes.success).toBe(false);
      expect(conflictRes.error).toContain('conflita com Beatriz');

      vi.spyOn(db.appointment, 'update').mockResolvedValue({
        id: 'app-1',
        durationMinutes: 60,
      } as never);

      const okRes = await updateAppointmentDuration('app-1', 60);
      expect(okRes.success).toBe(true);
      expect(okRes.appointment?.durationMinutes).toBe(60);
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
      } as never);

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
      } as never);
      vi.spyOn(db.appointment, 'delete').mockResolvedValue({} as never);

      const res = await deleteAppointment('app-1');
      expect(res.success).toBe(true);
    });

    it('should block deleting an appointment whose payout was already SETTLED', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.appointment, 'findUnique').mockResolvedValue({
        id: 'app-settled',
        professionalId: 'prof-thais',
        payoutStatus: 'SETTLED',
      } as never);

      const res = await deleteAppointment('app-settled');
      expect(res.success).toBe(false);
      expect(res.error).toContain('já teve o repasse fechado e pago');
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

      vi.spyOn(db.appointment, 'update').mockResolvedValue({ id: 'app-1', status: 'CONFIRMED' } as never);

      const res = await confirmAppointmentOccurrence('app-1', 'CONFIRMED');
      expect(res.success).toBe(true);
      expect(res.appointment?.status).toBe('CONFIRMED');
    });
  });

  describe('confirmDayAppointmentsBatch', () => {
    it('should restrict batch day closing to ADMIN only', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-thais',
        username: 'thais',
        name: 'Thais',
        role: 'PROFESSIONAL',
        professionalId: 'prof-thais',
      });

      const res = await confirmDayAppointmentsBatch([
        { id: 'app-1', pricePaid: 80, clientPaymentMethod: 'PIX' },
      ]);
      expect(res.success).toBe(false);
      expect(res.error).toContain('Apenas administradoras');
    });

    it('should validate prices and payment methods and confirm pending appointments in a transaction', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-ro',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      const badMethod = await confirmDayAppointmentsBatch([
        { id: 'app-1', pricePaid: 80, clientPaymentMethod: 'CRYPTO' },
      ]);
      expect(badMethod.success).toBe(false);

      vi.spyOn(db.appointment, 'updateMany').mockResolvedValue({ count: 1 } as never);
      vi.spyOn(db, '$transaction').mockResolvedValue([{ count: 1 }, { count: 1 }] as never);

      const ok = await confirmDayAppointmentsBatch([
        { id: 'app-1', pricePaid: 80, clientPaymentMethod: 'PIX' },
        { id: 'app-2', pricePaid: 110, clientPaymentMethod: 'CREDIT_CARD' },
      ]);
      expect(ok.success).toBe(true);
      expect(ok.confirmedCount).toBe(2);
      expect(db.$transaction).toHaveBeenCalled();
    });
  });

  describe('getClients & createQuickClient', () => {
    it('should return empty list for CUSTOMER role (privacy)', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-c',
        username: 'cliente',
        name: 'Visitante',
        role: 'CUSTOMER',
        professionalId: null,
      });

      const res = await getClients('maria');
      expect(res).toEqual([]);
    });

    it('should merge and deduplicate saved clients and past appointment clients for ADMIN', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-a',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.client, 'findMany').mockResolvedValue([
        { id: 'c1', name: 'Alice Ribeiro', phone: '(11) 98888-1111' },
      ] as never);
      vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
        { clientName: 'Alice Ribeiro', clientPhone: '(11) 98888-1111' },
        { clientName: 'Beatriz Costa', clientPhone: '(11) 97777-2222' },
      ] as never);

      const res = await getClients();
      expect(res).toHaveLength(2);
      expect(res.map((c) => c.name)).toEqual(['Alice Ribeiro', 'Beatriz Costa']);
    });

    it('should validate required name and phone on createQuickClient', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-a',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      const noName = await createQuickClient({ name: '  ', phone: '(11) 99999-9999' });
      expect(noName.success).toBe(false);

      const badPhone = await createQuickClient({ name: 'Maria', phone: '123' });
      expect(badPhone.success).toBe(false);
    });

    it('should upsert client when name and phone are valid', async () => {
      vi.mocked(auth.getSession).mockResolvedValue({
        id: 'usr-a',
        username: 'ro',
        name: 'Rô',
        role: 'ADMIN',
        professionalId: null,
      });

      vi.spyOn(db.client, 'upsert').mockResolvedValue({
        id: 'cli-1',
        name: 'Maria Oliveira',
        phone: '(11) 99999-8888',
      } as never);

      const res = await createQuickClient({
        name: 'Maria Oliveira',
        phone: '(11) 99999-8888',
      });
      expect(res.success).toBe(true);
      expect(res.client?.name).toBe('Maria Oliveira');
      expect(res.client?.phone).toBe('(11) 99999-8888');
    });
  });
});
