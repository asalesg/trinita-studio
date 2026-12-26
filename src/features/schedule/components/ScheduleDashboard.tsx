'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Calendar } from '@/components/ui/calendar';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  getAppointments,
  getClients,
  createQuickClient,
  createAppointment,
  deleteAppointment,
  confirmAppointmentOccurrence,
  ClientOption,
} from '@/features/schedule/actions';
import {
  Professional,
  ProfessionalType,
  Service,
  Appointment,
  RecurrenceType,
  AppointmentStatus,
} from '@prisma/client';
import { UserSession } from '@/features/auth/actions';
import {
  Plus,
  Trash2,
  Phone,
  User,
  Scissors,
  Clock,
  Check,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
} from 'lucide-react';
import { ptBR } from 'date-fns/locale';
import {
  buildAppointmentIso,
  formatCurrency,
  formatDateTime,
  formatLongDate,
  formatPercent,
  formatShortDate,
  formatTimeSlot,
  getSpecialtyBadgeClass,
  PAYMENT_METHOD_LABELS,
  SPECIALTY_LABELS,
  toDateInputValue,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface ScheduleDashboardProps {
  session: UserSession;
  initialProfessionals: Professional[];
  initialServices: Service[];
}

interface AppointmentWithRelations extends Appointment {
  professional: Professional;
  service: Service;
  settledCommissionAmount?: number;
}

const TIME_SLOTS = [
  '07:00', '07:30',
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
  '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30',
  '20:00', '20:30', '21:00', '21:30', '22:00',
];

export default function ScheduleDashboard({
  session,
  initialProfessionals,
  initialServices,
}: ScheduleDashboardProps) {
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [appointments, setAppointments] = useState<AppointmentWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [mobileProfFilter, setMobileProfFilter] = useState<string>('all');
  const [specialtyFilter, setSpecialtyFilter] = useState<'ALL' | ProfessionalType>('ALL');

  // Booking Modal State
  const [isBookOpen, setIsBookOpen] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('09:00');
  const [selectedProfId, setSelectedProfId] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('NONE');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Client search & quick registration
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  // View Appointment Details Modal (Admin / Professional only)
  const [selectedApp, setSelectedApp] = useState<AppointmentWithRelations | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const isReadOnly = session.role === 'CUSTOMER';
  const activeServices = initialServices.filter((s) => s.active !== false);

  const roleProfessionals = initialProfessionals.filter((p) => {
    if (session.role === 'PROFESSIONAL') {
      return p.id === session.professionalId;
    }
    return true;
  });

  const displayedProfessionals = roleProfessionals.filter((p) =>
    specialtyFilter === 'ALL' ? true : p.type === specialtyFilter
  );

  const loadAppointmentsData = useCallback(async (date: Date) => {
    setLoading(true);
    const dateStr = toDateInputValue(date);
    const data = await getAppointments(dateStr);
    setAppointments(data as AppointmentWithRelations[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAppointmentsData(selectedDate);
  }, [selectedDate, loadAppointmentsData]);

  const shiftDate = (days: number) => {
    setSelectedDate((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + days);
      return next;
    });
  };

  const getAppointmentForSlot = (slot: string, profId: string) => {
    return appointments.find(
      (app) => formatTimeSlot(app.date) === slot && app.professionalId === profId
    );
  };

  const pickDefaultServiceForProf = (profId: string) => {
    const prof = roleProfessionals.find((p) => p.id === profId);
    if (prof) {
      const matching = activeServices.find((s) => s.category === prof.type);
      return matching ? matching.id : '';
    }
    return activeServices[0]?.id || '';
  };

  const selectedBookingProf = roleProfessionals.find((p) => p.id === selectedProfId);
  const availableServicesForBooking = selectedBookingProf
    ? activeServices.filter((s) => s.category === selectedBookingProf.type)
    : activeServices;

  const loadClientsList = useCallback(async () => {
    if (isReadOnly) return;
    setClientsLoading(true);
    const list = await getClients();
    setClients(list);
    setClientsLoading(false);
  }, [isReadOnly]);

  const openBookingModal = (slot: string, profId: string) => {
    const targetProfId = profId || displayedProfessionals[0]?.id || '';
    setSelectedSlot(slot);
    setSelectedProfId(targetProfId);
    setSelectedServiceId(pickDefaultServiceForProf(targetProfId));
    setRecurrence('NONE');
    setClientName('');
    setClientPhone('');
    setClientSearch('');
    setShowClientSuggestions(false);
    setQuickAddOpen(false);
    setQuickName('');
    setQuickPhone('');
    setQuickError(null);
    setFormError(null);
    setIsBookOpen(true);
    void loadClientsList();
  };

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    if (!q) return clients.slice(0, 8);
    return clients
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (digits.length > 0 && c.phone.replace(/\D/g, '').includes(digits))
      )
      .slice(0, 8);
  }, [clients, clientSearch]);

  const handleSelectClient = (client: ClientOption) => {
    setClientName(client.name);
    setClientPhone(client.phone);
    setClientSearch('');
    setShowClientSuggestions(false);
    setQuickAddOpen(false);
    setFormError(null);
  };

  const handleQuickCreateClient = async () => {
    setQuickError(null);
    if (!quickName.trim()) {
      setQuickError('O nome da cliente é obrigatório.');
      return;
    }
    if (!quickPhone.trim() || quickPhone.replace(/\D/g, '').length < 8) {
      setQuickError('O telefone é obrigatório (informe com DDD).');
      return;
    }

    setQuickBusy(true);
    const res = await createQuickClient({
      name: quickName.trim(),
      phone: quickPhone.trim(),
    });
    setQuickBusy(false);

    if (res.success && res.client) {
      setClients((prev) => {
        const exists = prev.some((c) => c.phone === res.client!.phone);
        if (exists) {
          return prev.map((c) => (c.phone === res.client!.phone ? res.client! : c));
        }
        return [res.client!, ...prev].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      });
      setClientName(res.client.name);
      setClientPhone(res.client.phone);
      setClientSearch('');
      setShowClientSuggestions(false);
      setQuickAddOpen(false);
      setQuickName('');
      setQuickPhone('');
      setFormError(null);
    } else {
      setQuickError(res.error || 'Erro ao cadastrar cliente.');
    }
  };

  const openDetailsModal = (app: AppointmentWithRelations) => {
    if (isReadOnly) return; // Visitors cannot open personal client details
    setSelectedApp(app);
    setConfirmingCancel(false);
    setDetailsError(null);
    setIsDetailsOpen(true);
  };

  const handleCellClick = (slot: string, profId: string) => {
    if (isReadOnly) return;
    const existing = getAppointmentForSlot(slot, profId);
    if (existing) {
      openDetailsModal(existing);
      return;
    }
    openBookingModal(slot, profId);
  };

  const handleCreateAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!clientName.trim()) {
      setFormError('Informe o nome da cliente.');
      return;
    }
    if (!clientPhone.trim()) {
      setFormError('Informe o telefone de contato.');
      return;
    }
    if (!selectedProfId) {
      setFormError('Selecione uma profissional.');
      return;
    }
    if (!selectedServiceId) {
      setFormError('Selecione um serviço.');
      return;
    }

    setBookingBusy(true);
    const dateIso = buildAppointmentIso(selectedDate, selectedSlot);

    const result = await createAppointment({
      dateIso,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      professionalId: selectedProfId,
      serviceId: selectedServiceId,
      recurrence,
    });

    setBookingBusy(false);

    if (result.success) {
      setIsBookOpen(false);
      setActionFeedback({
        type: 'success',
        message: `Agendamento de ${clientName.trim()} confirmado para as ${selectedSlot}.`,
      });
      loadAppointmentsData(selectedDate);
    } else {
      setFormError(result.error || 'Não foi possível salvar o agendamento.');
    }
  };

  const handleDeleteAppointment = async (appId: string) => {
    setDetailsBusy(true);
    setDetailsError(null);
    const result = await deleteAppointment(appId);
    setDetailsBusy(false);

    if (result.success) {
      setIsDetailsOpen(false);
      setConfirmingCancel(false);
      setActionFeedback({
        type: 'success',
        message: 'Agendamento cancelado.',
      });
      loadAppointmentsData(selectedDate);
    } else {
      setDetailsError(result.error || 'Erro ao cancelar agendamento.');
    }
  };

  const handleConfirmOccurrence = async (appId: string, status: AppointmentStatus) => {
    setDetailsBusy(true);
    setDetailsError(null);
    const result = await confirmAppointmentOccurrence(appId, status);
    setDetailsBusy(false);

    if (result.success) {
      setIsDetailsOpen(false);
      setActionFeedback({
        type: 'success',
        message:
          status === 'CONFIRMED'
            ? 'Atendimento marcado como realizado e contabilizado no financeiro.'
            : 'Atendimento retornado para pendente.',
      });
      loadAppointmentsData(selectedDate);
    } else {
      setDetailsError(result.error || 'Erro ao atualizar status do atendimento.');
    }
  };

  const visibleProfIds = new Set(displayedProfessionals.map((p) => p.id));
  const visibleAppointments = appointments.filter((a) => visibleProfIds.has(a.professionalId));
  const confirmedCount = visibleAppointments.filter((a) => a.status === 'CONFIRMED').length;
  const pendingCount = visibleAppointments.length - confirmedCount;

  const mobileAppointments = visibleAppointments
    .filter((a) => mobileProfFilter === 'all' || a.professionalId === mobileProfFilter)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const getAppointmentStyle = (app: AppointmentWithRelations) => {
    if (isReadOnly) {
      return 'bg-card/90 border-border text-muted-foreground';
    }
    if (app.status === 'CONFIRMED') {
      return 'bg-confirmed-bg border-confirmed-border text-confirmed-fg shadow-2xs';
    }
    return cn(getSpecialtyBadgeClass(app.professional.type), 'shadow-2xs');
  };

  const getAreaHeadClass = (type: ProfessionalType) => {
    if (type === 'MANICURE') return 'bg-manicure-head text-manicure-fg';
    if (type === 'DEPILATION') return 'bg-depilation-head text-depilation-fg';
    return 'bg-hair-head text-hair-fg';
  };

  const getAreaCellClass = (type: ProfessionalType) => {
    if (type === 'MANICURE') return 'bg-manicure-col';
    if (type === 'DEPILATION') return 'bg-depilation-col';
    return 'bg-hair-col';
  };

  const getAreaSlotHoverClass = (type: ProfessionalType) => {
    if (type === 'MANICURE') return 'hover:bg-manicure-head';
    if (type === 'DEPILATION') return 'hover:bg-depilation-head';
    return 'hover:bg-hair-head';
  };

  const areaGroups = useMemo(() => {
    const groups: { type: ProfessionalType; label: string; count: number }[] = [];
    const pluralLabels: Record<ProfessionalType, string> = {
      MANICURE: 'Manicure',
      HAIRDRESSER: 'Cabeleireira',
      DEPILATION: 'Depilação',
    };
    displayedProfessionals.forEach((prof) => {
      const last = groups[groups.length - 1];
      if (last && last.type === prof.type) {
        last.count += 1;
      } else {
        groups.push({
          type: prof.type,
          label: pluralLabels[prof.type],
          count: 1,
        });
      }
    });
    return groups;
  }, [displayedProfessionals]);

  const isLastInAreaGroup = (index: number) => {
    const current = displayedProfessionals[index];
    const next = displayedProfessionals[index + 1];
    return Boolean(next && current && next.type !== current.type);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
            Agenda do Dia
          </h1>
          <p className="text-sm text-muted-foreground">{formatLongDate(selectedDate)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-border bg-card p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => shiftDate(-1)}
              aria-label="Dia anterior"
              className="h-8 w-8 rounded-full"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedDate(new Date())}
              className="h-8 rounded-full px-3 text-xs font-semibold"
            >
              Hoje
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => shiftDate(1)}
              aria-label="Próximo dia"
              className="h-8 w-8 rounded-full"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {!isReadOnly && (
            <Button
              type="button"
              onClick={() => openBookingModal('09:00', displayedProfessionals[0]?.id || '')}
              className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-10 font-medium"
            >
              <Plus className="h-4 w-4 mr-1.5" aria-hidden="true" />
              Novo Agendamento
            </Button>
          )}
        </div>
      </div>

      {/* Status feedback banner */}
      {actionFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm',
            actionFeedback.type === 'success'
              ? 'bg-confirmed-bg border-confirmed-border text-confirmed-fg'
              : 'bg-destructive/10 border-destructive/30 text-destructive'
          )}
        >
          <span>{actionFeedback.message}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-xs font-semibold underline underline-offset-4 hover:opacity-80"
          >
            Fechar
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* LEFT RAIL: Calendar + Daily Summary */}
        <aside className="w-full lg:w-64 shrink-0 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-3 flex justify-center">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={(date) => date && setSelectedDate(date)}
              locale={ptBR}
              className="bg-transparent"
            />
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            {isReadOnly ? (
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Horários ocupados hoje</span>
                <span className="text-lg font-bold tabular-nums text-foreground">
                  {visibleAppointments.length}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 divide-x divide-border text-center">
                <div className="px-2">
                  <div className="text-xl font-bold tabular-nums text-foreground">
                    {visibleAppointments.length}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Total</div>
                </div>
                <div className="px-2">
                  <div className="text-xl font-bold tabular-nums text-confirmed-fg">
                    {confirmedCount}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Realizados</div>
                </div>
                <div className="px-2">
                  <div className="text-xl font-bold tabular-nums text-pending-fg">
                    {pendingCount}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">Pendentes</div>
                </div>
              </div>
            )}

            {!isReadOnly && (
              <div className="pt-4 border-t border-border space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5 text-foreground">
                  <span className="w-2.5 h-2.5 rounded-full bg-manicure-fg shrink-0" aria-hidden="true" />
                  <span>Manicure (Agendado)</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground">
                  <span className="w-2.5 h-2.5 rounded-full bg-hair-fg shrink-0" aria-hidden="true" />
                  <span>Cabeleireira (Agendado)</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground">
                  <span className="w-2.5 h-2.5 rounded-full bg-depilation-fg shrink-0" aria-hidden="true" />
                  <span>Depilação (Agendado)</span>
                </div>
                <div className="flex items-center gap-2.5 text-foreground font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-confirmed-fg shrink-0" aria-hidden="true" />
                  <span>Atendimento Realizado</span>
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground leading-relaxed pt-3 border-t border-border">
              {isReadOnly
                ? 'Modo visitante: dados pessoais e telefones das clientes permanecem ocultos por privacidade.'
                : 'Clique em um horário livre para agendar ou em um atendimento para confirmar.'}
            </p>
          </div>
        </aside>

        {/* RIGHT PANEL */}
        <section className="flex-1 min-w-0 w-full space-y-3">
          {roleProfessionals.length > 1 && (
            <div
              role="group"
              aria-label="Filtrar agenda por especialidade"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  { value: 'ALL', label: 'Todas as áreas' },
                  { value: 'MANICURE', label: 'Manicure' },
                  { value: 'HAIRDRESSER', label: 'Cabeleireira' },
                  { value: 'DEPILATION', label: 'Depilação' },
                ] as { value: 'ALL' | ProfessionalType; label: string }[]
              ).map((opt) => {
                const active = specialtyFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setSpecialtyFilter(opt.value);
                      setMobileProfFilter('all');
                    }}
                    aria-pressed={active}
                    className={cn(
                      'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-secondary/60'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* MOBILE VIEW */}
          <div className="md:hidden space-y-4">
            {displayedProfessionals.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setMobileProfFilter('all')}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-medium border shrink-0 transition-colors',
                    mobileProfFilter === 'all'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-muted-foreground border-border'
                  )}
                >
                  Todas
                </button>
                {displayedProfessionals.map((prof) => (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => setMobileProfFilter(prof.id)}
                    className={cn(
                      'px-3.5 py-1.5 rounded-full text-xs font-medium border shrink-0 transition-colors',
                      mobileProfFilter === prof.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card text-muted-foreground border-border'
                    )}
                  >
                    {prof.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-border bg-card divide-y divide-border overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Carregando horários…
                </div>
              ) : mobileAppointments.length === 0 ? (
                <div className="text-center py-14 px-6 space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Nenhum atendimento marcado para {formatShortDate(selectedDate)}.
                  </p>
                  {!isReadOnly && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openBookingModal('09:00', displayedProfessionals[0]?.id || '')}
                      className="rounded-full"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                      Agendar horário
                    </Button>
                  )}
                </div>
              ) : (
                mobileAppointments.map((app) =>
                  isReadOnly ? (
                    <div key={app.id} className="p-4 flex items-center gap-4">
                      <div className="w-14 shrink-0 text-center">
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatTimeSlot(app.date)}
                        </span>
                      </div>
                      <div
                        className={cn(
                          'flex-1 min-w-0 rounded-xl border p-3',
                          getAppointmentStyle(app)
                        )}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Horário Reservado</span>
                        </div>
                        <div className="text-xs opacity-85 truncate mt-0.5">
                          {app.professional.name.split(' ')[0]} ·{' '}
                          {SPECIALTY_LABELS[app.professional.type]}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => openDetailsModal(app)}
                      className="w-full text-left p-4 flex items-center gap-4 hover:bg-secondary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <div className="w-14 shrink-0 text-center">
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatTimeSlot(app.date)}
                        </span>
                      </div>
                      <div
                        className={cn(
                          'flex-1 min-w-0 rounded-xl border p-3',
                          getAppointmentStyle(app)
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate">{app.clientName}</span>
                          {app.status === 'CONFIRMED' && (
                            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="text-xs opacity-90 truncate mt-0.5">
                          {app.service.name} · {app.professional.name.split(' ')[0]}
                        </div>
                      </div>
                    </button>
                  )
                )
              )}
            </div>
          </div>

          {/* DESKTOP VIEW */}
          <div className="hidden md:block rounded-2xl border border-border bg-card overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center h-[520px] text-sm text-muted-foreground gap-2.5">
                <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
                Carregando agenda…
              </div>
            ) : displayedProfessionals.length === 0 ? (
              <div className="flex items-center justify-center h-80 text-sm text-muted-foreground">
                Nenhuma profissional cadastrada neste filtro.
              </div>
            ) : (
              <div className="overflow-x-auto overflow-y-auto max-h-[calc(100dvh-13rem)] min-h-[480px]">
                <table
                  className="w-full table-fixed border-collapse text-sm"
                  style={{
                    minWidth:
                      displayedProfessionals.length > 7
                        ? `${displayedProfessionals.length * 124 + 64}px`
                        : undefined,
                  }}
                >
                  <colgroup>
                    <col className="w-16" />
                    {displayedProfessionals.map((prof) => (
                      <col key={prof.id} />
                    ))}
                  </colgroup>

                  <thead className="sticky top-0 z-10 shadow-2xs">
                    {/* Row 1: Grouped Area Banner */}
                    <tr className="border-b border-border/80">
                      <th
                        scope="col"
                        className="bg-secondary/95 text-[11px] font-semibold text-muted-foreground text-center py-1.5 px-1 border-r border-border"
                      >
                        Área
                      </th>
                      {areaGroups.map((group, gIdx) => {
                        const isLastGroup = gIdx === areaGroups.length - 1;
                        return (
                          <th
                            key={`${group.type}-${gIdx}`}
                            scope="colgroup"
                            colSpan={group.count}
                            className={cn(
                              'py-1.5 px-2 text-center text-[11px] font-semibold tracking-wide uppercase',
                              getAreaHeadClass(group.type),
                              !isLastGroup && 'border-r-2 border-r-border'
                            )}
                          >
                            {group.label}
                          </th>
                        );
                      })}
                    </tr>

                    {/* Row 2: Individual Professional Headers */}
                    <tr className="border-b border-border">
                      <th
                        scope="col"
                        className="bg-secondary/95 text-center font-semibold text-xs text-muted-foreground border-r border-border py-2.5 px-1"
                      >
                        Hora
                      </th>
                      {displayedProfessionals.map((prof, idx) => {
                        const areaDivider = isLastInAreaGroup(idx);
                        return (
                          <th
                            key={prof.id}
                            scope="col"
                            className={cn(
                              'text-center py-2.5 px-2 border-r last:border-r-0 border-border/75',
                              getAreaHeadClass(prof.type),
                              areaDivider && 'border-r-2 border-r-border'
                            )}
                          >
                            <div
                              className="text-xs sm:text-sm font-semibold text-foreground truncate"
                              title={prof.name}
                            >
                              {prof.name}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    {TIME_SLOTS.map((slot) => {
                      const rowHasBooking = displayedProfessionals.some((prof) =>
                        Boolean(getAppointmentForSlot(slot, prof.id))
                      );

                      return (
                        <tr key={slot} className="border-b last:border-b-0 border-border/55">
                          <td
                            className={cn(
                              'bg-card text-center font-medium text-[11px] tabular-nums text-muted-foreground border-r border-border px-1 select-none align-middle',
                              rowHasBooking ? 'py-2' : 'py-0.5'
                            )}
                          >
                            {slot}
                          </td>
                          {displayedProfessionals.map((prof, idx) => {
                            const appointment = getAppointmentForSlot(slot, prof.id);
                            const areaDivider = isLastInAreaGroup(idx);

                            return (
                              <td
                                key={prof.id}
                                className={cn(
                                  'border-r last:border-r-0 border-border/55 align-middle',
                                  rowHasBooking ? 'p-1' : 'px-1 py-0.5',
                                  getAreaCellClass(prof.type),
                                  areaDivider && 'border-r-2 border-r-border'
                                )}
                              >
                                {appointment ? (
                                  isReadOnly ? (
                                    <div
                                      className={cn(
                                        'w-full text-left px-2 py-1.5 rounded-lg border select-none min-w-0',
                                        getAppointmentStyle(appointment)
                                      )}
                                    >
                                      <div className="flex items-center gap-1 text-xs font-semibold min-w-0">
                                        <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span className="truncate">Ocupado</span>
                                      </div>
                                      <div className="text-[11px] opacity-80 truncate mt-0.5">
                                        Indisponível
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleCellClick(slot, prof.id)}
                                      title={`${appointment.clientName} — ${appointment.service.name}`}
                                      className={cn(
                                        'w-full text-left px-2 py-1.5 rounded-lg border transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0',
                                        getAppointmentStyle(appointment)
                                      )}
                                    >
                                      <div className="flex items-center justify-between gap-1 min-w-0">
                                        <span className="font-semibold text-xs truncate">
                                          {appointment.clientName}
                                        </span>
                                        {appointment.status === 'CONFIRMED' && (
                                          <Check
                                            className="h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </div>
                                      <div className="text-[11px] opacity-90 truncate mt-0.5 flex items-center gap-1 min-w-0">
                                        <Scissors
                                          className="h-3 w-3 shrink-0 opacity-75"
                                          aria-hidden="true"
                                        />
                                        <span className="truncate">{appointment.service.name}</span>
                                      </div>
                                    </button>
                                  )
                                ) : isReadOnly ? (
                                  <div
                                    className={cn(
                                      'w-full rounded-md flex items-center justify-center text-[10px] text-confirmed-fg/70 font-medium select-none',
                                      rowHasBooking ? 'h-11' : 'h-5'
                                    )}
                                  >
                                    Livre
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleCellClick(slot, prof.id)}
                                    aria-label={`Agendar ${prof.name} às ${slot}`}
                                    className={cn(
                                      'w-full rounded-md flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group',
                                      rowHasBooking ? 'h-11' : 'h-5',
                                      getAreaSlotHoverClass(prof.type)
                                    )}
                                  >
                                    <Plus
                                      className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
                                      aria-hidden="true"
                                    />
                                  </button>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* MODAL 1: Booking Dialog */}
      <Dialog open={isBookOpen} onOpenChange={setIsBookOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Novo Agendamento
            </DialogTitle>
            <DialogDescription>
              Horário selecionado:{' '}
              <strong className="text-foreground tabular-nums">{selectedSlot}</strong> em{' '}
              <strong className="text-foreground tabular-nums">
                {formatShortDate(selectedDate)}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateAppointment} className="space-y-4 pt-2">
            {formError && (
              <div
                role="alert"
                aria-live="polite"
                className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="slotSelect">Horário</Label>
                <Select value={selectedSlot} onValueChange={(val) => val && setSelectedSlot(val)}>
                  <SelectTrigger id="slotSelect" className="w-full">
                    <SelectValue placeholder="Escolha o horário" />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_SLOTS.map((slot) => (
                      <SelectItem key={slot} value={slot}>
                        {slot}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profSelect">Profissional</Label>
                <Select
                  value={selectedProfId}
                  onValueChange={(val) => {
                    const nextId = val || '';
                    setSelectedProfId(nextId);
                    if (nextId) {
                      setSelectedServiceId(pickDefaultServiceForProf(nextId));
                    }
                  }}
                >
                  <SelectTrigger id="profSelect" className="w-full">
                    <SelectValue placeholder="Selecione a profissional">
                      {(value) => {
                        const p = displayedProfessionals.find((item) => item.id === value);
                        return p ? p.name : 'Selecione a profissional';
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {displayedProfessionals.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({SPECIALTY_LABELS[p.type]})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="serviceSelect">
                Serviço
                {selectedBookingProf && (
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                    ({SPECIALTY_LABELS[selectedBookingProf.type]})
                  </span>
                )}
              </Label>
              <Select
                value={selectedServiceId}
                onValueChange={(val) => setSelectedServiceId(val || '')}
              >
                <SelectTrigger id="serviceSelect" className="w-full">
                  <SelectValue placeholder="Selecione um serviço">
                    {(value) => {
                      const s = availableServicesForBooking.find((item) => item.id === value);
                      return s ? `${s.name} — ${formatCurrency(s.price)}` : 'Selecione um serviço';
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {availableServicesForBooking.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-muted-foreground">
                      Nenhum serviço ativo para esta especialidade.
                    </div>
                  ) : (
                    availableServicesForBooking.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} — {formatCurrency(s.price)}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="recurrenceSelect">Recorrência</Label>
              <Select
                value={recurrence}
                onValueChange={(val) => setRecurrence((val as RecurrenceType) || 'NONE')}
              >
                <SelectTrigger id="recurrenceSelect" className="w-full">
                  <SelectValue placeholder="Selecione a recorrência">
                    {(value) => {
                      if (value === 'WEEKLY') return 'Semanal (próximas 4 semanas)';
                      if (value === 'BIWEEKLY') return 'Quinzenal (próximas 3 vezes)';
                      if (value === 'MONTHLY') return 'Mensal (próximos 3 meses)';
                      return 'Atendimento único';
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Atendimento único</SelectItem>
                  <SelectItem value="WEEKLY">Semanal (próximas 4 semanas)</SelectItem>
                  <SelectItem value="BIWEEKLY">Quinzenal (próximas 3 vezes)</SelectItem>
                  <SelectItem value="MONTHLY">Mensal (próximos 3 meses)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="clientSearchInput">Cliente</Label>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen((prev) => {
                      const next = !prev;
                      if (next && !quickName && clientSearch.trim()) {
                        setQuickName(clientSearch.trim());
                      }
                      setQuickError(null);
                      return next;
                    });
                    setShowClientSuggestions(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline underline-offset-4"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {quickAddOpen ? 'Voltar para busca' : 'Cadastro rápido'}
                </button>
              </div>

              {clientName && clientPhone && !quickAddOpen ? (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-primary/40 bg-accent/45">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <User className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                    <div className="flex flex-wrap items-baseline gap-x-2 min-w-0">
                      <span className="text-sm font-semibold text-foreground truncate">
                        {clientName}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {clientPhone}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setClientName('');
                      setClientPhone('');
                      setClientSearch('');
                      setShowClientSuggestions(true);
                    }}
                    className="text-xs font-medium text-primary hover:underline underline-offset-4 shrink-0"
                  >
                    Trocar
                  </button>
                </div>
              ) : quickAddOpen ? (
                <div className="p-3.5 rounded-xl border border-border bg-secondary/45 space-y-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    Cadastro rápido de cliente (nome e telefone obrigatórios)
                  </p>
                  {quickError && (
                    <div
                      role="alert"
                      aria-live="polite"
                      className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                    >
                      {quickError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="quickClientName" className="text-xs">
                        Nome *
                      </Label>
                      <Input
                        id="quickClientName"
                        autoComplete="off"
                        placeholder="Ex: Maria Oliveira…"
                        value={quickName}
                        onChange={(e) => setQuickName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="quickClientPhone" className="text-xs">
                        Telefone *
                      </Label>
                      <Input
                        id="quickClientPhone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="off"
                        placeholder="(11) 99999-9999…"
                        value={quickPhone}
                        onChange={(e) => setQuickPhone(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setQuickAddOpen(false);
                        setQuickError(null);
                      }}
                      className="rounded-full text-xs"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={quickBusy}
                      onClick={handleQuickCreateClient}
                      className="rounded-full text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                    >
                      {quickBusy ? 'Salvando…' : 'Salvar e selecionar'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="relative">
                    <User
                      className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
                      id="clientSearchInput"
                      name="clientSearch"
                      autoComplete="off"
                      placeholder="Buscar cliente por nome ou telefone…"
                      value={clientSearch}
                      onFocus={() => setShowClientSuggestions(true)}
                      onChange={(e) => {
                        setClientSearch(e.target.value);
                        setShowClientSuggestions(true);
                      }}
                      className="pl-9"
                    />
                  </div>

                  {showClientSuggestions && (
                    <div className="rounded-xl border border-border bg-popover shadow-md overflow-hidden max-h-52 overflow-y-auto">
                      {clientsLoading ? (
                        <div className="px-3.5 py-3 text-xs text-muted-foreground flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          Carregando clientes…
                        </div>
                      ) : filteredClients.length === 0 ? (
                        <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground">
                            Nenhuma cliente encontrada.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setQuickName(clientSearch.trim());
                              setQuickPhone('');
                              setQuickAddOpen(true);
                              setShowClientSuggestions(false);
                            }}
                            className="font-semibold text-primary hover:underline underline-offset-4"
                          >
                            + Cadastrar “{clientSearch.trim() || 'nova'}”
                          </button>
                        </div>
                      ) : (
                        <ul role="listbox" aria-label="Clientes encontradas" className="divide-y divide-border/60">
                          {filteredClients.map((c) => (
                            <li key={c.id}>
                              <button
                                type="button"
                                onClick={() => handleSelectClient(c)}
                                className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-accent/55 transition-colors text-xs sm:text-sm"
                              >
                                <span className="font-medium text-foreground truncate">
                                  {c.name}
                                </span>
                                <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                                  {c.phone}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <DialogFooter className="pt-3 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsBookOpen(false)}
                className="rounded-full"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={bookingBusy}
                className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {bookingBusy ? 'Salvando…' : 'Confirmar Agendamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Appointment Details Dialog (never opens for Visitors) */}
      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Detalhes do Atendimento
            </DialogTitle>
            <DialogDescription>
              {selectedApp ? formatDateTime(selectedApp.date) : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedApp && !isReadOnly && (
            <div className="space-y-4 pt-1">
              {detailsError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                >
                  {detailsError}
                </div>
              )}

              <div
                className={cn(
                  'px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-xs font-semibold',
                  selectedApp.status === 'CONFIRMED'
                    ? 'bg-confirmed-bg border-confirmed-border text-confirmed-fg'
                    : 'bg-pending-bg border-pending-border text-pending-fg'
                )}
              >
                <span>
                  {selectedApp.status === 'CONFIRMED'
                    ? 'Atendimento realizado'
                    : 'Aguardando confirmação do atendimento'}
                </span>
                {selectedApp.status === 'CONFIRMED' ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Clock className="h-4 w-4" aria-hidden="true" />
                )}
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3.5 rounded-xl bg-secondary/50 border border-border">
                  <dt className="text-[11px] text-muted-foreground">Cliente</dt>
                  <dd className="font-semibold text-foreground mt-0.5 truncate">
                    {selectedApp.clientName}
                  </dd>
                </div>
                <div className="p-3.5 rounded-xl bg-secondary/50 border border-border">
                  <dt className="text-[11px] text-muted-foreground">Telefone</dt>
                  <dd className="font-medium text-foreground mt-0.5 tabular-nums">
                    {selectedApp.clientPhone}
                  </dd>
                </div>
                <div className="p-3.5 rounded-xl bg-secondary/50 border border-border">
                  <dt className="text-[11px] text-muted-foreground">Profissional</dt>
                  <dd className="font-semibold text-foreground mt-0.5">
                    {selectedApp.professional.name}
                  </dd>
                </div>
                <div className="p-3.5 rounded-xl bg-secondary/50 border border-border">
                  <dt className="text-[11px] text-muted-foreground">
                    {session.role === 'ADMIN' ? 'Serviço & Valor Bruto' : 'Serviço & Meu Repasse'}
                  </dt>
                  <dd className="font-semibold text-foreground mt-0.5">
                    {selectedApp.service.name}
                  </dd>
                  <dd className="text-xs font-semibold text-primary tabular-nums mt-0.5">
                    {session.role === 'ADMIN'
                      ? formatCurrency(selectedApp.pricePaid)
                      : formatCurrency(
                          selectedApp.settledCommissionAmount ?? selectedApp.pricePaid * 0.6
                        )}
                  </dd>
                </div>
              </dl>

              {selectedApp.payoutStatus === 'SETTLED' && (
                <div className="p-3.5 rounded-xl bg-accent/60 border border-border text-accent-foreground text-xs">
                  Repasse de{' '}
                  <strong className="tabular-nums">
                    {formatCurrency(
                      selectedApp.settledCommissionAmount ??
                        selectedApp.pricePaid * (selectedApp.professional.commissionRate || 0.6)
                    )}
                  </strong>
                  {session.role === 'ADMIN' && selectedApp.professional.commissionRate > 0
                    ? ` (${formatPercent(selectedApp.professional.commissionRate)})`
                    : ''}{' '}
                  já liquidado via{' '}
                  {PAYMENT_METHOD_LABELS[selectedApp.paymentMethod || ''] ||
                    selectedApp.paymentMethod ||
                    'pagamento registrado'}
                  .
                </div>
              )}

              {confirmingCancel && (
                <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 space-y-2.5">
                  <p className="text-xs font-medium text-destructive">
                    Confirmar cancelamento deste horário? Essa ação remove o agendamento da agenda.
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={detailsBusy}
                      onClick={() => handleDeleteAppointment(selectedApp.id)}
                      className="rounded-full text-xs"
                    >
                      {detailsBusy ? 'Cancelando…' : 'Sim, cancelar horário'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmingCancel(false)}
                      className="rounded-full text-xs"
                    >
                      Manter horário
                    </Button>
                  </div>
                </div>
              )}

              <DialogFooter className="pt-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedApp.status === 'PENDING' ? (
                    <Button
                      type="button"
                      disabled={detailsBusy}
                      onClick={() => handleConfirmOccurrence(selectedApp.id, 'CONFIRMED')}
                      className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 text-xs"
                    >
                      <Check className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                      Confirmar Realizado
                    </Button>
                  ) : (
                    selectedApp.payoutStatus !== 'SETTLED' && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={detailsBusy}
                        onClick={() => handleConfirmOccurrence(selectedApp.id, 'PENDING')}
                        className="rounded-full text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        Voltar para Pendente
                      </Button>
                    )
                  )}

                  {selectedApp.payoutStatus !== 'SETTLED' && !confirmingCancel && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirmingCancel(true)}
                      className="rounded-full text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                      Cancelar
                    </Button>
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsDetailsOpen(false)}
                  className="rounded-full ml-auto text-xs"
                >
                  Fechar
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
