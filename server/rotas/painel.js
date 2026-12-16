'use strict';
/**
 * Painel (Tarefas/Painel) e logs de auditoria (logs/views.py do AppClinic).
 *   /painel/          tela do painel de senhas (PainelView)
 *   /logs/painel/     lista de tb_usuarios_log (logs_dashboard)
 *   /logs/gerenciar/  gerenciar_logs: no AppClinic a view pede o template
 *                     "logs_dashboard.html", que não existe (o arquivo está em
 *                     logs/), e a página sempre dá erro 500. O Inno faz igual.
 */
const config = require('../config');
const db = require('../db');
const { render } = require('../templates');
const { erroPython } = require('../util/orm');
const { formata } = require('../util/formato-data');
const { pyJsonLoads: jsonLoads, pyReprJson: repr, pyBool: verdadeiro, pyStrValor: str } = require('../util/python');

const a = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
/** valor do JSONField como o Django lê do banco (texto inválido continua texto) */
function valorJson(cru) {
  if (cru === null || cru === undefined) return null;
  if (typeof cru !== 'string') return cru;          // driver que já devolveu o objeto
  try { return jsonLoads(cru); } catch (e) { return cru; }
}

module.exports = function (app) {
  app.get('/painel/', a(async (req, res) => {
    await render(res, 'Tarefas/Painel.html', {
      host: config.bancoExibido.host, db: config.bancoExibido.nome, usuario: req.user,
      data: formata(db.hoje(), 'j \\d\\e F \\d\\e Y'),
    });
  }));

  app.get('/logs/painel/', a(async (req, res) => {
    const L = db.modelo('UserLog');
    const col = (at) => db.coluna('UserLog', at);
    // O AppClinic carrega o log inteiro numa página só: com o volume de hoje o navegador trava.
    // O Inno (2.7.33/2.7.34) aplica os filtros que a tela já tinha (usuário e período, antes
    // ignorados) e mostra o log em páginas de POR_PAGINA registros, do mais novo para o mais velho.
    const POR_PAGINA = 100;
    const g = (k) => String(req.GET.get(k) || '').trim();
    const dataOk = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '');
    const usuarioSel = /^\d+$/.test(g('usuario')) ? g('usuario') : '';
    const dataInicio = dataOk(g('data_inicio'));
    const dataFim = dataOk(g('data_fim'));
    const pagina = Math.max(1, parseInt(g('pagina'), 10) || 1);
    const q = db.tabela('UserLog');
    if (dataInicio) q.where(col('created_at'), '>=', `${dataInicio} 00:00:00`);
    if (dataFim) q.where(col('created_at'), '<=', `${dataFim} 23:59:59`);
    if (usuarioSel) q.where(col('user_id'), Number(usuarioSel));
    // pela chave (id): o MySQL lê só o pedaço da página (created_at não tem índice); um a mais
    // diz se há próxima página (contar tudo a cada página leria a tabela inteira)
    const crus = await q.orderBy(col('id'), 'desc').offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA + 1);
    const temProxima = crus.length > POR_PAGINA;
    if (temProxima) crus.length = POR_PAGINA;
    // endereço de outra página, com os mesmos filtros
    const filtros = new URLSearchParams();
    if (usuarioSel) filtros.set('usuario', usuarioSel);
    if (dataInicio) filtros.set('data_inicio', dataInicio);
    if (dataFim) filtros.set('data_fim', dataFim);
    const linkPagina = (n) => { const f = new URLSearchParams(filtros); if (n > 1) f.set('pagina', String(n)); const t = f.toString(); return `/logs/painel/${t ? `?${t}` : ''}`; };
    // na página, na ordem do AppClinic (created_at, do mais novo para o mais velho)
    const quando = (c) => String(c[col('created_at')] || '');
    crus.sort((x, y) => (quando(x) < quando(y) ? 1 : quando(x) > quando(y) ? -1 : 0));
    // str(log.user) = login (USERNAME_FIELD); usuário que sumiu: o Django engole o DoesNotExist e imprime ''
    const logins = new Map(db.linhas('TbUsuario', await db.tabela('TbUsuario').select(db.coluna('TbUsuario', 'id'), db.coluna('TbUsuario', 'login')))
      .map((u) => [u.id, u.login]));
    const logs = crus.map((cru) => {
      const l = db.linha('UserLog', Object.assign({}, cru, { [L._porAtributo.data.coluna]: null }));
      const dado = valorJson(cru[L._porAtributo.data.coluna]);
      l.data = verdadeiro(dado) ? str(dado) : '';
      l.user = l.user_id === null || l.user_id === undefined ? null : (logins.has(l.user_id) ? logins.get(l.user_id) : '');
      return l;
    });
    const usuarios = db.linhas('TbUsuario', await db.tabela('TbUsuario').orderBy(db.coluna('TbUsuario', 'login')))
      .map((u) => ({ id: u.id, username: u.login, nome: u.nome }));
    await render(res, 'logs/logs_dashboard.html', {
      logs, usuarios, usuario_selecionado: usuarioSel, data_inicio: dataInicio, data_fim: dataFim,
      paginacao: {
        pagina, por_pagina: POR_PAGINA, de: crus.length ? (pagina - 1) * POR_PAGINA + 1 : 0, ate: crus.length ? (pagina - 1) * POR_PAGINA + crus.length : 0,
        anterior: pagina > 1 ? linkPagina(pagina - 1) : '', proxima: temProxima ? linkPagina(pagina + 1) : '', primeira: pagina > 2 ? linkPagina(1) : '',
      },
    });
  }));

  app.get('/logs/gerenciar/', a(async () => {
    throw erroPython('TemplateDoesNotExist: logs_dashboard.html');
  }));
};
