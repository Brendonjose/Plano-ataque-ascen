'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarApp, lerWorkbookV6, HOJE_FIXTURE, deISO } = require('./helpers');
const PA = carregarApp();
let e, res;
test.before(() => { e = PA.importar.deWorkbook(lerWorkbookV6()); res = PA.motor.calcular(e, HOJE_FIXTURE); });
const SD = (est, r, f) => PA.motor.servicosDoDia(est, r, f);
const ciclo = (r, ordem) => Math.max(1, Math.ceil(r.cron.porOrdem[ordem].ciclo - 1e-9));

test('janela pelo ciclo e atrasados', () => {
  const dia = HOJE_FIXTURE;
  const out = SD(e, res, { dia });
  assert.ok(out.porServico.length > 0);
  const fer = new Set(e.feriados);
  for (const s of out.porServico) for (const x of s.itens) {
    const it = res.itens.find(i => i.servicoId === s.servicoId && i.apto === x.apto);
    assert.ok(it.status !== 'Concluído' && it.status !== 'Cancelado');
    const ini = PA.datas.workday(x.dataCumprir, -ciclo(res, it.ordem), fer);
    if (x.atrasado) assert.ok(dia > x.dataCumprir); else assert.ok(dia >= ini && dia <= x.dataCumprir, s.servicoId + ' ' + x.apto);
  }
  // Nenhum item que deveria estar na janela ficou de fora.
  const todos = res.itens.filter(i => i.status !== 'Concluído' && i.status !== 'Cancelado' && typeof i.dataNecessaria === 'number' &&
    (dia > i.dataNecessaria || dia >= PA.datas.workday(i.dataNecessaria, -ciclo(res, i.ordem), fer)));
  assert.strictEqual(out.totais.deveriam, todos.length);
});
test('combinada vence a data necessária', () => {
  const it = res.itens.find(i => i.servicoId === 'loucas' && i.status === 'Não iniciado' && typeof i.dataNecessaria === 'number');
  const comb = PA.datas.workday(HOJE_FIXTURE, 3, new Set(e.feriados));
  const s = PA.acoes.compromisso.salvarLista(e, { semana: PA.motor.compromissos.semanaDe(comb), empreiteira: it.empreiteira, itens: [{ servicoId: 'loucas', apto: it.apto, dataRelatorio: it.dataNecessaria, dataCombinada: comb }] }, HOJE_FIXTURE);
  const r = PA.motor.calcular(s, HOJE_FIXTURE);
  const x = SD(s, r, { dia: comb }).porServico.find(p => p.servicoId === 'loucas').itens.find(i => i.apto === it.apto);
  assert.deepStrictEqual([x.dataCumprir, x.combinado], [comb, true]);
});
test('totais por serviço', () => {
  const out = SD(e, res, { dia: HOJE_FIXTURE });
  for (const s of out.porServico) {
    assert.strictEqual(s.deveriam, s.itens.length);
    assert.strictEqual(s.emExecucao, s.itens.filter(i => i.status === 'Em andamento').length);
    assert.strictEqual(s.paradosLiberados, s.itens.filter(i => i.status === 'Não iniciado').length);
    assert.strictEqual(s.bloqueados, s.itens.filter(i => i.status === 'Bloqueado').length);
    assert.strictEqual(s.atrasados, s.itens.filter(i => i.atrasado).length);
  }
  assert.strictEqual(out.totais.emExecucao, out.porServico.reduce((a, s) => a + s.emExecucao, 0));
  const ordem = out.porServico.map(s => PA.modelo.FLUXO.findIndex(f => f.id === s.servicoId));
  assert.deepStrictEqual(ordem, ordem.slice().sort((a, b) => a - b), 'na ordem da obra');
});
test('filtro de empreiteira e prumada', () => {
  const out = SD(e, res, { dia: HOJE_FIXTURE, empreiteira: 'camargo', prumada: 'Finais 3-4' });
  const itens = [].concat(...out.porServico.map(s => s.itens));
  assert.ok(itens.length > 0 && itens.every(i => i.empreiteira.toLowerCase() === 'camargo' && i.final >= 3));
});
test('dia sem itens', () => {
  // Dia muito antes de qualquer data a cumprir: nada deveria estar em execução nem atrasado.
  const out = SD(e, res, { dia: deISO('2025-01-06') });
  assert.deepStrictEqual([out.porServico.length, out.totais.deveriam, out.totais.emExecucao], [0, 0, 0]);
});
