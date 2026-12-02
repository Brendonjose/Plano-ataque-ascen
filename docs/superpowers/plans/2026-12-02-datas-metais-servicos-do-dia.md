# Datas no lançamento, Louças × Metais e Serviços do dia — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registrar início e fim por apto, separar Metais de Louças sem mexer nos outros 11 serviços, e criar a aba Serviços do dia com a data a cumprir.

**Architecture:**
- Metais vira o serviço `ordem: 13`, **no fim** de `PA.modelo.SERVICOS`, para que os índices por ordem (`res.itens[94*(ordem-1)+idx]`, BASE da v6) continuem valendo.
- Uma lista nova, `PA.modelo.FLUXO` (Piso … Louças, **Metais**, Limpeza grossa … Entrega), dá a ordem de cálculo (topológica) e a ordem de exibição.
- O prazo acumulado mantém a soma linear da v6 para a cadeia principal. Metais (`paralelo: true`) fica fora dela e usa `prazo(metais) + prazoAcum(checklist)`.
- A conversão dos dados existentes é feita por `PA.modelo.migrarMetais(estado)` (cliente/local/backup/importação) e pela migração 6 no servidor (mesmos ids determinísticos).

**Tech Stack:** JS puro, `node --test`, Playwright e PocketBase 0.34.

**Spec:** `docs/superpowers/specs/2026-12-02-datas-metais-servicos-do-dia-design.md`

## Global Constraints

- **Fidelidade v6:** os testes de fidelidade existentes (`tests/fidelidade*.test.js`, `tests/cenarios.test.js`, oráculo) dos 12 serviços originais passam **sem alterar valores esperados**. Só pode mudar a contagem de itens (94 × 13).
- **Metais:**
  - `preds: [4]`, `predsCron: [4]`, `suc: 10`, `paralelo: true`, `aguardando: 'portas'`.
  - O Checklist (ordem 10) passa a ter `preds: [9, 13]` e `predsCron: [9, 13]`.
  - A Limpeza grossa continua com `preds: [5]`.
- **Conversão** (spec §6.3):
  - Louças '1' → Metais '1', com a mesma `dataReal`/`concluidoEm`;
  - Louças 'canc' → Metais 'canc';
  - o resto fica sem lançamento;
  - parâmetros, estratégia (`segueprioridade`, `escopo`, `rotulo`), `retratoBase` e equipe copiados de Louças;
  - idempotente: só roda se `estado.cronograma.servicos.metais` não existir.
- **Datas no lançamento:**
  - "Concluído" exige `dataReal`;
  - "Em andamento" grava `dataInicio` (hoje ou outra data), que é preservado ao concluir;
  - `limpar` e a volta para não iniciado apagam;
  - datas futuras são recusadas, e a conclusão não pode ser anterior ao início.
- **Serviços do dia:**
  - `dataCumprir` = combinada (compromisso mais recente da empreiteira, serviço não executado) ou necessária, como em `PA.motor.relatorio`;
  - janela `[workday(dataCumprir, -max(1, ceil(ciclo))), dataCumprir]`;
  - fora da janela e com `D > dataCumprir` → atrasado.
- Português, DD/MM/AAAA. Migrações aditivas/idempotentes. Backup antes do merge: branch `backup/v3-compromissos` = `main` atual.

## Review Focus

1. Apto com Louças concluída e Limpeza fina concluída, mas Metais pendente. O Checklist fica Bloqueado ("Aguardando limpeza fina e metais"), e o Painel e a Torre não quebram. *(Task 2, `checklist exige metais`)*
2. Rodar a migração 6 duas vezes, ou carregar um backup já convertido, não duplica nem sobrescreve lançamentos de Metais feitos depois. *(Task 3, `conversão idempotente`)*
3. Lançamento em vários aptos como "Em andamento" com outra data grava a mesma `dataInicio` em todos e preserva a de quem já tinha. *(Task 1, `vários aptos em andamento`)*
4. Empreiteira de Metais diferente da de Louças (ajustada no Cronograma). Relatório, compromissos e serviços do dia mostram Metais na empreiteira certa. *(Task 2, `metais com outra empreiteira`)*
5. Dia sem nenhum item na janela (fim de semana/feriado). A aba mostra um estado vazio claro, sem erro. *(Task 4, `dia sem itens`)*

---

### Task 1: Datas no lançamento

**Files:**
- Modify:
  - `app/js/acoes.js` (`lancar`, `lancarVarios`, `limpar`, `marcarConclusao` → também `dataInicio`);
  - `app/js/ui/lancar.js` (modal: data obrigatória ao concluir; escolha hoje/outra ao iniciar);
  - `app/js/dados/servidor.js` (`data_inicio` ⇄ `dataInicio`);
  - `servidor/pb_migrations/1700000006_metais_inicio.js` (campo `data_inicio` aqui; a conversão de Metais vem na Task 3, no mesmo arquivo).
- Test: `tests/datas-lancamento.test.js`, `tests/servidor/adaptador.test.js`, `tests/e2e/lancar.test.js`

**Interfaces — Produces:**
- `PA.acoes.lancar(estado, servicoId, apto, {codigo, dataReal?, dataInicio?, obs?})` e `lancarVarios(..., {codigo, dataReal?, dataInicio?, obs?})`:
  - devolvem o estado **inalterado** e lançam `Error` com mensagem em português quando a regra de datas falha;
  - a tela captura e mostra o toast.
- `PA.acoes.validarDatas(servicoId, valor, anterior, hojeReal) -> string|null` (mensagem de erro ou null).

**Regras:**
- **Concluído** (`codigoConcluido`):
  - `dataReal` obrigatória;
  - `dataReal ≤ hojeReal`;
  - `dataReal ≥ dataInicio`, quando houver.
- **'and':**
  - `dataInicio` = a informada, senão a anterior, senão hoje;
  - precisa ser ≤ hoje.
- **Outros códigos** ('canc', rejunte '3'/'6', vazio): sem `dataInicio`, exceto que concluído preserva o início anterior. `limpar` apaga as duas datas.
- **Excluído da validação:** `PA.acoes.vistoria` (`lancEntrega`), que já tem a sua data.
- **Na tela:**
  - "Concluído" abre um passo curto: campo de data (padrão hoje) e confirmar;
  - "Em andamento" abre: ( ) hoje ( ) outra data [__] e confirmar;
  - para quem já tinha data, o campo vem com a data existente.

- [ ] **Step 1:** Escrever os testes que falham:
  - `concluir sem data é recusado`;
  - `concluir com data futura é recusado`;
  - `conclusão antes do início é recusada`;
  - `em andamento grava dataInicio hoje ou informada`;
  - `dataInicio é preservado ao concluir e apagado ao limpar`;
  - `vários aptos em andamento` (mesma data para todos; quem já tinha mantém);
  - ida e volta de `dataInicio` pelo servidor;
  - e2e: lançar "Concluído" pela tela pede a data e grava `dataReal`; "Em andamento" com outra data grava `dataInicio`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Atualizar os testes existentes que lançam '1' sem data (tests/*, e2e) para passar `dataReal`. Cada ajuste vira uma linha de Ruling no ledger.
- [ ] **Step 4:** `npm test`, `node --test tests/servidor/*.test.js` e `npm run e2e`. Esperado: tudo PASS.
- [ ] **Step 5:** Commit `lançamento: data obrigatória ao concluir e data de início`.

### Task 2: Metais no modelo e no motor

**Files:**
- Modify:
  - `app/js/modelo.js` (serviço 13, `FLUXO`, `paralelo`, Checklist com dois preds, `ETAPAS_QUADRO` Metais → ordem 13, nome "Louças", `estadoVazio` inclui metais);
  - `app/js/motor/status.js` (`grade`/`escopoAplicado` em `FLUXO`; serviço com vários preds: 'canc' se algum for 'canc', 'ok' se todos forem '1', senão 'N/L'; `aguardando` do Checklist: "limpeza fina e metais");
  - `app/js/motor/cronograma.js` (laço em `FLUXO`; `prazoAcum` ignora `paralelo` e, para o paralelo, `prazo + prazoAcum(suc)`);
  - `app/js/motor/datas-apto.js` (laço da data necessária em `FLUXO` invertido em vez de `o = 12..1`);
  - `app/js/motor/torre.js` (Entrega achada por `ordem === 12`, não por índice);
  - `app/js/importar.js` (ignora a ordem 13 ao ler a BASE; no fim chama `migrarMetais`);
  - telas que listam serviços (`lancar.js` fita, apto e `itemDe`; `painel.js`, `acompanhamento.js`, `config.js`, `alteracoes.js`, `exportar.js`): exibir em `FLUXO`.
- Test: `tests/metais.test.js` + os testes de fidelidade existentes

**Interfaces — Produces:**
- `PA.modelo.FLUXO` (array de serviços na ordem da obra);
- `PA.modelo.POR_ID.metais`;
- `PA.modelo.migrarMetais(estado) -> estado` (cópia; idempotente; regras da seção Global Constraints).

- [ ] **Step 1:** Escrever os testes que falham:
  - `fidelidade v6 inalterada` (rodar os de fidelidade e comparar os 12 serviços originais item a item com o resultado de antes, salvo em fixture JSON gerada **antes** da mudança por `tools/retrato-motor.js`);
  - `metais liberado só depois de portas`;
  - `limpeza grossa independe de metais`;
  - `checklist exige metais`;
  - `limites pelo caminho da cadeia principal` (limite de Portas igual ao de antes; limite de Metais = meta − prazo(metais) − prazoAcum(checklist));
  - `migrarMetais segue a tabela da spec e é idempotente`;
  - `metais com outra empreiteira`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar `npm test`. Esperado: PASS, incluindo os de fidelidade com os valores originais.
- [ ] **Step 5:** Commit `modelo: Metais como serviço próprio, em paralelo, segurando o Checklist`.

### Task 3: Conversão (local e servidor) e camada de dados

**Files:**
- Modify:
  - `app/js/ui/app.js` (ao carregar do armazenamento local e de backup: `migrarMetais`; no modo servidor, depois de `carregar()`, aplica `migrarMetais` como segurança sem gerar operações);
  - `app/js/acoes.js` (`restaurarJSON`, `importarPorCima` → `migrarMetais`);
  - `app/js/dados/diff.js` (`chavesEquipe` inclui metais);
  - `servidor/pb_migrations/1700000006_metais_inicio.js`: conversão em transação.
- Test: `tests/metais.test.js`, `tests/servidor/migracao6.test.js`

**A migração 6 (depois do campo `data_inicio`):**
- Lê o parâmetro `cronograma` e, se não existir `servicos.metais`, copia de `loucas`.
- Faz o mesmo para `estrategia` (`segueprioridade`, `escopo`, `rotulo`) e `retratoBase`.
- Cria a equipe `metais` com o valor de `loucas`.
- Para cada lançamento `servico='loucas'` com código '1' ou 'canc', cria `servico='metais'` com o mesmo código, `data_real` e `concluido_em`.
- Ids iguais aos do cliente: copia a função `hash` de `diff.js` para dentro da migração. O teste compara com `PA.dados.ids.lanc('metais', apto)`.
- Não faz nada se já houver um lançamento de metais para o apto, ou se `servicos.metais` já existir.

- [ ] **Step 1:** Escrever os testes que falham:
  - `conversão no servidor` (banco com dados v3 + a migração 6 → os registros de metais seguem a tabela, com ids = `ids.lanc`);
  - `conversão idempotente` (rodar de novo não muda nada; um lançamento de metais criado depois não é sobrescrito);
  - `carregar do servidor convertido = migrarMetais do estado local`;
  - `backup antigo restaurado ganha metais`.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar `npm test` e `node --test tests/servidor/*.test.js`. Esperado: PASS.
- [ ] **Step 5:** Commit `dados: conversão de Louças e metais e campo data_inicio (migração 6)`.

**Checkpoint 1:** revisor independente das Tasks 1–3. Corrigir os achados com testes.

### Task 4: Aba Serviços do dia

**Files:**
- Create: `app/js/motor/servicos-dia.js`, `app/js/ui/servicos-dia.js`
- Modify: `app/index.html`, `tests/helpers.js`, `tests/e2e/perfis.test.js` (menu "Serviços do dia")
- Test: `tests/servicos-dia.test.js`, `tests/e2e/servicos-dia.test.js`

**Interfaces — Produces:**
- `PA.motor.servicosDoDia(estado, res, {dia, prumada?, empreiteira?}) -> {dia, porServico: [{servicoId, nome, itens: [{apto, final, status, empreiteira, dataCumprir, combinado, dataInicio, atrasado, pendencias}], deveriam, emExecucao, paradosLiberados, bloqueados, atrasados}], totais: {deveriam, emExecucao}}`.
  - A ordem dos serviços segue `FLUXO`; serviços sem itens são omitidos.
- Tela `registrarTela('servicos-dia', { titulo: 'Serviços do dia', menu: 'Serviços do dia', icone: 'cronograma', render })` para todos os perfis.

**Regras:** as da seção Global Constraints. `dataCumprir` vem da mesma função do relatório: extrair `dataCumprirDe(estado, emp, it)` de `motor/relatorio.js` e reusá-la. `emExecucao` conta status 'Em andamento'.

- [ ] **Step 1:** Escrever os testes que falham:
  - `janela pelo ciclo`;
  - `atrasado depois da data`;
  - `combinada vence necessária`;
  - `totais`;
  - `filtro de empreiteira e prumada`;
  - `dia sem itens`;
  - e2e: abre a aba, troca o dia, vê os cartões e a marca *combinado* de um compromisso salvo.
- [ ] **Step 2:** Rodar os testes. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar `npm test` e `npm run e2e`. Esperado: PASS.
- [ ] **Step 5:** Commit `tela: serviços do dia`.

### Task 5: Prévia, operação e entrega

- [ ] **Step 1:** Atualizar o teste da prévia (abre `#servicos-dia` e vê os cartões; a fita da Torre tem 13 serviços com Metais depois de Louças). Rodar: FAIL.
- [ ] **Step 2:** Atualizar o `tools/gerar-previa.js` se preciso.
- [ ] **Step 3:** Acrescentar `backup/v3-compromissos` à tabela de volta do `OPERACAO.md`.
- [ ] **Step 4:** Rodar as três suítes: PASS.
- [ ] **Step 5:** Commit.

**Checkpoint 2:** revisor independente da branch toda; corrigir os achados e publicar a prévia. Esperar a aprovação do Brendon, enviar a branch de backup, fazer o merge e passar os comandos da EC2.
