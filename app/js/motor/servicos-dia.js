/* Motor — Serviços do dia: o que precisa estar acontecendo num dia para cumprir as datas (combinadas ou do relatório). */
(function (root) {
  'use strict';
  const PA = root.PA = root.PA || {};
  PA.motor = PA.motor || {};
  const isNum = v => typeof v === 'number' && isFinite(v);
  const low = s => String(s || '').trim().toLowerCase();

  /** Compromisso mais recente por serviço/apto (de qualquer empreiteira). */
  function indiceCompromissos(estado) {
    const ix = {};
    for (const c of estado.compromissos || []) {
      const k = c.servicoId + '|' + c.apto;
      if (!ix[k] || c.semana > ix[k].semana) ix[k] = c;
    }
    return ix;
  }

  function servicosDoDia(estado, res, f) {
    f = f || {};
    const M = PA.modelo, D = PA.datas;
    const dia = isNum(f.dia) ? f.dia : res.hoje;
    const fer = new Set(estado.feriados || []);
    const comb = indiceCompromissos(estado);
    const pend = (res.pendencias && res.pendencias.abertasPorApto) || {};
    const naPrumada = it => !f.prumada || f.prumada === 'Final ' + it.final || f.prumada === it.grupo;
    const daEmp = it => !f.empreiteira || (PA.motor.daEmpreiteira ? PA.motor.daEmpreiteira(estado, it, low(f.empreiteira)) : low(it.empreiteira) === low(f.empreiteira));
    const porServico = [];
    for (const s of M.FLUXO) {
      const L = res.cron.porOrdem[s.ordem];
      const ciclo = Math.max(1, Math.ceil(((L && L.ciclo) || 0) - 1e-9));
      const itens = [];
      for (const it of res.itens) {
        if (it.ordem !== s.ordem || it.status === 'Concluído' || it.status === 'Cancelado' || !naPrumada(it) || !daEmp(it)) continue;
        const c = comb[s.id + '|' + it.apto];
        const dataCumprir = c ? c.dataCombinada : it.dataNecessaria;
        if (!isNum(dataCumprir)) continue;
        const atrasado = dia > dataCumprir;
        if (!atrasado && dia < D.workday(dataCumprir, -ciclo, fer)) continue;
        const l = (estado.lancamentos[s.id] || {})[it.apto] || {};
        itens.push({ apto: it.apto, final: it.final, pav: it.pav, status: it.status, empreiteira: it.empreiteira, dataCumprir, combinado: !!c,
          dataInicio: isNum(l.dataInicio) ? l.dataInicio : null, atrasado, pendencias: pend[it.apto] || 0 });
      }
      if (!itens.length) continue;
      itens.sort((a, b) => b.atrasado - a.atrasado || a.dataCumprir - b.dataCumprir || a.apto - b.apto);
      const conta = fn => itens.filter(fn).length;
      porServico.push({ servicoId: s.id, nome: s.nome, itens, deveriam: itens.length, emExecucao: conta(i => i.status === 'Em andamento'),
        paradosLiberados: conta(i => i.status === 'Não iniciado'), bloqueados: conta(i => i.status === 'Bloqueado'), atrasados: conta(i => i.atrasado) });
    }
    const soma = k => porServico.reduce((a, s) => a + s[k], 0);
    return { dia, porServico, totais: { deveriam: soma('deveriam'), emExecucao: soma('emExecucao'), paradosLiberados: soma('paradosLiberados'), bloqueados: soma('bloqueados'), atrasados: soma('atrasados') } };
  }
  PA.motor.servicosDoDia = servicosDoDia;
})(typeof globalThis !== 'undefined' ? globalThis : this);
