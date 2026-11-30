// Central do Dia (/central/): escopo (médico vê só a agenda dele), números do dia,
// amanhã sem confirmação e resumo do paciente (dados clínicos só para médicos).
const base = require('./base');
(async () => {
  const t = await base({ antesDoServidor: (sq) => {
    const hoje = new Date(); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const amanha = new Date(hoje); amanha.setDate(amanha.getDate() + 1);
    const ins = (tb, o) => { const k = Object.keys(o); sq.prepare(`insert into ${tb} (${k.join(',')}) values (${k.map(() => '?').join(',')})`).run(...Object.values(o)); };
    sq.exec('DELETE FROM tb_agendas');
    ins('medicos', { id: 9002, medico: 'Dra. Outra' });
    ins('paciente', { id: 200, id_clinica: 1, codigo: 7000, paciente: 'PACIENTE CENTRAL', sexo: 'F', data_nasc: `1980-${iso(hoje).slice(5)}` });
    const ag = (o) => ins('tb_agendas', Object.assign({ id_clinica: 1, id_paciente: 200, id_medico: 1, data: iso(hoje), confirmacao: 0 }, o));
    ag({ id: 9001, hora: '08:00:00', status: 'ATENDIDO', hora_chegada: '07:50:00', hora_ini_atend: '08:00:00', hora_fim_atend: '08:20:00' });
    ag({ id: 9002, hora: '09:00:00', status: 'AGUARDANDO', hora_chegada: '08:40:00', confirmacao: 1 });
    ag({ id: 9003, hora: '10:00:00', status: 'FALTOU' });
    ag({ id: 9004, hora: '11:00:00', status: 'LIVRE' });
    ag({ id: 9005, hora: '09:30:00', status: 'AGENDADO', id_medico: 9002 });
    ag({ id: 9006, hora: '09:00:00', status: 'AGENDADO', data: iso(amanha) });
    ag({ id: 9007, hora: '10:00:00', status: 'AGENDADO', data: iso(amanha), confirmacao: 1 });
    ins('tb_hipotese_diagnostica', { id: 9001, fk_prontuario_id: 200, fk_medico_id: 1, diagnostico: '<p>J00 Resfriado</p>', data_salvo: `${iso(hoje)} 08:10:00` });
  } });
  try {
    await t.entra();
    const dados = async (q = '') => (await t.vai(`/central/dados/${q}`)).json();
    const usuario = (medico) => t.sq.prepare('update tb_usuarios set id_medico = ? where id = 1').run(medico);

    await t.confere('a tela abre', async () => {
      const r = await t.vai('/central/', { headers: { accept: 'text/html' } });
      const h = await r.text();
      if (r.status !== 200 || !h.includes('Central do Dia') || !h.includes('central.js')) throw new Error(r.status);
    });
    await t.confere('médico vê só a agenda dele (sem LIVRE)', async () => {
      usuario(1);
      const d = await dados();
      const r = d.resumo;
      if (r.total !== 3 || r.atendidos !== 1 || r.aguardando !== 1 || r.faltas !== 1 || r.confirmados !== 1) throw new Error(JSON.stringify(r));
      if (r.esperaMedia !== 10 || d.medicos.length !== 1 || d.medicos[0].duracaoMedia !== 20) throw new Error(JSON.stringify(d.medicos));
      if (!d.consultas[0].paciente.aniversario || r.amanhaTotal !== 2 || r.amanhaPendentes !== 1) throw new Error(JSON.stringify(r));
    });
    await t.confere('recepção vê a clínica inteira e pode filtrar por médico', async () => {
      usuario(null);
      const d = await dados();
      if (d.resumo.total !== 4 || d.medicos.length !== 2 || d.pendentes.length !== 1) throw new Error(JSON.stringify(d.resumo));
      const f = await dados('?medico=9002');
      if (f.resumo.total !== 1) throw new Error(JSON.stringify(f.resumo));
    });
    await t.confere('resumo do paciente: sem dados clínicos para quem não é médico', async () => {
      usuario(null);
      const r = await (await t.vai('/central/paciente/?id=200')).json();
      if (r.clinico !== null || r.historico.atendidas !== 1 || r.historico.faltas !== 1) throw new Error(JSON.stringify(r));
    });
    await t.confere('resumo do paciente: com dados clínicos para médico (sem HTML)', async () => {
      usuario(1);
      const r = await (await t.vai('/central/paciente/?id=200')).json();
      if (!r.clinico || r.clinico.hipotese.texto !== 'J00 Resfriado') throw new Error(JSON.stringify(r.clinico));
    });
    await t.confere('paciente inexistente: 404', async () => {
      const r = await t.vai('/central/paciente/?id=999999');
      if (r.status !== 404) throw new Error(r.status);
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
