# Compromissos semanais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A obra monta a lista semanal de compromissos de cada empreiteira (datas do relatório, congeladas). O sistema mede sozinho a aderência, os atrasos e os motivos.

**Architecture:**
- Motor puro `PA.motor.compromissos` (situação, aderência, sugestão).
- Ações `PA.acoes.compromisso` num único `alterar`.
- Nova op `compromisso` na camada de dados e coleção PocketBase `compromissos` (migração 5, aditiva, que também acrescenta `concluido_em` em `lancamentos`).
- Tela `compromissos` com a seção Aderência.

**Tech Stack:** JS puro (`PA.*`), `node --test`, Playwright e PocketBase 0.34, como hoje.

**Spec:** `docs/superpowers/specs/2026-12-01-compromissos-semanais-design.md`

## Global Constraints

- Migração apenas aditiva. Registros antigos ficam intactos, e `concluido_em` antigo = 0.
- Permissões de escrita:
  - `compromissos`: EDITA (admin e obra);
  - parâmetro `motivosCompromisso`: só admin (regra da coleção `parametros`).
- Leitura: ATIVO.
- Limites de texto no cliente: empreiteira 120, motivo 80, obs 500.
- Datas em serial do sistema. Dias úteis com `estado.feriados` (`PA.datas.workday` / `networkdays`).
- `concluidoEm` usa `PA.datas.hojeSerial()` (data real), nunca a data de conferência. Ele não entra em nenhuma fórmula da v6.
- **Item vencido** (hoje > `dataCombinada`) fica travado:
  - `salvarLista` não o remove nem muda a sua data;
  - só `passarAdiante` cria a continuação.
- **"Lançado com atraso"**: `dataReal` mais de 2 dias úteis anterior a `concluidoEm`.
- **Aderência** = cumpridos no prazo ÷ itens vencidos (exclui "no prazo" e "cancelado").
- **Cores da aderência:** ≥ 80% verde, 60–79% âmbar, < 60% vermelho.
- Português, DD/MM/AAAA.
- Backup antes do merge: branch `backup/v3-tela-unica` = `main` atual, mais a seção de volta no `OPERACAO.md`.

## Review Focus

1. Semana com feriado ou item com data no fim de semana. O atraso conta em dias úteis, e um feriado não vira atraso. *(Task 1, teste `atraso em dias úteis com feriado`)*
2. Item salvo duas vezes, ou a mesma lista salva de novo depois de lançamentos, não duplica nem descongela `dataRelatorio`. *(Task 2, `salvar de novo não duplica nem muda a data congelada`)*
3. Apto que vira Cancelado depois do combinado sai da conta e não derruba a aderência. *(Task 1, `cancelado fica fora da conta`)*
4. Empreiteira com nome em maiúsculas ou minúsculas diferentes do cronograma. A sugestão e o filtro comparam sem diferenciar maiúsculas, com o mesmo `low()` do relatório. *(Task 1, `sugestão ignora maiúsculas da empreiteira`)*
5. Desfazer logo após "passar adiante" remove o item novo e devolve o original ao estado anterior. *(Task 2, `desfazer passar adiante`)*

---

### Task 1: Motor `PA.motor.compromissos`

**Files:**
- Create: `app/js/motor/compromissos.js`
- Modify: `app/index.html` (script depois de `motor/entregas.js`), `tests/helpers.js` (carregar o arquivo), `tools/gerar-previa.js`, se ele listar scripts (gera do `index.html`, então não precisa)
- Test: `tests/compromissos.test.js`

**Interfaces:**
- Consumes:
  - `PA.motor.calcular(estado, hoje)`, `res.itens` com `{ordem, servicoId, apto, status, empreiteira, dataNecessaria, final, grupo}`;
  - `PA.motor.relatorio(estado, res, {empreiteira})` → `linhas[]` com `{servicoId, apto, situacao, dataNecessaria}`;
  - `PA.motor.daEmpreiteira`.
- Produces:
  - `semanaDe(serial) -> serial` (segunda-feira);
  - `fimSemana(semana, feriados) -> serial` (último dia útil até domingo);
  - `dataConclusao(estado, item) -> {data: serial|null, fonte: 'real'|'concluidoEm'|'sem', lancadoComAtraso: bool}`;
  - `situacao(estado, res, c) -> {codigo: 'prazo'|'atraso'|'nao'|'aberto'|'cancelado'|'adiante', diasAtraso, concluidoEm, fonte, lancadoComAtraso, semMotivo}`;
  - `resumo(estado, res, {semana?, empreiteira?, de?, ate?}) -> {itens: [{...c, sit}], total, prazo, atraso, nao, aberto, adiante, aderencia: number|null, atrasoMedio: number|null, porMotivo: [{motivo, n}], porSemana: [{semana, aderencia, n}], porEmpreiteira: [{empreiteira, semanas: {[semana]: aderencia}}]}`;
  - `sugerir(estado, res, empreiteira, semana) -> [{servicoId, apto, dataRelatorio, dataCombinada, marcado, bloqueado}]`;
  - `MOTIVOS_PADRAO` (9 textos do spec §6.4, nesta ordem) e `motivos(estado)`. Os dois também saem em `PA.modelo.motivosCompromisso` para a tela de Config.

**Regras que o teste fixa (spec §6.3):**
- **Data da conclusão**, nesta ordem: `lanc.dataReal` > `lanc.concluidoEm` > `fonte:'sem'`. Com `'sem'`, o item conta como prazo e fica sinalizado.
- **`adiante`**: item não concluído até a data e com um sucessor (outro compromisso com `origem === c.uid`). Fica congelado como não cumprido: entra no denominador como falha e não entra no atraso médio. Se o apto for concluído depois, o original continua `adiante`.
- **`diasAtraso`** = `networkdays(dataCombinada, data, fer) - 1`.
- **`semMotivo`** = (`codigo` 'nao', 'adiante' ou 'atraso') sem `motivo`.
- **`sugerir`:**
  - entram os itens do relatório da empreiteira com situação diferente de Executado;
  - `marcado = !bloqueado && dataNecessaria <= fimSemana`;
  - os bloqueados vêm com `marcado:false`;
  - `dataCombinada` = `dataRelatorio`, ou `fimSemana` se `dataRelatorio` for nula ou menor que a semana;
  - itens com `dataNecessaria` depois do fim da semana são omitidos.

- [ ] **Step 1: Escrever os testes que falham** em `tests/compromissos.test.js` (fixture v6, `HOJE_FIXTURE`, `deISO`). Testes:
  - `semanaDe e fimSemana`: `semanaDe(deISO('2026-12-03')) === deISO('2026-11-30')`; `fimSemana` com feriado na sexta → quinta.
  - `cinco situações`. Para 5 itens sintéticos com lançamentos montados:
    - concluído no dia → `'prazo'`;
    - concluído 2 dias úteis depois → `'atraso'` com `diasAtraso === 2`;
    - vencido sem lançamento → `'nao'`;
    - data futura → `'aberto'`;
    - apto fora do escopo → `'cancelado'`.
  - `ordem das fontes de data`: `dataReal` vence `concluidoEm`; só `concluidoEm` → fonte `'concluidoEm'`; concluído sem as duas → `fonte:'sem'` e `codigo:'prazo'`.
  - `lançado com atraso`: `dataReal` 3 dias úteis antes de `concluidoEm` → `true`; 2 dias → `false`.
  - `atraso em dias úteis com feriado`: combinado na sexta, concluído na segunda seguinte com o sábado como feriado → `diasAtraso === 1`.
  - `cancelado fica fora da conta`: 1 prazo, 1 nao e 1 cancelado → `aderencia === 0.5`.
  - `passado adiante`: original vencido com sucessor → `'adiante'`. Com o apto concluído depois, continua `'adiante'`. `aderencia` da semana original conta-o como falha, e `atrasoMedio` o ignora.
  - `sugestão`: para `'Camargo'` (Louças), todos os `marcado` têm `dataNecessaria <= fimSemana`; bloqueados vêm `marcado:false`; nenhum Concluído aparece.
  - `sugestão ignora maiúsculas da empreiteira`: `sugerir(...,'CAMARGO',...)` dá o mesmo comprimento que `'Camargo'`.
  - `piso A definir aparece para DS e Juninho`: algum apto de piso "A definir" está em `sugerir` das duas (pule se a fixture não tiver nenhum; verifique com `res.itens`).
- [ ] **Step 2:** `node --test tests/compromissos.test.js`. Esperado: FAIL (`PA.motor.compromissos` indefinido).
- [ ] **Step 3: Implementar `app/js/motor/compromissos.js`** no padrão `(function (root) {...})(globalThis)`, registrando `PA.motor.compromissos = { semanaDe, fimSemana, dataConclusao, situacao, resumo, sugerir }` e `PA.modelo.motivosCompromisso = { padrao: MOTIVOS_PADRAO, de: motivos }`. A sugestão reusa `PA.motor.relatorio` (mesma regra de piso "A definir").
- [ ] **Step 4:** `node --test tests/compromissos.test.js`. Esperado: PASS. Depois `npm test`: tudo passa.
- [ ] **Step 5: Commit** `motor: compromissos semanais (situação, aderência, sugestão)`.

### Task 2: Estado, ações e `concluidoEm`

**Files:**
- Modify:
  - `app/js/modelo.js` (`estadoVazio`: `compromissos: []`, `motivosCompromisso: null`);
  - `app/js/acoes.js` (`lancar`, `limpar`, `lancEntrega`, `importarPorCima`, novo `compromisso`).
- Test: `tests/compromissos-acoes.test.js`

**Interfaces:**
- Consumes: `PA.motor.compromissos.semanaDe`.
- Produces:
  - `PA.acoes.compromisso.salvarLista(estado, {semana, empreiteira, itens: [{servicoId, apto, dataRelatorio, dataCombinada}]}, hojeReal?) -> estado`;
  - `PA.acoes.compromisso.justificar(estado, uid, motivo, obs) -> estado`;
  - `PA.acoes.compromisso.passarAdiante(estado, uid, novaData) -> estado`;
  - item salvo: `{uid, semana, empreiteira, servicoId, apto, dataRelatorio, dataCombinada, motivo:'', obs:'', origem:''}`;
  - lançamento: `concluidoEm` quando concluído.

**Regras:**
- **`salvarLista`:**
  - a chave é (semana, empreiteira em minúsculas, servicoId, apto);
  - item existente: mantém `uid` e `dataRelatorio`, e só troca `dataCombinada` se não estiver vencido;
  - itens da mesma semana e empreiteira que não vierem na lista são removidos, exceto os vencidos (`hojeReal > dataCombinada`, com `hojeReal` padrão `PA.datas.hojeSerial()`), que ficam;
  - limita os textos aos tamanhos da seção Global Constraints.
- **`passarAdiante`:**
  - cria um item novo na semana `semanaDe(novaData)` com `origem` = uid e a `dataRelatorio` original;
  - se já existir um item com a mesma chave lá, só atualiza a data e a origem.
- **`concluidoEm`:**
  - `lancar` define `concluidoEm = hojeSerial()` quando o código novo é concluído e o anterior não tinha `concluidoEm`;
  - se já tinha, preserva;
  - se o código novo não é concluído, remove.
  - Conta como concluído: `norm(codigo)` em `['1', '2']` para piso e `'1'` nos demais. Confirme lendo `app/js/motor/status.js` e use o mesmo critério.
- `lancEntrega` com `'1'` grava `concluidoEm` da mesma forma. `limpar` apaga.
- `importarPorCima` mantém `compromissos` e `motivosCompromisso` do estado atual, como já faz com as vistorias.

- [ ] **Step 1: Testes que falham:**
  - `salvar cria itens com data congelada`;
  - `salvar de novo não duplica nem muda a data congelada` (salva, lança um apto, salva de novo com outra `dataRelatorio` → mesmo uid, `dataRelatorio` original);
  - `item vencido não é removido nem muda de data` (`hojeReal` depois da data);
  - `item no prazo pode ser removido`;
  - `justificar limita textos`;
  - `passar adiante cria continuação com origem`;
  - `desfazer passar adiante` (`PA.acoes.desfazer` remove o novo e o original fica igual);
  - `concluidoEm gravado, preservado e apagado` (lançar '1' → tem; lançar '1' de novo com obs → mesma data; lançar 'and' → sem; limpar → sem);
  - `aprovar vistoria grava concluidoEm na Entrega`;
  - `importar por cima mantém compromissos`.
- [ ] **Step 2:** `node --test tests/compromissos-acoes.test.js`. Esperado: FAIL.
- [ ] **Step 3:** Implementar as ações acima em `acoes.js`, cada uma num único `alterar` com rótulo em português (ex.: `Compromissos · Camargo · semana 30/11`).
- [ ] **Step 4:** O teste e o `npm test` passam, incluindo os testes de fidelidade v6.
- [ ] **Step 5: Commit** `ações: compromissos e concluidoEm`.

### Task 3: Dados e servidor

**Files:**
- Create: `servidor/pb_migrations/1700000005_compromissos.js`
- Modify:
  - `app/js/dados/diff.js` (op `compromisso`, `PARAMS` + `motivosCompromisso`, `ids.compromisso = uid => 'c' + hash(uid)`);
  - `app/js/dados/servidor.js` (`COLECOES`, mapeamentos, `concluido_em` em `lanc`, ordem de carga, corpo de `importarTudo`);
  - `servidor/pb_hooks/autoria.pb.js` (lista + `'compromissos'`);
  - `servidor/pb_hooks/importacao.pb.js` (`tabelas` + `compromissos`).
- Test: `tests/compromissos.test.js` (ida e volta), `tests/servidor/regras.test.js`, `tests/servidor/adaptador.test.js`

**Interfaces:**
- Op: `{tipo:'compromisso', uid, valor}`.
- Registro: `{uid, semana, empreiteira, servico, apto, data_relatorio, data_combinada, motivo, obs, origem}`, com datas nulas → 0 e de volta → null.

**Migração 5:**
- Coleção `compromissos` com os campos do spec §6.6 (`text` uid max 40, `number` onlyInt, `empreiteira` max 120, `servico` max 40, `motivo` max 80, `obs` max 500, `origem` max 40, `atualizado_por` max 32, autodates).
- Índices: `CREATE UNIQUE INDEX idx_comp_uid ON compromissos (uid)` e `CREATE UNIQUE INDEX idx_comp_chave ON compromissos (semana, empreiteira, servico, apto)`.
- Campo `number` `concluido_em` (onlyInt) acrescentado à coleção `lancamentos` via `findCollectionByNameOrId` + `fields.add`.
- Down: remove a coleção e o campo.

- [ ] **Step 1: Testes que falham:**
  - ida e volta `diff`/`aplicarOps`/`opParaRegistro`/`registroParaOp` de um compromisso e de um lançamento com `concluidoEm`;
  - regras:
    - obra cria compromisso;
    - diretoria e empreiteira recebem 403/400 ao criar;
    - empreiteira lista;
    - duplicata da chave é recusada;
  - migração sobre um banco com dados da v3: os lançamentos continuam com o mesmo código e `concluido_em` = 0.
- [ ] **Step 2:** `npm test` e `node --test tests/servidor/*.test.js`. Esperado: FAIL nos novos.
- [ ] **Step 3:** Implementar a migração, o mapeamento e os hooks.
- [ ] **Step 4:** `npm test` e `node --test tests/servidor/*.test.js`: tudo passa.
- [ ] **Step 5: Commit** `dados: coleção compromissos e concluido_em (migração 5)`.

**Checkpoint 1:** revisor independente das Tasks 1–3 (motor, ações, migração, regras). Corrigir os achados com testes antes da Task 4.

### Task 4: Telas Compromissos e Aderência, Config de motivos

**Files:**
- Create: `app/js/ui/compromissos.js`
- Modify:
  - `app/index.html` (script depois de `ui/reprovas.js`);
  - `app/js/ui/config.js` (cartão "Motivos de não cumprimento", espelhando `categorias(ctx)`);
  - `app/css/estilo.css` (pills `sit-prazo` / `sit-atraso` / `sit-nao` / `sit-aberto` / `sit-adiante`, células da aderência `ad-bom` / `ad-medio` / `ad-ruim`, com variantes no modo escuro).
- Test: `tests/e2e/compromissos.test.js`, `tests/e2e/perfis.test.js` (menus)

**Interfaces:**
- Consumes: Tasks 1–2, `PA.ui.registrarTela`, `PA.ui.pode('lancar')`, `ctx.usuario.empreiteira` (empreiteira logada).
- Produces: tela `registrarTela('compromissos', { titulo: 'Compromissos', menu: 'Compromissos', icone: 'lista' (ou um ícone existente), render })` para todos os perfis.

**Comportamento (spec §6.5):**
- **Topo:** seletor de empreiteira (lista do cronograma + piso DS e Juninho; a empreiteira logada fica fixa), semana com ◀ ▶ e o botão **Montar lista** (só `pode('lancar')`).
- **Cards da semana:** aderência, no prazo, com atraso, não cumpridos, ainda no prazo, atraso médio.
- **Tabela:** serviço, apto, data do relatório, data combinada, situação (pill), concluído em (com "data não registrada" / "lançado com atraso"), atraso, motivo, obs.
- **Montar lista:** modal com `sugerir()`. Cada linha tem checkbox e data editável. Item vencido aparece travado (checkbox e data desabilitados, com o texto "vencido: use Passar para a próxima semana"). Salvar chama `salvarLista`.
- **Nas linhas `nao`/`atraso`/`adiante`:** select de motivo e obs, que chamam `justificar`. Nas linhas `nao`, o botão "→ próxima semana" pede a data (padrão `fimSemana` da semana seguinte) e chama `passarAdiante`.
- **Seção Aderência:**
  - tabela empreiteira × últimas 8 semanas, com a cor pela regra da seção Global Constraints e "—" sem itens vencidos;
  - gráfico de linha da aderência geral por semana (Chart.js, como `graficos.js`);
  - ranking de motivos no estilo `.ranking-barras` de Reprovas.
- Empreiteira e diretoria veem tudo sem botões de edição.
- A empreiteira abre filtrada na própria empresa.

- [ ] **Step 1: Teste e2e que falha** `tests/e2e/compromissos.test.js` (local mode, `importarV6`):
  - abrir `#compromissos`, escolher `Camargo` e Montar lista;
  - confirmar ≥ 1 marcado e salvar;
  - a tabela tem as linhas;
  - lançar um apto da lista como concluído via `PA.ui.aplicar(PA.acoes.lancar(...))`;
  - a pill da linha vira "No prazo";
  - num item vencido, simulado com a data de conferência à frente (`sessionStorage` `pa.hojeConferencia`, como nos testes existentes), escolher um motivo;
  - o ranking mostra o motivo;
  - não houve erros de página.

  Atualizar os menus esperados em `perfis.test.js` com `'Compromissos'`.
- [ ] **Step 2:** `node --test tests/e2e/compromissos.test.js`. Esperado: FAIL.
- [ ] **Step 3:** Implementar a tela, a Config e o CSS.
- [ ] **Step 4:** `npm run e2e`: tudo passa (inclui perfis e servidor).
- [ ] **Step 5: Commit** `tela: compromissos semanais e aderência`.

### Task 5: Prévia, backup e operação

**Files:**
- Modify:
  - `tools/gerar-previa.js` (compromissos de exemplo: 2 empreiteiras × 2 semanas, com prazo, atraso, nao com motivo e adiante, todos com obs "Exemplo");
  - `tests/e2e/previa.test.js` (abre `#compromissos` e vê a tabela);
  - `OPERACAO.md` (linha `backup/v3-tela-unica` na tabela de versões).

- [ ] **Step 1:** Atualizar o teste da prévia: `#compromissos` mostra a tabela e o card de aderência, sem erros.
- [ ] **Step 2:** Rodar o teste. Esperado: FAIL.
- [ ] **Step 3:** Gerar os exemplos no `gerar-previa.js` usando `PA.acoes.compromisso.*` e `PA.acoes.lancar`.
- [ ] **Step 4:** `npm test`, `node --test tests/servidor/*.test.js` e `npm run e2e` passam.
- [ ] **Step 5: Commit** `prévia e operação: compromissos`.

**Checkpoint 2:** revisor independente de toda a branch contra o `main`. Corrigir os achados, publicar a prévia no mesmo Artifact e esperar a aprovação do Brendon. Antes do merge, enviar `backup/v3-tela-unica` = `origin/main`.
