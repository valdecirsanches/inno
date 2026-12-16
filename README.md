# Inno

O AppClinic (EDS Solution / INNO Osasco) reescrito em **Node.js**, sem Django e sem Python.

- **Mesmas telas:** os templates, CSS, JavaScript e imagens são os do AppClinic 2.0.17. Quem usa não percebe a troca.
- **Mesmo banco:** usa o MySQL do AppClinic, com as mesmas tabelas. Os usuários entram com as senhas que já usam, e os dois sistemas podem rodar juntos enquanto você compara.
- **Mesmos endereços e respostas:** cada rota devolve o mesmo HTML e o mesmo JSON que o Django devolvia. Isso foi conferido por um teste automático que roda os dois lado a lado no mesmo banco.

## Instalação

Requisito: Node.js 18 ou mais novo.

```bash
git clone git@github.com:valdecirsanches/inno.git
cd inno
npm install --omit=dev
cp .env.exemplo .env      # e preencha: SECRET_KEY e os dados do MySQL
npm start
```

O Inno sobe na porta do `.env` (`PORTA`, padrão 8002), então dá para usar junto com o AppClinic na 8001.

Para manter rodando no servidor, use o `pm2`:

```bash
npm install -g pm2
pm2 start server/index.js --name inno
pm2 save
```

## Rodando em Docker

O Inno roda num container. O **MySQL continua no servidor (host)**, assim como a nuvem de
arquivos (porta 5190). O container usa a rede do próprio servidor (`network_mode: host`), então
`127.0.0.1` dentro dele é o servidor: o `.env` fica como está (`DB_HOST=127.0.0.1`) e o Inno
continua na `PORTA` do `.env`. O **cloudflared não muda**: o túnel segue apontando para
`localhost:<PORTA>`, que agora é o container.

**Primeira instalação** (com Docker e o plugin `docker compose` instalados):

```bash
cd ~/apps/inno && git pull
sudo ss -ltnp | grep ':8002 '   # o Inno que roda hoje fora do Docker (troque pela sua PORTA)
#   pare esse processo: kill <pid>  (ou sudo systemctl disable --now <nome>, se for do systemd)
./atualiza.sh
```

**Atualizar** (sempre o mesmo comando): `./atualiza.sh`. Ele:

1. confere Docker, `.env` e se a porta não está ocupada por outro programa;
2. faz `git pull` (para se houver arquivo alterado à mão, sem mexer em nada);
3. guarda a imagem atual como `:anterior`, constrói a nova e recria o container;
4. espera o Inno responder em `/login/` (até 90 s);
5. **se não subir**, mostra o log, volta o código (`git reset` para o commit de antes) e a
   imagem anterior e sobe a versão que estava funcionando.

Outras opções: `./atualiza.sh --status`, `--sem-git` (só reconstrói), `--base` (baixa de novo a
imagem base do Node). Logs: `docker compose logs -f inno`. O container volta sozinho quando o
servidor reinicia (`restart: unless-stopped`). Ajustes só deste servidor vão em
`docker-compose.override.yml`, que fica fora do Git.

## Configuração (.env)

| Variável | Para quê |
|---|---|
| `PORTA` | porta do servidor |
| `SECRET_KEY` | chave das sessões. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | o MySQL do AppClinic |
| `NUVEM_URL` | a nuvem onde ficam as imagens e anexos (ex.: `http://127.0.0.1:5190`, a de `~/apps/nuvem`) |
| `NUVEM_TIPO` | `simples` (padrão: a nuvem de `~/apps/nuvem`, rotas `/upload` e `/download/:id`) ou `cloud-storage` |
| `NUVEM_API_KEY` | só para `NUVEM_TIPO=cloud-storage`: a chave do Inno no `config/clients.json` dele |
| `MEDIA_ROOT` | a pasta `media/` do AppClinic; só é lida, para copiar os arquivos antigos para a nuvem |
| `DEBUG` | `1` mostra o erro completo na tela; só para desenvolvimento |
| `MEMED_API_KEY`, `MEMED_SECRET_KEY`, `MEMED_DATA_TOKEN` | as chaves da Memed (as do `settings.py` do AppClinic) |

O `.env` nunca vai para o GitHub.

### Imagens e anexos na nuvem

As imagens e anexos do prontuário ficam **só** na nuvem: o Inno não grava arquivo nenhum no
disco, e sem `NUVEM_URL` o envio dá erro. As tabelas do AppClinic continuam com o mesmo caminho
de sempre (`extras/<paciente>/<ano>/<mês>/<dia>/<arquivo>`); a ligação "caminho → id na nuvem"
fica na tabela `inno_nuvem`, só do Inno, criada sozinha no primeiro envio (o usuário do MySQL
precisa de permissão para criar tabela). `/media/...` e o download buscam o arquivo na nuvem.

O AppClinic usa a **mesma nuvem e a mesma tabela** (`appClinic/nuvem.py` no repositório dele): o que
um envia, o outro vê. Um arquivo que ainda não está na nuvem (enviado antes dessa mudança, na pasta
`media/`) é lido da pasta `MEDIA_ROOT` (só leitura) e copiado para a nuvem na mesma hora, nos dois
sistemas; a nuvem vai se completando sozinha, e `tools/nuvem/migra-media.js` copia tudo de uma vez.
Imagens perdidas em outras pastas (uma subpasta por paciente, com o id no nome, ex.: `.../media/extras/123/...`)
voltam para o prontuário com `node tools/nuvem/recupera-imagens.js --simular <pasta> [<pasta>...]` (mostra o que
faria) e, sem `--simular`, recupera: cada arquivo vai para a nuvem e ganha um registro em Imagens e anexos do
paciente (última consulta do paciente; data pelas pastas ano/mês/dia ou pela do arquivo). O arquivo **mantém a
mesma estrutura e o mesmo nome** da origem (`.../extras/123/2024/05/10/foto.png` fica `extras/123/2024/05/10/foto.png`
no banco e na nuvem), para ser fácil de achar e de restaurar; só se o caminho já estiver ocupado por outro arquivo
(conteúdo diferente) o nome ganha um sufixo, como no Django, e só se o caminho passar de 100 caracteres (o limite do
campo do anexo) o fim do nome é encurtado, mantendo a pasta e a extensão. Arquivo que já tem registro com o mesmo caminho só é
copiado para a nuvem; arquivo com o mesmo conteúdo já no prontuário é pulado, então pode rodar de novo; arquivo que
ficou na nuvem sem registro (uma rodada que falhou) ganha o registro sem ser enviado de novo. As pastas
de origem nunca são alteradas.

O roteiro `tools/comparacao/roteiro-extras.js` confere os dois lado a lado (precisa de uma nuvem
rodando e `NUVEM_URL`).

1. No `.env` do Inno: `NUVEM_URL=http://127.0.0.1:5190` (a nuvem de `~/apps/nuvem`, na mesma máquina).
2. `node tools/nuvem/testa.js` testa tudo (endereço, tabela, envio e leitura de um arquivo de teste)
   e diz onde parou.
3. Copie os arquivos que já existem na `media/` do AppClinic: `node tools/nuvem/migra-media.js --simular`
   mostra o que vai ser enviado; sem `--simular`, envia. Pode rodar de novo: o que já foi enviado
   é pulado, e nada é apagado da pasta.
4. Reinicie o Inno (`pm2 restart inno`). O erro completo de cada falha fica em `logs/erros.log`.

Com `NUVEM_TIPO=cloud-storage`, o Inno usa o [cloud-storage](https://github.com/valdecirsanches/cloud-storage)
(versão atual ou antiga), com a chave em `NUVEM_API_KEY`.

## O que já está convertido

| Etapa | Módulos | Situação |
|---|---|---|
| 1 | Login, saída, troca de senha, tela inicial, menu, cadastro de pacientes (busca, cadastro, consultas, recibos), listas de convênios, planos e médicos | pronta |
| 2 | Agenda de consultas (lista do dia, calendário, agendar, status, chegada, confirmação, abrir/gerar/desativar agenda, horários, cores, gráficos), listas de procedimentos e especialidades, `/api/especialidade/` | pronta |
| 2b | Atendimento, histórico do paciente e API da agenda | pronta |
| 3 | Prontuário (anamnese, exames, prescrições, relatórios, documentos) | pronta |
| 3b | Impressos em PDF: ficha e recibo do paciente, agenda do dia, resumo de atendimentos, atestado, pedido de exame, receita (comum e de controle especial), relatório e resumo do prontuário | pronta |
| 4 | Configurações (modelos de exames, prescrições e relatórios do médico), busca de CID (`/cadastros/LocalizaCID/`) | pronta |
| 4b | Cadastros: especialidades, planos de saúde, médicos (tela, busca, horários, gravação), convênios e clínicas (telas e `convenio.json` / `clinica.json`), filtro e resumo de atendimentos | pronta |
| 4c | API de médicos e horários (`/api/medico/`, `/api/medico/horario/`: lista, detalhe, gravação, CID-10, dados para a Memed, criar e limpar horários) | pronta |
| 5 | Segurança (tela de usuários e `usuario.json`: lista, gravação e exclusão), painel (`/painel/`), logs de auditoria (`/logs/painel/`, `/logs/gerenciar/`), opções de presença do paciente (`/opcoesPresenca/`, `/confirmar-presenca-efetivo/`, `/cancelar-presenca-efetivo/`) | pronta |
| 6a | API da Memed (`/api/memed/`: médico como prescritor, situação do cadastro, acesso da aba Memed do atendimento, sincronização de especialidades) | pronta |
| 6b | WhatsApp: API (`/api/whatsapp/`: envio da confirmação, texto da agenda, QR code, início e reinício da sessão, foto do contato), `/whatsapp/...` e o robô que lê as respostas dos pacientes (`/webhook/resposta/`) | pronta |
| 7 | Admin do Django (`/admin/...`) | a fazer |

O Inno atende todos os endereços do AppClinic, menos o admin do Django (`/admin/`). O que se fazia
por lá e já tem caminho no Inno: redefinir senha (botão **Redefinir senha** na tela de Usuários,
só para administradores) e ver os logs (`/logs/painel/`). O que ainda só o admin faz: marcar um
usuário como staff/superusuário e mexer em grupos e permissões do Django.

### Deixando o AppClinic

O Inno já pode ser o sistema principal. Antes de desligar o AppClinic:
1. **Webhook do WhatsApp:** o WAHA manda as respostas dos pacientes para o endereço configurado
   nele (`WHATSAPP_HOOK_URL` / webhook da sessão). Troque o endereço do AppClinic pelo do Inno
   (`http://<servidor>:<porta do Inno>/webhook/resposta/`), senão o robô para de responder.
2. **Imagens antigas:** rode `node tools/nuvem/migra-media.js` para levar à nuvem o que ainda está
   só na pasta `media/` do AppClinic, e mantenha a pasta (o Inno ainda a lê se faltar algo).
3. **Tarefas agendadas:** confira `crontab -l` no servidor; se algo chama o AppClinic, aponte para o Inno.
4. Pare o gunicorn do AppClinic.

## Como está organizado

```
server/
  index.js           servidor (Express)
  config.js          lê o .env
  db.js              acesso ao MySQL; converte cada coluna para o tipo que o Django usava
  modelos.json       definição das tabelas (exportada dos modelos do AppClinic)
  templates.js       telas (Nunjucks), imprimindo valores como o Django
  seguranca/         senhas no formato do Django, sessão, CSRF, login obrigatório
  util/drf.js        o papel do Django REST Framework nas rotas /api/
  util/orm.js        get(), int(), strptime() etc. com os mesmos erros do Django
  util/modelo.js     validação e gravação como o formulário e o save() do Django,
                     com o log de auditoria em tb_usuarios_log
  util/pdf.js        PDFs no lugar do ReportLab (mesmas medidas e mesmo layout)
  fontes/            fontes Bitstream Vera (as mesmas do ReportLab; licença livre)
  rotas/             uma pasta por módulo, com os mesmos endereços
templates/           as telas do AppClinic, convertidas para Nunjucks
static/              CSS, JS e imagens do AppClinic
tools/               scripts da conversão (rodam uma vez, no AppClinic, não no servidor)
                     e tools/impressos/, que confere os PDFs contra os do AppClinic;
                     tools/testes/ tem os testes das rotas (node tools/testes/etapa5.js etc.)
                     e a conferência de cobertura (cobertura.js: todos os endereços do AppClinic)
```

## Conferência com o AppClinic

`tools/comparacao/` sobe o AppClinic original (Django) e o Inno com cópias do mesmo banco
de teste e faz as mesmas requisições nos dois, comparando as respostas e as tabelas a cada
passo: 274 leituras (todos os endereços), 126 gravações (paciente, recibo, agenda,
prontuário, cadastros, configurações, usuários) e 837 combinações de endereço e método HTTP.
Fora as diferenças abaixo, as respostas e o banco ficam iguais.

## Versões e novidades

A versão (o "Release" do menu) e o histórico do que mudou em cada atualização ficam em
`versoes.json`, o mesmo arquivo no Inno e no AppClinic (`appClinic/versoes.py` lê lá; o
`RELEASE` do `.env` não é mais usado). A tela **Novidades** (`/versoes/`, clicando em Release)
mostra o histórico, e depois de cada atualização aparece uma vez, em cada navegador, o aviso
"Sistema atualizado". O número da versão também vai no endereço do CSS e do JS, então o navegador
baixa tudo de novo sem Ctrl+F5.

Para registrar uma versão (grava nos dois sistemas):

```
node tools/versao/nova.js 2.4.1 "Título" novo:"o que entrou" melhoria:"o que melhorou" correcao:"o que foi corrigido"
node tools/versao/nova.js --lista      # versões registradas
node tools/versao/nova.js --confere    # Inno e AppClinic com o mesmo versoes.json?
node tools/versao/nova.js --silenciosa 2.4.4 "Correções internas" correcao:"..."
```

Versão **silenciosa** (só correções internas): entra em Novidades, mas não mostra o aviso
"Sistema atualizado" (o aviso anuncia a última versão que não é silenciosa).

### Correções internas (2.4.3)

Corrigidas nos dois sistemas, sem mudar nenhuma tela:
- Usuários: o formulário não manda "ativo", "nome", "equipe" e "código", e o Django gravava
  `is_active = False` (a conta salva pela tela não entrava mais) e apagava o nome. Agora o
  campo que a tela não manda fica como estava (usuário novo: o padrão, ativo).
  Para achar e reativar contas desativadas assim: `node tools/manutencao/usuarios-inativos.js`
  (só lista) e `--reativa 3,7`.
- Especialidades: a confirmação de salvar e de excluir lia um campo que não existe e travava.
- Médicos: médico sem especialidade (chave vazia) pode ser salvo.
- Preferências (`tb_usuarios_opcoes`): criadas no login quando o usuário não tem; no Inno,
  também ao salvar paciente / abrir as consultas dele.
- Agenda: horário sem período não derruba mais o calendário de dias livres (DDHLivres).
- Painel de chamada: relógio em `static/javascripts/Tarefas/relogio.js` (o `js/clock.js` não
  existia); tiradas as chamadas a `ion.sound.js` e `Base/ajax.js`, que também não existem.
- Logs: sem registros, a tabela abria com erro (linha com colspan na DataTable).
- Convênios: tirado o `<script src="/static/js/">` vazio.
- Pacientes: sem paciente aberto, a tela não dá mais erro de JavaScript.
- Auditoria: o log não guarda mais o hash da senha (`password` vira `***`).

### Revisão do prontuário (2.4.4)

Testado no navegador, aba por aba: anamnese, exame físico, hipótese, evolução (salvar ao sair do
campo); exames, prescrições (com remédios), relatórios e atestado (novo, salvar, editar, imprimir,
clonar, apagar, salvar como padrão e aplicar padrão); resumo; encerrar consulta; consulta passada;
histórico e impressão do prontuário inteiro. Corrigido nos dois sistemas:
- Pesquisa de paciente (`LocalizaPaciente`): paciente sem clínica (ou com a clínica apagada)
  derrubava a pesquisa inteira; agora vem com a clínica em branco.
- Salvar como padrão sem descrição chamava `swal.showInputError` (do sweetalert antigo) e travava.
- Anamnese: depois de salvar recarregava com `data.success.paciente`, que a resposta não traz
  (GET sem paciente, erro 500); agora usa o id e a data que a resposta traz.
- Textos: "relat´rio" e "Ano de Pesquise".
Teste: `node tools/testes/prontuario.js`.

### Padrões de exame, prescrição e relatório (2.4.5)

- "Salvar como padrão" (o `+` ao lado de Padrões), nos dois sistemas:
  - a tela grava o registro antes (logo depois de "Novo" o id ainda era 0) e manda o id dele;
  - nome repetido só conta entre os padrões do mesmo médico e volta `{"error": "existe"}`
    (antes: `HttpResponse(..., mimetype=...)`, erro 500, sem aviso); registro inexistente volta
    `{"error": "salve"}`; a tela avisa nos dois casos;
  - relatório: o padrão vai para a lista do médico do usuário (sem médico, a do relatório).
- Configurações > Exames, Prescrições e Relatórios: o JavaScript chamava funções que não
  existiam e endereços que não existem; reescrito com os endereços que existem (Carrega/Salva/
  Exclui...Conf...). Prescrições: a lista de remédios do padrão aparece (a resposta vem em
  `success`), o botão do remédio não envia mais o formulário, e editar/excluir remédio funcionam.
- (2.4.6) Padrão de prescrição: a coluna do médico não aceita vazio. Usuário sem médico vinculado
  dava erro 500 ("Erro ao adicionar ... como prescrição padrão"); agora o padrão fica com o médico
  da prescrição (sem nenhum dos dois: `{"error": "medico"}` e a tela explica), "controle especial"
  vazio vira "não", e esse usuário vê os padrões de prescrição de todos os médicos.
- (2.4.7) Exclusões com filhos (chave DO_NOTHING; no MySQL: "Cannot delete or update a parent
  row"): prescrição e padrão de prescrição apagam os remédios junto; exame apagado deixa o anexo
  (`tb_extra`) no prontuário sem o vínculo. Inno: `DEPENDENTES` em `server/util/modelo.js`;
  AppClinic: `delete()` de `TbPrescricoes`, `TbConfPrescricoes` e `TbExames`. No Inno, qualquer
  outra exclusão barrada por chave estrangeira responde "Não foi possível excluir: este registro
  está em uso em outro cadastro (tabela)." em vez do SQL (o banco de teste, SQLite, não tem as
  chaves estrangeiras: estes casos só aparecem no MySQL).
- (2.4.8) Regra única para os três padrões (exame, prescrição, relatório): salvar como padrão usa
  o médico do usuário ou, sem médico vinculado, o do registro; a lista mostra os padrões do médico
  do usuário ou, sem médico vinculado, os de todos (antes o relatório salvo não aparecia); salvar
  na tela de Configurações mantém o médico do padrão quando o usuário não tem médico. Relatórios
  em ordem alfabética. Exame / padrão sem CID (`cid10` nulo) abre (antes `None.split`, erro 500).
- (2.4.9) Excluir anexo (Imagens e anexos): o log de auditoria falhava com "FieldFile is not JSON
  serializable" e a exclusão não acontecia (o Inno imitava isso). Agora o log guarda o caminho do
  arquivo (AppClinic: `convert_json_safe` em `logs/signals.py`) e o registro é apagado; o arquivo
  fica na nuvem, que não tem exclusão. O botão Excluir tinha a aspa do `class` aberta.
- (2.4.10) Convênio da consulta: a consulta (`tb_agendas.id_convenio`) guarda o convênio do
  paciente no dia em que foi marcada, e o cabeçalho do atendimento mostra esse. Agora, ao salvar o
  paciente com outro convênio, as consultas dele em aberto (data de hoje em diante e status
  AGENDADO, AGUARDANDO ou ATENDIMENTO) passam para o novo; as atendidas ficam como estavam.
  Consultas já marcadas antes disso: `node tools/manutencao/convenio-consultas.js` (lista) e
  `--corrige`. (2.4.11) Além disso, ao abrir o atendimento (`IniciaAtendimento`) de uma consulta
  em aberto, o convênio dela é acertado para o do cadastro antes de montar o cabeçalho.
- (2.4.18) Janela do WhatsApp na agenda (`agenda_texto`): a situação da conexão era a da sessão da
  clínica de quem marcou a consulta (`ag.fk_usuario`), mas o envio sai pela clínica de quem está
  usando (`request.user`); com sessões/provedores diferentes, a tela pedia QR Code com o WhatsApp
  conectado. Agora usa a do usuário (sem clínica: a de quem marcou). Erro da Evolution: a mensagem
  vem de `response.message` (antes só "Internal Server Error"). (2.4.19) A linha "Conectado à ..."
  (`host_ident`) mostra "Evolution API <url> ( <sessão de quem envia> )" quando o envio sai pela
  Evolution; com o WAHA, continua como era.
- (2.4.20, só no Inno) Evolution: "Connection Closed" no envio com a instância "open" (a ligação do
  Baileys caiu por dentro): reinicia a instância (`PUT /instance/restart`), espera voltar a "open"
  (até ~20 s) e tenta o envio mais uma vez. Teste: `node tools/testes/evolution-reconecta.js`.
- (2.4.12) Médico do documento: aplicar padrão de prescrição/relatório (`UtilizaConf...`) gravava
  o médico do usuário, vazio para usuário sem médico vinculado (o botão Novo já usava o da consulta);
  agora usa o da consulta. Imprimir exame/relatório/prescrição sem médico gravado (usuário sem
  médico) dava `'NoneType' object has no attribute 'medico'`; agora usa o médico da consulta.
- (2.4.9) Nome: "Inno" no `<title>` das páginas (era "AppClinic 2.0") e no rodapé dos impressos
  (era "AppClinic 1.0"), nos dois sistemas.

## WhatsApp: WAHA ou Evolution API

Cada clínica usa o WAHA (padrão) ou a Evolution API. Quem escolhe é o superusuário ou o
administrador, no cadastro da clínica ("Servidor do WhatsApp"); a escolha fica na tabela
`tb_clinica_whatsapp` (a mesma no AppClinic, criada na primeira gravação) e o endereço do WAHA
da clínica fica guardado para voltar a ele. O servidor da Evolution vem do `.env`
(`EVOLUTION_URL`, `EVOLUTION_API_KEY` e, opcional, `EVOLUTION_WEBHOOK_URL`) e a instância tem o
nome do "ID da sessão" da clínica. Ao conectar pelo QR Code, a instância é criada e o webhook
das respostas (`/webhook/resposta/`, evento `MESSAGES_UPSERT`) é configurado nela.
O `WhatsAppService` (`server/util/whatsapp.js`) e o robô traduzem os pedidos e eventos do WAHA
para a Evolution (`server/util/evolution.js`, fonte única com `WhatsApp/evolution.py`).
O endereço e a chave do WAHA também vêm do `.env` (`WAHA_URL`, `WAHA_API_KEY`); a tela da clínica
não mostra mais o endereço (o campo fica escondido, para não apagar o valor gravado, que só vale
sem `WAHA_URL`). O botão "Webhook" da clínica (`/api/whatsapp/webhook/`) mostra o webhook esperado,
o gravado no servidor (Evolution: `/webhook/find`; WAHA: `config.webhooks` da sessão), o estado da
conexão e a última resposta que chegou (`tbWhatsappLog`); na Evolution o super/administrador
aplica o webhook por ali, e "Testar o endereço" faz o próprio servidor chamar o webhook.
Ao conferir a conexão de uma instância já conectada, o webhook é gravado de novo.
O botão mostra também as últimas mensagens recebidas e o que o robô fez com cada uma (o resultado
de cada evento fica gravado em `tbWhatsappLog` logo depois dele, com `tipo: resultado_webhook`).
Resposta de um contato `@lid` sem o telefone no evento: na Evolution, o telefone é procurado nos
contatos da instância (`/chat/findContacts`) e em qualquer chave do evento (senderPn, participantPn...).
Com "Webhook by Events" ligado, a Evolution chama `/webhook/resposta/<evento>` (ex.:
`/webhook/resposta//messages-upsert`); esse endereço também é aceito, e "Aplicar no servidor"
desliga a opção (`webhookByEvents: false`).
Teste: `node tools/testes/evolution/roda.js ../appclinic ~/venv-dj/bin/python` (Evolution e WAHA
falsos; o mesmo roteiro passa no AppClinic e no Inno).

## WhatsApp: logo no topo da mensagem

A confirmação de consulta e as respostas ao paciente (confirmado / cancelado) saem numa
mensagem só: a logo da clínica (`static/img/neuro100.png`) no topo e o texto como legenda
(`enviar_texto_com_logo`, igual no Inno e no AppClinic). A imagem vai embutida no envio, sem o
WAHA precisar baixá-la do servidor; se o WAHA recusar a imagem, o texto sai sozinho (sem
resposta do WAHA não reenvia, para não chegar em dobro). Sempre uma mensagem só. Teste:
`node tools/testes/whatsapp-logo.js`.

## Visual dos cadastros auxiliares

Clínicas, Médicos, Convênios, Especialidades, Planos de saúde e Usuários têm um visual
novo (pedido do dono), igual no Inno e no AppClinic: cabeçalho com ícone, lista com busca,
iniciais coloridas e contador, formulário em seções com o selo "Novo cadastro" / "Editando",
botões Novo e Salvar no rodapé do formulário e Ctrl+S para salvar.
O estilo fica em `static/css/Cadastros/cadastros.css` (tudo dentro de `.cad-page` / `.cad-heroi`)
e o acabamento em `static/javascripts/Cadastros/cadastros-ui.js`; os ids, campos e funções
que o JavaScript de cada tela usa continuam os mesmos. Os templates dessas telas são os mesmos
nos dois sistemas (no AppClinic com `{% static %}` / `{% url %}`): mudou num, mude no outro.
De quebra, duas falhas antigas foram corrigidas nos dois:
- Usuários: o botão Novo chamava uma função que não existe (`addUsuario`) e, com o campo id
  vazio, salvar um usuário novo dava erro 500; agora Novo limpa o formulário e o id começa em 0.
- Especialidades: Novo deixava no formulário o grupo e o nome do registro aberto; agora limpa.

Usuários tem também o botão **Redefinir senha** (`POST /seguranca/usuario/senha/`, view `UsuarioSenha`
no AppClinic): aparece só para administradores e só com um usuário aberto; grava a senha nova e,
se for a do próprio administrador, ele continua conectado.

## Central do Dia (novo no Inno, 2.5.0)

Opção nova no menu (`/central/`), só de leitura: não muda nenhuma outra tela nem grava nada.
Painel ao vivo (atualiza a cada 30 s; cronômetros a cada segundo) para recepção e médicos:

- números do dia (consultas, sala de espera, em atendimento, atendidos, faltas, espera média,
  confirmados pelo WhatsApp); clicar num número filtra a linha do dia;
- sala de espera com cronômetro por paciente (verde até 15 min, amarelo até 30, vermelho depois);
- linha do dia com a marca de "agora", confirmação do WhatsApp, encaixe/balcão e aniversário;
- "Atenção agora": quem espera há mais de 30 min, atendimento que passa de 1 h, quem não chegou,
  quem cancelou pelo WhatsApp, médico atrasado, aniversariantes e pendências de amanhã;
- médicos do dia: andamento, quem está atendendo, próximo paciente, consulta média e atraso;
- últimos 7 dias (atendidos e faltas) e a lista de amanhã sem confirmação, com atalho do WhatsApp;
- resumo do paciente ao clicar: histórico, faltas, contato, próximas consultas e, **só para
  médicos**, a última queixa principal, a última hipótese diagnóstica e as prescrições recentes,
  com o botão "Abrir atendimento";
- modo painel (tela cheia), para deixar aberto na recepção ou no consultório.
- ações que levam ao lugar certo (2.5.2): clicar num paciente da sala de espera abre o
  **prontuário** (atendimento) quando o usuário é o médico dele; para os outros, abre a agenda de
  hoje no médico dele, rolando até a linha da consulta e destacando-a
  (`/agenda/consultas/?data=…&id_medico=…&consulta=…`, tratado no fim de `Agenda/consultas.js`;
  com `&acao=whatsapp` abre também a janela do WhatsApp). O pedido de confirmação (amanhã sem
  confirmação e o resumo do paciente) abre a mesma janela de WhatsApp da agenda, na própria
  Central. Na agenda, um `id_medico` do endereço que não está na lista (médico inativo ou de outra
  clínica) mostra todos os médicos, em vez de deixar a agenda em branco; e o endereço do
  `RestauraAgendamento/` na janela do WhatsApp ficou absoluto (o mesmo, visto da agenda).

Escopo igual ao da agenda: usuário médico vê só a própria agenda; os outros veem a clínica e
podem filtrar por médico. Desde a 2.5.1 a Central é também a página inicial (`/`, "Principal"),
por onde todos entram; a tela e a página inicial usam as mesmas partes
(`templates/Central/cabecalho.html`, `painel.html` e `estilos.html`, escritas com sintaxe que vale
igual no Nunjucks e no Django, e copiadas no AppClinic para a página inicial continuar igual na
comparação). Arquivos: `server/rotas/central.js`, `templates/Central/central.html`,
`static/javascripts/Central/central.js`, `static/css/Central/central.css`; o item do menu está no
`base.html` (também no do AppClinic, para as telas continuarem iguais na comparação; lá o endereço
não existe). Teste: `node tools/testes/central.js`.

## Horários do médico já preenchidos (novo no Inno, 2.5.3)

A janela "Cria Horários" do cadastro de médicos abre preenchida com os horários atuais do
médico (antes vinha vazia), deduzidos de `tb_horarios` pela rota só de leitura
`GET /cadastros/medicos/HorariosAtuais/?medico=ID` (`server/rotas/medico-horarios.js`): dias de
cada turno, início e fim do turno, duração da consulta, intervalos de encaixe e de balcão (refaz a
geração com cada intervalo possível, porque o "Gerar" pula as horas que já existem) e o dia da
receita. Gerar de novo com o que veio preenchido não cria nada a mais; dias com horário diferente
do mostrado são avisados. A caixa "Substituir os horários atuais" (desmarcada por padrão) apaga os
horários dos dias marcados com o `limpa-horarios` que já existia e gera de novo; sem ela, o "Gerar
Agenda" continua só acrescentando o que falta, como no AppClinic. O aviso e a caixa estão no
`Modals/MedicoHorarios.html` dos dois repositórios. Teste: `node tools/testes/horarios-atuais.js`.

## Visual moderno: uma escolha só (2.7.3)

Desde a 2.7.3 há uma troca só, no pé do menu lateral: "Visual moderno" (no clássico) e "visual
clássico" (no rodapé do moderno). Ela liga ou desliga o visual moderno de tudo ao mesmo tempo: menu,
tela de pacientes e prontuário (as classes `menu-moderno`, `paciente-moderno` e `prontuario-moderno`
no `<html>`). A escolha fica no usuário, na chave `menu` de `inno_preferencias`; as chaves
`tela_paciente` e `tela_prontuario` das versões 2.6.1 a 2.7.2 deixaram de ser usadas, e as trocas
próprias da tela de pacientes e do prontuário saíram. No menu moderno, as abas do atendimento
(terceiro nível) ficam recuadas e só a aba aberta acende.

## Menu lateral moderno (novo no Inno, 2.6.0)

O usuário escolhe o estilo do menu lateral: o **clássico** (padrão, igual ao de sempre) ou o
**moderno**. A troca fica no pé do menu lateral: botão "Menu moderno" no clássico (`.mm-pe-classico`, desde a 2.7.1) e "clássico" no rodapé do moderno,
e é lembrada **por usuário** (desde a 2.6.1, na tabela `inno_preferencias`, criada pelo Inno na
primeira vez como a `inno_nuvem`; `server/util/preferencias.js`, rota `POST /inno/preferencias/`
com `chave`/`valor` de uma lista fechada). O `base.html` recebe as escolhas em `user.inno` e aplica
a classe antes de desenhar a página (no Django `user.inno` não existe e sai vazio, igual ao Inno sem
escolha); a escolha antiga só do navegador (`localStorage` `inno_menu`, 2.6.0) é passada uma vez
para o usuário e apagada. No clássico, nada do moderno aparece (`.mm-extra` escondido). O moderno não muda o HTML do menu: só
acrescenta, por JavaScript, o cartão do usuário (iniciais, clínica, versão), o título de seção
(a busca no menu, Ctrl+K, saiu na 2.6.4 a pedido do dono), o destaque da página atual e o
rodapé com o relógio e a volta ao clássico; o visual vem de `static/css/Base/menu-moderno.css`
(tudo debaixo de `html.menu-moderno`). Recolhido (botão ☰), vira um trilho de ícones que abre ao
passar o mouse. Na Agenda, o médico, o calendário e os filtros A/B/C do menu ganham um painel
próprio no estilo (classe `mm-agenda`), com as cores dos dias de sempre em tons para o fundo escuro. Arquivos: `static/css/Base/menu-moderno.css`, `static/javascripts/Base/menu-moderno.js`
e três linhas no `base.html` (também no do AppClinic, para as telas continuarem iguais na comparação).

## Tela de pacientes moderna (novo no Inno, 2.6.1)

Na tela "Iniciar" (cadastro de pacientes) o usuário escolhe entre a tela **clássica** (padrão) e a
**moderna** ("Experimentar a tela moderna" ao lado de "Pesquisar paciente"; "Tela clássica" volta).
É a mesma tela, com os mesmos campos, botões e funções (`iniciar.js` não muda): a moderna só troca o
visual (`static/css/Cadastros/paciente-moderno.css`, tudo debaixo de `html.paciente-moderno`) e
acrescenta um cabeçalho com o paciente (iniciais, nome, prontuário, idade, sexo, convênio e o estado
da ficha: nova, salva ou com alterações não salvas), a pesquisa em destaque, abas em botões e a barra
de ações flutuante (`static/javascripts/Cadastros/Pacientes/paciente-moderno.js`). A escolha fica no
usuário (`inno_preferencias`, chave `tela_paciente`). Testes: `node tools/testes/preferencias.js`.
Desde a 2.6.2 a tela moderna é compacta e responsiva: os invólucros do Bootstrap dentro dos dois
formulários viram `display: contents` e cada formulário vira uma grade (12 colunas em telas largas,
6 em notebook, 4 em tablet e 2 no celular), com os campos agrupados em Identificação, Contato,
Endereço e Convênio e observações (os títulos são `div.pm-secao` acrescentados por JS, fora dos
campos, então o Salvar manda o mesmo de sempre). Em telas a partir de 1200 px a pesquisa fica dentro
do cabeçalho do paciente; os botões (Histórico, Novo prontuário, Recibo, Ficha, Salvar) ficam na
barra flutuante de baixo (na 2.6.2 tinham subido para a barra de cima; voltaram na 2.7.1, a pedido
do dono). Sem rolagem para os lados.
Desde a 2.6.3, ao entrar na tela de pacientes (clássica ou moderna) o cursor já fica na pesquisa
(`FocaPesquisa` em `paciente-moderno.js`, que também é o que o item "Iniciar" desta tela chama: a
função não existia e o clique dava erro).

## Prontuário com visual moderno (novo no Inno, 2.7.0)

No atendimento (todas as abas), na lista de atendimentos e no histórico, o usuário escolhe o visual
**clássico** (padrão) ou o **moderno** no botãozinho do canto do cabeçalho ("Visual moderno" /
"Visual clássico"). O moderno muda **só cores, cantos e sombras**
(`static/css/Prontuario/prontuario-moderno.css`, tudo debaixo de `html.prontuario-moderno`): nenhum
tamanho, espaçamento ou posição muda (conferido medindo a posição e o tamanho de cada componente nas
10 abas, nos dois visuais). O botão de troca fica em posição absoluta, sem empurrar nada
(`static/javascripts/Prontuario/prontuario-moderno.js`). A escolha fica no usuário
(`inno_preferencias`, chave `tela_prontuario`).

Ditado por voz (2.7.2, só no visual moderno do atendimento): um microfone sobre o canto dos campos de
texto principais (queixa, história, observações do exame físico e do diagnóstico, evolução,
prescrição, exames, relatório e atestado), em posição absoluta, sem mudar nada de lugar
(`static/javascripts/Prontuario/ditado.js`). Usa o reconhecimento de voz do navegador
(`SpeechRecognition`, Chrome ou Edge, em pt-BR, exige HTTPS e permissão do microfone; no Chrome o
áudio é processado pelo serviço do Google). O texto entra onde está o cursor, com os comandos
"vírgula", "ponto", "dois pontos", "interrogação", "nova linha", "novo parágrafo", "apagar última
palavra" e "parar ditado"; cada trecho dispara o evento `input` do campo e, 1,5 s depois (desde a
2.7.4) e ao parar, o `blur`, que é o salvamento automático de sempre: grava mesmo sem clicar para
parar e com registros abertos pelo "Editar". Se a escuta anterior ainda está fechando, a nova
começa quando ela termina; sem som por 7 s, o balão avisa. Falhas de rede passageiras (o Chrome dá algumas) reconectam sozinhas, até 4 seguidas; depois disso para e explica (2.7.5). O Brave diz ter reconhecimento de voz mas não tem o serviço (toda escuta falha com "network"): é reconhecido por `navigator.brave.isBrave()` e o aviso indica Chrome/Edge ou o ditado do Windows (Windows + H), que funciona em qualquer navegador. Atalho: Ctrl+Shift+Espaço no campo em que está o cursor.

A troca do estilo do menu lateral ficou só no próprio
menu, embaixo (2.7.1); saiu da barra de cima e de "Minha conta".

## Lentidão, Memed e lista de Atendimentos (2.7.6)

- **Padrões de exame, prescrição e relatório:** as três listas eram buscadas ao abrir o
  prontuário (e de novo a cada clique em "Padrões"), com o texto inteiro de cada modelo. Agora o
  endereço fica em `data-lista-url` e a lista só vem ao clicar em "Padrões" (nos dois sistemas),
  e o servidor lê só as colunas que a lista mostra (a resposta é a mesma). Com 800 modelos, de
  90–180 ms para 20–40 ms por lista no servidor.
- **Pedidos lentos (só do Inno):** `server/util/lentidao.js` registra todo pedido acima de
  `LENTO_MS` (padrão 1500 ms) no log, como `[lento] 2345 ms GET /endereco (usuário)`, e guarda os
  últimos 200 em `/inno/lentidao/` (só administradores), para achar em produção o que demora.
- **Ditado:** o reposicionamento dos microfones só escreve quando a posição muda, e não roda no
  visual clássico nem com a aba escondida.
- **Memed:** cada pendência do cadastro (CPF, celular, nome da mãe...) é um botão que abre uma
  janela só com aquele dado (ou "Corrigir tudo de uma vez"); grava pelo mesmo `SalvaPaciente` da
  ficha do atendimento (com o `form_inicial`), confere o CPF (dígitos verificadores) e o celular
  antes, e depois confere a Memed de novo, que abre sozinha se não faltar mais nada.
- **Lista de Atendimentos no visual moderno:** os números do cabeçalho em cartões
  (`.prm-kpis`, `prm-extra-moderno`; o texto antigo continua no clássico), nome ao lado de cada
  filtro do menu (clicar no nome liga a chave). Nada muda de lugar e, desde a 2.7.8, as cores da
  tabela, dos botões e dos gráficos são as do clássico.

## Agenda no visual moderno (2.7.7)

`static/css/Agenda/agenda-moderna.css` (ligado em `Agenda/Consultas/Consultas.html`), com a mesma
chave do menu moderno (`html.menu-moderno`). Objetivo: mais horários na tela (numa tela de
1880x930, de 11 para 18 linhas; linha de 54 px para cerca de 35 px). Cabeçalho mais baixo com os
números do dia em cartões (`.agm-kpis`, preenchidos junto com os de sempre em `consultas.js`);
convênio e procedimento numa linha só; ícone de necessidade especial menor e sem o texto miúdo;
WhatsApp sem a vírgula e a quebra. Colunas, botões e ordem são os mesmos; o clássico fica igual.

**Botões e etiquetas (2.7.9):** hora, chegada, lixeira, código e nome viram botões claros sobre o
fundo da linha (texto na cor de link de sempre); a célula do status fica com a cor do período e a
cor do status (#FFFF5A livre, #fcf8e3 aguardando, #f2dede faltou, #dff0d8 em atendimento, #d9edf7
atendido) vai só para a etiqueta, e o botão do relógio (troca de status) fica redondo com a
mesma cor. Linha de cerca de 30 px.

**WhatsApp no topo (2.7.9, só do Inno):** no visual moderno, um botão ao lado do "Log out" mostra
o WhatsApp da clínica verde (conectado) ou vermelho (desconectado), consultando
`GET /inno/whatsapp/situacao/` (resposta guardada 30 s por clínica; a tela confere a cada minuto,
só com a aba visível). O clique abre `/cadastros/clinica/?whatsapp=<id>`, que carrega a clínica e
rola até a configuração do WhatsApp. No AppClinic o endereço não existe (404) e o botão some.

**Cores (decisão do dono, 2.7.8):** o visual moderno não troca as cores do clássico na área de
trabalho: fundo das linhas por período e por status, cor dos links, dos botões, da linha
selecionada e da área da prescrição ficam as originais, na Agenda, na lista de Atendimentos e
no prontuário. O moderno muda só tamanho, espaço e cantos (e o menu e o cabeçalho da página).
Ao mexer no visual moderno, confira as cores das duas versões com `getComputedStyle`.

## Auditoria: tudo o que os usuários gravam, com antes e depois (2.7.31, só do Inno)

Toda gravação feita durante um pedido de usuário (INSERT, UPDATE ou DELETE em qualquer tabela,
pelo `modelo.salva` ou direto pelo knex) vai para a tabela `inno_auditoria`
(`server/util/auditoria.js`, que envolve o executor de consultas do knex):

- data/hora, usuário (id e login), IP, tela (método e endereço), tabela, operação e id do registro;
- **antes**: as linhas atingidas, lidas com o mesmo WHERE antes de alterar ou excluir;
- **depois**: as linhas como ficaram (na inclusão, a linha gravada); e a lista dos campos alterados;
- uma linha de auditoria por registro atingido (até 500 por comando; o total fica anotado).

O registro vai na mesma conexão/transação da gravação: se ela for desfeita, a auditoria também.
Falha na auditoria nunca impede a gravação (fica no log do servidor). Senhas, tokens e chaves
aparecem como `***` (a lista de alterados mostra se mudaram). Não entram as tabelas que mudam
sozinhas a cada acesso (`inno_sessoes`, `inno_visual_trocas`, `django_session`) nem o log antigo
(`tb_usuarios_log`). Scripts de manutenção (fora de um pedido) não são auditados.

Página `/inno/auditoria/` (só administradores; atalho "Auditoria (antes e depois)" no menu do
usuário, nos dois visuais): filtros por período, usuário, tabela, operação, id do registro e texto
nos dados; cada linha abre os campos antes e depois, com "só os alterados", "Histórico deste
registro" e "Baixar JSON". Também abre já filtrada: `/inno/auditoria/?tabela=paciente&registro=49758`.
Testes: `node tools/testes/auditoria.js`.

## Pesquisa de paciente sem acento e pelo som (2.7.28, só do Inno)

O banco compara letra por letra: "sônia" (como o reconhecimento de voz escreve) não achava
"SONIA", e "Cananda" (a voz entendeu errado) não achava "Canança". Agora, quando a pesquisa
exata do nome não acha ninguém, `/cadastros/paciente/LocalizaPaciente/` procura
(`server/util/fonetica.js`):

1. sem acento ("sônia" acha "SONIA");
2. pelo som em português: c/k/qu, ç/s/z, ph/f, th/t, y/i, w/v, h mudo, l/u e m/n no fim da
   sílaba, e/i e o/u no fim ("Kananca" e "Canança"; "Tais" e "Thaís"; "Rafael" e "Raphael");
3. por nomes parecidos, com uma letra de diferença no som ("Cananda" acha "Canança"), do mais
   parecido para o menos.

Cada palavra pesquisada tem de combinar com uma palavra do nome, em qualquer ordem; "da", "de",
"do", "das" e "dos" não contam. Quando a pesquisa exata acha alguém, nada muda. Os achados vêm
com `"fonetica": true`: a caixa de pesquisa os mostra mesmo sem as letras digitadas no nome e
avisa "Nomes parecidos". A caixa de pesquisa também passou a ignorar acentos ao filtrar a lista
(2.7.29): no MySQL, que já ignora acentos, o servidor achava "SONIA" para "Sônia", mas a caixa
escondia o resultado porque comparava o texto com acento. Os nomes ficam na memória por 3 minutos e são relidos quando um
paciente é gravado ou excluído. Teste: `node tools/testes/pesquisa-paciente.js`.

## Pesquisa de paciente com as palavras em qualquer ordem (2.7.20)

`LocalizaPaciente` (Iniciar, Histórico e Agenda), no Inno e no AppClinic (`Cadastros/Pacientes/ajax.py`):
com mais de uma palavra, cada palavra tem de estar no nome, em qualquer ordem e posição
("diego sanches" acha "Diego João Sanches"; "sanches diego" também). Uma palavra só, código e
CPF continuam como antes. Teste: `node tools/testes/pesquisa-paciente.js`; o `roteiro.js` da
comparação tem 4 pesquisas assim.

## Botões transparentes no visual moderno (2.7.19, decisão do dono)

Em `Base/menu-moderno.css`, todos os `.btn` do visual moderno ficam transparentes: borda, texto e
um fundo leve (8%) na cor do botão no clássico (`--b`: primary #1ab394, success #1c84c6, info
#23c6c8, warning #f8ac59, danger #ed5565, default, white); ao passar o mouse ou focar, enchem com
a cor cheia e sobem 1 px; no clique, afundam. Em fundo escuro (`.page-heading`, destaque do
próximo paciente, cabeçalho de janela) o texto fica branco sobre o vidro da cor. Os estilos
antigos que pintavam botões por conta própria (barra da tela Iniciar, janela da Memed, topo do
prontuário) passaram a usar este. É a exceção, pedida pelo dono, à regra das cores (CLAUDE.md).

## Da ficha do paciente para a Agenda e de volta; aba Agendamentos moderna (2.7.23)

- O duplo clique numa consulta da aba Agendamentos (Iniciar e Histórico) leva também
  `consulta=<id>`, `volta_paciente=<id>` e `volta=<página>`. Na Agenda, a consulta é procurada
  até 15 s depois de abrir: se está num período desligado (chaves A, B, C), o período é ligado
  (com aviso); depois a tela rola até a linha e a destaca: contorno laranja grosso, pisca 3 vezes
  ao chegar e fica até o primeiro clique ou tecla (sobrevive às atualizações da agenda) (2.7.25). Antes, a linha ficava escondida e a
  agenda parecia não ser a do paciente. Se não estiver na agenda, avisa.
- Botão "Voltar a Fulano" na barra de baixo, junto dos outros botões, sempre à vista (2.7.24; na
  2.7.23 ficava ao lado da data): volta à Iniciar com `?paciente=<id>&aba=agendamentos`
  (a tela abre esse paciente e a aba) ou, vindo do Histórico, à página anterior.
- Visual moderno, aba Agendamentos (`paciente-moderno.js`/`.css`, `.mf-extra`): cartão da próxima
  consulta (dia da semana, "hoje/amanhã/em X dias", médico, procedimento, situação e "Ver na
  agenda") e os números do paciente (consultas, próximas, atendidas, faltas); consultas futuras
  em negrito. A tabela e as cores dela são as de sempre.

## Data da agenda no título (2.7.18)

Nos dois visuais, a data da agenda aberta fica na mesma linha do título "Agenda de Consultas"
(`#titDataTopo`, em `Agenda/Consultas/Consultas.html` dos dois repositórios): dia da semana,
data e a etiqueta "hoje" quando for o dia atual. Preenchida por `AgendaDataTopo()` junto com a
data do rodapé (`#titData`); no moderno vira uma pílula clara sobre o cabeçalho escuro.

## Início e fim da consulta sem confusão e painel do dia (2.7.16)

Nos dois visuais (a favor do usuário; está em "Diferenças em relação ao AppClinic"):
- **Iniciar Atendimento** (lista e painel) com outro paciente ainda "em atendimento": pergunta se
  encerra aquele antes ("Encerrar Fulano e iniciar"), ou deixa iniciar sem encerrar (link).
- **Encerrar** na lista: confirmação com o nome; aviso de sucesso; se o servidor não confirmar ou
  a conexão falhar, avisa que a consulta NÃO foi encerrada (antes, nada aparecia).
- **Encerrar Consulta** no prontuário: confirmação com o nome e o tempo de consulta; antes de
  encerrar, faz o campo em edição gravar (blur) e espera os pedidos em andamento (`$.active`, até
  10 s); se o cadastro do paciente tem alterações não salvas (Fichas `pacienteAtendimento`), pede
  para salvar antes; erro avisa que não encerrou. Na volta à lista, aviso "Consulta de Fulano
  encerrada" (`sessionStorage`).

No visual moderno, a lista ganha o **painel do dia** (`#atdPainel`, `prm-extra-moderno`, preenchido
por `PainelDoDia` com os dados de `TabelaMedico`): próximo paciente (o primeiro AGUARDANDO por
chegada, com o tempo de espera ao vivo e o botão "Iniciar atendimento", que faz o mesmo que o da
linha), sala de espera (até 6, tempo em verde/âmbar/vermelho com 20 e 40 min) e progresso do dia
(atendidos sobre agendados + encaixes + balcão, e quem está em atendimento). Os botões da linha
ganham ícones e o "Encerrar" fica mais afastado do "Continuar"; as cores são as de sempre.

## Uso do visual moderno e histórico de entradas e saídas (2.7.15, só do Inno)

`server/util/uso-visual.js` + `templates/Inno/uso-visual.html`, página `/inno/visual/` (dados em
`/inno/visual/dados/?dias=`), só para superusuário/administrador; no visual moderno o superusuário
tem o atalho no menu "Minha conta". Mostra quem usa cada visual (e desde quando), quem está
usando agora (acesso nos últimos 5 min) e em qual tela, o histórico de entradas e saídas e as
trocas de visual.
- `inno_sessoes`: cada login abre uma linha (identificador `sid` no cookie da sessão), com o
  visual da entrada e o atual, entrada, último acesso (gravado no máximo 1 vez por minuto),
  saída no Logout (`como_saiu = 'logout'`), pedidos, IP e navegador. Sem Logout e 30 min sem uso:
  a saída é o último acesso ("fechou sem sair"). Sessões abertas antes desta versão entram no
  primeiro acesso, marcadas como "aprox.".
- `inno_visual_trocas`: cada troca clássico <-> moderno (gravada por `preferencias.grava`).
- As tabelas são criadas sozinhas; falha no registro nunca atrapalha o usuário.
- A página se atualiza sozinha a cada 10 s, em silêncio (só redesenha se algo mudou; ponto "ao
  vivo" com a hora da última leitura; atualiza também ao voltar para a aba). (2.7.17)
- Sessão aberta antes do registro: `sid` fixo `aprox-<usuário>-<dia>` (na 2.7.15 cada pedido
  simultâneo sorteava um e abria sessões "fantasma" de 0 min); as fantasmas já gravadas
  (aproximadas, sem uso e sem Logout) são apagadas ao abrir as tabelas.
- **AppClinic também (2.7.21):** `appClinic/uso_sessoes.py` (middleware + sinais de login/logout
  do Django) grava nas mesmas `inno_sessoes`, com `sistema = 'AppClinic'` (visual sempre clássico),
  último acesso no máximo 1 vez por minuto. A página mostra a coluna Sistema (Inno/AppClinic),
  o "Último login" de cada usuário (`last_login`, gravado pelos dois sistemas) e "usando" também
  para quem está no AppClinic (sessão sem saída com acesso nos últimos 6 min). Antes, quem
  entrava pelo AppClinic não aparecia em lugar nenhum. As tabelas são criadas pelo Inno; sem elas
  o AppClinic não grava nada.
- **Diagnóstico (2.7.22):** os erros do registro não são mais engolidos em silêncio: vão para o
  log do servidor (`[uso-visual] ...`) e para o quadro "Funcionamento do registro" da página
  (processo, logins, gravações, logouts, sessões de hoje no banco e os 20 últimos erros).
- Teste: `node tools/testes/uso-visual.js` e `node tools/testes/uso-appclinic.js ../appclinic ~/venv-dj/bin/python`.

**Uma linha por dia de uso (2.7.30).** A sessão dura 14 dias contados do último uso, e quem nunca
clica em Sair (comum nos consultórios) ficava com uma linha só, com a entrada de dias atrás: o
trabalho do dia não aparecia no histórico. Agora, no primeiro acesso de cada dia, a sessão ganha
a linha do dia (`sid@AAAA-MM-DD`), com a entrada nesse acesso e a marca "(já conectado)"; a linha
do dia anterior fica com a saída no último acesso daquele dia.

## Janela do paciente da Agenda e do atendimento no visual moderno (2.7.13)

A janela `#modalCadastrar` ("Cadastra Novo Paciente", na Agenda e no atendimento) ganha no
moderno (`InnoFichaModal` em `Base/menu-moderno.js`, estilo `.mf-*` em `Base/menu-moderno.css`):
cabeçalho escuro com as iniciais, o nome e os chips do paciente (cadastrado/novo, prontuário,
idade, convênio), títulos dos grupos (Identificação, Nascimento e filiação, Endereço, Contato,
Convênio e médico) e campos arredondados. Mesmos campos, mesma ordem e botões com as cores de
sempre; os títulos são `div.mf-extra`, que no clássico ficam escondidos.

Desde a 2.7.14 a janela é compacta para caber inteira na tela sem rolagem (765 px numa tela de
930 px; a clássica tem 876 px e rola), e os botões Salvar e Fechar ficam numa barra flutuante
embaixo, à direita (`position: sticky`): se a tela for baixa e a janela rolar, eles continuam à
mão. Por isso o `.modal-content` não usa `overflow: hidden` (os cantos ficam no cabeçalho).

## Pesquisa de paciente por voz (2.7.11; Histórico e nova fala na 2.7.12)

Na tela Iniciar e no Histórico, no visual moderno, um microfone dentro da caixa de pesquisa
`#pesquisa_str_iniciar` (`InnoPesquisaVoz` em `Base/menu-moderno.js`, que se liga sozinho depois
que a página abre; estilo `.mv-*` em `Base/menu-moderno.css`). Cada fala começa uma pesquisa nova:
apaga o texto e a lista anteriores (`clear(true)` silencioso, sem trocar o paciente aberto). o reconhecimento de voz do navegador (pt-BR, uma frase) põe o
que foi falado na pesquisa do selectize (`setTextboxValue` + `onSearchChange` + `open`) e a lista
de pacientes abre; o resto é a pesquisa de sempre. Pontuação do fim é tirada e um número falado
em partes ("10 01") vira "1001". Brave e navegadores sem o serviço recebem o aviso com o Chrome,
o Edge ou o Windows + H, como no ditado do prontuário.

## Foto do contato no envio do WhatsApp (2.7.27)

A janela de envio da Agenda mostra a foto do paciente no WhatsApp, com Evolution API ou WAHA
(mesma mudança no AppClinic, em `WhatsApp/services.py` e `WhatsApp/evolution.py`):

- pergunta primeiro ao WhatsApp qual é o número certo (números antigos, registrados sem o 9) e
  só depois tenta as variações com e sem o 9;
- na Evolution, se `fetchProfilePictureUrl` não traz a foto, usa a dos contatos guardados
  (`findContacts`, `profilePicUrl`);
- o servidor baixa a foto e a devolve embutida (`data:image/...`), porque o link do WhatsApp
  expira e o navegador pode bloqueá-lo; se não conseguir baixar, devolve o link como antes.

Clicar na foto a amplia no meio da tela; clicar de novo, no fundo ou apertar Esc a devolve ao
lugar. Sem foto (contato que esconde a foto), o clique não faz nada.

## Logo do WhatsApp com fundo branco (2.7.10)

A `neuro100.png` tem fundo transparente (70% da imagem, com os pixels transparentes em preto) e o
WhatsApp converte a imagem para JPEG: o fundo chegava preto. As mensagens ao paciente (agenda e
robô, nos dois sistemas) passam a usar `static/img/neuro100-whatsapp.jpg`, a mesma logo sobre fundo
branco, com margem e 4x maior (448x488) para não ficar borrada. A `neuro100.png` continua nos
impressos e no campo `logo` do `agenda_texto`.

## Diferenças em relação ao AppClinic

- **Pesquisa de paciente sem acento e pelo som (2.7.28):** quando o AppClinic devolveria a lista
  vazia, o Inno devolve os nomes parecidos, com `"fonetica": true`. Veja a seção acima.

- **Iniciar e encerrar consulta (2.7.16):** o Inno confirma antes de encerrar (lista e prontuário),
  avisa se não encerrou, espera o prontuário gravar antes de encerrar e pergunta ao iniciar um
  paciente quando outro ainda está em atendimento. O AppClinic encerra com um clique, sem aviso.

O Inno reproduz até os erros do AppClinic, porque as telas contam com eles. As exceções, todas a favor do usuário:

- Entrar pela página `/login/` direto não leva mais a uma página "não encontrada" (`/login/None`).
- Cadastro de paciente (2.4.23): uma ficha nunca é gravada por cima de outro paciente. Na tela
  de pacientes e na ficha da agenda, a resposta atrasada de um paciente aberto antes do
  "Novo prontuário" é descartada (antes ela trazia o paciente de volta, com o ID dele, e o
  "Salvar" gravava os dados novos nele). E o `SalvaPaciente` confere o código do prontuário
  da tela com o do ID: se forem de pacientes diferentes, não grava nada e explica
  (`{"erro": ["codigo"], "mensagem": "..."}`), depois da validação do formulário. Depois de
  salvar, a ficha mostra o código gravado; o duplo clique num homônimo pede confirmação;
  o recibo novo usa o paciente da ficha (antes lia o campo ID do próprio recibo); erro de
  validação na tela de pacientes volta a marcar os campos (a tela esperava `erro === true`).
  Teste: `node tools/testes/paciente-sobrepoe.js`.
- "Gerenciar logs" (`/logs/painel/`, 2.7.33 e 2.7.34): o AppClinic monta o log inteiro numa
  página só (com o volume de hoje, o navegador travava). O Inno mostra o log **em páginas de 100
  registros** (`?pagina=N`), do mais novo para o mais velho, com "« Primeira", "‹ Anterior" e
  "Próxima ›" levando os filtros; e aplica os filtros que a tela já tinha e o Django ignorava
  (usuário, data de início e de fim; a lista de usuários agora vem preenchida). A DataTable
  da página não pagina mais sozinha (continua ordenando e pesquisando dentro da página). Busca
  pela chave (`id`), porque `created_at` não tem índice, lendo um registro a mais para saber se
  há próxima página (contar tudo leria a tabela inteira), e ordena a página por `created_at`
  como o Django. Na comparação, `GET /logs/painel/` aparece diferente por isso.
  Teste: `node tools/testes/logs-painel.js`.
- Troca da pessoa de um prontuário (2.7.32): o nome de um paciente já cadastrado não vira o de
  outra pessoa sem confirmação. Se o nome novo não tem nenhuma palavra em comum com o antigo
  (sem acento, sem "da/de/dos", palavras de 3 letras ou mais), o `SalvaPaciente` não grava e
  responde `{"erro": ["paciente"], "troca_nome": {id, codigo, de, para}, "mensagem": ...}`; as
  telas (Iniciar, Agenda, Atendimento e correção da Memed) perguntam "Este prontuário é de outra
  pessoa?", com "Não salvar" como padrão, e só "É a mesma pessoa: corrigir o nome" grava
  (`confirma_nome=1`). Correções (palavra em comum, acento, sobrenome a mais) gravam direto.
  Caso que levou a isso: a ficha de GIVANILDO DA SILVA aberta, "Novo prontuário" cancelado em
  "Voltar para a ficha" e o nome de PAULO HENRIQUE DE OLIVEIRA ROCHA digitado e salvo nela: só o
  nome mudou, e o Givanildo sumiu da pesquisa. Cancelar o "Novo prontuário" agora avisa que a
  ficha continua sendo a do paciente aberto. Teste: `node tools/testes/paciente-sobrepoe.js`.
- Proteção do cadastro de paciente (2.4.24), depois de uma varredura pelas perdas de cadastro:
  - a sessão de 14 dias conta do último uso, não do login (no Django contava do login e caía no
    meio do trabalho); no AppClinic, `SESSION_SAVE_EVERY_REQUEST = True` faz o mesmo;
  - sessão expirada (401) com uma ficha alterada não sai mais da tela: avisa, abre o login em
    outra aba e o usuário volta e clica em Salvar (sem ficha alterada, vai para o login como antes);
    o token CSRF é lido a cada envio (muda ao entrar de novo);
  - as fichas de paciente (tela de pacientes, agenda e atendimento) avisam antes de serem
    trocadas, fechadas ou de a página sair com alterações não salvas (`Fichas` em
    `static/javascripts/Base/baseService.js`); na tela de pacientes e na agenda, o que foi
    digitado fica num rascunho do navegador até salvar e é oferecido de volta ao reabrir;
  - falha ao gravar (erro do servidor, sem conexão) na agenda e no atendimento mostra
    "Dados NÃO salvos" e mantém a ficha aberta (antes não mostrava nada);
  - as telas mandam também `form_inicial` (a ficha como estava ao abrir): o `SalvaPaciente`
    grava só os campos que o usuário mudou e mantém o valor do banco nos outros, para uma
    ficha aberta há tempo não desfazer o que outra pessoa alterou (sem `form_inicial`, grava
    tudo como antes);
  - convênio, plano e médico vazios no cadastro (o servidor manda `'None'`) limpam o campo na
    tela: antes o plano virava uma opção inválida e o Salvar dava erro (sem aviso até a 2.4.23),
    e o convênio/médico continuavam os do paciente aberto antes, sendo gravados no novo.
  Testes: `node tools/testes/paciente-sobrepoe.js` e, para a ferramenta de recuperação
  (`tools/manutencao/pacientes-sobrescritos.js`), `node tools/testes/pacientes-sobrescritos.js`.
- Telas que não carregavam por completo (2.4.25): o `?release` dos arquivos .js/.css segue o
  `versoes.json` do disco (antes só mudava ao reiniciar o Inno; depois de um `git pull` sem
  reiniciar, o navegador podia juntar um .js novo com outro antigo do cache, e a tela de
  pacientes ficava sem o botão Salvar funcionando, sem aviso). Se um .js do sistema falhar ao
  abrir a tela, aparece uma faixa vermelha pedindo Ctrl+F5 (`base.html`, também no AppClinic).
  Erro de validação nas fichas de paciente diz quais campos estão errados e abre a aba deles
  (`mostraErrosFicha` em `baseService.js`).
- Endereços chamados sem a barra final respondem direto, sem o redirecionamento extra.
- A primeira vez que um usuário sem preferências salvas abre um paciente (ou a agenda), o Django dava erro. O Inno cria as preferências com os valores padrão.
- Impressos: o nome do arquivo com acento (resumo de atendimentos) vai no formato MIME (`=?utf-8?b?...?=`), porque o Node não envia latin-1 cru no cabeçalho.
- Criar horários com intervalo negativo travava o AppClinic num laço sem fim; o Inno ignora esse intervalo.
- Ao abrir a agenda, se a lista de médicos chegava antes do calendário ter data, a tela pedia a agenda de "NaN-NaN-NaN" e recebia erro. O Inno espera a data.
- WhatsApp e Memed: quando o servidor de fora não responde, algumas respostas trazem o texto do erro de rede (`"error": "..."`). O texto é parecido com o do Python (`HTTPConnectionPool(...): Max retries exceeded...`), mas não idêntico, porque vem do Node.
- Atestado antigo: o CID gravado que não está na tabela de CID (ex.: "G43") não aparecia
  ao selecionar o atestado, e o salvamento seguinte apagava o CID. O Inno mostra o código.
- Atestado (e as outras seções do prontuário) gravado sem usuário ou sem médico: salvar e
  imprimir davam "Este campo não pode ser nulo.". O Inno aceita a chave vazia.
