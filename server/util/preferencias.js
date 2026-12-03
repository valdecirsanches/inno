'use strict';
/**
 * Preferências de cada usuário (só do Inno): estilo do menu lateral, da tela de pacientes e do prontuário.
 * Ficam na tabela inno_preferencias (criada aqui na primeira vez, como a inno_nuvem), para valer
 * em qualquer computador em que o usuário entrar. Chaves e valores aceitos estão em PERMITIDAS.
 */
const db = require('../db');

const TABELA = 'inno_preferencias';
const PERMITIDAS = { menu: ['classico', 'moderno'], tela_paciente: ['classica', 'moderna'], tela_prontuario: ['classica', 'moderna'] };

let pronta = null;
function garanteTabela() {
  if (!pronta) {
    pronta = (async () => {
      if (await db.knex.schema.hasTable(TABELA)) return;
      await db.knex.schema.createTable(TABELA, (t) => {
        t.integer('id_usuario').notNullable();
        t.string('chave', 50).notNullable();
        t.string('valor', 100);
        t.dateTime('alterado_em');
        t.primary(['id_usuario', 'chave']);
      });
    })().catch((e) => { pronta = null; throw e; });
  }
  return pronta;
}

const cache = new Map();

/** { menu: 'moderno', ... } do usuário (vazio se não escolheu ou se a tabela não pôde ser criada) */
async function le(idUsuario) {
  if (!idUsuario) return {};
  if (cache.has(idUsuario)) return cache.get(idUsuario);
  let out = {};
  try {
    await garanteTabela();
    for (const l of await db.knex(TABELA).where('id_usuario', idUsuario)) out[l.chave] = l.valor;
  } catch (e) { out = {}; }
  cache.set(idUsuario, out);
  return out;
}

async function grava(idUsuario, chave, valor, req) {
  if (!idUsuario || !PERMITIDAS[chave] || !PERMITIDAS[chave].includes(valor)) return false;
  await garanteTabela();
  // troca do visual (menu): vai para o histórico de uso do visual moderno
  if (chave === 'menu' && req) {
    const antes = (await le(idUsuario)).menu || 'classico';
    if (antes !== valor) await require('./uso-visual').registraTroca(req, antes, valor);
  }
  const agora = db.agora().slice(0, 19);
  const n = await db.knex(TABELA).where({ id_usuario: idUsuario, chave }).update({ valor, alterado_em: agora });
  if (!n) await db.knex(TABELA).insert({ id_usuario: idUsuario, chave, valor, alterado_em: agora });
  cache.delete(idUsuario);
  return true;
}

module.exports = { le, grava, PERMITIDAS };
