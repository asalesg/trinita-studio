# Trinitá Studio — Agenda, Serviços, Equipe & Comissões (IR / MEI)

Aplicação web em **Next.js 16 + React 19 + Tailwind CSS 4 + Prisma** para gestão completa de estúdio de beleza: agenda por especialidade (Manicure, Cabeleireira e Depilação), catálogo de serviços, perfis fiscais da equipe com demonstrativo anual para Imposto de Renda e fechamento semanal de comissões (60/40).

## Funcionalidades

- **Perfis de Acesso (RBAC) & Privacidade:**
  - **Administradoras (`Rô` e `Néia`):** acesso completo à agenda geral, catálogo de serviços e valores, fichas cadastrais da equipe, relatórios de faturamento/IR e fechamento semanal de comissões.
  - **Profissional (`Thais Almeida` e equipe):** visualiza sua própria agenda, catálogo de serviços, suas comissões (60%) e seu **Perfil & IR** (resumo de 7 dias, 30 dias, 3 meses e demonstrativo anual mês a mês).
  - **Visitante (`cliente`):** consulta disponibilidade de horários livres/ocupados e o catálogo de serviços **sem visualizar nomes ou telefones de outras clientes** (privacidade protegida no backend e na interface).
- **Serviços & Valores (`/dashboard/services`):**
  - Filtro rápido por **Manicure**, **Cabeleireira** e **Depilação** + busca instantânea.
  - Cadastro e edição de procedimentos e valores refletidos imediatamente em toda a agenda e financeiro.
- **Equipe & Perfil Fiscal / Imposto de Renda (`/dashboard/team` e `/dashboard/team/[id]`):**
  - Ficha completa da profissional (Telefone/WhatsApp, E-mail, Chave PIX, CPF/CNPJ MEI, Comissão).
  - Painel de rendimentos nos **4 horizontes**: **Última Semana (7d)**, **Último Mês (30d)**, **Últimos 3 Meses (90d)** e **Anual (Ano-calendário)**.
  - **Demonstrativo Anual Mês a Mês (Jan–Dez)** com botão de cópia rápida para envio ao contador / declaração de IR e DASN-SIMEI.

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
