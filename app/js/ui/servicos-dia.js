/* Tela Serviços do dia — tudo o que precisa estar acontecendo num dia para cumprir as datas (combinadas ou do relatório). */
(function (root) {
  'use strict';
  const PA = root.PA;
  const { h, fmt, select, pillStatus } = PA.ui;
  function render(el, ctx) {
    const D = PA.datas, fer = new Set(ctx.estado.feriados || []);
    const f = ctx.ui.filtroDia || {};
    const fixa = ctx.usuario && ctx.usuario.papel === 'empreiteira' ? (ctx.usuario.empreiteira || '') : null;
    const dia = typeof f.dia === 'number' ? f.dia : (D.diaUtil(ctx.hoje, fer) ? ctx.hoje : D.workday(ctx.hoje, 1, fer));
    const set = (k, v) => { ctx.ui.filtroDia = Object.assign({}, f, { dia }, { [k]: v }); PA.ui.desenhar(); };
    const emp = fixa !== null ? fixa : (f.empreiteira || '');
    if (fixa === '') { el.appendChild(h('div.cartao', h('p.mudo', 'Seu usuário não tem empresa cadastrada. Peça ao administrador para preencher a empresa em Usuários.'))); return; }
    const R = PA.motor.servicosDoDia(ctx.estado, ctx.resultado, { dia, prumada: f.prumada || null, empreiteira: emp || null });
    const unicas = PA.motor.empreiteiras(ctx.estado, ctx.resultado.cron).unicas;
    el.appendChild(h('div.cartao', { style: { padding: '12px 16px', marginBottom: '14px' } }, h('div.linha', { style: { alignItems: 'flex-end' } },
      h('div.campo', h('span', 'Dia'), h('div.linha', { style: { gap: '6px', flexWrap: 'nowrap' } },
        h('button.btn.peq', { title: 'Dia útil anterior', onclick: () => set('dia', D.workday(dia, -1, fer)) }, '◀'),
        h('input', { type: 'date', value: D.paraISO(dia), onchange: ev => ev.target.value && set('dia', D.deISO(ev.target.value)) }),
        h('button.btn.peq', { title: 'Próximo dia útil', onclick: () => set('dia', D.workday(dia, 1, fer)) }, '▶'),
        typeof f.dia === 'number' ? h('button.btn.peq', { onclick: () => set('dia', null) }, 'Hoje') : null)),
      h('label.campo', 'Prumada', select([['', '(Todas)'], 'Final 1', 'Final 2', 'Final 3', 'Final 4', 'Finais 1-2', 'Finais 3-4'], f.prumada || '', v => set('prumada', v || null))),
      h('label.campo', 'Empreiteira', fixa !== null ? h('b', fixa || '—') : select([['', '(Todas)'], ...unicas.map(u => [u, u.trim()])], emp, v => set('empreiteira', v || null))))));
    const t = R.totais;
    const k = (cls, r, v, s) => h('div.kpi.' + cls, h('div.r', r), h('div.v', v), h('div.s', s || ''));
    el.appendChild(h('div.kpis', { style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: '14px' } },
      k('navy.dia-deveriam', 'Deveriam estar em execução', t.deveriam, fmt.data(dia)), k('and', 'Em execução', t.emExecucao, t.deveriam ? fmt.pct(t.emExecucao / t.deveriam, 0) + ' do necessário' : ''),
      k('lib', 'Liberados e parados', t.paradosLiberados, 'podiam estar sendo feitos'), k('blq', 'Bloqueados', t.bloqueados, 'aguardam serviço anterior'), k('late', 'Atrasados', t.atrasados, 'data a cumprir já passou')));
    if (!R.porServico.length) {
      el.appendChild(h('div.cartao', h('p.mudo', 'Nenhum serviço precisa estar em execução neste dia com os filtros escolhidos.')));
      return;
    }
    el.appendChild(h('p.mudo.peq', { style: { margin: '0 0 10px' } }, 'Deveria estar em execução: o apto está a até um ciclo (tempo de um apto) da data a cumprir — a combinada na reunião (marca "combinado") ou, sem compromisso, a do relatório.'));
    for (const s of R.porServico) {
      el.appendChild(h('div.cartao.servico-dia', { 'data-servico': s.servicoId, style: { marginBottom: '14px' } },
        h('h2', s.nome, h('small', `deveriam: ${s.deveriam} · em execução: ${s.emExecucao} · liberados e parados: ${s.paradosLiberados} · bloqueados: ${s.bloqueados} · atrasados: ${s.atrasados}`)),
        h('div.tabela-wrap', h('table.tab', h('thead', h('tr', ['Apto', 'Final', 'Situação', 'Empreiteira', 'Data a cumprir', 'Início', 'Pend.'].map(x => h('th', x)))),
          h('tbody', s.itens.map(i => h('tr', { 'data-apto': i.apto, style: { cursor: 'pointer' }, onclick: () => PA.ui.abrirLancamento(ctx, s.servicoId, [i.apto]) },
            h('td', h('b', i.apto)), h('td', i.final), h('td', pillStatus({ status: i.status, atrasado: i.atrasado ? 1 : 0 })),
            h('td', i.empreiteira), h('td', h('b', fmt.data(i.dataCumprir)), i.combinado ? h('span.pill.lib.peq', { style: { marginLeft: '6px' } }, 'combinado') : null),
            h('td', fmt.dataOu(i.dataInicio)), h('td', i.pendencias ? '⚠ ' + i.pendencias : ''))))))));
    }
  }
  PA.ui.registrarTela('servicos-dia', { titulo: 'Serviços do dia', menu: 'Serviços do dia', icone: 'cronograma', render });
})(typeof globalThis !== 'undefined' ? globalThis : this);
