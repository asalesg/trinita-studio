export interface CommissionSplit {
  grossCents: number;
  professionalCents: number;
  salonCents: number;
  gross: number;
  professionalShare: number;
  salonShare: number;
}

export function toCents(reais: number): number {
  if (!Number.isFinite(reais)) return 0;
  return Math.round(reais * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Splits a gross service amount between professional and salon using exact integer cents.
 * Guarantees mathematically that professionalShare + salonShare === gross on every row.
 */
export function splitCommission(grossReais: number, rate: number): CommissionSplit {
  const safeRate = Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : 0.6;
  const grossCents = toCents(grossReais);
  const professionalCents = Math.round(grossCents * safeRate);
  const salonCents = grossCents - professionalCents;

  return {
    grossCents,
    professionalCents,
    salonCents,
    gross: fromCents(grossCents),
    professionalShare: fromCents(professionalCents),
    salonShare: fromCents(salonCents),
  };
}

/**
 * Uses the frozen commissionRateApplied for already-settled appointments so future
 * contract % changes never retroactively distort past paid weeks or annual IR reports.
 * Open/unsettled appointments always use the professional's current contract rate.
 */
export function getEffectiveCommissionRate(
  app: {
    payoutStatus?: string | null;
    commissionRateApplied?: number | null;
    professional?: { commissionRate?: number | null } | null;
  },
  fallbackRate = 0.6
): number {
  if (
    app.payoutStatus === 'SETTLED' &&
    typeof app.commissionRateApplied === 'number' &&
    app.commissionRateApplied > 0 &&
    app.commissionRateApplied <= 1
  ) {
    return app.commissionRateApplied;
  }

  const liveRate = app.professional?.commissionRate;
  if (typeof liveRate === 'number' && liveRate > 0 && liveRate <= 1) {
    return liveRate;
  }

  return fallbackRate;
}
