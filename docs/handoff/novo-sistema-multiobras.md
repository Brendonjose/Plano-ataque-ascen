# Passagem de bastão: sistema de gestão de obras (multiobras)

Documento para iniciar um **novo chat do Claude Code** em um **repositório novo**. Reúne o que foi aprendido construindo o Plano de Ataque do Edifício Ventisette (ASCEN), repositório `Brendonjose/Plano-ataque-ascen`, que continua em produção e **não deve ser alterado** pelo projeto novo.

---

## 1. Como trabalhar com o Brendon (dono do projeto)

- Português do Brasil. Datas sempre DD/MM/AAAA.
- Ele é engenheiro de obra, não programador. Comandos sempre passo a passo, **um comando por bloco**, dizendo onde rodar (PowerShell no Windows ou terminal da EC2/Ubuntu). Já houve confusão ao rodar comando Linux no PowerShell.
- **Prévia antes de produção.** Ele quer ver como fica antes de mudar o sistema real. Usar um link de prévia (Artifact do claude.ai em modo local, com dados de exemplo marcados como exemplo).
- **Sempre deixar backup para voltar atrás** antes de qualquer mudança em produção (branch `backup/...` + backup do banco + instruções de rollback).
- Prefere abordagem direta e **duas etapas de verificação** (um agente revisor independente em dois checkpoints) em vez de revisar a todo momento.
- **Custo zero além da instância EC2.** Nada de serviços pagos extras.
- Segurança: nunca pedir para colar chave `.pem` ou senhas no chat. Senhas são digitadas por ele no terminal. Não expor e-mail dele em serviços externos.
- Criar PR e fazer merge só quando ele aprovar.

## 2. Visão do produto novo

Sistema para **planejar e acompanhar a execução de serviços em obras verticais** (acabamento/finais), para várias obras e, no futuro, várias empresas, com possibilidade de **monetização**.

Requisitos que ele pediu:

1. **Várias obras.** Cada obra com sua torre: número de pavimentos, finais por pavimento (ex.: pav. > 20 só finais 1 e 2), tipos de apto.
2. **Sequência de serviços configurável com dependências**, no estilo Agilean / linha de balanço. Blocos arrastáveis num esquema; mudar a ordem ou as dependências muda a execução e as datas.
3. **Produtividade real calculada:** com equipe (mão de obra), quantidade por apto (m², unidades) e o que foi executado, calcular a produtividade média **semanal e mensal** e comparar com a esperada (dentro/fora).
4. **Justificativa de atraso:** quando um serviço atrasa, registrar o motivo e a nova data de conclusão; histórico e ranking de causas.
5. **Reprogramação** de serviços não realizados no prazo, sem "furar" os relatórios das empreiteiras (data original × data reprogramada × motivo). Ainda em discussão no projeto atual.
6. Tudo que já existe no Ventisette (seção 4) como base.

Sugestão de caminho: começar pelo **documento de projeto** (brainstorming → spec → plano), definir o MVP, e usar o **Ventisette como primeira obra** para validar o motor novo contra os números do sistema atual até baterem.

Antes de vender: confirmar com a ASCEN a titularidade do sistema e não usar dados reais do Ventisette fora da empresa.

## 3. Perfis de usuário (validados com ele)

| Perfil | Pode |
|---|---|
| admin | tudo: usuários, configurações, importar, lançar |
| obra | lançar avanço, equipes, pendências, vistorias, estratégia |
| diretoria | só consulta (tela inicial: Torre) |
| empreiteira | consulta; vê **todos** os serviços, datas e % (para as empreiteiras se cobrarem entre si) e recebe o próprio relatório |

A regra de verdade fica no servidor (regras de acesso por coleção); a interface só esconde o que não se pode fazer.

## 4. O que o sistema atual faz (referência funcional)

Origem: planilha `Plano_de_Ataque_v6.xlsx` (12 abas de serviço + BASE + CRONOGRAMA + quadros F1–F4).

**Obra Ventisette:** 27 pavimentos; pav. 1–20 com finais 1–4, pav. 21–27 com finais 1–2 = **94 aptos**. Prumadas (finais) com meta e prioridade próprias.

**12 serviços em sequência fixa:** 1 Piso, 2 Rejunte, 3 Pintura 1ª demão, 4 Portas de madeira, 5 Louças e metais, 6 Limpeza grossa, 7 Checklist rejunte, 8 Pintura 2ª demão, 9 Limpeza fina, 10 Checklist, 11 Regulagem de caixilhos, 12 Entrega. Portas depende de Piso + Rejunte + Pintura 1ª; os demais dependem do anterior. Piso tem duas empreiteiras (DS e Juninho) com cotas e produtividades por m² de piso e azulejo.

**Códigos de lançamento por apto:** `1` concluído (com data real opcional), `and` em andamento, vazio = calculado. Status derivados: Concluído, Em andamento, Não iniciado (liberado), Bloqueado (aguarda anterior), Cancelado (fora do escopo / não vendido).

**Motor (regras da v6, reproduzidas com fidelidade):**
- Data-limite de cada serviço = meta da prumada menos o prazo acumulado dos serviços seguintes (WORKDAY, dias úteis, feriados).
- Ritmo = equipe ÷ (unidades ÷ produtividade). Término por capacidade = início + saldo acumulado pela prioridade das prumadas ÷ ritmo.
- **Encadeamento:** um serviço não termina uma prumada antes do antecessor + ciclo. Por isso **mais equipe só antecipa serviços limitados pela própria capacidade**; a data da obra só anda quando se reforça o **gargalo**. Isso confundiu o usuário (mudou equipe e a data não mudou), e a solução foi mostrar na tela "O que define o prazo" (própria equipe × aguarda serviço X), o gargalo atual e um aviso quando a mudança de equipe não antecipa a data. **No sistema novo, deixar isso explícito desde o início.**
- Mão de obra necessária para cumprir a meta; folga em dias; fila de execução por prioridade; previsto × realizado; ranking das empreiteiras por notas (pesos configuráveis).

**Telas:** Torre (grade colorida por serviço, por apartamento e Entrega; só admin/obra lançam), Painel, Entregas, Reprovas, Acompanhamento (previsto × realizado), Macro, Cronograma, Estratégia, Ranking, Pendências, Histórico, Relatórios por empreiteira (Excel), Config, Usuários, Alterações (quem mudou o quê), Minha conta.

**Vistoria de entrega (cliente):** agendar, aprovar ou reprovar com motivos (categorias editáveis, cada uma com empreiteira responsável) e nova data. Cada motivo vira pendência da empreiteira. Registra quem acompanhou (lista de usuários). Só a vistoria **realizada** muda a situação da entrega; uma vistoria só agendada não muda nada. Corrigir a ficha edita a vistoria em vez de duplicar. Painéis: aprovado de primeira, após reprova, reprovados aguardando, agendadas, atrasadas; ranking do que mais reprova por categoria e por empreiteira.

## 5. Arquitetura atual e lições

- **Front:** JavaScript puro em scripts clássicos (`PA.*`), sem build, abre até via `file://`. Chart.js, SheetJS (xlsx), SDK do PocketBase (pastas vendor). Simples e funcionou bem.
- **Motor puro** `PA.motor.calcular(estado, hoje)`, sem DOM, testado com fixture da planilha (`tests/fixtures/v6.json`) e um oráculo com HyperFormula. **Repetir: motor puro + testes de fidelidade/cenário antes da tela.**
- **Dados:** estado → `diff` → operações → registros no servidor; IDs determinísticos (gravação idempotente); fila offline por usuário (localStorage + Web Locks); tempo real com lote de 300 ms; desfazer só mexe nos registros da própria ação, com checagem de conflito.
- **Servidor:** PocketBase 0.34 (binário único, SQLite, checksum fixado), migrações em JS, hooks para autoria e trilha de alterações, rota de importação única (só admin, em transação). Regras de acesso por coleção.
- **Infra:** EC2 Ubuntu 24.04 x86 (t3.micro/small, 20 GB gp3), IP elástico, DuckDNS (não há subdomínio da ASCEN), HTTPS automático do PocketBase, systemd com hardening, ufw, atualizações automáticas, backup diário (7 cópias). Instalador idempotente `servidor/instalar.sh` (não troca a senha do painel sem flag explícita; marcador de instalação).

**Problemas reais que aconteceram (não repetir):**
1. **Cache do navegador misturou arquivos novos e antigos** após atualizar ("função não existe"). Solução: carimbar versão (`?v=commit`) nos arquivos no deploy. Num sistema novo, usar build com hash nos nomes ou o carimbo desde o começo.
2. **"database is locked" na migração**: o migrate rodou com o serviço no ar. Parar o serviço antes de migrar e abortar se falhar.
3. **Foco automático do login roubando o cursor** enquanto a senha era digitada (teste instável). Só focar se o usuário não estiver em outro campo.
4. Operações com várias gravações não são atômicas no servidor: limitar tamanhos no cliente (textos, listas) para não estourar regras e deixar meio gravado; preferir rotas transacionais para ações compostas.
5. Edição concorrente/offline do mesmo registro = vale a última; para registros críticos, checar versão antes de sobrescrever.
6. Git com GitHub: push de tag falhou; usar branches para backup.

**Para o produto multiobras, decidir na spec:** multi-tenant (empresa → obras → torres), modelo de dados genérico (serviços, dependências como grafo, quantidades por tipo de apto), motor genérico de linha de balanço, e se mantém PocketBase/EC2 (custo baixo, já dominado) ou outra pilha. Mantê-lo simples e barato até haver clientes pagantes.

## 6. Arquivos de referência no repositório atual

Se precisar consultar, adicionar o repositório `Brendonjose/Plano-ataque-ascen` à sessão (somente leitura):

- `docs/superpowers/specs/*` — designs das versões v1, v2 e v3.
- `app/js/motor/` — motor (status, cronograma, datas por apto, painéis, torre, entregas).
- `app/js/dados/` — diff, adaptador do servidor, fila offline.
- `servidor/` — migrações, hooks, instalador, systemd.
- `DEPLOY.md`, `OPERACAO.md` — instalação na EC2 e operação (backup, atualização, rollback).
- `tests/` — testes de fidelidade, servidor e tela (Playwright).

---

## Prompt sugerido para colar no novo chat

> Vou desenvolver um sistema de gestão de obras multiobras neste repositório. Leia o documento de passagem em `docs/handoff/novo-sistema-multiobras.md` do repositório `Brendonjose/Plano-ataque-ascen` (adicione esse repositório à sessão só para leitura; não altere nada nele, é o sistema em produção). Siga as preferências de trabalho da seção 1. Comece pelo brainstorming e pelo documento de projeto do MVP, me fazendo as perguntas necessárias, antes de escrever código.
