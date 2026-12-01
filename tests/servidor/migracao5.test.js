'use strict';
/* A migração 5 só acrescenta: lançamentos da v3 continuam iguais e ganham concluido_em = 0. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const RAIZ = path.join(__dirname, '..', '..');
const BIN_DIR = path.join(RAIZ, 'node_modules', '.cache', 'pocketbase');
const BIN = path.join(BIN_DIR, 'pocketbase');

test('migração 5 sobre um banco da v3 não altera os lançamentos', () => {
  execFileSync('bash', [path.join(RAIZ, 'servidor', 'baixar-pocketbase.sh'), BIN_DIR]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-mig5-'));
  const mig = path.join(dir, 'mig');
  fs.mkdirSync(mig);
  for (const f of fs.readdirSync(path.join(RAIZ, 'servidor', 'pb_migrations'))) if (!f.startsWith('1700000005')) fs.copyFileSync(path.join(RAIZ, 'servidor', 'pb_migrations', f), path.join(mig, f));
  const args = m => ['--dir', path.join(dir, 'pb_data'), '--migrationsDir', m];
  execFileSync(BIN, ['migrate', 'up', ...args(mig)], { stdio: 'ignore' });
  let db = new DatabaseSync(path.join(dir, 'pb_data', 'data.db'));
  db.prepare("INSERT INTO lancamentos (id, servico, apto, codigo, data_real, obs) VALUES ('l00000000000001', 'portas', 193, '1', 46300, 'v3')").run();
  db.close();
  fs.copyFileSync(path.join(RAIZ, 'servidor', 'pb_migrations', '1700000005_compromissos.js'), path.join(mig, '1700000005_compromissos.js'));
  const saida = execFileSync(BIN, ['migrate', 'up', ...args(mig)]).toString();
  assert.match(saida, /Applied 1700000005_compromissos\.js/);
  db = new DatabaseSync(path.join(dir, 'pb_data', 'data.db'));
  const r = db.prepare("SELECT servico, apto, codigo, data_real, obs, concluido_em FROM lancamentos WHERE id = 'l00000000000001'").get();
  assert.deepStrictEqual(Object.assign({}, r), { servico: 'portas', apto: 193, codigo: '1', data_real: 46300, obs: 'v3', concluido_em: 0 });
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='compromissos'").get());
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
