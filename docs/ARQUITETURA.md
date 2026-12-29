# Arquitetura Técnica — Trinitá Studio

Este documento descreve a organização do código, rotas, esquema de banco de dados, segurança/autenticação e o processo de build e deploy do **Trinitá Studio**.

---

## 1. Visão Geral da Arquitetura

O projeto utiliza **Next.js 16 (App Router)** com arquitetura orientada a domínio (**Vertical Slices**) em `src/features/`. Cada módulo concentra suas **Server Actions** (`actions.ts`), **componentes de interface** (`components/`) e **testes unitários** (`*.test.ts`).

- **Renderização:** Server Components carregam a sessão e os dados iniciais com filtragem RBAC no servidor antes de passar props para Client Components interativos.
- **Mutação de Dados:** Todas as escritas e consultas dinâmicas passam por **Next.js Server Actions** (`'use server'`), validando sessão, papel (`ADMIN` / `PROFESSIONAL` / `CUSTOMER`) e integridade dos dados antes de acessar o Prisma.
- **Identidade Visual:** Paleta roxo clarinho e lilás (`#742987`, `#FAF7FC`, detalhes em dourado `#C99738`) definida via CSS variables em `src/app/globals.css`, com suporte a modo claro/escuro (`ThemeToggle.tsx`). A cor verde (`--whatsapp-bg`) é reservada exclusivamente para botões de WhatsApp.

---

## 2. Estrutura de Diretórios

```text
trinita-studio/
├── docs/
│   ├── ARQUITETURA.md                # Este documento
│   └── REGRAS-DE-NEGOCIO.md          # Regras financeiras, agenda e privacidade
├── prisma/
│   ├── schema.prisma                 # Modelos e enums PostgreSQL
│   ├── seed.ts                       # Seed inicial + backfill seguro (--if-empty)
│   └── migrations/                   # Histórico de migrações
├── public/
│   └── icon.svg                      # Ícone PWA / estático (flor de lótus + T centralizado)
├── scripts/
│   └── build.mjs                     # Orquestração de build/deploy na Vercel
└── src/
    ├── app/
    │   ├── layout.tsx                # Fontes (Cormorant Garamond + Plus Jakarta Sans) e metadados
    │   ├── globals.css               # Design tokens (light/dark, especialidades, WhatsApp)
    │   ├── icon.svg                  # Favicon oficial do Chrome / App Router
    │   ├── manifest.ts               # Web App Manifest (PWA)
    │   ├── page.tsx                  # Redireciona para /dashboard ou /login
    │   ├── login/page.tsx            # Portal de login (ADM, Profissional, Visitante e modo teste)
    │   ├── horarios/route.ts         # Atalho público que inicia sessão visitante e abre /dashboard
    │   └── dashboard/
    │       ├── layout.tsx            # Shell autenticado com navegação superior
    │       ├── page.tsx              # Agenda do Dia (suporta ?date=YYYY-MM-DD)
    │       ├── billing/page.tsx      # Financeiro & Folha de Sexta (bloqueado para visitante)
    │       ├── services/page.tsx     # Catálogo de Serviços & Valores
    │       ├── team/page.tsx         # Diretório da Equipe & Acessos ADM (somente ADM)
    │       ├── team/[id]/page.tsx    # Perfil completo + Demonstrativo Fiscal / IR
    │       └── settings/page.tsx     # Redirect legado para /dashboard/team
    ├── components/
    │   ├── DashboardNav.tsx          # Barra de navegação responsiva + menu do usuário
    │   ├── TrinitaLogo.tsx           # Logotipo vetorial (flor de lótus + Trinitá STUDIO)
    │   ├── ChangePasswordDialog.tsx  # Modal para usuário trocar a própria senha
    │   ├── ThemeToggle.tsx           # Alternador claro/escuro
    │   └── ui/                       # Primitivos Base UI / shadcn
    ├── features/
    │   ├── auth/                     # Sessão HMAC, login por e-mail/senha, contas ADM, testes
    │   ├── schedule/                 # Agenda 15-min, drag-to-resize, Fechar o Dia, clientes, testes
    │   ├── billing/                  # Folha Sáb–Sex, vales, fechamento atômico, recibos, testes
    │   └── professionals/            # Equipe, perfil fiscal/IR, catálogo de serviços, testes
    └── lib/
        ├── db.ts                     # Singleton do PrismaClient
        ├── money.ts                  # Aritmética em centavos inteiros + taxa efetiva
        ├── money.test.ts             # Testes de precisão financeira e ciclo Sáb–Sex
        ├── format.ts                 # Formatação pt-BR, datas America/Sao_Paulo e ciclo Sáb–Sex
        ├── password.ts               # Hash e verificação scrypt com salt aleatório
        ├── whatsapp.ts               # Links wa.me (confirmação cliente e recibo semanal)
        ├── whatsapp.test.ts          # Testes de normalização E.164 e ausência de emojis quebrados
        └── utils.ts                  # Helper cn() (clsx + tailwind-merge)
```

---

## 3. Mapa de Rotas

| Rota | Acesso | Função |
| :--- | :--- | :--- |
| `/` | Público | Redireciona para `/dashboard` se houver sessão válida, senão `/login` |
| `/login` | Público | Login com e-mail e senha, modo visitante e botões de validação em ambiente de teste |
| `/horarios` | Público | Cria sessão `CUSTOMER` (somente leitura) e redireciona para `/dashboard` |
| `/dashboard` | Autenticado | Agenda do Dia; aceita `?date=YYYY-MM-DD` para abrir uma data específica |
| `/dashboard/services` | Autenticado | Catálogo de serviços (edição exclusiva para `ADMIN`) |
| `/dashboard/billing` | `ADMIN`, `PROFESSIONAL` | Folha de sexta, vales e extrato (visão diferenciada por papel) |
| `/dashboard/team` | `ADMIN` | Gestão da equipe, cadastro de profissionais e gerenciamento de contas ADM |
| `/dashboard/team/[id]` | `ADMIN`, própria `PROFESSIONAL` | Ficha cadastral + ganhos 7d/30d/90d/anual + tabela mês a mês para IR |

---

## 4. Modelo de Dados (`prisma/schema.prisma`)

Banco relacional **PostgreSQL** gerenciado via Prisma:

- **`User`**: credenciais de acesso (`username`, `email`, `passwordHash`, `role`: `ADMIN | PROFESSIONAL | CUSTOMER`) e vínculo opcional 1:1 com `Professional`.
- **`Professional`**: dados da profissional (`name`, `type`, `specialties[]`, `phone`, `email`, `document`, `pixKey`, `bio`, `commissionRate`, `active`, `joinedAt`).
- **`Service`**: procedimentos do salão (`name`, `category`, `durationMinutes`, `description`, `price`, `active`).
- **`Client`**: cadastro rápido de clientes (`name`, `phone` único) mesclado com histórico de agendamentos para autocomplete instantâneo.
- **`Appointment`**: agendamentos e base do faturamento:
  - `date`, `durationMinutes` (múltiplos de 15 min), `clientName`, `clientPhone`
  - `pricePaid` (valor bruto real cobrado)
  - `commissionRateApplied` (`Float?` — congelado no momento em que o repasse é marcado como `SETTLED`)
  - `clientPaymentMethod` (`PIX | CASH | DEBIT_CARD | CREDIT_CARD` — forma como a cliente pagou o salão)
  - `status` (`PENDING | CONFIRMED`) e `recurrence` (`NONE | WEEKLY | BIWEEKLY | MONTHLY`)
  - `payoutStatus` (`UNSETTLED | SETTLED`), `paymentMethod` (forma como o salão pagou a profissional) e `paidAt`
  - `confirmationSentAt` (registro de envio da confirmação no WhatsApp)
- **`ProfessionalAdvance`**: vales e adiantamentos (`professionalId`, `date`, `amount`, `reason`, `status`: `UNSETTLED | SETTLED`, `settledAt`).

> **Regra de evolução de schema:** em produção a Vercel executa `prisma db push --skip-generate`, portanto alterações no schema devem ser sempre **aditivas** (campos opcionais ou com `@default`, sem dropar colunas com dados ou adicionar `@unique` sobre colunas já populadas sem migração prévia).

---

## 5. Autenticação e Segurança

- **Sessão (`src/features/auth/actions.ts`):**
  - Cookie `HttpOnly`, `SameSite=Lax`, `Secure` em produção, validade de **30 dias**.
  - Payload assinado com **HMAC-SHA256** usando `SESSION_SECRET` (comparação em tempo constante via `crypto.timingSafeEqual`).
- **Senhas (`src/lib/password.ts`):**
  - Hash com `crypto.scryptSync` e salt aleatório de 16 bytes por usuário.
- **RBAC no servidor:**
  - Nenhuma restrição de privacidade depende apenas da UI. As Server Actions (`getAppointments`, `getBillingReport`, `getWeeklyClosingSummary`, `getProfessionalProfileReport`, `getClients`) removem ou zeram campos sensíveis (`clientName`, `clientPhone`, `commissionRate`, `grossPrice`, `salonShare`, `clientPaymentMethod`) no servidor de acordo com `session.role` e `session.professionalId`.

---

## 6. Testes e Pipeline de Build

- **Suíte Vitest (`npm test`):** 6 arquivos, **68 testes** cobrindo:
  - `src/lib/money.test.ts` — precisão em centavos, congelamento de `%` e cálculo do ciclo Sáb–Sex.
  - `src/lib/whatsapp.test.ts` — normalização E.164, confirmação, recibo sem `%` e ausência de emojis non-BMP.
  - `src/features/auth/auth.test.ts` — autenticação, assinatura de sessão, troca de senha e gestão de ADMs.
  - `src/features/schedule/schedule.test.ts` — privacidade de visitante, isolamento por profissional, conflito por duração, recorrência e fechamento em lote (**Fechar o Dia**).
  - `src/features/billing/billing.test.ts` — relatórios, isolamento de `%`, folha semanal, vales, liquidação atômica com congelamento de taxa e reabertura.
  - `src/features/professionals/professionals.test.ts` — CRUD de profissionais/serviços, arquivamento seguro, multi-especialidade e relatório anual de IR.
- **Build (`scripts/build.mjs`):**
  1. `npx prisma generate`
  2. Em ambiente Vercel + PostgreSQL: `npx prisma db push --skip-generate` + `npx tsx prisma/seed.ts --if-empty`
  3. Limpa `.next` para evitar cache obsoleto do Turbopack com Google Fonts
  4. `npx next build`
