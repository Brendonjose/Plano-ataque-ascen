/* Ações sobre o estado (imutáveis): lançar, desfazer, backup, pendências, histórico. */
(function (root) {
  'use strict';
  const PA = root.PA = root.PA || {};
  const MAX_DESFAZER = 20;
  const clone = o => JSON.parse(JSON.stringify(o));

  /** Aplica uma mudança guardando o estado anterior para desfazer. */
  function alterar(estado, rotulo, fn) {
    const antes = clone(estado);
    delete antes.meta.pilhaDesfazer;
    const novo = clone(estado);
    fn(novo);
    // Nada mudou: não cria passo de desfazer.
    const semPilha = o => { const c = Object.assign({}, o, { meta: Object.assign({}, o.meta, { pilhaDesfazer: [] }) }); return JSON.stringify(c); };
    if (semPilha(novo) === semPilha(estado)) return estado;
    const pilha = (estado.meta.pilhaDesfazer || []).concat([{ rotulo, estado: antes, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7) }]);
    novo.meta.pilhaDesfazer = pilha.slice(-MAX_DESFAZER);
    return novo;
  }
  function desfazer(estado) {
    const pilha = (estado.meta.pilhaDesfazer || []).slice();
    if (!pilha.length) return estado;
    const ult = pilha.pop();
    const volta = clone(ult.estado);
    volta.meta.pilhaDesfazer = pilha;
    return volta;
  }
  function ultimoRotulo(estado) { const p = estado.meta.pilhaDesfazer || []; return p.length ? p[p.length - 1].rotulo : null; }

  /** Código que conclui o serviço (mesma regra do motor de status). */
  function codigoConcluido(servicoId, c) {
    c = PA.modelo.norm(c);
    if (servicoId === 'piso') return c === '1' || c === '2';
    if (servicoId === 'rejunte') return c === '1' || c === '4';
    return c === '1';
  }
  /** Anota o dia (real) em que o apto foi marcado concluído; preserva se já estava; apaga se deixou de estar. */
  function marcarConclusao(servicoId, l, anterior) {
    if (!codigoConcluido(servicoId, l.codigo)) { delete l.concluidoEm; return; }
    const jaConcluido = anterior && codigoConcluido(servicoId, anterior.codigo);
    if (!jaConcluido) l.concluidoEm = PA.datas.hojeSerial();
    else if (typeof anterior.concluidoEm === 'number') l.concluidoEm = anterior.concluidoEm;
    else delete l.concluidoEm; // concluído antes desta versão: não inventa a data
  }
  const num = v => typeof v === 'number' && isFinite(v);
  /** Regras de data do lançamento. Devolve a mensagem do problema ou null. (A tela exige a data ao concluir.) */
  function validarDatas(servicoId, valor, anterior, hojeReal) {
    const hoje = num(hojeReal) ? hojeReal : PA.datas.hojeSerial();
    if (!valor) return null;
    const fmt = PA.datas.fmt;
    if (num(valor.dataInicio) && valor.dataInicio > hoje) return 'A data de início não pode ser futura.';
    if (codigoConcluido(servicoId, valor.codigo)) {
      if (!num(valor.dataReal)) return 'Informe a data da conclusão.';
      if (valor.dataReal > hoje) return 'A data da conclusão não pode ser futura.';
      const ini = num(valor.dataInicio) ? valor.dataInicio : (anterior && num(anterior.dataInicio) ? anterior.dataInicio : null);
      if (ini !== null && valor.dataReal < ini) return `A conclusão (${fmt(valor.dataReal)}) não pode ser antes do início (${fmt(ini)}).`;
    } else if (num(valor.dataReal) && valor.dataReal > hoje) return 'A data não pode ser futura.';
    return null;
  }
  /** Valida só o que foi informado: concluir sem data passa (importação, telas antigas); a tela nova sempre manda a data. */
  function checarDatas(servicoId, valor, anterior) {
    if (!valor) return;
    const v = codigoConcluido(servicoId, valor.codigo) && !num(valor.dataReal) ? Object.assign({}, valor, { dataReal: PA.datas.hojeSerial() }) : valor;
    const msg = validarDatas(servicoId, v, anterior);
    if (msg) throw new Error(msg);
  }
  /** Data de início: em andamento = informada, senão a anterior, senão hoje; concluído preserva a anterior. */
  function marcarInicio(servicoId, l, anterior, informada) {
    const ant = anterior && num(anterior.dataInicio) ? anterior.dataInicio : null;
    if (PA.modelo.norm(l.codigo) === 'and') l.dataInicio = ant !== null ? ant : (num(informada) ? informada : PA.datas.hojeSerial());
    else if (codigoConcluido(servicoId, l.codigo) && (ant !== null || num(informada))) l.dataInicio = ant !== null ? ant : informada;
    else delete l.dataInicio;
  }
  /** Lança (ou limpa, com valor null) o código de um serviço num apto. */
  function lancar(estado, servicoId, apto, valor) {
    const s = PA.modelo.POR_ID[servicoId];
    checarDatas(servicoId, valor, estado.lancamentos[servicoId][apto]);
    return alterar(estado, `${s.nome} · apto ${apto}`, e => {
      if (!valor) { delete e.lancamentos[servicoId][apto]; return; }
      const anterior = e.lancamentos[servicoId][apto];
      const l = { codigo: String(valor.codigo === undefined ? '' : valor.codigo) };
      // Data de conclusão só faz sentido em concluído (ou nos códigos sem andamento, como cancelado/sem rejunte).
      if (num(valor.dataReal) && PA.modelo.norm(l.codigo) !== 'and') l.dataReal = valor.dataReal;
      if (valor.obs) l.obs = String(valor.obs);
      // Em andamento informado de novo com outra data: vale a nova.
      marcarInicio(servicoId, l, num(valor.dataInicio) && PA.modelo.norm(l.codigo) === 'and' ? null : anterior, valor.dataInicio);
      marcarConclusao(servicoId, l, anterior);
      e.lancamentos[servicoId][apto] = l;
    });
  }
  /** Mesmo código em vários aptos (modo seleção); mantém o resto de cada lançamento e a data de início de quem já tinha. */
  function lancarVarios(estado, servicoId, aptos, valor) {
    const s = PA.modelo.POR_ID[servicoId];
    for (const a of aptos) { try { checarDatas(servicoId, valor, estado.lancamentos[servicoId][a]); } catch (err) { throw new Error('Apto ' + a + ': ' + err.message); } }
    return alterar(estado, `${s.nome} · ${aptos.length} aptos`, e => {
      for (const a of aptos) {
        const anterior = e.lancamentos[servicoId][a];
        // Quem já estava concluído com data mantém a sua (a data do lote vale para os que estão concluindo agora).
        const manterData = anterior && codigoConcluido(servicoId, anterior.codigo) && num(anterior.dataReal) && codigoConcluido(servicoId, valor.codigo);
        const l = Object.assign({}, anterior, { codigo: String(valor.codigo) }, num(valor.dataReal) && !manterData ? { dataReal: valor.dataReal } : {}, valor.obs ? { obs: String(valor.obs) } : {});
        if (!codigoConcluido(servicoId, l.codigo) && !num(valor.dataReal)) delete l.dataReal;
        marcarInicio(servicoId, l, anterior, valor.dataInicio);
        marcarConclusao(servicoId, l, anterior);
        e.lancamentos[servicoId][a] = l;
      }
    });
  }
  /** Volta os aptos ao cálculo automático: apaga código e data real, mantém a observação. */
  function limpar(estado, servicoId, aptos) {
    const s = PA.modelo.POR_ID[servicoId];
    return alterar(estado, `${s.nome} · ${aptos.length === 1 ? 'apto ' + aptos[0] : aptos.length + ' aptos'}: automático`, e => {
      for (const a of aptos) {
        const l = e.lancamentos[servicoId][a];
        if (!l) continue;
        if (l.obs) e.lancamentos[servicoId][a] = { codigo: '', obs: l.obs }; else delete e.lancamentos[servicoId][a];
      }
    });
  }
  function backupJSON(estado) {
    const c = clone(estado);
    c.meta.pilhaDesfazer = [];
    delete c.hojeConferencia;
    return JSON.stringify({ tipo: 'plano-ataque-backup', geradoEm: new Date().toISOString(), estado: c });
  }
  function restaurarJSON(texto) {
    let o;
    try { o = JSON.parse(texto); } catch (e) { throw new Error('Arquivo de backup inválido.'); }
    const e = o && o.tipo === 'plano-ataque-backup' ? o.estado : null;
    if (!e || !e.lancamentos || !e.cronograma) throw new Error('Este arquivo não é um backup do Plano de Ataque.');
    const vazio = PA.modelo.estadoVazio();
    for (const k of Object.keys(vazio)) if (e[k] === undefined) e[k] = vazio[k];
    PA.modelo.migrarMetais(e); // backup de antes da separação de Louças e Metais
    e.meta.pilhaDesfazer = [];
    return e;
  }
  function importarPorCima(atual, novo) {
    const backup = atual ? backupJSON(atual) : null;
    const e = clone(novo);
    e.meta.pilhaDesfazer = [];
    e.meta.ultimoBackup = atual && atual.meta ? atual.meta.ultimoBackup : null;
    // A planilha não tem vistorias nem categorias de reprova: mantém as do sistema.
    if (atual && (!e.vistorias || !e.vistorias.length)) e.vistorias = clone(atual.vistorias || []);
    if (atual && !e.categoriasReprova) e.categoriasReprova = atual.categoriasReprova ? clone(atual.categoriasReprova) : null;
    if (atual && (!e.compromissos || !e.compromissos.length)) e.compromissos = clone(atual.compromissos || []);
    if (atual && !e.motivosCompromisso) e.motivosCompromisso = atual.motivosCompromisso ? clone(atual.motivosCompromisso) : null;
    return { estado: e, backup };
  }
  function backupAtrasado(estado, hoje) {
    const u = estado.meta && estado.meta.ultimoBackup;
    return typeof u !== 'number' || hoje - u > 7;
  }
  function marcarBackup(estado, hoje) { const e = clone(estado); e.meta.ultimoBackup = hoje; return e; }

  /** Grava o % realizado de hoje na semana do histórico que contém hoje. */
  function registrarSemana(estado, res, hojeReal) {
    const ref = typeof hojeReal === 'number' ? hojeReal : res.hoje;
    const sem = res.historico.semanas.filter(s => s.data <= ref).pop();
    if (!sem) return estado;
    return alterar(estado, 'Registrar semana ' + sem.semana, e => {
      let h = e.historico.find(x => x.semana === sem.semana);
      if (!h) { h = { semana: sem.semana, data: sem.data }; e.historico.push(h); e.historico.sort((a, b) => a.semana - b.semana); }
      h.realizado = res.historico.pctHoje;
      h.concluidos = res.historico.concluidosHoje;
    });
  }
  const pendencia = {
    criar(estado, p) {
      return alterar(estado, 'Nova pendência', e => {
        // Id único mesmo com várias pessoas criando ao mesmo tempo (vira o uid no servidor).
        const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        e.pendencias.push({ id, ordem: Date.now(), apto: Number(p.apto), etapa: p.etapa || '', descricao: p.descricao || '', responsavel: p.responsavel || '',
          abertura: p.abertura ?? null, prazo: p.prazo ?? null, status: p.status || 'Aberta', resolvidaEm: p.resolvidaEm ?? null, obs: p.obs || '' });
      });
    },
    editar(estado, id, campos) { return alterar(estado, 'Editar pendência', e => { const p = e.pendencias.find(x => x.id === id); if (p) Object.assign(p, campos); }); },
    remover(estado, id) { return alterar(estado, 'Remover pendência', e => { e.pendencias = e.pendencias.filter(x => x.id !== id); }); }
  };
  function manual(estado, apto, etapa, valor) {
    return alterar(estado, `${etapa} · apto ${apto}`, e => {
      const m = e.manuais[apto] = e.manuais[apto] || {};
      if (valor === '' || valor === null) delete m[etapa]; else m[etapa] = String(valor);
    });
  }
  // ---------- Vistoria do cliente (Entrega) ----------
  const novoUid = () => 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function vistoriasDo(e, apto) { return e.vistorias.filter(v => v.apto === apto).sort((a, b) => a.numero - b.numero); }
  /** Vistoria em aberto (agendada) do apto; cria uma nova se não houver. */
  function abertaOuNova(e, apto) {
    const vs = vistoriasDo(e, apto);
    const ab = vs.filter(v => v.resultado === 'agendada').pop();
    if (ab) return ab;
    const v = { uid: novoUid(), apto, numero: (vs.length ? vs[vs.length - 1].numero : 0) + 1, agendada: null, realizada: null, resultado: 'agendada', motivos: [], acompanhadoPor: '', obs: '' };
    e.vistorias.push(v);
    return v;
  }
  function lancEntrega(e, apto, codigo, data) {
    const anterior = e.lancamentos.entrega[apto];
    const l = Object.assign({}, anterior || {}, { codigo });
    if (typeof data === 'number' && codigo === '1') l.dataReal = data; else delete l.dataReal;
    marcarConclusao('entrega', l, anterior);
    e.lancamentos.entrega[apto] = l;
  }
  // Limites para caber nas regras do servidor (motivos json 20000 bytes; descrição da pendência 2000).
  const LIM = { motivos: 10, texto: 500 };
  const corta = (t, n) => String(t || '').slice(0, n || LIM.texto);
  const ultimaDo = (e, apto) => { const vs = vistoriasDo(e, apto); return vs[vs.length - 1]; };
  const vistoria = {
    /** Agenda (ou remarca) a vistoria em aberto. Apto já aprovado: não faz nada. */
    agendar(estado, apto, data, acompanhadoPor) {
      const u = ultimaDo({ vistorias: estado.vistorias || [] }, apto);
      if (u && u.resultado === 'aprovado') return estado;
      return alterar(estado, `Vistoria agendada · apto ${apto}`, e => {
        e.vistorias = e.vistorias || [];
        const v = abertaOuNova(e, apto); v.agendada = data; if (acompanhadoPor !== undefined) v.acompanhadoPor = corta(acompanhadoPor, 120);
      });
    },
    /** Aprova. Se a última vistoria já tem resultado (correção da ficha), edita essa em vez de criar outra. */
    aprovar(estado, apto, d) {
      d = d || {};
      return alterar(estado, `Vistoria aprovada · apto ${apto}`, e => {
        e.vistorias = e.vistorias || [];
        const u = ultimaDo(e, apto);
        const v = u && u.resultado === 'aprovado' ? u : abertaOuNova(e, apto);
        Object.assign(v, { resultado: 'aprovado', realizada: d.realizada ?? null, acompanhadoPor: corta(d.acompanhadoPor || v.acompanhadoPor || '', 120), obs: corta(d.obs), motivos: [] });
        if (v.agendada === null) v.agendada = v.realizada;
        lancEntrega(e, apto, '1', v.realizada);
      });
    },
    /** Reprova: registra os motivos, agenda a próxima vistoria e abre uma pendência por motivo novo.
     *  Se a última vistoria já é uma reprova (correção da ficha), edita essa em vez de duplicar. */
    reprovar(estado, apto, d) {
      d = d || {};
      return alterar(estado, `Vistoria reprovada · apto ${apto}`, e => {
        e.vistorias = e.vistorias || [];
        const vs = vistoriasDo(e, apto);
        const u = vs[vs.length - 1];
        let v, proxima = null;
        if (u && u.resultado === 'reprovado') v = u;
        else v = abertaOuNova(e, apto);
        const motivos = (d.motivos || []).filter(m => m && m.categoria).slice(0, LIM.motivos).map(m => ({ categoria: corta(m.categoria, 80), descricao: corta(m.descricao) }));
        const jaTinha = (v.motivos || []).map(m => m.categoria + '|' + m.descricao);
        Object.assign(v, { resultado: 'reprovado', realizada: d.realizada ?? null, acompanhadoPor: corta(d.acompanhadoPor || v.acompanhadoPor || '', 120), obs: corta(d.obs), motivos });
        if (v.agendada === null) v.agendada = v.realizada;
        if (!proxima) proxima = vistoriasDo(e, apto).find(x => x.numero === v.numero + 1) || null;
        if (typeof d.novaData === 'number') {
          if (proxima) proxima.agendada = d.novaData;
          else e.vistorias.push({ uid: novoUid(), apto, numero: v.numero + 1, agendada: d.novaData, realizada: null, resultado: 'agendada', motivos: [], acompanhadoPor: '', obs: '' });
        }
        const cats = PA.modelo.categoriasReprova(e);
        const agora = Date.now();
        motivos.filter(m => !jaTinha.includes(m.categoria + '|' + m.descricao)).forEach((m, i) => {
          const c = cats.find(x => x.nome === m.categoria);
          e.pendencias.push({ id: 'p' + agora.toString(36) + i + Math.random().toString(36).slice(2, 6), ordem: agora + i, apto, etapa: m.categoria,
            descricao: `Reprova vistoria nº ${v.numero}: ${m.descricao}`.trim(), responsavel: c ? corta(c.empreiteira, 120) : '', abertura: v.realizada,
            prazo: typeof d.novaData === 'number' ? d.novaData : null, status: 'Aberta', resolvidaEm: null, obs: '' });
        });
        lancEntrega(e, apto, 'and');
      });
    }
  };
  // ---------- Compromissos semanais ----------
  const LIM_C = { empreiteira: 120, motivo: 80, obs: 500 };
  const chaveC = c => [c.semana, String(c.empreiteira).trim().toLowerCase(), c.servicoId, c.apto].join('|');
  const novoUidC = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const vencido = (c, hoje) => hoje > c.dataCombinada;
  const compromisso = {
    /** Grava a lista da semana de uma empreiteira. Itens vencidos ficam como estão (não saem, não mudam de data). */
    salvarLista(estado, d, hojeReal) {
      const hoje = typeof hojeReal === 'number' ? hojeReal : PA.datas.hojeSerial();
      const emp = corta(d.empreiteira, LIM_C.empreiteira).trim();
      const rot = `Compromissos · ${emp} · semana ${PA.datas.fmtCurto(d.semana)}`;
      return alterar(estado, rot, e => {
        e.compromissos = e.compromissos || [];
        const daLista = c => c.semana === d.semana && String(c.empreiteira).trim().toLowerCase() === emp.toLowerCase();
        const atuais = {}; e.compromissos.filter(daLista).forEach(c => { atuais[chaveC(c)] = c; });
        const manter = new Set();
        for (const i of d.itens || []) {
          if (typeof i.dataCombinada !== 'number' || !isFinite(i.dataCombinada)) continue;
          const k = chaveC({ semana: d.semana, empreiteira: emp, servicoId: i.servicoId, apto: i.apto });
          const c = atuais[k];
          // Data combinada já passada não é aceita (travaria o item como não cumprido na hora).
          if (c) { if (!vencido(c, hoje) && i.dataCombinada >= hoje) c.dataCombinada = i.dataCombinada; manter.add(c); continue; }
          if (i.dataCombinada < hoje) continue;
          const n = { uid: novoUidC(), semana: d.semana, empreiteira: emp, servicoId: i.servicoId, apto: i.apto,
            dataRelatorio: typeof i.dataRelatorio === 'number' ? i.dataRelatorio : null, dataCombinada: i.dataCombinada, motivo: '', obs: '', origem: '' };
          e.compromissos.push(n); manter.add(n);
        }
        e.compromissos = e.compromissos.filter(c => !daLista(c) || manter.has(c) || vencido(c, hoje));
      });
    },
    justificar(estado, uid, motivo, obs) {
      return alterar(estado, 'Motivo do compromisso', e => {
        const c = (e.compromissos || []).find(x => x.uid === uid);
        if (c) { c.motivo = corta(motivo, LIM_C.motivo); c.obs = corta(obs, LIM_C.obs); }
      });
    },
    /** Passa um item não cumprido para a semana da nova data, guardando a data do relatório original. */
    passarAdiante(estado, uid, novaData, hojeReal) {
      const hoje = typeof hojeReal === 'number' ? hojeReal : PA.datas.hojeSerial();
      const o = (estado.compromissos || []).find(x => x.uid === uid);
      // Só item vencido, e para uma semana posterior à dele.
      if (!o || !vencido(o, hoje) || typeof novaData !== 'number' || PA.motor.compromissos.semanaDe(novaData) <= o.semana) return estado;
      const alvo = estado.compromissos.find(c => chaveC(c) === chaveC(Object.assign({}, o, { semana: PA.motor.compromissos.semanaDe(novaData) })));
      if (alvo) return estado; // já existe compromisso deste apto na semana de destino: não reescreve
      return alterar(estado, `Compromisso apto ${o.apto} → ${PA.datas.fmtCurto(novaData)}`, e => {
        const semana = PA.motor.compromissos.semanaDe(novaData);
        const k = chaveC(Object.assign({}, o, { semana }));
        const ja = e.compromissos.find(c => chaveC(c) === k);
        if (ja) { ja.dataCombinada = novaData; ja.origem = o.uid; return; }
        e.compromissos.push({ uid: novoUidC(), semana, empreiteira: o.empreiteira, servicoId: o.servicoId, apto: o.apto,
          dataRelatorio: o.dataRelatorio, dataCombinada: novaData, motivo: '', obs: '', origem: o.uid });
      });
    }
  };
  /** Quantos itens da lista seriam recusados por data combinada já passada (novos ou alterados). */
  compromisso.salvarLista.recusados = (estado, d, hojeReal) => {
    const hoje = typeof hojeReal === 'number' ? hojeReal : PA.datas.hojeSerial();
    const emp = String(d.empreiteira || '').trim();
    const atuais = (estado.compromissos || []).filter(c => c.semana === d.semana && String(c.empreiteira).trim().toLowerCase() === emp.toLowerCase());
    return (d.itens || []).filter(i => {
      if (typeof i.dataCombinada !== 'number' || i.dataCombinada >= hoje) return false;
      const c = atuais.find(x => x.servicoId === i.servicoId && x.apto === i.apto);
      return !c || (!vencido(c, hoje) && c.dataCombinada !== i.dataCombinada);
    }).length;
  };
  PA.acoes = { codigoConcluido, validarDatas, lancarVarios, compromisso, vistoria, limpar, alterar, desfazer, ultimoRotulo, lancar, backupJSON, restaurarJSON, importarPorCima, backupAtrasado, marcarBackup, registrarSemana, pendencia, manual };
})(typeof globalThis !== 'undefined' ? globalThis : this);
