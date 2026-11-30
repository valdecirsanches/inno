'use strict';
/**
 * Horários atuais do médico, para preencher a janela "Cria Horários" (novo no Inno; o AppClinic
 * abria a janela vazia). Só leitura:
 *   GET /cadastros/medicos/HorariosAtuais/?medico=ID
 * Deduz da tabela de horários (tb_horarios): dias de cada turno, início e fim do turno, duração
 * da consulta e intervalos de encaixe e de balcão (o mais comum entre os dias), e o dia da receita.
 */
const db = require('../db');

const a = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const H = 'TbHorarios';

const seg = (h) => { const m = String(h || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) : null; };
const hhmm = (s) => `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
function maisComum(lista) {
  const c = {};
  let melhor = null;
  for (const x of lista) { c[x] = (c[x] || 0) + 1; if (melhor === null || c[x] > c[melhor] || (c[x] === c[melhor] && Number(x) < Number(melhor))) melhor = x; }
  return melhor;
}
/** diferenças entre horários seguidos do mesmo dia (minutos) */
function passos(linhas) {
  const porDia = {};
  for (const l of linhas) (porDia[l.dia] = porDia[l.dia] || []).push(l.s);
  const out = [];
  for (const hs of Object.values(porDia)) {
    const o = [...new Set(hs)].sort((x, y) => x - y);
    for (let i = 1; i < o.length; i++) out.push(Math.round((o[i] - o[i - 1]) / 60));
  }
  return out.filter((x) => x > 0);
}

module.exports = function (app) {
  app.get('/cadastros/medicos/HorariosAtuais/', a(async (req, res) => {
    const id = parseInt(req.GET.get('medico') || '0', 10);
    if (!(id > 0)) return res.json({ existe: false });
    const linhas = db.linhas(H, await db.tabela(H).where(db.coluna(H, 'fk_medico_id'), id))
      .map((l) => ({ per: String(l.agenda_periodo || ''), dia: Number(l.dia_semana), s: seg(l.hora) }))
      .filter((l) => l.s !== null && l.dia >= 1 && l.dia <= 7);
    const med = await db.busca('TbMedicos', { id });
    const out = { existe: linhas.length > 0, dia_receita: med && med.dia_receita ? Number(med.dia_receita) : null, diferentes: [] };

    const passoDe = (tipo) => { const p = passos(linhas.filter((l) => l.per.charAt(0) === tipo)); return p.length ? Number(maisComum(p)) : 0; };
    out.duracao_consulta = passoDe('A');
    // encaixe e balcão: o "Gerar" pula a hora que já existe (a consulta veio antes), então os
    // espaços entre eles enganam (30 min com consultas de 20 deixa encaixes de hora em hora).
    // Refaz a geração com cada intervalo possível e fica com o menor que dá exatamente os mesmos.
    const intervaloQueGera = (tipo, ocupadosTipos) => {
      const alvo = linhas.filter((l) => l.per.charAt(0) === tipo);
      if (!alvo.length) return 0;
      const grupos = {};
      for (const l of linhas) {
        const k = `${l.dia}${l.per.charAt(1)}`;
        const g = grupos[k] || (grupos[k] = { todos: [], alvo: new Set(), ocup: new Set() });
        g.todos.push(l.s);
        if (l.per.charAt(0) === tipo) g.alvo.add(l.s);
        if (ocupadosTipos.includes(l.per.charAt(0))) g.ocup.add(l.s);
      }
      const confere = (iv) => Object.values(grupos).every((g) => {
        if (!g.alvo.size) return true;
        const ini = Math.min(...g.todos), fimMax = Math.max(...g.todos);
        const gerado = new Set();
        for (let h = ini; h <= fimMax; h += iv * 60) if (!g.ocup.has(h)) gerado.add(h);
        // o fim do turno não é conhecido: basta que o gerado até o último horário do tipo bata
        const ult = Math.max(...g.alvo);
        const ate = [...gerado].filter((h) => h <= ult);
        return ate.length === g.alvo.size && ate.every((h) => g.alvo.has(h)) && Math.min(...g.alvo) === Math.min(...[...gerado]);
      });
      for (let iv = 1; iv <= 240; iv++) if (confere(iv)) return iv;
      return passoDe(tipo);
    };
    out.intervalo_encaixes = intervaloQueGera('B', ['A']);
    out.intervalo_balcao = intervaloQueGera('C', ['A', 'B']);

    for (const [turno, letra] of [['matutino', 'M'], ['vespertino', 'T']]) {
      const doTurno = linhas.filter((l) => l.per.charAt(1) === letra);
      const dias = [...new Set(doTurno.map((l) => l.dia))].sort((x, y) => x - y);
      out[`dia_${turno}`] = dias;
      if (!dias.length) { out[`hora_inicio_${turno}`] = ''; out[`hora_fim_${turno}`] = ''; continue; }
      // por dia: o início é o primeiro horário; o fim (o "Gerar" vai até antes dele) é o próximo
      // horário que algum tipo geraria depois do último que existe: gerar de novo não cria nada a mais
      const ivs = { A: out.duracao_consulta, B: out.intervalo_encaixes, C: out.intervalo_balcao };
      const faixas = dias.map((d) => {
        const doDia = doTurno.filter((l) => l.dia === d).map((l) => l.s);
        const ini = Math.min(...doDia), ult = Math.max(...doDia);
        let fim = null;
        for (const iv of Object.values(ivs)) {
          if (!(iv > 0)) continue;
          const prox = ini + (Math.floor((ult - ini) / (iv * 60)) + 1) * iv * 60;
          if (fim === null || prox < fim) fim = prox;
        }
        return `${hhmm(ini)}-${hhmm(fim === null ? ult + 60 : fim)}`;
      });
      const comum = maisComum(faixas);
      out[`hora_inicio_${turno}`] = comum.split('-')[0];
      out[`hora_fim_${turno}`] = comum.split('-')[1];
      const outros = dias.filter((d, i) => faixas[i] !== comum);
      if (outros.length) out.diferentes.push({ turno, dias: outros, faixas: outros.map((d) => faixas[dias.indexOf(d)]) });
    }
    res.json(out);
  }));
};
