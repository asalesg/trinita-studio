'use client';

import React, { useState, useEffect, useCallback } from 'react';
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
  getUnsettledAppointments,
  settlePayout,
  BillingSummary,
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
} from 'lucide-react';
import {
  formatCurrency,
  formatDateTime,
  formatPercent,
  formatShortDate,
  PAYMENT_METHOD_LABELS,
  SPECIALTY_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface BillingDashboardProps {
  session: UserSession;
  professionals: Professional[];
}

type PeriodType = 'daily' | 'weekly' | 'monthly';

interface UnsettledAppointmentItem {
  id: string;
  date: Date | string;
  clientName: string;
  pricePaid: number;
  service: { name: string };
  professional?: { commissionRate: number };
}

export default function BillingDashboard({ session, professionals }: BillingDashboardProps) {
  const [period, setPeriod] = useState<PeriodType>('weekly');
  const [selectedProfId, setSelectedProfId] = useState<string>('all');
  const [report, setReport] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Payout Modal States (ADMIN only)
  const [isPayoutOpen, setIsPayoutOpen] = useState(false);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [unsettledApps, setUnsettledApps] = useState<UnsettledAppointmentItem[]>([]);
  const [editedPrices, setEditedPrices] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [payoutError, setPayoutError] = useState<string | null>(null);

  const isAdmin = session.role === 'ADMIN';
  const selectedProf = isAdmin ? professionals.find((p) => p.id === selectedProfId) : undefined;
  const selectedRate = selectedProf?.commissionRate ?? 0.6;

  const loadReport = useCallback(async (selectedPeriod: PeriodType, profId: string) => {
    setLoading(true);
    setError(null);
    const result = await getBillingReport(selectedPeriod, profId);
    if (result.success && result.data) {
      setReport(result.data);
    } else {
      setError(result.error || 'Erro ao carregar faturamento.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadReport(period, selectedProfId);
  }, [period, selectedProfId, loadReport]);

  const handleOpenPayout = async () => {
    if (!isAdmin || selectedProfId === 'all') return;
    setPayoutLoading(true);
    setPayoutError(null);
    const result = await getUnsettledAppointments(selectedProfId);
    if (result.success && result.appointments) {
      const items = result.appointments as UnsettledAppointmentItem[];
      setUnsettledApps(items);
      const prices: Record<string, string> = {};
      items.forEach((app) => {
        prices[app.id] = app.pricePaid.toFixed(2);
      });
      setEditedPrices(prices);
      setIsPayoutOpen(true);
    } else {
      setError(result.error || 'Erro ao buscar atendimentos pendentes.');
    }
    setPayoutLoading(false);
  };

  const handlePriceChange = (appId: string, value: string) => {
    setEditedPrices((prev) => ({
      ...prev,
      [appId]: value,
    }));
  };

  const calculatePayoutTotals = () => {
    let grossTotal = 0;
    let commissionTotal = 0;
    unsettledApps.forEach((app) => {
      const price = parseFloat(editedPrices[app.id] || '0') || 0;
      const itemRate = app.professional?.commissionRate ?? selectedRate;
      grossTotal += price;
      commissionTotal += price * itemRate;
    });
    return { grossTotal, commissionTotal };
  };

  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutError(null);

    const settlements = unsettledApps.map((app) => ({
      id: app.id,
      pricePaid: parseFloat(editedPrices[app.id] || '0') || 0,
    }));

    if (settlements.some((s) => s.pricePaid <= 0)) {
      setPayoutError('Todos os atendimentos devem ter um valor maior que zero.');
      return;
    }

    setPayoutLoading(true);
    const result = await settlePayout(settlements, paymentMethod);
    setPayoutLoading(false);

    if (result.success) {
      setIsPayoutOpen(false);
      setFeedback(
        `Repasse semanal registrado via ${PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod}.`
      );
      loadReport(period, selectedProfId);
    } else {
      setPayoutError(result.error || 'Erro ao registrar pagamento.');
    }
  };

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
            {isAdmin ? 'Financeiro & Repasses' : 'Meus Repasses'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Faturamento de atendimentos realizados e cálculo automático conforme a % configurada por profissional.'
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
                <SelectValue placeholder="Filtrar profissional">
                  {(value) => {
                    if (value === 'all') return 'Todas as Profissionais';
                    const p = professionals.find((item) => item.id === value);
                    return p
                      ? `${p.name} · ${formatPercent(p.commissionRate)}`
                      : 'Filtrar profissional';
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Profissionais</SelectItem>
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

          {isAdmin && selectedProfId !== 'all' && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={handleOpenPayout}
                disabled={payoutLoading}
                className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4"
              >
                <CreditCard className="h-4 w-4 mr-1.5" aria-hidden="true" />
                Fechamento Semanal
              </Button>
              <Link
                href={`/dashboard/team/${selectedProfId}`}
                className="inline-flex items-center justify-center h-9 px-3.5 rounded-full border border-border bg-card hover:bg-secondary text-xs font-medium text-foreground transition-colors"
              >
                <UserCircle2 className="h-3.5 w-3.5 mr-1.5 text-primary" aria-hidden="true" />
                Perfil &amp; %
              </Link>
            </div>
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
            className="text-xs font-semibold underline underline-offset-4"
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
                  ? 'Considera apenas atendimentos confirmados como realizados.'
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
                  : 'Atendimentos realizados aguardando fechamento.'}
              </p>
            </div>

            <div className="p-6 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {isAdmin
                  ? selectedProf
                    ? `Repasses a Pagar (${formatPercent(selectedProf.commissionRate)})`
                    : 'Repasses Pendentes a Pagar'
                  : 'Já Recebido'}
              </p>
              <p
                className={cn(
                  'text-3xl font-bold tracking-tight tabular-nums',
                  isAdmin ? 'text-pending-fg' : 'text-confirmed-fg'
                )}
              >
                {formatCurrency(isAdmin ? report.payoutPendingTotal : professionalSettled)}
              </p>
              <p className="text-xs text-muted-foreground">
                {isAdmin
                  ? selectedProfId === 'all'
                    ? 'Selecione uma profissional para realizar o fechamento.'
                    : `Saldo pendente de repasse para ${selectedProf?.name}.`
                  : 'Valores já liquidados pelo estúdio.'}
              </p>
            </div>
          </div>
        ) : null}
      </section>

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
                {report.records.map((rec) => (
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
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-confirmed-bg text-confirmed-fg border border-confirmed-border">
                          Pago · {PAYMENT_METHOD_LABELS[rec.paymentMethod || ''] || rec.paymentMethod}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pending-bg text-pending-fg border border-pending-border">
                          A pagar
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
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
                Fechamento Semanal de Repasse
              </DialogTitle>
              <DialogDescription>
                Liquidando atendimentos pendentes de{' '}
                <strong className="text-foreground">{selectedProf?.name}</strong> (repasse configurado:{' '}
                <strong className="text-foreground tabular-nums">
                  {formatPercent(selectedRate)}
                </strong>
                ) nos últimos 7 dias.
              </DialogDescription>
            </DialogHeader>

            {payoutLoading ? (
              <div className="flex items-center justify-center h-40 text-sm text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                Processando…
              </div>
            ) : unsettledApps.length === 0 ? (
              <div className="text-center py-8 space-y-3 text-muted-foreground">
                <Clock className="h-8 w-8 mx-auto opacity-50" aria-hidden="true" />
                <p className="text-sm">
                  Não há atendimentos pendentes de repasse para {selectedProf?.name} nos últimos 7
                  dias.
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
              <form onSubmit={handleConfirmPayout} className="space-y-5 pt-2">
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
                        <TableHead className="text-xs py-2.5">Cliente &amp; Serviço</TableHead>
                        <TableHead className="text-xs">Data</TableHead>
                        <TableHead className="text-right text-xs w-36">Valor Bruto</TableHead>
                        <TableHead className="text-right text-xs w-32">
                          Repasse ({formatPercent(selectedRate)})
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {unsettledApps.map((app) => {
                        const currentPrice = editedPrices[app.id] || '0';
                        const currentPriceVal = parseFloat(currentPrice) || 0;
                        const itemRate = app.professional?.commissionRate ?? selectedRate;
                        const commission = currentPriceVal * itemRate;

                        return (
                          <TableRow key={app.id} className="border-b border-border/70">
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

                {(() => {
                  const { grossTotal, commissionTotal } = calculatePayoutTotals();
                  return (
                    <div className="p-4 rounded-xl bg-secondary/60 border border-border flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-muted-foreground">Valor Bruto Revisado</div>
                        <div className="text-base font-semibold tabular-nums text-foreground mt-0.5">
                          {formatCurrency(grossTotal)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-muted-foreground">
                          Total a Pagar ({formatPercent(selectedRate)})
                        </div>
                        <div className="text-xl font-bold tabular-nums text-primary mt-0.5">
                          {formatCurrency(commissionTotal)}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-1.5">
                  <Label htmlFor="paymentMethod">Forma de Pagamento</Label>
                  <Select
                    value={paymentMethod}
                    onValueChange={(val) => setPaymentMethod(val || 'PIX')}
                  >
                    <SelectTrigger id="paymentMethod" className="w-full">
                      <SelectValue placeholder="Selecione a forma de pagamento">
                        {(value) => PAYMENT_METHOD_LABELS[value || 'PIX'] || 'PIX'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PIX">PIX</SelectItem>
                      <SelectItem value="CREDIT_CARD">Cartão de Crédito</SelectItem>
                      <SelectItem value="DEBIT_CARD">Cartão de Débito</SelectItem>
                      <SelectItem value="CASH">Dinheiro</SelectItem>
                    </SelectContent>
                  </Select>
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
                    disabled={payoutLoading}
                    className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                  >
                    {payoutLoading ? 'Registrando…' : 'Confirmar Repasse Pago'}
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
