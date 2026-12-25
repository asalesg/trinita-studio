'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, Sparkles, Users, UserCircle2, ReceiptText } from 'lucide-react';
import { Role } from '@prisma/client';
import { cn } from '@/lib/utils';

interface DashboardNavProps {
  role: Role;
  professionalId?: string | null;
  mobile?: boolean;
}

export default function DashboardNav({
  role,
  professionalId,
  mobile = false,
}: DashboardNavProps) {
  const pathname = usePathname();

  const items = [
    {
      href: '/dashboard',
      label: 'Agenda',
      icon: CalendarDays,
      visible: true,
      exact: true,
    },
    {
      href: '/dashboard/services',
      label: 'Serviços',
      icon: Sparkles,
      visible: true,
      exact: false,
    },
    ...(role === 'ADMIN'
      ? [
          {
            href: '/dashboard/team',
            label: 'Equipe',
            icon: Users,
            visible: true,
            exact: false,
          },
        ]
      : role === 'PROFESSIONAL' && professionalId
        ? [
            {
              href: `/dashboard/team/${professionalId}`,
              label: 'Meu Perfil & IR',
              icon: UserCircle2,
              visible: true,
              exact: false,
            },
          ]
        : []),
    {
      href: '/dashboard/billing',
      label: 'Financeiro',
      icon: ReceiptText,
      visible: role !== 'CUSTOMER',
      exact: false,
    },
  ].filter((item) => item.visible);

  if (mobile) {
    return (
      <nav
        aria-label="Navegação principal mobile"
        className="md:hidden border-t border-border bg-card/95 px-3 py-2 flex items-center justify-around gap-1 overflow-x-auto"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.exact
            ? pathname === item.href
            : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium shrink-0 transition-colors',
                active
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 px-3.5 py-2 rounded-full text-sm font-medium transition-colors',
              active
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
