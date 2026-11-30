#!/usr/bin/env node
'use strict';
/**
 * Pacientes gravados por cima de outros (até a 2.4.23, uma ficha nova podia ser salva no
 * paciente aberto antes). O log de auditoria (tb_usuarios_log) guarda o antes e o depois de
 * cada alteração: um cadastro que teve o NOME trocado é a marca de uma ficha gravada por cima.
 *
 *   node tools/manutencao/pacientes-sobrescritos.js                lista as trocas de nome (não muda nada)
 *   node tools/manutencao/pacientes-sobrescritos.js --todos        lista também as que parecem só correção
 *   node tools/manutencao/pacientes-sobrescritos.js --mostra 123   detalhes do registro 123 do log
 *   node tools/manutencao/pacientes-sobrescritos.js --restaura 123                mostra o que vai fazer
 *   node tools/manutencao/pacientes-sobrescritos.js --restaura 123 --confirma     faz
 *        [--move-consultas=10,11]   consultas da agenda que são da pessoa nova (veja no --mostra)
 *
 * Restaurar o registro 123 do log:
 *   1. cria um paciente novo com os dados que estão hoje no cadastro (os que foram digitados
 *      por cima), com o próximo código da clínica;
 *   2. devolve ao paciente antigo os valores de antes daquela alteração (só os campos que ela mudou);
 *   3. com --move-consultas, passa as consultas indicadas para o paciente novo.
 * Antes de mexer, grava uma cópia do cadastro atual em pacientes-sobrescritos-<log>.json.
 * Usa o banco do .env do Inno (o mesmo do AppClinic).
 */
const fs = require('fs');
const path = require('path');
process.chdir(path.join(__dirname, '..', '..'));
const db = require('../../server/db');

const P = 'TbPacientes';
const LOG = db.modelo('UserLog').tabela;
const cl = (x) => db.coluna('UserLog', x);
const arg = (nome) => { const i = process.argv.indexOf(nome); return i >= 0 ? process.argv[i + 1] : null; };
const opc = (nome) => { const a = process.argv.find((x) => x.startsWith(`${nome}=`)); return a ? a.slice(nome.length + 1) : null; };

function dados(l) {
  let d = l.data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
  return d && typeof d === 'object' ? d : { antes: {}, depois: {} };
}
const quando = (x) => (x instanceof Date ? x.toISOString().replace('T', ' ').slice(0, 16) : String(x || '').slice(0, 16));
const palavras = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter((w) => w.length > 2);
/** troca de nome que parece outra pessoa (nenhuma palavra em comum), e não só correção */
function outraPessoa(a, b) { const pa = palavras(a); return !palavras(b).some((w) => pa.includes(w)); }

async function trocasDeNome() {
  const linhas = await db.knex(LOG).where(cl('model_name'), P).where(cl('action'), 'Alteração de registro')
    .orderBy(cl('created_at'), 'desc');
  const out = [];
  for (const l of linhas) {
    const d = dados(l);
    if (!d.antes || !('paciente' in d.antes)) continue;
    out.push({ id: l.id, quando: l[cl('created_at')], usuario: l[cl('user')], paciente: l[cl('object_id')], antes: d.antes, depois: d.depois });
  }
  return out;
}

async function nomeUsuario(id) {
  if (!id) return '-';
  const u = await db.busca('TbUsuario', { id });
  return u ? u.login || u.first_name || String(id) : String(id);
}

async function registro(logId) {
  const l = await db.knex(LOG).where('id', logId).first();
  if (!l || l[cl('model_name')] !== P) throw new Error(`o registro ${logId} do log não é de paciente`);
  const d = dados(l);
  return { id: l.id, quando: l[cl('created_at')], usuario: l[cl('user')], paciente: parseInt(l[cl('object_id')], 10), antes: d.antes || {}, depois: d.depois || {} };
}

/** valores do log (chave = nome do campo) para atributos do modelo */
function doLog(valores) {
  const m = db.modelo(P), out = {};
  for (const c of m.campos) if (c.nome in valores && !c.pk) out[c.atributo] = valores[c.nome];
  return out;
}

async function consultasDe(pacienteId) {
  const A = db.modelo('TbAgendaCons').tabela, ca = (x) => db.coluna('TbAgendaCons', x);
  return db.knex(A).where(ca('fk_paciente_id'), pacienteId).orderBy(ca('data'))
    .select({ id: 'id', data: ca('data'), hora: ca('hora'), status: ca('status') });
}

(async () => {
  const mostra = arg('--mostra'), restaura = arg('--restaura');
  if (!mostra && !restaura) {
    const todos = process.argv.includes('--todos');
    const l = (await trocasDeNome()).filter((x) => todos || outraPessoa(x.antes.paciente, x.depois.paciente));
    if (!l.length) console.log(todos ? 'Nenhuma troca de nome de paciente no log.' : 'Nenhum paciente com o nome trocado por outro (use --todos para ver também as correções).');
    for (const x of l) {
      console.log(`log ${String(x.id).padEnd(8)} ${quando(x.quando)}  ${String(await nomeUsuario(x.usuario)).padEnd(12)} paciente ${String(x.paciente).padEnd(7)} ${x.antes.paciente}  ->  ${x.depois.paciente}`);
    }
    if (l.length) console.log('\nDetalhes: --mostra <log>   Restaurar: --restaura <log> (e --confirma para fazer)');
    return;
  }
  const r = await registro(mostra || restaura);
  const atual = await db.busca(P, { id: r.paciente });
  if (!atual) throw new Error(`o paciente ${r.paciente} não existe mais`);
  console.log(`Log ${r.id}: ${quando(r.quando)} por ${await nomeUsuario(r.usuario)} no paciente ${r.paciente} (código ${atual.codigo})`);
  console.log('Campos alterados (antes -> gravado):');
  for (const k of Object.keys(r.antes)) console.log(`  ${k.padEnd(16)} ${JSON.stringify(r.antes[k])} -> ${JSON.stringify(r.depois[k])}`);
  const posteriores = await db.knex(LOG).where(cl('model_name'), P).where(cl('object_id'), String(r.paciente)).where('id', '>', r.id).count({ n: 'id' }).first();
  if (posteriores && Number(posteriores.n)) console.log(`Atenção: o paciente teve mais ${posteriores.n} alteração(ões) depois deste registro (veja no log).`);
  console.log(`\nConsultas na agenda do paciente ${r.paciente} (as de ${quando(r.quando).slice(0, 10)} em diante podem ser da pessoa nova):`);
  for (const c of await consultasDe(r.paciente)) {
    const d = c.data instanceof Date ? c.data.toISOString().slice(0, 10) : String(c.data).slice(0, 10);
    console.log(`  consulta ${String(c.id).padEnd(8)} ${d} ${String(c.hora || '').slice(0, 5)} ${c.status}${d >= quando(r.quando).slice(0, 10) ? '   <- depois da troca' : ''}`);
  }
  if (mostra) return;

  const mover = (opc('--move-consultas') || '').split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0);
  const voltar = doLog(r.antes);
  console.log('\nVai fazer:');
  console.log(`  1. criar um paciente novo com os dados de hoje do ${r.paciente} (${atual.paciente})`);
  console.log(`  2. devolver ao paciente ${r.paciente}: ${Object.entries(voltar).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ')}`);
  if (mover.length) console.log(`  3. passar as consultas ${mover.join(', ')} para o paciente novo`);
  if (!process.argv.includes('--confirma')) { console.log('\nNada foi mudado. Para fazer: acrescente --confirma'); return; }

  const copia = `pacientes-sobrescritos-${r.id}.json`;
  fs.writeFileSync(copia, JSON.stringify({ log: r, paciente_antes_da_restauracao: atual }, null, 2));
  await db.knex.transaction(async (trx) => {
    const T = db.modelo(P).tabela;
    const novo = Object.assign({}, atual);
    delete novo.id;
    const q = trx(T).max({ maior: db.coluna(P, 'codigo') });
    if (atual.fk_clinica_id === null || atual.fk_clinica_id === undefined) q.whereNull(db.coluna(P, 'fk_clinica_id'));
    else q.where(db.coluna(P, 'fk_clinica_id'), atual.fk_clinica_id);
    const mx = await q.first();
    novo.codigo = (Number(mx && mx.maior) || 0) + 1;
    const ins = await trx(T).insert(db.paraColunas(P, novo));
    let novoId = Array.isArray(ins) ? ins[0] : ins;
    if (novoId && typeof novoId === 'object') novoId = Object.values(novoId)[0];
    await trx(T).where('id', r.paciente).update(db.paraColunas(P, voltar));
    if (mover.length) {
      const A = db.modelo('TbAgendaCons').tabela;
      await trx(A).whereIn('id', mover).where(db.coluna('TbAgendaCons', 'fk_paciente_id'), r.paciente)
        .update({ [db.coluna('TbAgendaCons', 'fk_paciente_id')]: novoId });
    }
    console.log(`\nFeito. Paciente novo: id ${novoId}, código ${novo.codigo} (${novo.paciente}). Paciente ${r.paciente} restaurado.`);
    console.log(`Cópia do cadastro antes da restauração: ${path.resolve(copia)}`);
  });
})().then(() => db.knex.destroy()).catch(async (e) => { console.error('Erro:', e.message); try { await db.knex.destroy(); } catch (x) { /* */ } process.exit(1); });
