'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { abrir, importarV6 } = require('./util');

test('compromissos: obra monta a lista, lança, vê a situação e justifica um vencido', { timeout: 120000 }, async () => {
  const { browser, page, erros } = await abrir();
  try {
    await importarV6(page); // hoje de conferência = 17/11/2026 (semana de 16/11)
    const url = page.url().split('#')[0];
    await page.goto(url + '#compromissos');
    await page.selectOption('label:has-text("Empreiteira") select', 'Camargo');
    await page.click('button:has-text("Montar lista")');
    await page.waitForSelector('.modal .item-comp');
    const marcados = await page.locator('.modal .item-comp input[type=checkbox]:checked').count();
    assert.ok(marcados >= 1, 'sugestão marca itens');
    await page.click('.modal button:has-text("Salvar lista")');
    await page.waitForSelector('table.compromissos tbody tr');
    assert.strictEqual(await page.locator('table.compromissos tbody tr').count(), marcados);
    // O relatório da empreiteira mostra a data combinada (uma data só) e o bloco da semana.
    await page.goto(url + '#relatorios');
    await page.selectOption('label:has-text("Empreiteira") select', 'Camargo');
    await page.waitForSelector('.relatorio-folha .compromissos-semana');
    assert.ok(await page.locator('.rel-linhas .pill:has-text("combinado")').count() >= 1);
    await page.goto(url + '#compromissos');
    await page.selectOption('label:has-text("Empreiteira") select', 'Camargo');
    // Lança o primeiro item como concluído hoje: vira "No prazo".
    const primeiro = await page.evaluate(() => { const c = PA.ui.ctx.estado.compromissos[0]; return { s: c.servicoId, a: c.apto }; });
    await page.evaluate(p => PA.ui.aplicar(PA.acoes.lancar(PA.ui.ctx.estado, p.s, p.a, { codigo: '1', dataReal: PA.ui.ctx.hoje })), primeiro);
    assert.ok((await page.innerText(`table.compromissos tr[data-apto="${primeiro.a}"]`)).includes('No prazo'));
    // Avança a data de conferência: itens não feitos viram "Não cumprido"; escolhe um motivo.
    await page.evaluate(() => sessionStorage.setItem('pa.hojeConferencia', String(PA.datas.deISO('2026-11-30'))));
    await page.reload();
    await page.goto(url + '#compromissos');
    await page.selectOption('label:has-text("Empreiteira") select', 'Camargo');
    await page.click('button[title="Semana anterior"]');
    await page.click('button[title="Semana anterior"]');
    await page.waitForSelector('table.compromissos tr .pill.late');
    await page.selectOption('table.compromissos tr:has(.pill.late) select >> nth=0', 'Falta de material');
    await page.waitForSelector('.ranking-barras:has-text("Falta de material")');
    assert.match(await page.innerText('.kpi.aderencia'), /\d+%/);
    assert.deepStrictEqual(erros, []);
  } finally { await browser.close(); }
});
