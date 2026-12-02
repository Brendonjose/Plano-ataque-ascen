'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { abrir, importarV6 } = require('./util');
const { valor } = require('../helpers');

test('painel: KPIs iguais ao motor (13 serviços), filtro Camargo e 7 gráficos', { timeout: 90000 }, async () => {
  const { browser, page, erros } = await abrir({ viewport: { width: 1440, height: 900 } });
  try {
    await importarV6(page);
    await page.goto(page.url().split('#')[0] + '#painel');
    await page.waitForSelector('.kpis');
    const v = await page.$$eval('.kpi .v', els => els.map(e => e.textContent));
    // Os valores da v6 (12 serviços) são conferidos nos testes de fidelidade em modo v6; aqui a tela mostra o motor atual.
    const k = await page.evaluate(() => { const x = PA.motor.painel(PA.ui.ctx.estado, PA.ui.ctx.resultado, {}).kpis; return [x.total, x.concluidos, x.andamento, x.naoIniciados, x.atrasados, x.bloqueados]; });
    assert.deepStrictEqual(v.slice(0, 6).map(Number), k);
    assert.strictEqual(k[0], 94 * 13);
    await page.waitForTimeout(600);
    assert.strictEqual(await page.$$eval('canvas', c => c.length), 7);
    await page.screenshot({ path: 'test-results/painel.png', fullPage: true });
    await page.selectOption('label:has-text("Empreiteira") select', 'Camargo');
    await page.waitForTimeout(300);
    const total = await page.$eval('.kpi .v', e => Number(e.textContent));
    assert.strictEqual(total, 94 * 2, 'Camargo: Louças e Metais');
    await page.click('button:has-text("Limpar filtros")');
    assert.deepStrictEqual(erros, []);
  } finally { await browser.close(); }
});
test('pendências no painel e ⚠ na grade de lançar', { timeout: 90000 }, async () => {
  const { browser, page, erros } = await abrir({ viewport: { width: 1440, height: 900 } });
  try {
    await importarV6(page);
    await page.goto(page.url().split('#')[0] + '#painel');
    await page.waitForSelector('.bloco-pendencias');
    const txt = await page.innerText('.bloco-pendencias');
    assert.ok(txt.includes('203') && txt.includes('RD Santos'), txt.slice(0, 200));
    await page.goto(page.url().split('#')[0] + '#lancar');
    await page.click('.servico-chip:has-text("Piso")');
    assert.ok((await page.innerText('.celula[data-apto="203"]')).includes('⚠'));
    assert.deepStrictEqual(erros, []);
  } finally { await browser.close(); }
});
