'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { login } from '@/features/auth/actions';
import { ShieldCheck, UserCheck, Eye, ArrowRight, Scissors, Loader2 } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';

export default function LoginPage() {
  const router = useRouter();
  const [loadingUser, setLoadingUser] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (username: string) => {
    setLoadingUser(username);
    setError(null);
    const result = await login(username);
    if (result.success) {
      router.push('/dashboard');
      router.refresh();
    } else {
      setError(result.error || 'Não foi possível entrar. Tente novamente.');
      setLoadingUser(null);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-background text-foreground">
      {/* Left editorial brand panel */}
      <section className="lg:col-span-5 bg-primary text-primary-foreground p-8 sm:p-12 lg:p-14 flex flex-col justify-between gap-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3" translate="no">
            <span className="w-10 h-10 rounded-full border border-primary-foreground/25 flex items-center justify-center">
              <Scissors className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-2xl font-semibold tracking-tight">
              Trinitá Studio
            </span>
          </div>
          <div className="lg:hidden">
            <ThemeToggle />
          </div>
        </div>

        <div className="space-y-5 max-w-md">
          <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.08] tracking-[-0.02em]">
            Agenda calma, equipe e repasses sob controle.
          </h1>
          <p className="text-sm sm:text-base text-primary-foreground/80 leading-relaxed">
            Gerencie horários de manicure, cabelo e depilação, catálogo de serviços e o histórico
            financeiro semanal, mensal e anual de cada profissional.
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 pt-6 border-t border-primary-foreground/15 text-sm">
          <div>
            <dt className="text-primary-foreground/65 text-xs">Comissões &amp; IR</dt>
            <dd className="font-semibold mt-1 tabular-nums">60/40 + Balanço Anual</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/65 text-xs">Especialidades</dt>
            <dd className="font-semibold mt-1">Manicure, Cabelo &amp; Depilação</dd>
          </div>
        </dl>
      </section>

      {/* Right persona selector */}
      <main className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="hidden lg:flex justify-end">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-xl mx-auto my-auto py-4 space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
              Escolha um perfil para entrar
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Ambiente de demonstração do Trinitá Studio. Selecione quem está acessando para testar
              cada visão do sistema.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-sm"
            >
              {error}
            </div>
          )}

          <div className="space-y-3.5">
            {/* ADMIN CARD: Rô ou Néia */}
            <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-base text-foreground">
                      Administração do Estúdio
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                      Gestão total
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Acesso completo à agenda geral, catálogo de serviços, perfis fiscais/IR da
                    equipe e fechamento semanal de comissões.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {[
                  { username: 'ro', label: 'Entrar como Rô' },
                  { username: 'neia', label: 'Entrar como Néia' },
                ].map((adm) => {
                  const isLoading = loadingUser === adm.username;
                  return (
                    <button
                      key={adm.username}
                      type="button"
                      onClick={() => handleLogin(adm.username)}
                      disabled={loadingUser !== null}
                      className="flex items-center justify-between px-4 py-2.5 rounded-xl border border-border bg-secondary/55 hover:bg-primary hover:text-primary-foreground hover:border-primary text-sm font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                    >
                      <span>{adm.label}</span>
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PROFESSIONAL CARD: Thais */}
            <button
              type="button"
              onClick={() => handleLogin('thais')}
              disabled={loadingUser !== null}
              className="w-full text-left group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-accent/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <span className="w-11 h-11 rounded-xl bg-secondary text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    <UserCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        Thais Almeida
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-manicure-bg text-manicure-fg border border-manicure-border font-medium">
                        Manicure
                      </span>
                    </div>
                    <p className="text-xs font-medium text-primary">
                      Visão individual da profissional
                    </p>
                    <p className="text-sm text-muted-foreground leading-relaxed pt-0.5">
                      Visualiza sua própria agenda, suas comissões (60%) e seu perfil com resumo
                      semanal, mensal, trimestral e anual para Imposto de Renda.
                    </p>
                  </div>
                </div>

                <span className="w-9 h-9 rounded-full border border-border flex items-center justify-center shrink-0 text-muted-foreground group-hover:border-primary group-hover:text-primary transition-colors mt-1">
                  {loadingUser === 'thais' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </div>
            </button>

            {/* VISITOR CARD */}
            <button
              type="button"
              onClick={() => handleLogin('cliente')}
              disabled={loadingUser !== null}
              className="w-full text-left group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-accent/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <span className="w-11 h-11 rounded-xl bg-secondary text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        Visitante / Cliente
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                        Privacidade protegida
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed pt-0.5">
                      Consulta horários livres/ocupados e o catálogo de serviços com preços, sem
                      exibir nomes ou telefones de outras clientes.
                    </p>
                  </div>
                </div>

                <span className="w-9 h-9 rounded-full border border-border flex items-center justify-center shrink-0 text-muted-foreground group-hover:border-primary group-hover:text-primary transition-colors mt-1">
                  {loadingUser === 'cliente' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </div>
            </button>
          </div>
        </div>

        <footer className="text-xs text-muted-foreground text-center lg:text-left pt-4">
          Trinitá Studio · Demonstração interativa
        </footer>
      </main>
    </div>
  );
}
