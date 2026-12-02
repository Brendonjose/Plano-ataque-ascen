/// <reference path="../pb_data/types.d.ts" />
// Dez/2026: (1) data de início do serviço no apto; (2) Metais separado de Louças.
// A conversão roda uma vez e é idempotente: não sobrescreve nada que já exista para Metais.
migrate((app) => {
  const lanc = app.findCollectionByNameOrId('lancamentos');
  if (!lanc.fields.getByName('data_inicio')) { lanc.fields.add(new NumberField({ name: 'data_inicio', onlyInt: true })); app.save(lanc); }

  // Mesmos ids determinísticos do cliente (app/js/dados/diff.js).
  function hash(s) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
    return (h1.toString(36) + h2.toString(36)).padEnd(14, '0').slice(0, 14);
  }
  const pad15 = s => (s + '000000000000000').slice(0, 15);
  const idLanc = apto => pad15('l13' + String(apto).padStart(3, '0'));
  const cp = o => JSON.parse(JSON.stringify(o));
  const lerJson = r => JSON.parse(r.getString('valor') || 'null') || {};

  app.runInTransaction((tx) => {
    const params = tx.findCollectionByNameOrId('parametros');
    const achar = chave => { try { return tx.findFirstRecordByData('parametros', 'chave', chave); } catch (e) { return null; } };
    const rc = achar('cronograma');
    if (!rc) return; // banco ainda sem dados (a importação da planilha já cria Metais)
    const cron = lerJson(rc);
    if (!cron.servicos || cron.servicos.metais) return; // já convertido
    cron.servicos.metais = cp(cron.servicos.loucas || { prazo: 0, unid: 1, produtividade: 1, equipe: 1, empreiteira: '' });
    rc.set('valor', cron); tx.save(rc);
    const re = achar('estrategia');
    if (re) {
      const est = lerJson(re);
      for (const k of ['segueprioridade', 'escopo', 'rotulo']) if (est[k] && est[k].loucas !== undefined && est[k].metais === undefined) est[k].metais = cp(est[k].loucas);
      re.set('valor', est); tx.save(re);
    }
    const rr = achar('retratoBase');
    if (rr) { const rb = lerJson(rr); if (rb.loucas && !rb.metais) { rb.metais = cp(rb.loucas); rr.set('valor', rb); tx.save(rr); } }
    // Equipe de Metais = a de Louças.
    let eqL = null; try { eqL = tx.findFirstRecordByData('equipes', 'chave', 'loucas'); } catch (e) { /* sem equipe */ }
    let eqM = null; try { eqM = tx.findFirstRecordByData('equipes', 'chave', 'metais'); } catch (e) { /* não existe */ }
    if (eqL && !eqM) {
      const r = new Record(tx.findCollectionByNameOrId('equipes'));
      r.set('id', 'e' + hash('metais')); r.set('chave', 'metais'); r.set('equipe', eqL.get('equipe'));
      tx.save(r);
    }
    // Lançamentos: concluído e cancelado de Louças viram o mesmo em Metais.
    const colL = tx.findCollectionByNameOrId('lancamentos');
    const louças = tx.findRecordsByFilter('lancamentos', "servico = 'loucas'", '', 0, 0);
    for (const l of louças) {
      const c = String(l.get('codigo') || '').trim().toLowerCase();
      if (c !== '1' && c !== 'canc') continue;
      const apto = l.get('apto');
      let ja = null; try { ja = tx.findFirstRecordByFilter('lancamentos', "servico = 'metais' && apto = {:a}", { a: apto }); } catch (e) { /* não existe */ }
      if (ja) continue;
      const r = new Record(colL);
      r.set('id', idLanc(apto)); r.set('servico', 'metais'); r.set('apto', apto); r.set('codigo', l.get('codigo'));
      if (c === '1') { r.set('data_real', l.get('data_real')); r.set('concluido_em', l.get('concluido_em')); }
      tx.save(r);
    }
  });
}, (app) => {
  // Volta: só remove o campo novo. Metais fica no banco (a versão anterior ignora o serviço).
  try { const lanc = app.findCollectionByNameOrId('lancamentos'); lanc.fields.removeByName('data_inicio'); app.save(lanc); } catch (e) { /* já removido */ }
});
