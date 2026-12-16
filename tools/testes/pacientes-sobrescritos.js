// Ferramenta tools/manutencao/pacientes-sobrescritos.js: acha no log a ficha gravada por cima
// de outro paciente e restaura (paciente antigo de volta, pessoa nova num cadastro novo).
const { execFileSync } = require('child_process');
const path = require('path');
const base = require('./base');
const FERR = path.join(__dirname, '..', 'manutencao', 'pacientes-sobrescritos.js');
(async () => {
  const t = await base();
  try {
    await t.entra();
    const salva = async (id, campos) => (await t.vai('/cadastros/paciente/SalvaPaciente/', {
      method: 'POST', body: t.corpo({ form: t.corpo(campos), paciente: String(id), confirma_nome: '1' }) })).json();
    const comum = { sexo: 'F', data_nasc: '1990-01-02' };
    const A = (await salva(0, Object.assign({ id: 0, codigo: '1', paciente: 'MARIA ANTIGA SOUZA', celular: '11911111111' }, comum))).success;
    // gravação por cima (como antes da 2.4.23): os dados de outra pessoa no ID de A
    await salva(A.id, Object.assign({ id: A.id, codigo: String(A.codigo), paciente: 'JOSE NOVO LIMA', celular: '11922222222' }, comum));
    const roda = (...a) => execFileSync('node', [FERR, ...a], { env: process.env, encoding: 'utf8' });
    let logId;
    await t.confere('lista a troca de nome', () => {
      const s = roda();
      const m = s.match(/log (\d+)\s.*MARIA ANTIGA SOUZA\s+->\s+JOSE NOVO LIMA/);
      if (!m) throw new Error(s);
      logId = m[1];
    });
    await t.confere('sem --confirma não muda nada', () => {
      roda('--restaura', logId);
      if (t.sq.prepare('select paciente from paciente where id=?').get(A.id).paciente !== 'JOSE NOVO LIMA') throw new Error('mudou');
    });
    await t.confere('restaura: A volta a ser Maria e José ganha cadastro próprio', () => {
      const s = roda('--restaura', logId, '--confirma');
      const a = t.sq.prepare('select paciente, celular from paciente where id=?').get(A.id);
      const j = t.sq.prepare("select id, codigo, celular from paciente where paciente='JOSE NOVO LIMA'").all();
      if (a.paciente !== 'MARIA ANTIGA SOUZA' || a.celular !== '11911111111') throw new Error(JSON.stringify(a) + s);
      if (j.length !== 1 || j[0].celular !== '11922222222' || j[0].id === A.id) throw new Error(JSON.stringify(j));
      require('fs').unlinkSync(path.join(__dirname, '..', '..', `pacientes-sobrescritos-${logId}.json`));
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
