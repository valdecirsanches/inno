'use strict';
/**
 * Uso do visual moderno (só do Inno): quem usa, histórico de entradas e saídas e quem está usando agora.
 *
 *   inno_visual_trocas  cada troca de visual (clássico <-> moderno): usuário, visual, quando, IP
 *   inno_sessoes        cada entrada no sistema (login): usuário, visual na entrada e o atual, hora
 *                       da entrada, último acesso, saída (Logout) e computador; quem só fecha o
 *                       navegador sai na hora do último acesso, depois de 30 min sem uso.
 *                       Cada login ganha um identificador (sid) no cookie da sessão; sessões abertas
 *                       antes desta versão entram no primeiro acesso (entrada "aproximada").
 *   em memória          último acesso de cada usuário (visual, tela), para o "agora"
 *
 * As tabelas são criadas na primeira vez, como a inno_preferencias. Falha aqui nunca atrapalha a
 * tela do usuário (o erro é engolido).
 */
const db = require('../db');

const TROCAS = 'inno_visual_trocas';
const SESSOES = 'inno_sessoes';
const INATIVO_MS = 30 * 60 * 1000;   // sem uso por 30 min: saiu (fechou o navegador)
const GRAVA_A_CADA_MS = 60 * 1000;
const ONLINE_MS = 5 * 60 * 1000;

// diagnóstico do registro (mostrado na página /inno/visual/ e no log do servidor)
const diag = { processo: process.pid, inicio: null, gravacoes: 0, logins: 0, saidas: 0, erros: [] };
function anotaErro(onde, e, extra) {
  const msg = `${onde}: ${(e && (e.sqlMessage || e.message)) || e}`.slice(0, 300);
  diag.erros.unshift({ quando: require('../db').agora().slice(0, 19), msg, extra: extra || '' });
  if (diag.erros.length > 20) diag.erros.length = 20;
  console.warn('[uso-visual] ' + msg + (extra ? ' (' + extra + ')' : ''));
}

try { diag.inicio = require('../db').agora().slice(0, 19); } catch (e) { diag.inicio = new Date().toISOString().slice(0, 19); }

let pronta = null;
function garanteTabelas() {
  if (!pronta) {
    pronta = (async () => {
      if (!(await db.knex.schema.hasTable(TROCAS))) {
        await db.knex.schema.createTable(TROCAS, (t) => {
          t.increments('id');
          t.integer('id_usuario').notNullable().index();
          t.string('visual', 20).notNullable();
          t.string('anterior', 20);
          t.dateTime('quando').notNullable().index();
          t.string('ip', 64);
        });
      }
      if (!(await db.knex.schema.hasTable(SESSOES))) {
        await db.knex.schema.createTable(SESSOES, (t) => {
          t.increments('id');
          t.string('sid', 40).notNullable().unique();
          t.integer('id_usuario').notNullable().index();
          t.string('visual_entrada', 20);
          t.string('visual', 20);
          t.dateTime('entrada').notNullable().index();
          t.boolean('entrada_aproximada').notNullable().defaultTo(false);
          t.dateTime('ultimo').notNullable();
          t.dateTime('saida');
          t.string('como_saiu', 20);
          t.integer('pedidos').notNullable().defaultTo(0);
          t.string('ip', 64);
          t.string('navegador', 40);
          t.string('sistema', 20);
        });
      }
      // 2.7.21: de qual sistema veio a sessão (Inno ou AppClinic, que grava na mesma tabela)
      if (!(await db.knex.schema.hasColumn(SESSOES, 'sistema'))) {
        await db.knex.schema.alterTable(SESSOES, (t) => { t.string('sistema', 20); });
      }
      // sessões "fantasma" da 2.7.15 (entrada aproximada, nenhum uso, sem Logout): apaga
      await db.knex(SESSOES).where({ entrada_aproximada: true }).whereNull('saida')
        .where('sid', 'like', 'aprox-%').where('sid', 'not like', '%@%')
        .whereRaw('?? = ??', ['entrada', 'ultimo']).del().catch(() => {});
    })().catch((e) => { pronta = null; anotaErro('criar as tabelas', e); throw e; });
  }
  return pronta;
}

const visualDe = (u) => (u && u.inno && u.inno.menu === 'moderno' ? 'moderno' : 'classico');
const ipDe = (req) => String((req.headers && (req.headers['x-forwarded-for'] || '')).split(',')[0] || req.ip || '').trim().slice(0, 64);

/** troca de visual (chamada ao gravar a preferência "menu") */
async function registraTroca(req, anterior, novo) {
  try {
    if (!req.user || !req.user.id || anterior === novo) return;
    await garanteTabelas();
    await db.knex(TROCAS).insert({ id_usuario: req.user.id, visual: novo, anterior: anterior || 'classico', quando: db.agora().slice(0, 19), ip: ipDe(req) });
  } catch (e) { anotaErro('anotar troca de visual', e); /* não atrapalha a troca */ }
}

// último acesso de cada usuário (memória) e o que ainda falta gravar de cada sessão
const agora = new Map();     // id do usuário -> { quando(ms), carimbo, visual, url, ip }
const pendente = new Map();  // sid -> { sid, id, visual, ultimo, pedidos, gravado(ms), ip, navegador }

function navegadorDe(req) {
  const ua = String((req.headers && req.headers['user-agent']) || '');
  const nome = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'outro';
  const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return (nome + (so ? ' / ' + so : '')).slice(0, 40);
}
const novoSid = () => require('crypto').randomBytes(12).toString('hex');

/**
 * Uma linha por dia de uso (2.7.30): a sessão dura 14 dias contados do último uso, e quem nunca
 * clica em Sair ficava com uma linha só, com a entrada de dias atrás, e o trabalho de hoje não
 * aparecia no histórico. No dia do login a linha é a do login (sid); nos outros dias é
 * "sid@AAAA-MM-DD", com a entrada no primeiro acesso do dia.
 */
function chaveDoDia(req, carimbo) {
  const dia = carimbo.slice(0, 10);
  if (!req.session.sdia) req.session.sdia = dia;
  return req.session.sdia === dia ? req.session.sid : `${req.session.sid}@${dia}`;
}

async function grava(p, entrada) {
  try { await gravaSemDiag(p, entrada); diag.gravacoes++; } catch (e) { anotaErro('gravar sessão', e, `usuário ${p.id}`); throw e; }
}
async function gravaSemDiag(p, entrada) {
  await garanteTabelas();
  const n = await db.knex(SESSOES).where('sid', p.sid)
    .update({ ultimo: p.ultimo, visual: p.visual, pedidos: db.knex.raw('pedidos + ?', [p.pedidos]) });
  if (!n) {
    await db.knex(SESSOES).insert({ sid: p.sid, id_usuario: p.id, visual_entrada: p.visual, visual: p.visual,
      entrada: entrada || p.ultimo, entrada_aproximada: !entrada, ultimo: p.ultimo, pedidos: p.pedidos, ip: p.ip, navegador: p.navegador, sistema: 'Inno' });
  }
  p.pedidos = 0; p.gravado = Date.now();
}

/** login: abre a sessão (chamada logo depois do entra()) */
async function abreSessao(req, u) {
  try {
    if (!req.session || !u) return;
    const sid = novoSid();
    req.session.sid = sid;
    req.session.sdia = db.agora().slice(0, 10);
    const visual = ((await require('./preferencias').le(u.id)).menu === 'moderno') ? 'moderno' : 'classico';
    const carimbo = db.agora().slice(0, 19);
    const p = { sid, id: u.id, visual, ultimo: carimbo, pedidos: 1, gravado: 0, ip: ipDe(req), navegador: navegadorDe(req) };
    pendente.set(sid, p);
    await grava(p, carimbo);
    diag.logins++;
  } catch (e) { anotaErro('abrir sessão no login', e, `usuário ${u && u.id}`); /* não atrapalha o login */ }
}

/** Logout: fecha a sessão (chamada antes do sai()) */
async function fechaSessao(req) {
  try {
    if (!req.session || !req.session.sid) return;
    const sid = chaveDoDia(req, db.agora().slice(0, 19));
    const p = pendente.get(sid);
    if (p && p.pedidos) await grava(p);
    pendente.delete(sid);
    if (req.user && req.user.id) agora.delete(req.user.id);
    await garanteTabelas();
    const carimbo = db.agora().slice(0, 19);
    await db.knex(SESSOES).where('sid', sid).update({ saida: carimbo, ultimo: carimbo, como_saiu: 'logout' });
    diag.saidas++;
  } catch (e) { anotaErro('fechar sessão no logout', e); /* não atrapalha a saída */ }
}

/** middleware: anota o acesso de quem está logado (depois do carregamento do usuário) */
function middleware(req, res, next) {
  try {
    const u = req.user;
    if (u && u.id && u.is_authenticated && req.session) {
      const visual = visualDe(u);
      const url = (req.originalUrl || req.url || '').split('?')[0].slice(0, 120);
      const ehTela = req.method === 'GET' && !req.xhr && /text\/html/.test(String(req.headers.accept || ''));
      const antes = agora.get(u.id);
      const carimbo = db.agora().slice(0, 19);
      agora.set(u.id, { quando: Date.now(), carimbo, visual, url: ehTela ? url : ((antes && antes.url) || ''), ip: ipDe(req) });
      // sessão de antes do registro: um identificador fixo por usuário e dia (a tela faz vários
      // pedidos ao mesmo tempo e um sid sorteado em cada um abria várias sessões "fantasma")
      if (!req.session.sid) req.session.sid = `aprox-${u.id}-${carimbo.slice(0, 10)}`;
      const sid = chaveDoDia(req, carimbo);
      let p = pendente.get(sid);
      if (!p) { p = { sid, id: u.id, visual, ultimo: carimbo, pedidos: 0, gravado: 0, ip: ipDe(req), navegador: navegadorDe(req) }; pendente.set(sid, p); }
      p.ultimo = carimbo; p.visual = visual; p.pedidos += 1;
      if (Date.now() - p.gravado >= GRAVA_A_CADA_MS) grava(p).catch(() => {});
    }
  } catch (e) { anotaErro('anotar acesso', e); /* nunca atrapalha */ }
  next();
}
// o que ficou sem gravar (a cada minuto e ao desligar); sessões paradas saem da memória
function descarrega() {
  for (const [sid, p] of pendente) {
    if (p.pedidos) grava(p).catch(() => {});
    else if (Date.now() - p.gravado > INATIVO_MS) pendente.delete(sid);
  }
}
setInterval(descarrega, GRAVA_A_CADA_MS).unref();
for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => { descarrega(); setTimeout(() => process.exit(0), 300).unref(); });

const ehAdmin = (u) => !!(u && u.id && (u.is_superuser === true || u.is_superuser === 1 || String(u.is_superuser) === 'True' || String(u.administrador) === 'True' || u.administrador === true || u.administrador === 1));

/** dados da página: situação atual, quem está agora, trocas e uso por dia */
async function relatorio(dias) {
  await garanteTabelas();
  descarrega();
  const U = 'TbUsuario', cu = (at) => db.coluna(U, at);
  const usuarios = db.linhas(U, await db.tabela(U).select(cu('id'), cu('login'), cu('first_name'), cu('last_name'), cu('is_active'), cu('last_login')));
  const nome = new Map(usuarios.map((u) => [u.id, { login: u.login, nome: [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.login, ativo: u.is_active }]));
  const prefs = await db.knex('inno_preferencias').where('chave', 'menu').catch(() => []);
  const pref = new Map(prefs.map((p) => [p.id_usuario, p]));
  const hoje = db.agora().slice(0, 10);
  const desde = new Date(Date.parse(hoje + 'T12:00:00Z') - (dias - 1) * 86400000).toISOString().slice(0, 10);
  const sessoes = await db.knex(SESSOES).where('ultimo', '>=', desde + ' 00:00:00').orderBy('entrada', 'desc').limit(1000);
  const trocas = await db.knex(TROCAS).orderBy('quando', 'desc').limit(300);
  const ult = new Map();     // id -> a sessão com o acesso mais recente
  for (const d of sessoes) { const k = d.id_usuario; if (!ult.has(k) || String(d.ultimo) > String(ult.get(k).ultimo)) ult.set(k, d); }
  const agoraTxt = db.agora().slice(0, 19).replace(' ', 'T');
  const recente = (txt, ms) => !!txt && Date.parse(String(txt).slice(0, 19).replace(' ', 'T')) >= Date.parse(agoraTxt) - ms;
  const texto = (v) => (v === null || v === undefined ? '' : String(v).slice(0, 19).replace('T', ' '));   // datas vêm como texto (dateStrings)
  const rotulo = (id) => nome.get(id) || { login: `#${id}`, nome: `usuário ${id}`, ativo: false };

  const situacao = usuarios.map((u) => {
    const p = pref.get(u.id), mem = agora.get(u.id), s = ult.get(u.id);
    const noInno = !!(mem && Date.now() - mem.quando < ONLINE_MS);
    // no AppClinic (ou em outro servidor do Inno): sessão aberta com acesso nos últimos 5 min (gravado de minuto em minuto)
    const noBanco = !noInno && !!(s && !s.saida && recente(s.ultimo, ONLINE_MS + GRAVA_A_CADA_MS));
    const online = noInno || noBanco;
    const ultimoAcesso = mem && (!s || mem.carimbo >= texto(s.ultimo)) ? mem.carimbo : (s ? texto(s.ultimo) : '');
    return {
      id: u.id, login: u.login, nome: rotulo(u.id).nome, ativo: !!u.is_active,
      visual: p && p.valor === 'moderno' ? 'moderno' : 'classico', desde: p ? texto(p.alterado_em) : '',
      online, agora_visual: noInno ? mem.visual : (noBanco ? s.visual : ''), agora_tela: noInno ? mem.url : '',
      agora_sistema: noInno ? 'Inno' : (noBanco ? (s.sistema || 'Inno') : ''),
      ultimo_acesso: ultimoAcesso, ultimo_sistema: s ? (s.sistema || 'Inno') : (mem ? 'Inno' : ''),
      ultimo_login: texto(u.last_login),
    };
  }).filter((s) => s.ativo || s.online || s.visual === 'moderno')
    .sort((a, b) => (b.online - a.online) || (a.visual === b.visual ? a.nome.localeCompare(b.nome) : (a.visual === 'moderno' ? -1 : 1)));

  const hojeIni = db.agora().slice(0, 10) + ' 00:00:00';
  const [{ n: sessoesHoje }] = await db.knex(SESSOES).where('ultimo', '>=', hojeIni).count({ n: '*' });
  return {
    registro: { processo: diag.processo, desde: diag.inicio, gravacoes: diag.gravacoes, logins: diag.logins, saidas: diag.saidas,
      sessoes_abertas_na_memoria: pendente.size, sessoes_hoje_no_banco: Number(sessoesHoje), erros: diag.erros },
    agora: db.agora().slice(0, 19),
    resumo: {
      moderno: situacao.filter((s) => s.visual === 'moderno').length,
      classico: situacao.filter((s) => s.visual !== 'moderno').length,
      online: situacao.filter((s) => s.online).length,
      online_moderno: situacao.filter((s) => s.online && s.agora_visual === 'moderno').length,
    },
    situacao,
    trocas: trocas.map((t) => ({ quando: texto(t.quando), usuario: rotulo(t.id_usuario).nome, login: rotulo(t.id_usuario).login, de: t.anterior, para: t.visual, ip: t.ip })),
    sessoes: sessoes.map((x) => {
      const ultimo = texto(x.ultimo);
      const parada = Date.parse(ultimo.replace(' ', 'T')) < Date.parse(db.agora().slice(0, 19).replace(' ', 'T')) - INATIVO_MS;
      const situacao = x.saida ? 'logout' : (parada ? 'sem_uso' : 'conectado');
      return { usuario: rotulo(x.id_usuario).nome, login: rotulo(x.id_usuario).login, visual_entrada: x.visual_entrada, visual: x.visual, sistema: x.sistema || 'Inno',
        entrada: texto(x.entrada), entrada_aproximada: !!x.entrada_aproximada,
        saida: x.saida ? texto(x.saida) : (parada ? ultimo : ''), situacao, pedidos: x.pedidos, ip: x.ip, navegador: x.navegador };
    }),
  };
}

function rotas(app) {
  const a = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  app.get('/inno/visual/dados/', a(async (req, res) => {
    if (!ehAdmin(req.user)) return res.status(403).json({ erro: 'só administradores' });
    const dias = Math.min(90, Math.max(1, parseInt(req.query.dias, 10) || 7));
    res.json(await relatorio(dias));
  }));
  app.get('/inno/visual/', a(async (req, res) => {
    if (!ehAdmin(req.user)) return res.status(403).send('Só administradores podem ver esta página.');
    await require('../templates').render(res, 'Inno/uso-visual.html', {});
  }));
}

module.exports = { middleware, registraTroca, abreSessao, fechaSessao, rotas, relatorio, visualDe, TROCAS, SESSOES };
