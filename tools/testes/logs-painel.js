// "Gerenciar logs" (/logs/painel/) com muito volume (2.7.33): abre nos últimos 7 dias, no máximo
// 1000 registros (os mais recentes, com aviso) e os filtros de usuário e período funcionam.
const base = require('./base');
(async () => {
  const t = await base({ antesDoServidor: (sq) => {
    sq.exec("UPDATE tb_usuarios SET is_superuser = 1, administrador = 'True'");
    const ins = sq.prepare('INSERT INTO tb_usuarios_log (id_usuario, action, model_name, object_id, data, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const hoje = new Date();
    const dia = (n) => { const d = new Date(hoje); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    sq.transaction(() => {
      for (let i = 0; i < 50000; i++) ins.run(1, 'UPDATE', 'TbPacientes', String(i), JSON.stringify({ antes: { paciente: 'X'.repeat(200) }, depois: {} }), '127.0.0.1', `${dia(i % 60)} 10:00:00`);
      ins.run(1, 'DELETE', 'TbPacientes', 'antigo', '{}', '127.0.0.1', `${dia(200)} 09:00:00`);
    })();
  } });
  try {
    await t.entra();
    const pagina = async (q) => { const t0 = Date.now(); const html = await (await t.vai('/logs/painel/' + q, { headers: { accept: 'text/html', 'x-requested-with': '' } })).text(); return { html, ms: Date.now() - t0, linhas: (html.match(/<tr data-detalhes=/g) || []).length }; };
    await t.confere('sem filtro: últimos 7 dias, no máximo 1000 registros, com aviso, rápido', async () => {
      const r = await pagina('');
      if (r.linhas !== 1000 || !r.html.includes('Mostrando os últimos 7 dias') || !r.html.includes('mostrando os 1000 mais recentes')) throw new Error(`${r.linhas} linhas`);
      if (r.ms > 5000) throw new Error(`lento: ${r.ms} ms`);
    });
    await t.confere('filtro de período: só o dia pedido', async () => {
      const d = new Date(); d.setDate(d.getDate() - 200); const dia = d.toISOString().slice(0, 10);
      const r = await pagina(`?data_inicio=${dia}&data_fim=${dia}`);
      if (r.linhas !== 1 || !r.html.includes('antigo') || r.html.includes('Mostrando os últimos 7 dias')) throw new Error(`${r.linhas} linhas`);
    });
    await t.confere('filtro de usuário: lista de usuários na tela e filtra', async () => {
      const r = await pagina('?usuario=999');
      if (r.linhas !== 0) throw new Error(`${r.linhas} linhas`);
      const r2 = await pagina('?usuario=1&data_inicio=&data_fim=');
      if (r2.linhas !== 1000 || !/<option value="1"\s+selected/.test(r2.html)) throw new Error(`${r2.linhas} linhas / sem o usuário selecionado`);
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
