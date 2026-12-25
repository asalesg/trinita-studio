'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { ProfessionalType } from '@prisma/client';
import {
  createProfessional,
  getProfessionalsWithSummary,
  ProfessionalTeamSummary,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  UserPlus,
  ArrowRight,
  Phone,
  KeyRound,
  FileText,
  CheckCircle2,
} from 'lucide-react';
import {
  formatCurrency,
  getSpecialtyBadgeClass,
  SPECIALTY_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface TeamDirectoryProps {
  initialTeam: ProfessionalTeamSummary[];
}

type FilterSpecialty = 'ALL' | ProfessionalType;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function TeamDirectory({ initialTeam }: TeamDirectoryProps) {
  const [team, setTeam] = useState<ProfessionalTeamSummary[]>(initialTeam);
  const [filter, setFilter] = useState<FilterSpecialty>('ALL');
  const [createdBanner, setCreatedBanner] = useState<{
    name: string;
    username: string;
    id: string;
  } | null>(null);

  // Create Professional Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<ProfessionalType>('MANICURE');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [document, setDocument] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [commissionPct, setCommissionPct] = useState('60');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const visibleTeam = useMemo(() => {
    if (filter === 'ALL') return team;
    return team.filter((p) => p.type === filter);
  }, [team, filter]);

  const openNewModal = () => {
    setName('');
    setType(filter === 'ALL' ? 'MANICURE' : filter);
    setPhone('');
    setEmail('');
    setDocument('');
    setPixKey('');
    setCommissionPct('60');
    setBio('');
    setFormError(null);
    setDialogOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Informe o nome completo da profissional.');
      return;
    }

    const pct = parseFloat(commissionPct);
    const rate = !isNaN(pct) && pct > 0 && pct <= 100 ? pct / 100 : 0.6;

    setSaving(true);
    const res = await createProfessional(name.trim(), type, {
      phone,
      email,
      document,
      pixKey,
      bio,
      commissionRate: rate,
    });
    setSaving(false);

    if (res.success && res.professional) {
      setDialogOpen(false);
      setCreatedBanner({
        name: res.professional.name,
        username: res.username || '',
        id: res.professional.id,
      });
      const refreshed = await getProfessionalsWithSummary();
      setTeam(refreshed);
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
            Gerencie fichas cadastrais, chaves PIX, dados MEI/CPF e abra o histórico de faturamento
            e Imposto de Renda de cada profissional.
          </p>
        </div>

        <Button
          type="button"
          onClick={openNewModal}
          className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-10 font-medium self-start sm:self-auto"
        >
          <UserPlus className="h-4 w-4 mr-1.5" aria-hidden="true" />
          Nova Profissional
        </Button>
      </div>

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
            { value: 'ALL', label: 'Todas' },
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {visibleTeam.map((prof) => (
          <article
            key={prof.id}
            className="rounded-2xl border border-border bg-card p-6 flex flex-col justify-between gap-5"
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
                      <span
                        className={cn(
                          'text-[11px] px-2.5 py-0.5 rounded-full font-medium border',
                          getSpecialtyBadgeClass(prof.type)
                        )}
                      >
                        {SPECIALTY_LABELS[prof.type]}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Comissão {Math.round(prof.commissionRate * 100)}%
                      {prof.username ? ` · acesso: @${prof.username}` : ''}
                    </p>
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

            {/* Bottom Month Summary + Link to Full Profile */}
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
                  <span className="text-muted-foreground block">Atendimentos</span>
                  <strong className="text-sm font-bold text-foreground">{prof.monthCount}</strong>
                </div>
              </div>

              <Link
                href={`/dashboard/team/${prof.id}`}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-secondary hover:bg-primary hover:text-primary-foreground text-foreground text-xs font-semibold transition-colors shrink-0"
              >
                <span>Ver Perfil &amp; IR</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </article>
        ))}
      </div>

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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="pName">Nome Completo</Label>
                <Input
                  id="pName"
                  name="pName"
                  autoComplete="off"
                  placeholder="Ex: Thais Almeida…"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pType">Especialidade</Label>
                <Select
                  value={type}
                  onValueChange={(val) => setType((val as ProfessionalType) || 'MANICURE')}
                >
                  <SelectTrigger id="pType" className="w-full">
                    <SelectValue placeholder="Especialidade">
                      {(val) => SPECIALTY_LABELS[val || 'MANICURE'] || 'Manicure'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MANICURE">Manicure</SelectItem>
                    <SelectItem value="HAIRDRESSER">Cabeleireira</SelectItem>
                    <SelectItem value="DEPILATION">Depilação</SelectItem>
                  </SelectContent>
                </Select>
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
                <Label htmlFor="pEmail">E-mail</Label>
                <Input
                  id="pEmail"
                  name="pEmail"
                  type="email"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="nome@trinitastudio.com.br…"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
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
                <Label htmlFor="pRate">Comissão (%)</Label>
                <Input
                  id="pRate"
                  name="pRate"
                  type="number"
                  min="1"
                  max="100"
                  step="1"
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
    </div>
  );
}
