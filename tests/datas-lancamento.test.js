'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarApp, lerWorkbookV6 } = require('./helpers');
const PA = carregarApp();
let e;
test.before(() => { e = PA.importar.deWorkbook(lerWorkbookV6()); });
const H = () => PA.datas.hojeSerial();
const V = (sid, valor, ant) => PA.acoes.validarDatas(sid, valor, ant, H());

test('concluir sem data é recusado (validação usada pela tela)', () => {
  assert.match(V('loucas', { codigo: '1' }, null), /data da conclusão/i);
  assert.strictEqual(V('loucas', { codigo: '1', dataReal: H() }, null), null);
  assert.strictEqual(V('loucas', { codigo: 'and', dataInicio: H() }, null), null);
});
test('concluir com data futura é recusado', () => {
  assert.match(V('loucas', { codigo: '1', dataReal: H() + 3 }, null), /futura/i);
  assert.throws(() => PA.acoes.lancar(e, 'loucas', 14, { codigo: '1', dataReal: H() + 3 }), /futura/i);
});
test('conclusão antes do início é recusada', () => {
  assert.match(V('loucas', { codigo: '1', dataReal: H() - 5 }, { codigo: 'and', dataInicio: H() - 2 }), /antes do início/i);
  assert.throws(() => PA.acoes.lancar(PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and', dataInicio: H() - 2 }), 'loucas', 14, { codigo: '1', dataReal: H() - 5 }), /antes do início/i);
});
test('em andamento grava dataInicio hoje ou informada', () => {
  assert.strictEqual(PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and' }).lancamentos.loucas[14].dataInicio, H());
  assert.strictEqual(PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and', dataInicio: H() - 4 }).lancamentos.loucas[14].dataInicio, H() - 4);
  assert.throws(() => PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and', dataInicio: H() + 1 }), /futura/i);
});
test('dataInicio é preservado ao concluir e apagado ao limpar ou voltar', () => {
  let s = PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and', dataInicio: H() - 4 });
  s = PA.acoes.lancar(s, 'loucas', 14, { codigo: 'and' });
  assert.strictEqual(s.lancamentos.loucas[14].dataInicio, H() - 4, 'em andamento de novo mantém');
  s = PA.acoes.lancar(s, 'loucas', 14, { codigo: '1', dataReal: H() });
  assert.deepStrictEqual([s.lancamentos.loucas[14].dataInicio, s.lancamentos.loucas[14].dataReal], [H() - 4, H()]);
  assert.strictEqual(PA.acoes.limpar(s, 'loucas', [14]).lancamentos.loucas[14], undefined);
  assert.strictEqual(PA.acoes.lancar(s, 'loucas', 14, { codigo: 'canc' }).lancamentos.loucas[14].dataInicio, undefined);
});
test('vários aptos em andamento', () => {
  let s = PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and', dataInicio: H() - 6 });
  s = PA.acoes.lancarVarios(s, 'loucas', [14, 54], { codigo: 'and', dataInicio: H() - 2 });
  assert.deepStrictEqual([s.lancamentos.loucas[14].dataInicio, s.lancamentos.loucas[54].dataInicio], [H() - 6, H() - 2]);
  s = PA.acoes.lancarVarios(s, 'loucas', [14, 54], { codigo: '1', dataReal: H() });
  assert.deepStrictEqual([s.lancamentos.loucas[14].dataInicio, s.lancamentos.loucas[54].dataReal], [H() - 6, H()]);
});
test('dataInicio vai e volta nos registros do servidor', () => {
  const op = { tipo: 'lanc', servico: 'loucas', apto: 14, valor: { codigo: 'and', dataInicio: 46350 } };
  const r = PA.dados.servidor.opParaRegistro(op);
  assert.strictEqual(r.dados.data_inicio, 46350);
  assert.strictEqual(PA.dados.servidor.registroParaOp('lancamentos', r.dados, false).valor.dataInicio, 46350);
});
test('ordem das chaves não gera diferença falsa no diff', () => {
  const a = PA.acoes.lancar(e, 'loucas', 14, { codigo: 'and', dataInicio: 46350 });
  const b = JSON.parse(JSON.stringify(a)); const l = b.lancamentos.loucas[14];
  b.lancamentos.loucas[14] = { dataInicio: l.dataInicio, codigo: l.codigo };
  assert.deepStrictEqual(PA.dados.diff(a, b), []);
});
test('CP2-I1: concluir em lote não troca a data de quem já estava concluído', () => {
  let s = PA.acoes.lancar(e, 'loucas', 14, { codigo: '1', dataReal: H() - 10 });
  s = PA.acoes.lancarVarios(s, 'loucas', [14, 54], { codigo: '1', dataReal: H() });
  assert.deepStrictEqual([s.lancamentos.loucas[14].dataReal, s.lancamentos.loucas[54].dataReal], [H() - 10, H()]);
});
test('CP2-m2: voltar para em andamento apaga a data de conclusão antiga', () => {
  let s = PA.acoes.lancar(e, 'loucas', 14, { codigo: '1', dataReal: H() - 10 });
  s = PA.acoes.lancar(s, 'loucas', 14, { codigo: 'and', dataReal: H() - 10, dataInicio: H() - 2 });
  assert.strictEqual(s.lancamentos.loucas[14].dataReal, undefined);
});
