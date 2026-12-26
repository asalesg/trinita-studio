'use client';

import React, { useState, useMemo } from 'react';
import { Service, ServiceCategory } from '@prisma/client';
import { UserSession } from '@/features/auth/actions';
import {
  createService,
  updateService,
  removeOrRestoreService,
  getServices,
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
  Plus,
  Search,
  Clock,
  Pencil,
  Trash2,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  Archive,
} from 'lucide-react';
import {
  formatCurrency,
  getSpecialtyBadgeClass,
  SPECIALTY_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface ServicesCatalogProps {
  session: UserSession;
  initialServices: Service[];
}

type FilterCategory = 'ALL' | ServiceCategory;

const FILTER_OPTIONS: { value: FilterCategory; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'MANICURE', label: 'Manicure' },
  { value: 'HAIRDRESSER', label: 'Cabeleireira' },
  { value: 'DEPILATION', label: 'Depilação' },
];

export default function ServicesCatalog({
  session,
  initialServices,
}: ServicesCatalogProps) {
  const [services, setServices] = useState<Service[]>(initialServices);
  const [categoryFilter, setCategoryFilter] = useState<FilterCategory>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Dialog state (Create or Edit)
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ServiceCategory>('MANICURE');
  const [price, setPrice] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isAdmin = session.role === 'ADMIN';
  const isVisitor = session.role === 'CUSTOMER';

  const archivedCount = useMemo(
    () => services.filter((s) => !s.active).length,
    [services]
  );

  const visibleServices = useMemo(() => {
    return services.filter((s) => {
      if (isAdmin) {
        if (showArchived ? s.active : !s.active) return false;
      } else if (!s.active) {
        return false;
      }
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = s.name.toLowerCase().includes(q);
        const matchDesc = (s.description || '').toLowerCase().includes(q);
        if (!matchName && !matchDesc) return false;
      }
      return true;
    });
  }, [services, isAdmin, showArchived, categoryFilter, searchQuery]);

  const counts = useMemo(() => {
    const base = services.filter((s) => (isAdmin && showArchived ? !s.active : s.active));
    return {
      ALL: base.length,
      MANICURE: base.filter((s) => s.category === 'MANICURE').length,
      HAIRDRESSER: base.filter((s) => s.category === 'HAIRDRESSER').length,
      DEPILATION: base.filter((s) => s.category === 'DEPILATION').length,
    };
  }, [services, isAdmin, showArchived]);

  const openCreateModal = () => {
    setEditingService(null);
    setName('');
    setCategory(categoryFilter === 'ALL' ? 'MANICURE' : categoryFilter);
    setPrice('');
    setDurationMinutes('45');
    setDescription('');
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditModal = (service: Service) => {
    setEditingService(service);
    setName(service.name);
    setCategory(service.category);
    setPrice(service.price.toFixed(2));
    setDurationMinutes(String(service.durationMinutes || 45));
    setDescription(service.description || '');
    setFormError(null);
    setDialogOpen(true);
  };

  const refreshServices = async () => {
    const fresh = await getServices();
    setServices(fresh);
  };

  const handleRemoveService = async (service: Service) => {
    setRemovingId(service.id);
    const res = await removeOrRestoreService(service.id, 'remove');
    setRemovingId(null);
    setConfirmRemoveId(null);

    if (res.success) {
      if (res.mode === 'deleted') {
        setFeedback(`Serviço “${service.name}” excluído definitivamente.`);
      } else {
        setFeedback(
          `Serviço “${service.name}” arquivado (removido da agenda e mantido em ${res.appointmentsCount} atendimentos do histórico fiscal).`
        );
      }
      await refreshServices();
    } else {
      setFeedback(res.error || 'Erro ao remover serviço.');
    }
  };

  const handleRestoreService = async (service: Service) => {
    setRemovingId(service.id);
    const res = await removeOrRestoreService(service.id, 'restore');
    setRemovingId(null);

    if (res.success) {
      setFeedback(`Serviço “${service.name}” reativado no catálogo e na agenda.`);
      await refreshServices();
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedPrice = parseFloat(price);
    const parsedDuration = parseInt(durationMinutes, 10) || 45;

    if (!name.trim()) {
      setFormError('Informe o nome do serviço.');
      return;
    }
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      setFormError('Informe um valor válido maior que zero.');
      return;
    }

    setSaving(true);

    if (editingService) {
      const res = await updateService(editingService.id, {
        name: name.trim(),
        price: parsedPrice,
        category,
        durationMinutes: parsedDuration,
        description: description.trim(),
      });
      setSaving(false);

      if (res.success) {
        setDialogOpen(false);
        setFeedback(`Serviço “${name.trim()}” atualizado em todo o sistema.`);
        await refreshServices();
      } else {
        setFormError(res.error || 'Erro ao atualizar serviço.');
      }
    } else {
      const res = await createService(name.trim(), parsedPrice, {
        category,
        durationMinutes: parsedDuration,
        description: description.trim(),
      });
      setSaving(false);

      if (res.success) {
        setDialogOpen(false);
        setShowArchived(false);
        setFeedback(`Novo serviço “${name.trim()}” adicionado ao catálogo.`);
        await refreshServices();
      } else {
        setFormError(res.error || 'Erro ao cadastrar serviço.');
      }
    }
  };

  const previewPrice = parseFloat(price);
  const showSplitPreview = !isNaN(previewPrice) && previewPrice > 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
            Serviços &amp; Valores
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? 'Filtre por especialidade, cadastre, edite valores ou remova procedimentos.'
              : 'Consulte todos os procedimentos disponíveis por especialidade e duração.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {(archivedCount > 0 || showArchived) && (
              <Button
                type="button"
                variant={showArchived ? 'secondary' : 'outline'}
                onClick={() => {
                  setShowArchived((prev) => !prev);
                  setConfirmRemoveId(null);
                }}
                className="rounded-full h-10 px-4 text-xs font-medium"
              >
                <Archive className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                {showArchived ? 'Voltar aos Ativos' : `Arquivados (${archivedCount})`}
              </Button>
            )}

            <Button
              type="button"
              onClick={openCreateModal}
              className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-10 font-medium"
            >
              <Plus className="h-4 w-4 mr-1.5" aria-hidden="true" />
              Novo Serviço
            </Button>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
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

      {/* Filter Pills + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filtrar serviços por categoria"
          className="flex flex-wrap items-center gap-2"
        >
          {FILTER_OPTIONS.map((opt) => {
            const selected = categoryFilter === opt.value;
            const count = counts[opt.value];
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setCategoryFilter(opt.value)}
                aria-pressed={selected}
                className={cn(
                  'inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-secondary/60'
                )}
              >
                <span>{opt.label}</span>
                <span
                  className={cn(
                    'text-[11px] px-1.5 py-0.5 rounded-full tabular-nums',
                    selected
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            name="searchServices"
            autoComplete="off"
            aria-label="Buscar serviço pelo nome"
            placeholder="Buscar serviço…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 rounded-full bg-card"
          />
        </div>
      </div>

      {/* Hair pricing observation from official studio price sheet */}
      {(categoryFilter === 'ALL' || categoryFilter === 'HAIRDRESSER') && (
        <div className="px-4 py-2.5 rounded-xl bg-hair-bg/80 border border-hair-border text-hair-fg text-xs font-medium">
          Observação: os serviços de cabelo possuem valores <strong>a partir</strong> dos preços indicados.
        </div>
      )}

      {/* Services List / Grid */}
      {visibleServices.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card py-16 px-6 text-center space-y-3">
          <Sparkles className="h-7 w-7 mx-auto text-muted-foreground opacity-60" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            {showArchived
              ? 'Nenhum serviço arquivado neste filtro'
              : 'Nenhum serviço encontrado para este filtro'}
          </p>
          <p className="text-xs text-muted-foreground">
            {showArchived
              ? 'Serviços removidos que já possuíam histórico aparecem aqui.'
              : 'Tente limpar a busca ou selecionar outra especialidade.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleServices.map((service) => {
            const isConfirming = confirmRemoveId === service.id;
            const isBusy = removingId === service.id;

            return (
              <article
                key={service.id}
                className={cn(
                  'rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-4 transition-colors',
                  !service.active && 'bg-secondary/35'
                )}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'inline-flex text-[11px] px-2.5 py-0.5 rounded-full font-medium border',
                          getSpecialtyBadgeClass(service.category)
                        )}
                      >
                        {SPECIALTY_LABELS[service.category]}
                      </span>
                      {!service.active && (
                        <span className="inline-flex text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                          Arquivado
                        </span>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {service.durationMinutes} min
                    </span>
                  </div>

                  <div>
                    <h2 className="text-base font-semibold text-foreground leading-snug">
                      {service.name}
                    </h2>
                    {service.description && (
                      <p className="text-xs text-muted-foreground leading-relaxed mt-1">
                        {service.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3.5 border-t border-border space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Valor</span>
                    <span className="text-xl font-bold tabular-nums text-foreground">
                      {formatCurrency(service.price)}
                    </span>
                  </div>

                  {!isVisitor && (
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        Profissional (60%):{' '}
                        <strong className="text-confirmed-fg font-semibold">
                          {formatCurrency(service.price * 0.6)}
                        </strong>
                      </span>
                      <span>Salão (40%): {formatCurrency(service.price * 0.4)}</span>
                    </div>
                  )}

                  {isAdmin && (
                    <div className="pt-1.5">
                      {!service.active ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleRestoreService(service)}
                          className="w-full h-8 rounded-full text-xs"
                        >
                          <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                          {isBusy ? 'Reativando…' : 'Reativar serviço'}
                        </Button>
                      ) : isConfirming ? (
                        <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-destructive/10 border border-destructive/30">
                          <span className="text-[11px] font-medium text-destructive pl-1">
                            Remover serviço?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={isBusy}
                              onClick={() => handleRemoveService(service)}
                              className="h-7 rounded-full text-xs px-3"
                            >
                              {isBusy ? 'Removendo…' : 'Confirmar'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmRemoveId(null)}
                              className="h-7 rounded-full text-xs px-2.5"
                            >
                              Não
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(service)}
                            className="h-8 rounded-full text-xs px-3 text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmRemoveId(service.id)}
                            className="h-8 rounded-full text-xs px-3 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                            Apagar
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Service Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              {editingService ? 'Editar Serviço' : 'Novo Serviço'}
            </DialogTitle>
            <DialogDescription>
              Alterações de preço passam a valer imediatamente para os próximos agendamentos.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveService} className="space-y-4 pt-2">
            {formError && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
              >
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="svcName">Nome do Procedimento</Label>
              <Input
                id="svcName"
                name="svcName"
                autoComplete="off"
                placeholder="Ex: Depilação Meia Perna…"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="svcCategory">Especialidade</Label>
                <Select
                  value={category}
                  onValueChange={(val) => setCategory((val as ServiceCategory) || 'MANICURE')}
                >
                  <SelectTrigger id="svcCategory" className="w-full">
                    <SelectValue placeholder="Categoria">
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

              <div className="space-y-1.5">
                <Label htmlFor="svcPrice">Valor Bruto (R$)</Label>
                <Input
                  id="svcPrice"
                  name="svcPrice"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="1"
                  placeholder="85.00…"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="svcDuration">Duração (min)</Label>
                <Input
                  id="svcDuration"
                  name="svcDuration"
                  type="number"
                  inputMode="numeric"
                  step="5"
                  min="10"
                  placeholder="45…"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="svcDescription">Descrição Breve (opcional)</Label>
              <Input
                id="svcDescription"
                name="svcDescription"
                autoComplete="off"
                placeholder="Ex: Cera morna hipoalergênica com loção calmante…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {showSplitPreview && (
              <div className="px-4 py-2.5 rounded-xl bg-secondary/60 border border-border flex items-center justify-between text-xs tabular-nums">
                <span className="text-muted-foreground">Divisão automática:</span>
                <span>
                  Profissional (60%):{' '}
                  <strong className="text-confirmed-fg">
                    {formatCurrency(previewPrice * 0.6)}
                  </strong>{' '}
                  · Salão (40%): <strong>{formatCurrency(previewPrice * 0.4)}</strong>
                </span>
              </div>
            )}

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
                {saving
                  ? 'Salvando…'
                  : editingService
                    ? 'Salvar Alterações'
                    : 'Cadastrar Serviço'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
