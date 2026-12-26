import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runTwoHourReminderSweep } from './actions';
import { db } from '@/lib/db';

describe('Two-Hour Reminder Sweep (Vercel Schedule)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it('queries appointments in the +90m to +135m window and marks reminderNotifiedAt idempotently', async () => {
    const now = new Date('2026-12-26T12:00:00-03:00');
    const findManySpy = vi.spyOn(db.appointment, 'findMany').mockResolvedValue([
      {
        id: 'app-2h',
        date: new Date('2026-12-26T14:00:00-03:00'),
        clientName: 'Alice Ribeiro',
        professionalId: 'prof-thais',
        professional: { id: 'prof-thais', name: 'Thais' },
        service: { id: 'svc-1', name: 'Esmaltação em Gel' },
      },
    ] as never);

    const updateSpy = vi.spyOn(db.appointment, 'update').mockResolvedValue({} as never);

    const result = await runTwoHourReminderSweep(now);

    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          reminderNotifiedAt: null,
          reminderSentAt: null,
        }),
      })
    );
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'app-2h' },
      data: { reminderNotifiedAt: now },
    });
    expect(result.notifiedCount).toBe(1);
  });
});
