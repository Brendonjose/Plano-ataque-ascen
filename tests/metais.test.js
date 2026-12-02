'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { carregarApp, lerWorkbookV6, HOJE_FIXTURE } = require('./helpers');
const PA = carregarApp();
let e;
test.before(() => { e = PA.importar.deWorkbook(lerWorkbookV6()); });
const it = (est, sid, apto, hoje) => PA.motor.calcular(est, hoje || HOJE_FIXTURE).itens.find(i => i.servicoId === sid && i.apto === apto);

test('fidelidade: os 12 serviços originais não mudam com a separação', () => {
  const antes = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'retrato-12-servicos.json'), 'utf8'));
  const agora = JSON.parse(JSON.stringify(require('../tools/retrato-motor').cenarios()));
  for (const k of ['base', 'depois']) {
    assert.deepStrictEqual(agora[k].obra, antes[k].obra, k + ' obra');
    for (let o = 1; o <= 12; o++) assert.deepStrictEqual(agora[k].cron[o], antes[k].cron[o], k + ' cronograma ' + o);
    assert.strictEqual(agora[k].itens.length, antes[k].itens.length);
    agora[k].itens.forEach((x, i) => assert.deepStrictEqual(x, antes[k].itens[i], k + ' item ' + x[0] + '/' + x[1]));
  }
});
test('estrutura: Metais depois de Louças, em paralelo, segurando o Checklist', () => {
  const M = PA.modelo;
  assert.deepStrictEqual(M.FLUXO.map(s => s.id).slice(4, 7), ['loucas', 'metais', 'limpeza-grossa']);
  assert.strictEqual(M.SERVICOS.length, 13);
  assert.strictEqual(M.POR_ID.loucas.nome, 'Louças');
  assert.deepStrictEqual([M.POR_ID.metais.preds, M.POR_ID['limpeza-grossa'].preds, M.POR_ID.checklist.preds], [[4], [5], [9, 13]]);
  assert.strictEqual(M.ETAPAS_QUADRO.find(c => c.col === 'Metais').ordem, 13);
});
test('metais liberado só depois de portas', () => {
  const a = it(e, 'portas', 193).status === 'Concluído' ? null : 193;
  const apto = a || PA.motor.calcular(e, HOJE_FIXTURE).itens.find(i => i.servicoId === 'portas' && i.status !== 'Concluído' && i.status !== 'Cancelado').apto;
  assert.strictEqual(it(e, 'metais', apto).status, 'Bloqueado');
  const s = PA.acoes.lancar(e, 'portas', apto, { codigo: '1' });
  assert.notStrictEqual(it(s, 'metais', apto).status, 'Bloqueado');
});
test('limpeza grossa independe de metais; checklist exige metais', () => {
  const res = PA.motor.calcular(e, HOJE_FIXTURE);
  const ap = res.itens.find(i => i.servicoId === 'loucas' && i.status === 'Concluído' && it(e, 'metais', i.apto).status === 'Concluído').apto;
  let s = PA.acoes.lancar(e, 'metais', ap, { codigo: 'and' });
  assert.notStrictEqual(it(s, 'limpeza-grossa', ap).status, 'Bloqueado', 'limpeza grossa não espera metais');
  for (const sid of ['limpeza-grossa', 'checklist-rejunte', 'pintura2', 'limpeza-fina']) s = PA.acoes.lancar(s, sid, ap, { codigo: '1' });
  const ck = it(s, 'checklist', ap);
  assert.strictEqual(ck.status, 'Bloqueado');
  assert.match(ck.detalhe, /metais/i);
  s = PA.acoes.lancar(s, 'metais', ap, { codigo: '1' });
  assert.notStrictEqual(it(s, 'checklist', ap).status, 'Bloqueado');
});
test('limites: Portas igual; Metais = meta − prazo(metais) − acumulado do Checklist', () => {
  const lim = PA.motor.limites(e);
  const D = PA.datas, sv = e.cronograma.servicos;
  let acumCk = 0; for (const id of ['checklist', 'regulagem', 'entrega']) acumCk += Number(sv[id].prazo) || 0;
  for (const f of [1, 2, 3, 4]) {
    const meta = e.cronograma.prumadas[f].meta || e.cronograma.metaMacro;
    assert.strictEqual(lim[13][f], D.workday(meta, -(Number(sv.metais.prazo) + acumCk)), 'final ' + f);
  }
});
test('migrarMetais segue a tabela da spec e é idempotente', () => {
  const v = PA.modelo.estadoVazio();
  delete v.cronograma.servicos.metais; delete v.lancamentos.metais;
  v.cronograma.servicos.loucas = { prazo: 7, unid: 1, produtividade: 2, equipe: 3, empreiteira: 'Camargo' };
  v.lancamentos.loucas = { 11: { codigo: '1', dataReal: 46300, concluidoEm: 46301 }, 12: { codigo: 'and', dataInicio: 46310 }, 13: { codigo: 'canc' } };
  v.estrategia.segueprioridade.loucas = 'Não';
  v.retratoBase = { loucas: [11] };
  const m = PA.modelo.migrarMetais(v);
  assert.deepStrictEqual(m.cronograma.servicos.metais, v.cronograma.servicos.loucas);
  assert.deepStrictEqual(m.lancamentos.metais, { 11: { codigo: '1', dataReal: 46300, concluidoEm: 46301 }, 13: { codigo: 'canc' } });
  assert.deepStrictEqual([m.estrategia.segueprioridade.metais, m.retratoBase.metais], ['Não', [11]]);
  m.lancamentos.metais[12] = { codigo: 'and', dataInicio: 46320 };
  const m2 = PA.modelo.migrarMetais(m);
  assert.strictEqual(JSON.stringify(m2), JSON.stringify(m), 'idempotente');
});
test('metais com outra empreiteira', () => {
  const s = PA.acoes.alterar(e, 'x', x => { x.cronograma.servicos.metais.empreiteira = 'Metais SA'; });
  const res = PA.motor.calcular(s, HOJE_FIXTURE);
  assert.ok(res.itens.filter(i => i.servicoId === 'metais').every(i => i.empreiteira === 'Metais SA'));
  const r = PA.motor.relatorio(s, res, { empreiteira: 'Metais SA', incluirExecutados: true });
  assert.ok(r.linhas.length > 0 && r.linhas.every(l => l.servicoId === 'metais'));
});
test('backup antigo restaurado e estado local antigo ganham Metais', () => {
  const velho = JSON.parse(JSON.stringify(e));
  delete velho.cronograma.servicos.metais; delete velho.lancamentos.metais;
  const txt = JSON.stringify({ tipo: 'plano-ataque-backup', geradoEm: '', estado: velho });
  const r = PA.acoes.restaurarJSON(txt);
  assert.ok(r.cronograma.servicos.metais && r.lancamentos.metais);
  assert.deepStrictEqual(r.lancamentos.metais, e.lancamentos.metais);
});
test('carregar do servidor sem Metais (antes da migração) converte em memória', () => {
  const v = PA.modelo.estadoVazio();
  const ops = [{ tipo: 'param', chave: 'cronograma', valor: (() => { const c = JSON.parse(JSON.stringify(e.cronograma)); delete c.servicos.metais; return c; })() },
    { tipo: 'lanc', servico: 'loucas', apto: 11, valor: { codigo: '1', dataReal: 46300 } }];
  const s = PA.modelo.migrarMetais(PA.dados.aplicarOps(v, ops));
  assert.ok(s.cronograma.servicos.metais);
  assert.strictEqual(s.lancamentos.metais[11].codigo, '1');
});
// ---- Checkpoint 1 ----
test('CP1-I1: aba antiga que regrava o cronograma sem Metais não derruba o carregamento', () => {
  const c = JSON.parse(JSON.stringify(e.cronograma)); delete c.servicos.metais;
  const s = PA.dados.aplicarOps(PA.modelo.estadoVazio(), [{ tipo: 'param', chave: 'cronograma', valor: c }, { tipo: 'equipe', chave: 'metais', valor: 2 }]);
  assert.ok(s.cronograma.servicos.metais);
  assert.doesNotThrow(() => PA.motor.calcular(s, HOJE_FIXTURE));
  const aberto = JSON.parse(JSON.stringify(e));
  const s2 = PA.dados.aplicarOps(aberto, [{ tipo: 'param', chave: 'cronograma', valor: c }]);
  assert.doesNotThrow(() => PA.motor.calcular(s2, HOJE_FIXTURE));
});
test('CP1-I2: início previsto de Metais vem do limite de Portas', () => {
  const res = PA.motor.calcular(e, HOJE_FIXTURE), lim = PA.motor.limites(e);
  for (const m of res.itens.filter(i => i.servicoId === 'metais')) {
    const lp = lim[4][m.final];
    const esperado = typeof lp === 'number' && lp < m.limite ? Math.max(e.config.dataBase, lp) : e.config.dataBase;
    assert.strictEqual(m.inicio, esperado, 'apto ' + m.apto);
  }
});
test('CP1-I3: Metais com prazo maior que a cadeia de Louças puxa o limite de Portas para trás', () => {
  const s = PA.acoes.alterar(e, 'x', x => { x.cronograma.servicos.metais.prazo = 40; });
  const lim = PA.motor.limites(s);
  for (const f of [1, 2, 3, 4]) assert.ok(lim[4][f] <= lim[13][f], 'Portas antes de Metais, final ' + f);
  const lim0 = PA.motor.limites(e);
  for (const f of [1, 2, 3, 4]) assert.strictEqual(PA.motor.limites(e)[4][f], lim0[4][f]);
});
test('CP1-m: relatório e "próximo" na ordem da obra; texto da limpeza grossa', () => {
  const r = PA.motor.relatorio(e, PA.motor.calcular(e, HOJE_FIXTURE), { empreiteira: 'Camargo' });
  assert.deepStrictEqual(r.cabecalho.servicos.map(x => x.nome), ['Louças', 'Metais']);
  assert.strictEqual(PA.modelo.POR_ID['limpeza-grossa'].aguardando, 'louças');
});
