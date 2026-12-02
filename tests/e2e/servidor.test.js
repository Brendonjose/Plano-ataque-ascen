'use strict';
/* Modo servidor de ponta a ponta: PocketBase de teste servindo app/ e vários usuários em abas. */
const test = require('node:test');
const assert = require('node:assert');
const { chromium } = require('playwright');
const { subir, SENHA } = require('../servidor/util');
const { PLANILHA } = require('./util');
let S, browser;
test.before(async () => { S = await subir(); browser = await chromium.launch(); });
test.after(async () => { if (browser) await browser.close(); if (S) await S.parar(); });

async function entrar(papel) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.goto(S.url + '/');
  await page.evaluate(() => sessionStorage.setItem('pa.hojeConferencia', String(PA.datas.deISO('2026-11-17'))));
  await page.fill('input[type=email]', papel + '@teste.local');
  await page.fill('input[type=password]', SENHA);
  await page.click('button[type=submit]');
  // Diagnóstico: se a tela não abrir, mostra o que apareceu.
  const diag = [];
  page.on('console', m => diag.push(m.type() + ': ' + m.text()));
  page.on('response', r => { if (r.status() >= 500 || /auth-with-password|auth-refresh/.test(r.url())) diag.push('HTTP ' + r.status() + ' ' + r.url().replace(/.*\/api/, '/api')); });
  page.on('request', r => { if (/auth-with-password/.test(r.url())) diag.push('REQ login ' + papel); });
  return { context, page, erros, diag, papel };
}
const status = (page, ordem, apto) => page.evaluate(([o, a]) => { const r = PA.ui.ctx.resultado; return r ? r.itens.find(i => i.ordem === o && i.apto === a).status : null; }, [ordem, apto]);
async function lancar(page, servico, apto, opcao) {
  await page.goto(S.url + '/#lancar');
  await page.click(`.servico-chip:has-text("${servico}")`);
  await page.click(`.celula[data-apto="${apto}"]`);
  await page.click(`.opcao:has-text("${opcao}")`);
  // Concluído e Em andamento pedem a data (padrão hoje) antes de gravar.
  const passo = page.locator('.modal .passo-data:not(.oculto) button:has-text("Confirmar")');
  if (await passo.count()) await passo.click();
}
async function tela(u, sel) {
  try { await u.page.waitForSelector(sel, { timeout: 20000 }); }
  catch (e) { throw new Error(`tela ${sel} não abriu (${u.papel}). URL ${u.page.url()} · corpo: ${(await u.page.innerText('body')).slice(0, 300).replace(/\n/g, ' | ')} · erros: ${u.erros.join(' ; ')} · diag: ${(u.diag || []).slice(-6).join(' ; ')}`); }
}
async function esperar(fn, ms) { const t = Date.now(); while (Date.now() - t < (ms || 8000)) { if (await fn()) return true; await new Promise(r => setTimeout(r, 200)); } return false; }

test('admin importa a v6 uma vez; obra lança e a diretoria vê ao vivo', { timeout: 120000 }, async () => {
  const adm = await entrar('admin');
  const [fc] = await Promise.all([adm.page.waitForEvent('filechooser'), adm.page.click('text=Importar planilha (.xlsx)')]);
  await fc.setFiles(PLANILHA);
  await adm.page.click('.modal button.prim');
  await adm.page.waitForSelector('.servicos-fita', { timeout: 30000 });
  const dir = await entrar('diretoria');
  await dir.page.waitForSelector('.torre .celula'); // diretoria abre na Torre (só consulta)
  const obra = await entrar('obra');
  await tela(obra, '.servicos-fita');
  assert.notStrictEqual(await status(dir.page, 4, 193), 'Concluído');
  await lancar(obra.page, 'Portas', 193, 'Concluído');
  assert.ok(await esperar(async () => (await status(dir.page, 4, 193)) === 'Concluído'), 'diretoria viu ao vivo');
  // Diretoria: vê a Torre sem opção de lançar (sem "Marcar vários"; o apto abre só a situação) e a API recusa.
  assert.strictEqual(await dir.page.locator('button:has-text("Marcar vários")').count(), 0);
  await dir.page.click('.torre .celula[data-apto="194"]');
  await dir.page.waitForSelector('.modal .info-grade');
  assert.strictEqual(await dir.page.locator('.modal button:has-text("Salvar")').count(), 0);
  await dir.page.keyboard.press('Escape');
  const r = await dir.page.evaluate(() => PA.ui.ctx.dados.gravar([{ tipo: 'lanc', servico: 'portas', apto: 194, valor: { codigo: '1' } }]));
  assert.deepStrictEqual([r.ok, r.falhas[0].motivo], [false, 'permissao']);
  assert.deepStrictEqual(adm.erros.concat(dir.erros, obra.erros), []);
  for (const u of [adm, dir, obra]) await u.context.close();
});
test('sem internet: lançamento fica na fila e é enviado uma vez quando volta', { timeout: 120000 }, async () => {
  const obra = await entrar('obra');
  await tela(obra, '.servicos-fita');
  await obra.context.setOffline(true);
  await lancar(obra.page, 'Portas', 183, 'Concluído');
  assert.ok(await esperar(async () => (await obra.page.locator('[data-fila="1"]').count()) === 1), 'faixa da fila');
  assert.strictEqual(await status(obra.page, 4, 183), 'Concluído', 'tela responde na hora');
  await obra.page.close();
  await obra.context.setOffline(false);
  const p2 = await obra.context.newPage();
  await p2.goto(S.url + '/');
  assert.ok(await esperar(async () => (await S.su.collection('lancamentos').getFullList({ filter: 'servico="portas" && apto=183' })).length === 1, 15000), 'enviado ao voltar');
  assert.ok(await esperar(async () => (await p2.locator('[data-fila]').count()) === 0));
  await obra.context.close();
});
test('dois usuários ao mesmo tempo; desfazer conferido; acesso revogado pede login', { timeout: 120000 }, async () => {
  const a = await entrar('obra'); const b = await entrar('obra2');
  await tela(a, '.servicos-fita'); await tela(b, '.servicos-fita');
  await Promise.all([lancar(a.page, 'Louças', 174, 'Em andamento'), lancar(b.page, 'Louças', 164, 'Em andamento')]);
  assert.ok(await esperar(async () => (await S.su.collection('lancamentos').getFullList({ filter: 'servico="loucas" && (apto=174 || apto=164) && codigo="and"' })).length === 2));
  // Mesmo apto: A lança, B altera depois → desfazer de A é recusado.
  await lancar(a.page, 'Louças', 154, 'Em andamento');
  assert.ok(await esperar(async () => (await S.su.collection('lancamentos').getFullList({ filter: 'servico="loucas" && apto=154' })).length === 1));
  assert.ok(await esperar(async () => (await status(b.page, 5, 154)) === 'Em andamento'));
  await lancar(b.page, 'Louças', 154, 'Cancelado');
  assert.ok(await esperar(async () => (await S.su.collection('lancamentos').getFirstListItem('servico="loucas" && apto=154')).codigo === 'canc'));
  await a.page.click('.acoes-topo button:has-text("Desfazer")');
  await a.page.waitForSelector('.toast:has-text("Outra pessoa alterou")');
  assert.strictEqual((await S.su.collection('lancamentos').getFirstListItem('servico="loucas" && apto=154')).codigo, 'canc');
  const alts = await S.su.collection('alteracoes').getFullList({ filter: 'tabela="lancamentos"' });
  assert.ok(alts.filter(x => (x.depois || x.antes).apto === 154).length >= 2);
  // Acesso revogado: B desativado → próxima gravação pede login e fica na fila.
  await S.su.collection('users').update(S.usuarios.obra2.id, { ativo: false });
  await lancar(b.page, 'Louças', 144, 'Em andamento');
  await b.page.waitForSelector('.modal:has-text("Entre de novo")', { timeout: 10000 });
  assert.strictEqual(await b.page.evaluate(() => PA.ui.ctx.fila.pendentes()), 1);
  await S.su.collection('users').update(S.usuarios.obra2.id, { ativo: true });
  await a.context.close(); await b.context.close();
});
test('desfazer só mexe no que eu alterei (não recria o que outra pessoa apagou)', { timeout: 120000 }, async () => {
  const a = await entrar('obra'); const b = await entrar('obra2');
  await tela(a, '.servicos-fita'); await tela(b, '.servicos-fita');
  const uid = await b.page.evaluate(() => PA.ui.ctx.estado.pendencias[0].id);
  await lancar(a.page, 'Louças', 101, 'Em andamento');
  assert.ok(await esperar(async () => (await S.su.collection('lancamentos').getFullList({ filter: 'servico="loucas" && apto=101' })).length === 1));
  // B apaga uma pendência; A vê sumir ao vivo.
  await b.page.evaluate(id => PA.ui.aplicar(PA.acoes.pendencia.remover(PA.ui.ctx.estado, id)), uid);
  assert.ok(await esperar(async () => (await S.su.collection('pendencias').getFullList({ filter: `uid="${uid}"` })).length === 0));
  assert.ok(await esperar(async () => !(await a.page.evaluate(id => PA.ui.ctx.estado.pendencias.some(p => p.id === id), uid))));
  await a.page.click('.acoes-topo button:has-text("Desfazer")');
  assert.ok(await esperar(async () => (await S.su.collection('lancamentos').getFullList({ filter: 'servico="loucas" && apto=101' })).length === 0), 'meu lançamento desfeito');
  await new Promise(r => setTimeout(r, 1500));
  assert.strictEqual((await S.su.collection('pendencias').getFullList({ filter: `uid="${uid}"` })).length, 0, 'pendência apagada por B continua apagada');
  await a.context.close(); await b.context.close();
});
