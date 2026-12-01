'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { carregarApp, lerWorkbookV6, HOJE_FIXTURE, deISO } = require('./helpers');
const PA = carregarApp();
let base;
test.before(() => { base = PA.importar.deWorkbook(lerWorkbookV6()); base.feriados = []; });
const C = () => PA.motor.compromissos;
const clone = o => JSON.parse(JSON.stringify(o));
const item = (o) => Object.assign({ uid: 'u' + Math.random().toString(36).slice(2), semana: deISO('2026-11-16'), empreiteira: 'Camargo', servicoId: 'loucas', apto: 14,
  dataRelatorio: deISO('2026-11-18'), dataCombinada: deISO('2026-11-18'), motivo: '', obs: '', origem: '' }, o);
const comLanc = (e, apto, l) => { e = clone(e); e.lancamentos.loucas[apto] = l; return e; };
const sit = (e, c, hoje) => C().situacao(e, PA.motor.calcular(e, hoje || HOJE_FIXTURE), c);

test('semanaDe e fimSemana', () => {
  assert.strictEqual(C().semanaDe(deISO('2026-12-03')), deISO('2026-11-30'));
  assert.strictEqual(C().semanaDe(deISO('2026-11-30')), deISO('2026-11-30'));
  assert.strictEqual(C().semanaDe(deISO('2026-12-06')), deISO('2026-11-30'));
  assert.strictEqual(C().fimSemana(deISO('2026-11-30'), new Set()), deISO('2026-12-04'));
  assert.strictEqual(C().fimSemana(deISO('2026-11-30'), new Set([deISO('2026-12-04')])), deISO('2026-12-03'));
});
test('cinco situações', () => {
  const d = deISO('2026-11-18');
  const prazo = sit(comLanc(base, 14, { codigo: '1', dataReal: d }), item({ apto: 14 }), deISO('2026-11-25'));
  assert.strictEqual(prazo.codigo, 'prazo');
  const atraso = sit(comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-20') }), item({ apto: 14 }), deISO('2026-11-25'));
  assert.deepStrictEqual([atraso.codigo, atraso.diasAtraso], ['atraso', 2]);
  assert.strictEqual(sit(base, item({ apto: 14 }), deISO('2026-11-25')).codigo, 'nao');
  assert.strictEqual(sit(base, item({ apto: 14 }), deISO('2026-11-17')).codigo, 'aberto');
  assert.strictEqual(sit(comLanc(base, 14, { codigo: 'canc' }), item({ apto: 14 }), deISO('2026-11-25')).codigo, 'cancelado');
});
test('ordem das fontes de data', () => {
  const a = sit(comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-18'), concluidoEm: deISO('2026-11-20') }), item(), deISO('2026-11-25'));
  assert.deepStrictEqual([a.codigo, a.fonte, a.concluidoEm], ['prazo', 'real', deISO('2026-11-18')]);
  const b = sit(comLanc(base, 14, { codigo: '1', concluidoEm: deISO('2026-11-19') }), item(), deISO('2026-11-25'));
  assert.deepStrictEqual([b.codigo, b.fonte, b.diasAtraso], ['atraso', 'concluidoEm', 1]);
  const c = sit(comLanc(base, 14, { codigo: '1' }), item(), deISO('2026-11-25'));
  assert.deepStrictEqual([c.codigo, c.fonte], ['prazo', 'sem']);
});
test('lançado com atraso', () => {
  const s3 = sit(comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-17'), concluidoEm: deISO('2026-11-20') }), item(), deISO('2026-11-25'));
  assert.strictEqual(s3.lancadoComAtraso, true);
  const s2 = sit(comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-18'), concluidoEm: deISO('2026-11-20') }), item(), deISO('2026-11-25'));
  assert.strictEqual(s2.lancadoComAtraso, false);
});
test('atraso em dias úteis com feriado', () => {
  const e = comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-23') });
  e.feriados = [deISO('2026-11-21')]; // sábado (não muda) — e a segunda é o 1º dia útil depois da sexta
  const s = sit(e, item({ dataCombinada: deISO('2026-11-20') }), deISO('2026-11-25'));
  assert.strictEqual(s.diasAtraso, 1);
  const e2 = comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-24') }); e2.feriados = [deISO('2026-11-23')];
  assert.strictEqual(sit(e2, item({ dataCombinada: deISO('2026-11-20') }), deISO('2026-11-25')).diasAtraso, 1);
});
test('cancelado fica fora da conta', () => {
  let e = comLanc(base, 14, { codigo: '1', dataReal: deISO('2026-11-18') });
  e = comLanc(e, 114, { codigo: 'canc' });
  e.compromissos = [item({ apto: 14 }), item({ apto: 54 }), item({ apto: 114 })];
  const r = C().resumo(e, PA.motor.calcular(e, deISO('2026-11-25')), { semana: deISO('2026-11-16') });
  assert.strictEqual(r.aderencia, 0.5);
  assert.deepStrictEqual([r.prazo, r.nao, r.total], [1, 1, 3]);
});
test('passado adiante', () => {
  const orig = item({ apto: 54, uid: 'o1' });
  const novo = item({ apto: 54, uid: 'n1', semana: deISO('2026-11-23'), dataCombinada: deISO('2026-11-27'), origem: 'o1' });
  let e = clone(base); e.compromissos = [orig, novo];
  assert.strictEqual(sit(e, orig, deISO('2026-11-25')).codigo, 'adiante');
  e = comLanc(e, 54, { codigo: '1', dataReal: deISO('2026-11-26') });
  assert.strictEqual(sit(e, orig, deISO('2026-11-30')).codigo, 'adiante');
  assert.strictEqual(sit(e, novo, deISO('2026-11-30')).codigo, 'prazo');
  const r = C().resumo(e, PA.motor.calcular(e, deISO('2026-11-30')), { semana: deISO('2026-11-16') });
  assert.deepStrictEqual([r.aderencia, r.adiante, r.atrasoMedio], [0, 1, null]);
});
test('sem motivo e ranking de motivos', () => {
  const e = clone(base);
  e.compromissos = [item({ apto: 14, motivo: 'Falta de material' }), item({ apto: 54 })];
  const r = C().resumo(e, PA.motor.calcular(e, deISO('2026-11-25')), {});
  assert.deepStrictEqual(r.itens.map(i => i.sit.semMotivo), [false, true]);
  assert.deepStrictEqual(r.porMotivo, [{ motivo: 'Falta de material', n: 1 }]);
  assert.strictEqual(r.porSemana[0].semana, deISO('2026-11-16'));
  assert.strictEqual(r.porEmpreiteira[0].empreiteira, 'Camargo');
});
test('sugestão', () => {
  const res = PA.motor.calcular(base, HOJE_FIXTURE);
  const sem = C().semanaDe(HOJE_FIXTURE), fim = C().fimSemana(sem, new Set(base.feriados));
  const s = C().sugerir(base, res, 'Camargo', sem);
  assert.ok(s.length > 0 && s.some(x => x.marcado));
  for (const x of s) {
    const it = res.itens.find(i => i.servicoId === x.servicoId && i.apto === x.apto);
    assert.notStrictEqual(it.status, 'Concluído');
    if (x.marcado) assert.ok(it.dataNecessaria <= fim && !x.bloqueado);
    if (x.bloqueado) assert.strictEqual(x.marcado, false);
    assert.ok(x.dataCombinada >= sem);
  }
});
test('sugestão ignora maiúsculas da empreiteira', () => {
  const res = PA.motor.calcular(base, HOJE_FIXTURE), sem = C().semanaDe(HOJE_FIXTURE);
  assert.strictEqual(C().sugerir(base, res, 'CAMARGO', sem).length, C().sugerir(base, res, 'Camargo', sem).length);
});
test('piso A definir aparece para DS e Juninho', () => {
  const res = PA.motor.calcular(base, HOJE_FIXTURE);
  const ad = res.itens.find(i => i.servicoId === 'piso' && i.empreiteira === 'A definir' && i.status !== 'Concluído' && typeof i.dataNecessaria === 'number');
  if (!ad) return;
  const sem = C().semanaDe(ad.dataNecessaria);
  for (const emp of ['DS ALENCAR', 'Juninho']) assert.ok(C().sugerir(base, res, emp, sem).some(x => x.servicoId === 'piso' && x.apto === ad.apto), emp);
});
test('motivos padrão', () => {
  assert.strictEqual(PA.modelo.motivosCompromisso.padrao.length, 9);
  assert.deepStrictEqual(PA.modelo.motivosCompromisso.de(base), PA.modelo.motivosCompromisso.padrao);
});
test('ida e volta: diff, aplicarOps e registros', () => {
  let e1 = PA.acoes.compromisso.salvarLista(base, { semana: deISO('2026-11-30'), empreiteira: 'Camargo', itens: [{ servicoId: 'loucas', apto: 14, dataRelatorio: null, dataCombinada: deISO('2026-12-04') }] }, deISO('2026-11-30'));
  e1 = PA.acoes.lancar(e1, 'loucas', 54, { codigo: '1' });
  const ops = PA.dados.diff(base, e1);
  assert.ok(ops.some(o => o.tipo === 'compromisso'));
  const volta = ops.map(o => { const r = PA.dados.servidor.opParaRegistro(o); return PA.dados.servidor.registroParaOp(r.colecao, r.dados, false); });
  const e2 = PA.dados.aplicarOps(base, volta);
  assert.deepStrictEqual(e2.compromissos, e1.compromissos);
  assert.strictEqual(e2.lancamentos.loucas[54].concluidoEm, e1.lancamentos.loucas[54].concluidoEm);
  assert.strictEqual(PA.dados.ids.compromisso('x')[0], 'c');
});
test('CP1-I3: com sucessor, o original fica passado adiante mesmo concluído na data', () => {
  const orig = item({ apto: 54, uid: 'o2' });
  const novo = item({ apto: 54, uid: 'n2', semana: deISO('2026-11-23'), dataCombinada: deISO('2026-11-27'), origem: 'o2' });
  let e = comLanc(base, 54, { codigo: '1', dataReal: deISO('2026-11-18') }); e.compromissos = [orig, novo];
  assert.strictEqual(sit(e, orig, deISO('2026-11-30')).codigo, 'adiante');
  e = comLanc(base, 54, { codigo: '1' }); e.compromissos = [orig, novo];
  assert.strictEqual(sit(e, orig, deISO('2026-11-30')).codigo, 'adiante');
});
