# Trinitá Studio

Sistema web completo de gestão para o **Trinitá Studio** (salão de beleza), desenvolvido com **Next.js 16 (App Router + Turbopack)**, **React 19**, **Tailwind CSS 4**, **Prisma** e **PostgreSQL**.

Reúne em uma única plataforma a **agenda diária por especialidade**, **fechamento diário de caixa**, **folha de pagamento semanal de sexta-feira** (com matemática em centavos exatos, controle de vales e recibo no WhatsApp), **catálogo de serviços**, **perfis da equipe com demonstrativo anual para Imposto de Renda / MEI** e **consulta pública de horários livres** para clientes.

- **Produção:** https://trinita-studio.vercel.app
- **Link público para clientes (status WhatsApp / bio do Instagram):** https://trinita-studio.vercel.app/horarios

---

## Para que serve

O Trinitá Studio substitui planilhas, cadernos e fechamentos manuais de sexta-feira por um fluxo pensado para a rotina real do salão:

1. **Administradoras (`Rô`, `Néia` e suporte):** organizam a agenda da equipe inteira, confirmam os atendimentos no fim do dia com 1 clique (**Fechar o Dia**), registram vales/adiantamentos durante a semana e na sexta-feira fecham o repasse de cada profissional sem risco de pagar duas vezes.
2. **Profissionais (Manicures, Cabeleireiras e Depilação):** acompanham a própria agenda, registram atendimentos nos seus horários, acompanham ao vivo o valor acumulado para receber na sexta-feira e consultam seu histórico mensal/anual para declaração de Imposto de Renda / MEI — sempre com sigilo absoluto entre colegas.
3. **Clientes / Visitantes:** acessam `/horarios` para ver quais horários estão livres por especialidade (**Manicure**, **Cabeleireira** ou **Depilação**) e consultar a tabela de serviços, sem ver nomes nem telefones de outras clientes.

---

## Principais Funcionalidades

### Agenda do Dia (`/dashboard`)
- **Grade por especialidade (07:00 às 22:00):** colunas organizadas por área (**Manicure**, **Cabeleireira**, **Depilação**) com suporte a profissionais multi-especialidade (ex.: **Iram** atua em Manicure e Cabeleireira).
- **Horários sazonais compactos:** faixas antes das `08:30` e depois das `19:30` ocupam altura reduzida quando livres, expandindo automaticamente se houver agendamento (ideal para datas comemorativas).
- **Duração flexível de 15 em 15 minutos:** arraste a borda inferior do card na grade desktop ou ajuste nos detalhes do agendamento (`15m` até `6h`) com detecção automática de conflito de horário.
- **Filtro inteligente no agendamento:** ao escolher a profissional, o formulário exibe apenas os serviços compatíveis com as especialidades dela; busca instantânea de clientes por nome/telefone com **Cadastro rápido**.
- **Recorrência:** suporte a agendamentos únicos, semanais, quinzenais e mensais.
- **Confirmação por WhatsApp em 1 clique:** abre mensagem pronta no `wa.me` com data, horário, procedimento e profissional.
- **Fechar o Dia (ADM):** botão no topo da agenda para confirmar em lote todos os atendimentos pendentes do dia, editar valores reais cobrados, registrar como a cliente pagou (`PIX`, `Dinheiro`, `Débito`, `Crédito`) e conferir o **Caixa do Dia** na hora.
- **Visualização responsiva:** modo celular com linha do tempo completa ou filtro "Só marcados", além de botão no desktop para recolher o mini-calendário e expandir a grade em 100% da tela.

### Financeiro & Folha de Sexta (`/dashboard/billing`)
- **Ciclo oficial Sábado → Sexta (`America/Sao_Paulo`):** navegador de semanas (`Anterior | Atual | Próxima`) alinhado ao fechamento de sexta-feira.
- **Matemática exata em centavos inteiros:** elimina desvios de arredondamento e garante que `Parte do Salão + Repasse da Profissional === Valor Bruto` no centavo exato.
- **Porcentagem de repasse customizável e sigilosa:** administradoras definem a `%` individual de cada profissional; o percentual fica **congelado** nos atendimentos já pagos (`commissionRateApplied`), protegendo semanas antigas e relatórios anuais caso o contrato mude no futuro.
- **Vales / Adiantamentos:** lançamento rápido de vales em dinheiro, PIX ou produtos durante a semana, com desconto automático no fechamento de sexta (**Líquido a Pagar = Repasse − Vales**).
- **Alerta de pendentes antes de pagar:** aviso automático se existirem atendimentos ainda não confirmados na semana atual, com atalho direto para o dia exato na Agenda.
- **Trava anti-duplicidade:** ao clicar em **Marcar como Pago**, atendimentos e vales selecionados são liquidados em transação atômica e saem da fila (com opção segura de desfazer se marcado por engano).
- **Recibo Semanal no WhatsApp (1 clique):** gera o resumo pronto da semana paga para enviar à profissional — **sem nunca exibir `%`, valor bruto ou parte do salão**.
- **Visão da Profissional:** exibe o card **"Meu Acumulado da Semana"** com líquido a receber e já recebido, ocultando `%`, valor bruto e parte do salão.

### Serviços & Valores (`/dashboard/services`)
- Catálogo centralizado com os **42 serviços reais** do Trinitá Studio (Manicure e Pedicure Tradicional, Unhas de Gel, Remoções e Reparos, Decorações, Sobrancelhas, Cabelos e Depilação Feminina com Cera Morna).
- Filtros por categoria, busca instantânea, criação, edição de preços/durações e arquivamento/exclusão segura.

### Equipe & Perfil Fiscal / IR (`/dashboard/team` e `/dashboard/team/[id]`)
- Ficha cadastral completa: nome, especialidades, telefone/WhatsApp, e-mail de login, senha, CPF/CNPJ MEI, chave PIX, `%` de repasse (somente ADM) e observações.
- Arquivamento seguro de profissionais que saíram do salão (cancela futuros pendentes, remove da agenda e preserva 100% do histórico para auditoria e Imposto de Renda).
- **Painel de Rendimentos (4 horizontes):** Última Semana (7d), Último Mês (30d), Últimos 3 Meses (90d) e Anual.
- **Demonstrativo Anual Mês a Mês (Jan–Dez):** pronto para conferência com contador / declaração de IR e DASN-SIMEI.
- Gestão de acessos de Administradoras e alteração da própria senha no menu do usuário.

---

## Perfis de Acesso (RBAC) e Privacidade

| Perfil | Agenda | Serviços | Financeiro | Equipe / Perfil IR | Privacidade e Sigilo |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Administradora (`ADMIN`)** | Todas as profissionais + **Fechar o Dia** | Visualiza, cria, edita e arquiva | Folha de sexta completa, caixa, vales, `%` e recibo | Gerencia toda a equipe, acessos ADM e `%` | Acesso total |
| **Profissional (`PROFESSIONAL`)** | Apenas a própria agenda | Somente leitura | Apenas seus repasses e acumulado semanal | Apenas o próprio Perfil & IR | **Nunca** vê `%`, valor bruto, parte do salão nem dados de colegas |
| **Visitante (`CUSTOMER`)** | Apenas disponibilidade (`Horário Reservado`) | Somente leitura | Bloqueado | Bloqueado | **Nunca** vê nome, telefone ou valor de clientes; não agenda pelo site |

---

## Stack Tecnológica

- **Framework:** Next.js `16.2.6` (App Router, Server Actions, Turbopack) + React `19.2.4`
- **Linguagem:** TypeScript `5`
- **Estilização & UI:** Tailwind CSS `4`, Base UI (`@base-ui/react`), shadcn/ui, Lucide Icons, `react-day-picker`
- **Banco de Dados & ORM:** PostgreSQL + Prisma `6.19.3`
- **Autenticação:** Sessão própria em cookie `HttpOnly` assinado com `HMAC-SHA256` (validade de 30 dias) + senhas com `scrypt` (`src/lib/password.ts`)
- **Testes & Qualidade:** Vitest `4.1.7` (68 testes unitários), ESLint `9` (`eslint-config-next`)
- **Hospedagem:** Vercel (com deploy contínuo via GitHub + Vercel Prisma Postgres)

---

## Como Rodar Localmente

### 1. Pré-requisitos
- **Node.js 20+** (recomendado Node 22 LTS) e `npm`
- **PostgreSQL 15+** (pode ser PostgreSQL local, container Docker ou um banco gratuito na Neon / Vercel Postgres)

### 2. Clonar e instalar dependências
```bash
git clone https://github.com/asalesg/trinita-studio.git
cd trinita-studio
npm install
```
> O script `postinstall` executa `prisma generate` automaticamente após a instalação.

### 3. Configurar variáveis de ambiente
Copie o arquivo de exemplo para `.env`:
```bash
cp .env.example .env
```

Preencha `.env` com a URL do seu PostgreSQL e um segredo de sessão forte:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/trinita_studio"
SESSION_SECRET="gere-com-openssl-rand-base64-32"
```

> **Dica (PostgreSQL rápido via Docker):**
> ```bash
> docker run --name trinita-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=trinita_studio -p 5432:5432 -d postgres:16
> ```
> **Gerar `SESSION_SECRET` seguro:**
> ```bash
> openssl rand -base64 32
> ```

### 4. Sincronizar o banco e popular os dados iniciais
```bash
npx prisma db push
npm run db:seed
```
> O comando `npm run db:seed` cria a equipe inicial, os 42 serviços reais, clientes de exemplo e agendamentos demonstrativos.
> Para preservar dados já existentes e apenas aplicar atualizações não destrutivas, use `npx tsx prisma/seed.ts --if-empty`.

### 5. Iniciar o servidor de desenvolvimento
```bash
npm run dev
```
Acesse [http://localhost:3000](http://localhost:3000) (redireciona automaticamente para `/login` ou `/dashboard` se já estiver autenticado).

---

## Scripts Disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor local Next.js em modo desenvolvimento |
| `npm run build` | Executa `scripts/build.mjs`: gera Prisma Client, sincroniza schema/seed na Vercel (se Postgres), limpa cache `.next` e roda `next build` |
| `npm run start` | Inicia o servidor Next.js em modo produção (após `npm run build`) |
| `npm run lint` | Executa ESLint (deve passar com 0 erros e 0 avisos) |
| `npm test` | Executa a suíte completa de testes unitários com Vitest (`68 testes`) |
| `npx tsc --noEmit` | Executa verificação estrita de tipos TypeScript |
| `npm run db:seed` | Popula o banco com os dados iniciais do Trinitá Studio |

---

## Deploy na Vercel

O projeto já está preparado para deploy contínuo na Vercel conectado ao branch `main`:

1. Configure as variáveis de ambiente no projeto Vercel:
   - `DATABASE_URL` (conexão PostgreSQL — ex.: Vercel Prisma Postgres ou Neon)
   - `SESSION_SECRET` (chave aleatória forte de 32+ bytes)
2. A cada push na `main`, a Vercel executa `npm run build` (`scripts/build.mjs`), que:
   - gera o Prisma Client;
   - aplica alterações aditivas de schema via `npx prisma db push --skip-generate`;
   - executa `npx tsx prisma/seed.ts --if-empty` (sem apagar dados reais);
   - compila a aplicação com `next build`.

---

## Documentação Detalhada

Para detalhes técnicos, arquitetura e regras financeiras/operacionais, consulte:

- **[docs/ARQUITETURA.md](docs/ARQUITETURA.md)** — Estrutura de pastas, rotas, modelo de dados Prisma, autenticação, matriz RBAC e pipeline de build/deploy.
- **[docs/REGRAS-DE-NEGOCIO.md](docs/REGRAS-DE-NEGOCIO.md)** — Ciclo Sáb–Sex, matemática em centavos inteiros, congelamento da taxa de repasse, fluxo de fechamento diário/semanal, vales, privacidade e mensagens WhatsApp.
