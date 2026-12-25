'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { login } from '@/features/auth/actions';
import { ShieldCheck, UserCheck, Eye, ArrowRight, Scissors, Loader2 } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';

const PERSONAS = [
  {
    username: 'admin',
    roleName: 'Administradora',
    subtitle: 'Acesso completo ao estúdio',
    description:
      'Gerencia a agenda completa, confirma atendimentos, cadastra equipe e serviços e realiza o fechamento semanal de comissões 60/40.',
    icon: ShieldCheck,
    tag: 'Gestão total',
  },
  {
    username: 'laura',
    roleName: 'Laura Silva',
    subtitle: 'Profissional · Manicure',
    description:
      'Acompanha apenas sua própria coluna na agenda e consulta o histórico individual das suas comissões (60%) pagas e a receber.',
    icon: UserCheck,
    tag: 'Visão individual',
  },
  {
    username: 'cliente',
    roleName: 'Visitante',
    subtitle: 'Modo leitura da agenda',
    description:
      'Visualiza a disponibilidade dos horários do estúdio em modo somente leitura, sem acesso a valores ou relatórios financeiros.',
    icon: Eye,
    tag: 'Somente leitura',
  },
] as const;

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
      <section className="lg:col-span-5 bg-primary text-primary-foreground p-8 sm:p-12 lg:p-14 flex flex-col justify-between gap-12">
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

        <div className="space-y-6 max-w-md">
          <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.08] tracking-[-0.02em]">
            Agenda calma, repasse transparente.
          </h1>
          <p className="text-sm sm:text-base text-primary-foreground/80 leading-relaxed">
            Organize horários por profissional, confirme atendimentos realizados e feche as
            comissões 60/40 da semana em poucos cliques.
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 pt-8 border-t border-primary-foreground/15 text-sm">
          <div>
            <dt className="text-primary-foreground/65 text-xs">Divisão automática</dt>
            <dd className="font-semibold mt-1 tabular-nums">60% Profissional · 40% Salão</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/65 text-xs">Perfis de acesso</dt>
            <dd className="font-semibold mt-1">Admin, Equipe &amp; Leitura</dd>
          </div>
        </dl>
      </section>

      {/* Right persona selector */}
      <main className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-12 lg:p-16">
        <div className="hidden lg:flex justify-end">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-xl mx-auto my-auto py-6 space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
              Escolha um perfil para entrar
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Ambiente de demonstração interativo. Selecione uma das contas abaixo para explorar
              cada nível de permissão do sistema.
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

          <div className="space-y-3">
            {PERSONAS.map((persona) => {
              const Icon = persona.icon;
              const isLoading = loadingUser === persona.username;

              return (
                <button
                  key={persona.username}
                  type="button"
                  onClick={() => handleLogin(persona.username)}
                  disabled={loadingUser !== null}
                  className="w-full text-left group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-accent/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0">
                      <span className="w-11 h-11 rounded-xl bg-secondary text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-base text-foreground">
                            {persona.roleName}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                            {persona.tag}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-primary">
                          {persona.subtitle}
                        </p>
                        <p className="text-sm text-muted-foreground leading-relaxed pt-1">
                          {persona.description}
                        </p>
                      </div>
                    </div>

                    <span className="w-9 h-9 rounded-full border border-border flex items-center justify-center shrink-0 text-muted-foreground group-hover:border-primary group-hover:text-primary transition-colors mt-1">
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <footer className="text-xs text-muted-foreground text-center lg:text-left pt-6">
          Trinitá Studio · Ambiente de demonstração com dados locais
        </footer>
      </main>
    </div>
  );
}
