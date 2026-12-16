// "Gerenciar logs" (/logs/painel/) com muito volume (2.7.33/2.7.34): páginas de 100 registros, do
// mais novo para o mais velho, e os filtros de usuário e período funcionam (e seguem nas páginas).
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
    const ids = (html) => [...html.matchAll(/<td>(\d+)<\/td>\s*<td>/g)].map((m) => m[1]);
    await t.confere('sem filtro: página 1 com os 100 mais recentes, botão Próxima, rápido', async () => {
      const r = await pagina('');
      if (r.linhas !== 100 || !r.html.includes('Registros 1 a 100 (página 1)') || !r.html.includes('href="/logs/painel/?pagina=2"')) throw new Error(`${r.linhas} linhas`);
      if (r.html.includes('‹ Anterior</a>')) throw new Error('página 1 com Anterior ativo');
      if (!r.html.includes('paging: false')) throw new Error('DataTables ainda pagina sozinha');
      if (r.ms > 5000) throw new Error(`lento: ${r.ms} ms`);
    });
    await t.confere('página 2: os 100 seguintes (sem repetir), Anterior e Próxima', async () => {
      const p1 = await pagina(''); const p2 = await pagina('?pagina=2');
      if (p2.linhas !== 100 || !p2.html.includes('Registros 101 a 200 (página 2)')) throw new Error(`${p2.linhas} linhas`);
      if (!p2.html.includes('href="/logs/painel/"') || !p2.html.includes('href="/logs/painel/?pagina=3"')) throw new Error('links');
      const a = new Set(ids(p1.html)); if (ids(p2.html).some((x) => a.has(x))) throw new Error('repetiu registro');
    });
    await t.confere('última página: sem Próxima; depois dela, nenhum registro', async () => {
      const total = t.sq.prepare('select count(*) n from tb_usuarios_log').get().n;
      const ultima = Math.ceil(total / 100), naUltima = total - (ultima - 1) * 100;
      const r = await pagina(`?pagina=${ultima}`);
      if (r.linhas !== naUltima || r.html.includes('Próxima ›</a>') || !r.html.includes(`Registros ${total - naUltima + 1} a ${total}`)) throw new Error(`${r.linhas} linhas de ${total}`);
      const r2 = await pagina(`?pagina=${ultima + 1}`);
      if (r2.linhas !== 0 || !r2.html.includes('Nenhum registro nesta página')) throw new Error(`${r2.linhas} linhas`);
    });
    await t.confere('filtro de período: só o dia pedido, e as páginas levam o filtro', async () => {
      const d = new Date(); d.setDate(d.getDate() - 200); const dia = d.toISOString().slice(0, 10);
      const r = await pagina(`?data_inicio=${dia}&data_fim=${dia}`);
      if (r.linhas !== 1 || !r.html.includes('antigo')) throw new Error(`${r.linhas} linhas`);
      const h = new Date(); const hoje = h.toISOString().slice(0, 10);
      const r2 = await pagina(`?data_inicio=${hoje}&data_fim=${hoje}`);
      if (!r2.html.includes(`href="/logs/painel/?data_inicio=${hoje}&amp;data_fim=${hoje}&amp;pagina=2"`)) throw new Error('link da página sem o filtro');
    });
    await t.confere('filtro de usuário: lista de usuários na tela e filtra', async () => {
      const r = await pagina('?usuario=999');
      if (r.linhas !== 0) throw new Error(`${r.linhas} linhas`);
      const r2 = await pagina('?usuario=1&data_inicio=&data_fim=');
      if (r2.linhas !== 100 || !/<option value="1"\s+selected/.test(r2.html) || !r2.html.includes('href="/logs/painel/?usuario=1&amp;pagina=2"')) throw new Error(`${r2.linhas} linhas / filtro`);
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
