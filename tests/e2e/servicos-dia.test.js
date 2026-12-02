'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { abrir, importarV6 } = require('./util');

test('serviços do dia: cartões por serviço, troca de dia e marca de combinado', { timeout: 120000 }, async () => {
  const { browser, page, erros } = await abrir();
  try {
    await importarV6(page);
    const url = page.url().split('#')[0];
    // Salva um compromisso para um apto de Louças, com data combinada daqui a 2 dias úteis.
    const alvo = await page.evaluate(() => {
      const c = PA.ui.ctx, fer = new Set(c.estado.feriados);
      const it = c.resultado.itens.find(i => i.servicoId === 'loucas' && i.status === 'Não iniciado' && typeof i.dataNecessaria === 'number');
      const comb = PA.datas.workday(c.hoje, 2, fer);
      PA.ui.aplicar(PA.acoes.compromisso.salvarLista(c.estado, { semana: PA.motor.compromissos.semanaDe(comb), empreiteira: it.empreiteira, itens: [{ servicoId: 'loucas', apto: it.apto, dataRelatorio: it.dataNecessaria, dataCombinada: comb }] }, c.hoje));
      return { apto: it.apto, comb: PA.datas.paraISO(comb) };
    });
    await page.goto(url + '#servicos-dia');
    await page.waitForSelector('.kpi.dia-deveriam');
    await page.fill('input[type=date]', alvo.comb);
    await page.dispatchEvent('input[type=date]', 'change');
    await page.waitForSelector(`.servico-dia[data-servico="loucas"] tr[data-apto="${alvo.apto}"]`);
    assert.ok((await page.innerText(`.servico-dia[data-servico="loucas"] tr[data-apto="${alvo.apto}"]`)).includes('combinado'));
    const n = await page.locator('.servico-dia').count();
    assert.ok(n >= 1);
    await page.click('button[title="Próximo dia útil"]');
    await page.waitForSelector('.kpi.dia-deveriam');
    await page.screenshot({ path: 'test-results/servicos-dia.png', fullPage: true });
    assert.deepStrictEqual(erros, []);
  } finally { await browser.close(); }
});
