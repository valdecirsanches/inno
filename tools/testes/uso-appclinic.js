// Entradas e saídas pelo AppClinic aparecem na página /inno/visual/ do Inno (2.7.21).
// Sobe o Django (AppClinic) e o Inno no mesmo banco de teste; login, uso e logout pelo Django.
// Uso: node tools/testes/uso-appclinic.js ../appclinic ~/venv-dj/bin/python
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const R = path.join(__dirname, '..', '..');
const APPCLINIC = path.resolve(process.argv[2] || path.join(R, '..', 'appclinic'));
const PY = process.argv[3] || 'python3';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uso-app-'));
const arq = path.join(tmp, 'banco.sqlite3');
Object.assign(process.env, { DB_CLIENT: 'better-sqlite3', DB_FILE: arq, SECRET_KEY: 'x'.repeat(40), DEBUG: '', DB_NAME: 'teste', MEDIA_ROOT: path.join(tmp, 'media') });
const { montaBanco } = require('./base');
const sq = montaBanco(arq);
sq.exec(`CREATE TABLE IF NOT EXISTS auth_group (id INTEGER PRIMARY KEY, name TEXT);
  CREATE TABLE IF NOT EXISTS auth_permission (id INTEGER PRIMARY KEY, name TEXT, content_type_id INTEGER, codename TEXT);
  CREATE TABLE IF NOT EXISTS auth_group_permissions (id INTEGER PRIMARY KEY, group_id INTEGER, permission_id INTEGER);
  CREATE TABLE IF NOT EXISTS django_content_type (id INTEGER PRIMARY KEY, app_label TEXT, model TEXT);
  UPDATE tb_usuarios SET is_superuser = 1, administrador = 'True';`);

const porta = () => new Promise((ok) => { const s = require('net').createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
function cliente(base) {
  const ck = {};
  return async (metodo, url, corpo = null) => {
    const h = { cookie: Object.entries(ck).map(([k, v]) => `${k}=${v}`).join('; '), 'x-csrftoken': ck.csrftoken || '', referer: base + '/', accept: 'text/html,application/json' };
    let body;
    if (corpo) { h['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(corpo).toString(); }
    const r = await fetch(base + url, { method: metodo, headers: h, body, redirect: 'manual' });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v === '""' || v === '') delete ck[kv.slice(0, i)]; else ck[kv.slice(0, i)] = v; }
    return { status: r.status, texto: await r.text() };
  };
}
let ok = 0;
const confere = async (nome, fn) => { await fn(); ok++; console.log('ok -', nome); };

(async () => {
  const [pDj, pIn] = [await porta(), await porta()];
  const app = require(R + '/server/index.js');
  const srv = await new Promise((r) => { const s = app.listen(pIn, () => r(s)); });
  const I = cliente(`http://127.0.0.1:${pIn}`);
  await I('GET', '/login/'); await I('POST', '/login/', { username: 'u', password: 's' });
  await I('GET', '/inno/visual/dados/');   // cria as tabelas (como no servidor de verdade)
  const dj = spawn(PY, ['manage.py', 'runserver', `127.0.0.1:${pDj}`, '--noreload', '--nothreading'], {
    cwd: APPCLINIC, stdio: ['ignore', 'ignore', fs.openSync(path.join(tmp, 'django.log'), 'w')],
    env: Object.assign({}, process.env, { DJ_DB: arq, DJ_MEDIA: path.join(tmp, 'media-dj'), DJANGO_SETTINGS_MODULE: 'teste_settings', PYTHONPATH: `${path.join(R, 'tools', 'comparacao')}:${APPCLINIC}`, PYTHONIOENCODING: 'utf-8' }),
  });
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${pDj}/login/`); break; } catch (e) { await new Promise((r) => setTimeout(r, 300)); } }
    const D = cliente(`http://127.0.0.1:${pDj}`);
    const dados = async () => JSON.parse((await I('GET', '/inno/visual/dados/?dias=7')).texto);
    const doApp = (d) => d.sessoes.filter((s) => s.sistema === 'AppClinic');

    await confere('login pelo AppClinic abre a sessão (sistema AppClinic, hora exata)', async () => {
      await D('GET', '/login/');
      const r = await D('POST', '/login/', { username: 'u', password: 's' });
      if (r.status !== 302) throw new Error('login no Django: ' + r.status);
      await D('GET', '/agenda/consultas/');
      const s = doApp(await dados());
      if (s.length !== 1 || s[0].entrada_aproximada || s[0].situacao !== 'conectado' || s[0].visual !== 'classico') throw new Error(JSON.stringify(s));
    });
    await confere('quem está no AppClinic aparece "usando" na situação, com o sistema', async () => {
      const d = await dados();
      const eu = d.situacao.find((x) => x.login === 'u');
      if (!eu.online || eu.ultimo_sistema === '' || !eu.ultimo_login) throw new Error(JSON.stringify(eu));
    });
    await confere('logout pelo AppClinic fecha a sessão', async () => {
      await D('GET', '/logout/');
      const s = doApp(await dados());
      if (s.length !== 1 || s[0].situacao !== 'logout' || !s[0].saida) throw new Error(JSON.stringify(s));
    });
    await confere('as sessões do Inno continuam marcadas como Inno', async () => {
      const s = (await dados()).sessoes.filter((x) => x.sistema === 'Inno');
      if (s.length !== 1) throw new Error(JSON.stringify(s));
    });
    console.log(`\n${ok} conferências ok`);
  } catch (e) {
    console.log('FALHOU:', e.message); console.log(fs.readFileSync(path.join(tmp, 'django.log'), 'utf8').split('\n').slice(-15).join('\n')); process.exitCode = 1;
  } finally { dj.kill(); srv.close(); setTimeout(() => process.exit(), 200); }
})();
