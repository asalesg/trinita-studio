'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DemoPersona,
  enterVisitorMode,
  loginDemoPersona,
  loginWithCredentials,
} from '@/features/auth/actions';
import {
  ShieldCheck,
  Users,
  Eye,
  ArrowRight,
  Scissors,
  Loader2,
  Mail,
  Lock,
  ChevronUp,
  MessageCircle,
  FlaskConical,
} from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface LoginPortalProps {
  demoModeEnabled: boolean;
  googleConfigured: boolean;
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function LoginPortal({
  demoModeEnabled,
  googleConfigured,
}: LoginPortalProps) {
  const router = useRouter();
  const [openAuthPanel, setOpenAuthPanel] = useState<'ADMIN' | 'PROFESSIONAL' | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submittingCreds, setSubmittingCreds] = useState(false);

  const [visitorLoading, setVisitorLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<DemoPersona | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAnyBusy = submittingCreds || visitorLoading || demoLoading !== null;

  const togglePortalForm = (portal: 'ADMIN' | 'PROFESSIONAL') => {
    setError(null);
    setOpenAuthPanel((prev) => {
      const next = prev === portal ? null : portal;
      if (next !== prev) {
        setPassword('');
      }
      return next;
    });
  };

  const handleVisitorClick = async () => {
    setVisitorLoading(true);
    setError(null);
    const result = await enterVisitorMode();
    if (result.success) {
      router.push('/dashboard');
      router.refresh();
    } else {
      setError(result.error || 'Não foi possível abrir os horários disponíveis.');
      setVisitorLoading(false);
    }
  };

  const handleDemoClick = async (persona: DemoPersona) => {
    setDemoLoading(persona);
    setError(null);
    const result = await loginDemoPersona(persona);
    if (result.success) {
      router.push('/dashboard');
      router.refresh();
    } else {
      setError(result.error || 'Não foi possível abrir o perfil de teste.');
      setDemoLoading(null);
    }
  };

  const handleCredentialsSubmit = async (
    e: React.FormEvent,
    portal: 'ADMIN' | 'PROFESSIONAL'
  ) => {
    e.preventDefault();
    setError(null);
    setSubmittingCreds(true);
    const res = await loginWithCredentials({ email, password, portal });
    setSubmittingCreds(false);

    if (res.success) {
      router.push('/dashboard');
      router.refresh();
    } else {
      setError(res.error || 'Não foi possível validar seu acesso.');
    }
  };

  const renderCredentialsForm = (portal: 'ADMIN' | 'PROFESSIONAL') => (
    <div className="pt-3.5 mt-3.5 border-t border-border space-y-3">
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          disabled={!googleConfigured}
          className="w-full rounded-xl h-10 bg-background border-border font-medium text-xs sm:text-sm gap-2.5 disabled:opacity-65"
        >
          <GoogleIcon className="h-4 w-4 shrink-0" />
          <span>Continuar com Google</span>
          {!googleConfigured && (
            <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold">
              Em breve
            </span>
          )}
        </Button>
        {!googleConfigured && (
          <p className="text-[11px] text-muted-foreground leading-snug">
            O login com Google será ativado após a validação final. Entre com e-mail e senha
            cadastrados ou utilize os botões de teste no final da página.
          </p>
        )}
      </div>

      <div className="relative flex items-center py-0.5">
        <div className="flex-grow border-t border-border" />
        <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-muted-foreground">
          e-mail e senha
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <form onSubmit={(e) => handleCredentialsSubmit(e, portal)} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <Label htmlFor={`email-${portal}`} className="text-xs">
              E-mail autorizado
            </Label>
            <div className="relative">
              <Mail
                className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <Input
                id={`email-${portal}`}
                type="email"
                autoComplete="email"
                placeholder="seuemail@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-8.5 h-9 text-sm"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`password-${portal}`} className="text-xs">
              Senha
            </Label>
            <div className="relative">
              <Lock
                className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <Input
                id={`password-${portal}`}
                type="password"
                autoComplete="current-password"
                placeholder="Sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-8.5 h-9 text-sm"
                required
              />
            </div>
          </div>
        </div>

        <Button
          type="submit"
          disabled={isAnyBusy}
          className="w-full rounded-xl h-9 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold"
        >
          {submittingCreds ? (
            <>
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden="true" />
              Autenticando…
            </>
          ) : portal === 'ADMIN' ? (
            'Confirmar login ADM'
          ) : (
            'Confirmar login Funcionária'
          )}
        </Button>
      </form>
    </div>
  );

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
            Acesso autenticado para administração e funcionárias cadastradas, e consulta pública
            somente leitura para clientes que vêm pelo WhatsApp ou Instagram.
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 pt-6 border-t border-primary-foreground/15 text-sm">
          <div>
            <dt className="text-primary-foreground/65 text-xs">Equipe &amp; ADM</dt>
            <dd className="font-semibold mt-1">Login por E-mail (Google em breve)</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/65 text-xs">Visitantes</dt>
            <dd className="font-semibold mt-1">Somente leitura (sem agendar)</dd>
          </div>
        </dl>
      </section>

      {/* Right clean 3-portal login + explicit test/validation block */}
      <main className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10 lg:p-12">
        <div className="hidden lg:flex justify-end">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-xl mx-auto my-auto py-3 space-y-5">
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
              Como deseja entrar?
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Escolha o seu perfil de acesso. Funcionárias entram com o mesmo e-mail cadastrado em
              seu perfil no sistema.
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
            {/* 1. ADM (Requires authentication — never auto-logs in!) */}
            <div
              className={cn(
                'rounded-2xl border bg-card p-4 sm:p-5 transition-colors',
                openAuthPanel === 'ADMIN' ? 'border-primary/50 shadow-2xs' : 'border-border'
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        Administração (ADM)
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                        Requer login
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Agenda geral, catálogo de serviços, equipe, porcentagens e fechamento semanal.
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant={openAuthPanel === 'ADMIN' ? 'secondary' : 'default'}
                  onClick={() => togglePortalForm('ADMIN')}
                  aria-expanded={openAuthPanel === 'ADMIN'}
                  className="rounded-full px-4 h-9 text-xs font-semibold shrink-0 self-end sm:self-center"
                >
                  {openAuthPanel === 'ADMIN' ? (
                    <>
                      Fechar
                      <ChevronUp className="h-3.5 w-3.5 ml-1.5" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      Entrar como ADM
                      <ArrowRight className="h-3.5 w-3.5 ml-1.5" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>

              {openAuthPanel === 'ADMIN' && renderCredentialsForm('ADMIN')}
            </div>

            {/* 2. FUNCIONÁRIAS (Requires authentication — never auto-logs in!) */}
            <div
              className={cn(
                'rounded-2xl border bg-card p-4 sm:p-5 transition-colors',
                openAuthPanel === 'PROFESSIONAL' ? 'border-primary/50 shadow-2xs' : 'border-border'
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-secondary text-primary flex items-center justify-center shrink-0">
                    <Users className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        Funcionárias
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                        Requer login
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Agenda individual, repasses e demonstrativo anual de IR de cada profissional.
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant={openAuthPanel === 'PROFESSIONAL' ? 'secondary' : 'outline'}
                  onClick={() => togglePortalForm('PROFESSIONAL')}
                  aria-expanded={openAuthPanel === 'PROFESSIONAL'}
                  className="rounded-full px-4 h-9 text-xs font-semibold shrink-0 self-end sm:self-center"
                >
                  {openAuthPanel === 'PROFESSIONAL' ? (
                    <>
                      Fechar
                      <ChevronUp className="h-3.5 w-3.5 ml-1.5" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      Entrar como Funcionária
                      <ArrowRight className="h-3.5 w-3.5 ml-1.5" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>

              {openAuthPanel === 'PROFESSIONAL' && renderCredentialsForm('PROFESSIONAL')}
            </div>

            {/* 3. VISITANTE / CLIENTE (Public read-only availability) */}
            <div className="rounded-2xl border border-primary/25 bg-accent/25 p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-card border border-border text-primary flex items-center justify-center shrink-0">
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        Visitante / Cliente
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-card border border-border text-muted-foreground font-medium">
                        Somente consulta
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Consulte horários disponíveis de Manicure, Cabeleireira ou Depilação e valores.
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={handleVisitorClick}
                  disabled={isAnyBusy}
                  className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-4 h-9 text-xs font-semibold shrink-0 self-end sm:self-center"
                >
                  {visitorLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden="true" />
                      Abrindo…
                    </>
                  ) : (
                    <>
                      Ver horários livres
                      <ArrowRight className="h-3.5 w-3.5 ml-1.5" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <MessageCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>
                  Visitantes apenas visualizam — para agendar, entre em contato com o salão.
                </span>
              </div>
            </div>
          </div>

          {/* EXPLICIT TEST & VALIDATION SANDBOX SECTION */}
          {demoModeEnabled && (
            <section
              aria-label="Ambiente de teste e validação do projeto"
              className="rounded-2xl border border-dashed border-pending-border bg-pending-bg/35 p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <FlaskConical
                  className="h-4 w-4 text-pending-fg shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-foreground">
                      Projeto em Fase de Testes e Validação
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-pending-bg text-pending-fg border border-pending-border font-semibold uppercase tracking-wide">
                      Modo Teste
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    O login com Google ainda não está ativo. Para testar e validar como cada perfil
                    enxerga o sistema, utilize um dos acessos de demonstração abaixo:
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
                {(
                  [
                    {
                      persona: 'ro',
                      title: 'Entrar como Rô',
                      subtitle: 'Visão ADM',
                    },
                    {
                      persona: 'thais',
                      title: 'Entrar como Thais',
                      subtitle: 'Visão Funcionária',
                    },
                    {
                      persona: 'cliente',
                      title: 'Entrar como Visitante',
                      subtitle: 'Visão Cliente',
                    },
                  ] as { persona: DemoPersona; title: string; subtitle: string }[]
                ).map((item) => {
                  const loading = demoLoading === item.persona;
                  return (
                    <button
                      key={item.persona}
                      type="button"
                      disabled={isAnyBusy}
                      onClick={() => handleDemoClick(item.persona)}
                      className="text-left px-3.5 py-2.5 rounded-xl border border-border bg-card hover:border-primary hover:bg-accent/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {item.subtitle}
                        </div>
                      </div>
                      {loading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <footer className="text-xs text-muted-foreground text-center lg:text-left pt-4">
          Trinitá Studio · Link público direto para WhatsApp e Instagram:{' '}
          <span className="font-medium text-foreground">/horarios</span>
        </footer>
      </main>
    </div>
  );
}
