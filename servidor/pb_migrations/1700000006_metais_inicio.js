/// <reference path="../pb_data/types.d.ts" />
// Data de início do serviço no apto (lançamentos). Só acrescenta.
migrate((app) => {
  const lanc = app.findCollectionByNameOrId('lancamentos');
  if (!lanc.fields.getByName('data_inicio')) { lanc.fields.add(new NumberField({ name: 'data_inicio', onlyInt: true })); app.save(lanc); }
}, (app) => {
  try { const lanc = app.findCollectionByNameOrId('lancamentos'); lanc.fields.removeByName('data_inicio'); app.save(lanc); } catch (e) { /* já removido */ }
});
