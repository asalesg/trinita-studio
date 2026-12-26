'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProfessionalType } from '@prisma/client';
import { UserSession } from '@/features/auth/actions';
import {
  archiveOrDeleteProfessional,
  getProfessionalProfileReport,
  ProfessionalProfileReport,
  updateProfessional,
} from '@/features/professionals/actions';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArrowLeft,
  Pencil,
  Phone,
  Mail,
  KeyRound,
  FileText,
  Copy,
  Check,
  Scissors,
  CheckCircle2,
  Archive,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  formatCurrency,
  formatDateTime,
  formatPercent,
  formatShortDate,
  getProfessionalSpecialties,
  getSpecialtyBadgeClass,
  PAYMENT_METHOD_LABELS,
  SPECIALTY_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface ProfessionalProfileViewProps {
  session: UserSession;
  initialReport: ProfessionalProfileReport;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function ProfessionalProfileView({
  session,
  initialReport,
}: ProfessionalProfileViewProps) {
  const router = useRouter();
  const [report, setReport] = useState<ProfessionalProfileReport>(initialReport);
  const [yearLoading, setYearLoading] = useState(false);
  const [copiedIR, setCopiedIR] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);

  const isAdmin = session.role === 'ADMIN';
  const { professional, horizons, monthlyBreakdown, recentAppointments } = report;

  // Strictly null for non-admins so % is never shown to professionals
  const pctLabel =
    isAdmin && professional.commissionRate !== null
      ? formatPercent(professional.commissionRate)
      : null;

  // Edit Profile Modal (Admin only)
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState(professional.name);
  const [selectedSpecialties, setSelectedSpecialties] = useState<ProfessionalType[]>(
    getProfessionalSpecialties(professional)
  );
  const [phone, setPhone] = useState(professional.phone || '');
  const [email, setEmail] = useState(professional.email || '');
  const [accessPassword, setAccessPassword] = useState('');
  const [document, setDocument] = useState(professional.document || '');
  const [pixKey, setPixKey] = useState(professional.pixKey || '');
  const [commissionPct, setCommissionPct] = useState(
    professional.commissionRate !== null
      ? String(Math.round(professional.commissionRate * 1000) / 10)
      : '60'
  );
  const [bio, setBio] = useState(professional.bio || '');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const handleYearChange = async (yearStr: string | null) => {
    if (!yearStr) return;
    const yr = parseInt(yearStr, 10);
    if (isNaN(yr)) return;
    setYearLoading(true);
    const fresh = await getProfessionalProfileReport(professional.id, yr);
    if (fresh.success && fresh.data) {
      setReport(fresh.data);
      router.replace(`/dashboard/team/${professional.id}?year=${yr}`, { scroll: false });
    }
    setYearLoading(false);
  };

  const openEditModal = () => {
    if (!isAdmin) return;
    setName(professional.name);
    setSelectedSpecialties(getProfessionalSpecialties(professional));
    setPhone(professional.phone || '');
    setEmail(professional.email || '');
    setAccessPassword('');
    setDocument(professional.document || '');
    setPixKey(professional.pixKey || '');
    setCommissionPct(
      professional.commissionRate !== null
        ? String(Math.round(professional.commissionRate * 1000) / 10)
        : '60'
    );
    setBio(professional.bio || '');
    setEditError(null);
    setEditOpen(true);
  };

  const toggleEditSpecialty = (spec: ProfessionalType) => {
    setSelectedSpecialties((prev) => {
      if (prev.includes(spec)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== spec);
      }
      return [...prev, spec];
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setEditError(null);

    if (selectedSpecialties.length === 0) {
      setEditError('Selecione ao menos uma especialidade.');
      return;
    }

    const pct = parseFloat(commissionPct.replace(',', '.'));
    if (isNaN(pct) || pct <= 0 || pct > 100) {
      setEditError('Informe uma porcentagem de repasse válida entre 1% e 100%.');
      return;
    }

    setSaving(true);
    const res = await updateProfessional(professional.id, {
      name,
      type: selectedSpecialties[0],
      specialties: selectedSpecialties,
      phone,
      email,
      accessPassword: accessPassword.trim() || undefined,
      document,
      pixKey,
      bio,
      commissionRate: pct / 100,
    });
    setSaving(false);

    if (res.success) {
      setEditOpen(false);
      setFeedback('Ficha cadastral e porcentagem de repasse atualizadas com sucesso.');
      const fresh = await getProfessionalProfileReport(professional.id, report.selectedYear);
      if (fresh.success && fresh.data) {
        setReport(fresh.data);
      }
    } else {
      setEditError(res.error || 'Erro ao salvar perfil.');
    }
  };

  const handleLifecycleAction = async (action: 'archive' | 'restore' | 'delete') => {
    if (!isAdmin) return;
    setArchiveBusy(true);
    const res = await archiveOrDeleteProfessional(professional.id, action);
    setArchiveBusy(false);
    setConfirmArchive(false);

    if (res.success) {
      if (res.mode === 'deleted') {
        router.push('/dashboard/team');
        return;
      }
      setFeedback(
        res.mode === 'archived'
          ? 'Perfil arquivado. Ela saiu da agenda ativa e seu histórico fiscal/IR permanece salvo para auditoria.'
          : 'Perfil reativado na agenda do estúdio.'
      );
      const fresh = await getProfessionalProfileReport(professional.id, report.selectedYear);
      if (fresh.success && fresh.data) {
        setReport(fresh.data);
      }
    } else {
      setFeedback(res.error || 'Erro ao atualizar status do perfil.');
    }
  };

  const handleCopyIRSummary = async () => {
    const specialtiesLabel = getProfessionalSpecialties(professional)
      .map((s) => SPECIALTY_LABELS[s])
      .join(' · ');
    const lines = isAdmin
      ? [
          `DEMONSTRATIVO ANUAL DE RENDIMENTOS — TRINITÁ STUDIO (${report.selectedYear})`,
          `Profissional: ${professional.name} (${specialtiesLabel})`,
          `CPF / CNPJ (MEI): ${professional.document || 'Não informado'}`,
          `Percentual de repasse configurado: ${pctLabel}`,
          `--------------------------------------------------`,
          `Total Bruto Movimentado no Ano: ${formatCurrency(horizons.annual.gross ?? 0)}`,
          `Total de Repasses da Profissional (${pctLabel}): ${formatCurrency(horizons.annual.commission)}`,
          `  • Já Repassado (Pago): ${formatCurrency(horizons.annual.settledCommission)}`,
          `  • Pendente de Repasse: ${formatCurrency(horizons.annual.pendingCommission)}`,
          `Total de Atendimentos Realizados: ${horizons.annual.count}`,
          `--------------------------------------------------`,
          `DETALHAMENTO MENSAL (${report.selectedYear}):`,
          ...monthlyBreakdown.map(
            (m) =>
              `${m.monthLabel.padEnd(10, ' ')} | ${String(m.count).padStart(3, ' ')} atend. | Bruto: ${formatCurrency(m.gross ?? 0)} | Repasse (${pctLabel}): ${formatCurrency(m.commission)}`
          ),
        ]
      : [
          `DEMONSTRATIVO ANUAL DE RENDIMENTOS — TRINITÁ STUDIO (${report.selectedYear})`,
          `Profissional: ${professional.name} (${SPECIALTY_LABELS[professional.type]})`,
          `CPF / CNPJ (MEI): ${professional.document || 'Não informado'}`,
          `--------------------------------------------------`,
          `Total de Rendimentos no Ano: ${formatCurrency(horizons.annual.commission)}`,
          `  • Já Recebido (Pago): ${formatCurrency(horizons.annual.settledCommission)}`,
          `  • A Receber: ${formatCurrency(horizons.annual.pendingCommission)}`,
          `Total de Atendimentos Realizados: ${horizons.annual.count}`,
          `--------------------------------------------------`,
          `DETALHAMENTO MENSAL (${report.selectedYear}):`,
          ...monthlyBreakdown.map(
            (m) =>
              `${m.monthLabel.padEnd(10, ' ')} | ${String(m.count).padStart(3, ' ')} atend. | Rendimentos: ${formatCurrency(m.commission)}`
          ),
        ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedIR(true);
      setTimeout(() => setCopiedIR(false), 2500);
    } catch {
      // Fallback silent
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Breadcrumb */}
      {isAdmin && (
        <div>
          <Link
            href="/dashboard/team"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Voltar para Equipe
          </Link>
        </div>
      )}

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

      {/* SECTION 1: Profile Identity & Fiscal Details */}
      <section className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span className="w-16 h-16 rounded-full bg-primary text-primary-foreground font-display text-2xl font-bold flex items-center justify-center shrink-0">
              {getInitials(professional.name)}
            </span>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
                  {professional.name}
                </h1>
                {getProfessionalSpecialties(professional).map((spec) => (
                  <span
                    key={spec}
                    className={cn(
                      'text-xs px-3 py-0.5 rounded-full font-medium border',
                      getSpecialtyBadgeClass(spec)
                    )}
                  >
                    {SPECIALTY_LABELS[spec]}
                  </span>
                ))}
                {isAdmin && pctLabel && (
                  <span className="text-xs px-3 py-0.5 rounded-full font-semibold bg-accent text-accent-foreground border border-primary/25 tabular-nums">
                    Repasse {pctLabel}
                  </span>
                )}
              </div>

              {professional.bio && (
                <p className="text-sm text-muted-foreground max-w-2xl leading-relaxed">
                  {professional.bio}
                </p>
              )}

              <p className="text-xs text-muted-foreground">
                No estúdio desde {formatShortDate(professional.joinedAt)}
                {professional.username ? ` · usuário de acesso: @${professional.username}` : ''}
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={openEditModal}
                className="rounded-full"
              >
                <Pencil className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                Editar Perfil &amp; %
              </Button>

              {professional.active ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirmArchive((prev) => !prev)}
                  className="rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                >
                  <Archive className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Arquivar / Desligar
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={archiveBusy}
                  onClick={() => handleLifecycleAction('restore')}
                  className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  {archiveBusy ? 'Reativando…' : 'Reativar na Agenda'}
                </Button>
              )}
            </div>
          )}
        </div>

        {!professional.active && (
          <div className="p-3.5 rounded-xl bg-pending-bg border border-pending-border text-pending-fg text-xs font-medium">
            Perfil arquivado: esta profissional não aparece mais na agenda diária nem possui login
            ativo, mas todo o histórico financeiro e de Imposto de Renda segue preservado abaixo
            para auditoria.
          </div>
        )}

        {isAdmin && confirmArchive && professional.active && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/30 space-y-3">
            <p className="text-xs text-foreground leading-relaxed">
              <strong>Confirmar desligamento / arquivamento de {professional.name}?</strong> Ela
              sairá imediatamente da agenda ativa e terá o acesso bloqueado, mantendo todo o
              histórico de repasses e Imposto de Renda salvo para consulta e auditoria.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={archiveBusy}
                onClick={() => handleLifecycleAction('archive')}
                className="rounded-full text-xs bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Archive className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                {archiveBusy ? 'Arquivando…' : 'Confirmar Arquivamento'}
              </Button>

              {recentAppointments.length === 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={archiveBusy}
                  onClick={() => handleLifecycleAction('delete')}
                  className="rounded-full text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Excluir Cadastro Sem Histórico
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setConfirmArchive(false)}
                className="rounded-full text-xs"
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-border text-sm">
          <div className="p-3.5 rounded-xl bg-secondary/50 border border-border/80">
            <dt className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" /> Telefone / WhatsApp
            </dt>
            <dd className="font-semibold text-foreground mt-1 tabular-nums">
              {professional.phone || 'Não informado'}
            </dd>
          </div>

          <div className="p-3.5 rounded-xl bg-secondary/50 border border-border/80">
            <dt className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" /> E-mail
            </dt>
            <dd className="font-semibold text-foreground mt-1 truncate">
              {professional.email || 'Não informado'}
            </dd>
          </div>

          <div className="p-3.5 rounded-xl bg-secondary/50 border border-border/80">
            <dt className="text-xs text-muted-foreground flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Chave PIX para Repasse
            </dt>
            <dd className="font-semibold text-foreground mt-1 truncate">
              {professional.pixKey || 'Não cadastrada'}
            </dd>
          </div>

          <div className="p-3.5 rounded-xl bg-secondary/50 border border-border/80">
            <dt className="text-xs text-muted-foreground flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" /> CPF / CNPJ (MEI / IR)
            </dt>
            <dd className="font-semibold text-foreground mt-1 tabular-nums truncate">
              {professional.document || 'Não informado'}
            </dd>
          </div>
        </dl>
      </section>

      {/* SECTION 2: 4 Revenue Horizons (7d, 30d, 3 months, Annual) */}
      <section className="space-y-3" aria-label="Resumo de rendimentos por período">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-semibold text-foreground">
              {isAdmin && pctLabel
                ? `Faturamento & Repasses (${pctLabel})`
                : 'Meus Repasses & Rendimentos'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Visão consolidada dos atendimentos realizados na última semana, mês, trimestre e
              acumulado anual.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-2xl border border-border bg-card divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
          {/* Last 7 days */}
          <div className="p-5 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Última Semana (7 dias)</p>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {formatCurrency(horizons.lastWeek.commission)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {isAdmin && horizons.lastWeek.gross !== null
                ? `Bruto: ${formatCurrency(horizons.lastWeek.gross)} · ${horizons.lastWeek.count} atend.`
                : `${horizons.lastWeek.count} ${horizons.lastWeek.count === 1 ? 'atendimento realizado' : 'atendimentos realizados'}`}
            </p>
          </div>

          {/* Last 30 days */}
          <div className="p-5 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Último Mês (30 dias)</p>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {formatCurrency(horizons.lastMonth.commission)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {isAdmin && horizons.lastMonth.gross !== null
                ? `Bruto: ${formatCurrency(horizons.lastMonth.gross)} · ${horizons.lastMonth.count} atend.`
                : `${horizons.lastMonth.count} ${horizons.lastMonth.count === 1 ? 'atendimento realizado' : 'atendimentos realizados'}`}
            </p>
          </div>

          {/* Last 3 months */}
          <div className="p-5 space-y-1.5 border-t sm:border-t lg:border-t-0 border-border">
            <p className="text-xs font-medium text-muted-foreground">Últimos 3 Meses (90 dias)</p>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {formatCurrency(horizons.lastQuarter.commission)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {isAdmin && horizons.lastQuarter.gross !== null
                ? `Bruto: ${formatCurrency(horizons.lastQuarter.gross)} · ${horizons.lastQuarter.count} atend.`
                : `${horizons.lastQuarter.count} ${horizons.lastQuarter.count === 1 ? 'atendimento realizado' : 'atendimentos realizados'}`}
            </p>
          </div>

          {/* Annual / IR */}
          <div className="p-5 space-y-1.5 bg-accent/35 border-t sm:border-t lg:border-t-0 border-border">
            <p className="text-xs font-semibold text-primary">
              Anual {report.selectedYear} (Base IR / MEI)
            </p>
            <p className="text-2xl font-bold tabular-nums text-primary">
              {formatCurrency(horizons.annual.commission)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {isAdmin && horizons.annual.gross !== null
                ? `Bruto: ${formatCurrency(horizons.annual.gross)} · ${horizons.annual.count} atend.`
                : `${horizons.annual.count} ${horizons.annual.count === 1 ? 'atendimento no ano' : 'atendimentos no ano'}`}
            </p>
            <p className="text-[11px] tabular-nums text-confirmed-fg font-medium pt-0.5">
              Pago: {formatCurrency(horizons.annual.settledCommission)}
              {horizons.annual.pendingCommission > 0 && (
                <span className="text-pending-fg">
                  {' '}
                  · A receber: {formatCurrency(horizons.annual.pendingCommission)}
                </span>
              )}
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 3: Annual Month-by-Month IR / MEI Statement */}
      <section className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-6 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Demonstrativo Anual para Imposto de Renda &amp; DASN-SIMEI
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Consolidação mês a mês dos rendimentos realizados em {report.selectedYear} para
              auxiliar na declaração anual.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Select
              value={String(report.selectedYear)}
              onValueChange={handleYearChange}
              disabled={yearLoading}
            >
              <SelectTrigger className="w-28 h-9 rounded-full bg-background text-xs font-semibold tabular-nums">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {report.availableYears.map((yr) => (
                  <SelectItem key={yr} value={String(yr)}>
                    Ano {yr}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyIRSummary}
              className="rounded-full text-xs h-9"
            >
              {copiedIR ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1.5 text-confirmed-fg" aria-hidden="true" />
                  Resumo copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Copiar p/ Contador
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-secondary/50">
              <TableRow className="border-b border-border hover:bg-transparent">
                <TableHead className="text-xs font-semibold text-muted-foreground py-3">
                  Mês ({report.selectedYear})
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                  Atendimentos
                </TableHead>
                {isAdmin && (
                  <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                    Bruto Movimentado
                  </TableHead>
                )}
                <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                  {isAdmin && pctLabel ? `Repasse (${pctLabel})` : 'Meus Rendimentos'}
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                  {isAdmin ? 'Já Repassado (Pago)' : 'Já Recebido'}
                </TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                  {isAdmin ? 'Pendente' : 'A Receber'}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {monthlyBreakdown.map((row) => (
                <TableRow
                  key={row.monthIndex}
                  className={cn(
                    'border-b border-border/70',
                    row.count === 0 && 'opacity-55'
                  )}
                >
                  <TableCell className="py-3 text-xs sm:text-sm font-medium text-foreground">
                    {row.monthLabel}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs sm:text-sm text-muted-foreground">
                    {row.count}
                  </TableCell>
                  {isAdmin && (
                    <TableCell className="text-right tabular-nums text-xs sm:text-sm text-foreground">
                      {formatCurrency(row.gross ?? 0)}
                    </TableCell>
                  )}
                  <TableCell className="text-right tabular-nums text-xs sm:text-sm font-semibold text-foreground">
                    {formatCurrency(row.commission)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs sm:text-sm text-confirmed-fg font-medium">
                    {formatCurrency(row.settledCommission)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs sm:text-sm text-pending-fg">
                    {formatCurrency(row.pendingCommission)}
                  </TableCell>
                </TableRow>
              ))}

              {/* Annual Totals Row */}
              <TableRow className="bg-secondary/65 font-bold hover:bg-secondary/65">
                <TableCell className="py-3.5 text-xs sm:text-sm text-foreground">
                  Total Anual ({report.selectedYear})
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs sm:text-sm text-foreground">
                  {horizons.annual.count}
                </TableCell>
                {isAdmin && (
                  <TableCell className="text-right tabular-nums text-xs sm:text-sm text-foreground">
                    {formatCurrency(horizons.annual.gross ?? 0)}
                  </TableCell>
                )}
                <TableCell className="text-right tabular-nums text-xs sm:text-sm text-primary">
                  {formatCurrency(horizons.annual.commission)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs sm:text-sm text-confirmed-fg">
                  {formatCurrency(horizons.annual.settledCommission)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs sm:text-sm text-pending-fg">
                  {formatCurrency(horizons.annual.pendingCommission)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>

      {/* SECTION 4: Recent Confirmed Services */}
      <section className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-6 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">
            Últimos Atendimentos Realizados
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Os 15 atendimentos confirmados mais recentes.
          </p>
        </div>

        <div className="overflow-x-auto">
          {recentAppointments.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Nenhum atendimento confirmado até o momento.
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
                    Procedimento
                  </TableHead>
                  {isAdmin && (
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                      Bruto
                    </TableHead>
                  )}
                  <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                    {isAdmin && pctLabel ? `Repasse (${pctLabel})` : 'Meu Repasse'}
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground text-center">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentAppointments.map((app) => (
                  <TableRow key={app.id} className="border-b border-border/70">
                    <TableCell className="py-3 text-xs sm:text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatDateTime(app.date)}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm font-medium text-foreground">
                      {app.clientName}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm text-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Scissors className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        {app.serviceName}
                      </span>
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right tabular-nums text-xs sm:text-sm text-foreground">
                        {formatCurrency(app.grossPrice ?? 0)}
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums text-xs sm:text-sm font-semibold text-confirmed-fg">
                      {formatCurrency(app.commission)}
                    </TableCell>
                    <TableCell className="text-center">
                      {app.payoutStatus === 'SETTLED' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-confirmed-bg text-confirmed-fg border border-confirmed-border">
                          Pago ·{' '}
                          {PAYMENT_METHOD_LABELS[app.paymentMethod || ''] || app.paymentMethod}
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

      {/* Edit Profile Dialog (ADMIN ONLY) */}
      {isAdmin && (
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl font-semibold">
                Editar Ficha &amp; Porcentagem de Repasse
              </DialogTitle>
              <DialogDescription>
                A porcentagem de repasse definida aqui é confidencial (visível apenas para
                administradoras). As profissionais visualizam somente seus valores em R$.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSaveProfile} className="space-y-4 pt-2">
              {editError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                >
                  {editError}
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="editName">Nome</Label>
                  <Input
                    id="editName"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Especialidades (pode selecionar mais de uma)</Label>
                  <div className="flex flex-wrap gap-2">
                    {(['MANICURE', 'HAIRDRESSER', 'DEPILATION'] as ProfessionalType[]).map(
                      (spec) => {
                        const active = selectedSpecialties.includes(spec);
                        return (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => toggleEditSpecialty(spec)}
                            aria-pressed={active}
                            className={cn(
                              'px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                              active
                                ? getSpecialtyBadgeClass(spec)
                                : 'bg-background text-muted-foreground border-border hover:text-foreground'
                            )}
                          >
                            {active ? '✓ ' : '+ '}
                            {SPECIALTY_LABELS[spec]}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="editPhone">Telefone / WhatsApp</Label>
                  <Input
                    id="editPhone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="editEmail">E-mail de acesso (Google ou site)</Label>
                  <Input
                    id="editEmail"
                    type="email"
                    spellCheck={false}
                    placeholder="funcionaria@gmail.com…"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="editAccessPassword">
                  Definir ou trocar senha de acesso (opcional)
                </Label>
                <Input
                  id="editAccessPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Deixe vazio para manter a senha atual ou entrar pelo Google…"
                  value={accessPassword}
                  onChange={(e) => setAccessPassword(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  O e-mail salvo acima é o que libera o acesso desta funcionária ao sistema (Google
                  ou e-mail e senha).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="editDoc">CPF ou CNPJ (MEI)</Label>
                  <Input
                    id="editDoc"
                    value={document}
                    onChange={(e) => setDocument(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="editPix">Chave PIX</Label>
                  <Input
                    id="editPix"
                    spellCheck={false}
                    value={pixKey}
                    onChange={(e) => setPixKey(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="editRate">Repasse (% · só ADM)</Label>
                  <Input
                    id="editRate"
                    type="number"
                    min="1"
                    max="100"
                    step="0.5"
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="editBio">Bio / Especialidades</Label>
                <Input id="editBio" value={bio} onChange={(e) => setBio(e.target.value)} />
              </div>

              <DialogFooter className="pt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditOpen(false)}
                  className="rounded-full"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {saving ? 'Salvando…' : 'Salvar Alterações'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
