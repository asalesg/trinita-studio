import { describe, it, expect } from 'vitest';
import {
  toCents,
  fromCents,
  splitCommission,
  getEffectiveCommissionRate,
} from './money';
import { getSalonPayrollWeekRange } from './format';

describe('Exact Integer-Cent Financial Math (money.ts)', () => {
  it('guarantees professionalShare + salonShare === gross to the exact cent', () => {
    // Classic floating-point trap: 18.90 * 0.65 = 12.285 -> 12.29 prof + 6.61 salon = 18.90
    const split1 = splitCommission(18.9, 0.65);
    expect(split1.grossCents).toBe(1890);
    expect(split1.professionalCents).toBe(1229);
    expect(split1.salonCents).toBe(661);
    expect(split1.professionalCents + split1.salonCents).toBe(split1.grossCents);
    expect(fromCents(split1.professionalCents + split1.salonCents)).toBe(18.9);

    // Repeating decimal trap: R$ 59,00 * 33.33% or R$ 37,00 * 65%
    const prices = [5, 10, 15, 16, 18.9, 26, 27, 32, 37, 45, 54, 59, 65, 69, 79, 80, 90, 110, 150, 170, 180, 190, 250, 270];
    const rates = [0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 1];
    for (const p of prices) {
      for (const r of rates) {
        const s = splitCommission(p, r);
        expect(s.professionalCents + s.salonCents).toBe(toCents(p));
        expect(s.professionalCents).toBeGreaterThanOrEqual(0);
        expect(s.salonCents).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('uses frozen commissionRateApplied for SETTLED appointments and live rate for UNSETTLED', () => {
    const settledWithOldRate = {
      payoutStatus: 'SETTLED',
      commissionRateApplied: 0.6,
      professional: { commissionRate: 0.7 }, // contract changed later
    };
    expect(getEffectiveCommissionRate(settledWithOldRate)).toBe(0.6);

    const openWithNewRate = {
      payoutStatus: 'UNSETTLED',
      commissionRateApplied: 0.6,
      professional: { commissionRate: 0.7 },
    };
    expect(getEffectiveCommissionRate(openWithNewRate)).toBe(0.7);

    // Legacy settled record without frozen rate falls back to live rate
    const legacySettled = {
      payoutStatus: 'SETTLED',
      commissionRateApplied: null,
      professional: { commissionRate: 0.65 },
    };
    expect(getEffectiveCommissionRate(legacySettled)).toBe(0.65);
  });
});

describe('Salon Payroll Week Range (Saturday -> Friday, America/Sao_Paulo)', () => {
  it('computes Saturday 00:00 through Friday 23:59:59 for any day of the cycle', () => {
    // 2026-12-26 is a Saturday, 2027-01-01 is the following Friday
    const onSaturday = getSalonPayrollWeekRange(new Date('2026-12-26T10:00:00-03:00'), 0);
    expect(onSaturday.startDateStr).toBe('2026-12-26');
    expect(onSaturday.endDateStr).toBe('2027-01-01');
    expect(onSaturday.label).toBe('Sáb 26/12 a Sex 01/01');

    // Sunday 2026-12-27 belongs to the SAME Sat 26/12 -> Fri 01/01 cycle
    const onSunday = getSalonPayrollWeekRange(new Date('2026-12-27T15:00:00-03:00'), 0);
    expect(onSunday.startDateStr).toBe('2026-12-26');
    expect(onSunday.endDateStr).toBe('2027-01-01');

    // Friday 2027-01-01 at 21:00 still belongs to Sat 26/12 -> Fri 01/01
    const onFriday = getSalonPayrollWeekRange(new Date('2027-01-01T21:00:00-03:00'), 0);
    expect(onFriday.startDateStr).toBe('2026-12-26');
    expect(onFriday.endDateStr).toBe('2027-01-01');

    // Previous week offset (-1) is Sat 19/12 -> Fri 25/12
    const prevWeek = getSalonPayrollWeekRange(new Date('2026-12-27T15:00:00-03:00'), -1);
    expect(prevWeek.startDateStr).toBe('2026-12-19');
    expect(prevWeek.endDateStr).toBe('2026-12-25');
    expect(prevWeek.label).toBe('Sáb 19/12 a Sex 25/12');
  });
});
