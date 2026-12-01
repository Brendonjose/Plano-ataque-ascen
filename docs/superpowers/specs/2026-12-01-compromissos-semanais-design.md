# Compromissos semanais e aderência às datas — design

Data: 01/12/2026 · Sistema: Plano de Ataque Ventisette (v3 em produção, tela única Torre)

## 1. Intenção

A engenharia da ASCEN quer **medir a aderência das empreiteiras às datas que a obra passa para elas**, e o Brendon quer cobrar com números sem que os relatórios fiquem "furados" quando algo atrasa.

Toda semana a obra faz uma **reunião com cada empreiteira**. A **obra monta a lista** de compromissos da semana. Cada item é um apto de um serviço com uma **data própria**, tirada do **relatório da empreiteira** que o sistema já gera (a data que o apto precisa cumprir para a obra bater a meta). A data fica **congelada** no combinado. O sistema confere sozinho, pelos lançamentos do dia a dia, se cada item foi cumprido na data, antes, com atraso ou não foi cumprido. Sai a aderência por semana e por empreiteira, o atraso médio e o ranking de motivos de não cumprimento.

## 2. Objetivos

1. Montar a lista da semana por empreiteira em poucos minutos, com sugestão automática a partir das datas do relatório.
2. Congelar a data combinada de cada item. Ela não muda quando a projeção muda.
3. Medir cada item automaticamente: cumprido no prazo (inclui antes), cumprido com N dias úteis de atraso, não cumprido, ainda no prazo.
4. Registrar o motivo de cada item não cumprido, com ranking de motivos.
5. Passar item não cumprido para a semana seguinte com nova data, guardando a data original.
6. Painel de aderência por empreiteira e semana, com evolução ao longo das semanas.
7. Empreiteira vê os próprios compromissos e a própria aderência. Diretoria vê tudo.

## 3. Não objetivos (desta versão)

- Empreiteira editar ou aceitar a lista no sistema (o "de acordo" acontece na reunião).
- Foto automática de todo o relatório (opção 2, descartada).
- Notificações por e-mail ou WhatsApp.
- Lista por equipe ou por pessoa da empreiteira.
- Alterar as regras de cálculo da v6 (motor de datas, folga, status).

**Anti-objetivos (seria fracasso mesmo funcionando):**
- A data combinada mudar sozinha depois de salva.
- Contar como "não cumprido" um item concluído só porque ninguém digitou a data real.
- Atrasar o lançamento diário da obra (a medição tem que ser automática).
- Mexer em dados existentes na migração.

## 4. Restrições

- Mesma pilha: JS puro (`PA.*`), motor puro testável, PocketBase 0.34 na EC2, custo zero extra.
- Migração **apenas aditiva** (coleção nova + campo novo opcional). Antes do merge: branch `backup/v3-tela-unica` com o `main` atual, backup do banco pelo painel `/_/` e instruções de volta no `OPERACAO.md`.
- Prévia (Artifact em modo local) antes de produção, com compromissos de exemplo marcados como exemplo.
- Português, datas DD/MM/AAAA, dias úteis com os feriados cadastrados.
- Permissões: escrever = admin e obra (regra EDITA). Ler = usuários ativos (ATIVO), como vistorias.

## 5. Abordagens consideradas

1. **Lista da reunião dentro do sistema (escolhida pelo Brendon).** Aba nova, lista sugerida pelas datas do relatório e ajustada pela obra, conferência automática, motivos e passagem para a semana seguinte.
2. **Foto automática do relatório toda semana.** Menos trabalho, mas não registra o combinado da reunião nem os motivos, e cobra itens não discutidos. Descartada.

## 6. Como funciona

### 6.1 Semana

- Semana = segunda a domingo, identificada pela data da segunda-feira (serial de data do sistema).
- A tela abre na semana atual, com setas para semanas anteriores e seguintes.

### 6.2 Montar a lista

- **Onde:** aba **Compromissos** → escolhe empreiteira e semana → **Montar lista**.
- **Sugestão:** o sistema pré-marca os itens do relatório daquela empreiteira (`PA.motor.relatorio`, mesma regra de piso "A definir") que:
  - não estão concluídos;
  - não estão cancelados;
  - têm **data necessária** até o último dia útil da semana, incluindo as já vencidas (atrasados).
- Itens **bloqueados** aparecem desmarcados, com o aviso "aguarda serviço anterior".
- **Ajustes da obra:** desmarcar, marcar outros aptos da mesma empreiteira (qualquer serviço dela) e trocar a data combinada.
- **Data de cada item:**
  - `dataRelatorio` = data necessária no momento do combinado (congelada);
  - `dataCombinada` = por padrão igual a `dataRelatorio`;
  - se `dataRelatorio` já passou ou está vazia, a padrão é o último dia útil da semana, e a obra pode trocar.
- **Ao salvar:** grava um registro por item. Salvar de novo a mesma semana/empreiteira acrescenta, remove ou edita itens, sem duplicar (chave: semana + empreiteira + serviço + apto).

### 6.3 Medição (motor puro, `PA.motor.compromissos`)

**Data de conclusão de um item**, nesta ordem:
1. a `dataReal` do lançamento;
2. o novo `concluidoEm` do lançamento: dia em que o apto foi marcado concluído, gravado sozinho pela ação de lançar quando o código passa a concluído e não havia `concluidoEm`; apagado se o apto deixa de estar concluído;
3. se o status é Concluído sem nenhuma das duas (por exemplo, concluído por fórmula ou lançado antes desta versão): **cumprido, data não registrada**. Conta como cumprido no prazo e fica sinalizado.

**Situação de cada item** (`hoje` = data de cálculo):

| Situação | Quando |
|---|---|
| Cumprido no prazo | concluído com data ≤ `dataCombinada` |
| Cumprido com atraso | concluído com data > `dataCombinada`; guarda os dias úteis de atraso |
| Não cumprido | não concluído e `hoje` > `dataCombinada` |
| No prazo | não concluído e `hoje` ≤ `dataCombinada` |
| Cancelado | apto saiu do escopo depois do combinado; fica fora da conta |

**Aderência** de um conjunto (semana, empreiteira ou período) = cumpridos no prazo ÷ itens já vencidos (todos menos "no prazo" e "cancelado").

**Também calculados:** atraso médio, em dias úteis, dos cumpridos com atraso; total de itens; contagem por situação.

**Item passado para a semana seguinte:** na semana de origem continua "não cumprido", porque a aderência daquela semana não melhora. O item novo carrega `origem` (uid do item anterior) e a `dataRelatorio` original.

### 6.4 Motivos

- Item "não cumprido" ou "cumprido com atraso" pode receber um **motivo** e uma observação.
- **Lista padrão:**
  - Falta de mão de obra
  - Serviço anterior não liberado
  - Falta de material
  - Retrabalho
  - Projeto / definição
  - Chuva / condições
  - Interferência de outra equipe
  - Cliente / unidade vendida
  - Outros
- A lista é editável em Config, como as categorias de reprova: parâmetro `motivosCompromisso`, `null` = padrão.
- Na medição, um item vencido **sem motivo** aparece destacado como "sem justificativa".

### 6.5 Telas

1. **Compromissos.** Seletor de empreiteira e semana.
   - **Cards:**
     - aderência da semana (%);
     - itens: cumpridos no prazo, com atraso, não cumpridos, no prazo;
     - atraso médio.
   - **Tabela da lista:** serviço, apto, data do relatório, data combinada, situação (pill), concluído em, atraso, motivo e observação.
   - **Ações para admin/obra:**
     - Montar/editar lista;
     - justificar (motivo) direto na linha;
     - "Passar para a próxima semana" nos não cumpridos, que pede a nova data e sugere a data do relatório atual ou o fim da próxima semana.
2. **Aderência.** Visão geral. Pode ser uma seção da mesma tela; o builder decide.
   - Tabela empreiteira × últimas 8 semanas, com % em cores: ≥ 80% verde, 60–79% âmbar, < 60% vermelho.
   - Gráfico de evolução da aderência geral por semana.
   - Ranking de motivos (barras, como Reprovas), com filtro por empreiteira e período.
3. **Empreiteira logada:** abre já filtrada na própria empresa, só leitura.

```
Compromissos · [Camargo ▾]  ◀ Semana 30/11 – 06/12/2026 ▶      [Montar lista]
┌ Aderência 78% ┐ ┌ No prazo 7 ┐ ┌ Atraso 2 ┐ ┌ Não cumpridos 1 ┐ ┌ Atraso médio 1,5 d ┐
Serviço   Apto  Relatório  Combinada  Situação          Concluído  Motivo
Louças    183   02/12      02/12      ✓ No prazo        01/12
Louças    184   02/12      02/12      ⚠ 2 d de atraso   04/12      Falta de material
Portas    171   28/11      04/12      ✗ Não cumprido    —          [motivo ▾] [→ próxima semana]
```

### 6.6 Dados

**Coleção `compromissos`** (migração `1700000005_compromissos.js`). Campos:
- `uid` (único);
- `semana` (number, serial da segunda-feira);
- `empreiteira` (text 120);
- `servico` (text, id do serviço);
- `apto` (number);
- `data_relatorio` (number, 0 = vazio);
- `data_combinada` (number);
- `motivo` (text 80);
- `obs` (text 500);
- `origem` (text, uid do item anterior);
- `atualizado_por`, `created`, `updated`.

Índice único: `uid` e `(semana, empreiteira, servico, apto)`. Regras: EDITA para escrita, ATIVO para leitura. Incluir a coleção nos hooks de autoria e alterações e na rota de importação.

**Campo novo opcional** `concluido_em` (number) em `lancamentos`, na mesma migração. Registros antigos ficam com 0.

**Estado no cliente:**
- `estado.compromissos = []`, cada item `{uid, semana, empreiteira, servicoId, apto, dataRelatorio, dataCombinada, motivo, obs, origem}`;
- `estado.motivosCompromisso = null`;
- lançamento ganha `concluidoEm`.

**Camada de dados:** nova op `{tipo:'compromisso', uid, valor}` em `diff`/`aplicarOps`/`opParaRegistro`/`registroParaOp`, com id determinístico `ids.compromisso(uid)`. Mais `motivosCompromisso` em `PARAMS` (ADMIN) e `concluido_em` no mapeamento de `lanc`.

**Ações** (`PA.acoes.compromisso`), cada uma num único `alterar` (um passo de desfazer):
- `salvarLista(estado, {semana, empreiteira, itens})`;
- `justificar(estado, uid, motivo, obs)`;
- `passarAdiante(estado, uid, novaData)`.

Limitar textos no cliente (empreiteira 120, motivo 80, obs 500).

### 6.7 Fidelidade e compatibilidade

- `concluidoEm` não entra em nenhuma fórmula da v6. A `dataReal` continua igual.
- Sem compromissos, nenhuma tela existente muda.
- **Voltar para a versão anterior** (`backup/v3-tela-unica`): a coleção nova e o campo novo ficam no banco e são ignorados pela versão antiga.

## 7. Testes

- **Motor:**
  - as cinco situações;
  - ordem das fontes de data (dataReal > concluidoEm > sem data);
  - dias úteis de atraso com feriado;
  - aderência, incluindo cancelado fora da conta e item passado adiante;
  - sugestão da lista (semana, atrasados, bloqueados desmarcados, piso "A definir").
- **Ações:** salvar a mesma lista duas vezes não duplica; justificar; passar adiante; desfazer; `concluidoEm` gravado e apagado.
- **Servidor:**
  - regras: diretoria e empreiteira não escrevem, empreiteira lê;
  - índice único;
  - migração sobre dados da v3 sem perda;
  - ida e volta de ops.
- **Tela (e2e):** obra monta a lista, lança um apto, a situação muda, justifica um não cumprido; empreiteira vê só a dela, sem botões.
- **Prévia:** abre a aba com compromissos de exemplo.

## 8. Entrega

1. Branch de trabalho. Antes do merge, criar `backup/v3-tela-unica` = `main` atual.
2. Dois checkpoints de revisão independente.
3. Prévia publicada no mesmo link de antes.
4. Aprovação do Brendon.
5. Merge e comandos para a EC2, com backup do banco antes.

## 9. Decisões do Claude (após a revisão do builder)

- **Piso "A definir":** o apto pode entrar na lista da DS e na do Juninho. A chave inclui a empreiteira, e o item é medido pelo status do apto: cumpre quando o apto fica concluído, seja qual for a empresa que terminou.
- **Item passado adiante:** na semana de origem fica congelado como "não cumprido (passado adiante)". O motor reconhece isso pela existência de um item com `origem` = uid. Não entra no atraso médio e não conta duas vezes nos totais do período.
- **`concluidoEm`:**
  - usa a data real de hoje (`PA.datas.hojeSerial()`), nunca a data de conferência;
  - é gravado por `lancar` (código passa a concluído) e por `lancEntrega` ao aprovar uma vistoria;
  - é apagado por `limpar` e quando o apto deixa de estar concluído;
  - importação e restauração de backup mantêm o que vier;
  - status concluído por fórmula fica "data não registrada".
- **Empreiteira do item:** fica com o texto gravado no combinado e não segue mudanças posteriores de empresa.

## 10. Decididos pelo Brendon (01/12/2026)

1. **Item vencido fica travado.** Antes da data combinada, o item pode ser editado ou removido. Depois de vencido, não se apaga nem se muda a data: a única saída é "passar para a próxima semana", e na semana original ele segue como não cumprido. `salvarLista` recusa remover ou alterar a data de item vencido (validação na ação e na tela).
2. **Data real "para trás" vale como digitada.** Se ela for mais de 2 dias úteis anterior ao `concluidoEm`, o item ganha a marca **"lançado com atraso"** para a engenharia conferir (só informativa; não muda a situação).

## 11. Decisões deixadas ao builder

- Se a Aderência é uma seção da aba Compromissos ou uma aba separada.
- Visual dos cards e da tabela, seguindo o estilo existente.
- Exportar os compromissos no Excel do relatório da empreiteira: opcional, se for barato.

## 12. Relatório da empreiteira com uma data só (decidido pelo Brendon, opção A)

**Problema:** o relatório mostrava a "data necessária", que é recalculada todo dia, e a obra cobrava pela data combinada, congelada. Eram duas datas diferentes para o mesmo apto.

**Decisão:**
- **Coluna "Data a cumprir":** substitui "Precisa estar pronto" na tela e no Excel.
  - Se o apto tem compromisso da empreiteira para aquele serviço e o serviço ainda não foi executado, mostra a data combinada do compromisso mais recente (maior semana), com a marca *combinado*.
  - Se não tem, mostra a data necessária, como antes.
  - A ordenação usa essa data.
- **Bloco "Compromissos desta semana"** no topo do relatório (tela e Excel): a lista da semana atual com serviço, apto, data combinada e situação.
- `PA.motor.relatorio` mantém `dataNecessaria` intacta (a sugestão da lista continua usando a data do relatório) e acrescenta:
  - `servicoId`;
  - `dataCombinada` (number ou null);
  - `dataCumprir`;
  - `combinado` (bool);
  - no retorno, `compromissosSemana` (itens de `resumo` da semana de `res.hoje` daquela empreiteira).
