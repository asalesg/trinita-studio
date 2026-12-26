'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { ProfessionalType } from '@prisma/client';
import {
  AdminAccountSummary,
  getAdminUsers,
  updateAdminAccess,
} from '@/features/auth/actions';
import {
  archiveOrDeleteProfessional,
  createProfessional,
  getProfessionalsWithSummary,
  ProfessionalTeamSummary,
  updateProfessionalCommissionRate,
} from '@/features/professionals/actions';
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
  UserPlus,
  ArrowRight,
  Phone,
  KeyRound,
  FileText,
  CheckCircle2,
  Archive,
  RotateCcw,
  Trash2,
  Pencil,
  Percent,
  Mail,
  Link2,
  Check,
  ShieldCheck,
} from 'lucide-react';
import {
  formatCurrency,
  formatPercent,
  getProfessionalSpecialties,
  getSpecialtyBadgeClass,
  SPECIALTY_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface TeamDirectoryProps {
  initialTeam: ProfessionalTeamSummary[];
  initialAdmins?: AdminAccountSummary[];
}

type FilterSpecialty = 'ALL' | ProfessionalType;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function TeamDirectory({
  initialTeam,
  initialAdmins = [],
}: TeamDirectoryProps) {
  const [team, setTeam] = useState<ProfessionalTeamSummary[]>(initialTeam);
  const [admins, setAdmins] = useState<AdminAccountSummary[]>(initialAdmins);
  const [editingAdmin, setEditingAdmin] = useState<AdminAccountSummary | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterSpecialty>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [confirmProfId, setConfirmProfId] = useState<string | null>(null);
  const [busyProfId, setBusyProfId] = useState<string | null>(null);
  const [editingRateProfId, setEditingRateProfId] = useState<string | null>(null);
  const [editingRateValue, setEditingRateValue] = useState<string>('60');
  const [savingRateId, setSavingRateId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{
    name: string;
    username: string;
    id: string;
  } | null>(null);

  // Create Professional Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [selectedSpecialties, setSelectedSpecialties] = useState<ProfessionalType[]>(['MANICURE']);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [accessPassword, setAccessPassword] = useState('');
  const [document, setDocument] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [commissionPct, setCommissionPct] = useState('60');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedPublicLink, setCopiedPublicLink] = useState(false);

  const archivedCount = useMemo(() => team.filter((p) => !p.active).length, [team]);

  const visibleTeam = useMemo(() => {
    return team.filter((p) => {
      if (showArchived ? p.active : !p.active) return false;
      if (filter !== 'ALL' && !getProfessionalSpecialties(p).includes(filter)) return false;
      return true;
    });
  }, [team, showArchived, filter]);

  const refreshTeam = async () => {
    const refreshed = await getProfessionalsWithSummary();
    setTeam(refreshed);
  };

  const openInlineRateEdit = (prof: ProfessionalTeamSummary) => {
    const pct = Math.round(prof.commissionRate * 1000) / 10;
    setEditingRateProfId(prof.id);
    setEditingRateValue(String(pct));
  };

  const handleSaveInlineRate = async (prof: ProfessionalTeamSummary) => {
    const pct = parseFloat(editingRateValue.replace(',', '.'));
    if (isNaN(pct) || pct <= 0 || pct > 100) {
      setFeedback('Informe uma porcentagem válida entre 1% e 100%.');
      return;
    }

    setSavingRateId(prof.id);
    const res = await updateProfessionalCommissionRate(prof.id, pct / 100);
    setSavingRateId(null);

    if (res.success) {
      setEditingRateProfId(null);
      setFeedback(
        `Repasse de ${prof.name} atualizado para ${formatPercent(pct / 100)} (visível somente para a administração).`
      );
      await refreshTeam();
    } else {
      setFeedback(res.error || 'Erro ao salvar porcentagem.');
    }
  };

  const handleArchiveAction = async (
    prof: ProfessionalTeamSummary,
    action: 'archive' | 'restore' | 'delete'
  ) => {
    setBusyProfId(prof.id);
    const res = await archiveOrDeleteProfessional(prof.id, action);
    setBusyProfId(null);
    setConfirmProfId(null);

    if (res.success) {
      if (res.mode === 'archived') {
        setFeedback(
          `Perfil de ${prof.name} arquivado. Ela saiu da agenda ativa, mas todo o histórico fiscal/IR permanece salvo para consulta.`
        );
      } else if (res.mode === 'restored') {
        setFeedback(`Perfil de ${prof.name} reativado na agenda e na equipe.`);
      } else {
        setFeedback(`Cadastro de ${prof.name} excluído definitivamente.`);
      }
      await refreshTeam();
    } else {
      setFeedback(res.error || 'Não foi possível concluir a ação.');
    }
  };

  const openNewModal = () => {
    setName('');
    setSelectedSpecialties([filter === 'ALL' ? 'MANICURE' : filter]);
    setPhone('');
    setEmail('');
    setAccessPassword('');
    setDocument('');
    setPixKey('');
    setCommissionPct('60');
    setBio('');
    setFormError(null);
    setDialogOpen(true);
  };

  const handleCopyPublicLink = async () => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}/horarios`);
      setCopiedPublicLink(true);
      setTimeout(() => setCopiedPublicLink(false), 2500);
    } catch {
      setFeedback('Link público para clientes: /horarios');
    }
  };

  const openEditAdmin = (adm: AdminAccountSummary) => {
    setEditingAdmin(adm);
    setAdminEmail(adm.email || '');
    setAdminPassword('');
    setAdminError(null);
  };

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setAdminError(null);
    setSavingAdmin(true);
    const res = await updateAdminAccess({
      userId: editingAdmin.id,
      email: adminEmail,
      password: adminPassword || undefined,
    });
    setSavingAdmin(false);

    if (res.success) {
      setEditingAdmin(null);
      setFeedback(`Acesso administrativo de ${editingAdmin.name} atualizado.`);
      const freshAdmins = await getAdminUsers();
      setAdmins(freshAdmins);
    } else {
      setAdminError(res.error || 'Erro ao atualizar acesso ADM.');
    }
  };

  const toggleNewSpecialty = (spec: ProfessionalType) => {
    setSelectedSpecialties((prev) => {
      if (prev.includes(spec)) {
        if (prev.length === 1) return prev; // Keep at least 1 specialty
        return prev.filter((item) => item !== spec);
      }
      return [...prev, spec];
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Informe o nome completo da profissional.');
      return;
    }

    if (selectedSpecialties.length === 0) {
      setFormError('Selecione ao menos uma especialidade.');
      return;
    }

    const pct = parseFloat(commissionPct.replace(',', '.'));
    const rate = !isNaN(pct) && pct > 0 && pct <= 100 ? pct / 100 : 0.6;

    setSaving(true);
    const res = await createProfessional(name.trim(), selectedSpecialties[0], {
      specialties: selectedSpecialties,
      phone,
      email,
      accessPassword,
      document,
      pixKey,
      bio,
      commissionRate: rate,
    });
    setSaving(false);

    if (res.success && res.professional) {
      setDialogOpen(false);
      setShowArchived(false);
      setCreatedBanner({
        name: res.professional.name,
        username: res.username || '',
        id: res.professional.id,
      });
      await refreshTeam();
    } else {
      setFormError(res.error || 'Erro ao cadastrar profissional.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
            Equipe &amp; Perfis Fiscais
          </h1>
          <p className="text-sm text-muted-foreground">
            Defina a porcentagem individual de repasse de cada profissional (visível apenas para
            administradoras), gerencie dados PIX/MEI e consulte o demonstrativo anual de IR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {(archivedCount > 0 || showArchived) && (
            <Button
              type="button"
              variant={showArchived ? 'secondary' : 'outline'}
              onClick={() => {
                setShowArchived((prev) => !prev);
                setConfirmProfId(null);
              }}
              className="rounded-full h-10 px-4 text-xs font-medium"
            >
              <Archive className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
              {showArchived ? 'Voltar para Equipe Ativa' : `Arquivadas (${archivedCount})`}
            </Button>
          )}

          <Button
            type="button"
            onClick={openNewModal}
            className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-10 font-medium"
          >
            <UserPlus className="h-4 w-4 mr-1.5" aria-hidden="true" />
            Nova Profissional
          </Button>
        </div>
      </div>

      {/* Access rule & public WhatsApp/Instagram link info */}
      <div className="rounded-2xl border border-border bg-secondary/45 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5 text-muted-foreground leading-relaxed">
          <p className="text-foreground font-semibold">
            Como funciona o acesso da equipe e das visitantes
          </p>
          <p>
            O <strong>e-mail e a senha cadastrados no perfil</strong> de cada funcionária liberam o
            login dela no sistema (sessão de 30 dias). Visitantes acessam apenas para consultar
            horários livres.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleCopyPublicLink}
          className="rounded-full text-xs shrink-0 self-start sm:self-center"
        >
          {copiedPublicLink ? (
            <>
              <Check className="h-3.5 w-3.5 mr-1.5 text-confirmed-fg" aria-hidden="true" />
              Link /horarios copiado!
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
              Copiar link p/ WhatsApp &amp; Insta
            </>
          )}
        </Button>
      </div>

      {/* Feedback Banner */}
      {admins.length > 0 && !showArchived && (
        <section
          aria-label="Contas da Administração"
          className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Contas da Administração (ADM)
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {admins.map((adm) => (
              <div
                key={adm.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-secondary/45 border border-border/80"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground truncate">{adm.name}</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {adm.email || 'Sem e-mail cadastrado'}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {adm.hasPassword ? 'Senha ativa ✓' : 'Senha pendente'}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => openEditAdmin(adm)}
                  className="h-8 rounded-full px-2.5 text-xs shrink-0"
                >
                  <Pencil className="h-3 w-3 mr-1" aria-hidden="true" />
                  Editar
                </Button>
              </div>
            ))}
          </div>
        </section>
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

      {/* Created notification with direct link to new profile */}
      {createdBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 rounded-xl border bg-confirmed-bg border-confirmed-border text-confirmed-fg text-sm"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Perfil de <strong>{createdBanner.name}</strong> criado com sucesso (usuário de
              acesso: <strong>{createdBanner.username}</strong>).
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href={`/dashboard/team/${createdBanner.id}`}
              className="text-xs font-semibold underline underline-offset-4"
            >
              Abrir perfil completo →
            </Link>
            <button
              type="button"
              onClick={() => setCreatedBanner(null)}
              className="text-xs opacity-75 hover:opacity-100"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Specialty Filter Pills */}
      <div
        role="group"
        aria-label="Filtrar equipe por especialidade"
        className="flex flex-wrap items-center gap-2"
      >
        {(
          [
            { value: 'ALL', label: showArchived ? 'Todas arquivadas' : 'Todas ativas' },
            { value: 'MANICURE', label: 'Manicure' },
            { value: 'HAIRDRESSER', label: 'Cabeleireira' },
            { value: 'DEPILATION', label: 'Depilação' },
          ] as { value: FilterSpecialty; label: string }[]
        ).map((item) => {
          const active = filter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              aria-pressed={active}
              className={cn(
                'px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-secondary/60'
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Team Cards Grid */}
      {visibleTeam.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card py-16 px-6 text-center space-y-2">
          <Archive className="h-7 w-7 mx-auto text-muted-foreground opacity-60" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            {showArchived
              ? 'Nenhuma profissional arquivada no momento'
              : 'Nenhuma profissional ativa neste filtro'}
          </p>
          <p className="text-xs text-muted-foreground">
            {showArchived
              ? 'Quando alguém sair do salão, arquive o perfil para manter os dados fiscais salvos aqui.'
              : 'Selecione outra especialidade ou cadastre uma nova profissional.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {visibleTeam.map((prof) => {
            const isConfirming = confirmProfId === prof.id;
            const isBusy = busyProfId === prof.id;
            const canHardDelete = prof.totalAppointmentsCount === 0;

            return (
              <article
                key={prof.id}
                className={cn(
                  'rounded-2xl border border-border bg-card p-6 flex flex-col justify-between gap-5',
                  !prof.active && 'bg-secondary/35'
                )}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-12 h-12 rounded-full bg-accent text-accent-foreground font-display text-lg font-bold flex items-center justify-center shrink-0 border border-border">
                        {getInitials(prof.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold text-foreground truncate">
                            {prof.name}
                          </h2>
                          {getProfessionalSpecialties(prof).map((spec) => (
                            <span
                              key={spec}
                              className={cn(
                                'text-[11px] px-2.5 py-0.5 rounded-full font-medium border',
                                getSpecialtyBadgeClass(spec)
                              )}
                            >
                              {SPECIALTY_LABELS[spec]}
                            </span>
                          ))}
                          {!prof.active && (
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-pending-bg text-pending-fg border border-pending-border font-medium">
                              Arquivada
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          {editingRateProfId === prof.id ? (
                            <div className="inline-flex items-center gap-1.5 bg-secondary/80 border border-primary/40 rounded-full px-2.5 py-0.5">
                              <Percent className="h-3 w-3 text-primary" aria-hidden="true" />
                              <input
                                type="number"
                                min="1"
                                max="100"
                                step="0.5"
                                aria-label={`Porcentagem de repasse de ${prof.name}`}
                                value={editingRateValue}
                                onChange={(e) => setEditingRateValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveInlineRate(prof);
                                  } else if (e.key === 'Escape') {
                                    setEditingRateProfId(null);
                                  }
                                }}
                                className="w-14 bg-background border border-border rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                              />
                              <button
                                type="button"
                                disabled={savingRateId === prof.id}
                                onClick={() => handleSaveInlineRate(prof)}
                                className="text-[11px] font-semibold text-primary hover:underline px-1"
                              >
                                {savingRateId === prof.id ? 'Salvando…' : 'Salvar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRateProfId(null)}
                                className="text-[11px] text-muted-foreground hover:text-foreground px-1"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openInlineRateEdit(prof)}
                              title="Alterar porcentagem de repasse (visível apenas para ADM)"
                              className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-accent text-accent-foreground border border-primary/25 hover:border-primary transition-colors tabular-nums"
                            >
                              <span>Repasse {formatPercent(prof.commissionRate)}</span>
                              <Pencil className="h-2.5 w-2.5 opacity-75" aria-hidden="true" />
                            </button>
                          )}

                          {prof.email ? (
                            <span className="inline-flex items-center gap-1 text-xs text-confirmed-fg font-medium">
                              <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {prof.email}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <Mail className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                              Sem e-mail de login (adicione no perfil)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {prof.bio && (
                    <p className="text-xs text-muted-foreground leading-relaxed">{prof.bio}</p>
                  )}

                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-secondary/50 border border-border/80">
                      <dt className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Phone className="h-3 w-3" aria-hidden="true" /> Telefone
                      </dt>
                      <dd className="font-medium text-foreground mt-0.5 tabular-nums truncate">
                        {prof.phone || 'Não informado'}
                      </dd>
                    </div>

                    <div className="p-2.5 rounded-xl bg-secondary/50 border border-border/80">
                      <dt className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <KeyRound className="h-3 w-3" aria-hidden="true" /> Chave PIX
                      </dt>
                      <dd className="font-medium text-foreground mt-0.5 truncate">
                        {prof.pixKey || 'Não cadastrada'}
                      </dd>
                    </div>

                    <div className="p-2.5 rounded-xl bg-secondary/50 border border-border/80">
                      <dt className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <FileText className="h-3 w-3" aria-hidden="true" /> CPF / MEI
                      </dt>
                      <dd className="font-medium text-foreground mt-0.5 tabular-nums truncate">
                        {prof.document || 'Não informado'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Inline Archive / Delete Confirmation */}
                {isConfirming && prof.active && (
                  <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 space-y-2.5">
                    <p className="text-xs text-foreground leading-relaxed">
                      <strong>Desligar {prof.name}?</strong> Ao arquivar, ela sai da agenda e perde o
                      acesso, mantendo todos os dados financeiros e de Imposto de Renda salvos para
                      auditoria.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleArchiveAction(prof, 'archive')}
                        className="h-8 rounded-full text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                      >
                        <Archive className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        {isBusy ? 'Arquivando…' : 'Arquivar (manter histórico)'}
                      </Button>

                      {canHardDelete && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={isBusy}
                          onClick={() => handleArchiveAction(prof, 'delete')}
                          className="h-8 rounded-full text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                          Excluir cadastro
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmProfId(null)}
                        className="h-8 rounded-full text-xs"
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}

                {/* Bottom Month Summary + Actions */}
                <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-5 text-xs tabular-nums">
                    <div>
                      <span className="text-muted-foreground block">Comissão no mês</span>
                      <strong className="text-sm font-bold text-confirmed-fg">
                        {formatCurrency(prof.monthCommission)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">A receber</span>
                      <strong className="text-sm font-bold text-pending-fg">
                        {formatCurrency(prof.pendingCommission)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Histórico</span>
                      <strong className="text-sm font-bold text-foreground">
                        {prof.totalAppointmentsCount}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {prof.active ? (
                      !isConfirming && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmProfId(prof.id)}
                          className="h-9 rounded-full text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 px-3"
                        >
                          <Archive className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                          Arquivar
                        </Button>
                      )
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleArchiveAction(prof, 'restore')}
                        className="h-9 rounded-full text-xs px-3"
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        {isBusy ? 'Reativando…' : 'Reativar'}
                      </Button>
                    )}

                    <Link
                      href={`/dashboard/team/${prof.id}`}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full bg-secondary hover:bg-primary hover:text-primary-foreground text-foreground text-xs font-semibold transition-colors"
                    >
                      <span>Perfil &amp; IR</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Rich Professional Profile Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Cadastrar Nova Profissional
            </DialogTitle>
            <DialogDescription>
              Cria a ficha completa com dados para repasse PIX, controle fiscal (MEI/IR), coluna na
              agenda e usuário individual.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 pt-2">
            {formError && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
              >
                {formError}
              </div>
            )}

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="pName">Nome</Label>
                <Input
                  id="pName"
                  name="pName"
                  autoComplete="off"
                  placeholder="Ex: Iram…"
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
                          onClick={() => toggleNewSpecialty(spec)}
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
                <Label htmlFor="pPhone">Telefone / WhatsApp</Label>
                <Input
                  id="pPhone"
                  name="pPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="(11) 99999-9999…"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pEmail">E-mail de acesso</Label>
                <Input
                  id="pEmail"
                  name="pEmail"
                  type="email"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="funcionaria@gmail.com…"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pAccessPassword">Senha de acesso no site (opcional)</Label>
              <Input
                id="pAccessPassword"
                name="pAccessPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo 4 caracteres (pode definir agora ou depois)…"
                value={accessPassword}
                onChange={(e) => setAccessPassword(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Este e-mail e esta senha liberam o login individual da funcionária no sistema.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="pDoc">CPF ou CNPJ (MEI)</Label>
                <Input
                  id="pDoc"
                  name="pDoc"
                  autoComplete="off"
                  placeholder="00.000.000/0001-00…"
                  value={document}
                  onChange={(e) => setDocument(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pPix">Chave PIX (Repasse)</Label>
                <Input
                  id="pPix"
                  name="pPix"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Telefone, e-mail ou CPF…"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pRate">Repasse (% · só ADM vê)</Label>
                <Input
                  id="pRate"
                  name="pRate"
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
              <Label htmlFor="pBio">Especialidades / Observações do Perfil</Label>
              <Input
                id="pBio"
                name="pBio"
                autoComplete="off"
                placeholder="Ex: Especialista em fibra de vidro, esmaltação em gel e spa dos pés…"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                className="rounded-full"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {saving ? 'Criando perfil…' : 'Criar Perfil da Profissional'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit ADM Account Access Dialog */}
      <Dialog open={Boolean(editingAdmin)} onOpenChange={(o) => !o && setEditingAdmin(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl bg-card border-border text-card-foreground">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Acesso ADM — {editingAdmin?.name}
            </DialogTitle>
            <DialogDescription>
              Defina o e-mail e a senha utilizados por esta conta para entrar como Administradora.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAdmin} className="space-y-4 pt-1">
            {adminError && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
              >
                {adminError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="admEmail">E-mail de login</Label>
              <Input
                id="admEmail"
                type="email"
                placeholder="nome@gmail.com"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="admPassword">Nova senha (opcional)</Label>
              <Input
                id="admPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Deixe vazio para manter a senha atual"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
              />
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingAdmin(null)}
                className="rounded-full"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingAdmin}
                className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {savingAdmin ? 'Salvando…' : 'Salvar acesso ADM'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
