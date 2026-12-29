# Regras de Negócio e Guia Operacional — Trinitá Studio

Este documento consolida todas as regras financeiras, operacionais e de privacidade implementadas no **Trinitá Studio**.

---

## 1. Ciclo Financeiro e Folha de Sexta-Feira

### 1.1 Semana Oficial do Salão (Sábado → Sexta)
- Os pagamentos da equipe acontecem na **sexta-feira**.
- O ciclo semanal oficial implementado em `getSalonPayrollWeekRange()` (`src/lib/format.ts`) sempre começa no **Sábado `00:00:00`** e termina na **Sexta-feira `23:59:59`** no fuso **`America/Sao_Paulo` (`-03:00`)**.
- No Financeiro (`/dashboard/billing`), o seletor `< Anterior | Atual | Próxima >` permite navegar entre semanas fechadas e a semana atual.
- **Proteção contra esquecimento:** na semana atual (`weekOffset = 0`), a fila **A pagar** inclui todos os atendimentos confirmados ainda `UNSETTLED` (mesmo que tenham ficado abertos de uma semana anterior), garantindo que nenhum repasse seja esquecido.

### 1.2 Matemática Exata em Centavos Inteiros (`src/lib/money.ts`)
Para evitar desvios de ponto flutuante (como `R$ 18,90 × 65% = 12.285`), todo cálculo financeiro converte valores para **centavos inteiros**:

```text
grossCents        = Math.round(pricePaid * 100)
professionalCents = Math.round(grossCents * effectiveRate)
salonCents        = grossCents - professionalCents
```

**Invariante garantida:** `professionalCents + salonCents === grossCents` em absolutamente todos os atendimentos, subtotais e totais da folha.

### 1.3 Alteração de Porcentagem (`%`) e Congelamento Histórico
- Cada profissional possui sua própria porcentagem de repasse (`Professional.commissionRate`, configurável exclusivamente por `ADMIN` no perfil da profissional).
- **Atendimentos ainda não pagos (`UNSETTLED`):** usam sempre a porcentagem atual do cadastro da profissional. Se o contrato mudar hoje, os atendimentos em aberto e futuros já refletem automaticamente a nova `%`.
- **Atendimentos já pagos (`SETTLED`):** ao clicar em **Marcar como Pago**, o sistema grava `Appointment.commissionRateApplied` com a taxa aplicada naquele fechamento. Mudanças futuras na `%` **nunca alteram retroativamente** semanas já pagas nem o demonstrativo anual de Imposto de Renda.
- Se um repasse for reaberto por engano (`Desfazer`), `commissionRateApplied` volta a `null` e o atendimento retoma a taxa ativa.

---

## 2. Rotina Recomendada da Administradora (Rô / Néia)

### 2.1 Fim do Dia (1 minuto) — **Fechar o Dia**
1. Na **Agenda do Dia** (`/dashboard`), clique em **Fechar o Dia (X)**.
2. Todos os atendimentos `PENDING` daquele dia aparecem marcados:
   - desmarque eventuais faltas/desistências;
   - ajuste o valor cobrado caso tenha havido adicional ou desconto (aceita vírgula ou ponto);
   - selecione como a cliente pagou (**PIX**, **Dinheiro**, **Débito** ou **Crédito**).
3. Confira o resumo automático do **Caixa do Dia** por forma de pagamento e clique em **Confirmar Atendimentos**.
4. Os itens passam a `CONFIRMED` e já alimentam automaticamente o Financeiro e a Folha de Sexta.

### 2.2 Durante a Semana — **Vales / Adiantamentos**
1. No **Financeiro** (`/dashboard/billing`), clique em **Lançar Vale** (ou `+ Vale` na linha da profissional).
2. Selecione a profissional, informe o valor e um motivo opcional (ex.: *"Adiantamento quarta"*, *"Produto"*).
3. O vale entra na fila de descontos e já atualiza o **Líquido a Pagar** da profissional e o card **"Meu Acumulado da Semana"** que ela visualiza.
4. Vales ainda não descontados (`UNSETTLED`) podem ser removidos clicando na lixeira; vales já descontados em fechamento pago ficam protegidos para auditoria.

### 2.3 Sexta-Feira — **Fechamento da Semana (Folha de Sexta)**
1. Abra o **Financeiro** (`/dashboard/billing`).
2. Se houver atendimentos da semana ainda não confirmados na Agenda, um **banner de alerta** exibirá a quantidade e botões diretos por data (`Dia DD/MM →`) para fechar os dias pendentes antes de pagar.
3. Confira o bloco **Caixa Recebido das Clientes** (PIX, Dinheiro, Débito, Crédito).
4. Para cada profissional com saldo **A pagar**:
   - clique em **Copiar PIX** (se cadastrada a chave PIX);
   - clique em **Fechar & Pagar** para conferir cada atendimento e cada vale a descontar;
   - selecione como pagou (`PIX`, `Dinheiro`, `Débito`, `Crédito`) e clique em **Marcar como Pago**.
5. Os atendimentos e vales selecionados são quitados em **transação atômica** (`UNSETTLED → SETTLED`), impedindo pagamento em duplicidade.
6. Clique no botão verde **Enviar Recibo no WhatsApp** (no aviso de sucesso ou na linha da profissional quitada) para enviar o resumo pronto da semana.

---

## 3. Regras da Agenda

- **Grade horária:** `07:00` às `22:00` em passos de **15 minutos** (`61` faixas).
- **Faixas sazonais compactas:** horários antes das `08:30` e após as `19:30` aparecem como linhas finas quando vazios para priorizar o expediente principal na tela, mas permanecem 100% agendáveis (Natal, Ano Novo, Páscoa etc.).
- **Conflitos de intervalo:** um novo agendamento ou ajuste de duração (`drag-to-resize` ou botões `±15m`) é validado no servidor para impedir qualquer sobreposição com outro atendimento da mesma profissional.
- **Multi-especialidade:** profissionais podem ter mais de uma especialidade (`specialties[]`). No modal de agendamento, apenas serviços cuja categoria pertença às especialidades da profissional selecionada ficam disponíveis.
- **Proteção contra exclusão de itens pagos:** um atendimento já liquidado (`payoutStatus = SETTLED`) não pode ser cancelado nem retornado para `PENDING` na Agenda; é necessário primeiro clicar em **Desfazer** no Financeiro.

---

## 4. Regras de Equipe, Serviços e Auditoria

- **Arquivamento de Profissionais:** ao remover uma profissional que já possui atendimentos confirmados no histórico, o sistema exige o **arquivamento** (`active = false`) em vez de exclusão definitiva. O arquivamento cancela apenas agendamentos futuros ainda `PENDING`, remove a profissional da agenda ativa e preserva 100% dos dados financeiros para auditoria e Imposto de Renda.
- **Arquivamento de Serviços:** serviços já utilizados em atendimentos anteriores são arquivados (`active = false`), saindo das opções de novos agendamentos sem quebrar o histórico financeiro.
- **Relatório Fiscal / IR (`/dashboard/team/[id]`):** calcula os ganhos confirmados em 4 horizontes (**Última Semana**, **Último Mês**, **Últimos 3 Meses** e **Anual**) e gera a tabela mês a mês (**Janeiro a Dezembro**) usando a taxa congelada de cada atendimento pago.

---

## 5. Regras Estritas de Privacidade e WhatsApp

1. **Sigilo de Porcentagem (`%`) e Faturamento Bruto:**
   - Usuárias com papel `PROFESSIONAL` **nunca** recebem nem visualizam sua `%`, o valor bruto cobrado da cliente, a parte do salão ou os valores de outras profissionais — nem na tela, nem nos payloads de Server Actions, nem no recibo de WhatsApp.
   - O recibo semanal enviado pelo WhatsApp informa apenas: período, quantidade de atendimentos, total de repasses, vales descontados (se houver) e valor líquido pago.
2. **Privacidade do Visitante (`/horarios`):**
   - Visitantes veem apenas quais blocos estão ocupados (`Horário Reservado`) ou livres por especialidade. Nome da cliente, telefone e valores nunca são enviados ao navegador.
3. **Compatibilidade de Mensagens WhatsApp (`wa.me`):**
   - Links `https://wa.me/55...` não utilizam emojis fora do plano BMP (4 bytes) porque o WhatsApp Web/Desktop pode corrompê-los em ``. As mensagens usam texto limpo, marcadores `-` e negrito `*texto*`.
