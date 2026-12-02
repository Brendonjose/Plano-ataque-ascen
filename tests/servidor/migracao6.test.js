'use strict';
/* Migração 6: separa Metais de Louças no banco (uma vez, idempotente, com os mesmos ids do cliente). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const { carregarApp } = require('../helpers');
const PA = carregarApp();
const RAIZ = path.join(__dirname, '..', '..');
const BIN_DIR = path.join(RAIZ, 'node_modules', '.cache', 'pocketbase');
const BIN = path.join(BIN_DIR, 'pocketbase');

function bancoV3() {
  execFileSync('bash', [path.join(RAIZ, 'servidor', 'baixar-pocketbase.sh'), BIN_DIR]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-mig6-'));
  const mig = path.join(dir, 'mig'); fs.mkdirSync(mig);
  for (const f of fs.readdirSync(path.join(RAIZ, 'servidor', 'pb_migrations'))) if (!f.startsWith('1700000006')) fs.copyFileSync(path.join(RAIZ, 'servidor', 'pb_migrations', f), path.join(mig, f));
  const args = ['--dir', path.join(dir, 'pb_data'), '--migrationsDir', mig];
  execFileSync(BIN, ['migrate', 'up', ...args], { stdio: 'ignore' });
  const db = new DatabaseSync(path.join(dir, 'pb_data', 'data.db'));
  const ids = PA.dados.ids;
  const cron = { metaMacro: 46500, prumadas: {}, cicloRejunte: 1, servicos: { loucas: { prazo: 7, unid: 1, produtividade: 2, equipe: 3, empreiteira: 'Camargo' }, checklist: { prazo: 2, unid: 1, produtividade: 1, equipe: 1, empreiteira: 'Ascen' } } };
  const ins = db.prepare('INSERT INTO parametros (id, chave, valor) VALUES (?, ?, ?)');
  ins.run(ids.param('cronograma'), 'cronograma', JSON.stringify(cron));
  ins.run(ids.param('estrategia'), 'estrategia', JSON.stringify({ vendido: {}, escopo: { loucas: 'Todos' }, segueprioridade: { loucas: 'Não' }, rotulo: {} }));
  ins.run(ids.param('retratoBase'), 'retratoBase', JSON.stringify({ loucas: [11, 12] }));
  db.prepare('INSERT INTO equipes (id, chave, equipe) VALUES (?, ?, ?)').run(ids.equipe('loucas'), 'loucas', 3);
  const lanc = db.prepare('INSERT INTO lancamentos (id, servico, apto, codigo, data_real, obs, concluido_em) VALUES (?, ?, ?, ?, ?, ?, ?)');
  lanc.run(ids.lanc('loucas', 11), 'loucas', 11, '1', 46300, 'x', 46301);
  lanc.run(ids.lanc('loucas', 12), 'loucas', 12, 'and', 0, '', 0);
  lanc.run(ids.lanc('loucas', 13), 'loucas', 13, 'canc', 0, '', 0);
  lanc.run(ids.lanc('loucas', 14), 'loucas', 14, '1', 46310, '', 0);
  lanc.run(ids.lanc('metais', 14), 'metais', 14, 'and', 0, 'já lançado', 0); // não pode ser sobrescrito
  db.close();
  fs.copyFileSync(path.join(RAIZ, 'servidor', 'pb_migrations', '1700000006_metais_inicio.js'), path.join(mig, '1700000006_metais_inicio.js'));
  return { dir, args };
}

test('conversão no servidor e idempotência', () => {
  const { dir, args } = bancoV3();
  const saida = execFileSync(BIN, ['migrate', 'up', ...args], { stdio: 'pipe' }).toString();
  assert.match(saida, /Applied 1700000006_metais_inicio\.js/, saida);
  const db = new DatabaseSync(path.join(dir, 'pb_data', 'data.db'));
  const ids = PA.dados.ids;
  const met = db.prepare("SELECT id, apto, codigo, data_real, concluido_em FROM lancamentos WHERE servico = 'metais' ORDER BY apto").all().map(r => Object.assign({}, r));
  assert.deepStrictEqual(met, [
    { id: ids.lanc('metais', 11), apto: 11, codigo: '1', data_real: 46300, concluido_em: 46301 },
    { id: ids.lanc('metais', 13), apto: 13, codigo: 'canc', data_real: 0, concluido_em: 0 },
    { id: ids.lanc('metais', 14), apto: 14, codigo: 'and', data_real: 0, concluido_em: 0 }
  ]);
  const p = k => JSON.parse(db.prepare('SELECT valor FROM parametros WHERE chave = ?').get(k).valor);
  assert.deepStrictEqual(p('cronograma').servicos.metais, { prazo: 7, unid: 1, produtividade: 2, equipe: 3, empreiteira: 'Camargo' });
  assert.deepStrictEqual([p('estrategia').segueprioridade.metais, p('estrategia').escopo.metais, p('retratoBase').metais], ['Não', 'Todos', [11, 12]]);
  assert.deepStrictEqual(Object.assign({}, db.prepare("SELECT id, equipe FROM equipes WHERE chave = 'metais'").get()), { id: ids.equipe('metais'), equipe: 3 });
  assert.ok(db.prepare("SELECT 1 FROM pragma_table_info('lancamentos') WHERE name = 'data_inicio'").get());
  // Rodar a conversão de novo (como se fosse aplicada outra vez) não muda nada.
  const antes = JSON.stringify(db.prepare('SELECT * FROM lancamentos ORDER BY id').all());
  db.prepare("DELETE FROM _migrations WHERE file = '1700000006_metais_inicio.js'").run();
  db.close();
  execFileSync(BIN, ['migrate', 'up', ...args], { stdio: 'ignore' });
  const db2 = new DatabaseSync(path.join(dir, 'pb_data', 'data.db'));
  assert.strictEqual(JSON.stringify(db2.prepare('SELECT * FROM lancamentos ORDER BY id').all()), antes);
  db2.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
