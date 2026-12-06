// Pesquisa de paciente com as palavras do nome em qualquer ordem (Inno e AppClinic, 2.7.20)
const base = require('./base');
(async () => {
  const t = await base({ antesDoServidor: (sq) => {
    const r = sq.prepare('SELECT * FROM paciente LIMIT 1').get();
    const cols = Object.keys(r).filter((c) => c !== 'id');
    const ins = sq.prepare(`INSERT INTO paciente (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
    for (const [nome, cod, cpf] of [['Diego Joao Sanches', 9001, '111.222.333-44'], ['Maria Diego Sanches', 9002, '555.666.777-88'], ['Diego Silva', 9003, ''], ['MARIA CANANÇA SILVA', 9004, ''], ['SONIA REGINA', 9005, ''], ['ANA CANADA', 9006, ''], ['THAIS DE SOUZA', 9007, '']]) {
      ins.run(...cols.map((c) => (c === 'paciente' ? nome : c === 'codigo' ? cod : c === 'cpf' ? cpf : r[c])));
    }
  } });
  try {
    await t.entra();
    const acha = async (pac) => (await (await t.vai('/cadastros/paciente/LocalizaPaciente/?pac=' + encodeURIComponent(pac))).json()).map((p) => p.paciente);
    await t.confere('"diego sanches" acha "Diego Joao Sanches" (palavra no meio do nome)', async () => {
      const r = await acha('diego sanches');
      if (!r.includes('Diego Joao Sanches')) throw new Error(JSON.stringify(r));
    });
    await t.confere('a ordem das palavras não importa ("sanches diego")', async () => {
      const r = await acha('sanches diego');
      if (!r.includes('Diego Joao Sanches') || !r.includes('Maria Diego Sanches')) throw new Error(JSON.stringify(r));
    });
    await t.confere('todas as palavras têm de estar no nome ("diego silva" não acha os Sanches)', async () => {
      const r = await acha('diego silva');
      if (JSON.stringify(r) !== JSON.stringify(['Diego Silva'])) throw new Error(JSON.stringify(r));
    });
    await t.confere('espaços a mais não atrapalham', async () => {
      const r = await acha('  joao   diego ');
      if (JSON.stringify(r) !== JSON.stringify(['Diego Joao Sanches'])) throw new Error(JSON.stringify(r));
    });
    await t.confere('uma palavra só, código e CPF continuam como antes', async () => {
      if (!(await acha('sanches')).includes('Maria Diego Sanches')) throw new Error('uma palavra');
      if (!(await acha('9001')).includes('Diego Joao Sanches')) throw new Error('código');
      if (!(await acha('111.222')).includes('Diego Joao Sanches')) throw new Error('cpf');
    });
    // sem acento e pelo som (2.7.28, só do Inno): só quando a pesquisa exata não acha ninguém
    const achaTudo = async (pac) => (await (await t.vai('/cadastros/paciente/LocalizaPaciente/?pac=' + encodeURIComponent(pac))).json());
    await t.confere('"sônia" (com acento, como o reconhecimento de voz escreve) acha "SONIA REGINA"', async () => {
      const r = await achaTudo('sônia');
      if (!r.some((p) => p.paciente === 'SONIA REGINA' && p.fonetica === true)) throw new Error(JSON.stringify(r));
    });
    await t.confere('"Cananda" (a voz entendeu errado) acha "MARIA CANANÇA SILVA"', async () => {
      const r = (await achaTudo('Cananda')).map((p) => p.paciente);
      if (!r.includes('MARIA CANANÇA SILVA')) throw new Error(JSON.stringify(r));
    });
    await t.confere('"kananca" acha "MARIA CANANÇA SILVA" e não o "ANA CANADA"', async () => {
      const r = (await achaTudo('kananca')).map((p) => p.paciente);
      if (JSON.stringify(r) !== JSON.stringify(['MARIA CANANÇA SILVA'])) throw new Error(JSON.stringify(r));
    });
    await t.confere('"souza tais" acha "THAIS DE SOUZA" (som e palavras em qualquer ordem)', async () => {
      const r = (await achaTudo('souza tais')).map((p) => p.paciente);
      if (JSON.stringify(r) !== JSON.stringify(['THAIS DE SOUZA'])) throw new Error(JSON.stringify(r));
    });
    await t.confere('quando a pesquisa exata acha, é ela que vale (sem a marca "fonetica")', async () => {
      const r = await achaTudo('diego sanches');
      if (!r.length || r.some((p) => p.fonetica)) throw new Error(JSON.stringify(r));
    });
    await t.confere('nome que não parece com nenhum continua sem resultado', async () => {
      const r = await achaTudo('xptoqwz');
      if (r.length) throw new Error(JSON.stringify(r));
    });
    await t.fim();
  } catch (e) { await t.fim(e); }
})();
