'use strict';
/**
 * Central do Dia (/central/): painel ao vivo, só de leitura, para recepção e médicos.
 * Novo no Inno (não existe no AppClinic) e não muda nada nas outras telas:
 *   GET /central/            a tela
 *   GET /central/dados/      o dia (sala de espera, médicos, alertas, amanhã, últimos 7 dias)
 *   GET /central/paciente/   resumo do paciente (o clínico só para médicos)
 * Escopo igual ao da agenda: o médico vê só a agenda dele; os outros, a da clínica.
 */
const db = require('../db');
const { render } = require('../templates');
const { idade } = require('../util/python');

const a = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const A = 'TbAgendaCons';
const C = (x) => db.coluna(A, x);

const dataTxt = (v) => (v ? String(v instanceof Date ? db.converte({ tipo: 'DateField' }, v) : v).slice(0, 10) : '');
const horaTxt = (v) => {
  if (!v) return '';
  const s = String(v instanceof Date ? v.toTimeString() : v);
  const m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}` : '';
};
const minutos = (h) => { const t = horaTxt(h); if (!t) return null; const [hh, mm, ss] = t.split(':').map(Number); return hh * 60 + mm + ss / 60; };
const somaDias = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return db.converte({ tipo: 'DateField' }, d).slice(0, 10); };
const semTags = (s) => String(s || '').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const corta = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function escopo(req) {
  const u = req.user;
  const t = db.modelo(A).tabela;
  if (u.fk_medico_id) return { medico: u.fk_medico_id, filtro: (q) => q.where(`${t}.${C('fk_medico_id')}`, u.fk_medico_id) };
  const m = parseInt(req.GET.get('medico') || '0', 10);
  return {
    medico: 0,
    filtro: (q) => { q.where(`${t}.${C('fk_clinica_id')}`, u.fk_clinica_id); if (m > 0) q.where(`${t}.${C('fk_medico_id')}`, m); },
  };
}

const naoLivre = (q) => q.where((w) => w.whereNot(C('status'), 'LIVRE').orWhereNull(C('status')));

async function porIds(nomeModelo, ids) {
  const lista = [...new Set(ids.filter((x) => x !== null && x !== undefined))];
  const mapa = {};
  for (let i = 0; i < lista.length; i += 500) {
    for (const l of db.linhas(nomeModelo, await db.tabela(nomeModelo).whereIn('id', lista.slice(i, i + 500)))) mapa[l.id] = l;
  }
  return mapa;
}

async function consultasDoDia(filtro, dia) {
  const q = db.tabela(A).where(C('data'), dia).whereNotNull(C('fk_paciente_id'));
  filtro(q); naoLivre(q);
  return db.linhas(A, await q.orderBy(C('hora')));
}

function nomeMedico(m) { return m ? [m.titulo, m.medico].filter(Boolean).join(' ').trim() : ''; }
function aniversario(nasc, dia) { const n = dataTxt(nasc); return !!n && n.slice(5) === dia.slice(5); }
const periodo = (p) => ({ A: 'agendado', B: 'encaixe', C: 'balcão' }[String(p || '').charAt(0)] || '');

module.exports = function (app) {
  app.get('/central/', a(async (req, res) => {
    const u = req.user;
    await render(res, 'Central/central.html', { ehMedico: !!u.fk_medico_id, hoje: db.hoje() });
  }));

  app.get('/central/dados/', a(async (req, res) => {
    const { filtro, medico } = escopo(req);
    const hoje = db.hoje(), amanha = somaDias(hoje, 1);
    const lista = await consultasDoDia(filtro, hoje);
    const pacs = await porIds('TbPacientes', lista.map((c) => c.fk_paciente_id));
    const meds = await porIds('TbMedicos', lista.map((c) => c.fk_medico_id));
    const convs = await porIds('TbConvenio', lista.map((c) => c.fk_convenio_id));
    const procs = await porIds('TbProcedimentos', lista.map((c) => c.fk_procedimento_id));

    const consultas = lista.map((c) => {
      const p = pacs[c.fk_paciente_id] || {};
      return {
        id: c.id, hora: horaTxt(c.hora).slice(0, 5), status: c.status || 'AGENDADO', tipo: periodo(c.agenda_periodo),
        chegada: horaTxt(c.hora_chegada), inicio: horaTxt(c.hora_ini_atend), fim: horaTxt(c.hora_fim_atend),
        confirmacao: Number(c.confirmacao || 0),
        paciente: { id: p.id || c.fk_paciente_id, nome: p.paciente || '(sem nome)', idade: p.data_nasc ? idade(dataTxt(p.data_nasc)) : null,
          aniversario: aniversario(p.data_nasc, hoje), celular: p.celular || p.telefone || '' },
        medico: { id: c.fk_medico_id, nome: nomeMedico(meds[c.fk_medico_id]) },
        convenio: (convs[c.fk_convenio_id] || {}).convenio || 'Particular',
        procedimento: (procs[c.fk_procedimento_id] || {}).descricao || '',
      };
    });

    // médicos do dia: andamento, atraso e duração média
    const medicos = {};
    for (const c of consultas) {
      const id = c.medico.id || 0;
      const m = medicos[id] || (medicos[id] = { id, nome: c.medico.nome || 'Sem médico', total: 0, atendidos: 0, aguardando: 0, faltas: 0,
        emAtendimento: null, proximo: null, atrasos: [], duracoes: [] });
      m.total++;
      if (c.status === 'ATENDIDO') m.atendidos++;
      if (c.status === 'AGUARDANDO') m.aguardando++;
      if (c.status === 'FALTOU') m.faltas++;
      if (c.status === 'ATENDIMENTO') m.emAtendimento = { paciente: c.paciente.nome, inicio: c.inicio, consulta: c.id };
      if (!m.proximo && ['AGENDADO', 'AGUARDANDO'].includes(c.status)) m.proximo = { paciente: c.paciente.nome, hora: c.hora, status: c.status };
      const ini = minutos(c.inicio), mar = minutos(c.hora), fim = minutos(c.fim);
      if (ini !== null && mar !== null) m.atrasos.push(ini - mar);
      if (ini !== null && fim !== null && fim >= ini) m.duracoes.push(fim - ini);
    }
    const media = (l) => (l.length ? Math.round(l.reduce((s, x) => s + x, 0) / l.length) : null);
    const listaMedicos = Object.values(medicos).map((m) => Object.assign(m, { atrasoMedio: media(m.atrasos), duracaoMedia: media(m.duracoes), atrasos: undefined, duracoes: undefined }))
      .sort((x, y) => x.nome.localeCompare(y.nome));

    // espera média de hoje (chegada até o início do atendimento)
    const esperas = consultas.map((c) => (minutos(c.chegada) !== null && minutos(c.inicio) !== null ? minutos(c.inicio) - minutos(c.chegada) : null)).filter((x) => x !== null && x >= 0);

    // amanhã: quem ainda não confirmou
    const qa = db.tabela(A).where(C('data'), amanha).whereNotNull(C('fk_paciente_id'));
    filtro(qa); naoLivre(qa);
    const amanhaL = db.linhas(A, await qa.orderBy(C('hora')));
    const pacsA = await porIds('TbPacientes', amanhaL.map((c) => c.fk_paciente_id));
    const medsA = await porIds('TbMedicos', amanhaL.map((c) => c.fk_medico_id));
    const pendentes = amanhaL.filter((c) => !Number(c.confirmacao)).map((c) => ({
      id: c.id, hora: horaTxt(c.hora).slice(0, 5), paciente: (pacsA[c.fk_paciente_id] || {}).paciente || '', pacienteId: c.fk_paciente_id, medicoId: c.fk_medico_id || 0,
      celular: (pacsA[c.fk_paciente_id] || {}).celular || (pacsA[c.fk_paciente_id] || {}).telefone || '',
      medico: nomeMedico(medsA[c.fk_medico_id]),
    }));

    // últimos 7 dias (com hoje): atendidos e faltas
    const ini7 = somaDias(hoje, -6);
    const q7 = db.tabela(A).where(C('data'), '>=', ini7).where(C('data'), '<=', hoje).whereNotNull(C('fk_paciente_id'));
    filtro(q7); naoLivre(q7);
    const l7 = db.linhas(A, await q7.select('id', C('data'), C('status')));
    const semana = [];
    for (let i = 0; i < 7; i++) {
      const d = somaDias(ini7, i);
      const doDia = l7.filter((c) => dataTxt(c.data) === d);
      semana.push({ data: d, total: doDia.length, atendidos: doDia.filter((c) => c.status === 'ATENDIDO').length, faltas: doDia.filter((c) => c.status === 'FALTOU').length });
    }

    const conta = (st) => consultas.filter((c) => c.status === st).length;
    res.json({
      agora: db.agora().slice(0, 19), hoje, amanha, medico,
      resumo: {
        total: consultas.length, aguardando: conta('AGUARDANDO'), atendimento: conta('ATENDIMENTO'), atendidos: conta('ATENDIDO'),
        faltas: conta('FALTOU'), agendados: conta('AGENDADO'), confirmados: consultas.filter((c) => c.confirmacao === 1).length,
        cancelaramWhats: consultas.filter((c) => c.confirmacao === 2).length,
        esperaMedia: media(esperas), aniversariantes: consultas.filter((c) => c.paciente.aniversario).length,
        amanhaTotal: amanhaL.length, amanhaPendentes: pendentes.length,
      },
      consultas, medicos: listaMedicos, pendentes, semana,
    });
  }));

  app.get('/central/paciente/', a(async (req, res) => {
    const id = parseInt(req.GET.get('id') || '0', 10);
    const p = id > 0 ? await db.busca('TbPacientes', { id }) : null;
    if (!p) return res.status(404).json({ erro: 'Paciente não encontrado.' });
    const u = req.user;
    const conv = p.fk_convenio_id ? await db.busca('TbConvenio', { id: p.fk_convenio_id }) : null;
    const plano = p.fk_plano_id ? await db.busca('TbPlanos', { id: p.fk_plano_id }) : null;
    const hoje = db.hoje();

    const todas = db.linhas(A, await db.tabela(A).where(C('fk_paciente_id'), id).where((w) => w.whereNot(C('status'), 'LIVRE').orWhereNull(C('status')))
      .orderBy(C('data'), 'desc').orderBy(C('hora'), 'desc').limit(400));
    const meds = await porIds('TbMedicos', todas.map((c) => c.fk_medico_id));
    const passadas = todas.filter((c) => dataTxt(c.data) < hoje);
    const atendidas = todas.filter((c) => c.status === 'ATENDIDO');
    const linhaC = (c) => ({ id: c.id, data: dataTxt(c.data), hora: horaTxt(c.hora).slice(0, 5), status: c.status || '', medico: nomeMedico(meds[c.fk_medico_id]), medicoId: c.fk_medico_id || 0, confirmacao: Number(c.confirmacao || 0) });

    const out = {
      paciente: {
        id: p.id, codigo: p.codigo, nome: p.paciente, sexo: p.sexo || '', nasc: dataTxt(p.data_nasc), idade: p.data_nasc ? idade(dataTxt(p.data_nasc)) : null,
        aniversario: aniversario(p.data_nasc, hoje), convenio: conv ? conv.convenio : 'Particular', plano: plano ? plano.descricao : '',
        celular: p.celular || '', telefone: p.telefone || '', email: p.email || '', cidade: p.cidade || '', profissao: p.profissao || '',
        cadastro: dataTxt(p.data_cad),
      },
      historico: {
        consultas: todas.length, atendidas: atendidas.length, faltas: todas.filter((c) => c.status === 'FALTOU').length,
        primeira: atendidas.length ? linhaC(atendidas[atendidas.length - 1]) : null,
        ultima: passadas.find((c) => c.status === 'ATENDIDO') ? linhaC(passadas.find((c) => c.status === 'ATENDIDO')) : null,
        proximas: todas.filter((c) => dataTxt(c.data) > hoje && ['AGENDADO', 'AGUARDANDO'].includes(c.status || 'AGENDADO')).reverse().slice(0, 3).map(linhaC),
        recentes: passadas.slice(0, 6).map(linhaC),
      },
      clinico: null,
    };

    // dados clínicos: só para quem é médico (como no atendimento)
    if (u.fk_medico_id) {
      const ultimo = async (modeloNome, campoData) => {
        const l = await db.tabela(modeloNome).where(db.coluna(modeloNome, 'fk_prontuario_id'), id)
          .orderBy(db.coluna(modeloNome, campoData), 'desc').orderBy('id', 'desc').first();
        return l ? db.linha(modeloNome, l) : null;
      };
      const hd = await ultimo('TbHipoteseDiagnostica', 'data_salvo');
      const an = await ultimo('TbAnamnese', 'data_salvo');
      const prs = db.linhas('TbPrescricoes', await db.tabela('TbPrescricoes').where(db.coluna('TbPrescricoes', 'fk_prontuario_id'), id)
        .orderBy(db.coluna('TbPrescricoes', 'data_salvo'), 'desc').orderBy('id', 'desc').limit(3));
      const medsC = await porIds('TbMedicos', [hd && hd.fk_medico_id, an && an.fk_medico_id, ...prs.map((x) => x.fk_medico_id)]);
      out.clinico = {
        hipotese: hd ? { data: dataTxt(hd.data_salvo), medico: nomeMedico(medsC[hd.fk_medico_id]),
          texto: corta(semTags([hd.diagnostico, hd.outros_diagnosticos].filter(Boolean).join('\n')), 600) } : null,
        queixa: an ? { data: dataTxt(an.data_salvo), medico: nomeMedico(medsC[an.fk_medico_id]), texto: corta(semTags(an.queixa_principal), 400) } : null,
        prescricoes: prs.map((x) => ({ data: dataTxt(x.data_prescricao || x.data_salvo), medico: nomeMedico(medsC[x.fk_medico_id]),
          controlada: !!x.cont_esp && x.cont_esp !== 'False', texto: corta(semTags(x.prescricao), 260) })),
      };
    }
    res.json(out);
  }));
};
