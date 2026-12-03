// Preferências do usuário no Inno (inno_preferencias): estilo do menu e da tela de pacientes,
// gravadas no servidor e aplicadas ao montar a página (valem em qualquer computador).
const base = require('./base');
(async () => {
  const t = await base();
  try {
    await t.entra();
    const grava = async (chave, valor) => t.vai('/inno/preferencias/', { method: 'POST', body: t.corpo({ chave, valor }) });
    const pagina = async () => (await t.vai('/cadastros/paciente/', { headers: { accept: 'text/html' } })).text();
    await t.confere('sem escolha: página sem preferências', async () => {
      const h = await pagina();
      if (!h.includes("menu: '', tela_paciente: '', tela_prontuario: ''")) throw new Error(h.match(/__innoPref = [^;]*/));
    });
    await t.confere('grava menu moderno e tela moderna', async () => {
      const r1 = await grava('menu', 'moderno'), r2 = await grava('tela_paciente', 'moderna');
      if (r1.status !== 200 || r2.status !== 200) throw new Error(`${r1.status} ${r2.status}`);
      const h = await pagina();
      if (!h.includes("menu: 'moderno', tela_paciente: 'moderna'")) throw new Error(h.match(/__innoPref = [^;]*/));
    });
    await t.confere('prontuário moderno também é guardado', async () => {
      const r = await grava('tela_prontuario', 'moderna');
      const h = await pagina();
      if (r.status !== 200 || !h.includes("tela_prontuario: 'moderna'")) throw new Error(h.match(/__innoPref = [^;]*/));
    });
    await t.confere('troca de volta (atualiza, não duplica)', async () => {
      await grava('menu', 'classico');
      const l = t.sq.prepare("select valor from inno_preferencias where chave='menu'").all();
      if (l.length !== 1 || l[0].valor !== 'classico') throw new Error(JSON.stringify(l));
    });
    await t.confere('chave ou valor desconhecido: recusado', async () => {
      const r = await grava('menu', '<script>'), r2 = await grava('outra', 'x');
      if (r.status !== 400 || r2.status !== 400) throw new Error(`${r.status} ${r2.status}`);
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
