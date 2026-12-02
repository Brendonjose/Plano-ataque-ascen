'use strict';
const test = require('node:test');
const assert = require('node:assert');
const XLSX = require('xlsx');
const { carregarApp, lerWorkbookV6, HOJE_FIXTURE } = require('./helpers');
const PA = carregarApp();
let e, res;
test.before(() => { e = PA.importar.deWorkbook(lerWorkbookV6()); res = PA.motor.calcular(e, HOJE_FIXTURE); });

test('Camargo, Finais 3–4: Louças e Metais, só finais 3 e 4, ordenado pela data necessária', () => {
  const r = PA.motor.relatorio(e, res, { empreiteira: 'Camargo', prumadas: [3, 4], incluirExecutados: false });
  assert.deepStrictEqual(r.cabecalho.servicos.map(s => s.nome), ['Louças', 'Metais']);
  assert.ok(r.linhas.length > 0 && r.linhas.every(l => l.final >= 3 && ['Louças', 'Metais'].includes(l.servico) && l.situacao !== 'Executado'));
  const l164 = r.linhas.find(l => l.apto === 164);
  const it = res.itens.find(i => i.ordem === 5 && i.apto === 164);
  assert.strictEqual(l164.dataNecessaria, it.dataNecessaria);
  for (let i = 1; i < r.linhas.length; i++) assert.ok((r.linhas[i - 1].dataNecessaria || Infinity) <= (r.linhas[i].dataNecessaria || Infinity));
  const cab = r.cabecalho.servicos[0];
  assert.strictEqual(cab.total, res.itens.filter(i => i.ordem === 5 && i.final >= 3 && i.status !== 'Cancelado').length);
});
test('empreiteira com dois serviços e executados no fim; nome sem diferenciar maiúsculas', () => {
  const r = PA.motor.relatorio(e, res, { empreiteira: 'trovão engenharia', prumadas: null, incluirExecutados: true });
  assert.deepStrictEqual(r.cabecalho.servicos.map(s => s.nome).sort(), ['Pintura 1ª demão', 'Pintura 2ª demão']);
  const iExec = r.linhas.findIndex(l => l.situacao === 'Executado');
  assert.ok(iExec > 0 && r.linhas.slice(iExec).every(l => l.situacao === 'Executado'));
});
test('Excel do relatório tem uma linha por apto', () => {
  const r = PA.motor.relatorio(e, res, { empreiteira: 'Camargo', prumadas: [3, 4], incluirExecutados: false });
  const wb = PA.exportar.relatorio(r);
  const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }).filter(x => typeof x[0] === 'number');
  assert.strictEqual(linhas.length, r.linhas.length);
});
test('relatório: data a cumprir usa a data combinada do compromisso mais recente', () => {
  const { deISO } = require('./helpers');
  let s = PA.acoes.compromisso.salvarLista(e, { semana: deISO('2026-11-16'), empreiteira: 'Camargo', itens: [{ servicoId: 'loucas', apto: 14, dataRelatorio: 46344, dataCombinada: deISO('2026-11-20') }] }, deISO('2026-11-16'));
  s = PA.acoes.compromisso.salvarLista(s, { semana: deISO('2026-11-23'), empreiteira: 'camargo', itens: [{ servicoId: 'loucas', apto: 54, dataRelatorio: 46344, dataCombinada: deISO('2026-11-26') }] }, deISO('2026-11-16'));
  const r = PA.motor.relatorio(s, PA.motor.calcular(s, deISO('2026-11-17')), { empreiteira: 'Camargo' });
  const l14 = r.linhas.find(l => l.apto === 14 && l.servicoId === 'loucas');
  assert.deepStrictEqual([l14.dataCombinada, l14.dataCumprir, l14.combinado, l14.dataNecessaria], [deISO('2026-11-20'), deISO('2026-11-20'), true, 46344]);
  const outra = r.linhas.find(l => l.apto !== 14 && l.apto !== 54);
  assert.deepStrictEqual([outra.combinado, outra.dataCumprir], [false, outra.dataNecessaria]);
  assert.deepStrictEqual(r.compromissosSemana.map(c => c.apto), [14]);
  const wb = PA.exportar.relatorio(r);
  const txt = JSON.stringify(wb.Sheets[wb.SheetNames[0]]);
  assert.ok(txt.includes('DATA A CUMPRIR') && txt.includes('COMPROMISSOS DESTA SEMANA') && txt.includes('combinado'));
});
