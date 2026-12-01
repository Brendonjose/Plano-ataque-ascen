/* Tela Compromissos — lista combinada na reunião semanal com cada empreiteira e a aderência às datas. */
(function (root) {
  'use strict';
  const PA = root.PA;
  const { h, fmt, select, modal, toast } = PA.ui;
  const M = PA.modelo;
  const SIT = {
    prazo: ['ok', 'No prazo'], atraso: ['and', 'Com atraso'], nao: ['late', 'Não cumprido'],
    aberto: ['lib', 'Ainda no prazo'], adiante: ['late', 'Não cumprido · passado adiante'], cancelado: ['canc', 'Fora do escopo']
  };
  const pctOu = v => (v === null || v === undefined ? '—' : fmt.pct(v, 0));
  const classeAd = v => (v === null || v === undefined ? '' : v >= 0.8 ? '.ad-bom' : v >= 0.6 ? '.ad-medio' : '.ad-ruim');
  const nomeServ = id => (M.POR_ID[id] ? M.POR_ID[id].nome : id);

  function empreiteiras(ctx) {
    const u = PA.motor.empreiteiras(ctx.estado, ctx.resultado.cron).unicas.map(x => x.trim()).filter(Boolean);
    const dosItens = (ctx.estado.compromissos || []).map(c => c.empreiteira);
    const vistas = new Set(); const out = [];
    for (const n of u.concat(dosItens)) { const k = n.toLowerCase(); if (!vistas.has(k)) { vistas.add(k); out.push(n); } }
    return out;
  }

  function montarLista(ctx, emp, semana) {
    const C = PA.motor.compromissos, res = ctx.resultado, hoje = ctx.hoje;
    const atuais = (ctx.estado.compromissos || []).filter(c => c.semana === semana && c.empreiteira.toLowerCase() === emp.toLowerCase());
    const chave = (s, a) => s + '|' + a;
    const linhas = {};
    for (const s of C.sugerir(ctx.estado, res, emp, semana)) linhas[chave(s.servicoId, s.apto)] = Object.assign({}, s, { salvo: null });
    for (const c of atuais) {
      const k = chave(c.servicoId, c.apto);
      linhas[k] = Object.assign({ servicoId: c.servicoId, apto: c.apto, bloqueado: false }, linhas[k] || {}, { dataRelatorio: c.dataRelatorio, dataCombinada: c.dataCombinada, marcado: true, salvo: c });
    }
    const lista = Object.values(linhas).sort((a, b) => (a.dataCombinada || 0) - (b.dataCombinada || 0) || a.apto - b.apto);
    const controles = lista.map(l => {
      const travado = !!(l.salvo && hoje > l.salvo.dataCombinada);
      const cb = h('input', { type: 'checkbox', checked: l.marcado, disabled: travado });
      const di = h('input', { type: 'date', value: PA.datas.paraISO(l.dataCombinada), min: PA.datas.paraISO(hoje), disabled: travado });
      const linha = h('div.item-comp.linha', { style: { flexWrap: 'nowrap', gap: '10px', padding: '6px 0', borderBottom: '1px solid var(--line)' } },
        cb, h('div', { style: { flex: 1, minWidth: 0 } }, h('b', nomeServ(l.servicoId) + ' · apto ' + l.apto),
          h('div.mudo.peq', 'Relatório: ' + fmt.dataOu(l.dataRelatorio, 'sem data') + (l.bloqueado ? ' · aguarda serviço anterior' : '') + (travado ? ' · vencido: use "Passar para a próxima semana"' : ''))),
        h('label.campo.peq', 'Combinada', di));
      return { l, cb, di, linha };
    });
    const m = modal(`Lista da semana ${fmt.data(semana)} · ${emp}`, [
      h('p.mudo.peq', { style: { margin: 0 } }, 'Sugestão pelas datas do relatório (até o fim da semana, incluindo atrasados). Desmarque o que não foi combinado e ajuste as datas.'),
      controles.length ? h('div', controles.map(c => c.linha)) : h('p.mudo', 'Nenhum item desta empreiteira com data até o fim da semana.'),
      h('div.linha', h('button.btn.prim', { onclick: () => {
        const itens = controles.filter(c => c.cb.checked).map(c => ({ servicoId: c.l.servicoId, apto: c.l.apto, dataRelatorio: c.l.dataRelatorio,
          dataCombinada: c.di.value ? PA.datas.deISO(c.di.value) : c.l.dataCombinada }));
        const dados = { semana, empreiteira: emp, itens };
        const rec = PA.acoes.compromisso.salvarLista.recusados(ctx.estado, dados, hoje);
        if (rec) { toast(`${rec} item(ns) com data combinada já passada. Corrija a data (a partir de ${fmt.data(hoje)}) ou desmarque.`); return; }
        m.fechar();
        PA.ui.aplicar(PA.acoes.compromisso.salvarLista(ctx.estado, dados, hoje), { msg: `Lista salva: ${itens.length} compromisso(s)` });
      } }, 'Salvar lista'))], null, { largo: true });
  }

  function passarAdiante(ctx, c) {
    const C = PA.motor.compromissos, fer = new Set(ctx.estado.feriados || []);
    const di = h('input', { type: 'date', min: PA.datas.paraISO(C.semanaDe(c.semana) + 7), value: PA.datas.paraISO(C.fimSemana(C.semanaDe(ctx.hoje) + 7, fer)) });
    const m = modal(`Apto ${c.apto} · ${nomeServ(c.servicoId)}`, [
      h('p.peq', 'O item continua como não cumprido na semana original e entra na semana da nova data.'),
      h('label.campo', 'Nova data combinada', di),
      h('button.btn.prim', { onclick: () => {
        if (!di.value) { toast('Informe a data.'); return; }
        const novo = PA.acoes.compromisso.passarAdiante(ctx.estado, c.uid, PA.datas.deISO(di.value), ctx.hoje);
        if (novo === ctx.estado) { toast('Não foi possível: escolha uma data numa semana seguinte, onde este apto ainda não tenha compromisso.'); return; }
        m.fechar();
        PA.ui.aplicar(novo, { msg: 'Passado para ' + fmt.data(PA.datas.deISO(di.value)) });
      } }, 'Passar adiante')]);
  }

  function render(el, ctx) {
    const C = PA.motor.compromissos;
    const pode = PA.ui.pode('lancar');
    const fixa = ctx.usuario && ctx.usuario.papel === 'empreiteira' ? (ctx.usuario.empreiteira || '') : null;
    const lista = empreiteiras(ctx);
    const emp = fixa !== null ? fixa : (ctx.ui.compEmp && lista.some(x => x.toLowerCase() === ctx.ui.compEmp.toLowerCase()) ? ctx.ui.compEmp : lista[0] || '');
    const semana = typeof ctx.ui.compSemana === 'number' ? ctx.ui.compSemana : C.semanaDe(ctx.hoje);
    const irSemana = d => { ctx.ui.compSemana = semana + d; PA.ui.desenhar(); };
    const R = C.resumo(ctx.estado, ctx.resultado, { semana, empreiteira: emp });
    const motivos = M.motivosCompromisso.de(ctx.estado);

    el.appendChild(h('div.cartao', { style: { padding: '12px 16px', marginBottom: '14px' } }, h('div.linha', { style: { alignItems: 'flex-end' } },
      h('label.campo', 'Empreiteira', fixa !== null ? h('b', fixa || '—') : select(lista.map(n => [n, n]), emp, v => { ctx.ui.compEmp = v; PA.ui.desenhar(); })),
      h('div.campo', h('span', 'Semana'), h('div.linha', { style: { gap: '6px', flexWrap: 'nowrap' } },
        h('button.btn.peq', { title: 'Semana anterior', onclick: () => irSemana(-7) }, '◀'),
        h('b', { style: { whiteSpace: 'nowrap' } }, fmt.data(semana) + ' a ' + fmt.data(semana + 6)),
        h('button.btn.peq', { title: 'Próxima semana', onclick: () => irSemana(7) }, '▶'))),
      pode && emp ? h('button.btn.prim', { style: { marginLeft: 'auto' }, onclick: () => montarLista(ctx, emp, semana) }, 'Montar lista') : null)));

    const k = (cls, r, v, s) => h('div.kpi.' + cls, h('div.r', r), h('div.v', v), h('div.s', s || ''));
    el.appendChild(h('div.kpis', { style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: '14px' } },
      k('teal.aderencia', 'Aderência da semana', pctOu(R.aderencia), 'cumpridos no prazo ÷ vencidos'),
      k('ok', 'No prazo', R.prazo), k('and', 'Com atraso', R.atraso), k('late', 'Não cumpridos', R.nao + R.adiante),
      k('blq', 'Ainda no prazo', R.aberto), k('blq', 'Atraso médio', R.atrasoMedio === null ? '—' : fmt.num(R.atrasoMedio) + ' d', 'dias úteis')));

    const linhaItem = c => {
      const [cls, rot] = SIT[c.sit.codigo];
      const justifica = ['nao', 'atraso', 'adiante'].includes(c.sit.codigo);
      const conc = c.sit.concluidoEm !== null ? fmt.data(c.sit.concluidoEm) : (c.sit.codigo === 'prazo' && c.sit.fonte === 'sem' ? 'data não registrada' : '—');
      const motivoEl = justifica && pode
        ? select([['', 'Motivo…'], ...motivos.concat(c.motivo && !motivos.includes(c.motivo) ? [c.motivo] : []).map(x => [x, x])], c.motivo || '', v => PA.ui.aplicar(PA.acoes.compromisso.justificar(ctx.estado, c.uid, v, c.obs), { msg: 'Motivo registrado' }))
        : (c.motivo || (c.sit.semMotivo ? h('span.pill.late', 'sem justificativa') : '—'));
      const obsEl = justifica && pode ? h('input', { value: c.obs || '', maxlength: 500, placeholder: 'observação', onchange: ev => PA.ui.aplicar(PA.acoes.compromisso.justificar(ctx.estado, c.uid, c.motivo, ev.target.value), { msg: 'Observação registrada' }) }) : (c.obs || '');
      return h('tr', { 'data-apto': c.apto },
        h('td', nomeServ(c.servicoId)), h('td', h('b', c.apto)), h('td', fmt.dataOu(c.dataRelatorio)), h('td', fmt.data(c.dataCombinada)),
        h('td', h('span.pill.' + cls, rot), c.sit.lancadoComAtraso ? h('div.peq', { style: { color: 'var(--and)' } }, 'lançado com atraso') : null),
        h('td', conc), h('td', c.sit.diasAtraso ? c.sit.diasAtraso + ' d' : ''), h('td', motivoEl), h('td', obsEl),
        h('td', pode && c.sit.codigo === 'nao' ? h('button.btn.peq', { onclick: () => passarAdiante(ctx, c) }, '→ próxima semana') : null));
    };
    el.appendChild(h('div.cartao', h('h2', 'Compromissos da semana', h('small', R.total + ' item(ns)' + (pode ? ' · justifique os não cumpridos' : ''))),
      R.itens.length ? h('div.tabela-wrap', h('table.tab.compromissos',
        h('thead', h('tr', ['Serviço', 'Apto', 'Relatório', 'Combinada', 'Situação', 'Concluído em', 'Atraso', 'Motivo', 'Observação', ''].map(t => h('th', t)))),
        h('tbody', R.itens.map(linhaItem))))
        : h('p.mudo', pode ? 'Nenhum compromisso nesta semana. Use "Montar lista" na reunião com a empreiteira.' : 'Nenhum compromisso nesta semana.')));

    // ---- Aderência geral (últimas 8 semanas) ----
    const de = C.semanaDe(ctx.hoje) - 7 * 7;
    const G = C.resumo(ctx.estado, ctx.resultado, { de, ate: C.semanaDe(ctx.hoje), empreiteira: fixa || undefined });
    const semanas = []; for (let s = de; s <= C.semanaDe(ctx.hoje); s += 7) semanas.push(s);
    const tabela = h('div.tabela-wrap', h('table.tab.aderencia',
      h('thead', h('tr', h('th', 'Empreiteira'), semanas.map(s => h('th', PA.datas.fmtCurto(s))), h('th', 'Período'))),
      h('tbody', G.porEmpreiteira.length ? G.porEmpreiteira.map(e => h('tr', h('td', h('b', e.empreiteira)),
        semanas.map(s => h('td' + classeAd(e.semanas[s]), pctOu(e.semanas[s]))), h('td' + classeAd(e.aderencia), h('b', pctOu(e.aderencia)))))
        : h('tr', h('td', { colspan: semanas.length + 2 }, h('span.mudo', 'Sem compromissos nas últimas semanas.'))))));
    const cv = h('canvas');
    const maxM = Math.max(1, ...G.porMotivo.map(x => x.n));
    const ranking = h('div.ranking-barras.pilha', { style: { gap: '8px' } }, G.porMotivo.length ? G.porMotivo.map((x, i) => h('div', { style: { display: 'grid', gridTemplateColumns: '24px minmax(0, 200px) minmax(0, 1fr) 40px', gap: '8px', alignItems: 'center' } },
      h('b.mudo', (i + 1) + 'º'), h('b', x.motivo), h('span.barra', { style: { height: '10px' } }, h('i', { style: { width: (x.n / maxM * 100).toFixed(1) + '%', background: 'var(--late)' } })), h('span.peq', String(x.n))))
      : h('p.mudo', 'Nenhum motivo registrado no período.'));
    el.appendChild(h('div.cartao', { style: { marginTop: '14px' } }, h('h2', 'Aderência por empreiteira', h('small', 'últimas 8 semanas · ≥ 80% verde · 60–79% âmbar · < 60% vermelho')), tabela));
    el.appendChild(h('div.grade-cartoes.g2', { style: { marginTop: '14px' } },
      h('div.cartao', h('h2', 'Evolução da aderência', h('small', fixa !== null ? fixa : 'todas as empreiteiras')), h('div', { style: { height: '220px' } }, cv)),
      h('div.cartao', h('h2', 'Por que não cumpriram', h('small', 'motivos no período')), ranking)));
    PA.ui.graficos.limpar();
    const serie = G.porSemana.filter(s => s.aderencia !== null);
    if (serie.length) requestAnimationFrame(() => PA.ui.graficos.aderencia(cv, serie));
  }
  PA.ui.registrarTela('compromissos', { titulo: 'Compromissos semanais', menu: 'Compromissos', icone: 'check', render });
})(typeof globalThis !== 'undefined' ? globalThis : this);
