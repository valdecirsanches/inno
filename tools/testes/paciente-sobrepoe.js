// Trava do SalvaPaciente: uma ficha nova (ou de outro paciente) nunca é gravada por cima
// do paciente cujo ID ficou na tela (resposta atrasada depois do "Novo prontuário").
const base = require('./base');
(async () => {
  const t = await base();
  try {
    await t.entra();
    const salva = async (id, campos) => (await t.vai('/cadastros/paciente/SalvaPaciente/', {
      method: 'POST', body: t.corpo({ form: t.corpo(campos), paciente: String(id) }),
    })).json();
    const nome = (id) => t.sq.prepare('select paciente from paciente where id=?').get(id).paciente;
    const base = { sexo: 'F', data_nasc: '1990-01-02' };
    const A = (await salva(0, Object.assign({ id: 0, codigo: '1001', paciente: 'PACIENTE A' }, base))).success;
    const B = (await salva(0, Object.assign({ id: 0, codigo: '1002', paciente: 'PACIENTE B' }, base))).success;
    if (!A || !B) throw new Error('não criou os pacientes de teste');
    const total = () => t.sq.prepare('select count(*) n from paciente').get().n;
    const antes = total();
    await t.confere('ID de A com o código de uma ficha nova: não grava nada (nem cria) e explica', async () => {
      const r = await salva(A.id, Object.assign({ id: A.id, codigo: '99999', paciente: 'FICHA NOVA' }, base));
      if (!r.mensagem || r.success) throw new Error(JSON.stringify(r));
      if (nome(A.id) !== 'PACIENTE A' || total() !== antes) throw new Error(`A virou ${nome(A.id)}`);
    });
    await t.confere('ID de A com o código de B: não grava nada e explica', async () => {
      const r = await salva(A.id, Object.assign({ id: A.id, codigo: String(B.codigo), paciente: 'OUTRO' }, base));
      if (!r.mensagem || r.success) throw new Error(JSON.stringify(r));
      if (nome(A.id) !== 'PACIENTE A' || nome(B.id) !== 'PACIENTE B') throw new Error('mudou');
    });
    await t.confere('edição normal (código do próprio paciente) continua gravando', async () => {
      const r = await salva(A.id, Object.assign({ id: A.id, codigo: String(A.codigo), paciente: 'PACIENTE A EDITADO' }, base));
      if (!r.success || r.success.id !== A.id || nome(A.id) !== 'PACIENTE A EDITADO') throw new Error(JSON.stringify(r));
    });
    await t.confere('duas pessoas no mesmo paciente: a ficha grava só o que mudou nela', async () => {
      const aberta = Object.assign({ id: A.id, codigo: String(A.codigo), paciente: 'PACIENTE A EDITADO', celular: '11911110000', email: '' }, base);
      // a recepção abriu a ficha; enquanto isso, outra tela troca o celular
      const r1 = await salva(A.id, Object.assign({}, aberta, { celular: '11922220000' }));
      if (!r1.success) throw new Error(JSON.stringify(r1));
      // a recepção salva a ficha antiga, mudando só o e-mail
      const r2 = await t.vai('/cadastros/paciente/SalvaPaciente/', { method: 'POST', body: t.corpo({
        form: t.corpo(Object.assign({}, aberta, { email: 'a@b.com' })), form_inicial: t.corpo(aberta), paciente: String(A.id) }) });
      const j = await r2.json();
      if (!j.success) throw new Error(JSON.stringify(j));
      const l = t.sq.prepare('select celular, email from paciente where id=?').get(A.id);
      if (l.celular !== '11922220000' || l.email !== 'a@b.com') throw new Error(JSON.stringify(l));
    });
    await t.confere('sem form_inicial (telas antigas) grava a ficha inteira, como antes', async () => {
      const r = await salva(A.id, Object.assign({ id: A.id, codigo: String(A.codigo), paciente: 'PACIENTE A EDITADO', celular: '11933330000', email: 'a@b.com' }, base));
      if (!r.success || t.sq.prepare('select celular from paciente where id=?').get(A.id).celular !== '11933330000') throw new Error(JSON.stringify(r));
    });
    // 2.7.32: o nome de um paciente cadastrado não vira o de outra pessoa sem confirmação
    // (Givanildo aberto, "novo" cadastro digitado por cima: só o nome do Paulo ia para o Givanildo)
    const G = (await salva(0, Object.assign({ id: 0, codigo: '1003', paciente: 'GIVANILDO DA SILVA', celular: '11955550000' }, base))).success;
    const fichaG = Object.assign({ id: G.id, codigo: String(G.codigo), paciente: 'GIVANILDO DA SILVA', celular: '11955550000' }, base);
    await t.confere('nome de outra pessoa na ficha de um paciente: não grava e pede confirmação', async () => {
      const r = await (await t.vai('/cadastros/paciente/SalvaPaciente/', { method: 'POST', body: t.corpo({
        form: t.corpo(Object.assign({}, fichaG, { paciente: 'PAULO HENRIQUE DE OLIVEIRA ROCHA' })), form_inicial: t.corpo(fichaG), paciente: String(G.id) }) })).json();
      if (!r.troca_nome || r.success || r.troca_nome.de !== 'GIVANILDO DA SILVA' || r.troca_nome.para !== 'PAULO HENRIQUE DE OLIVEIRA ROCHA') throw new Error(JSON.stringify(r));
      if (nome(G.id) !== 'GIVANILDO DA SILVA') throw new Error('gravou: ' + nome(G.id));
    });
    await t.confere('correção do nome (palavra em comum, acento, sobrenome a mais) grava direto', async () => {
      for (const n of ['GIVANILDO DA SILVA SANTOS', 'Givanildo Silva', 'GIVANÍLDO DA SILVA']) {
        const r = await salva(G.id, Object.assign({}, fichaG, { paciente: n }));
        if (!r.success || nome(G.id) !== n) throw new Error(n + ': ' + JSON.stringify(r));
      }
    });
    await t.confere('confirmado ("é a mesma pessoa"), grava o nome novo', async () => {
      const r = await (await t.vai('/cadastros/paciente/SalvaPaciente/', { method: 'POST', body: t.corpo({
        form: t.corpo(Object.assign({}, fichaG, { paciente: 'JOSE RAIMUNDO' })), paciente: String(G.id), confirma_nome: '1' }) })).json();
      if (!r.success || nome(G.id) !== 'JOSE RAIMUNDO') throw new Error(JSON.stringify(r));
    });
    await t.confere('paciente novo (ID 0) não passa pela pergunta', async () => {
      const r = await salva(0, Object.assign({ id: 0, codigo: '1004', paciente: 'PAULO HENRIQUE DE OLIVEIRA ROCHA' }, base));
      if (!r.success || r.troca_nome) throw new Error(JSON.stringify(r));
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
