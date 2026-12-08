// Uso do visual moderno (só do Inno): trocas de visual, entrou/saiu por dia, quem está usando agora
// e a página /inno/visual/ (só administradores).
const base = require('./base');
(async () => {
  const t = await base({ antesDoServidor: (sq) => sq.exec("UPDATE tb_usuarios SET is_superuser = 1, administrador = 'True'") });
  try {
    await t.entra();
    const grava = async (valor) => t.vai('/inno/preferencias/', { method: 'POST', body: t.corpo({ chave: 'menu', valor }) });
    const tela = async (u) => (await t.vai(u, { headers: { accept: 'text/html', 'x-requested-with': '' } })).text();
    const dados = async () => (await t.vai('/inno/visual/dados/?dias=7')).json();

    await t.confere('trocas de visual vão para o histórico (e repetir a mesma escolha não conta)', async () => {
      await grava('moderno'); await grava('moderno'); await grava('classico'); await grava('moderno');
      const d = await dados();
      const ts = d.trocas.map((x) => `${x.de}>${x.para}`);
      if (JSON.stringify(ts) !== JSON.stringify(['classico>moderno', 'moderno>classico', 'classico>moderno'])) throw new Error(JSON.stringify(ts));
      if (!d.trocas[0].usuario || !d.trocas[0].quando) throw new Error(JSON.stringify(d.trocas[0]));
    });
    await t.confere('situação atual: visual escolhido, desde quando e usando agora (com a tela)', async () => {
      await tela('/agenda/consultas/');
      const d = await dados();
      const eu = d.situacao.find((s) => s.online);
      if (!eu || eu.visual !== 'moderno' || eu.agora_visual !== 'moderno' || eu.agora_tela !== '/agenda/consultas/' || !eu.desde) throw new Error(JSON.stringify(eu));
      if (d.resumo.moderno < 1 || d.resumo.online_moderno !== 1) throw new Error(JSON.stringify(d.resumo));
    });
    await t.confere('login abre a sessão com a hora exata da entrada; segue "conectado"', async () => {
      const d = await dados();
      if (d.sessoes.length !== 1 || d.sessoes[0].entrada_aproximada || d.sessoes[0].situacao !== 'conectado' || d.sessoes[0].saida || d.sessoes[0].pedidos < 1) throw new Error(JSON.stringify(d.sessoes));
    });
    await t.confere('Logout fecha a sessão; o novo login abre outra, com o visual da entrada', async () => {
      await t.vai('/logout/');
      await t.entra();
      await tela('/cadastros/paciente/');
      const d = await dados();
      const [nova, velha] = d.sessoes;
      if (d.sessoes.length !== 2) throw new Error(JSON.stringify(d.sessoes));
      if (velha.situacao !== 'logout' || !velha.saida) throw new Error(JSON.stringify(velha));
      if (nova.situacao !== 'conectado' || nova.entrada_aproximada || nova.visual_entrada !== 'moderno' || !/Node|outro/.test(nova.navegador || 'outro')) throw new Error(JSON.stringify(nova));
    });
    await t.confere('troca de visual no meio da sessão aparece (entrou no moderno, está no clássico)', async () => {
      await grava('classico'); await tela('/cadastros/paciente/');
      const d = await dados();
      if (d.sessoes[0].visual_entrada !== 'moderno' || d.sessoes[0].visual !== 'classico') throw new Error(JSON.stringify(d.sessoes[0]));
    });
    await t.confere('quem fechou o navegador sem sair: saída = último acesso, depois de 30 min sem uso', async () => {
      const d0 = await dados();
      const quarentaMin = new Date(Date.parse(d0.agora.replace(' ', 'T') + 'Z') - 40 * 60000).toISOString().slice(0, 19).replace('T', ' ');
      t.sq.prepare("INSERT INTO inno_sessoes (sid, id_usuario, visual_entrada, visual, entrada, entrada_aproximada, ultimo, pedidos, ip, navegador) VALUES ('x1', 1, 'moderno', 'moderno', ?, 0, ?, 5, '10.0.0.9', 'Chrome / Windows')").run(quarentaMin, quarentaMin);
      const d = await dados();
      const s = d.sessoes.find((x) => x.ip === '10.0.0.9');
      if (!s || s.situacao !== 'sem_uso' || s.saida !== quarentaMin) throw new Error(JSON.stringify(s));
    });
    await t.confere('quem não sai e continua no dia seguinte ganha a linha do dia (entrada = 1º acesso, "já conectado")', async () => {
      const db = require('../../server/db');
      const original = db.agora;
      const amanha = new Date(Date.now() + 86400000);
      const dia = `${amanha.getFullYear()}-${String(amanha.getMonth() + 1).padStart(2, '0')}-${String(amanha.getDate()).padStart(2, '0')}`;
      db.agora = () => original().replace(/^\d{4}-\d{2}-\d{2}/, dia);
      try {
        await tela('/agenda/consultas/'); await tela('/cadastros/paciente/');
        await new Promise((ok) => setTimeout(ok, 200));
        const d = await (await t.vai('/inno/visual/dados/?dias=7')).json();
        const doDia = d.sessoes.filter((x) => x.entrada.startsWith(dia));
        if (doDia.length !== 1 || !doDia[0].entrada_aproximada || doDia[0].situacao !== 'conectado') throw new Error(JSON.stringify(d.sessoes));
        const login = d.sessoes.find((x) => !x.entrada.startsWith(dia) && !x.entrada_aproximada && x.ip !== '10.0.0.9');
        if (!login) throw new Error('a linha do login sumiu: ' + JSON.stringify(d.sessoes));
        const ids = t.sq.prepare("SELECT sid FROM inno_sessoes WHERE sid LIKE ?").all('%@' + dia).length;
        if (ids !== 1) throw new Error('sid do dia: ' + ids);
      } finally { db.agora = original; }
    });
    await t.confere('página abre para o administrador', async () => {
      const h = await tela('/inno/visual/');
      if (!h.includes('Uso do visual moderno') || !h.includes('uvSituacao')) throw new Error(h.slice(0, 300));
    });
    await t.confere('quem não é administrador não vê', async () => {
      t.sq.exec("UPDATE tb_usuarios SET is_superuser = 0, administrador = 'False'");
      const r1 = await t.vai('/inno/visual/dados/'), r2 = await t.vai('/inno/visual/');
      if (r1.status !== 403 || r2.status !== 403) throw new Error(`${r1.status} ${r2.status}`);
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
