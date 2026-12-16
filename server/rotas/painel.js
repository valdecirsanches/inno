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
    // O Inno (2.7.33) aplica os filtros que a tela já tinha (usuário e período, antes ignorados),
    // abre nos últimos 7 dias e mostra no máximo LIMITE_LOGS registros, os mais recentes, com aviso.
    const LIMITE_LOGS = 1000;
    const g = (k) => String(req.GET.get(k) || '').trim();
    const dataOk = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '');
    const usuarioSel = /^\d+$/.test(g('usuario')) ? g('usuario') : '';
    let dataInicio = dataOk(g('data_inicio'));
    const dataFim = dataOk(g('data_fim'));
    const filtrou = !!(usuarioSel || dataInicio || dataFim || req.GET.has('data_inicio'));
    if (!filtrou) {
      const d = new Date(`${db.hoje()}T12:00:00`); d.setDate(d.getDate() - 6);
      dataInicio = d.toISOString().slice(0, 10);
    }
    const q = db.tabela('UserLog');
    if (dataInicio) q.where(col('created_at'), '>=', `${dataInicio} 00:00:00`);
    if (dataFim) q.where(col('created_at'), '<=', `${dataFim} 23:59:59`);
    if (usuarioSel) q.where(col('user_id'), Number(usuarioSel));
    // os mais recentes pela chave (id): o MySQL lê só o fim da tabela (created_at não tem índice);
    // depois, na ordem do AppClinic (created_at, do mais novo para o mais velho)
    const crus = await q.orderBy(col('id'), 'desc').limit(LIMITE_LOGS + 1);
    const cortado = crus.length > LIMITE_LOGS;
    if (cortado) crus.length = LIMITE_LOGS;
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
      limite_logs: LIMITE_LOGS, logs_cortados: cortado, logs_padrao: !filtrou,
    });
  }));

  app.get('/logs/gerenciar/', a(async () => {
    throw erroPython('TemplateDoesNotExist: logs_dashboard.html');
  }));
};
