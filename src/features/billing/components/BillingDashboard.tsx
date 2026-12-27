'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getBillingReport,
  getWeeklyClosingSummary,
  getUnsettledAppointments,
  settlePayout,
  reopenPayout,
  createProfessionalAdvance,
  deleteProfessionalAdvance,
  AdvanceItem,
  BillingSummary,
  WeeklyClosingSummary,
  ProfessionalClosingRow,
} from '@/features/billing/actions';
import { UserSession } from '@/features/auth/actions';
import { Professional } from '@prisma/client';
import {
  CreditCard,
  Clock,
  Scissors,
  Loader2,
  CheckCircle2,
  UserCircle2,
  Copy,
  Check,
  KeyRound,
  RotateCcw,
  Wallet,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Plus,
  Trash2,
  MessageCircle,
  Banknote,
} from 'lucide-react';
import {
  formatCurrency,
  formatDateTime,
  formatPercent,
  formatShortDate,
  getSpecialtyBadgeClass,
  PAYMENT_METHOD_LABELS,
  SPECIALTY_LABELS,
} from '@/lib/format';
import { fromCents, splitCommission, toCents } from '@/lib/money';
import { buildProfessionalPayoutReceiptUrl } from '@/lib/whatsapp';
import { cn } from '@/lib/utils';

interface BillingDashboardProps {
  session: UserSession;
  professionals: Professional[];
}

type PeriodType = 'daily' | 'weekly' | 'monthly';
type ClosingFilter = 'all' | 'pending' | 'paid';

interface UnsettledAppointmentItem {
  id: string;
  date: Date | string;
  clientName: string;
  pricePaid: number;
  service: { name: string };
  professional?: { commissionRate: number; name: string; pixKey: string | null };
}

const PAYMENT_OPTIONS = [
  { value: 'PIX', label: 'PIX' },
  { value: 'CASH', label: 'Dinheiro' },
  { value: 'DEBIT_CARD', label: 'Débito' },
  { value: 'CREDIT_CARD', label: 'Crédito' },
] as const;

function parseMoneyInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s/g, '').replace(',', '.');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : 0;
}

function formatBrDayChip(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

export default function BillingDashboard({ session, professionals }: BillingDashboardProps) {
  const [period, setPeriod] = useState<PeriodType>('weekly');
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [selectedProfId, setSelectedProfId] = useState<string>('all');
  const [report, setReport] = useState<BillingSummary | null>(null);
  const [closing, setClosing] = useState<WeeklyClosingSummary | null>(null);
  const [closingFilter, setClosingFilter] = useState<ClosingFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    message: string;
    receiptUrl?: string | null;
  } | null>(null);
  const [copiedPixId, setCopiedPixId] = useState<string | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [confirmReopenId, setConfirmReopenId] = useState<string | null>(null);
  const [deletingAdvanceId, setDeletingAdvanceId] = useState<string | null>(null);

  // Payout Modal States (ADMIN only)
  const [isPayoutOpen, setIsPayoutOpen] = useState(false);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutTargetProf, setPayoutTargetProf] = useState<{
    id: string;
    name: string;
    pixKey: string | null;
    phone: string | null;
    commissionRate: number;
  } | null>(null);
  const [unsettledApps, setUnsettledApps] = useState<UnsettledAppointmentItem[]>([]);
  const [unsettledAdvances, setUnsettledAdvances] = useState<AdvanceItem[]>([]);
  const [selectedAppIds, setSelectedAppIds] = useState<Record<string, boolean>>({});
  const [selectedAdvanceIds, setSelectedAdvanceIds] = useState<Record<string, boolean>>({});
  const [editedPrices, setEditedPrices] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [payoutError, setPayoutError] = useState<string | null>(null);

  // Advance / Vale Modal States (ADMIN only)
  const [isAdvanceOpen, setIsAdvanceOpen] = useState(false);
  const [advanceProfId, setAdvanceProfId] = useState<string>('');
  const [advanceAmount, setAdvanceAmount] = useState<string>('');
  const [advanceReason, setAdvanceReason] = useState<string>('');
  const [advanceBusy, setAdvanceBusy] = useState(false);
  const [advanceError, setAdvanceError] = useState<string | null>(null);

  const isAdmin = session.role === 'ADMIN';
  const selectedProf = isAdmin ? professionals.find((p) => p.id === selectedProfId) : undefined;
  const activeProfessionals = useMemo(
    () => professionals.filter((p) => p.active),
    [professionals]
  );

  const loadAllData = useCallback(
    async (selectedPeriod: PeriodType, profId: string, offset: number) => {
      setLoading(true);
      setError(null);

      const [reportRes, closingRes] = await Promise.all([
        getBillingReport(selectedPeriod, profId, offset),
        isAdmin ? getWeeklyClosingSummary(offset) : Promise.resolve(null),
      ]);

      if (reportRes.success && reportRes.data) {
        setReport(reportRes.data);
      } else {
        setError(reportRes.error || 'Erro ao carregar faturamento.');
      }

      if (closingRes && closingRes.success && closingRes.data) {
        setClosing(closingRes.data);
      }

      setLoading(false);
    },
    [isAdmin]
  );

  useEffect(() => {
    let cancelled = false;

    async function fetchInitial() {
      const [reportRes, closingRes] = await Promise.all([
        getBillingReport(period, selectedProfId, weekOffset),
        isAdmin ? getWeeklyClosingSummary(weekOffset) : Promise.resolve(null),
      ]);
      if (cancelled) return;

      if (reportRes.success && reportRes.data) {
        setReport(reportRes.data);
        setError(null);
      } else {
        setError(reportRes.error || 'Erro ao carregar faturamento.');
      }

      if (closingRes && closingRes.success && closingRes.data) {
        setClosing(closingRes.data);
      }

      setLoading(false);
    }

    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [period, selectedProfId, weekOffset, isAdmin]);

  const handleCopyPix = async (id: string, pixKey: string) => {
    try {
      await navigator.clipboard.writeText(pixKey);
      setCopiedPixId(id);
      setTimeout(() => setCopiedPixId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      // Clipboard blocked silently
    }
  };

  const handleOpenAdvanceModal = (profId?: string) => {
    if (!isAdmin) return;
    setAdvanceProfId(profId || activeProfessionals[0]?.id || professionals[0]?.id || '');
    setAdvanceAmount('');
    setAdvanceReason('');
    setAdvanceError(null);
    setIsAdvanceOpen(true);
  };

  const handleCreateAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdvanceError(null);

    const parsedAmount = parseMoneyInput(advanceAmount);
    if (!advanceProfId) {
      setAdvanceError('Selecione a profissional.');
      return;
    }
    if (parsedAmount <= 0) {
      setAdvanceError('Informe um valor válido maior que zero.');
      return;
    }

    setAdvanceBusy(true);
    const res = await createProfessionalAdvance({
      professionalId: advanceProfId,
      amount: parsedAmount,
      reason: advanceReason.trim() || undefined,
    });
    setAdvanceBusy(false);

    if (res.success) {
      const profName = professionals.find((p) => p.id === advanceProfId)?.name || 'profissional';
      setIsAdvanceOpen(false);
      setFeedback({
        message: `Vale de ${formatCurrency(parsedAmount)} lançado para ${profName}. Será descontado automaticamente no fechamento de sexta.`,
      });
      await loadAllData(period, selectedProfId, weekOffset);
    } else {
      setAdvanceError(res.error || 'Erro ao registrar vale.');
    }
  };

  const handleDeleteAdvance = async (advanceId: string) => {
    setDeletingAdvanceId(advanceId);
    const res = await deleteProfessionalAdvance(advanceId);
    setDeletingAdvanceId(null);

    if (res.success) {
      setFeedback({ message: 'Vale removido da fila de descontos.' });
      await loadAllData(period, selectedProfId, weekOffset);
    } else {
      setError(res.error || 'Não foi possível remover o vale.');
    }
  };

  const handleOpenPayoutForProfessional = async (target: {
    id: string;
    name: string;
    pixKey: string | null;
    phone: string | null;
    commissionRate: number;
  }) => {
    if (!isAdmin) return;
    setPayoutTargetProf(target);
    setPayoutLoading(true);
    setPayoutError(null);
    setPaymentMethod('PIX');
    setIsPayoutOpen(true);

    const result = await getUnsettledAppointments(target.id);
    if (result.success && result.appointments) {
      const items = result.appointments as UnsettledAppointmentItem[];
      const advItems = (result.advances ?? []) as AdvanceItem[];
      setUnsettledApps(items);
      setUnsettledAdvances(advItems);

      const prices: Record<string, string> = {};
      const checks: Record<string, boolean> = {};
      items.forEach((app) => {
        prices[app.id] = app.pricePaid.toFixed(2);
        checks[app.id] = true;
      });
      const advChecks: Record<string, boolean> = {};
      advItems.forEach((adv) => {
        advChecks[adv.id] = true;
      });
      setEditedPrices(prices);
      setSelectedAppIds(checks);
      setSelectedAdvanceIds(advChecks);
    } else {
      setPayoutError(result.error || 'Erro ao buscar atendimentos pendentes.');
      setUnsettledApps([]);
      setUnsettledAdvances([]);
    }
    setPayoutLoading(false);
  };

  const handlePriceChange = (appId: string, value: string) => {
    setEditedPrices((prev) => ({
      ...prev,
      [appId]: value,
    }));
  };

  const toggleAppSelection = (appId: string) => {
    setSelectedAppIds((prev) => ({
      ...prev,
      [appId]: !prev[appId],
    }));
  };

  const toggleAdvanceSelection = (advId: string) => {
    setSelectedAdvanceIds((prev) => ({
      ...prev,
      [advId]: !prev[advId],
    }));
  };

  const payoutTotals = useMemo(() => {
    const fallbackRate = payoutTargetProf?.commissionRate ?? 0.6;
    let grossCents = 0;
    let commissionCents = 0;
    let salonCents = 0;
    let selectedCount = 0;

    unsettledApps.forEach((app) => {
      if (!selectedAppIds[app.id]) return;
      selectedCount += 1;
      const price = parseMoneyInput(editedPrices[app.id] || '0');
      const itemRate = app.professional?.commissionRate ?? fallbackRate;
      const split = splitCommission(price, itemRate);
      grossCents += split.grossCents;
      commissionCents += split.professionalCents;
      salonCents += split.salonCents;
    });

    let advancesCents = 0;
    let selectedAdvancesCount = 0;
    unsettledAdvances.forEach((adv) => {
      if (!selectedAdvanceIds[adv.id]) return;
      selectedAdvancesCount += 1;
      advancesCents += toCents(adv.amount);
    });

    const netCents = commissionCents - advancesCents;

    return {
      grossTotal: fromCents(grossCents),
      commissionTotal: fromCents(commissionCents),
      salonTotal: fromCents(salonCents),
      advancesTotal: fromCents(advancesCents),
      netToPay: fromCents(netCents),
      selectedCount,
      selectedAdvancesCount,
    };
  }, [
    unsettledApps,
    unsettledAdvances,
    selectedAppIds,
    selectedAdvanceIds,
    editedPrices,
    payoutTargetProf,
  ]);

  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutError(null);

    const chosenApps = unsettledApps.filter((app) => selectedAppIds[app.id]);
    if (chosenApps.length === 0) {
      setPayoutError('Marque ao menos um atendimento para confirmar o pagamento.');
      return;
    }

    const settlements = chosenApps.map((app) => ({
      id: app.id,
      pricePaid: parseMoneyInput(editedPrices[app.id] || '0'),
    }));

    if (settlements.some((s) => s.pricePaid <= 0)) {
      setPayoutError('Todos os atendimentos selecionados devem ter um valor maior que zero.');
      return;
    }

    const chosenAdvanceIds = unsettledAdvances
      .filter((adv) => selectedAdvanceIds[adv.id])
      .map((adv) => adv.id);

    setPayoutLoading(true);
    const result = await settlePayout(settlements, paymentMethod, chosenAdvanceIds);
    setPayoutLoading(false);

    if (result.success) {
      const paidName = payoutTargetProf?.name ?? 'profissional';
      const paidNetAmount = formatCurrency(payoutTotals.netToPay);
      const methodLabel = PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod;
      const receiptUrl = payoutTargetProf
        ? buildProfessionalPayoutReceiptUrl({
            professionalName: payoutTargetProf.name,
            professionalPhone: payoutTargetProf.phone,
            weekLabel: closing?.weekLabel || report?.weekLabel || 'Semana atual',
            servicesCount: chosenApps.length,
            commissionTotal: payoutTotals.commissionTotal,
            advancesDeducted: payoutTotals.advancesTotal,
            netPaid: payoutTotals.netToPay,
            paymentMethod,
          })
        : null;

      setIsPayoutOpen(false);
      setFeedback({
        message: `Pagamento líquido de ${paidNetAmount} para ${paidName} (${chosenApps.length} ${chosenApps.length === 1 ? 'atendimento' : 'atendimentos'}${chosenAdvanceIds.length > 0 ? ` · ${chosenAdvanceIds.length} vale(s) descontado(s)` : ''}) marcado como PAGO via ${methodLabel}.`,
        receiptUrl,
      });
      await loadAllData(period, selectedProfId, weekOffset);
    } else {
      setPayoutError(result.error || 'Erro ao registrar pagamento.');
    }
  };

  const handleReopenPayout = async (appointmentId: string) => {
    setReopeningId(appointmentId);
    const res = await reopenPayout(appointmentId);
    setReopeningId(null);
    setConfirmReopenId(null);

    if (res.success) {
      setFeedback({ message: 'Repasse reaberto e movido de volta para “A pagar”.' });
      await loadAllData(period, selectedProfId, weekOffset);
    } else {
      setError(res.error || 'Não foi possível reabrir o repasse.');
    }
  };

  const filteredClosingRows: ProfessionalClosingRow[] = useMemo(() => {
    if (!closing) return [];
    return closing.rows.filter((row) => {
      if (closingFilter === 'pending') return row.unsettledCount > 0;
      if (closingFilter === 'paid') {
        return row.unsettledCount === 0 && row.settledThisWeekCount > 0;
      }
      return true;
    });
  }, [closing, closingFilter]);

  const paidRowsCount = useMemo(
    () =>
      closing
        ? closing.rows.filter((r) => r.unsettledCount === 0 && r.settledThisWeekCount > 0).length
        : 0,
    [closing]
  );

  const clientPaymentEntries = useMemo(() => {
    if (!isAdmin) return [];
    const totals = period === 'weekly' && closing ? closing.clientPaymentTotals : report?.clientPaymentTotals;
    if (!totals) return [];
    const orderedKeys = ['PIX', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'UNSPECIFIED'];
    return orderedKeys
      .filter((k) => (totals[k] ?? 0) > 0)
      .map((k) => ({
        key: k,
        label: k === 'UNSPECIFIED' ? 'Não informado' : PAYMENT_METHOD_LABELS[k] || k,
        amount: totals[k] ?? 0,
      }));
  }, [isAdmin, period, closing, report]);

  const activeWeekLabel = closing?.weekLabel ?? report?.weekLabel ?? null;

  return (
    <div className="space-y-6">
      {/* HEADER & FILTERS */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
            {isAdmin ? 'Financeiro & Fechamento Semanal' : 'Meus Repasses'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Ciclo oficial Sábado a Sexta: confira o caixa, desconte vales e feche os repasses da equipe sem risco de pagar duas vezes.'
              : `Acompanhe seus ganhos acumulados na semana e os valores já pagos, ${session.name}.`}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {isAdmin && (
            <Select
              value={selectedProfId}
              onValueChange={(val) => setSelectedProfId(val || 'all')}
            >
              <SelectTrigger className="w-full sm:w-60 bg-card">
                <SelectValue placeholder="Filtrar extrato por profissional">
                  {(value) => {
                    if (value === 'all') return 'Extrato: Todas';
                    const p = professionals.find((item) => item.id === value);
                    return p
                      ? `${p.name} · ${formatPercent(p.commissionRate)}`
                      : 'Filtrar profissional';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Extrato: Todas as Profissionais</SelectItem>
                {professionals.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({SPECIALTY_LABELS[p.type] || p.type} ·{' '}
                    {formatPercent(p.commissionRate)}
                    {!p.active ? ' · Arquivada' : ''})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {isAdmin && selectedProfId !== 'all' && selectedProf && (
            <Link
              href={`/dashboard/team/${selectedProfId}`}
              className="inline-flex items-center justify-center h-9 px-3.5 rounded-full border border-border bg-card hover:bg-secondary text-xs font-medium text-foreground transition-colors"
            >
              <UserCircle2 className="h-3.5 w-3.5 mr-1.5 text-primary" aria-hidden="true" />
              Perfil &amp; %
            </Link>
          )}

          <Tabs
            value={period}
            onValueChange={(val) => {
              setPeriod(val as PeriodType);
              if (val === 'weekly') setWeekOffset(0);
            }}
            className="w-full sm:w-auto"
          >
            <TabsList className="bg-secondary/80 border border-border rounded-full p-1 grid grid-cols-3 sm:flex">
              <TabsTrigger value="daily" className="rounded-full text-xs px-3.5">
                Hoje
              </TabsTrigger>
              <TabsTrigger value="weekly" className="rounded-full text-xs px-3.5">
                Semana (Sáb–Sex)
              </TabsTrigger>
              <TabsTrigger value="monthly" className="rounded-full text-xs px-3.5">
                Mês
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* WEEK NAVIGATOR (SAT -> FRI) */}
      {(period === 'weekly' || isAdmin) && activeWeekLabel && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-foreground">Ciclo da Folha:</span>
            <span className="px-2.5 py-0.5 rounded-full bg-accent text-accent-foreground font-semibold tabular-nums text-xs">
              {activeWeekLabel}
            </span>
            {weekOffset === 0 && (
              <span className="text-[11px] text-muted-foreground hidden sm:inline">
                (Semana atual)
              </span>
            )}
          </div>

          <div className="inline-flex items-center rounded-full border border-border bg-background p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setWeekOffset((prev) => prev - 1)}
              aria-label="Semana anterior"
              className="h-7 rounded-full px-2.5 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-0.5" aria-hidden="true" />
              Anterior
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={weekOffset === 0}
              onClick={() => setWeekOffset(0)}
              className="h-7 rounded-full px-2.5 text-xs font-semibold"
            >
              Atual
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={weekOffset >= 0}
              onClick={() => setWeekOffset((prev) => Math.min(0, prev + 1))}
              aria-label="Próxima semana"
              className="h-7 rounded-full px-2.5 text-xs"
            >
              Próxima
              <ChevronRight className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* FEEDBACK BANNER (with 1-click WhatsApp receipt right after settling) */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border bg-confirmed-bg border-confirmed-border text-confirmed-fg text-sm"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {feedback.message}
          </span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {feedback.receiptUrl && (
              <a
                href={feedback.receiptUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center h-8 px-3.5 rounded-full text-xs font-semibold bg-whatsapp-bg hover:bg-whatsapp-hover text-whatsapp-fg transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                Enviar Recibo no WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline underline-offset-4 shrink-0"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="p-4 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-sm"
        >
          {error}
        </div>
      )}

      {/* ADMIN UNCONFIRMED-WEEK ALERT */}
      {isAdmin && closing && closing.unconfirmedWeekCount > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-pending-border bg-pending-bg/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="h-4 w-4 text-pending-fg shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-pending-fg">
                Atenção antes de fechar a semana: há {closing.unconfirmedWeekCount}{' '}
                {closing.unconfirmedWeekCount === 1
                  ? 'atendimento pendente'
                  : 'atendimentos pendentes'}{' '}
                em {closing.weekLabel}.
              </p>
              <p className="text-xs text-muted-foreground">
                Atendimentos ainda não confirmados na Agenda não entram no cálculo de pagamento.
                Clique no dia abaixo para abrir e usar <strong>Fechar o Dia</strong>:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
            {closing.unconfirmedWeekDates.map((d) => (
              <Link
                key={d}
                href={`/dashboard?date=${d}`}
                className="inline-flex items-center px-3 py-1 rounded-full bg-card border border-pending-border text-xs font-semibold text-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors tabular-nums"
              >
                Dia {formatBrDayChip(d)} →
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* PROFESSIONAL LIVE WEEKLY ACCUMULATOR (ZERO %, ZERO GROSS, ZERO SALON SHARE) */}
      {!isAdmin && report && !loading && (
        <section
          aria-label="Meu Acumulado da Semana"
          className="rounded-2xl border border-primary/25 bg-accent/30 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
                {period === 'weekly' && report.weekLabel
                  ? `Meu Acumulado da Semana (${report.weekLabel})`
                  : period === 'daily'
                    ? 'Meu Acumulado de Hoje'
                    : 'Meu Acumulado do Mês'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Acompanhe o valor líquido previsto para o seu repasse de sexta-feira.
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium text-muted-foreground">
                Líquido a receber
              </div>
              <div className="text-2xl font-bold tabular-nums text-primary">
                {formatCurrency(report.netPayoutPendingTotal)}
              </div>
            </div>
          </div>

          {report.unsettledAdvances.length > 0 && (
            <div className="pt-3 border-t border-primary/15 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Repasses em aberto</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {formatCurrency(report.payoutPendingTotal)}
                </span>
              </div>
              {report.unsettledAdvances.map((adv) => (
                <div
                  key={adv.id}
                  className="flex items-center justify-between text-pending-fg"
                >
                  <span>
                    Vale/adiantamento ({formatShortDate(adv.date)}
                    {adv.reason ? ` · ${adv.reason}` : ''})
                  </span>
                  <span className="font-semibold tabular-nums">
                    −{formatCurrency(adv.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* STRUCTURED KPI STRIP */}
      <section aria-label="Resumo financeiro">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 rounded-2xl border border-border bg-card divide-y md:divide-y-0 md:divide-x divide-border">
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-6 h-28 animate-pulse bg-muted/30" />
            ))}
          </div>
        ) : report ? (
          <div className="grid grid-cols-1 md:grid-cols-3 rounded-2xl border border-border bg-card divide-y md:divide-y-0 md:divide-x divide-border">
            <div className="p-5 sm:p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin ? 'Faturamento Bruto Realizado' : 'Total dos Meus Repasses'}
              </p>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {formatCurrency(isAdmin ? report.grossTotal : report.professionalTotal)}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? 'Considera apenas atendimentos confirmados no período.'
                  : 'Soma dos seus atendimentos realizados no período.'}
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin
                  ? selectedProf
                    ? `Parte do Salão (${formatPercent(1 - selectedProf.commissionRate)})`
                    : 'Parte Líquida do Salão'
                  : 'A Receber (Líquido)'}
              </p>
              <p
                className={cn(
                  'text-3xl font-bold tracking-tight tabular-nums',
                  isAdmin ? 'text-primary' : 'text-pending-fg'
                )}
              >
                {formatCurrency(isAdmin ? report.salonTotal : report.netPayoutPendingTotal)}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? 'Receita líquida do estúdio descontados os repasses.'
                  : report.unsettledAdvancesTotal > 0
                    ? `Já descontando ${formatCurrency(report.unsettledAdvancesTotal)} em vales.`
                    : 'Atendimentos realizados aguardando fechamento de sexta.'}
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin
                  ? selectedProf
                    ? `Líquido a Pagar (${formatPercent(selectedProf.commissionRate)})`
                    : 'Total Líquido a Pagar'
                  : 'Já Recebido'}
              </p>
              <p
                className={cn(
                  'text-3xl font-bold tracking-tight tabular-nums',
                  isAdmin
                    ? (selectedProfId === 'all' && closing
                        ? closing.totalPendingToPay
                        : report.netPayoutPendingTotal) > 0
                      ? 'text-pending-fg'
                      : 'text-confirmed-fg'
                    : 'text-confirmed-fg'
                )}
              >
                {formatCurrency(
                  isAdmin
                    ? selectedProfId === 'all' && closing
                      ? closing.totalPendingToPay
                      : report.netPayoutPendingTotal
                    : report.settledNetTotal
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? closing && selectedProfId === 'all'
                    ? closing.totalPendingProfessionals > 0
                      ? `${closing.totalPendingProfessionals} ${closing.totalPendingProfessionals === 1 ? 'profissional aguardando' : 'profissionais aguardando'}${closing.totalPendingAdvances > 0 ? ` · −${formatCurrency(closing.totalPendingAdvances)} vales` : ''}.`
                      : 'Todos os repasses estão pagos.'
                    : `Saldo líquido pendente para ${selectedProf?.name}.`
                  : 'Valores já liquidados pelo estúdio no período.'}
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* ADMIN: CAIXA POR FORMA DE PAGAMENTO */}
      {isAdmin && clientPaymentEntries.length > 0 && (
        <section
          aria-label="Caixa por forma de pagamento"
          className="rounded-2xl border border-border bg-card px-5 py-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <Banknote className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Caixa Recebido das Clientes ({period === 'weekly' && activeWeekLabel ? activeWeekLabel : period === 'daily' ? 'Hoje' : 'Mês'})
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {clientPaymentEntries.map((item) => (
              <div
                key={item.key}
                className="px-3.5 py-2.5 rounded-xl bg-secondary/45 border border-border/80 flex items-center justify-between gap-2"
              >
                <span className="text-xs text-muted-foreground">{item.label}</span>
                <span className="text-sm font-bold tabular-nums text-foreground">
                  {formatCurrency(item.amount)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ADMIN HERO: FRIDAY WEEKLY CLOSING BOARD */}
      {isAdmin && closing && (
        <section
          aria-label="Fechamento da Semana — Pagamento de Sexta"
          className="rounded-2xl border border-border bg-card overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
                  Folha de Sexta · {closing.weekLabel}
                </h2>
                {closing.totalPendingProfessionals > 0 ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pending-bg text-pending-fg border border-pending-border tabular-nums">
                    {closing.totalPendingProfessionals} a pagar ·{' '}
                    {formatCurrency(closing.totalPendingToPay)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-confirmed-bg text-confirmed-fg border border-confirmed-border">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Semana 100% quitada
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Lance vales durante a semana e na sexta clique em{' '}
                <strong>Fechar &amp; Pagar</strong> para conferir, copiar o PIX, marcar como pago e
                enviar o recibo no WhatsApp.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleOpenAdvanceModal()}
                className="rounded-full h-8 px-3 text-xs font-medium border-primary/30 hover:bg-accent/50"
              >
                <Plus className="h-3.5 w-3.5 mr-1 text-primary" aria-hidden="true" />
                Lançar Vale
              </Button>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { value: 'all', label: `Todas (${closing.rows.length})` },
                    {
                      value: 'pending',
                      label: `A pagar (${closing.totalPendingProfessionals})`,
                    },
                    { value: 'paid', label: `Pagas (${paidRowsCount})` },
                  ] as { value: ClosingFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setClosingFilter(tab.value)}
                    aria-pressed={closingFilter === tab.value}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-medium border transition-colors',
                      closingFilter === tab.value
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredClosingRows.length === 0 ? (
            <div className="py-10 px-6 text-center text-sm text-muted-foreground">
              {closingFilter === 'pending'
                ? 'Nenhum repasse pendente neste ciclo — todas as profissionais já foram pagas!'
                : 'Nenhuma profissional encontrada neste filtro.'}
            </div>
          ) : (
            <div className="divide-y divide-border/80">
              {filteredClosingRows.map((row) => {
                const hasPending = row.unsettledCount > 0;
                const hasPaidWeek = row.settledThisWeekCount > 0;
                const dateRangeLabel =
                  row.oldestUnsettledDate && row.newestUnsettledDate
                    ? formatShortDate(row.oldestUnsettledDate) ===
                      formatShortDate(row.newestUnsettledDate)
                      ? formatShortDate(row.oldestUnsettledDate)
                      : `${formatShortDate(row.oldestUnsettledDate)} a ${formatShortDate(row.newestUnsettledDate)}`
                    : null;

                const receiptUrl = hasPaidWeek
                  ? buildProfessionalPayoutReceiptUrl({
                      professionalName: row.name,
                      professionalPhone: row.phone,
                      weekLabel: closing.weekLabel,
                      servicesCount: row.settledThisWeekCount,
                      commissionTotal: row.settledThisWeekCommission,
                      advancesDeducted: row.settledThisWeekAdvances,
                      netPaid: row.settledThisWeekNet,
                      paymentMethod: row.lastPaymentMethod,
                    })
                  : null;

                return (
                  <div
                    key={row.professionalId}
                    className={cn(
                      'px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors',
                      hasPending ? 'bg-card' : 'bg-secondary/20'
                    )}
                  >
                    {/* Left: Professional identity + % + PIX + Open Advances */}
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/dashboard/team/${row.professionalId}`}
                          className="font-semibold text-sm sm:text-base text-foreground hover:text-primary transition-colors"
                        >
                          {row.name}
                        </Link>
                        <span
                          className={cn(
                            'text-[11px] px-2 py-0.5 rounded-full font-medium border',
                            getSpecialtyBadgeClass(row.type)
                          )}
                        >
                          {SPECIALTY_LABELS[row.type]}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold tabular-nums">
                          {formatPercent(row.commissionRate)}
                        </span>
                        {!row.active && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-pending-bg text-pending-fg font-medium">
                            Arquivada
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {hasPending ? (
                          <span className="tabular-nums">
                            <strong className="text-foreground">{row.unsettledCount}</strong>{' '}
                            {row.unsettledCount === 1 ? 'atendimento' : 'atendimentos'}
                            {dateRangeLabel ? ` (${dateRangeLabel})` : ''} · Bruto:{' '}
                            {formatCurrency(row.unsettledGross)} · Salão:{' '}
                            {formatCurrency(row.unsettledSalon)} · Repasse:{' '}
                            <strong className="text-foreground">
                              {formatCurrency(row.unsettledCommission)}
                            </strong>
                          </span>
                        ) : hasPaidWeek ? (
                          <span className="tabular-nums">
                            {row.settledThisWeekCount}{' '}
                            {row.settledThisWeekCount === 1
                              ? 'atendimento quitado'
                              : 'atendimentos quitados'}
                            {row.settledThisWeekAdvances > 0
                              ? ` · Vales descontados: −${formatCurrency(row.settledThisWeekAdvances)}`
                              : ''}
                          </span>
                        ) : (
                          <span>Sem atendimentos realizados em aberto</span>
                        )}

                        {row.pixKey ? (
                          <button
                            type="button"
                            onClick={() => handleCopyPix(row.professionalId, row.pixKey!)}
                            className="inline-flex items-center gap-1 text-primary hover:underline underline-offset-4 font-medium"
                          >
                            {copiedPixId === row.professionalId ? (
                              <>
                                <Check className="h-3 w-3 text-confirmed-fg" aria-hidden="true" />
                                PIX copiado
                              </>
                            ) : (
                              <>
                                <KeyRound className="h-3 w-3" aria-hidden="true" />
                                Copiar PIX: {row.pixKey}
                              </>
                            )}
                          </button>
                        ) : (
                          <Link
                            href={`/dashboard/team/${row.professionalId}`}
                            className="text-muted-foreground/80 hover:text-primary underline underline-offset-4"
                          >
                            Cadastrar chave PIX
                          </Link>
                        )}
                      </div>

                      {/* Open Advances / Vales badges */}
                      {row.unsettledAdvances.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {row.unsettledAdvances.map((adv) => (
                            <span
                              key={adv.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] bg-pending-bg text-pending-fg border border-pending-border tabular-nums"
                            >
                              <span>
                                Vale −{formatCurrency(adv.amount)}
                                {adv.reason ? ` (${adv.reason})` : ''}
                              </span>
                              <button
                                type="button"
                                disabled={deletingAdvanceId === adv.id}
                                onClick={() => handleDeleteAdvance(adv.id)}
                                aria-label={`Remover vale de ${formatCurrency(adv.amount)}`}
                                className="hover:text-destructive transition-colors"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Right: Amount + Clear Status + Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
                      {hasPending ? (
                        <>
                          <div className="text-left lg:text-right mr-1">
                            <div className="text-[11px] font-medium text-pending-fg uppercase tracking-wide">
                              {row.unsettledAdvancesTotal > 0 ? 'Líquido a pagar' : 'A pagar'}
                            </div>
                            <div className="text-lg font-bold tabular-nums text-foreground leading-tight">
                              {formatCurrency(row.netToPay)}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenAdvanceModal(row.professionalId)}
                            className="rounded-full h-9 px-3 text-xs font-medium"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                            Vale
                          </Button>
                          <Button
                            type="button"
                            onClick={() =>
                              handleOpenPayoutForProfessional({
                                id: row.professionalId,
                                name: row.name,
                                pixKey: row.pixKey,
                                phone: row.phone,
                                commissionRate: row.commissionRate,
                              })
                            }
                            className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 text-xs font-semibold"
                          >
                            <CreditCard className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                            Fechar &amp; Pagar
                          </Button>
                        </>
                      ) : hasPaidWeek ? (
                        <div className="flex flex-wrap items-center gap-2.5">
                          <div className="text-left lg:text-right">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-confirmed-bg text-confirmed-fg border border-confirmed-border tabular-nums">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Pago · {formatCurrency(row.settledThisWeekNet)}
                              {row.lastPaymentMethod
                                ? ` (${PAYMENT_METHOD_LABELS[row.lastPaymentMethod] || row.lastPaymentMethod})`
                                : ''}
                            </span>
                            {row.lastPaidAt && (
                              <div className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                                Quitado em {formatShortDate(row.lastPaidAt)}
                              </div>
                            )}
                          </div>
                          {receiptUrl && (
                            <a
                              href={receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center h-8 px-3 rounded-full text-xs font-semibold bg-whatsapp-bg hover:bg-whatsapp-hover text-whatsapp-fg transition-colors"
                            >
                              <MessageCircle className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                              Recibo WhatsApp
                            </a>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenAdvanceModal(row.professionalId)}
                            className="rounded-full h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                          >
                            + Vale
                          </Button>
                          <span className="text-xs px-3 py-1 rounded-full bg-secondary text-muted-foreground font-medium">
                            Sem saldo
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TRANSACTIONS TABLE */}
      <section className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Histórico de Atendimentos Realizados
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Apenas serviços confirmados na agenda entram neste extrato.
            </p>
          </div>
          {report && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {report.records.length}{' '}
              {report.records.length === 1 ? 'atendimento' : 'atendimentos'}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center h-44 text-sm text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
              Carregando histórico…
            </div>
          ) : !report || report.records.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 px-6 text-center text-muted-foreground">
              <Clock className="h-7 w-7 mb-2 opacity-60" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                Nenhum atendimento realizado neste período
              </p>
              <p className="text-xs mt-1">
                Confirme atendimentos na Agenda ou navegue para outra semana ou mês.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-secondary/50">
                <TableRow className="border-b border-border hover:bg-transparent">
                  <TableHead className="text-xs font-semibold text-muted-foreground py-3">
                    Data &amp; Hora
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">
                    Cliente
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">
                    Serviço
                  </TableHead>
                  {isAdmin && (
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Profissional &amp; %
                    </TableHead>
                  )}
                  {isAdmin && (
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                      Valor Bruto
                    </TableHead>
                  )}
                  <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                    {isAdmin ? 'Repasse Profissional' : 'Meu Repasse'}
                  </TableHead>
                  {isAdmin && (
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                      Parte Salão
                    </TableHead>
                  )}
                  <TableHead className="text-xs font-semibold text-muted-foreground text-center">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.records.map((rec) => {
                  const profInfo = professionals.find((p) => p.id === rec.professionalId);
                  return (
                    <TableRow key={rec.id} className="border-b border-border/70">
                      <TableCell className="py-3.5 text-xs sm:text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatDateTime(rec.date)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-xs sm:text-sm text-foreground">
                          {rec.clientName}
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {rec.clientPhone}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs sm:text-sm text-foreground">
                        <div className="inline-flex items-center gap-1.5">
                          <Scissors className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          <span>{rec.serviceName}</span>
                        </div>
                        {isAdmin && rec.clientPaymentMethod && (
                          <div className="text-[10px] text-muted-foreground mt-0.5">
                            Cliente pagou: {PAYMENT_METHOD_LABELS[rec.clientPaymentMethod] || rec.clientPaymentMethod}
                          </div>
                        )}
                      </TableCell>
                      {isAdmin && (
                        <TableCell className="text-xs sm:text-sm font-medium text-foreground">
                          <div className="flex items-center gap-1.5">
                            <span>{rec.professionalName}</span>
                            {rec.commissionRate !== null && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground tabular-nums font-semibold">
                                {formatPercent(rec.commissionRate)}
                              </span>
                            )}
                          </div>
                        </TableCell>
                      )}
                      {isAdmin && (
                        <TableCell className="text-right tabular-nums text-xs sm:text-sm text-foreground">
                          {formatCurrency(rec.grossPrice ?? 0)}
                        </TableCell>
                      )}
                      <TableCell className="text-right tabular-nums text-xs sm:text-sm font-semibold text-confirmed-fg">
                        {formatCurrency(rec.professionalShare)}
                      </TableCell>
                      {isAdmin && (
                        <TableCell className="text-right tabular-nums text-xs sm:text-sm text-muted-foreground">
                          {formatCurrency(rec.salonShare ?? 0)}
                        </TableCell>
                      )}
                      <TableCell className="text-center">
                        {rec.payoutStatus === 'SETTLED' ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-confirmed-bg text-confirmed-fg border border-confirmed-border">
                              Pago · {PAYMENT_METHOD_LABELS[rec.paymentMethod || ''] || rec.paymentMethod}
                            </span>
                            {isAdmin &&
                              (confirmReopenId === rec.id ? (
                                <span className="inline-flex items-center gap-1.5 text-[10px]">
                                  <button
                                    type="button"
                                    disabled={reopeningId === rec.id}
                                    onClick={() => handleReopenPayout(rec.id)}
                                    className="font-semibold text-destructive hover:underline"
                                  >
                                    {reopeningId === rec.id ? 'Reabrindo…' : 'Confirmar'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmReopenId(null)}
                                    className="text-muted-foreground hover:text-foreground"
                                  >
                                    Cancelar
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmReopenId(rec.id)}
                                  className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                                  title="Desfazer pagamento marcado por engano"
                                >
                                  <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                                  Desfazer
                                </button>
                              ))}
                          </div>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenPayoutForProfessional({
                                id: rec.professionalId,
                                name: rec.professionalName,
                                pixKey: profInfo?.pixKey ?? null,
                                phone: profInfo?.phone ?? null,
                                commissionRate:
                                  rec.commissionRate ?? profInfo?.commissionRate ?? 0.6,
                              })
                            }
                            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-pending-bg text-pending-fg border border-pending-border hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors cursor-pointer"
                            title={`Abrir fechamento semanal de ${rec.professionalName}`}
                          >
                            A pagar →
                          </button>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pending-bg text-pending-fg border border-pending-border">
                            A receber
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </section>

      {/* ADVANCE / VALE MODAL (ADMIN ONLY) */}
      {isAdmin && (
        <Dialog open={isAdvanceOpen} onOpenChange={setIsAdvanceOpen}>
          <DialogContent className="sm:max-w-md rounded-2xl bg-card border-border text-card-foreground">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl font-semibold">
                Lançar Vale / Adiantamento
              </DialogTitle>
              <DialogDescription>
                Registre um adiantamento em dinheiro, PIX ou produto. Ele será descontado
                automaticamente no fechamento de sexta.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateAdvance} className="space-y-4 pt-1">
              {advanceError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                >
                  {advanceError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="advance-prof">Profissional</Label>
                <Select
                  value={advanceProfId}
                  onValueChange={(val) => setAdvanceProfId(val || '')}
                >
                  <SelectTrigger id="advance-prof" className="w-full bg-background">
                    <SelectValue placeholder="Selecione a profissional">
                      {(value) => {
                        const p = professionals.find((item) => item.id === value);
                        return p
                          ? `${p.name} (${SPECIALTY_LABELS[p.type] || p.type})`
                          : 'Selecione a profissional';
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {activeProfessionals.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({SPECIALTY_LABELS[p.type] || p.type})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="advance-amount">Valor (R$)</Label>
                <Input
                  id="advance-amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex: 50,00"
                  value={advanceAmount}
                  onChange={(e) => setAdvanceAmount(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="advance-reason">Motivo (opcional)</Label>
                <Input
                  id="advance-reason"
                  type="text"
                  placeholder="Ex: Adiantamento quarta, produto, almoço…"
                  value={advanceReason}
                  onChange={(e) => setAdvanceReason(e.target.value)}
                />
              </div>

              <DialogFooter className="pt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAdvanceOpen(false)}
                  className="rounded-full"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={advanceBusy}
                  className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {advanceBusy ? 'Salvando…' : 'Registrar Vale'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* WEEKLY CLOSURE / PAYOUT MODAL (ADMIN ONLY) */}
      {isAdmin && (
        <Dialog open={isPayoutOpen} onOpenChange={setIsPayoutOpen}>
          <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl font-semibold">
                Fechamento Semanal — {payoutTargetProf?.name}
              </DialogTitle>
              <DialogDescription>
                Confira os atendimentos em aberto (repasse atual:{' '}
                <strong className="text-foreground tabular-nums">
                  {formatPercent(payoutTargetProf?.commissionRate ?? 0.6)}
                </strong>
                ). Ao confirmar, os itens mudam para <strong>Pago</strong> com a taxa congelada no
                histórico.
              </DialogDescription>
            </DialogHeader>

            {/* Quick PIX Bar inside Modal */}
            {payoutTargetProf?.pixKey && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-accent/50 border border-primary/25 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                  <span className="text-muted-foreground">Chave PIX:</span>
                  <strong className="text-foreground truncate">{payoutTargetProf.pixKey}</strong>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopyPix('modal-pix', payoutTargetProf.pixKey!)}
                  className="h-7 rounded-full text-xs px-3"
                >
                  {copiedPixId === 'modal-pix' ? (
                    <>
                      <Check className="h-3 w-3 mr-1 text-confirmed-fg" aria-hidden="true" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 mr-1" aria-hidden="true" />
                      Copiar PIX
                    </>
                  )}
                </Button>
              </div>
            )}

            {payoutLoading ? (
              <div className="flex items-center justify-center h-40 text-sm text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                Carregando atendimentos em aberto…
              </div>
            ) : unsettledApps.length === 0 ? (
              <div className="text-center py-8 space-y-3 text-muted-foreground">
                <CheckCircle2 className="h-8 w-8 mx-auto text-confirmed-fg" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">
                  Tudo quitado! Não há atendimentos pendentes para {payoutTargetProf?.name}.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsPayoutOpen(false)}
                  className="rounded-full"
                >
                  Fechar
                </Button>
              </div>
            ) : (
              <form onSubmit={handleConfirmPayout} className="space-y-5 pt-1">
                {payoutError && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                  >
                    {payoutError}
                  </div>
                )}

                <div className="rounded-xl border border-border overflow-hidden max-h-60 overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-secondary/60 sticky top-0 z-10">
                      <TableRow className="border-b border-border hover:bg-transparent">
                        <TableHead className="w-10 text-center text-xs py-2.5">Pagar</TableHead>
                        <TableHead className="text-xs py-2.5">Cliente &amp; Serviço</TableHead>
                        <TableHead className="text-xs">Data</TableHead>
                        <TableHead className="text-right text-xs w-36">Valor Bruto</TableHead>
                        <TableHead className="text-right text-xs w-32">
                          Repasse ({formatPercent(payoutTargetProf?.commissionRate ?? 0.6)})
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {unsettledApps.map((app) => {
                        const checked = Boolean(selectedAppIds[app.id]);
                        const currentPrice = editedPrices[app.id] || '0';
                        const currentPriceVal = parseMoneyInput(currentPrice);
                        const itemRate =
                          app.professional?.commissionRate ??
                          payoutTargetProf?.commissionRate ??
                          0.6;
                        const split = splitCommission(currentPriceVal, itemRate);

                        return (
                          <TableRow
                            key={app.id}
                            className={cn(
                              'border-b border-border/70',
                              !checked && 'opacity-45'
                            )}
                          >
                            <TableCell className="text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleAppSelection(app.id)}
                                aria-label={`Incluir atendimento de ${app.clientName} no fechamento`}
                                className="h-4 w-4 accent-primary cursor-pointer"
                              />
                            </TableCell>
                            <TableCell className="py-2.5">
                              <div className="text-xs font-semibold text-foreground">
                                {app.clientName}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {app.service.name}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground tabular-nums">
                              {formatShortDate(app.date)}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center gap-1.5 justify-end">
                                <span className="text-xs text-muted-foreground">R$</span>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  disabled={!checked}
                                  aria-label={`Valor bruto de ${app.clientName}`}
                                  value={currentPrice}
                                  onChange={(e) => handlePriceChange(app.id, e.target.value)}
                                  className="text-right w-24 h-8 text-xs tabular-nums"
                                />
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs font-semibold text-confirmed-fg">
                              {formatCurrency(split.professionalShare)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Open Advances to Deduct */}
                {unsettledAdvances.length > 0 && (
                  <div className="rounded-xl border border-pending-border bg-pending-bg/50 p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-pending-fg">
                      Vales / Adiantamentos em aberto para descontar
                    </div>
                    <div className="space-y-1.5">
                      {unsettledAdvances.map((adv) => {
                        const checked = Boolean(selectedAdvanceIds[adv.id]);
                        return (
                          <label
                            key={adv.id}
                            className="flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="flex items-center gap-2 text-foreground">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleAdvanceSelection(adv.id)}
                                className="h-4 w-4 accent-primary cursor-pointer"
                              />
                              <span>
                                {formatShortDate(adv.date)}
                                {adv.reason ? ` · ${adv.reason}` : ' · Adiantamento'}
                              </span>
                            </span>
                            <span className="font-semibold tabular-nums text-pending-fg">
                              −{formatCurrency(adv.amount)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live Totals Summary */}
                <div className="p-4 rounded-xl bg-secondary/60 border border-border grid grid-cols-2 sm:grid-cols-4 gap-3 items-center">
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      Bruto ({payoutTotals.selectedCount}/{unsettledApps.length})
                    </div>
                    <div className="text-sm font-semibold tabular-nums text-foreground mt-0.5">
                      {formatCurrency(payoutTotals.grossTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Parte do Salão</div>
                    <div className="text-sm font-semibold tabular-nums text-muted-foreground mt-0.5">
                      {formatCurrency(payoutTotals.salonTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">
                      Repasse {payoutTotals.advancesTotal > 0 ? '− Vales' : ''}
                    </div>
                    <div className="text-sm font-semibold tabular-nums text-foreground mt-0.5">
                      {formatCurrency(payoutTotals.commissionTotal)}
                      {payoutTotals.advancesTotal > 0
                        ? ` − ${formatCurrency(payoutTotals.advancesTotal)}`
                        : ''}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-[11px] font-medium text-primary">Líquido a Pagar</div>
                    <div className="text-xl font-bold tabular-nums text-primary mt-0.5">
                      {formatCurrency(payoutTotals.netToPay)}
                    </div>
                  </div>
                </div>

                {/* 1-Click Payment Method Buttons */}
                <div className="space-y-2">
                  <span className="text-xs font-medium text-foreground block">
                    Como o pagamento foi feito?
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Forma de pagamento do repasse"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                  >
                    {PAYMENT_OPTIONS.map((opt) => {
                      const active = paymentMethod === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setPaymentMethod(opt.value)}
                          className={cn(
                            'px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors text-center',
                            active
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-secondary/60'
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <DialogFooter className="pt-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsPayoutOpen(false)}
                    className="rounded-full"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={payoutLoading || payoutTotals.selectedCount === 0}
                    className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-5"
                  >
                    {payoutLoading
                      ? 'Confirmando…'
                      : `Marcar como Pago (${formatCurrency(payoutTotals.netToPay)})`}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
