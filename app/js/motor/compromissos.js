/* Motor — compromissos semanais: o que foi combinado com cada empreiteira e se foi cumprido na data. */
(function (root) {
  'use strict';
  const PA = root.PA = root.PA || {};
  PA.motor = PA.motor || {};
  const isNum = v => typeof v === 'number' && isFinite(v);
  const low = s => String(s || '').trim().toLowerCase();
  const D = () => PA.datas;

  const MOTIVOS_PADRAO = ['Falta de mão de obra', 'Serviço anterior não liberado', 'Falta de material', 'Retrabalho', 'Projeto / definição',
    'Chuva / condições', 'Interferência de outra equipe', 'Cliente / unidade vendida', 'Outros'];
  function motivos(estado) { return estado && estado.motivosCompromisso && estado.motivosCompromisso.length ? estado.motivosCompromisso : MOTIVOS_PADRAO; }

  /** Segunda-feira da semana do dia (semana = segunda a domingo). */
  function semanaDe(n) { const w = D().diaSemana(n); return n - (w === 0 ? 6 : w - 1); }
  /** Último dia útil da semana (sexta, ou antes se houver feriado). */
  function fimSemana(semana, fer) { let n = semana + 6; while (n > semana && !D().diaUtil(n, fer)) n--; return n; }

  /** Data de conclusão do apto no serviço: data real > dia em que foi lançado concluído > sem data. */
  function dataConclusao(estado, c, fer) {
    const l = (estado.lancamentos[c.servicoId] || {})[c.apto] || {};
    const real = isNum(l.dataReal) ? l.dataReal : null, em = isNum(l.concluidoEm) ? l.concluidoEm : null;
    const lancadoComAtraso = real !== null && em !== null && real < em && D().networkdays(real, em, fer) - 1 > 2;
    if (real !== null) return { data: real, fonte: 'real', lancadoComAtraso };
    if (em !== null) return { data: em, fonte: 'concluidoEm', lancadoComAtraso: false };
    return { data: null, fonte: 'sem', lancadoComAtraso: false };
  }

  function situacao(estado, res, c) {
    const fer = new Set(estado.feriados || []);
    const it = res.itens.find(i => i.servicoId === c.servicoId && i.apto === c.apto);
    const status = it ? it.status : 'Cancelado';
    const sucessor = (estado.compromissos || []).some(x => x.origem && x.origem === c.uid);
    const out = { codigo: 'aberto', diasAtraso: 0, concluidoEm: null, fonte: null, lancadoComAtraso: false, semMotivo: false };
    const vencido = res.hoje > c.dataCombinada;
    if (status === 'Cancelado') out.codigo = 'cancelado';
    else if (sucessor && (vencido || status === 'Concluído')) {
      out.codigo = 'adiante'; // foi passado para outra semana: na semana original fica como não cumprido
      if (status === 'Concluído') { const dc = dataConclusao(estado, c, fer); Object.assign(out, { concluidoEm: dc.data, fonte: dc.fonte, lancadoComAtraso: dc.lancadoComAtraso }); }
    } else if (status === 'Concluído') {
      const dc = dataConclusao(estado, c, fer);
      Object.assign(out, { concluidoEm: dc.data, fonte: dc.fonte, lancadoComAtraso: dc.lancadoComAtraso });
      const atraso = dc.data !== null && dc.data > c.dataCombinada ? Math.max(0, D().networkdays(c.dataCombinada, dc.data, fer) - 1) : 0;
      if (atraso > 0) { out.codigo = 'atraso'; out.diasAtraso = atraso; }
      else out.codigo = 'prazo';
    } else if (vencido) out.codigo = 'nao';
    out.semMotivo = ['nao', 'adiante', 'atraso'].includes(out.codigo) && !c.motivo;
    return out;
  }

  /** Itens filtrados com a situação de cada um, e os números de aderência. */
  function resumo(estado, res, f) {
    f = f || {};
    const itens = (estado.compromissos || []).filter(c => (!isNum(f.semana) || c.semana === f.semana) && (!f.empreiteira || low(c.empreiteira) === low(f.empreiteira)) &&
      (!isNum(f.de) || c.semana >= f.de) && (!isNum(f.ate) || c.semana <= f.ate))
      .map(c => Object.assign({}, c, { sit: situacao(estado, res, c) }))
      .sort((a, b) => a.semana - b.semana || a.dataCombinada - b.dataCombinada || a.servicoId.localeCompare(b.servicoId) || a.apto - b.apto);
    const conta = lista => {
      const n = { total: lista.length, prazo: 0, atraso: 0, nao: 0, aberto: 0, adiante: 0, cancelado: 0 };
      lista.forEach(i => { n[i.sit.codigo]++; });
      const vencidos = n.prazo + n.atraso + n.nao + n.adiante;
      n.aderencia = vencidos ? n.prazo / vencidos : null;
      const at = lista.filter(i => i.sit.codigo === 'atraso');
      n.atrasoMedio = at.length ? at.reduce((s, i) => s + i.sit.diasAtraso, 0) / at.length : null;
      return n;
    };
    const out = Object.assign({ itens }, conta(itens));
    const mot = {};
    itens.forEach(i => { if (i.motivo && ['nao', 'adiante', 'atraso'].includes(i.sit.codigo)) mot[i.motivo] = (mot[i.motivo] || 0) + 1; });
    out.porMotivo = Object.keys(mot).map(m => ({ motivo: m, n: mot[m] })).sort((a, b) => b.n - a.n || a.motivo.localeCompare(b.motivo));
    const semanas = [...new Set(itens.map(i => i.semana))].sort((a, b) => a - b);
    out.porSemana = semanas.map(s => { const n = conta(itens.filter(i => i.semana === s)); return { semana: s, aderencia: n.aderencia, n: n.total }; });
    const emps = {};
    itens.forEach(i => { const k = low(i.empreiteira); (emps[k] = emps[k] || { empreiteira: i.empreiteira.trim(), lista: [] }).lista.push(i); });
    out.porEmpreiteira = Object.values(emps).map(e => {
      const semanasE = {};
      [...new Set(e.lista.map(i => i.semana))].forEach(s => { semanasE[s] = conta(e.lista.filter(i => i.semana === s)).aderencia; });
      return { empreiteira: e.empreiteira, semanas: semanasE, aderencia: conta(e.lista).aderencia };
    }).sort((a, b) => a.empreiteira.localeCompare(b.empreiteira));
    return out;
  }

  /** Lista sugerida para a reunião: itens do relatório da empreiteira com data até o fim da semana (inclui atrasados). */
  function sugerir(estado, res, empreiteira, semana) {
    const fer = new Set(estado.feriados || []);
    const fim = fimSemana(semana, fer);
    const rel = PA.motor.relatorio(estado, res, { empreiteira });
    const out = [];
    for (const l of rel.linhas) {
      if (l.situacao === 'Executado') continue;
      const servicoId = PA.modelo.POR_ORDEM[l.ordem].id;
      const bloqueado = l.situacao === 'Bloqueado';
      const dr = isNum(l.dataNecessaria) ? l.dataNecessaria : null;
      if (dr !== null && dr > fim) continue;
      if (dr === null && !bloqueado) continue;
      const dataCombinada = dr === null || dr < semana ? fim : dr;
      out.push({ servicoId, apto: l.apto, servico: l.servico, dataRelatorio: dr, dataCombinada, marcado: !bloqueado && dr !== null, bloqueado });
    }
    return out;
  }

  PA.motor.compromissos = { semanaDe, fimSemana, dataConclusao, situacao, resumo, sugerir };
  PA.modelo = PA.modelo || {};
  PA.modelo.motivosCompromisso = { padrao: MOTIVOS_PADRAO, de: motivos };
})(typeof globalThis !== 'undefined' ? globalThis : this);
