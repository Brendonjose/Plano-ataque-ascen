'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarApp, lerWorkbookV6, deISO } = require('./helpers');
const PA = carregarApp();
let e;
test.before(() => { e = PA.importar.deWorkbook(lerWorkbookV6()); });
const A = () => PA.acoes.compromisso;
const SEM = deISO('2026-11-30');
const lista = (itens) => ({ semana: SEM, empreiteira: 'Camargo', itens });
const it = (apto, dr, dc) => ({ servicoId: 'loucas', apto, dataRelatorio: dr, dataCombinada: dc === undefined ? dr : dc });
const ANTES = deISO('2026-11-30'); // hoje real "antes de vencer"

test('salvar cria itens com data congelada', () => {
  const s = A().salvarLista(e, lista([it(14, deISO('2026-12-02')), it(54, deISO('2026-12-03'))]), ANTES);
  const cs = s.compromissos.filter(c => c.semana === SEM);
  assert.strictEqual(cs.length, 2);
  assert.deepStrictEqual(Object.keys(cs[0]).sort(), ['apto', 'dataCombinada', 'dataRelatorio', 'empreiteira', 'motivo', 'obs', 'origem', 'semana', 'servicoId', 'uid']);
  assert.strictEqual(cs[0].dataRelatorio, deISO('2026-12-02'));
});
test('salvar de novo não duplica nem muda a data congelada', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-02'))]), ANTES);
  const uid = s.compromissos[0].uid;
  s = PA.acoes.lancar(s, 'loucas', 54, { codigo: '1' });
  s = A().salvarLista(s, { semana: SEM, empreiteira: 'camargo ', itens: [it(14, deISO('2026-12-05'), deISO('2026-12-04'))] }, ANTES);
  assert.strictEqual(s.compromissos.length, 1);
  assert.deepStrictEqual([s.compromissos[0].uid, s.compromissos[0].dataRelatorio, s.compromissos[0].dataCombinada], [uid, deISO('2026-12-02'), deISO('2026-12-04')]);
});
test('item vencido não é removido nem muda de data', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-01')), it(54, deISO('2026-12-04'))]), ANTES);
  s = A().salvarLista(s, lista([it(14, deISO('2026-12-01'), deISO('2026-12-04'))]), deISO('2026-12-02'));
  const c14 = s.compromissos.find(c => c.apto === 14);
  assert.strictEqual(c14.dataCombinada, deISO('2026-12-01'));
  s = A().salvarLista(s, lista([]), deISO('2026-12-02'));
  assert.deepStrictEqual(s.compromissos.map(c => c.apto), [14]);
});
test('item no prazo pode ser removido', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-02'))]), ANTES);
  s = A().salvarLista(s, lista([]), ANTES);
  assert.strictEqual(s.compromissos.length, 0);
});
test('justificar limita textos', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-02'))]), ANTES);
  s = A().justificar(s, s.compromissos[0].uid, 'm'.repeat(200), 'o'.repeat(900));
  assert.deepStrictEqual([s.compromissos[0].motivo.length, s.compromissos[0].obs.length], [80, 500]);
});
test('passar adiante cria continuação com origem', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-01'))]), ANTES);
  const o = s.compromissos[0];
  s = A().passarAdiante(s, o.uid, deISO('2026-12-09'), deISO('2026-12-02'));
  const n = s.compromissos.find(c => c.origem === o.uid);
  assert.deepStrictEqual([n.semana, n.dataCombinada, n.dataRelatorio, n.apto], [deISO('2026-12-07'), deISO('2026-12-09'), deISO('2026-12-01'), 14]);
  assert.strictEqual(s.compromissos.find(c => c.uid === o.uid).dataCombinada, deISO('2026-12-01'));
});
test('desfazer passar adiante', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-01'))]), ANTES);
  const antes = JSON.stringify(s.compromissos);
  s = A().passarAdiante(s, s.compromissos[0].uid, deISO('2026-12-09'), deISO('2026-12-02'));
  assert.strictEqual(s.compromissos.length, 2);
  s = PA.acoes.desfazer(s);
  assert.strictEqual(JSON.stringify(s.compromissos), antes);
});
test('concluidoEm gravado, preservado e apagado', () => {
  const hoje = PA.datas.hojeSerial();
  let s = PA.acoes.lancar(e, 'loucas', 14, { codigo: '1' });
  assert.strictEqual(s.lancamentos.loucas[14].concluidoEm, hoje);
  const s0 = JSON.parse(JSON.stringify(s)); s0.lancamentos.loucas[14].concluidoEm = hoje - 5;
  s = PA.acoes.lancar(s0, 'loucas', 14, { codigo: '1', obs: 'x' });
  assert.strictEqual(s.lancamentos.loucas[14].concluidoEm, hoje - 5);
  s = PA.acoes.lancar(s, 'loucas', 14, { codigo: 'and' });
  assert.strictEqual(s.lancamentos.loucas[14].concluidoEm, undefined);
  s = PA.acoes.lancar(s, 'piso', 14, { codigo: 'and' });
  s = PA.acoes.lancar(s, 'piso', 14, { codigo: '2' });
  assert.strictEqual(s.lancamentos.piso[14].concluidoEm, hoje);
  s = PA.acoes.limpar(PA.acoes.lancar(s, 'loucas', 14, { codigo: '1', obs: 'y' }), 'loucas', [14]);
  assert.strictEqual(s.lancamentos.loucas[14].concluidoEm, undefined);
});
test('aprovar vistoria grava concluidoEm na Entrega', () => {
  const s = PA.acoes.vistoria.aprovar(e, 174, { realizada: deISO('2026-11-25') });
  assert.strictEqual(s.lancamentos.entrega[174].concluidoEm, PA.datas.hojeSerial());
});
test('importar por cima mantém compromissos', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-02'))]), ANTES);
  s = JSON.parse(JSON.stringify(s)); s.motivosCompromisso = ['A'];
  const { estado } = PA.acoes.importarPorCima(s, e);
  assert.deepStrictEqual([estado.compromissos.length, estado.motivosCompromisso], [1, ['A']]);
});
// ---- Checkpoint 1 ----
test('CP1-I1: lançar vários aptos grava e apaga concluidoEm', () => {
  let s = PA.acoes.lancarVarios(e, 'loucas', [14, 54], { codigo: '1' });
  assert.deepStrictEqual([s.lancamentos.loucas[14].concluidoEm, s.lancamentos.loucas[54].concluidoEm], [PA.datas.hojeSerial(), PA.datas.hojeSerial()]);
  s = PA.acoes.lancarVarios(s, 'loucas', [14], { codigo: 'and' });
  assert.strictEqual(s.lancamentos.loucas[14].concluidoEm, undefined);
});
test('CP1-I2: passar adiante só de item vencido e para semana posterior', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-01'))]), ANTES);
  const o = s.compromissos[0];
  assert.strictEqual(A().passarAdiante(s, o.uid, deISO('2026-12-09'), deISO('2026-11-30')), s, 'não vencido');
  assert.strictEqual(A().passarAdiante(s, o.uid, deISO('2026-12-03'), deISO('2026-12-02')), s, 'mesma semana');
  assert.strictEqual(A().passarAdiante(s, o.uid, deISO('2026-11-25'), deISO('2026-12-02')), s, 'semana passada');
  const s2 = A().passarAdiante(s, o.uid, deISO('2026-12-09'), deISO('2026-12-02'));
  assert.strictEqual(s2.compromissos.length, 2);
});
test('CP1-M: lançar só obs/data em apto já concluído sem concluidoEm não inventa a data', () => {
  const s0 = JSON.parse(JSON.stringify(e)); s0.lancamentos.loucas[23] = { codigo: '1' };
  const s = PA.acoes.lancar(s0, 'loucas', 23, { codigo: '1', obs: 'x' });
  assert.strictEqual(s.lancamentos.loucas[23].concluidoEm, undefined);
});
test('CP1-M: item sem data combinada é ignorado; empreiteira gravada com o nome da lista', () => {
  const s = A().salvarLista(e, { semana: SEM, empreiteira: ' Camargo ', itens: [{ servicoId: 'loucas', apto: 14, dataRelatorio: null }] }, ANTES);
  assert.strictEqual(s.compromissos.length, 0);
  const s2 = A().salvarLista(e, { semana: SEM, empreiteira: ' Camargo ', itens: [it(14, deISO('2026-12-02'))] }, ANTES);
  assert.strictEqual(s2.compromissos[0].empreiteira, 'Camargo');
});
// ---- Checkpoint 2 ----
test('CP2-I1: data combinada já passada é recusada (novo item ou edição)', () => {
  const hoje = deISO('2026-12-02');
  let s = A().salvarLista(e, lista([it(14, null, deISO('2026-12-01'))]), hoje);
  assert.strictEqual(s.compromissos.length, 0, 'novo item com data passada');
  s = A().salvarLista(e, lista([it(14, null, deISO('2026-12-04'))]), hoje);
  s = A().salvarLista(s, lista([it(14, null, deISO('2026-12-01'))]), hoje);
  assert.strictEqual(s.compromissos[0].dataCombinada, deISO('2026-12-04'), 'edição para data passada');
  assert.strictEqual(A().salvarLista.recusados(e, lista([it(14, null, deISO('2026-12-01'))]), hoje), 1);
});
test('CP2-m4: passar adiante não reescreve item que já existe na semana de destino', () => {
  let s = A().salvarLista(e, lista([it(14, deISO('2026-12-01'))]), ANTES);
  s = A().salvarLista(s, { semana: deISO('2026-12-07'), empreiteira: 'Camargo', itens: [it(14, deISO('2026-12-10'))] }, ANTES);
  const antes = JSON.stringify(s.compromissos);
  const s2 = A().passarAdiante(s, s.compromissos[0].uid, deISO('2026-12-09'), deISO('2026-12-02'));
  assert.strictEqual(JSON.stringify(s2.compromissos), antes);
});
