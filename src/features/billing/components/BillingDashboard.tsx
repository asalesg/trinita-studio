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
import {
  getBillingReport,
  getWeeklyClosingSummary,
  getUnsettledAppointments,
  settlePayout,
  reopenPayout,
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

export default function BillingDashboard({ session, professionals }: BillingDashboardProps) {
  const [period, setPeriod] = useState<PeriodType>('weekly');
  const [selectedProfId, setSelectedProfId] = useState<string>('all');
  const [report, setReport] = useState<BillingSummary | null>(null);
  const [closing, setClosing] = useState<WeeklyClosingSummary | null>(null);
  const [closingFilter, setClosingFilter] = useState<ClosingFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedPixId, setCopiedPixId] = useState<string | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [confirmReopenId, setConfirmReopenId] = useState<string | null>(null);

  // Payout Modal States (ADMIN only)
  const [isPayoutOpen, setIsPayoutOpen] = useState(false);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutTargetProf, setPayoutTargetProf] = useState<{
    id: string;
    name: string;
    pixKey: string | null;
    commissionRate: number;
  } | null>(null);
  const [unsettledApps, setUnsettledApps] = useState<UnsettledAppointmentItem[]>([]);
  const [selectedAppIds, setSelectedAppIds] = useState<Record<string, boolean>>({});
  const [editedPrices, setEditedPrices] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [payoutError, setPayoutError] = useState<string | null>(null);

  const isAdmin = session.role === 'ADMIN';
  const selectedProf = isAdmin ? professionals.find((p) => p.id === selectedProfId) : undefined;

  const loadAllData = useCallback(
    async (selectedPeriod: PeriodType, profId: string) => {
      setLoading(true);
      setError(null);

      const [reportRes, closingRes] = await Promise.all([
        getBillingReport(selectedPeriod, profId),
        isAdmin ? getWeeklyClosingSummary() : Promise.resolve(null),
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
        getBillingReport(period, selectedProfId),
        isAdmin ? getWeeklyClosingSummary() : Promise.resolve(null),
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
  }, [period, selectedProfId, isAdmin]);

  const handleCopyPix = async (id: string, pixKey: string) => {
    try {
      await navigator.clipboard.writeText(pixKey);
      setCopiedPixId(id);
      setTimeout(() => setCopiedPixId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      // Clipboard blocked silently
    }
  };

  const handleOpenPayoutForProfessional = async (target: {
    id: string;
    name: string;
    pixKey: string | null;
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
      setUnsettledApps(items);
      const prices: Record<string, string> = {};
      const checks: Record<string, boolean> = {};
      items.forEach((app) => {
        prices[app.id] = app.pricePaid.toFixed(2);
        checks[app.id] = true;
      });
      setEditedPrices(prices);
      setSelectedAppIds(checks);
    } else {
      setPayoutError(result.error || 'Erro ao buscar atendimentos pendentes.');
      setUnsettledApps([]);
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

  const payoutTotals = useMemo(() => {
    const fallbackRate = payoutTargetProf?.commissionRate ?? 0.6;
    let grossTotal = 0;
    let commissionTotal = 0;
    let selectedCount = 0;

    unsettledApps.forEach((app) => {
      if (!selectedAppIds[app.id]) return;
      selectedCount += 1;
      const price = parseFloat((editedPrices[app.id] || '0').replace(',', '.')) || 0;
      const itemRate = app.professional?.commissionRate ?? fallbackRate;
      grossTotal += price;
      commissionTotal += price * itemRate;
    });

    return {
      grossTotal,
      commissionTotal,
      salonTotal: grossTotal - commissionTotal,
      selectedCount,
    };
  }, [unsettledApps, selectedAppIds, editedPrices, payoutTargetProf]);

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
      pricePaid: parseFloat((editedPrices[app.id] || '0').replace(',', '.')) || 0,
    }));

    if (settlements.some((s) => s.pricePaid <= 0)) {
      setPayoutError('Todos os atendimentos selecionados devem ter um valor maior que zero.');
      return;
    }

    setPayoutLoading(true);
    const result = await settlePayout(settlements, paymentMethod);
    setPayoutLoading(false);

    if (result.success) {
      const paidName = payoutTargetProf?.name ?? 'profissional';
      const paidAmount = formatCurrency(payoutTotals.commissionTotal);
      const methodLabel = PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod;
      setIsPayoutOpen(false);
      setFeedback(
        `Pagamento de ${paidAmount} para ${paidName} (${chosenApps.length} ${chosenApps.length === 1 ? 'atendimento' : 'atendimentos'}) marcado como PAGO via ${methodLabel}.`
      );
      await loadAllData(period, selectedProfId);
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
      setFeedback('Repasse reaberto e movido de volta para “A pagar”.');
      await loadAllData(period, selectedProfId);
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

  const professionalSettled =
    report?.records
      .filter((r) => r.payoutStatus === 'SETTLED')
      .reduce((acc, curr) => acc + curr.professionalShare, 0) || 0;

  const professionalUnsettled =
    report?.records
      .filter((r) => r.payoutStatus === 'UNSETTLED')
      .reduce((acc, curr) => acc + curr.professionalShare, 0) || 0;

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
              ? 'Feche a semana na sexta-feira, veja quanto pagar para cada profissional e marque como pago para não pagar em duplicidade.'
              : `Extrato individual dos seus atendimentos realizados, ${session.name}.`}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {isAdmin && (
            <Select
              value={selectedProfId}
              onValueChange={(val) => setSelectedProfId(val || 'all')}
            >
              <SelectTrigger className="w-full sm:w-64 bg-card">
                <SelectValue placeholder="Filtrar extrato por profissional">
                  {(value) => {
                    if (value === 'all') return 'Extrato: Todas as Profissionais';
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
            onValueChange={(val) => setPeriod(val as PeriodType)}
            className="w-full sm:w-auto"
          >
            <TabsList className="bg-secondary/80 border border-border rounded-full p-1 grid grid-cols-3 sm:flex">
              <TabsTrigger value="daily" className="rounded-full text-xs px-4">
                Hoje
              </TabsTrigger>
              <TabsTrigger value="weekly" className="rounded-full text-xs px-4">
                7 dias
              </TabsTrigger>
              <TabsTrigger value="monthly" className="rounded-full text-xs px-4">
                Mês
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border bg-confirmed-bg border-confirmed-border text-confirmed-fg text-sm"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline underline-offset-4 shrink-0"
          >
            Fechar
          </button>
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
            <div className="p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin ? 'Faturamento Bruto Realizado' : 'Total dos Meus Repasses'}
              </p>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {formatCurrency(isAdmin ? report.grossTotal : report.professionalTotal)}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? 'Considera apenas atendimentos confirmados no período selecionado.'
                  : 'Soma dos seus atendimentos realizados no período.'}
              </p>
            </div>

            <div className="p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin
                  ? selectedProf
                    ? `Parte do Salão (${formatPercent(1 - selectedProf.commissionRate)})`
                    : 'Parte Líquida do Salão'
                  : 'A Receber (Pendente)'}
              </p>
              <p
                className={cn(
                  'text-3xl font-bold tracking-tight tabular-nums',
                  isAdmin ? 'text-primary' : 'text-pending-fg'
                )}
              >
                {formatCurrency(isAdmin ? report.salonTotal : professionalUnsettled)}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? 'Receita líquida do estúdio descontados os repasses.'
                  : 'Atendimentos realizados aguardando fechamento de sexta.'}
              </p>
            </div>

            <div className="p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin
                  ? selectedProf
                    ? `A Pagar (${formatPercent(selectedProf.commissionRate)})`
                    : 'Total em Aberto para Pagar'
                  : 'Já Recebido'}
              </p>
              <p
                className={cn(
                  'text-3xl font-bold tracking-tight tabular-nums',
                  isAdmin
                    ? (closing?.totalPendingToPay ?? report.payoutPendingTotal) > 0
                      ? 'text-pending-fg'
                      : 'text-confirmed-fg'
                    : 'text-confirmed-fg'
                )}
              >
                {formatCurrency(
                  isAdmin
                    ? selectedProfId === 'all' && closing
                      ? closing.totalPendingToPay
                      : report.payoutPendingTotal
                    : professionalSettled
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? closing && selectedProfId === 'all'
                    ? closing.totalPendingProfessionals > 0
                      ? `${closing.totalPendingProfessionals} ${closing.totalPendingProfessionals === 1 ? 'profissional aguardando pagamento' : 'profissionais aguardando pagamento'} abaixo.`
                      : 'Todos os repasses estão pagos.'
                    : `Saldo pendente de repasse para ${selectedProf?.name}.`
                  : 'Valores já liquidados pelo estúdio.'}
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* ADMIN HERO: FRIDAY WEEKLY CLOSING BOARD */}
      {isAdmin && closing && (
        <section
          aria-label="Fechamento da Semana — Pagamento de Sexta"
          className="rounded-2xl border border-border bg-card overflow-hidden"
        >
          <div className="px-6 py-5 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
                  Fechamento da Semana (Folha de Sexta)
                </h2>
                {closing.totalPendingProfessionals > 0 ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-pending-bg text-pending-fg border border-pending-border tabular-nums">
                    {closing.totalPendingProfessionals}{' '}
                    {closing.totalPendingProfessionals === 1 ? 'a pagar' : 'a pagar'} ·{' '}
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
                Clique em <strong>Fechar &amp; Pagar</strong> na profissional desejada para conferir
                os atendimentos, copiar o PIX e marcar como paga (impedindo pagamento em
                duplicidade).
              </p>
            </div>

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
                    'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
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

          {filteredClosingRows.length === 0 ? (
            <div className="py-10 px-6 text-center text-sm text-muted-foreground">
              {closingFilter === 'pending'
                ? 'Nenhum repasse pendente no momento — todas as profissionais já foram pagas!'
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

                return (
                  <div
                    key={row.professionalId}
                    className={cn(
                      'px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors',
                      hasPending ? 'bg-card' : 'bg-secondary/20'
                    )}
                  >
                    {/* Left: Professional identity + % + PIX quick copy */}
                    <div className="min-w-0 space-y-1">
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
                            {row.unsettledCount === 1
                              ? 'atendimento em aberto'
                              : 'atendimentos em aberto'}
                            {dateRangeLabel ? ` (${dateRangeLabel})` : ''} · Bruto:{' '}
                            {formatCurrency(row.unsettledGross)}
                          </span>
                        ) : hasPaidWeek ? (
                          <span className="tabular-nums">
                            {row.settledThisWeekCount}{' '}
                            {row.settledThisWeekCount === 1
                              ? 'atendimento quitado'
                              : 'atendimentos quitados'}{' '}
                            nesta semana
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
                    </div>

                    {/* Right: Amount + Clear Status + Action Button */}
                    <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 shrink-0">
                      {hasPending ? (
                        <>
                          <div className="text-left md:text-right">
                            <div className="text-[11px] font-medium text-pending-fg uppercase tracking-wide">
                              A pagar
                            </div>
                            <div className="text-lg font-bold tabular-nums text-foreground leading-tight">
                              {formatCurrency(row.unsettledCommission)}
                            </div>
                          </div>
                          <Button
                            type="button"
                            onClick={() =>
                              handleOpenPayoutForProfessional({
                                id: row.professionalId,
                                name: row.name,
                                pixKey: row.pixKey,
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
                        <div className="flex items-center gap-2.5">
                          <div className="text-right">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-confirmed-bg text-confirmed-fg border border-confirmed-border tabular-nums">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Pago · {formatCurrency(row.settledThisWeekCommission)}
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
                        </div>
                      ) : (
                        <span className="text-xs px-3 py-1 rounded-full bg-secondary text-muted-foreground font-medium">
                          Sem saldo
                        </span>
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
                Confirme atendimentos na Agenda ou amplie o filtro para 7 dias ou Mês.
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
                        <span className="inline-flex items-center gap-1.5">
                          <Scissors className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          {rec.serviceName}
                        </span>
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
                            {isAdmin && (
                              confirmReopenId === rec.id ? (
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
                              )
                            )}
                          </div>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenPayoutForProfessional({
                                id: rec.professionalId,
                                name: rec.professionalName,
                                pixKey: profInfo?.pixKey ?? null,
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

      {/* WEEKLY CLOSURE / PAYOUT MODAL (ADMIN ONLY) */}
      {isAdmin && (
        <Dialog open={isPayoutOpen} onOpenChange={setIsPayoutOpen}>
          <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl font-semibold">
                Fechamento Semanal — {payoutTargetProf?.name}
              </DialogTitle>
              <DialogDescription>
                Confira todos os atendimentos em aberto (repasse:{' '}
                <strong className="text-foreground tabular-nums">
                  {formatPercent(payoutTargetProf?.commissionRate ?? 0.6)}
                </strong>
                ). Ao confirmar, os itens marcados mudam para <strong>Pago</strong> e saem da fila
                para evitar pagamento em duplicidade.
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

                <div className="rounded-xl border border-border overflow-hidden max-h-64 overflow-y-auto">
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
                        const currentPriceVal = parseFloat(currentPrice) || 0;
                        const itemRate =
                          app.professional?.commissionRate ??
                          payoutTargetProf?.commissionRate ??
                          0.6;
                        const commission = currentPriceVal * itemRate;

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
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  disabled={!checked}
                                  aria-label={`Valor bruto de ${app.clientName}`}
                                  value={currentPrice}
                                  onChange={(e) => handlePriceChange(app.id, e.target.value)}
                                  className="text-right w-24 h-8 text-xs tabular-nums"
                                />
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-xs font-semibold text-confirmed-fg">
                              {formatCurrency(commission)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Live Totals Summary */}
                <div className="p-4 rounded-xl bg-secondary/60 border border-border grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <div className="text-xs text-muted-foreground">
                      Bruto ({payoutTotals.selectedCount} de {unsettledApps.length} selecionados)
                    </div>
                    <div className="text-base font-semibold tabular-nums text-foreground mt-0.5">
                      {formatCurrency(payoutTotals.grossTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Parte do Salão</div>
                    <div className="text-base font-semibold tabular-nums text-muted-foreground mt-0.5">
                      {formatCurrency(payoutTotals.salonTotal)}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-xs font-medium text-primary">
                      Total a Pagar ({formatPercent(payoutTargetProf?.commissionRate ?? 0.6)})
                    </div>
                    <div className="text-2xl font-bold tabular-nums text-primary mt-0.5">
                      {formatCurrency(payoutTotals.commissionTotal)}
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
                      : `Marcar como Pago (${formatCurrency(payoutTotals.commissionTotal)})`}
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
