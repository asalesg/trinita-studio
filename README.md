# Trinitá Studio — Agenda & Comissões 60/40

Aplicação web em **Next.js 16 + React 19 + Tailwind CSS 4 + Prisma** para gestão de agenda por profissional, confirmação de atendimentos realizados e fechamento semanal de comissões (60% profissional / 40% salão) com controle de acesso por perfil (RBAC).

## Funcionalidades

- **Perfis de Acesso (RBAC):**
  - **Administradora (`admin`):** acesso completo à agenda geral, cadastro de equipe/serviços, relatório financeiro consolidado e fechamento semanal de comissões.
  - **Profissional (`laura`):** visualiza apenas sua própria coluna na agenda e seu extrato individual de comissões (60%).
  - **Visitante (`cliente`):** visualização em modo leitura da agenda, sem acesso ao financeiro.
- **Agenda do Dia (Desktop & Mobile):**
  - Grade horária por profissional no desktop e linha do tempo filtrável por profissional no mobile.
  - Agendamento único ou recorrente (semanal, quinzenal, mensal) com verificação de conflito.
  - Confirmação de atendimento realizado em 1 clique.
- **Financeiro & Comissões 60/40:**
  - Filtros por período (`Hoje`, `7 dias`, `Mês`) e por profissional.
  - Fechamento semanal com ajuste opcional de valores e registro da forma de pagamento (PIX, Crédito, Débito, Dinheiro).
- **Tema Claro & Escuro:** paleta editorial *Mineral & Botânico* com alternância de tema.

## Rodando localmente

```bash
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).

## Testes

```bash
npm test
```

## Deploy na Vercel (Banco Persistente)

Em desenvolvimento local, o projeto usa **SQLite** (`DATABASE_URL="file:./dev.db"`).
Para publicar na **Vercel** com persistência de dados entre requisições serverless:

1. Conecte o repositório `asalesg/trinita-studio` na Vercel.
2. Adicione um banco **Neon / Vercel Postgres** pelo painel de Storage da Vercel (cria `DATABASE_URL` automaticamente).
3. Em `prisma/schema.prisma`, altere `provider = "sqlite"` para `provider = "postgresql"`.
4. Defina a variável de ambiente `SESSION_SECRET` na Vercel.
5. Rode `npx prisma db push && npm run db:seed` apontando para a `DATABASE_URL` de produção para popular os dados iniciais de demonstração.
