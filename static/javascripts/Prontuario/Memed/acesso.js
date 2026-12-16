/* =========================================================================
 * Aba Memed do atendimento
 *
 * 1. Pergunta ao servidor quem prescreve e com qual token
 *    (/api/memed/acesso/): o do médico ou, se ele ainda não estiver
 *    habilitado, o acesso reserva da clínica.
 * 2. Confere o cadastro do paciente (/api/agenda/<consulta>/dados_para_memed/):
 *    nome, CPF e celular são obrigatórios; o resto vira aviso.
 * 3. Carrega o módulo da Memed uma vez só, com esse token, e abre a receita
 *    já com o paciente da consulta.
 * ======================================================================= */
const MemedAcesso = (function () {

    // opções do receituário (as mesmas da versão anterior)
    const OPCOES = {
        deletePatient: false,
        removePatient: false,
        editPatient: false,
        historyPrescription: true,
        newPrescription: true,
        optionsPrescription: true,
        removePrescription: true,
        setPatientAllergy: false,
        autocompleteIndustrialized: true,
        autocompleteManipulated: true,
        autocompleteCompositions: true,
        autocompletePeripherals: true,
        copyMedicalRecords: true,
        buttonClose: true,
        newFormula: true,
        allowShareModal: true,
        guidesOnboarding: true,
        conclusionModalEdit: false,
        dropdownSync: true,
        showProtocol: true,
        showHelpMenu: true,
    };

    let modulo = null;          // Promise: módulo da Memed pronto
    let tokenCarregado = null;  // token com que o módulo foi aberto
    let abrindo = false;

    const esc = function (t) { return $('<div>').text(t == null ? '' : String(t)).html(); };

    function consultaAtual() {
        const id = parseInt($('#id_fk_consulta_atual').val(), 10);
        return id > 0 ? id : 0;
    }

    function estado(tipo, texto, botao) {
        const $e = $('#memedAtdEstado');
        if (!tipo) { $e.addClass('hidden').empty(); return; }
        const icone = {
            carregando: 'fa-spinner fa-spin',
            vazio: 'fa-user-o',
            erro: 'fa-exclamation-triangle',
            bloqueado: 'fa-id-card-o',
        }[tipo] || 'fa-info-circle';
        $e.removeClass('hidden').html(
            '<i class="fa ' + icone + '" aria-hidden="true"></i>' + esc(texto) +
            (botao ? '<br><button type="button" class="btn btn-white btn-sm">' + esc(botao.texto) + '</button>' : '')
        );
        if (botao) { $e.find('button').on('click', botao.acao); }
    }

    function desenhaPrescritor(acesso) {
        const p = acesso.prescritor;
        const $car = $('#memedAtdCarimbo');
        if (p) {
            const crm = p.crm ? 'CRM ' + p.crm + (p.crm_uf ? '-' + p.crm_uf : '') : 'CRM não informado';
            $car.attr('class', 'memed-carimbo' + (acesso.origem === 'medico' ? '' : ' is-apagado')).html(
                '<span class="memed-carimbo-nome">' + esc(p.nome || 'Sem nome') + '</span>' +
                '<span class="memed-carimbo-crm">' + esc(crm) + '</span>' +
                (p.especialidade ? '<span class="memed-carimbo-esp">' + esc(p.especialidade) + '</span>' : '')
            );
        } else {
            $car.attr('class', 'memed-carimbo is-vazio')
                .html('<span class="memed-carimbo-nome">Sem médico vinculado</span><span class="memed-carimbo-crm">Usuário sem cadastro de médico</span>');
        }

        const $chip = $('#memedAtdChip');
        const $txt = $('#memedAtdExplica');
        if (acesso.origem === 'medico') {
            $chip.attr('class', 'memed-chip is-ok').text('Acesso próprio do médico');
            $txt.text('A receita sai em nome deste médico.');
        } else if (acesso.origem === 'reserva') {
            $chip.attr('class', 'memed-chip is-warn').text('Acesso reserva da clínica');
            $txt.html(p
                ? 'Este médico ainda não está habilitado na Memed, então a receita sai pelo acesso reserva da clínica. ' +
                  'Para habilitar: <strong>Cadastros &gt; Médicos &gt; Prescrições Memed</strong>.'
                : 'Seu usuário não está ligado a um médico, então a receita sai pelo acesso reserva da clínica.');
        } else {
            $chip.attr('class', 'memed-chip is-bad').text('Sem acesso à Memed');
            $txt.html('Nem o médico nem a clínica têm acesso configurado. Habilite o médico em ' +
                '<strong>Cadastros &gt; Médicos &gt; Prescrições Memed</strong>.');
        }
    }

    function desenhaPendencias(dados) {
        const $a = $('#memedAtdAviso');
        const faltas = dados.pendencias || [];
        if (!faltas.length) { $a.addClass('hidden').empty(); return; }
        const obrig = faltas.filter(function (f) { return f.obrigatorio; });
        // cada pendência é um atalho: abre uma janela só com aquele dado para corrigir ali mesmo
        const lista = function (fs) {
            return '<span class="memed-faltas">' + fs.map(function (f) {
                return '<button type="button" class="memed-falta-bt" data-campo="' + esc(f.campo) + '" title="Corrigir agora">' +
                    '<i class="fa fa-pencil" aria-hidden="true"></i> ' + esc(f.rotulo) + '</button>';
            }).join('') + '</span>';
        };
        const outros = faltas.filter(function (f) { return !f.obrigatorio; });
        let html = '<i class="fa ' + (obrig.length ? 'fa-ban' : 'fa-exclamation-circle') + '" aria-hidden="true"></i><div>';
        if (obrig.length) {
            html += '<p>Faltam no cadastro do paciente ' + lista(obrig) + ' Sem esses dados a Memed não abre a receita.</p>';
        }
        if (outros.length) {
            html += '<p>' + (obrig.length ? 'Também está incompleto: ' : 'Cadastro do paciente incompleto: ') + lista(outros) +
                ' A receita comum sai assim mesmo; receitas especiais podem exigir esses dados.</p>';
        }
        if (faltas.length > 1) {
            html += '<p class="memed-faltas-todas"><button type="button" class="memed-falta-todas">' +
                '<i class="fa fa-pencil-square-o" aria-hidden="true"></i> Corrigir tudo de uma vez</button></p>';
        }
        html += '</div>';
        pendentes = faltas;
        $a.toggleClass('is-bad', obrig.length > 0).removeClass('hidden').html(html);
    }

    /* ---------------- atalhos de correção (janela pequena por pendência) ----------------
     * Grava pelo mesmo caminho da ficha do paciente do atendimento (SalvaPaciente com o
     * form_inicial: o servidor grava só o que mudou) e depois confere a Memed de novo. */
    let pendentes = [];
    const CAMPOS = {
        paciente: {rotulo: 'Nome do paciente', dica: 'Nome completo, como no documento.'},
        cpf: {rotulo: 'CPF', dica: 'Só os números; os pontos entram sozinhos.', mascara: '000.000.000-00', modo: 'numeric'},
        celular: {rotulo: 'Celular com DDD', dica: 'DDD e número, por exemplo (11) 98765-4321.', celular: true, modo: 'tel'},
        endereco: {rotulo: 'Endereço', dica: 'Rua, avenida...'},
        endereco_numero: {rotulo: 'Número', dica: 'Número da casa ou do prédio.'},
        bairro: {rotulo: 'Bairro'},
        cidade: {rotulo: 'Cidade'},
        estado: {rotulo: 'UF', dica: 'Sigla do estado, por exemplo SP.', max: 2, maiusculas: true},
        mae: {rotulo: 'Nome da mãe', dica: 'Algumas receitas especiais pedem esse dado.'},
        sexo: {rotulo: 'Gênero', opcoes: [['M', 'Masculino'], ['F', 'Feminino']]},
    };

    function cpfValido(c) {
        c = String(c || '').replace(/\D/g, '');
        if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) { return false; }
        for (let t = 9; t < 11; t++) {
            let soma = 0;
            for (let i = 0; i < t; i++) { soma += parseInt(c.charAt(i), 10) * (t + 1 - i); }
            if (((soma * 10) % 11) % 10 !== parseInt(c.charAt(t), 10)) { return false; }
        }
        return true;
    }
    function confereCampo(campo, v) {
        const d = String(v || '').replace(/\D/g, '');
        if (campo === 'cpf') { return cpfValido(d) ? '' : (d.length !== 11 ? 'O CPF tem 11 números.' : 'Este CPF não é válido: confira os números.'); }
        if (campo === 'celular') { return d.length >= 10 && d.length <= 11 ? '' : 'Informe o DDD e o número (10 ou 11 números).'; }
        if (campo === 'estado') { return /^[A-Za-z]{2}$/.test(String(v).trim()) ? '' : 'Use a sigla do estado, com 2 letras.'; }
        return String(v || '').trim() ? '' : 'Preencha este campo.';
    }

    function janela() {
        let $m = $('#memedCorrige');
        if ($m.length) { return $m; }
        $m = $('<div class="modal inmodal memed-corrige" id="memedCorrige" tabindex="-1" role="dialog" aria-hidden="true">' +
            '<div class="modal-dialog"><div class="modal-content">' +
            '<div class="modal-header"><button type="button" class="close" data-dismiss="modal"><span aria-hidden="true">&times;</span></button>' +
            '<i class="fa fa-user modal-icon"></i><h4 class="modal-title">Completar o cadastro</h4>' +
            '<small class="memed-corrige-sub"></small></div>' +
            '<form class="modal-body" autocomplete="off"></form>' +
            '<div class="modal-footer"><button type="button" class="btn btn-white" data-dismiss="modal">Cancelar</button>' +
            '<button type="button" class="btn btn-primary memed-corrige-salva"><i class="fa fa-check"></i> Salvar e conferir</button></div>' +
            '</div></div></div>').appendTo('body');
        $m.on('submit', 'form', function (e) { e.preventDefault(); salvaCorrecao(); });
        $m.on('click', '.memed-corrige-salva', salvaCorrecao);
        $m.on('shown.bs.modal', function () { $m.find('.form-control').first().trigger('focus').trigger('select'); });
        return $m;
    }

    function corrige(campos) {
        const $f = $('#formCadastrar');
        const nome = $('#formCadastrar #id_paciente').val() || $('#nome_cab').text();
        if (!$f.length || !$('#formCadastrar #id_id').val()) {
            // ficha ainda não carregada (ou outra tela): abre o cadastro completo
            if (typeof Cadastro === 'function') { Cadastro(); return; }
            swal('Cadastro do paciente', 'Abra o cadastro do paciente pelo nome no topo da tela e complete os dados.', 'info');
            return;
        }
        const $m = janela();
        const $corpo = $m.find('.modal-body').empty();
        $m.find('.memed-corrige-sub').text(nome ? 'Paciente: ' + nome : '');
        $m.find('.modal-title').text(campos.length > 1 ? 'Completar o cadastro' : (CAMPOS[campos[0]] || {}).rotulo || 'Completar o cadastro');
        campos.forEach(function (campo) {
            const def = CAMPOS[campo] || {rotulo: campo};
            const atual = $f.find('[name="' + campo + '"]').val() || '';
            const id = 'memedCorrige_' + campo;
            let $in;
            if (def.opcoes) {
                $in = $('<select class="form-control"></select>').append('<option value="">Escolha...</option>');
                def.opcoes.forEach(function (o) { $in.append($('<option>').val(o[0]).text(o[1])); });
            } else {
                $in = $('<input type="text" class="form-control">');
                if (def.max) { $in.attr('maxlength', def.max); }
                if (def.modo) { $in.attr('inputmode', def.modo); }
            }
            $in.attr({id: id, 'data-campo': campo}).val(atual);
            const obrig = pendentes.some(function (p) { return p.campo === campo && p.obrigatorio; });
            const $g = $('<div class="form-group"></div>')
                .append($('<label>').attr('for', id).text(def.rotulo).append(obrig ? ' <span class="memed-obrig">obrigatório para a Memed</span>' : ''))
                .append($in)
                .append(def.dica ? $('<small class="help-block"></small>').text(def.dica) : '')
                .append('<small class="memed-corrige-erro"></small>');
            $corpo.append($g);
            if (def.mascara && $.fn.mask) { $in.mask(def.mascara); }
            if (def.celular && $.fn.mask) {
                const comportamento = function (v) { return v.replace(/\D/g, '').length === 11 ? '(00) 00000-0000' : '(00) 0000-00009'; };
                $in.mask(comportamento, {onKeyPress: function (v, e, f, o) { f.mask(comportamento.apply({}, arguments), o); }});
            }
            if (def.maiusculas) { $in.on('input', function () { this.value = this.value.toUpperCase(); }); }
        });
        $m.find('.memed-corrige-salva').prop('disabled', false).html('<i class="fa fa-check"></i> Salvar e conferir');
        $m.modal('show');
    }

    function salvaCorrecao() {
        const $m = $('#memedCorrige'), $f = $('#formCadastrar');
        let ok = true;
        const valores = {};
        $m.find('[data-campo]').each(function () {
            const campo = $(this).data('campo'), v = $.trim($(this).val());
            const erro = confereCampo(campo, v);
            $(this).closest('.form-group').toggleClass('has-error', !!erro).find('.memed-corrige-erro').text(erro);
            if (erro) { if (ok) { $(this).trigger('focus'); } ok = false; }
            valores[campo] = v;
        });
        if (!ok) { return; }
        // passa os valores para a ficha do paciente e grava pelo mesmo caminho dela
        Object.keys(valores).forEach(function (c) { $f.find('[name="' + c + '"]').val(valores[c]); });
        const envia = function (confirmaNome) {
        const $bt = $m.find('.memed-corrige-salva').prop('disabled', true).html('<i class="fa fa-spinner fa-spin"></i> Salvando...');
        $.ajax({
            url: '/cadastros/paciente/SalvaPaciente/',
            data: {form: $f.serialize(true), form_inicial: (typeof inicialCadastro !== 'undefined' ? inicialCadastro : ''), paciente: $('#formCadastrar #id_id').val(),
                   confirma_nome: confirmaNome === true ? '1' : ''},
            method: 'POST',
        }).fail(function (xhr) {
            $bt.prop('disabled', false).html('<i class="fa fa-check"></i> Salvar e conferir');
            if (xhr && xhr.status === 401) { return; }   // sessão expirada: o aviso é do baseService
            swal('Dados NÃO salvos', 'Houve uma falha ao gravar (' + ((xhr && xhr.status) || 'sem conexão') + '). Tente de novo.', 'error');
        }).done(function (data) {
            $bt.prop('disabled', false).html('<i class="fa fa-check"></i> Salvar e conferir');
            if (data && data.troca_nome) { confirmaTrocaNome(data.troca_nome, function () { envia(true); }); return; }
            if (data && data.erro) {
                if (data.mensagem) { swal('Dados não salvos', data.mensagem, 'error'); return; }
                const erros = Array.isArray(data.erro) ? data.erro : Object.keys(data.erro || {});
                let mostrou = false;
                erros.forEach(function (c) {
                    const $g = $m.find('[data-campo="' + c + '"]').closest('.form-group');
                    if ($g.length) { $g.addClass('has-error').find('.memed-corrige-erro').text('Valor não aceito: confira.'); mostrou = true; }
                });
                if (!mostrou) {
                    // o erro é de outro campo da ficha: abre a ficha completa, com os erros marcados
                    $m.modal('hide');
                    if (typeof Cadastro === 'function') { Cadastro(); }
                    if (typeof mostraErrosFicha === 'function') { mostraErrosFicha(data.erro, $('#modalCadastrar')); }
                }
                return;
            }
            if (data && data.success) {
                if (typeof inicialCadastro !== 'undefined') { inicialCadastro = $f.serialize(); }
                if (typeof Fichas !== 'undefined') { Fichas.descarta('pacienteAtendimento'); }
                if (valores.paciente) { $('#nome_cab').text(valores.paciente); }
                $m.modal('hide');
                toastr.success('Cadastro do paciente atualizado.', 'Memed');
                abrir();   // confere de novo: se não falta mais nada, a receita já abre
            }
        });
        };
        envia();
    }

    $(document).on('click', '.memed-falta-bt', function () { corrige([$(this).data('campo')]); });
    $(document).on('click', '.memed-falta-todas', function () {
        corrige(pendentes.map(function (p) { return p.campo; }).filter(function (c) { return CAMPOS[c]; }));
    });

    function carregaModulo(token, script) {
        if (modulo) { return modulo; }
        modulo = new Promise(function (resolve, reject) {
            const limite = setTimeout(function () {
                reject(new Error('A Memed não respondeu. Verifique a internet e tente de novo.'));
            }, 30000);
            const s = document.createElement('script');
            s.src = script;
            s.setAttribute('data-token', token);
            s.setAttribute('data-container', 'prescricao-memed');
            s.onerror = function () {
                clearTimeout(limite);
                reject(new Error('Não foi possível carregar a Memed. Verifique a internet e tente de novo.'));
            };
            s.onload = function () {
                MdSinapsePrescricao.event.add('core:moduleInit', function (mod) {
                    if (mod.name !== 'plataforma.prescricao') { return; }
                    clearTimeout(limite);
                    // receita impressa: guarda junto da prescrição da consulta (como antes)
                    MdHub.event.add('prescricaoImpressa', function (prescriptionData) {
                        if (typeof prescricao === 'undefined') { return; }
                        const obj = prescricao.getObject();
                        obj['prescricao_memed'] = prescriptionData;
                        prescricao.store(obj);
                    });
                    MdHub.command.send('plataforma.prescricao', 'setFeatureToggle', OPCOES);
                    resolve();
                });
            };
            tokenCarregado = token;
            document.body.appendChild(s);
        });
        // se falhar, a próxima tentativa carrega de novo
        modulo.catch(function () {
            modulo = null;
            tokenCarregado = null;
            $('script[src*="sinapse-prescricao"]').remove();
        });
        return modulo;
    }

    async function abrir() {
        if (abrindo) { return; }
        abrindo = true;
        const $bt = $('#memedAtdAtualiza').prop('disabled', true);
        try {
            estado('carregando', 'Conferindo o acesso à Memed...');
            const consulta = consultaAtual();
            const acesso = (await api.get('/memed/acesso/', {params: {consulta: consulta || ''}})).data;
            desenhaPrescritor(acesso);

            if (acesso.origem === 'indisponivel') {
                estado('erro', 'A receita pela Memed não está disponível para este usuário.');
                return;
            }
            if (!consulta) {
                $('#memedAtdAviso').addClass('hidden');
                estado('vazio', 'Escolha um paciente na lista de atendimento para abrir a receita.');
                return;
            }

            estado('carregando', 'Buscando os dados do paciente...');
            if (typeof objagenda !== 'undefined') { await objagenda.index(consulta); }
            const dados = (await api.post('/agenda/' + consulta + '/dados_para_memed/')).data;
            desenhaPendencias(dados);
            if (dados.bloqueado) {
                estado('bloqueado', 'Clique em cada dado em vermelho acima para completar; ao salvar, a receita abre sozinha.',
                    {texto: 'Completar agora', acao: function () {
                        corrige(pendentes.filter(function (p) { return p.obrigatorio; }).map(function (p) { return p.campo; }));
                    }});
                return;
            }

            if (tokenCarregado && tokenCarregado !== acesso.token) {
                estado('erro', 'O prescritor mudou desde que a Memed foi aberta. Recarregue a página para trocar o acesso.',
                    {texto: 'Recarregar a página', acao: function () { location.reload(); }});
                return;
            }

            estado('carregando', 'Abrindo a Memed...');
            await carregaModulo(acesso.token, acesso.script);
            await MdHub.command.send('plataforma.prescricao', 'setPaciente', {
                idExterno: dados.paciente_cpf_hash,
                nome: dados.paciente_nome,
                data_nascimento: dados.paciente_nascimento,
                cpf: dados.paciente_cpf,
                endereco: dados.paciente_endereco + ', ' + dados.paciente_numero + ' - ' + dados.paciente_bairro,
                cep: dados.paciente_cep,
                cidade: dados.paciente_cidade,
                uf: dados.paciente_uf,
                telefone: dados.paciente_celular,
                nome_mae: dados.paciente_mae,
                dificuldade_locomocao: dados.paciente_dificuldade_locomocao,
            });
            MdHub.module.show('plataforma.prescricao');
            estado(null);
        } catch (e) {
            const msg = (e && e.response && e.response.data && (e.response.data.erro || e.response.data.detail)) ||
                (e && e.message) || 'Não foi possível abrir a Memed.';
            estado('erro', msg, {texto: 'Tentar de novo', acao: abrir});
        } finally {
            abrindo = false;
            $bt.prop('disabled', false);
        }
    }

    // abrir a aba Memed já prepara tudo (antes era preciso clicar e esperar sem retorno)
    $(document).on('shown.bs.tab', '#botaoShowPrescricao', abrir);

    return {abrir: abrir};
})();
