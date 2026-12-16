// Ficha do paciente: avisa antes de trocar com alterações não salvas e guarda um
// rascunho do que foi digitado até salvar (veja Fichas em baseService.js).
Fichas.registra('paciente', '#formDadosPaciente, #formComplementosPaciente', {
    rascunho: true,
    id: function () { return $('.classPaciente #id_id').val(); },
    titulo: function () { return $('.classPaciente #id_paciente').val(); }
});
// Como a ficha estava quando foi aberta: o servidor grava só o que o usuário mudou
// (assim a ficha não desfaz o que outra pessoa alterou no mesmo paciente nesse meio tempo).
var inicialPaciente = '';
function serializaPaciente() {
    return $('#formDadosPaciente').serialize() + '&' + $('#formComplementosPaciente').serialize();
}

$(window).load(function() {
    ChangeIdPaciente();
    ChangeIdRecibo();
    // voltando da Agenda (botão "Voltar ao paciente"): abre esse paciente e a aba Agendamentos
    var volta = getUrlParameter('paciente'), aba = getUrlParameter('aba');
    if (volta) {
        CarregaPaciente(volta, function () { if (aba) { $('a[data-toggle="tab"][href="#' + aba + '"]').tab('show'); } }, true);
        try { history.replaceState(null, '', window.location.pathname); } catch (e) { }
        return;
    }
    Fichas.ofereceRascunho('paciente', RecuperaRascunhoPaciente, function () { CarregaPaciente(''); });
});

// Abre a ficha do rascunho (o paciente gravado ou uma ficha nova) e põe o que foi digitado.
function RecuperaRascunhoPaciente(r) {
    var poe = function () {
        Fichas.preenche('paciente', r, ['id', 'codigo', 'data_cad', 'idade']);
        calculaIdade($('.classPaciente #id_data_nasc').val(), $('.classPaciente #id_idade'));
        toastr.info('Confira os dados e clique em Salvar.', 'Cadastro recuperado');
    };
    if (r.id && r.id !== '0') { CarregaPaciente(r.id, poe, true); }
    else { NovoProntuario(poe, true); }
}


/* Paciente */

var timer_select;
var request_select;
var $selecionaPesquisa = $('#pesquisa_str_iniciar').selectize({
    valueField: 'id',
    labelField: 'paciente',
    searchField: ['paciente', 'codigo', 'cpf', 'nasc'],
    options: [],
    create: false,
    // A lista já vem filtrada do servidor, que ignora acentos e acha pelo som. Aqui a caixa filtra
    // de novo: sem acento no texto ("Sônia" acha "SONIA") e o que o servidor achou para este mesmo
    // texto sempre aparece ("Cananda" -> Canança), do mais parecido para o menos.
    score: function (search) {
        var semAcento = String(search || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        var padrao = this.getScoreFunction(semAcento);
        return function (item) {
            if (item._busca === search) { return Math.max(padrao(item), 1 - (item._pos || 0) / 100000); }
            return padrao(item);
        };
    },
    render: {
        option: function(item, escape) {
            return  '<div class="media-body">' +
                '<div class="col-sm-2">' + escape(item.codigo) + '</div>' +
                '<div class="col-sm-5">' + escape(item.cpf) + ' - ' + '<strong class="media-heading">' + escape(item.paciente) + '</strong></div>' +
                '<div class="col-sm-3">' + escape(item.nasc) + '</div>' +
                '<div class="col-sm-2">' + escape(item.clinica) + '</div>' +
                '</div>';
        }
    },
    load: function(query, callback) {
        var sz = this;
        timer_select && clearTimeout(timer_select)
        timer_select = setTimeout(function() {
            if (request_select) {
                request_select.abort()
            }

            if (query.length >= 3) {
                $.ajax({
                    url: 'LocalizaPaciente',
                    data: {pac: query},
                    method: 'GET',
                }).success(function RetPaciente(data) {
                    if (!data.length) {
                        toastr.error('Não foi encontrado o prontuário em nossa base de dados', 'Prontuário não encontrado!');
                        callback();
                    } else {
                        // marca o que veio para este texto (também nos pacientes que já estavam na lista)
                        data.forEach(function (d, i) {
                            d._busca = query; d._pos = i;
                            var o = sz.options[String(d.id)];
                            if (o) { o._busca = query; o._pos = i; }
                        });
                        if (data[0] && data[0].fonetica) {
                            toastr.info('Nenhum nome igual a "' + query + '". Mostrando os nomes parecidos (sem acento e pelo som).', 'Nomes parecidos');
                        }
                        callback(data);
                    }
                });

                return callback();
            } else {
                return callback();
            }
        }, 500);
    },
    onChange: function (value){
        if (!value) { return; }
        CarregaPaciente(value, null, false, function () { $selecionaPesquisa[0].selectize.clear(true); });
    }
});


var $selecionaMedico = $('.classPaciente #id_fk_medico').selectize({
    valueField: 'id',
    labelField: 'descricao',
    searchField: 'descricao',
    options: [],
    create: false,
    render: {
        option: function(item, escape) {
            return  '<div class="media-body">' +
                '<div class="col-sm-2">' + escape(item.id) + '</div>' +
                '<div class="col-sm-10"><strong class="media-heading">' + escape(item.descricao) + '</strong></div>' +
                '</div>';
        }
    }
});

var selecionaMedico = $selecionaMedico[0].selectize;
selecionaMedico.load(function(callback) {
    $.ajax({
        url: '/cadastros/medicos/SelecionaMedico',
        method: 'GET',
    }).success(function Ret(data){
        callback(data);
    });
});



function EtiquetaProntuario(){
    var id = $(this).attr('id');
    $.ajax({
        type: 'get',
        url:'etiqueta_prontuario/',
        data: {'id_agenda': id}
    }).done(function(data){
        $("#msg_info").attr("data-growl-title", "Pronto.").attr("data-growl-message","Impressão de etiqueta prontuário em andamento.").click();
    });
}


var $selecionaConvenio = $('#id_fk_convenio').selectize({
    valueField: 'id',
    labelField: 'descricao',
    searchField: 'descricao',
    options: [],
    create: false,
    render: {
        option: function(item, escape) {
            return  '<div class="media-body">' +
                '<div class="col-sm-2">' + escape(item.id) + '</div>' +
                '<div class="col-sm-10"><strong class="media-heading">' + escape(item.descricao) + '</strong></div>' +
                '</div>';
        }
    },
    onChange: function (value){
        PlanosConvenio(value);
    }
});

var selecionaConvenio = $selecionaConvenio[0].selectize;
selecionaConvenio.load(function(callback) {
    $.ajax({
        url: '/cadastros/convenio/SelecionaConvenio',
        method: 'GET',
    }).success(function Ret(data){
        callback(data);
    });
});


var $selecionaPlano = $('#id_fk_plano').selectize({
    valueField: 'id',
    labelField: 'descricao',
    searchField: 'descricao',
    options: [],
    create: false,
    render: {
        option: function(item, escape) {
            return  '<div class="media-body">' +
                '<div class="row">' +
                '<div class="col-sm-2">' + escape(item.id) + '</div>' +
                '<div class="col-sm-10"><strong class="media-heading">' + escape(item.descricao) + '</strong></div>' +
                '</div>' +
                '</div>';
        }
    }
});

var selecionaPlano = $selecionaPlano[0].selectize;
function PlanosConvenio(conv, plan){
    selecionaPlano.clearOptions();
    selecionaPlano.load(function(callback) {
        $.ajax({
            url: '/cadastros/convenio/PlanosConvenio',
            data: {'conv': conv},
            method: 'GET',
        }).success(function Ret(data){
            callback(data);
        });
    });
}


function ChangeIdPaciente(id){
    $('.form-group').removeClass('has-error').removeClass('has-success');
    if (typeof id === 'undefined'){
        LimpaCamposPaciente();
        DesabilitaCamposPaciente();
        DesabilitaBotoesPaciente();
    } else {
        HabilitaCamposPaciente();
        HabilitaBotoesPaciente();
        $tablePacienteConsulta.bootstrapTable('refresh', {query: {paciente: id}});
        if (id === 0){
            LimpaCamposPaciente();
            $('#imprimePaciente').addClass('disabled');
        }
    }
}

function CadastroProntuario(value){
    if (value){
        $.ajax({
            url: '/cadastros/paciente/CarregaPaciente',
            data: {'paciente': value},
            method: 'GET',
        });
        // AjaxX.Cadastros.Pacientes.CarregaPaciente(AjaxX.process //duvida, {'paciente': value});
    } else {
        $.ajax({
            url: '/cadastros/paciente/NovoProntuario',
            data: {'paciente': value},
            method: 'GET',
            // success: Ret, #duvida
        });
        // AjaxX.Cadastros.Pacientes.NovoProntuario(AjaxX.process); #duvida
        $('.classPaciente #nome_id').focus();
    }
    $('#modal_cadastrar').modal('toggle');
}

// Cada abertura de ficha (carregar um paciente ou começar um novo) ganha um número.
// Uma resposta que chega depois de outra abertura é descartada: sem isso, um
// paciente que ainda estava carregando (ex.: o último aberto, ao entrar na tela)
// voltava para a tela por cima da ficha nova, e o "Salvar" gravava nele.
var aberturaPaciente = 0;

function NovoProntuario(depois, semConfirmar){
    if (!semConfirmar) {
        Fichas.confirma('paciente', function () { NovoProntuario(depois, true); }, function () {
            // não descartou: a ficha na tela continua sendo a do paciente aberto (não é um cadastro novo)
            var atual = $.trim($('.classPaciente #id_paciente').val() || '');
            toastr.warning('Você continua na ficha de ' + (atual || 'paciente aberto') + '. Para cadastrar outro paciente, clique em Novo prontuário e escolha "Descartar alterações" (ou salve antes).', 'Não é um cadastro novo', { timeOut: 9000 });
        });
        return;
    }
    aberturaPaciente++;
    inicialPaciente = '';
    Fichas.limpa('paciente');
    if ($selecionaPesquisa && $selecionaPesquisa[0]) $selecionaPesquisa[0].selectize.clear(true);
    ChangeIdPaciente(0);
    $.ajax({
        url: '/cadastros/paciente/NovoProntuario',
        data: {'id': 0 },
        method: 'GET',
    }).success(function Ret(data){
        $('.classPaciente #id_codigo').val(data.success.codigo);
        $('.classPaciente #id_paciente').focus();
        if (typeof depois === 'function') { depois(); }
    });
}


function CarregaPaciente(value, depois, semConfirmar, cancelou){
    if (!semConfirmar && value !== '') {
        Fichas.confirma('paciente', function () { CarregaPaciente(value, depois, true); }, cancelou);
        return;
    }
    var minhaAbertura = ++aberturaPaciente;
    $.ajax({
        url: 'CarregaPaciente',
        data: {paciente: value},
        method: 'GET',
    }).success(function Ret(data){
        if (minhaAbertura !== aberturaPaciente) { return; }  // outra ficha foi aberta depois
        if(data.erro){
            swal('Erro', "Impossivel Carregar Prontuário", 'error');
        } else {
            if (!data.success || !data.success.fields) { return; }  // nenhum paciente aberto ainda
            $('.classPaciente #id_id').val(data.success.id);
            ChangeIdPaciente(data.success.id);
            for (var key in data.success.fields) {
                if (data.success.fields.hasOwnProperty(key)) {
                    if (data.success.fields[key]==='None') { $('.classPaciente #'+key).val('');}
                    else { $('.classPaciente #'+key).val(data.success.fields[key]);}
                }
            }
            poeSelectize(selecionaConvenio, data.success.fields['id_fk_convenio'], data.success.convenio);
            poeSelectize(selecionaPlano, data.success.fields['id_fk_plano'], data.success.plano);
            poeSelectize(selecionaMedico, data.success.fields['id_fk_medico']);
            calculaIdade($('.classPaciente #id_data_nasc').val(), $('.classPaciente #id_idade'));
            $('.classPaciente #id_data_cad').val(data.success.data_cad);
            $('#PesquisaPaciente').modal('hide');
            Fichas.limpa('paciente');
            inicialPaciente = serializaPaciente();
            if (typeof depois === 'function') { depois(); }
        }
    });
}


// Duplo clique num homônimo: abre o prontuário que já existe. Os dados digitados
// na ficha nova seriam trocados pelos dele (e o "Salvar" gravaria nele): confirma antes.
function AbreHomonimo(id){
    swal({
        title: 'Abrir o prontuário existente?',
        text: 'Os dados digitados na ficha nova serão descartados e a tela passará a mostrar o prontuário já cadastrado.',
        type: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Abrir o existente',
        cancelButtonText: 'Continuar a ficha nova'
    }).then(function () {
        if (typeof box !== 'undefined' && box) { box.modal('hide'); }
        Fichas.descarta('paciente');
        CarregaPaciente(id, null, true);
    }, function () {});
}

function Homonimos(paciente){

    if ($('.classPaciente #id_id').val()==='0' || $('.classPaciente #id_id').val()===''){
        $.ajax({
            url: 'LocalizaHomonimos',
            data:{'paciente' : paciente},
            method: 'GET',
        }).success(function Ret(data){
            if (data.success){
                box = bootbox.dialog({
                    message: function(){
                        var msg = '<table class="table table-condensed table-hover"><thead><tr><th>Código</th><th>Nome</th><th>Idade</th><th>Nascimento</th></tr></thead><tbody>';
                        for (var i=0; i < data.success.length; i++){
                            msg += "<tr ondblclick='AbreHomonimo("+ data.success[i].id +")'>" +
                                "<td>" + data.success[i].codigo   + "</td>" +
                                "<td>" + data.success[i].paciente + "</td>" +
                                "<td>" + data.success[i].idade    + "</td>" +
                                "<td>" + data.success[i].nasc     + "</td>" +
                                "</tr>" ;
                        }
                        msg += '</tbody></table>';
                        return msg;
                    },
                    title: "Encontrado(s) Prontuário(s) Homonimo(s) em nossa base de dados",
                    buttons: {
                        success: {
                            label: "Prosseguir cadastro",
                            className: "btn-default",
                            callback: function(){
                                $('.classPaciente #profissao_id').focus();
                            }
                        }
                    }
                });
            }
        });
    }
}

$('#formDadosPaciente').on('submit', function(e){
    e.preventDefault();
    return false;
});

$('#formComplementosPaciente').on('submit', function(e){
    e.preventDefault();
    return false;
});

$('#salvaFicha').on('click', function(e){

    e.preventDefault();
    e.stopPropagation();

    SalvaProntuario();

    return false;
});

// Trava contra cliques repetidos no "Salvar".
// O botão #salvaFicha é um <a>, e links não têm a propriedade "disabled":
// o $btn.prop('disabled', true) abaixo não impede um segundo clique. Sem esta
// trava, dois cliques rápidos enviavam dois POSTs com id 0 e o servidor
// criava o mesmo paciente duas vezes.
var salvandoProntuario = false;

function SalvaProntuario(confirmaNome) {

    if (salvandoProntuario) {
        return;
    }
    salvandoProntuario = true;

    const $btn = $('#salvaFicha');

    // 🔒 Desativa botão e coloca spinner
    $btn.prop('disabled', true)
        .html('<i class="fa fa-spinner fa-spin"></i> Salvando...');

    $.ajax({
        url: '/cadastros/paciente/SalvaPaciente/',

        data: {
            form: serializaPaciente(),
            form_inicial: inicialPaciente,
            paciente: $('.classPaciente #id_id').val(),
            confirma_nome: confirmaNome === true ? '1' : ''
        },
        method: 'POST',
    })
    .done(function (data) {

        if (data.troca_nome) {

            setTimeout(function () { confirmaTrocaNome(data.troca_nome, function () { SalvaProntuario(true); }); }, 0);

        } else if (data.erro && data.mensagem) {

            swal('Dados não salvos', data.mensagem, 'error');

        } else if (Array.isArray(data.erro)) {
            mostraErrosFicha(data.erro, $('#formDadosPaciente, #formComplementosPaciente'));

        } else if (!data.success) {
            swal('Dados NÃO salvos', 'O servidor não confirmou a gravação. Clique em Salvar de novo; se continuar, avise o suporte.', 'error');
        } else if (data.success) {

            let pac = data.success;

            $('.form-group')
                .removeClass('has-error')
                .addClass('has-success');

            $('.classPaciente #id_id').val(pac.id);
            // paciente novo recebe o código no servidor: a ficha passa a mostrar o código gravado
            if (pac.codigo !== undefined && pac.codigo !== null) $('.classPaciente #id_codigo').val(pac.codigo);
            $('.classPaciente #id').val(pac.id);
            $('.classPaciente #id_disable').val(pac.id);

            ChangeIdPaciente(pac.id);
            Fichas.descarta('paciente');
            inicialPaciente = serializaPaciente();

            toastr.success(
                'Dados salvos com sucesso!',
                'Prontuário atualizado.'
            );
        }
    })
    .fail(function (xhr) {
        if (xhr && xhr.status === 401) { return; }   // sessão expirada: o aviso é do baseService
        swal('Dados NÃO salvos',
             'Houve uma falha ao gravar (' + ((xhr && xhr.status) || 'sem conexão') + '). ' +
             'Os dados continuam na tela: clique em Salvar de novo. Se a falha continuar, avise o suporte.',
             'error');
    })
    .always(function () {
        // 🔓 Reativa botão e remove spinner
        salvandoProntuario = false;
        $btn.prop('disabled', false)
            .html('<i class="fa fa-save"></i> Salvar');
    });

}

function ImprimeFicha(){
    var id = $('.classPaciente #id_id').val();
    printPDF('ImprimeFicha?id='+id);
}


/* Inicio BootstrapTable Consulta */

var $tablePacienteConsulta = $('#tabelaConsultasPaciente');

function rowStyleConsultaPaciente(row, index) {
    return {
        classes: row.status
    };
}

function FormatoStatus(value, row, index){
    return [
        '<a class="status ml10" title="Status">',
        '<i class="fa fa-clock-o"></i>',
        '</a>'
    ].join('');
}

function FormatoChegada(value, row, index){
    if (!row.paciente>0) {
        return []
    }
    return [
        `
        <a class="hr_chegada"
           title="Chegada do paciente (ordem de Horário)">
        <i class="fa fa-car"></i>
        <span class="text-lg text-white">${value}</span>
        </a>    
        `
    ].join('');
}

window.EventoStatus = {
    'click .status': function (e, value, row) {
        $.ajax({
            url: '/agemda/consultas/StatusConsulta',
            data: {
                'consulta': row.id,
                status: ''
            },
            method: 'GET',
        }).success(function Ret(data) {
            if (data.success) {
                var linha = $tablePacienteConsulta.bootstrapTable('getRowByUniqueId', row.id);
                linha.stt = data.success.stt;
                linha.status = data.success.status;
                $tablePacienteConsulta.bootstrapTable('updateByUniqueId', {id: linha.id, row: linha});
            }
        });
    },
    'click .hr_chegada': function (e, value, row) {
        if (row.status !== 'AGENDADO' && row.status !== 'FALTOU' ){

            if (row.status === 'AGUARDANDO'){
                toastr.warning('Paciente já está aguardando!','Hora da chegada:');
                swal({
                    title: "O paciente ainda não chegou!",
                    type: "warning",
                    showCancelButton: true,
                    confirmButtonColor: "#DD6B55",
                    confirmButtonText: "Sim, cancelar chegada!",
                    cancelButtonText: "Não faça nada!",
                    focusCancel: true,
                    showLoaderOnConfirm: true,
                    preConfirm: function (result) {
                        return new Promise(function (resolve) {
                            resolve();
                            $.ajax({
                                url: '/agenda/consultas/GravaChegada',
                                data: {
                                    id_consulta: row.id,
                                    acao: 'RESTAURA',
                                },
                                method: 'GET',
                                success: Ret,
                            });

                            function Ret(data) {
                                if (data.success) {
                                    $tablePacienteConsulta.bootstrapTable('refresh', {query: {paciente: row.paciente}});
                                    toastr.success('Procedimento executado com sucesso!','OK');
                                }
                            }

                        });
                    }
                });
            }

            if (row.status === 'ATENDIMENTO'){
                toastr.info('paciente já está com o médico!','Hora da chegada:');
            }

            if (row.status === 'ATENDIDO'){
                toastr.success('paciente já foi atendido!','Hora da chegada:');
            }
        }
        else {
            $.ajax({
                url: '/agenda/consultas/GravaChegada',
                data: {
                    id_consulta: row.id
                },
                method: 'GET',
                success: Ret,
            });
            function Ret(data){
                if(data.success){
                    var linha = $tablePacienteConsulta.bootstrapTable('getRowByUniqueId', row.id);
                    linha.hr_chegada = data.success.hr_chegada;
                    linha.status = 'AGUARDANDO'
                    $tablePacienteConsulta.bootstrapTable('updateByUniqueId', {id: linha.id, row: linha});
                    toastr.success('Hora de chegada gravado com sucesso!','Hora da chegada:');
                }
            }
        }
    }

};

window.EventoProntuario = {
    'click .agendado': function (e, value, row) {
        $.ajax({
            url: '/agemda/consultas/EtiquetaProntuario',
            data: {
                'consulta': row.id_age
            },
            method: 'GET',
        }).success(function Ret(data){
            if(data.success){
                toastr.success('Etiqueta de consulta enviado para impressão!','Ok!');
            }
        });
    }
};

window.EventoConsulta = {
    'click .consulta': function (e, value, row) {
        $.ajax({
            url: '/agemda/consultas/EtiquetaConsulta',
            data: {
                'consulta': row.id_age
            },
            method: 'GET',
        }).success(function Ret(data){
            if(data.success){
                toastr.success('Etiqueta de prontuário enviado para impressão!','Ok!');
            }
        });
    }
};

$tablePacienteConsulta.on('dbl-click-row.bs.table', function (e, row) {
    // leva a consulta (para a agenda destacá-la, mesmo num período desligado) e o paciente (botão Voltar)
    get('/agenda/consultas/', {'id_medico': row.id_med, 'data': row.dt, 'consulta': row.id, 'volta_paciente': row.paciente, 'volta': window.location.pathname}, 'get');
});
/* Fim BootstrapTable Consulta */


var camposPaciente = '#formDadosPaciente input, #formDadosPaciente select, ' +
    '#formComplementosPaciente input, #formComplementosPaciente select, ' +
    '#formComplementosPaciente textarea';

function HabilitaBotoesPaciente(){
    $('#reciboConsulta').removeClass('disabled');
    $('#imprimeFicha').removeClass('disabled');
    $('#salvaFicha').removeClass('disabled');
}

function DesabilitaBotoesPaciente(){
    $('#reciboConsulta').addClass('disabled');
    $('#imprimeFicha').addClass('disabled');
    $('#salvaFicha').addClass('disabled');
}

function DesabilitaCamposPaciente(){
    $(camposPaciente).prop('disabled', true);
    selecionaMedico.disable();
    selecionaConvenio.disable();
    selecionaPlano.disable();
}


function LimpaCamposPaciente(){
    $(camposPaciente).val('');
    selecionaMedico.clear();
    selecionaConvenio.clear();
    selecionaPlano.clear();
    $('.classPaciente #id_id').val('0');
    $('.classPaciente #id_data_cad').val(date);
}

function HabilitaCamposPaciente(){
    $(camposPaciente).prop('disabled', false);
    selecionaMedico.enable();
    selecionaConvenio.enable();
    selecionaPlano.enable();
}

/* Paciente*/




/* Recibo */

