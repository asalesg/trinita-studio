import React from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSession, logout } from '@/features/auth/actions';
import { LogOut, Scissors, ShieldCheck, UserCheck, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ThemeToggle from '@/components/ThemeToggle';
import DashboardNav from '@/components/DashboardNav';
import ChangePasswordButton from '@/components/ChangePasswordDialog';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export default async function DashboardLayout({ children }: DashboardLayoutProps) {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  async function handleLogout() {
    'use server';
    await logout();
    redirect('/login');
  }

  const roleLabels = {
    ADMIN: 'Administradora',
    PROFESSIONAL: 'Profissional',
    CUSTOMER: 'Visitante (Leitura)',
  };

  const roleIcons = {
    ADMIN: ShieldCheck,
    PROFESSIONAL: UserCheck,
    CUSTOMER: Eye,
  };

  const RoleIcon = roleIcons[session.role];

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:text-sm focus:font-medium"
      >
        Pular para o conteúdo principal
      </a>

      <header className="sticky top-0 z-50 border-b border-border bg-card/95 backdrop-blur-sm transition-colors duration-200">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            translate="no"
          >
            <span className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
              <Scissors className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="font-display text-xl font-semibold tracking-tight leading-none text-foreground">
                Trinitá Studio
              </span>
              <span className="text-[11px] text-muted-foreground leading-none mt-1">
                Agenda &amp; Comissões
              </span>
            </span>
          </Link>

          <DashboardNav role={session.role} professionalId={session.professionalId} />

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />

            {session.role !== 'CUSTOMER' && <ChangePasswordButton />}

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary/80 border border-border">
              <RoleIcon className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
              <div className="hidden sm:flex flex-col text-left">
                <span className="text-xs font-semibold leading-none text-foreground">
                  {session.name}
                </span>
                <span className="text-[10px] text-muted-foreground mt-0.5 leading-none">
                  {roleLabels[session.role]}
                </span>
              </div>
            </div>

            <form action={handleLogout}>
              <Button
                type="submit"
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                aria-label="Trocar perfil ou sair"
                title="Trocar perfil ou sair"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          </div>
        </div>

        <DashboardNav role={session.role} professionalId={session.professionalId} mobile />
      </header>

      <main id="main-content" className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
