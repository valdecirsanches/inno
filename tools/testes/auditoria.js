// Auditoria (2.7.31, só do Inno): toda gravação dos usuários vai para inno_auditoria com data/hora,
// usuário, tela, tabela, registro, campos alterados e os dados antes e depois (JSON).
const base = require('./base');
(async () => {
  const t = await base({ antesDoServidor: (sq) => sq.exec("UPDATE tb_usuarios SET is_superuser = 1, administrador = 'True'") });
  try {
    await t.entra();
    const total = () => { try { return t.sq.prepare('select count(*) n from inno_auditoria').get().n; } catch (e) { return 0; } };
    const linhas = (where, ...p) => t.sq.prepare(`select * from inno_auditoria where ${where} order by id`).all(...p)
      .map((r) => Object.assign(r, { antes: r.antes ? JSON.parse(r.antes) : null, depois: r.depois ? JSON.parse(r.depois) : null }));
    const salva = async (id, campos) => (await t.vai('/cadastros/paciente/SalvaPaciente/', {
      method: 'POST', body: t.corpo({ form: t.corpo(campos), paciente: String(id), confirma_nome: '1' }),
    })).json();
    const ficha = { sexo: 'F', data_nasc: '1990-01-02' };

    await t.confere('login: a alteração do usuário (último login) é registrada sem a senha', async () => {
      const [l] = linhas("tabela = 'tb_usuarios' and operacao = 'update'");
      if (!l || l.usuario_id !== 1 || l.rota !== '/login/' || l.metodo !== 'POST') throw new Error(JSON.stringify(l));
      if (!l.alterados.split(',').includes('last_login')) throw new Error(l.alterados);
      if (l.antes.password !== '***' || l.depois.password !== '***') throw new Error('senha na auditoria: ' + l.antes.password);
    });

    await t.confere('só abrir telas não grava nada na auditoria', async () => {
      const n = total();
      for (const u of ['/', '/agenda/consultas/', '/cadastros/paciente/', '/atendimento/', '/cadastros/especialidades/']) {
        await t.vai(u, { headers: { accept: 'text/html', 'x-requested-with': '' } });
      }
      if (total() !== n) throw new Error(JSON.stringify(linhas('id > ?', n).map((x) => [x.tabela, x.operacao, x.rota])));
    });

    let pac = null;
    await t.confere('paciente novo: inclusão com o registro gravado (depois) e quem fez', async () => {
      const n = total();
      pac = (await salva(0, Object.assign({ id: 0, codigo: '7001', paciente: 'GIVANILDO DOS SANTOS' }, ficha))).success;
      if (!pac) throw new Error('não criou');
      const ls = linhas("id > ? and tabela = 'paciente'", n);
      const l = ls.find((x) => x.operacao === 'insert');
      if (!l || l.registro !== String(pac.id) || l.usuario !== 'u' || l.antes !== null || l.depois.paciente !== 'GIVANILDO DOS SANTOS' || l.depois.id !== pac.id) throw new Error(JSON.stringify(ls));
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(l.quando).slice(0, 19))) throw new Error(l.quando);
      if (l.rota !== '/cadastros/paciente/SalvaPaciente/') throw new Error(l.rota);
    });

    await t.confere('nome trocado: alteração com o nome antes e depois e a lista de campos alterados', async () => {
      const n = total();
      const r = await salva(pac.id, Object.assign({ id: pac.id, codigo: String(pac.codigo || '7001'), paciente: 'PAULO ROBERTO DE OLIVEIRA ROCHA' }, ficha));
      if (!r.success) throw new Error(JSON.stringify(r));
      const l = linhas("id > ? and tabela = 'paciente' and operacao = 'update'", n)[0];
      if (!l || l.registro !== String(pac.id)) throw new Error(JSON.stringify(l));
      if (l.antes.paciente !== 'GIVANILDO DOS SANTOS' || l.depois.paciente !== 'PAULO ROBERTO DE OLIVEIRA ROCHA') throw new Error(JSON.stringify([l.antes.paciente, l.depois.paciente]));
      if (!l.alterados.split(',').includes('paciente')) throw new Error(l.alterados);
    });

    await t.confere('gravação direta (fora do modelo): escolha do visual também entra', async () => {
      const n = total();
      await t.vai('/inno/preferencias/', { method: 'POST', body: t.corpo({ chave: 'menu', valor: 'moderno' }) });
      const ls = linhas("id > ? and tabela = 'inno_preferencias'", n);
      if (!ls.length || ls[0].usuario_id !== 1) throw new Error(JSON.stringify(linhas('id > ?', n)));
    });

    await t.confere('exclusão: o registro excluído fica guardado (antes)', async () => {
      const r = await (await t.vai('/cadastros/especialidades/SalvaEspecialidade/?id=0&form=' + encodeURIComponent(t.corpo({ descricao: 'TESTE AUDITORIA', codigo: 'TA' })))).json();
      const id = r.success && r.success.id;
      if (!id) throw new Error(JSON.stringify(r));
      const n = total();
      await t.vai('/cadastros/especialidades/ExcluiEspecialidade/?id=' + id);
      const l = linhas("id > ? and operacao = 'delete'", n)[0];
      if (!l || l.registro !== String(id) || !l.antes || l.depois !== null || !JSON.stringify(l.antes).includes('TESTE AUDITORIA')) throw new Error(JSON.stringify(linhas('id > ?', n)));
    });

    await t.confere('página e pesquisa da auditoria (por registro, texto e operação)', async () => {
      const html = await (await t.vai('/inno/auditoria/', { headers: { accept: 'text/html', 'x-requested-with': '' } })).text();
      if (!html.includes('auFiltros')) throw new Error('página sem o formulário');
      const d = await (await t.vai(`/inno/auditoria/dados/?tabela=paciente&registro=${pac.id}`)).json();
      const ops = d.itens.map((x) => x.operacao);
      if (!ops.includes('insert') || !ops.includes('update') || d.itens.some((x) => x.registro !== String(pac.id))) throw new Error(JSON.stringify(d.itens));
      const alt = d.itens.find((x) => x.operacao === 'update');
      if (!alt.mudancas.some((m) => m.campo === 'paciente' && m.antes === 'GIVANILDO DOS SANTOS')) throw new Error(JSON.stringify(alt));
      const tx = await (await t.vai('/inno/auditoria/dados/?de=&texto=GIVANILDO')).json();
      if (!tx.total) throw new Error('texto não achou');
      const det = await (await t.vai(`/inno/auditoria/registro/${alt.id}/`)).json();
      if (det.antes.paciente !== 'GIVANILDO DOS SANTOS' || det.depois.paciente !== 'PAULO ROBERTO DE OLIVEIRA ROCHA') throw new Error(JSON.stringify(det));
    });

    await t.confere('quem não é administrador não vê a auditoria', async () => {
      t.sq.exec("UPDATE tb_usuarios SET is_superuser = 0, administrador = 'False'");
      const r = await t.vai('/inno/auditoria/dados/');
      t.sq.exec("UPDATE tb_usuarios SET is_superuser = 1, administrador = 'True'");
      if (r.status !== 403) throw new Error(String(r.status));
    });
    await t.fim();
  } catch (e) { console.error(e); process.exit(1); }
})();
