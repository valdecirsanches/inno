// /cadastros/medicos/HorariosAtuais/: a janela "Cria Horários" vem preenchida com os horários
// atuais do médico (deduzidos de tb_horarios), que gerados de novo dão os mesmos horários.
const base = require('./base');
(async () => {
  const t = await base();
  try {
    await t.entra();
    const cria = async (campos) => (await t.vai('/api/medico/horario/cria-horarios/', {
      method: 'POST', body: t.corpo({ medico: '1', dia_semana: '1', form: t.corpo(campos) }) })).json();
    const atuais = async () => (await t.vai('/cadastros/medicos/HorariosAtuais/?medico=1')).json();
    const conta = () => t.sq.prepare('select count(*) n from tb_horarios where id_medico = 1').get().n;
    t.sq.exec('delete from tb_horarios');

    await t.confere('médico sem horários: existe = false', async () => {
      const h = await atuais();
      if (h.existe !== false) throw new Error(JSON.stringify(h));
    });
    const campos = { dia_matutino: '1,3,5', hora_inicio_matutino: '08:00', hora_fim_matutino: '12:00',
      dia_vespertino: '2,4', hora_inicio_vespertino: '13:30', hora_fim_vespertino: '18:00',
      duracao_consulta: '20', intervalo_encaixes: '30', intervalo_balcao: '45', dia_receita: '' };
    await cria(campos);
    const total = conta();
    await t.confere('deduz dias, turnos, duração e encaixes', async () => {
      const h = await atuais();
      const esp = { dia_matutino: [1, 3, 5], hora_inicio_matutino: '08:00', hora_fim_matutino: '12:00', dia_vespertino: [2, 4],
        hora_inicio_vespertino: '13:30', hora_fim_vespertino: '18:00', duracao_consulta: 20, intervalo_encaixes: 30, intervalo_balcao: 45 };
      for (const k of Object.keys(esp)) if (JSON.stringify(h[k]) !== JSON.stringify(esp[k])) throw new Error(`${k}: ${JSON.stringify(h[k])} (esperado ${JSON.stringify(esp[k])})`);
      if (h.diferentes.length) throw new Error(JSON.stringify(h.diferentes));
    });
    await t.confere('gerar de novo com o que veio preenchido não cria nada a mais', async () => {
      const h = await atuais();
      await cria({ dia_matutino: h.dia_matutino.join(','), hora_inicio_matutino: h.hora_inicio_matutino, hora_fim_matutino: h.hora_fim_matutino,
        dia_vespertino: h.dia_vespertino.join(','), hora_inicio_vespertino: h.hora_inicio_vespertino, hora_fim_vespertino: h.hora_fim_vespertino,
        duracao_consulta: String(h.duracao_consulta), intervalo_encaixes: String(h.intervalo_encaixes), intervalo_balcao: String(h.intervalo_balcao), dia_receita: '' });
      if (conta() !== total) throw new Error(`${conta()} != ${total}`);
    });
    await t.confere('dia com horário diferente é avisado', async () => {
      await cria({ dia_matutino: '6', hora_inicio_matutino: '09:00', hora_fim_matutino: '11:00', dia_vespertino: '', hora_inicio_vespertino: '', hora_fim_vespertino: '',
        duracao_consulta: '20', intervalo_encaixes: '0', intervalo_balcao: '0', dia_receita: '' });
      const h = await atuais();
      if (!h.diferentes.length || h.diferentes[0].dias[0] !== 6 || h.diferentes[0].faixas[0] !== '09:00-11:00') throw new Error(JSON.stringify(h.diferentes));
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
