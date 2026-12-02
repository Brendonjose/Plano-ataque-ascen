# Datas no lançamento, Louças × Metais e Serviços do dia — design

Data: 02/12/2026 · Sistema: Plano de Ataque Ventisette (em produção: v3 com tela única + compromissos semanais, instalados em 02/12)

## 1. Intenção

1. **Ter início e fim de cada serviço em cada apto.** Com esses dois dados registrados, a obra consegue enxergar o andamento real e, mais tarde, montar a linha de balanço.
2. **Tratar Louças e Metais como serviços separados**, porque na obra são frentes diferentes:
   - as **louças** liberam a Limpeza grossa;
   - os **metais** não seguram a limpeza grossa; seguram **apenas o Checklist engenharia** (serviço 10) e, por consequência, a Entrega.
3. **Ver numa aba "Serviços do dia" tudo o que precisa estar acontecendo num dia**, para as reuniões com todos os envolvidos. Substitui, por enquanto, a linha de balanço: é mais simples e tem menos risco.

As três entram em sequência (1 → 2 → 3), cada uma com prévia e backup antes da produção. Podem ser instaladas juntas numa só atualização.

## 2. Não objetivos

- **Linha de balanço gráfica.** Fica para depois.
- **Estrutura de serviços configurável pelo usuário** (criar serviços, mudar dependências). Isso é o sistema multiobras, em outro repositório.
- **Fidelidade com a planilha v6 para Metais.** A v6 tem Louças e Metais juntos.
- **Datas de início retroativas para aptos já em andamento antes desta versão.** O sistema não inventa a data; o campo fica vazio até alguém informar.

**Anti-objetivos (seria fracasso):**
- A separação mudar datas, folgas ou status dos outros 11 serviços.
- Perder ou alterar lançamentos existentes de Louças e metais.
- Lançar um apto ficar mais lento: a data vem preenchida com hoje.

## 3. Restrições

- Mesma pilha (JS puro, motor puro testado, PocketBase 0.34 na EC2) e custo zero.
- Migrações só aditivas ou de conversão idempotente, com backup do banco antes, branch de volta e instruções no `OPERACAO.md`.
- Português e DD/MM/AAAA. Permissões como hoje: lançar = admin e obra.

## 4. Abordagens consideradas

- **Louças × Metais**
  - **Escolhida:** Metais como serviço novo, em paralelo depois de Portas, segurando só o Checklist. O Brendon descreveu a obra assim.
  - **Descartada:** em série (Portas → Louças → Metais → Limpeza). Seguraria a limpeza sem necessidade.
- **Visão do dia**
  - **Escolhida:** a aba "Serviços do dia", em tabelas.
  - **Descartada:** a linha de balanço gráfica, mais arriscada e menos útil agora. O Brendon decidiu deixar para depois.
- **Planilha → banco de dados:** já é banco (PocketBase na EC2) desde a v2. O que é fixo é a estrutura no código, e a flexibilidade completa vai para o sistema multiobras. Nada a fazer aqui.

## 5. Parte 1: datas no lançamento

- **Ao escolher "Concluído"** no lançamento de um apto ou de vários:
  - o campo **Data da conclusão** é obrigatório e vem preenchido com hoje;
  - grava `dataReal`, como já existe; o `concluidoEm` dos compromissos continua sendo gravado sozinho.
- **Ao escolher "Em andamento"**, aparece a opção **Começou: ( ) hoje ( ) outra data [__]**, com hoje marcado por padrão.
  - Grava o campo novo `dataInicio` no lançamento. Se o apto já tinha `dataInicio`, a data atual é mantida.
  - Quando o apto passa a concluído, `dataInicio` é preservado.
  - Quando volta para automático (`limpar`) ou para "não iniciado", `dataInicio` é apagado.
- **Restrições:** a data não pode ser futura. Na conclusão, não pode ser anterior ao início, quando houver.
- **Campo novo no servidor:** `data_inicio` (number) em `lancamentos`, com migração aditiva.
- **Efeito conhecido:** com mais `dataReal` preenchidas, o indicador "fora do prazo" (v6, usado no Ranking) passa a refletir mais aptos. É o comportamento correto da regra.

## 6. Parte 2: Louças e Metais separados

### 6.1 Estrutura

- **Serviço novo** `metais`, nome "Metais", curto "Metais".
  - Fica logo depois de Louças na exibição: na Torre, nas fitas de serviço e nos relatórios.
  - `preds: [portas]`, `predsCron: [portas]`.
- **Louças** (`loucas`) passa a se chamar "Louças". O id e o histórico continuam os mesmos.
- **Checklist engenharia** (`checklist`, ordem 10) passa a ter dois pré-requisitos: Limpeza fina e **Metais**.
  - É liberado no apto só quando os dois estão concluídos.
  - No cronograma, o encadeamento considera o maior dos dois.
- **Sucessor de Metais** para a data necessária: Checklist.
- **Limpeza grossa** continua dependendo só de Louças.

### 6.2 Cálculo de prazos

A data-limite hoje é a meta menos a soma linear dos prazos seguintes. Passa a ser calculada pelo **caminho mais longo até a Entrega**: o prazo do próprio serviço mais o maior acumulado entre os sucessores.
- Numa cadeia linear, o resultado é idêntico ao de hoje. Os testes de fidelidade v6 dos 11 serviços originais devem continuar passando sem alteração.
- Para Portas, o caminho por Louças continua sendo o mais longo enquanto o prazo de Metais for menor que o da cadeia Louças → … → Limpeza fina.

### 6.3 Conversão dos dados existentes (uma vez, na atualização)

Para cada apto:

| Louças e metais hoje | Louças | Metais |
|---|---|---|
| concluído | concluído (mantém) | concluído (com a mesma `dataReal`) |
| em andamento | em andamento (mantém) | automático (sem lançamento) |
| cancelado / fora do escopo | mantém | igual (cancelado) |
| vazio | vazio | vazio |

- **Parâmetros de Metais** (prazo, unidades, produtividade, equipe, empreiteira): copiados de Louças. A obra ajusta no Cronograma.
- **Estratégia** (segue prioridade): copiada de Louças. O retrato da data-base de Metais é igual ao de Louças.
- **Quadros F1–F4:** a coluna "Metais" passa a ler o serviço Metais.
- **Conversão no servidor:** feita por migração do PocketBase, numa transação, com os mesmos ids determinísticos que o cliente usa (`ids.lanc`, `ids.equipe`). É idempotente: rodar de novo não duplica.
- **Conversão no modo local e em backups antigos:** feita ao carregar o estado, pela mesma regra.
- **Importar a planilha v6 do zero:** gera Metais pela mesma regra.
- **Categorias de reprova:** a categoria padrão "Louças e metais" continua existindo. A lista é editável em Config.

## 7. Parte 3: aba "Serviços do dia"

- **Quem vê:** todos os perfis, só leitura. A empreiteira abre filtrada na própria empresa.
- **Filtros:** dia (padrão hoje, com ◀ ▶ por dia útil), prumada e empreiteira.
- **Data de referência = "Data a cumprir" do relatório da empreiteira** (pedido do Brendon, 02/12):
  - se o apto tem compromisso da empreiteira e o serviço não foi executado, vale a **data combinada** do compromisso mais recente, com a marca *combinado*;
  - se não tem, vale a data necessária.

  Assim, relatório, compromissos e serviços do dia mostram a mesma data.
- **Regra "deveria estar em execução" no dia D** (`D` = dia escolhido), para cada serviço e apto fora do escopo de cancelados:
  - `janela = [dataCumprir − ciclo do serviço (dias úteis, arredondado para cima, mínimo 1), dataCumprir]`;
  - entra na lista do dia se o item não está concluído e `D` está na janela;
  - também entra se `D` passou da data a cumprir (marcado **atrasado**).
- **Por serviço** (um cartão cada, na ordem da obra, só os que têm itens):
  - resumo: "deveriam estar em execução: N · em execução: X · liberados e não começaram: Y · bloqueados: Z · atrasados: W";
  - lista dos aptos com situação real (pill), empreiteira, data a cumprir (com a marca *combinado* quando for o caso), início informado (Parte 1) e pendências.
- **No topo:** total de frentes que deveriam estar ativas no dia × ativas de fato.
- **Fonte dos números:** só dados que o sistema já tem (`dataCumprir` como no relatório, ciclo do cronograma, status, `dataInicio`). Sem coleção nova.

## 8. Testes (resumo)

- **Parte 1:**
  - lançar concluído sem data é recusado;
  - em andamento grava `dataInicio` hoje ou na data escolhida e o preserva ao concluir;
  - `limpar` apaga;
  - datas futuras são recusadas;
  - ida e volta pelo servidor.
- **Parte 2:**
  - fidelidade v6 dos 11 serviços inalterada;
  - Metais liberado só depois de Portas;
  - Limpeza grossa independe de Metais;
  - Checklist exige Limpeza fina e Metais;
  - conversão: tabela 6.3, idempotência, servidor (migração) e local (carregar);
  - limites pelo caminho mais longo.
- **Parte 3:**
  - janela e atrasados;
  - totais por serviço;
  - filtro da empreiteira;
  - e2e da aba.

## 9. Decisões do Claude

- Metais é exibido logo após Louças. A forma de numerar (por exemplo, manter a Entrega como ordem 12) fica com quem constrói, desde que a ordem visível seja Piso … Louças, Metais, Limpeza grossa … Entrega.
- "Deveria estar em execução" usa o ciclo de um apto antes da data necessária: é a mesma lógica do encadeamento do cronograma.
- Instalação: as três partes podem ir numa atualização só, depois dos compromissos, ou junto com eles.
