'use strict';
/**
 * Sessão (cookie assinado "inno_sessao", 2 semanas como o Django) e usuário
 * logado em req.user / res.locals.user, com os mesmos dados que os templates
 * liam do Django: login, nome, fk_clinica.nome, release, hostdb, database...
 */
const cookieSession = require('cookie-session');
const config = require('../config');
const db = require('../db');
const { hashDaSessao } = require('./senhas');
const versoes = require('../util/versoes');
const preferencias = require('../util/preferencias');

const sessao = cookieSession({
  name: 'inno_sessao',
  keys: [config.segredo || 'troque-o-SECRET_KEY-no-.env'],
  maxAge: 1209600 * 1000,
  sameSite: 'lax',
  httpOnly: true,
});

async function carregaUsuario(id) {
  const u = await db.busca('TbUsuario', { id });
  if (!u) return null;
  u.fk_clinica = u.fk_clinica_id ? await db.busca('TbClinica', { id: u.fk_clinica_id }) : null;
  u.fk_medico = u.fk_medico_id ? await db.busca('TbMedicos', { id: u.fk_medico_id }) : null;
  u.release = versoes.vigente().atual;
  u.release_aviso = versoes.vigente().aviso;
  u.hostdb = config.bancoExibido.host;
  u.database = config.bancoExibido.nome;
  u.is_authenticated = true;
  u.pk = u.id;
  u.inno = await preferencias.le(u.id);   // preferências do Inno (menu, tela de pacientes)
  return u;
}

const ANONIMO = Object.freeze(Object.defineProperties({ is_authenticated: false }, {
  release: { enumerable: true, get: () => versoes.vigente().atual },
  release_aviso: { enumerable: true, get: () => versoes.vigente().aviso },
}));

async function usuario(req, res, next) {
  try {
    req.user = ANONIMO;
    const s = req.session;
    if (s && s.uid) {
      const u = await carregaUsuario(s.uid);
      // senha trocada (ou usuário desativado): a sessão deixa de valer
      if (u && u.is_active && s.hash === hashDaSessao(u.password, config.segredo)) {
        req.user = u;
        // Os 14 dias contam do último uso, não do login (no Django contavam do login, e a
        // sessão caía no meio do trabalho: o que estava digitado se perdia). Renova o
        // cookie no máximo uma vez por hora.
        const hora = Math.floor(Date.now() / 3600000);
        if (s.h !== hora) s.h = hora;
      } else req.session = null;
    }
    res.locals.user = req.user;
    next();
  } catch (e) { next(e); }
}

function entra(req, u) {
  req.session = { uid: u.id, hash: hashDaSessao(u.password, config.segredo) };
  req._auditoriaUsuario = u;   // a auditoria do login sabe quem entrou
}

function sai(req) { req.session = null; }

module.exports = { sessao, usuario, entra, sai, carregaUsuario };
