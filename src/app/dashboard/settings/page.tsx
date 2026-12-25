'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  getProfessionals,
  getServices,
  createProfessional,
  createService,
} from '@/features/professionals/actions';
import { getSession } from '@/features/auth/actions';
import { Professional, Service, ProfessionalType } from '@prisma/client';
import { Scissors, UserPlus, Plus, Loader2 } from 'lucide-react';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

export default function SettingsPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);

  // Forms states
  const [profName, setProfName] = useState('');
  const [profType, setProfType] = useState<ProfessionalType>('MANICURE');
  const [profBusy, setProfBusy] = useState(false);
  const [profError, setProfError] = useState<string | null>(null);
  const [profSuccess, setProfSuccess] = useState<string | null>(null);

  const [serviceName, setServiceName] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [serviceBusy, setServiceBusy] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [serviceSuccess, setServiceSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const session = await getSession();

    if (!session || session.role !== 'ADMIN') {
      router.push('/dashboard');
      return;
    }

    setIsAdmin(true);
    const [profs, servs] = await Promise.all([getProfessionals(), getServices()]);
    setProfessionals(profs);
    setServices(servs);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateProf = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfError(null);
    setProfSuccess(null);
    setProfBusy(true);

    const result = await createProfessional(profName.trim(), profType);
    setProfBusy(false);

    if (result.success) {
      setProfSuccess(
        `Profissional cadastrada. Acesso criado com o usuário “${result.username}”.`
      );
      setProfName('');
      loadData();
    } else {
      setProfError(result.error || 'Erro ao cadastrar profissional.');
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setServiceError(null);
    setServiceSuccess(null);

    const priceNum = parseFloat(servicePrice);
    if (isNaN(priceNum) || priceNum <= 0) {
      setServiceError('Informe um valor válido maior que zero.');
      return;
    }

    setServiceBusy(true);
    const result = await createService(serviceName.trim(), priceNum);
    setServiceBusy(false);

    if (result.success) {
      setServiceSuccess('Serviço adicionado ao catálogo.');
      setServiceName('');
      setServicePrice('');
      loadData();
    } else {
      setServiceError(result.error || 'Erro ao cadastrar serviço.');
    }
  };

  const previewPrice = parseFloat(servicePrice);
  const hasValidPreview = !isNaN(previewPrice) && previewPrice > 0;

  if (isAdmin === null || loading) {
    return (
      <div className="flex items-center justify-center h-80 text-sm text-muted-foreground gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
        Carregando configurações…
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
          Equipe &amp; Serviços
        </h1>
        <p className="text-sm text-muted-foreground">
          Cadastre profissionais para a grade da agenda e gerencie os valores da divisão 60/40.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* SECTION 1: Equipe */}
        <section className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
                Nova Profissional
              </h2>
              <p className="text-xs text-muted-foreground">
                Cria automaticamente a coluna na agenda e um perfil de acesso individual.
              </p>
            </div>

            <form onSubmit={handleCreateProf} className="space-y-4">
              {profError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                >
                  {profError}
                </div>
              )}
              {profSuccess && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-confirmed-bg border border-confirmed-border text-confirmed-fg text-xs font-medium"
                >
                  {profSuccess}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="profName">Nome Completo</Label>
                <Input
                  id="profName"
                  name="profName"
                  autoComplete="off"
                  placeholder="Ex: Camila Ferreira…"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="profType">Especialidade</Label>
                <Select
                  value={profType}
                  onValueChange={(val) => setProfType((val as ProfessionalType) || 'MANICURE')}
                >
                  <SelectTrigger id="profType" className="w-full">
                    <SelectValue placeholder="Selecione a especialidade">
                      {(value) =>
                        value === 'MANICURE'
                          ? 'Manicure'
                          : value === 'HAIRDRESSER'
                            ? 'Cabeleireira'
                            : 'Selecione a especialidade'
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MANICURE">Manicure</SelectItem>
                    <SelectItem value="HAIRDRESSER">Cabeleireira</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="submit"
                disabled={profBusy}
                className="w-full rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {profBusy ? 'Cadastrando…' : 'Cadastrar Profissional'}
              </Button>
            </form>
          </div>

          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Equipe Ativa</h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                {professionals.length}
              </span>
            </div>
            <Table>
              <TableHeader className="bg-secondary/50">
                <TableRow className="border-b border-border hover:bg-transparent">
                  <TableHead className="text-xs font-semibold text-muted-foreground">Nome</TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                    Especialidade
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {professionals.map((prof) => (
                  <TableRow key={prof.id} className="border-b border-border/70">
                    <TableCell className="font-medium text-sm text-foreground">
                      {prof.name}
                    </TableCell>
                    <TableCell className="text-right">
                      <span
                        className={cn(
                          'inline-flex text-[11px] px-2.5 py-0.5 rounded-full font-medium border',
                          prof.type === 'MANICURE'
                            ? 'bg-manicure-bg text-manicure-fg border-manicure-border'
                            : 'bg-hair-bg text-hair-fg border-hair-border'
                        )}
                      >
                        {prof.type === 'MANICURE' ? 'Manicure' : 'Cabeleireira'}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>

        {/* SECTION 2: Catálogo de Serviços */}
        <section className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
                Novo Serviço
              </h2>
              <p className="text-xs text-muted-foreground">
                Defina o preço cobrado da cliente; a divisão 60/40 é calculada automaticamente.
              </p>
            </div>

            <form onSubmit={handleCreateService} className="space-y-4">
              {serviceError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium"
                >
                  {serviceError}
                </div>
              )}
              {serviceSuccess && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-confirmed-bg border border-confirmed-border text-confirmed-fg text-xs font-medium"
                >
                  {serviceSuccess}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="serviceName">Nome do Serviço</Label>
                  <Input
                    id="serviceName"
                    name="serviceName"
                    autoComplete="off"
                    placeholder="Ex: Escova Modelada…"
                    value={serviceName}
                    onChange={(e) => setServiceName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="servicePrice">Valor Bruto (R$)</Label>
                  <Input
                    id="servicePrice"
                    name="servicePrice"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="1"
                    placeholder="120.00…"
                    value={servicePrice}
                    onChange={(e) => setServicePrice(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
              </div>

              {hasValidPreview && (
                <div className="px-4 py-2.5 rounded-xl bg-secondary/60 border border-border flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Prévia da divisão:</span>
                  <span className="tabular-nums font-medium text-foreground">
                    Profissional (60%):{' '}
                    <strong className="text-confirmed-fg">
                      {formatCurrency(previewPrice * 0.6)}
                    </strong>{' '}
                    · Salão (40%): <strong>{formatCurrency(previewPrice * 0.4)}</strong>
                  </span>
                </div>
              )}

              <Button
                type="submit"
                disabled={serviceBusy}
                className="w-full sm:w-auto rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-6"
              >
                {serviceBusy ? 'Salvando…' : 'Adicionar Serviço'}
              </Button>
            </form>
          </div>

          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Catálogo de Serviços</h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                {services.length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-secondary/50">
                  <TableRow className="border-b border-border hover:bg-transparent">
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Serviço
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                      Preço Bruto
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                      Profissional (60%)
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right">
                      Salão (40%)
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {services.map((s) => (
                    <TableRow key={s.id} className="border-b border-border/70">
                      <TableCell className="font-medium text-sm text-foreground">
                        <span className="inline-flex items-center gap-2">
                          <Scissors className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          {s.name}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm font-semibold text-foreground">
                        {formatCurrency(s.price)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm font-medium text-confirmed-fg">
                        {formatCurrency(s.price * 0.6)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                        {formatCurrency(s.price * 0.4)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
