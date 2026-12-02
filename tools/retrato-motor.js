#!/usr/bin/env node
/* Retrato do motor (datas, status, cronograma) dos 12 serviços originais, para provar que mudanças estruturais não alteram os números. */
'use strict';
const fs = require('fs');
const path = require('path');
const { carregarApp, lerWorkbookV6, HOJE_FIXTURE, deISO } = require('../tests/helpers');
const PA = carregarApp();
function retrato(estado, hoje) {
  const r = PA.motor.calcular(estado, hoje);
  const itens = r.itens.filter(i => i.ordem <= 12).map(i => [i.ordem, i.apto, i.status, i.limite, i.terminoPrevisto, i.dataNecessaria, i.atrasado, i.posicaoFila]);
  const cron = {};
  for (let o = 1; o <= 12; o++) { const L = r.cron.porOrdem[o]; cron[o] = { inicio: L.inicio, term: L.term, termTodas: L.termTodas, folga: L.folga, mo: L.mo, limite: L.limite }; }
  return { itens, cron, obra: r.cron.obra };
}
function cenarios() {
  const e = PA.importar.deWorkbook(lerWorkbookV6());
  let c2 = PA.acoes.alterar(e, 'x', s => { s.cronograma.servicos.loucas.equipe = 3; s.cronograma.servicos.checklist.equipe = 2; });
  c2 = PA.acoes.lancar(c2, 'loucas', 14, { codigo: '1' });
  if (PA.modelo.POR_ID.metais) c2 = PA.acoes.lancar(c2, 'metais', 14, { codigo: '1' }); // depois da separação: Metais acompanha
  return { base: retrato(e, HOJE_FIXTURE), depois: retrato(c2, deISO('2026-12-10')) };
}
if (require.main === module) {
  const out = path.join(__dirname, '..', 'tests', 'fixtures', 'retrato-12-servicos.json');
  fs.writeFileSync(out, JSON.stringify(cenarios()));
  console.log('retrato salvo em', out);
}
module.exports = { cenarios };
