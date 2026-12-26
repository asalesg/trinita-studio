'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  login,
  loginWithCredentials,
  LoginEmployeeOption,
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
  ChevronDown,
  ChevronUp,
  Info,
  MessageCircle,
} from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { SPECIALTY_LABELS } from '@/lib/format';
import { cn } from '@/lib/utils';

interface LoginPortalProps {
  employees: LoginEmployeeOption[];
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

export default function LoginPortal({ employees, googleConfigured }: LoginPortalProps) {
  const router = useRouter();
  const [loadingUser, setLoadingUser] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  // Expandable credential panel ('ADMIN' | 'PROFESSIONAL' | null)
  const [openAuthPanel, setOpenAuthPanel] = useState<'ADMIN' | 'PROFESSIONAL' | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submittingCreds, setSubmittingCreds] = useState(false);

  const handleQuickLogin = async (username: string) => {
    setLoadingUser(username);
    setError(null);
    setInfoNotice(null);
    const result = await login(username);
    if (result.success) {
      router.push('/dashboard');
      router.refresh();
    } else {
      setError(result.error || 'Não foi possível entrar. Tente novamente.');
      setLoadingUser(null);
    }
  };

  const handleGoogleClick = (portal: 'ADMIN' | 'PROFESSIONAL') => {
    setError(null);
    if (!googleConfigured) {
      setInfoNotice(
        portal === 'ADMIN'
          ? 'Login com Google ainda está em modo demonstração. Quando ativarmos a integração do Google, somente os e-mails de Rô, Néia e André (asalesg@gmail.com) serão autorizados aqui. Por enquanto, use os botões de demonstração ou e-mail e senha.'
          : 'Login com Google ainda está em modo demonstração. Quando ativarmos a integração do Google, cada funcionária entrará automaticamente usando o e-mail cadastrado no perfil dela em Equipe. Por enquanto, escolha uma funcionária no modo demonstração ou entre com e-mail e senha.'
      );
      return;
    }
    setInfoNotice('Redirecionando para autenticação Google…');
  };

  const handleCredentialsSubmit = async (
    e: React.FormEvent,
    portal: 'ADMIN' | 'PROFESSIONAL'
  ) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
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

  const toggleAuthPanel = (portal: 'ADMIN' | 'PROFESSIONAL') => {
    setError(null);
    setInfoNotice(null);
    setOpenAuthPanel((prev) => (prev === portal ? null : portal));
  };

  const renderAuthDrawer = (portal: 'ADMIN' | 'PROFESSIONAL') => (
    <div className="pt-3 mt-3 border-t border-border space-y-3">
      <Button
        type="button"
        variant="outline"
        onClick={() => handleGoogleClick(portal)}
        className="w-full rounded-xl h-10 bg-background hover:bg-secondary/70 border-border font-medium text-sm gap-2.5"
      >
        <GoogleIcon className="h-4 w-4 shrink-0" />
        Continuar com Google
      </Button>

      <div className="relative flex items-center py-0.5">
        <div className="flex-grow border-t border-border" />
        <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-muted-foreground">
          ou e-mail e senha
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <form onSubmit={(e) => handleCredentialsSubmit(e, portal)} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <Label htmlFor={`email-${portal}`} className="text-xs">
              E-mail cadastrado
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
                placeholder={
                  portal === 'ADMIN' ? 'ro@gmail.com' : 'email-do-perfil@gmail.com'
                }
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-8.5 h-9 text-sm"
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
              />
            </div>
          </div>
        </div>

        <Button
          type="submit"
          disabled={submittingCreds}
          className="w-full rounded-xl h-9 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold"
        >
          {submittingCreds ? 'Verificando…' : 'Entrar com e-mail e senha'}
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
            Acesso separado para administração, funcionárias cadastradas e clientes que consultam
            horários livres pelo WhatsApp ou Instagram.
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-6 pt-6 border-t border-primary-foreground/15 text-sm">
          <div>
            <dt className="text-primary-foreground/65 text-xs">Controle de acesso</dt>
            <dd className="font-semibold mt-1">Google ou E-mail e Senha</dd>
          </div>
          <div>
            <dt className="text-primary-foreground/65 text-xs">Consulta pública</dt>
            <dd className="font-semibold mt-1">Somente leitura (sem agendar)</dd>
          </div>
        </dl>
      </section>

      {/* Right portal selector */}
      <main className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="hidden lg:flex justify-end">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-xl mx-auto my-auto py-4 space-y-5">
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-foreground">
              Como deseja entrar?
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O acesso da equipe é liberado automaticamente pelo e-mail cadastrado no perfil de cada
              profissional. Enquanto o login com Google não está ativado, você pode testar cada visão
              no modo demonstração abaixo.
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

          {infoNotice && (
            <div
              role="status"
              aria-live="polite"
              className="p-3.5 rounded-xl bg-secondary border border-border text-foreground text-xs leading-relaxed flex items-start gap-2.5"
            >
              <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoNotice}</span>
            </div>
          )}

          <div className="space-y-3.5">
            {/* 1. ADM (Somente Rô e Néia) */}
            <div className="rounded-2xl border border-border bg-card p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        ADM — Administração
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                        Rô, Néia e André (Validação)
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Agenda completa do estúdio, cadastro de serviços e equipe, definição de % e
                      fechamento semanal da sexta-feira.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-0.5">
                <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                  Acesso rápido de demonstração
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { username: 'ro', label: 'Rô (ADM)' },
                    { username: 'neia', label: 'Néia (ADM)' },
                    { username: 'andre', label: 'André (ADM)' },
                  ].map((adm) => {
                    const isLoading = loadingUser === adm.username;
                    return (
                      <button
                        key={adm.username}
                        type="button"
                        onClick={() => handleQuickLogin(adm.username)}
                        disabled={loadingUser !== null}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-border bg-secondary/55 hover:bg-primary hover:text-primary-foreground hover:border-primary text-sm font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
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

                <button
                  type="button"
                  onClick={() => toggleAuthPanel('ADMIN')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline underline-offset-4 pt-1"
                >
                  {openAuthPanel === 'ADMIN' ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Entrar com Google ou E-mail e Senha
                </button>
              </div>

              {openAuthPanel === 'ADMIN' && renderAuthDrawer('ADMIN')}
            </div>

            {/* 2. FUNCIONÁRIAS (Todas cadastradas no sistema) */}
            <div className="rounded-2xl border border-border bg-card p-5 space-y-3.5">
              <div className="flex items-start gap-3.5 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-secondary text-primary flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-base text-foreground">
                      Funcionárias
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground font-medium">
                      Equipe cadastrada ({employees.length})
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    Todas as profissionais ativas acessam sua própria agenda, repasses e extrato
                    para IR usando o <strong>e-mail salvo no perfil</strong> (Google ou senha).
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-0.5">
                <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                  Testar visão individual (demonstração — qualquer funcionária)
                </div>

                <div className="flex flex-wrap gap-2">
                  {employees.map((emp) => {
                    const isLoading = loadingUser === emp.username;
                    const isExample = emp.username === 'thais';
                    const specText = emp.specialties
                      .map((s) => SPECIALTY_LABELS[s])
                      .join(' · ');

                    return (
                      <button
                        key={emp.username}
                        type="button"
                        onClick={() => handleQuickLogin(emp.username)}
                        disabled={loadingUser !== null}
                        title={`Entrar na visão individual de ${emp.name} (${specText})`}
                        className={cn(
                          'inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                          isExample
                            ? 'border-primary/45 bg-accent/55 text-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary'
                            : 'border-border bg-secondary/45 text-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary'
                        )}
                      >
                        <span>{emp.name}</span>
                        {isExample && (
                          <span className="text-[10px] font-medium opacity-75">(exemplo)</span>
                        )}
                        {isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <ArrowRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => toggleAuthPanel('PROFESSIONAL')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline underline-offset-4 pt-1"
                >
                  {openAuthPanel === 'PROFESSIONAL' ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Entrar com Google ou E-mail e Senha
                </button>
              </div>

              {openAuthPanel === 'PROFESSIONAL' && renderAuthDrawer('PROFESSIONAL')}
            </div>

            {/* 3. VISITANTE / CLIENTE (WhatsApp e Instagram — somente consulta) */}
            <div className="rounded-2xl border border-primary/25 bg-accent/25 p-5 space-y-3.5">
              <div className="flex items-start gap-3.5 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-card border border-border text-primary flex items-center justify-center shrink-0">
                  <Eye className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-base text-foreground">
                      Visitante / Cliente
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-card border border-border text-muted-foreground font-medium">
                      WhatsApp &amp; Instagram · Somente leitura
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    Consulte se há horário disponível de <strong>Manicure</strong>,{' '}
                    <strong>Cabeleireira</strong> ou <strong>Depilação</strong> e a tabela de
                    valores — sem exibir dados de outras clientes. Para marcar, fale diretamente
                    com o salão.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <MessageCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                  Visitantes apenas consultam — agendamentos são feitos pelo salão.
                </span>
                <Button
                  type="button"
                  onClick={() => handleQuickLogin('cliente')}
                  disabled={loadingUser !== null}
                  className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 px-5 h-9 text-xs font-semibold shrink-0"
                >
                  {loadingUser === 'cliente' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden="true" />
                      Abrindo horários…
                    </>
                  ) : (
                    <>
                      Ver horários disponíveis
                      <ArrowRight className="h-3.5 w-3.5 ml-1.5" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>

        <footer className="text-xs text-muted-foreground text-center lg:text-left pt-4">
          Trinitá Studio · Link direto para Status do WhatsApp e Bio do Instagram:{' '}
          <span className="font-medium text-foreground">/horarios</span>
        </footer>
      </main>
    </div>
  );
}
