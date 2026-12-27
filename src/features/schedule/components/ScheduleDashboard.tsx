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
  updateAppointmentDuration,
  deleteAppointment,
  confirmAppointmentOccurrence,
  confirmDayAppointmentsBatch,
  markWhatsAppSent,
  ClientOption,
} from '@/features/schedule/actions';
import { buildConfirmationWhatsAppUrl } from '@/lib/whatsapp';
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
  Minus,
  Trash2,
  User,
  Scissors,
  Clock,
  Check,
  CheckCheck,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { ptBR } from 'date-fns/locale';
import {
  buildAppointmentIso,
  formatCurrency,
  formatDateTime,
  formatDuration,
  formatEndTime,
  formatLongDate,
  formatPercent,
  formatShortDate,
  formatTimeSlot,
  getProfessionalSpecialties,
  getSpecialtyBadgeClass,
  minutesToSlot,
  parseDateInput,
  PAYMENT_METHOD_LABELS,
  slotToMinutes,
  SPECIALTY_LABELS,
  toDateInputValue,
} from '@/lib/format';
import { fromCents, toCents } from '@/lib/money';
import { cn } from '@/lib/utils';

interface ScheduleDashboardProps {
  session: UserSession;
  initialProfessionals: Professional[];
  initialServices: Service[];
  initialClients?: ClientOption[];
  initialDateStr?: string;
}

interface AppointmentWithRelations extends Appointment {
  professional: Professional;
  service: Service;
  settledCommissionAmount?: number;
}

interface ResizeState {
  appId: string;
  profId: string;
  startY: number;
  initialDuration: number;
  previewDuration: number;
  maxDuration: number;
  slotHeight: number;
}

const BOARD_START_MINUTES = 7 * 60; // 07:00
const BOARD_END_MINUTES = 22 * 60; // 22:00 (last slot starts at 22:00, ends 22:15)
const PRIME_START_MINUTES = 8 * 60 + 30; // 08:30 (início do expediente padrão)
const PRIME_END_MINUTES = 19 * 60 + 30; // 19:30 (fim do expediente padrão)
const SLOT_STEP_MINUTES = 15;
const DESKTOP_ROW_PX = 24;

function isSeasonalSlot(slotMins: number): boolean {
  return slotMins < PRIME_START_MINUTES || slotMins > PRIME_END_MINUTES;
}

// 61 slots: 07:00, 07:15, 07:30, 07:45 ... 22:00
const TIME_SLOTS: string[] = (() => {
  const slots: string[] = [];
  for (let m = BOARD_START_MINUTES; m <= BOARD_END_MINUTES; m += SLOT_STEP_MINUTES) {
    slots.push(minutesToSlot(m));
  }
  return slots;
})();

const DURATION_OPTIONS: number[] = [
  15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 210, 240, 300, 360,
];

const QUICK_DURATION_PRESETS = [30, 45, 60, 90, 120, 180];

const CLIENT_PAYMENT_OPTIONS = [
  { value: 'PIX', label: 'PIX' },
  { value: 'CASH', label: 'Dinheiro' },
  { value: 'DEBIT_CARD', label: 'Débito' },
  { value: 'CREDIT_CARD', label: 'Crédito' },
] as const;

function snapDuration15(minutes?: number | null): number {
  const raw = typeof minutes === 'number' && !isNaN(minutes) ? minutes : 30;
  const snapped = Math.round(raw / 15) * 15;
  return Math.max(15, Math.min(360, snapped));
}

function getSlotIndexFromDate(date: Date | string): number {
  const mins = slotToMinutes(formatTimeSlot(date));
  const idx = Math.round((mins - BOARD_START_MINUTES) / SLOT_STEP_MINUTES);
  return Math.max(0, Math.min(TIME_SLOTS.length - 1, idx));
}

export default function ScheduleDashboard({
  session,
  initialProfessionals,
  initialServices,
  initialClients = [],
  initialDateStr,
}: ScheduleDashboardProps) {
  const [selectedDate, setSelectedDate] = useState<Date>(() =>
    initialDateStr ? parseDateInput(initialDateStr) : new Date()
  );
  const [appointments, setAppointments] = useState<AppointmentWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCalendar, setShowCalendar] = useState(true);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    whatsappUrl?: string | null;
    appointmentId?: string;
    whatsappSent?: boolean;
  } | null>(null);

  // Batch Close Day modal state (ADMIN only)
  const [isCloseDayOpen, setIsCloseDayOpen] = useState(false);
  const [closeDayBusy, setCloseDayBusy] = useState(false);
  const [closeDayError, setCloseDayError] = useState<string | null>(null);
  const [closeDaySelected, setCloseDaySelected] = useState<Record<string, boolean>>({});
  const [closeDayPrices, setCloseDayPrices] = useState<Record<string, string>>({});
  const [closeDayMethods, setCloseDayMethods] = useState<Record<string, string>>({});

  const [mobileProfFilter, setMobileProfFilter] = useState<string>('all');
  const [mobileViewMode, setMobileViewMode] = useState<'all' | 'booked'>('all');
  const [specialtyFilter, setSpecialtyFilter] = useState<'ALL' | ProfessionalType>('ALL');

  // Drag-to-resize state (desktop board)
  const [resizing, setResizing] = useState<ResizeState | null>(null);

  // Booking Modal State
  const [isBookOpen, setIsBookOpen] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('09:00');
  const [bookingDuration, setBookingDuration] = useState<number>(30);
  const [selectedProfId, setSelectedProfId] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('NONE');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Client search & quick registration
  const [clients, setClients] = useState<ClientOption[]>(initialClients);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientsError, setClientsError] = useState<string | null>(null);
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
  const activeServices = useMemo(
    () => initialServices.filter((s) => s.active !== false),
    [initialServices]
  );

  const roleProfessionals = useMemo(
    () =>
      initialProfessionals.filter((p) => {
        if (session.role === 'PROFESSIONAL') {
          return p.id === session.professionalId;
        }
        return true;
      }),
    [initialProfessionals, session.role, session.professionalId]
  );

  const displayedProfessionals = useMemo(
    () =>
      roleProfessionals.filter((p) =>
        specialtyFilter === 'ALL'
          ? true
          : getProfessionalSpecialties(p).includes(specialtyFilter)
      ),
    [roleProfessionals, specialtyFilter]
  );

  const loadAppointmentsData = useCallback(async (date: Date) => {
    setLoading(true);
    const dateStr = toDateInputValue(date);
    const data = await getAppointments(dateStr);
    setAppointments(data as AppointmentWithRelations[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const dateStr = toDateInputValue(selectedDate);
    getAppointments(dateStr).then((data) => {
      if (cancelled) return;
      setAppointments(data as AppointmentWithRelations[]);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedDate]);

  const shiftDate = (days: number) => {
    setSelectedDate((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + days);
      return next;
    });
  };

  const getEffectiveDuration = useCallback(
    (app: AppointmentWithRelations) => {
      if (resizing && resizing.appId === app.id) {
        return resizing.previewDuration;
      }
      return snapDuration15(app.durationMinutes ?? 30);
    },
    [resizing]
  );

  // Compute grid layout per professional (start slots + covered slots + max drag limit)
  const scheduleGridMap = useMemo(() => {
    const starts = new Map<string, { app: AppointmentWithRelations; spanSlots: number; maxMinutes: number }>();
    const covered = new Set<string>();

    for (const prof of displayedProfessionals) {
      const profApps = appointments
        .filter((a) => a.professionalId === prof.id)
        .map((app) => ({
          app,
          startIdx: getSlotIndexFromDate(app.date),
        }))
        .sort((a, b) => a.startIdx - b.startIdx);

      for (let i = 0; i < profApps.length; i++) {
        const { app, startIdx } = profApps[i];
        const nextStartIdx = i + 1 < profApps.length ? profApps[i + 1].startIdx : TIME_SLOTS.length;
        const maxSlotsUntilNext = Math.max(1, nextStartIdx - startIdx);
        const maxMinutes = Math.min(360, maxSlotsUntilNext * SLOT_STEP_MINUTES);

        const duration = getEffectiveDuration(app);
        const desiredSlots = Math.max(1, Math.round(duration / SLOT_STEP_MINUTES));
        const spanSlots = Math.min(desiredSlots, maxSlotsUntilNext);

        starts.set(`${prof.id}:${startIdx}`, { app, spanSlots, maxMinutes });
        for (let offset = 1; offset < spanSlots; offset++) {
          covered.add(`${prof.id}:${startIdx + offset}`);
        }
      }
    }

    return { starts, covered };
  }, [appointments, displayedProfessionals, getEffectiveDuration]);

  // Persist resized duration on pointer release
  const commitDurationChange = useCallback(
    async (appId: string, newDuration: number, previousDuration: number) => {
      if (newDuration === previousDuration) return;

      // Optimistic UI update
      setAppointments((prev) =>
        prev.map((a) => (a.id === appId ? { ...a, durationMinutes: newDuration } : a))
      );

      const res = await updateAppointmentDuration(appId, newDuration);
      if (res.success) {
        const target = appointments.find((a) => a.id === appId);
        const startSlot = target ? formatTimeSlot(target.date) : '';
        const endSlot = target ? formatEndTime(target.date, newDuration) : '';
        setActionFeedback({
          type: 'success',
          message: target
            ? `Duração de ${target.clientName} atualizada para ${formatDuration(newDuration)} (${startSlot} – ${endSlot}).`
            : `Duração atualizada para ${formatDuration(newDuration)}.`,
        });
      } else {
        // Revert optimistic update
        setAppointments((prev) =>
          prev.map((a) => (a.id === appId ? { ...a, durationMinutes: previousDuration } : a))
        );
        setActionFeedback({
          type: 'error',
          message: res.error || 'Não foi possível ajustar a duração do agendamento.',
        });
      }
    },
    [appointments]
  );

  // Global pointer listeners while stretching an appointment on the desktop board
  useEffect(() => {
    if (!resizing) return;

    const handlePointerMove = (e: PointerEvent) => {
      const deltaY = e.clientY - resizing.startY;
      const deltaSlots = Math.round(deltaY / resizing.slotHeight);
      const nextDuration = Math.max(
        15,
        Math.min(resizing.maxDuration, resizing.initialDuration + deltaSlots * SLOT_STEP_MINUTES)
      );
      setResizing((prev) =>
        prev && prev.previewDuration !== nextDuration
          ? { ...prev, previewDuration: nextDuration }
          : prev
      );
    };

    const handlePointerUp = () => {
      const finalState = resizing;
      setResizing(null);
      if (finalState.previewDuration !== finalState.initialDuration) {
        void commitDurationChange(
          finalState.appId,
          finalState.previewDuration,
          finalState.initialDuration
        );
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [resizing, commitDurationChange]);

  const startResize = (
    e: React.PointerEvent<HTMLDivElement>,
    app: AppointmentWithRelations,
    maxMinutes: number
  ) => {
    if (isReadOnly) return;
    e.stopPropagation();
    e.preventDefault();
    const initialDuration = snapDuration15(app.durationMinutes ?? 30);
    setResizing({
      appId: app.id,
      profId: app.professionalId,
      startY: e.clientY,
      initialDuration,
      previewDuration: initialDuration,
      maxDuration: Math.max(initialDuration, maxMinutes),
      slotHeight: DESKTOP_ROW_PX,
    });
  };

  const pickDefaultServiceForProf = useCallback(
    (profId: string) => {
      const prof = roleProfessionals.find((p) => p.id === profId);
      if (prof) {
        const specs = getProfessionalSpecialties(prof);
        const matching = activeServices.find((s) => specs.includes(s.category));
        return matching || null;
      }
      return activeServices[0] || null;
    },
    [roleProfessionals, activeServices]
  );

  const selectedBookingProf = useMemo(
    () => roleProfessionals.find((p) => p.id === selectedProfId),
    [roleProfessionals, selectedProfId]
  );

  const selectedBookingProfSpecialties = useMemo(
    () => (selectedBookingProf ? getProfessionalSpecialties(selectedBookingProf) : []),
    [selectedBookingProf]
  );

  const availableServicesForBooking = useMemo(
    () =>
      selectedBookingProf
        ? activeServices.filter((s) => selectedBookingProfSpecialties.includes(s.category))
        : activeServices,
    [selectedBookingProf, selectedBookingProfSpecialties, activeServices]
  );

  const maxBookingDurationForSlot = useMemo(
    () => Math.max(15, 23 * 60 + 45 - slotToMinutes(selectedSlot)),
    [selectedSlot]
  );

  const validDurationOptions = useMemo(() => {
    const filtered = DURATION_OPTIONS.filter((mins) => mins <= maxBookingDurationForSlot);
    return filtered.length > 0 ? filtered : [15];
  }, [maxBookingDurationForSlot]);

  const bookingEndTime = useMemo(
    () => minutesToSlot(slotToMinutes(selectedSlot) + bookingDuration),
    [selectedSlot, bookingDuration]
  );

  const loadClientsList = useCallback(
    async (silent = false) => {
      if (isReadOnly) return;
      if (!silent) {
        setClientsLoading(true);
      }
      setClientsError(null);
      try {
        const list = await getClients();
        setClients(list);
      } catch {
        setClientsError('Não foi possível carregar a lista de clientes.');
      } finally {
        setClientsLoading(false);
      }
    },
    [isReadOnly]
  );

  const openBookingModal = (slot: string, profId: string) => {
    const targetProfId = profId || displayedProfessionals[0]?.id || roleProfessionals[0]?.id || '';
    const defaultService = pickDefaultServiceForProf(targetProfId);
    const maxForSlot = Math.max(15, 23 * 60 + 45 - slotToMinutes(slot));
    setSelectedSlot(slot);
    setSelectedProfId(targetProfId);
    setSelectedServiceId(defaultService?.id || '');
    setBookingDuration(Math.min(maxForSlot, snapDuration15(defaultService?.durationMinutes ?? 30)));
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
    void loadClientsList(clients.length > 0);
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
      durationMinutes: bookingDuration,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      professionalId: selectedProfId,
      serviceId: selectedServiceId,
      recurrence,
    });

    setBookingBusy(false);

    if (result.success) {
      const bookedProf = roleProfessionals.find((p) => p.id === selectedProfId);
      const bookedService = activeServices.find((s) => s.id === selectedServiceId);
      const confirmUrl = buildConfirmationWhatsAppUrl({
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
        professionalName: bookedProf?.name || 'Trinitá Studio',
        serviceName: bookedService?.name || 'Atendimento',
        date: dateIso,
        durationMinutes: bookingDuration,
        recurrence,
      });

      setIsBookOpen(false);
      setActionFeedback({
        type: 'success',
        message: `Agendamento de ${clientName.trim()} confirmado das ${selectedSlot} às ${bookingEndTime} (${formatDuration(bookingDuration)}).`,
        whatsappUrl: confirmUrl,
        appointmentId: result.appointment?.id,
        whatsappSent: false,
      });
      loadAppointmentsData(selectedDate);
    } else {
      setFormError(result.error || 'Não foi possível salvar o agendamento.');
    }
  };

  const handleOpenWhatsApp = async (appointmentId: string, url: string | null) => {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');

    const nowIso = new Date();
    setAppointments((prev) =>
      prev.map((a) => (a.id === appointmentId ? { ...a, confirmationSentAt: nowIso } : a))
    );
    setSelectedApp((prev) =>
      prev && prev.id === appointmentId ? { ...prev, confirmationSentAt: nowIso } : prev
    );
    setActionFeedback((prev) =>
      prev && prev.appointmentId === appointmentId ? { ...prev, whatsappSent: true } : prev
    );

    await markWhatsAppSent(appointmentId, 'confirmation');
  };

  const handleDetailsDurationUpdate = async (newDuration: number) => {
    if (!selectedApp) return;
    const clamped = Math.max(15, Math.min(360, Math.round(newDuration / 15) * 15));
    if (clamped === snapDuration15(selectedApp.durationMinutes ?? 30)) return;

    setDetailsBusy(true);
    setDetailsError(null);
    const res = await updateAppointmentDuration(selectedApp.id, clamped);
    setDetailsBusy(false);

    if (res.success) {
      setSelectedApp((prev) => (prev ? { ...prev, durationMinutes: clamped } : prev));
      setAppointments((prev) =>
        prev.map((a) => (a.id === selectedApp.id ? { ...a, durationMinutes: clamped } : a))
      );
      setActionFeedback({
        type: 'success',
        message: `Duração ajustada para ${formatDuration(clamped)} (término às ${formatEndTime(selectedApp.date, clamped)}).`,
      });
    } else {
      setDetailsError(res.error || 'Não foi possível atualizar a duração.');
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

  const visibleProfIds = useMemo(
    () => new Set(displayedProfessionals.map((p) => p.id)),
    [displayedProfessionals]
  );
  const visibleAppointments = useMemo(
    () => appointments.filter((a) => visibleProfIds.has(a.professionalId)),
    [appointments, visibleProfIds]
  );
  const confirmedCount = visibleAppointments.filter((a) => a.status === 'CONFIRMED').length;
  const pendingCount = visibleAppointments.length - confirmedCount;

  const pendingAppointmentsForDay = useMemo(
    () =>
      appointments
        .filter((a) => a.status === 'PENDING')
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [appointments]
  );

  const openCloseDayModal = () => {
    const checks: Record<string, boolean> = {};
    const prices: Record<string, string> = {};
    const methods: Record<string, string> = {};
    for (const app of pendingAppointmentsForDay) {
      checks[app.id] = true;
      prices[app.id] = (app.pricePaid ?? app.service.price ?? 0).toFixed(2);
      methods[app.id] = app.clientPaymentMethod || 'PIX';
    }
    setCloseDaySelected(checks);
    setCloseDayPrices(prices);
    setCloseDayMethods(methods);
    setCloseDayError(null);
    setIsCloseDayOpen(true);
  };

  const closeDaySummary = useMemo(() => {
    let selectedCount = 0;
    let totalCents = 0;
    const byMethodCents: Record<string, number> = {
      PIX: 0,
      CASH: 0,
      DEBIT_CARD: 0,
      CREDIT_CARD: 0,
    };

    for (const app of pendingAppointmentsForDay) {
      if (!closeDaySelected[app.id]) continue;
      selectedCount += 1;
      const val = parseFloat((closeDayPrices[app.id] || '0').replace(',', '.')) || 0;
      const cents = toCents(val);
      totalCents += cents;
      const method = closeDayMethods[app.id] || 'PIX';
      byMethodCents[method] = (byMethodCents[method] ?? 0) + cents;
    }

    return {
      selectedCount,
      total: fromCents(totalCents),
      byMethod: {
        PIX: fromCents(byMethodCents.PIX),
        CASH: fromCents(byMethodCents.CASH),
        DEBIT_CARD: fromCents(byMethodCents.DEBIT_CARD),
        CREDIT_CARD: fromCents(byMethodCents.CREDIT_CARD),
      },
    };
  }, [pendingAppointmentsForDay, closeDaySelected, closeDayPrices, closeDayMethods]);

  const handleConfirmCloseDay = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloseDayError(null);

    const chosen = pendingAppointmentsForDay.filter((app) => closeDaySelected[app.id]);
    if (chosen.length === 0) {
      setCloseDayError('Marque ao menos um atendimento realizado para fechar o dia.');
      return;
    }

    const items = chosen.map((app) => ({
      id: app.id,
      pricePaid: parseFloat((closeDayPrices[app.id] || '0').replace(',', '.')) || 0,
      clientPaymentMethod: closeDayMethods[app.id] || 'PIX',
    }));

    if (items.some((item) => item.pricePaid <= 0)) {
      setCloseDayError('Todos os atendimentos marcados devem ter um valor maior que zero.');
      return;
    }

    setCloseDayBusy(true);
    const res = await confirmDayAppointmentsBatch(items);
    setCloseDayBusy(false);

    if (res.success) {
      const count = res.confirmedCount ?? items.length;
      setIsCloseDayOpen(false);
      setActionFeedback({
        type: 'success',
        message: `Dia fechado! ${count} ${count === 1 ? 'atendimento confirmado' : 'atendimentos confirmados'} (${formatCurrency(closeDaySummary.total)}) e lançados no fechamento da semana.`,
      });
      loadAppointmentsData(selectedDate);
    } else {
      setCloseDayError(res.error || 'Não foi possível fechar os atendimentos do dia.');
    }
  };

  const mobileFilteredProfessionals = useMemo(
    () =>
      mobileProfFilter === 'all'
        ? displayedProfessionals
        : displayedProfessionals.filter((p) => p.id === mobileProfFilter),
    [displayedProfessionals, mobileProfFilter]
  );

  const mobileAppointments = useMemo(
    () =>
      visibleAppointments
        .filter((a) => mobileProfFilter === 'all' || a.professionalId === mobileProfFilter)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [visibleAppointments, mobileProfFilter]
  );

  // Full mobile chronological timeline (shows all 30-min slots + any :15/:45 slot with a booking)
  const mobileTimeline = useMemo(() => {
    const slotSet = new Set<number>();
    for (let m = BOARD_START_MINUTES; m <= BOARD_END_MINUTES; m += 30) {
      slotSet.add(m);
    }
    for (const app of mobileAppointments) {
      const startMins = slotToMinutes(formatTimeSlot(app.date));
      slotSet.add(startMins);
    }
    const sortedMins = Array.from(slotSet).sort((a, b) => a - b);

    const isSingleProf = mobileFilteredProfessionals.length === 1;

    return sortedMins
      .map((slotMins) => {
        const slot = minutesToSlot(slotMins);
        const startingApps = mobileAppointments.filter(
          (app) => slotToMinutes(formatTimeSlot(app.date)) === slotMins
        );

        // Determine which professionals are occupied during this slot
        const busyProfIds = new Set<string>();
        for (const app of mobileAppointments) {
          const appStart = slotToMinutes(formatTimeSlot(app.date));
          const appEnd = appStart + snapDuration15(app.durationMinutes ?? 30);
          if (slotMins >= appStart && slotMins < appEnd) {
            busyProfIds.add(app.professionalId);
          }
        }

        // For a single professional view, skip intermediate slots that are already covered by an ongoing card above
        const isCoveredSingleProf =
          isSingleProf && startingApps.length === 0 && busyProfIds.size > 0;

        const freeProfs = mobileFilteredProfessionals.filter((p) => !busyProfIds.has(p.id));

        return {
          slot,
          slotMins,
          startingApps,
          freeProfs,
          isCoveredSingleProf,
        };
      })
      .filter((entry) => !entry.isCoveredSingleProf);
  }, [mobileAppointments, mobileFilteredProfessionals]);

  const getAppointmentStyle = (app: AppointmentWithRelations) => {
    if (isReadOnly) {
      return 'bg-card/90 border-border text-muted-foreground';
    }
    if (app.status === 'CONFIRMED') {
      return 'bg-confirmed-bg border-confirmed-border text-confirmed-fg shadow-2xs';
    }
    const cardType =
      specialtyFilter !== 'ALL' && getProfessionalSpecialties(app.professional).includes(specialtyFilter)
        ? specialtyFilter
        : app.service?.category || app.professional.type;
    return cn(getSpecialtyBadgeClass(cardType), 'shadow-2xs');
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

  const getColumnAreaType = useCallback(
    (prof: Professional): ProfessionalType =>
      specialtyFilter !== 'ALL' ? specialtyFilter : prof.type,
    [specialtyFilter]
  );

  const areaGroups = useMemo(() => {
    const groups: { type: ProfessionalType; label: string; count: number }[] = [];
    const areaLabels: Record<ProfessionalType, string> = {
      MANICURE: 'Manicure',
      HAIRDRESSER: 'Cabeleireira',
      DEPILATION: 'Depilação',
    };
    displayedProfessionals.forEach((prof) => {
      const colType = getColumnAreaType(prof);
      const last = groups[groups.length - 1];
      if (last && last.type === colType) {
        last.count += 1;
      } else {
        groups.push({
          type: colType,
          label: areaLabels[colType],
          count: 1,
        });
      }
    });
    return groups;
  }, [displayedProfessionals, getColumnAreaType]);

  const isLastInAreaGroup = (index: number) => {
    const current = displayedProfessionals[index];
    const next = displayedProfessionals[index + 1];
    return Boolean(
      next && current && getColumnAreaType(next) !== getColumnAreaType(current)
    );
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
            <>
              {session.role === 'ADMIN' && pendingAppointmentsForDay.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={openCloseDayModal}
                  className="rounded-full border-primary/35 bg-card hover:bg-accent/50 text-foreground px-3.5 h-10 text-xs sm:text-sm font-medium"
                >
                  <CheckCheck className="h-4 w-4 mr-1.5 text-primary" aria-hidden="true" />
                  Fechar o Dia ({pendingAppointmentsForDay.length})
                </Button>
              )}
              <Button
                type="button"
                onClick={() => openBookingModal('09:00', displayedProfessionals[0]?.id || '')}
                className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-10 font-medium"
              >
                <Plus className="h-4 w-4 mr-1.5" aria-hidden="true" />
                Novo Agendamento
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Visitor public notice (WhatsApp / Instagram read-only mode) */}
      {isReadOnly && (
        <div className="rounded-2xl border border-primary/25 bg-accent/35 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-foreground">
              Consulta de horários disponíveis — somente visualização
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Filtre por <strong>Manicure</strong>, <strong>Cabeleireira</strong> ou{' '}
              <strong>Depilação</strong> para ver os horários livres. Visitantes não fazem
              agendamentos pelo site — encontrou um horário livre? Chame o Trinitá Studio no
              WhatsApp para reservar!
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border text-[11px] font-semibold text-foreground shrink-0 self-start sm:self-center">
            <Lock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Reserva via WhatsApp do salão
          </span>
        </div>
      )}

      {/* Status feedback banner (with 1-click WhatsApp confirmation when just booked) */}
      {actionFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm',
            actionFeedback.type === 'success'
              ? 'bg-confirmed-bg border-confirmed-border text-confirmed-fg'
              : 'bg-destructive/10 border-destructive/30 text-destructive'
          )}
        >
          <span>{actionFeedback.message}</span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actionFeedback.whatsappUrl && actionFeedback.appointmentId && (
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  handleOpenWhatsApp(
                    actionFeedback.appointmentId!,
                    actionFeedback.whatsappUrl!
                  )
                }
                className="rounded-full h-8 px-3.5 text-xs font-semibold bg-whatsapp-bg hover:bg-whatsapp-hover text-whatsapp-fg border-0"
              >
                <MessageCircle className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                {actionFeedback.whatsappSent
                  ? 'Reenviar Confirmação no WhatsApp ✓'
                  : 'Enviar Confirmação no WhatsApp'}
              </Button>
            )}
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="text-xs font-semibold underline underline-offset-4 hover:opacity-80 shrink-0"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-3.5 items-start">
        {/* LEFT RAIL: Compact Calendar + Daily Summary */}
        {showCalendar && (
          <aside className="w-full lg:w-52 shrink-0 space-y-3">
            <div className="rounded-2xl border border-border bg-card p-1.5 flex justify-center">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(date) => date && setSelectedDate(date)}
                locale={ptBR}
                className="bg-transparent p-1 [--cell-size:--spacing(6)]"
              />
            </div>

            <div className="rounded-2xl border border-border bg-card p-3 space-y-2.5">
              {isReadOnly ? (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">Ocupados hoje</span>
                  <span className="text-base font-bold tabular-nums text-foreground">
                    {visibleAppointments.length}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-3 divide-x divide-border text-center">
                  <div className="px-1">
                    <div className="text-base font-bold tabular-nums text-foreground">
                      {visibleAppointments.length}
                    </div>
                    <div className="text-[10px] text-muted-foreground">Total</div>
                  </div>
                  <div className="px-1">
                    <div className="text-base font-bold tabular-nums text-confirmed-fg">
                      {confirmedCount}
                    </div>
                    <div className="text-[10px] text-muted-foreground">Feitos</div>
                  </div>
                  <div className="px-1">
                    <div className="text-base font-bold tabular-nums text-pending-fg">
                      {pendingCount}
                    </div>
                    <div className="text-[10px] text-muted-foreground">Pendentes</div>
                  </div>
                </div>
              )}

              {!isReadOnly && (
                <div className="pt-2.5 border-t border-border grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px]">
                  <div className="flex items-center gap-1.5 text-foreground truncate">
                    <span
                      className="w-2 h-2 rounded-full bg-manicure-fg shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">Manicure</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-foreground truncate">
                    <span
                      className="w-2 h-2 rounded-full bg-hair-fg shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">Cabelo</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-foreground truncate">
                    <span
                      className="w-2 h-2 rounded-full bg-depilation-fg shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">Depilação</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-foreground font-medium truncate">
                    <span
                      className="w-2 h-2 rounded-full bg-confirmed-fg shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">Realizado</span>
                  </div>
                </div>
              )}

              {isReadOnly && (
                <p className="text-[11px] text-muted-foreground leading-snug pt-2 border-t border-border">
                  Dados pessoais permanecem ocultos no modo visitante.
                </p>
              )}
            </div>
          </aside>
        )}

        {/* RIGHT PANEL */}
        <section className="flex-1 min-w-0 w-full space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {roleProfessionals.length > 1 ? (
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
            ) : (
              <div />
            )}

            <button
              type="button"
              onClick={() => setShowCalendar((prev) => !prev)}
              aria-pressed={!showCalendar}
              title={showCalendar ? 'Recolher calendário lateral' : 'Mostrar calendário lateral'}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
            >
              {showCalendar ? (
                <>
                  <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
                  Expandir grade
                </>
              ) : (
                <>
                  <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Calendário
                </>
              )}
            </button>
          </div>

          {/* MOBILE VIEW */}
          <div className="md:hidden space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Modo de visualização no celular"
                className="inline-flex rounded-full border border-border bg-card p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setMobileViewMode('all')}
                  aria-pressed={mobileViewMode === 'all'}
                  className={cn(
                    'px-3 py-1.5 rounded-full font-medium transition-colors',
                    mobileViewMode === 'all'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Todos os horários
                </button>
                <button
                  type="button"
                  onClick={() => setMobileViewMode('booked')}
                  aria-pressed={mobileViewMode === 'booked'}
                  className={cn(
                    'px-3 py-1.5 rounded-full font-medium transition-colors',
                    mobileViewMode === 'booked'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Só marcados ({mobileAppointments.length})
                </button>
              </div>
            </div>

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
              ) : mobileViewMode === 'booked' ? (
                mobileAppointments.length === 0 ? (
                  <div className="text-center py-14 px-6 space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Nenhum atendimento marcado para {formatShortDate(selectedDate)}.
                    </p>
                    {!isReadOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          openBookingModal(
                            '09:00',
                            mobileProfFilter !== 'all'
                              ? mobileProfFilter
                              : displayedProfessionals[0]?.id || ''
                          )
                        }
                        className="rounded-full"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                        Agendar horário
                      </Button>
                    )}
                  </div>
                ) : (
                  mobileAppointments.map((app) => {
                    const dur = snapDuration15(app.durationMinutes ?? 30);
                    const startLabel = formatTimeSlot(app.date);
                    const endLabel = formatEndTime(app.date, dur);
                    return isReadOnly ? (
                      <div key={app.id} className="p-3.5 flex items-start gap-3">
                        <div className="w-14 shrink-0 pt-0.5 text-center">
                          <div className="text-sm font-semibold tabular-nums text-foreground">
                            {startLabel}
                          </div>
                          <div className="text-[10px] tabular-nums text-muted-foreground">
                            até {endLabel}
                          </div>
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
                            {app.professional.name.split(' ')[0]} · {formatDuration(dur)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => openDetailsModal(app)}
                        className="w-full text-left p-3.5 flex items-start gap-3 hover:bg-secondary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <div className="w-14 shrink-0 pt-0.5 text-center">
                          <div className="text-sm font-semibold tabular-nums text-foreground">
                            {startLabel}
                          </div>
                          <div className="text-[10px] tabular-nums text-muted-foreground">
                            até {endLabel}
                          </div>
                        </div>
                        <div
                          className={cn(
                            'flex-1 min-w-0 rounded-xl border p-3',
                            getAppointmentStyle(app)
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm truncate">{app.clientName}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-medium tabular-nums opacity-85">
                                {formatDuration(dur)}
                              </span>
                              {app.status === 'CONFIRMED' && (
                                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                              )}
                            </div>
                          </div>
                          <div className="text-xs opacity-90 truncate mt-0.5">
                            {app.service.name} · {app.professional.name.split(' ')[0]}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )
              ) : (
                // Full chronological timeline (free + occupied slots)
                mobileTimeline.map(({ slot, slotMins, startingApps, freeProfs }) => {
                  const defaultFreeProfId =
                    mobileProfFilter !== 'all'
                      ? mobileProfFilter
                      : freeProfs[0]?.id || displayedProfessionals[0]?.id || '';
                  const seasonal = isSeasonalSlot(slotMins);

                  if (startingApps.length === 0) {
                    // Free slot row (extra compact for seasonal hours < 08:30 or > 19:30)
                    return isReadOnly ? (
                      <div
                        key={slot}
                        className={cn(
                          'px-3.5 flex items-center justify-between gap-3',
                          seasonal ? 'py-1 bg-secondary/25 opacity-70' : 'py-2 bg-card'
                        )}
                      >
                        <span
                          className={cn(
                            'w-12 tabular-nums text-muted-foreground',
                            seasonal ? 'text-[10px]' : 'text-xs font-medium'
                          )}
                        >
                          {slot}
                        </span>
                        <span
                          className={cn(
                            'flex-1 font-medium',
                            seasonal
                              ? 'text-[10px] text-muted-foreground/75'
                              : 'text-xs text-confirmed-fg/80'
                          )}
                        >
                          {seasonal
                            ? 'Horário sazonal'
                            : freeProfs.length > 0
                              ? mobileFilteredProfessionals.length > 1
                                ? `Disponível (${freeProfs.length})`
                                : 'Horário livre'
                              : 'Ocupado'}
                        </span>
                      </div>
                    ) : (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => openBookingModal(slot, defaultFreeProfId)}
                        className={cn(
                          'w-full px-3.5 flex items-center justify-between gap-3 text-left hover:bg-secondary/45 active:bg-secondary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                          seasonal ? 'py-1 bg-secondary/20' : 'py-2.5'
                        )}
                      >
                        <span
                          className={cn(
                            'w-12 tabular-nums text-muted-foreground',
                            seasonal ? 'text-[10px] font-medium opacity-75' : 'text-xs font-semibold'
                          )}
                        >
                          {slot}
                        </span>
                        <span
                          className={cn(
                            'flex-1',
                            seasonal
                              ? 'text-[10px] text-muted-foreground/65'
                              : 'text-xs text-muted-foreground/85'
                          )}
                        >
                          {seasonal
                            ? 'Horário sazonal (extra)'
                            : freeProfs.length > 0
                              ? mobileFilteredProfessionals.length > 1
                                ? `Livre (${freeProfs.length} ${freeProfs.length === 1 ? 'profissional' : 'profissionais'})`
                                : 'Horário livre'
                              : 'Todas ocupadas neste horário'}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 font-semibold text-primary shrink-0',
                            seasonal ? 'text-[10px] opacity-75' : 'text-[11px]'
                          )}
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          {!seasonal && 'Agendar'}
                        </span>
                      </button>
                    );
                  }

                  // Slot with one or more starting appointments
                  return (
                    <div key={slot} className="p-3 bg-secondary/20 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold tabular-nums text-foreground">
                          {slot}
                        </span>
                        {!isReadOnly && freeProfs.length > 0 && mobileFilteredProfessionals.length > 1 && (
                          <button
                            type="button"
                            onClick={() => openBookingModal(slot, freeProfs[0].id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline underline-offset-4"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            Encaixar ({freeProfs.length} {freeProfs.length === 1 ? 'livre' : 'livres'})
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        {startingApps.map((app) => {
                          const dur = snapDuration15(app.durationMinutes ?? 30);
                          const endLabel = formatEndTime(app.date, dur);
                          return isReadOnly ? (
                            <div
                              key={app.id}
                              className={cn(
                                'rounded-xl border p-3',
                                getAppointmentStyle(app)
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                                <span className="inline-flex items-center gap-1.5">
                                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Horário Reservado
                                </span>
                                <span className="tabular-nums opacity-85">
                                  {slot} – {endLabel}
                                </span>
                              </div>
                              <div className="text-xs opacity-85 truncate mt-0.5">
                                {app.professional.name} · {formatDuration(dur)}
                              </div>
                            </div>
                          ) : (
                            <button
                              key={app.id}
                              type="button"
                              onClick={() => openDetailsModal(app)}
                              className={cn(
                                'w-full text-left rounded-xl border p-3 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                getAppointmentStyle(app)
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-sm truncate">
                                  {app.clientName}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[11px] font-semibold tabular-nums">
                                    {slot}–{endLabel}
                                  </span>
                                  {app.status === 'CONFIRMED' && (
                                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  )}
                                </div>
                              </div>
                              <div className="text-xs opacity-90 truncate mt-0.5">
                                {app.service.name} · {app.professional.name} · {formatDuration(dur)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* DESKTOP VIEW (15-min grid with rowSpan & drag-to-stretch) */}
          <div
            className={cn(
              'hidden md:block rounded-2xl border border-border bg-card overflow-hidden',
              resizing && 'select-none cursor-ns-resize'
            )}
          >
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

                  <thead className="sticky top-0 z-20 shadow-2xs">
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
                        className="bg-secondary/95 text-center font-semibold text-xs text-muted-foreground border-r border-border py-2 px-1"
                      >
                        Hora
                      </th>
                      {displayedProfessionals.map((prof, idx) => {
                        const areaDivider = isLastInAreaGroup(idx);
                        const colType = getColumnAreaType(prof);
                        const allSpecs = getProfessionalSpecialties(prof);
                        const extraSpecs = allSpecs.filter((s) => s !== colType);

                        return (
                          <th
                            key={prof.id}
                            scope="col"
                            className={cn(
                              'text-center py-2 px-1.5 border-r last:border-r-0 border-border/75',
                              getAreaHeadClass(colType),
                              areaDivider && 'border-r-2 border-r-border'
                            )}
                          >
                            <div
                              className="text-xs sm:text-sm font-semibold text-foreground truncate"
                              title={`${prof.name} (${allSpecs.map((s) => SPECIALTY_LABELS[s]).join(' · ')})`}
                            >
                              {prof.name}
                            </div>
                            {extraSpecs.length > 0 && (
                              <div className="text-[10px] font-medium text-muted-foreground truncate mt-0.5">
                                + {extraSpecs.map((s) => SPECIALTY_LABELS[s]).join(', ')}
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody>
                    {TIME_SLOTS.map((slot, slotIdx) => {
                      const slotMins = BOARD_START_MINUTES + slotIdx * SLOT_STEP_MINUTES;
                      const isHour = slot.endsWith(':00');
                      const isHalfHour = slot.endsWith(':30');
                      const rowHasBooking = displayedProfessionals.some(
                        (p) =>
                          scheduleGridMap.starts.has(`${p.id}:${slotIdx}`) ||
                          scheduleGridMap.covered.has(`${p.id}:${slotIdx}`)
                      );
                      const isSlimSeasonal = isSeasonalSlot(slotMins) && !rowHasBooking;

                      return (
                        <tr
                          key={slot}
                          className={cn(
                            isSlimSeasonal ? 'h-3.5' : 'h-6',
                            isHour
                              ? 'border-t border-border/80'
                              : isHalfHour
                                ? 'border-t border-border/45'
                                : 'border-t border-dashed border-border/25'
                          )}
                        >
                          <td
                            className={cn(
                              'text-center tabular-nums border-r border-border px-1 select-none align-middle leading-none',
                              isSlimSeasonal
                                ? 'bg-secondary/30 text-[9px] text-muted-foreground/45'
                                : cn(
                                    'bg-card',
                                    isHour
                                      ? 'text-[11px] font-semibold text-foreground/80'
                                      : isHalfHour
                                        ? 'text-[10px] font-medium text-muted-foreground'
                                        : 'text-[9px] text-muted-foreground/55'
                                  )
                            )}
                          >
                            {isSlimSeasonal
                              ? isHour || isHalfHour
                                ? slot
                                : ''
                              : isHour || isHalfHour
                                ? slot
                                : `:${slot.slice(3)}`}
                          </td>

                          {displayedProfessionals.map((prof, idx) => {
                            const cellKey = `${prof.id}:${slotIdx}`;
                            if (scheduleGridMap.covered.has(cellKey)) {
                              return null;
                            }

                            const startEntry = scheduleGridMap.starts.get(cellKey);
                            const colType = getColumnAreaType(prof);
                            const areaDivider = isLastInAreaGroup(idx);

                            if (startEntry) {
                              const { app, spanSlots, maxMinutes } = startEntry;
                              const effectiveDuration = getEffectiveDuration(app);
                              const endLabel = formatEndTime(app.date, effectiveDuration);
                              const isResizingThis = resizing?.appId === app.id;
                              const isCompactCard = spanSlots === 1;
                              const minHeightPx = spanSlots * DESKTOP_ROW_PX - 4;

                              return (
                                <td
                                  key={prof.id}
                                  rowSpan={spanSlots}
                                  className={cn(
                                    'border-r last:border-r-0 border-border/55 p-0.5 align-top',
                                    getAreaCellClass(colType),
                                    areaDivider && 'border-r-2 border-r-border'
                                  )}
                                >
                                  {isReadOnly ? (
                                    <div
                                      style={{ minHeight: `${minHeightPx}px` }}
                                      className={cn(
                                        'h-full w-full text-left px-2 py-1 rounded-lg border select-none min-w-0 flex flex-col justify-between',
                                        getAppointmentStyle(app)
                                      )}
                                    >
                                      <div className="flex items-center justify-between gap-1 text-[11px] font-semibold min-w-0">
                                        <span className="inline-flex items-center gap-1 truncate">
                                          <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                          <span className="truncate">Ocupado</span>
                                        </span>
                                        <span className="text-[10px] tabular-nums opacity-80 shrink-0">
                                          {slot}–{endLabel}
                                        </span>
                                      </div>
                                      {!isCompactCard && (
                                        <div className="text-[10px] opacity-75 truncate">
                                          Indisponível · {formatDuration(effectiveDuration)}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div
                                      style={{ minHeight: `${minHeightPx}px` }}
                                      className={cn(
                                        'h-full w-full rounded-lg border min-w-0 flex flex-col overflow-hidden transition-shadow',
                                        getAppointmentStyle(app),
                                        isResizingThis && 'ring-2 ring-primary shadow-md z-10'
                                      )}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => openDetailsModal(app)}
                                        title={`${app.clientName} — ${app.service.name} (${slot} às ${endLabel}, ${formatDuration(effectiveDuration)})`}
                                        className={cn(
                                          'flex-1 w-full text-left px-2 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring min-w-0 flex flex-col justify-start',
                                          isCompactCard ? 'py-0.5' : 'pt-1.5 pb-0.5'
                                        )}
                                      >
                                        <div className="flex items-center justify-between gap-1 min-w-0">
                                          <span className="font-semibold text-xs truncate leading-tight">
                                            {app.clientName}
                                          </span>
                                          {app.status === 'CONFIRMED' && (
                                            <Check
                                              className="h-3.5 w-3.5 shrink-0"
                                              aria-hidden="true"
                                            />
                                          )}
                                        </div>
                                        {!isCompactCard && (
                                          <>
                                            <div className="text-[11px] opacity-90 truncate mt-0.5 flex items-center gap-1 min-w-0 leading-tight">
                                              <Scissors
                                                className="h-2.5 w-2.5 shrink-0 opacity-75"
                                                aria-hidden="true"
                                              />
                                              <span className="truncate">{app.service.name}</span>
                                            </div>
                                            <div className="text-[10px] font-medium tabular-nums opacity-80 mt-0.5 truncate">
                                              {slot}–{endLabel} ({formatDuration(effectiveDuration)})
                                            </div>
                                          </>
                                        )}
                                      </button>

                                      {/* Bottom drag-to-stretch handle (15-min increments) */}
                                      <div
                                        role="separator"
                                        aria-orientation="horizontal"
                                        aria-label={`Arrastar para ajustar duração de ${app.clientName} (atual: ${formatDuration(effectiveDuration)})`}
                                        title="Arraste para esticar ou diminuir o horário (15 em 15 min)"
                                        onPointerDown={(e) => startResize(e, app, maxMinutes)}
                                        className="h-2.5 w-full shrink-0 cursor-ns-resize touch-none flex items-center justify-center group/handle hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
                                      >
                                        <span className="w-7 h-0.5 rounded-full bg-current opacity-35 group-hover/handle:opacity-80 transition-opacity" />
                                      </div>
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            // Empty 15-min slot cell (slim for seasonal hours < 08:30 or > 19:30)
                            return (
                              <td
                                key={prof.id}
                                className={cn(
                                  'border-r last:border-r-0 border-border/55 px-0.5 py-0 align-middle',
                                  isSlimSeasonal ? 'bg-secondary/20' : getAreaCellClass(colType),
                                  areaDivider && 'border-r-2 border-r-border'
                                )}
                              >
                                {isReadOnly ? (
                                  <div
                                    className={cn(
                                      'w-full rounded-sm flex items-center justify-center text-[9px] text-confirmed-fg/65 font-medium select-none',
                                      isSlimSeasonal ? 'h-3' : 'h-5'
                                    )}
                                  >
                                    {!isSlimSeasonal && (isHour || isHalfHour) ? 'Livre' : ''}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openBookingModal(slot, prof.id)}
                                    aria-label={`Agendar ${prof.name} às ${slot}`}
                                    className={cn(
                                      'w-full rounded-sm flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group',
                                      isSlimSeasonal ? 'h-3' : 'h-5',
                                      getAreaSlotHoverClass(colType)
                                    )}
                                  >
                                    <Plus
                                      className={cn(
                                        'text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity',
                                        isSlimSeasonal ? 'h-2.5 w-2.5' : 'h-3 w-3'
                                      )}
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
        <DialogContent className="sm:max-w-lg rounded-2xl bg-card border-border text-card-foreground overscroll-contain max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Novo Agendamento
            </DialogTitle>
            <DialogDescription>
              <strong className="text-foreground tabular-nums">
                {selectedSlot} – {bookingEndTime}
              </strong>{' '}
              ({formatDuration(bookingDuration)}) em{' '}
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

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="slotSelect">Início</Label>
                  <Select
                    value={selectedSlot}
                    onValueChange={(val) => {
                      if (!val) return;
                      setSelectedSlot(val);
                      const maxForNext = Math.max(15, 23 * 60 + 45 - slotToMinutes(val));
                      setBookingDuration((prev) => Math.min(prev, maxForNext));
                    }}
                  >
                    <SelectTrigger id="slotSelect" className="w-full tabular-nums">
                      <SelectValue placeholder="Início" />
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
                  <Label htmlFor="endTimeSelect">Término</Label>
                  <Select
                    value={String(bookingDuration)}
                    onValueChange={(val) => val && setBookingDuration(Number(val))}
                  >
                    <SelectTrigger id="endTimeSelect" className="w-full tabular-nums">
                      <SelectValue placeholder="Término">
                        {() => `${bookingEndTime} (${formatDuration(bookingDuration)})`}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {validDurationOptions.map((mins) => {
                        const endStr = minutesToSlot(slotToMinutes(selectedSlot) + mins);
                        return (
                          <SelectItem key={mins} value={String(mins)}>
                            {endStr} ({formatDuration(mins)})
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Quick 15-min / standard duration pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground mr-0.5">Duração rápida:</span>
                {QUICK_DURATION_PRESETS.filter((mins) => mins <= maxBookingDurationForSlot).map((mins) => {
                  const active = bookingDuration === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setBookingDuration(mins)}
                      aria-pressed={active}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-[11px] font-semibold border tabular-nums transition-colors',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-secondary/60 text-muted-foreground border-border hover:text-foreground'
                      )}
                    >
                      {formatDuration(mins)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profSelect">Profissional</Label>
              <Select
                value={selectedProfId}
                onValueChange={(val) => {
                  const nextId = val || '';
                  setSelectedProfId(nextId);
                  if (nextId) {
                    const defSvc = pickDefaultServiceForProf(nextId);
                    setSelectedServiceId(defSvc?.id || '');
                    if (defSvc) {
                      setBookingDuration(snapDuration15(defSvc.durationMinutes ?? 30));
                    }
                  }
                }}
              >
                <SelectTrigger id="profSelect" className="w-full">
                  <SelectValue placeholder="Selecione a profissional">
                    {(value) => {
                      const p = roleProfessionals.find((item) => item.id === value);
                      if (!p) return 'Selecione a profissional';
                      const specs = getProfessionalSpecialties(p)
                        .map((s) => SPECIALTY_LABELS[s])
                        .join(' · ');
                      return `${p.name} (${specs})`;
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {roleProfessionals.map((p) => {
                    const specs = getProfessionalSpecialties(p)
                      .map((s) => SPECIALTY_LABELS[s])
                      .join(' · ');
                    return (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({specs})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="serviceSelect">
                Serviço
                {selectedBookingProfSpecialties.length > 0 && (
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                    (
                    {selectedBookingProfSpecialties
                      .map((s) => SPECIALTY_LABELS[s])
                      .join(' · ')}
                    )
                  </span>
                )}
              </Label>
              <Select
                value={selectedServiceId}
                onValueChange={(val) => {
                  const nextSvcId = val || '';
                  setSelectedServiceId(nextSvcId);
                  const svc = availableServicesForBooking.find((s) => s.id === nextSvcId);
                  if (svc) {
                    setBookingDuration(snapDuration15(svc.durationMinutes ?? 30));
                  }
                }}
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
                      ) : clientsError ? (
                        <div className="px-3.5 py-3 flex items-center justify-between gap-2 text-xs">
                          <span className="text-destructive">{clientsError}</span>
                          <button
                            type="button"
                            onClick={() => void loadClientsList(false)}
                            className="font-semibold text-primary hover:underline underline-offset-4 shrink-0"
                          >
                            Tentar novamente
                          </button>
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
        <DialogContent className="sm:max-w-lg rounded-2xl bg-card border-border text-card-foreground overscroll-contain max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-semibold">
              Detalhes do Atendimento
            </DialogTitle>
            <DialogDescription className="tabular-nums">
              {selectedApp
                ? `${formatDateTime(selectedApp.date)} até ${formatEndTime(
                    selectedApp.date,
                    snapDuration15(selectedApp.durationMinutes ?? 30)
                  )} (${formatDuration(snapDuration15(selectedApp.durationMinutes ?? 30))})`
                : ''}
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

              {/* WhatsApp Confirmation */}
              {(() => {
                const confirmUrl = buildConfirmationWhatsAppUrl({
                  clientName: selectedApp.clientName,
                  clientPhone: selectedApp.clientPhone,
                  professionalName: selectedApp.professional.name,
                  serviceName: selectedApp.service.name,
                  date: selectedApp.date,
                  durationMinutes: selectedApp.durationMinutes,
                  recurrence: selectedApp.recurrence,
                });

                if (!confirmUrl) return null;

                return (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenWhatsApp(selectedApp.id, confirmUrl)}
                    className="w-full rounded-xl h-9 text-xs font-semibold justify-center bg-whatsapp-bg hover:bg-whatsapp-hover text-whatsapp-fg border-0"
                  >
                    <MessageCircle className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                    {selectedApp.confirmationSentAt
                      ? 'Reenviar Confirmação no WhatsApp ✓'
                      : 'Enviar Confirmação no WhatsApp'}
                  </Button>
                );
              })()}

              {/* Duration adjuster (15-min steps — works on mobile & desktop) */}
              {selectedApp.payoutStatus !== 'SETTLED' && (
                <div className="p-3.5 rounded-xl bg-secondary/40 border border-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Duração & Término
                    </span>
                    <span className="text-xs font-semibold text-foreground tabular-nums">
                      {formatTimeSlot(selectedApp.date)} –{' '}
                      {formatEndTime(
                        selectedApp.date,
                        snapDuration15(selectedApp.durationMinutes ?? 30)
                      )}{' '}
                      ({formatDuration(snapDuration15(selectedApp.durationMinutes ?? 30))})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={
                          detailsBusy ||
                          snapDuration15(selectedApp.durationMinutes ?? 30) <= 15
                        }
                        onClick={() =>
                          handleDetailsDurationUpdate(
                            snapDuration15(selectedApp.durationMinutes ?? 30) - 15
                          )
                        }
                        className="h-8 rounded-full px-2.5 text-xs"
                      >
                        <Minus className="h-3 w-3 mr-1" aria-hidden="true" />
                        15m
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={
                          detailsBusy ||
                          snapDuration15(selectedApp.durationMinutes ?? 30) >= 360
                        }
                        onClick={() =>
                          handleDetailsDurationUpdate(
                            snapDuration15(selectedApp.durationMinutes ?? 30) + 15
                          )
                        }
                        className="h-8 rounded-full px-2.5 text-xs"
                      >
                        <Plus className="h-3 w-3 mr-1" aria-hidden="true" />
                        15m
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {[30, 45, 60, 90, 120].map((mins) => {
                        const active = snapDuration15(selectedApp.durationMinutes ?? 30) === mins;
                        return (
                          <button
                            key={mins}
                            type="button"
                            disabled={detailsBusy}
                            onClick={() => handleDetailsDurationUpdate(mins)}
                            className={cn(
                              'px-2 py-1 rounded-full text-[11px] font-semibold border tabular-nums transition-colors',
                              active
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-card text-muted-foreground border-border hover:text-foreground'
                            )}
                          >
                            {formatDuration(mins)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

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

      {/* MODAL 3: Batch Close Day Dialog (ADMIN only) */}
      {session.role === 'ADMIN' && (
        <Dialog open={isCloseDayOpen} onOpenChange={setIsCloseDayOpen}>
          <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-card border-border text-card-foreground overscroll-contain">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl font-semibold">
                Fechar o Dia — {formatShortDate(selectedDate)}
              </DialogTitle>
              <DialogDescription>
                Confirme em lote os atendimentos realizados hoje, ajuste valores se necessário e
                registre como cada cliente pagou. Assim a sexta-feira já fica pronta!
              </DialogDescription>
            </DialogHeader>

            {pendingAppointmentsForDay.length === 0 ? (
              <div className="text-center py-8 space-y-3 text-muted-foreground">
                <Check className="h-8 w-8 mx-auto text-confirmed-fg" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">
                  Todos os atendimentos deste dia já foram confirmados!
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCloseDayOpen(false)}
                  className="rounded-full"
                >
                  Fechar
                </Button>
              </div>
            ) : (
              <form onSubmit={handleConfirmCloseDay} className="space-y-4 pt-1">
                {closeDayError && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                  >
                    {closeDayError}
                  </div>
                )}

                <div className="rounded-xl border border-border divide-y divide-border/80 max-h-[46vh] overflow-y-auto">
                  {pendingAppointmentsForDay.map((app) => {
                    const checked = Boolean(closeDaySelected[app.id]);
                    const method = closeDayMethods[app.id] || 'PIX';
                    return (
                      <div
                        key={app.id}
                        className={cn(
                          'p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-opacity',
                          !checked && 'opacity-45'
                        )}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCloseDaySelected((prev) => ({
                                ...prev,
                                [app.id]: !prev[app.id],
                              }))
                            }
                            aria-label={`Confirmar atendimento de ${app.clientName}`}
                            className="h-4 w-4 mt-1 accent-primary cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-foreground truncate">
                              {formatTimeSlot(app.date)} · {app.clientName}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {app.service.name} · com{' '}
                              <strong className="text-foreground/85">{app.professional.name}</strong>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-6 sm:pl-0">
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground">R$</span>
                            <Input
                              type="text"
                              inputMode="decimal"
                              disabled={!checked}
                              aria-label={`Valor cobrado de ${app.clientName}`}
                              value={closeDayPrices[app.id] ?? ''}
                              onChange={(e) =>
                                setCloseDayPrices((prev) => ({
                                  ...prev,
                                  [app.id]: e.target.value,
                                }))
                              }
                              className="w-24 h-8 text-right text-xs tabular-nums"
                            />
                          </div>

                          <div
                            role="radiogroup"
                            aria-label={`Forma de pagamento de ${app.clientName}`}
                            className="inline-flex rounded-lg border border-border bg-secondary/40 p-0.5"
                          >
                            {CLIENT_PAYMENT_OPTIONS.map((opt) => {
                              const active = method === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  disabled={!checked}
                                  onClick={() =>
                                    setCloseDayMethods((prev) => ({
                                      ...prev,
                                      [app.id]: opt.value,
                                    }))
                                  }
                                  className={cn(
                                    'px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
                                    active
                                      ? 'bg-primary text-primary-foreground'
                                      : 'text-muted-foreground hover:text-foreground'
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Daily Cash Summary */}
                <div className="p-3.5 rounded-xl bg-secondary/60 border border-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Caixa do dia ({closeDaySummary.selectedCount} de{' '}
                      {pendingAppointmentsForDay.length} marcados)
                    </span>
                    <span className="text-lg font-bold tabular-nums text-primary">
                      {formatCurrency(closeDaySummary.total)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-2 border-t border-border/70">
                    {CLIENT_PAYMENT_OPTIONS.map((opt) => (
                      <div
                        key={opt.value}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-card border border-border/80"
                      >
                        <span className="text-muted-foreground">{opt.label}</span>
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatCurrency(closeDaySummary.byMethod[opt.value])}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <DialogFooter className="gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsCloseDayOpen(false)}
                    className="rounded-full"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={closeDayBusy || closeDaySummary.selectedCount === 0}
                    className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-5"
                  >
                    {closeDayBusy
                      ? 'Confirmando…'
                      : `Confirmar ${closeDaySummary.selectedCount} ${
                          closeDaySummary.selectedCount === 1 ? 'Atendimento' : 'Atendimentos'
                        }`}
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
