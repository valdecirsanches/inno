'use strict';
/**
 * Auditoria de tudo o que os usuários gravam (2.7.31, só do Inno).
 *
 * Toda consulta que grava no banco (INSERT, UPDATE, DELETE), venha da tela que vier, passa pelo
 * executor do knex. Aqui ele é envolvido: durante um pedido de usuário,
 *   - antes de UPDATE/DELETE, lê as linhas que vão ser atingidas ("antes");
 *   - roda a gravação;
 *   - depois de UPDATE/INSERT, lê as linhas como ficaram ("depois");
 *   - grava em inno_auditoria uma linha por registro atingido: data/hora, usuário, IP, tela
 *     (método e endereço), tabela, operação, id do registro, campos alterados, antes e depois (JSON).
 * O registro da auditoria vai na mesma conexão/transação da gravação: se ela for desfeita, ele
 * também é. Falha na auditoria nunca impede a gravação do usuário (fica no log do servidor).
 * Páginas: /inno/auditoria/ (só administradores).
 */
const { AsyncLocalStorage } = require('async_hooks');
const Runner = require('knex/lib/execution/runner');
const db = require('../db');

const TABELA = 'inno_auditoria';
const LIMITE_LINHAS = 500;          // por comando; acima disso grava as primeiras e anota o total
// tabelas que mudam sozinhas a cada acesso ou que já são registro: não entram
const IGNORA = new Set([TABELA, 'inno_sessoes', 'inno_visual_trocas', 'django_session', 'tb_usuarios_log']);

const contexto = new AsyncLocalStorage();

// nomes como o usuário conhece (os do Django vêm como "tb pacientes")
const NOMES = {
  paciente: 'Pacientes', tb_agendas: 'Agenda (consultas)', tb_anamnese: 'Prontuário: anamnese', tb_atestado: 'Atestados',
  cadastro_empresa: 'Empresa', tb_clinicas: 'Clínicas', tb_conf_exames: 'Modelos de exames', tb_conf_prescricao_remedios: 'Modelos de prescrição (remédios)',
  tb_conf_prescricoes: 'Modelos de prescrição', tb_conf_relatorios: 'Modelos de relatório', tb_config: 'Configurações', convenio: 'Convênios',
  tb_especialidades: 'Especialidades', tb_evolucao: 'Prontuário: evolução', tb_exame_fisico: 'Prontuário: exame físico', tb_exames: 'Exames',
  tb_extra: 'Prontuário: extra', tb_hipotese_diagnostica: 'Prontuário: hipótese diagnóstica', tb_horarios: 'Horários dos médicos', tb_impressao: 'Impressões',
  indices: 'Índices', laudos: 'Laudos', tb_log_new: 'Log antigo', medicos: 'Médicos', tb_usuarios_opcoes: 'Preferências do usuário (AppClinic)',
  tb_opcoes_atestado: 'Opções de atestado', tb_planos: 'Planos de saúde', tb_prescricao_remedios: 'Prescrições (remédios)', tb_prescricoes: 'Prescrições',
  tb_procedimentos: 'Procedimentos', recibos: 'Recibos', tb_relatorios: 'Relatórios', tb_remedios: 'Remédios', tb_senha: 'Senhas', tb_sms: 'SMS',
  tb_usuarios: 'Usuários', tb_whatsapp: 'WhatsApp', tbWhatsappLog: 'WhatsApp (log)', WhatsApp_mensagemprocessada: 'WhatsApp (mensagens recebidas)',
  cid10: 'CID-10', inno_preferencias: 'Preferências do usuário (Inno)', inno_nuvem: 'Arquivos na nuvem',
  tb_usuarios_groups: 'Usuários: grupos', tb_usuarios_user_permissions: 'Usuários: permissões', django_admin_log: 'Admin (log)',
};
// tabela do banco -> { modelo, pk (coluna), nome amigável }
const porTabela = {};
for (const [nome, m] of Object.entries(db.MODELOS)) {
  const pk = (m.campos.find((c) => c.pk) || {}).coluna || 'id';
  porTabela[m.tabela] = { modelo: nome, pk, verbose: NOMES[m.tabela] || m.verbose || nome };
}
const infoTabela = (t) => porTabela[t] || { modelo: '', pk: 'id', verbose: NOMES[t] || t };

// ------------------------------------------------------------------ tabela
let pronta = null;
function garanteTabela() {
  if (!pronta) {
    pronta = (async () => {
      if (await db.knex.schema.hasTable(TABELA)) return;
      await db.knex.schema.createTable(TABELA, (t) => {
        t.increments('id');
        t.datetime('quando').notNullable();
        t.integer('usuario_id').nullable();
        t.string('usuario', 150).nullable();
        t.string('ip', 64).nullable();
        t.string('metodo', 8).nullable();
        t.string('rota', 255).nullable();
        t.string('tabela', 64).notNullable();
        t.string('operacao', 10).notNullable();
        t.string('registro', 64).nullable();
        t.text('alterados').nullable();
        t.text('antes', 'longtext').nullable();
        t.text('depois', 'longtext').nullable();
        t.integer('total').nullable();
        t.index(['quando']);
        t.index(['tabela', 'registro']);
        t.index(['usuario_id', 'quando']);
      });
    })().catch((e) => { pronta = null; throw e; });
  }
  return pronta;
}

// ------------------------------------------------------------------ valores
function limpo(v) {
  if (v === undefined) return null;
  if (Buffer.isBuffer(v)) return `<binário ${v.length} bytes>`;
  if (v instanceof Date) return v.toISOString().replace('T', ' ').slice(0, 19);
  if (typeof v === 'bigint') return String(v);
  return v;
}
function linhaLimpa(r) {
  if (!r || typeof r !== 'object') return r;
  const o = {};
  for (const [k, v] of Object.entries(r)) o[k] = limpo(v);
  return o;
}
// senhas, tokens e chaves não ficam na auditoria (só se mudaram)
const SIGILO = /senha|password|token|secret|segredo|api_?key|apikey|chave_api|hash/i;
function mascara(r) {
  if (!r || typeof r !== 'object') return r;
  const o = {};
  for (const [k, v] of Object.entries(r)) o[k] = SIGILO.test(k) && v != null && v !== '' ? '***' : v;
  return o;
}
const igual = (a, b) => JSON.stringify(limpo(a)) === JSON.stringify(limpo(b));
const json = (x) => (x == null ? null : JSON.stringify(x));

let ultimoErro = 0;
function avisa(e) {
  if (Date.now() - ultimoErro > 60000) { ultimoErro = Date.now(); console.error('[auditoria] não registrou:', e && e.message); }
}

// ------------------------------------------------------------------ quem/onde
function quem() {
  const c = contexto.getStore();
  if (!c) return null;
  const req = c.req;
  // no login, o usuário ainda não está no pedido: entra() o deixa em _auditoriaUsuario
  const u = req.user && req.user.id ? req.user : (req._auditoriaUsuario || null);
  return {
    usuario_id: u ? u.id : (req.session && req.session.uid) || null,
    usuario: u ? String(u.login || u.username || u.nome || u.id).slice(0, 150) : null,
    ip: String((req.headers && (req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim())) || req.ip || '').slice(0, 64) || null,
    metodo: String(req.method || '').slice(0, 8),
    rota: String(req.originalUrl || req.url || '').split('?')[0].slice(0, 255),
  };
}

// ------------------------------------------------------------------ executor
const OPS = { insert: 'insert', update: 'update', del: 'delete', delete: 'delete' };
const runOriginal = Runner.prototype.run;

/** uma consulta auxiliar (não auditada) no mesmo cliente/transação da gravação */
function auxiliar(client) {
  const qb = client.queryBuilder();
  qb._innoSemAuditoria = true;
  return qb;
}

/** as linhas que a gravação vai atingir (mesmo WHERE) */
async function leAtingidas(builder) {
  const sel = builder.clone();
  sel._innoSemAuditoria = true;
  sel._method = 'select';
  delete sel._single.update;
  delete sel._single.insert;
  delete sel._single.counter;
  delete sel._single.returning;
  sel._statements = sel._statements.filter((s) => s.grouping !== 'columns');
  sel.select(`${builder._single.table}.*`);
  if (sel._single.limit == null) sel.limit(LIMITE_LINHAS + 1);
  return sel;
}

Runner.prototype.run = async function runAuditado() {
  const b = this.builder;
  const op = b && OPS[b._method];
  const tab = op && b._single && typeof b._single.table === 'string' ? b._single.table : null;
  const q = (tab && !b._innoSemAuditoria && !IGNORA.has(tab)) ? quem() : null;
  if (!q) return runOriginal.call(this);

  const info = infoTabela(tab);
  let antes = null;
  if (op !== 'insert') {
    try { antes = (await leAtingidas(b)).map(linhaLimpa); } catch (e) { avisa(e); antes = null; }
  }

  const res = await runOriginal.call(this);

  try {
    await garanteTabela();
    const quando = db.agora().slice(0, 19);
    const base = { quando, ...q, tabela: tab, operacao: op };
    const linhas = [];
    if (op === 'insert') {
      const dados = Array.isArray(b._single.insert) ? b._single.insert : [b._single.insert];
      const id = Array.isArray(res) && res.length === 1 && dados.length === 1 ? res[0] : null;
      let gravada = null;
      if (id != null && (typeof id === 'number' || typeof id === 'string')) {
        try { gravada = (await auxiliar(this.client).table(tab).where(info.pk, id).select('*').limit(1))[0] || null; } catch (e) { gravada = null; }
      }
      dados.slice(0, LIMITE_LINHAS).forEach((d, i) => {
        const depois = linhaLimpa(i === 0 && gravada ? gravada : d);
        const reg = depois && depois[info.pk] != null ? depois[info.pk] : (i === 0 ? id : null);
        linhas.push({ ...base, registro: reg == null ? null : String(reg).slice(0, 64), alterados: null, antes: null, depois: json(mascara(depois)), total: dados.length });
      });
    } else if (antes) {
      const lista = antes.slice(0, LIMITE_LINHAS);
      let depoisPorPk = new Map();
      if (op === 'update' && lista.length) {
        const ids = lista.map((r) => r[info.pk]).filter((x) => x != null);
        if (ids.length) {
          try {
            const rs = await auxiliar(this.client).table(tab).whereIn(info.pk, ids).select('*');
            depoisPorPk = new Map(rs.map((r) => [String(r[info.pk]), linhaLimpa(r)]));
          } catch (e) { avisa(e); }
        }
      }
      for (const r of lista) {
        const reg = r[info.pk];
        const depois = op === 'update' ? (depoisPorPk.get(String(reg)) || null) : null;
        const alterados = depois ? Object.keys(depois).filter((k) => !igual(r[k], depois[k])) : null;
        linhas.push({
          ...base, registro: reg == null ? null : String(reg).slice(0, 64),
          alterados: alterados ? alterados.join(',') : null, antes: json(mascara(r)), depois: json(mascara(depois)), total: antes.length,
        });
      }
    }
    for (let i = 0; i < linhas.length; i += 100) {
      await auxiliar(this.client).table(TABELA).insert(linhas.slice(i, i + 100));
    }
  } catch (e) { avisa(e); }
  return res;
};

// ------------------------------------------------------------------ pedidos
/** guarda o pedido para a auditoria saber quem gravou (antes das rotas, depois do usuário) */
function middleware(req, res, next) { contexto.run({ req }, next); }

const ehAdmin = (u) => !!(u && u.id && (u.is_superuser === true || u.is_superuser === 1 || String(u.is_superuser) === 'True' || String(u.administrador) === 'True' || u.administrador === true || u.administrador === 1));

async function pesquisa(f) {
  await garanteTabela();
  const q = db.knex(TABELA);
  if (f.de) q.where('quando', '>=', `${f.de} 00:00:00`);
  if (f.ate) q.where('quando', '<=', `${f.ate} 23:59:59`);
  if (f.usuario) q.where((w) => w.where('usuario', 'like', `%${f.usuario}%`).orWhere('usuario_id', /^\d+$/.test(f.usuario) ? Number(f.usuario) : -1));
  if (f.tabela) q.where('tabela', f.tabela);
  if (f.operacao) q.where('operacao', f.operacao);
  if (f.registro) q.where('registro', String(f.registro));
  if (f.texto) q.where((w) => w.where('antes', 'like', `%${f.texto}%`).orWhere('depois', 'like', `%${f.texto}%`));
  const pagina = Math.max(1, parseInt(f.pagina, 10) || 1);
  const porPagina = 100;
  const total = Number(((await q.clone().count({ n: '*' }))[0] || {}).n || 0);
  const rs = await q.clone().select('id', 'quando', 'usuario_id', 'usuario', 'ip', 'metodo', 'rota', 'tabela', 'operacao', 'registro', 'alterados', 'total', 'antes', 'depois')
    .orderBy('id', 'desc').limit(porPagina).offset((pagina - 1) * porPagina);
  const itens = rs.map((r) => {
    const a = r.antes ? JSON.parse(r.antes) : null;
    const d = r.depois ? JSON.parse(r.depois) : null;
    const ref = d || a || {};
    const resumo = ref.paciente || ref.nome || ref.username || ref.descricao || '';
    const alt = r.alterados ? r.alterados.split(',').filter(Boolean) : [];
    return {
      id: r.id, quando: String(r.quando).replace('T', ' ').slice(0, 19), usuario: r.usuario || (r.usuario_id ? `#${r.usuario_id}` : '(sem login)'),
      ip: r.ip, tela: `${r.metodo} ${r.rota}`, tabela: r.tabela, tabela_nome: infoTabela(r.tabela).verbose, operacao: r.operacao,
      registro: r.registro, resumo: String(resumo).slice(0, 80), total: r.total,
      mudancas: alt.slice(0, 30).map((k) => ({ campo: k, antes: a ? a[k] : null, depois: d ? d[k] : null })),
    };
  });
  const tabelas = (await db.knex(TABELA).distinct('tabela').orderBy('tabela')).map((r) => ({ tabela: r.tabela, nome: infoTabela(r.tabela).verbose }));
  return { total, pagina, paginas: Math.max(1, Math.ceil(total / porPagina)), itens, tabelas };
}

function rotas(app) {
  const a = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  app.get('/inno/auditoria/dados/', a(async (req, res) => {
    if (!ehAdmin(req.user)) return res.status(403).json({ erro: 'só administradores' });
    res.json(await pesquisa(req.query || {}));
  }));
  app.get('/inno/auditoria/registro/:id/', a(async (req, res) => {
    if (!ehAdmin(req.user)) return res.status(403).json({ erro: 'só administradores' });
    await garanteTabela();
    const r = await db.knex(TABELA).where('id', Number(req.params.id) || 0).first();
    if (!r) return res.status(404).json({ erro: 'não encontrado' });
    res.json({ ...r, quando: String(r.quando).replace('T', ' ').slice(0, 19), tabela_nome: infoTabela(r.tabela).verbose,
      antes: r.antes ? JSON.parse(r.antes) : null, depois: r.depois ? JSON.parse(r.depois) : null });
  }));
  app.get('/inno/auditoria/', a(async (req, res) => {
    if (!ehAdmin(req.user)) return res.status(403).send('Só administradores podem ver esta página.');
    await require('../templates').render(res, 'Inno/auditoria.html', {});
  }));
}

module.exports = { middleware, rotas, garanteTabela, pesquisa, contexto, TABELA };
