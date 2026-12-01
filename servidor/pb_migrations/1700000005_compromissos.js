/// <reference path="../pb_data/types.d.ts" />
// Compromissos semanais com as empreiteiras + dia em que o lançamento foi marcado concluído. Só acrescenta.
migrate((app) => {
  const ATIVO = '@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.ativo = true';
  const EDITA = ATIVO + ' && (@request.auth.papel = "admin" || @request.auth.papel = "obra")';
  app.save(new Collection({
    type: 'base', name: 'compromissos',
    listRule: ATIVO, viewRule: ATIVO, createRule: EDITA, updateRule: EDITA, deleteRule: EDITA,
    fields: [
      { type: 'text', name: 'uid', required: true, max: 40 },
      { type: 'number', name: 'semana', required: true, onlyInt: true },
      { type: 'text', name: 'empreiteira', required: true, max: 120 },
      { type: 'text', name: 'servico', required: true, max: 40 },
      { type: 'number', name: 'apto', required: true, onlyInt: true },
      { type: 'number', name: 'data_relatorio', onlyInt: true },
      { type: 'number', name: 'data_combinada', onlyInt: true },
      { type: 'text', name: 'motivo', max: 80 },
      { type: 'text', name: 'obs', max: 500 },
      { type: 'text', name: 'origem', max: 40 },
      { type: 'text', name: 'atualizado_por', max: 32 },
      { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
      { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true }
    ],
    indexes: ['CREATE UNIQUE INDEX idx_comp_uid ON compromissos (uid)', 'CREATE UNIQUE INDEX idx_comp_chave ON compromissos (semana, empreiteira COLLATE NOCASE, servico, apto)']
  }));
  const lanc = app.findCollectionByNameOrId('lancamentos');
  lanc.fields.add(new NumberField({ name: 'concluido_em', onlyInt: true }));
  app.save(lanc);
}, (app) => {
  try { app.delete(app.findCollectionByNameOrId('compromissos')); } catch (e) { /* já removida */ }
  try { const lanc = app.findCollectionByNameOrId('lancamentos'); lanc.fields.removeByName('concluido_em'); app.save(lanc); } catch (e) { /* já removido */ }
});
