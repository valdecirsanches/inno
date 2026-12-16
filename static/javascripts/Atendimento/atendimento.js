
// Valdecir Donizeti Sanches

$('li.my-anamnese').click(function(e) {
    // $('.classAnamnese #id_queixa_principal').focus();
    $('#btnAddAnamnese').trigger('click');
});

$('li.my-evolucao').click(function(e) {
    $('.classEvolucao #id_evolucao').focus();
});


$('li.my-exame-fisico').click(function(e) {
    $('.classExameFisico #id_altura').focus();
});

$('li.my-exame').click(function(e) {
    if ($('.classExame #id_descricao_exames').val()==='' ) {
        $('#btnAddExame').trigger('click');
    }
});

$('li.my-prescricao').click(function(e) {
    if ($('.classPrescricao #id_prescricao').val()==='' ) {
        $('#btnAddPrescricao').trigger('click');
    }
});


$('li.my-relatorio').click(function(e) {
    if ($('.classProntuarioRelatorio #id_titulo_relatorio').val()==='' ) {
        $('#btnAddRelatorio').trigger('click');
    }
});


$('li.my-atestado').click(function(e) {
    if ($('.classAtestado #id_requerente').val()==='' ) {
        $('#btnAddAtestado').trigger('click');
    }
});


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

var $selecionaMedico = $('#id_fk_medico').selectize({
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

/* Definições dos campos */


/* Prontuario Dados do paciente */
// Ficha do paciente no atendimento: avisa ao fechar ou sair da página com alterações
// não salvas; o servidor grava só o que foi mudado nela (veja Fichas em baseService.js).
Fichas.registra('pacienteAtendimento', '#formCadastrar', {
    titulo: function () { return $('#formCadastrar #id_paciente').val(); }
});
var inicialCadastro = '';
var fechandoCadastro = false;
$('#modalCadastrar').on('hide.bs.modal', function (e) {
    if (fechandoCadastro || !Fichas.suja('pacienteAtendimento')) { return; }
    e.preventDefault();
    Fichas.confirma('pacienteAtendimento', function () {
        fechandoCadastro = true;
        $('#modalCadastrar').modal('hide');
        fechandoCadastro = false;
    });
});

function CadastroProntuario(idProntuario) {
    $.ajax({
            url: '/cadastros/paciente/CarregaPaciente',
            data: {'paciente': idProntuario},
            method: 'GET',
    }).success(function RetCarrega(data) {
        if (data.erro) {
            swal(data.erro, 'Erro!', 'error')
        }
        else {
            $('#id_id').val(data.success.id);
            for (var key in data.success.fields) {
                if (data.success.fields.hasOwnProperty(key)) {
                    if (data.success.fields[key] === 'None') {
                        $('#' + key).val('');
                    }
                    else {
                        $('#' + key).val(data.success.fields[key]);
                    }
                }
            }
            poeSelectize(selecionaConvenio, data.success.fields['id_fk_convenio'], data.success.convenio);
            poeSelectize(selecionaPlano, data.success.fields['id_fk_plano'], data.success.plano);
            poeSelectize(selecionaMedico, data.success.fields['id_fk_medico']);
            calculaIdade($('#id_data_nasc').val(), $('#id_idade'));
            $('#id_data_cad').val(data.success.data_cad);
            $('#nome_cab').html(data.success.fields['id_paciente']);
            $('#idade_cab').html($('#id_idade').val());
            $('#id_pront_fisico').attr('checked', data.success.fields['id_prontuario_fisico']=="True");
            switchery_pront_fisico = new Switchery(elem_pront_fisico, { color: '#26D3FF', size: 'large' });
            Fichas.limpa('pacienteAtendimento');
            inicialCadastro = $('#formCadastrar').serialize();
        }
    });
}


function SalvaProntuario(confirmaNome){

    $.ajax({
        url: '/cadastros/paciente/SalvaPaciente/',
        
        data: {'form':
                $('#formCadastrar').serialize(true),
            'form_inicial': inicialCadastro,
            'paciente': $('#id_id').val(),
            confirma_nome: confirmaNome === true ? '1' : ''
        },
        method: 'POST',
    }).fail(function (xhr) {
        if (xhr && xhr.status === 401) { return; }   // sessão expirada: o aviso é do baseService
        swal('Dados NÃO salvos', 'Houve uma falha ao gravar (' + ((xhr && xhr.status) || 'sem conexão') +
             '). Os dados continuam na tela: clique em Salvar de novo. Se a falha continuar, avise o suporte.', 'error');
    }).success(function Ret(data){
        if (data.troca_nome){
            confirmaTrocaNome(data.troca_nome, function () { SalvaProntuario(true); });
        } else if (data.erro && data.mensagem){
            swal('Dados não salvos', data.mensagem, 'error');
        } else if (data.erro){
            mostraErrosFicha(data.erro, $('#modalCadastrar'));
        } else if(data.success){
            $('.form-group').removeClass('has-error').addClass('has-success');
            $('#id_id').val(data.success.id);
            if (data.success.codigo !== undefined && data.success.codigo !== null) $('#formCadastrar #id_codigo').val(data.success.codigo);
            Fichas.descarta('pacienteAtendimento');
            inicialCadastro = $('#formCadastrar').serialize();
            // selecionaPaciente.addOption(data.success); #duvida
            // selecionaPaciente.setValue(data.success.id); #duvida
            $('#modalCadastrar').modal('hide');
            toastr.success('Dados salvos com sucesso!','Gravando dados do prontuário.');
        }
    });
}
/* Prontuario Dados do Paciente */

$('.summernote').summernote({
    lang:'pt-BR',
    height: 200
});

$('.i-checks').iCheck({
    checkboxClass: 'icheckbox_square-green',
    radioClass: 'iradio_square-green'
});

$(window).load(function() {
    $('#titData').html(strzero(d.getDate(),2)+'/'+(d.getMonth()+1)+'/'+d.getFullYear());

    var consulta = getUrlParameter('consulta');

    if (consulta){
        IniciaAtendamento(consulta);
    }
});

function Cadastro(){
    $('#modalCadastrar').modal('show');
}

function IniciaAtendamento(consulta){
    $('[name=fk_consulta]').val(consulta);
    $('#id_fk_consulta_extras').val(consulta);
    $.ajax({
        url: '/atendimento/IniciaAtendimento',
        data: {'consulta': consulta},
        method: 'GET',
    }).success(function Ret(data){
        if(data.success) {
            CadastroProntuario(data.success.pac);
            $('[name=fk_prontuario]').val(data.success.pac);
            // $('#id_fk_prontuario_extras').val(data.success.pac);
            $('#id_fk_medico_att').val(data.success.med);
            $('#id_fk_medico_extras').val(data.success.med);
            $('#tipo_cas').html(data.success.acao);
            $('#convenio').html(data.success.convenio);
            $('#profissao').html(data.success.profissao);
            $('#onde_mora').html('morador de ' + data.success.mora);
            $('#id_hora_chegada').val(data.success.hora_chegada);
            CarregaResumo(consulta);

            if (data.success.formConsulta.success) {
                var formConsulta = data.success.formConsulta.success;
                // $('#dataResumo').html(formConsulta.data);

                // if (formConsulta.anamnese) {
                CarregaAnamnese(data.success.pac);
                // }

                if (formConsulta.exameFisico) {
                    CarregaExameFisico(formConsulta.exameFisico.id);
                }

                if (formConsulta.exames) {
                    CarregaExames();

                    //CarregaExame(formConsulta.exames.id);
                }

                if (formConsulta.hipoteseDiagnostica) {
                    CarregaHipoteseDiagnostica(data.success.pac);
                }

                //if (formConsulta.evolucao) {
                CarregaEvolucoes(data.success.pac);
                //
                //}

                if (formConsulta.prescricao) {
                    CarregaPrescricoes();
                    //alert(formConsulta.prescricao.id);
                    //CarregaPrescricao(formConsulta.prescricao.id);
                }

                if (formConsulta.relatorios) {
                    CarregaRelatorios();
                    // ReadRelatorio(formConsulta.relatorios.id)
                    //CarregaRelatorio(formConsulta.relatorios.id);
                }

                CarregaExtras(data.success.pac);
                CarregaAtestados(data.success.pac);

                $('#time-container').html(formConsulta.atdm_c);
                $('#EncerraAtendimento').addClass(formConsulta.atdm);
                if(formConsulta.atdm_cn==='True') {
                    iniciaCronometro();
                }
            }
        }
    });
}


/* Encerrar a consulta sem confusão (Inno, 2.7.16): confirma com o nome e o tempo, salva antes o
   campo que estava sendo digitado e espera o prontuário terminar de gravar; avisa se a ficha do
   paciente tem alterações não salvas e se o encerramento falhar. */
function EncerraAtendimento(){
    var nome = $.trim($('#nome_cab').text()) || 'este paciente';
    var tempo = $.trim($('#time-container').text());
    var esc = function (t) { return $('<div>').text(t).html(); };
    // o campo em edição grava no "sair do campo": força agora
    var ativo = document.activeElement;
    if (ativo && /^(TEXTAREA|INPUT|SELECT)$/.test(ativo.tagName)) { $(ativo).trigger('blur'); }
    if (typeof Fichas !== 'undefined' && Fichas.suja('pacienteAtendimento')) {
        swal({ title: 'Cadastro do paciente não salvo',
            html: 'O cadastro de <b>' + esc(nome) + '</b> tem alterações que ainda não foram salvas.<br>Salve (ou descarte) antes de encerrar a consulta.',
            type: 'warning', confirmButtonText: 'Abrir o cadastro' }).then(function () { if (typeof Cadastro === 'function') { Cadastro(); } }, function () { });
        return;
    }
    swal({
        title: 'Encerrar a consulta?',
        html: '<b>' + esc(nome) + '</b>' + (tempo && tempo !== '00:00' ? '<br>tempo de consulta: <b>' + esc(tempo) + '</b>' : '') +
              '<br><br>O que foi escrito no prontuário fica salvo e a consulta passa para <b>Atendido</b>.',
        type: 'question',
        showCancelButton: true,
        confirmButtonText: 'Encerrar consulta',
        cancelButtonText: 'Continuar atendendo',
        confirmButtonColor: '#ed5565',
    }).then(function () {
        var inicio = Date.now();
        swal({ title: 'Salvando o prontuário…', text: 'Só um instante.', showConfirmButton: false, allowOutsideClick: false });
        (function espera() {
            // espera o que ainda está sendo gravado (até 10 s)
            if ($.active > 0 && Date.now() - inicio < 10000) { setTimeout(espera, 200); return; }
            $.ajax({
                url: '/agenda/consultas/StatusConsulta',
                data: { 'consulta': $('#id_fk_consulta_atual').val(), 'status': 'ATENDIDO' },
                method: 'GET',
            }).success(function Ret(data){
                if (data.success){
                    try { sessionStorage.setItem('inno_consulta_encerrada', nome); } catch (e) { }
                    window.location = window.location.pathname;
                } else {
                    swal('A consulta NÃO foi encerrada', 'O sistema não confirmou o encerramento. Tente de novo.', 'error');
                }
            }).fail(function (xhr) {
                if (xhr && xhr.status === 401) { return; }   // sessão expirada: o aviso é do baseService
                swal('A consulta NÃO foi encerrada', 'Houve uma falha de comunicação (' + ((xhr && xhr.status) || 'sem conexão') + '). O que foi escrito continua salvo; tente encerrar de novo.', 'error');
            });
        })();
    }, function () { });
}

function ImprimeProntuario() {
      printPDF('ImprimeProntuario?id_prontuario=' + 45405 + '&id_medico=' + 6)
}

function excludeFormatter(value, row, index) {
    return [
        '<a class="remove" href="javascript:void(0)" title="Remover">',
        '<i class="glyphicon glyphicon-remove"></i>',
        '</a>'
    ].join('');
}


function detailFormatter(index, row) {
    var html =
        '<div id="id_ramal_div" class="form-group col-md-11">' +
        '    <label for="id_descricao">Descrição</label>' +
        '    <textarea id="id_descricao_'+row.id+'" name="descricao" class="form-control" rows="2">'+row.descricao+'</textarea>' +
        '</div>' +
        '<div class="col-md-1">' +
        '    <button id="SalvarDescricaoRemedio" class="btn btn-default m-t-md m-l-n-sm" ' +
        'onclick="SalvaAlteracaoRemedio(\''+row.id+'\', $(\'#id_descricao_'+row.id+'\').val())"><i class="fa fa-check"></i></button>' +
        '</div>';
    return html;
}


/* Definição da Switchery */
var elem_pront_fisico = document.querySelector('#id_pront_fisico');
var switchery_pront_fisico;
/* Definição da Switchery */
elem_pront_fisico.onchange = function () {
    $.ajax({
        url: '/prontuario/atendimento/ProntuarioFisico',
        data: {'opcao' : elem_pront_fisico.checked, 'prontuario' : $('#id_fk_prontuario').val()},
        method: 'GET',
    }).success(function Ret(data){
        if (data.success){
            toastr.success('Protuário físico identificado!', 'identificação de prontuário físico')
        }
    });
};


function iniciaCronometro() {
    var timer = $('#time-container').html().split(":");
    var min = timer[0];
    var sec = timer[1];
    var AppStopwatch = (function () {
        var counter = sec,
            $stopwatch = {
                el: document.getElementById('stopwatch'),
                container: document.getElementById('time-container')
            };

        var runClock;

        function displayTime() {
            $stopwatch.container.innerHTML = moment().minute(min).second(counter++).format('mm:ss');
        }

        function startWatch() {
            runClock = setInterval(displayTime, 1000);
        }

        function stopWatch() {
            clearInterval(runClock);
        }

        return {
            startClock: startWatch,
            stopClock: stopWatch
        };
    })();
    AppStopwatch.startClock();
}

function RastrearImagens(){
    $.ajax({
        url: '/api/extras/rastrear/',
        data: {
            id_paciente: $('#id_id').val()
        },
        method: 'POST'
    }).success(function (data){
        if (data.success) {
            swal('Arquivos encontrados!');
        } else {
            swal('Nada encontrado, nada feito!');
        }
    });
}