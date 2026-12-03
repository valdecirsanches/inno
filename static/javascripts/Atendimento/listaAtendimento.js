$(window).load(function() {
    $('#titData').html(strzero(d.getDate(),2)+'/'+(d.getMonth()+1)+'/'+d.getFullYear());
    AtualizaTabela();
    // antes: a lista inteira era recarregada a cada 10 s, mudando ou não
    setInterval(VerificaMudancasAtendimento, 8000);
});

/* ---------------------------------------------------------------------
 * Atualização automática: só quando a agenda do médico mudar (em outro
 * terminal, na recepção ou pelo robô do WhatsApp). A cada 8 s a tela
 * pergunta só a "assinatura" do dia (consulta leve); se for igual à da
 * lista na tela, nada é recarregado.
 * ------------------------------------------------------------------- */
var atdVersao = null,
    atdXhr = null,
    atdSeq = 0;

function VerificaMudancasAtendimento(forcar) {
    if (atdXhr || atdVersao === null) { return; }
    if (document.hidden && !forcar) { return; }   // aba em segundo plano: não consulta
    $.ajax({
        url: '/atendimento/VersaoAtendimento/',
        method: 'GET',
    }).done(function (r) {
        if (r && r.versao !== undefined && r.versao !== atdVersao) {
            AtualizaTabela();
        }
    });
}

document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { VerificaMudancasAtendimento(true); }
});

var ctx = document.getElementById("lineChart").getContext("2d");
var myNewChart;
$.ajax({
    url: `/agenda/consultas/Graficos.Agendamentos`,
    type: 'GET'
}).success(function (data) {
    // usuário que não é médico recebe {erro: ...}: sem gráfico, sem erro na tela
    if (!data || !data.success) { return; }
    myNewChart = new Chart(ctx).Line(data.success.dados, lineOptions);
    $('#total_agendamentos').html(data.success.total);
});

var ctxP = document.getElementById("lineChartPaciente").getContext("2d");
var myNewChart;
$.ajax({
    url: `/agenda/consultas/Graficos.Pacientes`,
    type: 'GET'
}).success(function (data) {
    if (!data || !data.success) { return; }
    myNewChart = new Chart(ctxP).Bar(data.success.dados, lineOptions);
});

function AtualizaTabela(){
    var tipo = $('#id_stt').serialize();
    TabelaMedico(tipo);
}

/* funções que montam a tabela Principal*/

/* Inicio BootstrapTable Consulta */

var $tableConsultas = $('#tabelaConsultas');

function rowStyle(row, index) {
    return {
        classes: row.stt
    }
}

function FormatoPaciente(value, row, index){
    return [
        '<a class="pac ml10" title="Prontuario">',
            '<i class="fa fa-user"></i>  '+value,
        '</a>'
    ].join('');
}

function FormatoAtendimento(value, row, index){
    var btn;
    if(row.stt == 'AGUARDANDO'){
        btn = '<a class="btn_atendimento btn btn-warning ml10">Iniciar Atendimento</a>';
    } else if(row.stt == 'ATENDIMENTO') {
        btn = '<a class="btn_atendimento btn btn-success ml10 disable">Continuar</a>';
        btn += '<a class="encerrar_atendimento btn btn-danger ml10 disable">Encerrar</a>';
    }
    return [
        btn,
    ].join('');
}


$tableConsultas.on('dbl-click-row.bs.table', function (e, row) {
    CarregaAgendamento(row.id);
});

window.EventoPaciente= {
    'click .pac': function (e, value, row) {
        $('#id_consulta_queixa').val(row.id);
        Atendimento(row.id, row.id_pac);
    }
};

/* ------------------------------------------------------------------------------------------
 * Início e fim da consulta sem confusão (Inno, 2.7.16; nos dois visuais):
 * - Iniciar com outro paciente ainda "em atendimento": pergunta se encerra aquele antes;
 * - Encerrar pede confirmação (com o nome) e avisa se não conseguiu encerrar.
 * ------------------------------------------------------------------------------------------ */
function AtdNome(row) { return $.trim($('<div>').html((row && row.pac) || '').text()) || 'paciente'; }
function AtdEsc(t) { return $('<div>').text(t === null || t === undefined ? '' : t).html(); }
function AtdPrimeiroNome(row) { return AtdNome(row).split(/\s+/)[0]; }

/** encerra a consulta (status ATENDIDO); depois() só se deu certo */
function AtdEncerra(row, depois) {
    $.ajax({
        url: '/agenda/consultas/StatusConsulta',
        data: { consulta: row.id, status: 'ATENDIDO' },
        method: 'GET',
    }).success(function Ret(data) {
        if (data && data.success) {
            var linha = $tableConsultas.bootstrapTable('getRowByUniqueId', row.id);
            if (linha) {
                linha.stt = data.success.stt;
                linha.status = data.success.status;
                $tableConsultas.bootstrapTable('updateByUniqueId', {id: linha.id, row: linha});
            }
            toastr.success('Consulta de ' + AtdNome(row) + ' encerrada.', 'Atendimento');
            AtualizaTabela();
            if (depois) { depois(); }
        } else {
            swal('A consulta NÃO foi encerrada', 'O sistema não confirmou o encerramento. Tente de novo.', 'error');
        }
    }).fail(function (xhr) {
        if (xhr && xhr.status === 401) { return; }   // sessão expirada: o aviso é do baseService
        swal('A consulta NÃO foi encerrada', 'Houve uma falha de comunicação (' + ((xhr && xhr.status) || 'sem conexão') + '). Tente de novo.', 'error');
    });
}

function AtdInicia(row) {
    var outros = ($tableConsultas.bootstrapTable('getData') || []).filter(function (r) { return r.stt === 'ATENDIMENTO' && r.id !== row.id; });
    if (!outros.length) { get('', {'consulta': row.id}, 'get'); return; }
    var o = outros[0];
    swal({
        title: 'Você ainda está atendendo',
        html: '<b>' + AtdEsc(AtdNome(o)) + '</b> continua <b>em atendimento</b>.<br><br>' +
              'Antes de iniciar <b>' + AtdEsc(AtdNome(row)) + '</b>, deseja encerrar a consulta de ' + AtdEsc(AtdPrimeiroNome(o)) + '?' +
              '<br><br><a href="#" class="atd-sem-encerrar" style="font-size:13px">Iniciar sem encerrar (os dois ficam em atendimento)</a>',
        type: 'question',
        showCancelButton: true,
        confirmButtonText: 'Encerrar ' + AtdEsc(AtdPrimeiroNome(o)) + ' e iniciar',
        cancelButtonText: 'Voltar',
        confirmButtonColor: '#1ab394',
    }).then(function () {
        AtdEncerra(o, function () { get('', {'consulta': row.id}, 'get'); });
    }, function () { });
    $(document).off('click.atdSem').on('click.atdSem', '.atd-sem-encerrar', function (e) {
        e.preventDefault(); swal.close(); get('', {'consulta': row.id}, 'get');
    });
}

window.EventoAtendimento= {
    'click .btn_atendimento': function (e, value, row) {
        if (row.stt === 'AGUARDANDO') { AtdInicia(row); } else { get('', {'consulta' : row.id},'get'); }
    },
    'click .encerrar_atendimento': function (e, value, row) {
        swal({
            title: 'Encerrar a consulta?',
            html: '<b>' + AtdEsc(AtdNome(row)) + '</b> passa para <b>Atendido</b> e sai da lista de atendimento.',
            type: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Encerrar consulta',
            cancelButtonText: 'Não, voltar',
            confirmButtonColor: '#ed5565',
        }).then(function () { AtdEncerra(row); }, function () { });
    }
};

/* ------------------------------------------------------------------------------------------
 * Painel do dia (visual moderno): próximo paciente, sala de espera e progresso.
 * Montado com os mesmos dados da lista (TabelaMedico); o botão do próximo paciente faz
 * exatamente o que o botão "Iniciar Atendimento" da linha faz.
 * ------------------------------------------------------------------------------------------ */
var AtdUltimo = null;
function AtdMinutosDesde(hhmm) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
    if (!m) { return null; }
    var agora = new Date(), ini = new Date();
    ini.setHours(+m[1], +m[2], 0, 0);
    return Math.max(0, Math.round((agora - ini) / 60000));
}
function AtdTempo(min) { return min === null ? '' : (min >= 60 ? Math.floor(min / 60) + ' h ' + ('0' + (min % 60)).slice(-2) : min + ' min'); }
function AtdNivel(min) { return min === null ? '' : (min >= 40 ? 'atd-alto' : (min >= 20 ? 'atd-medio' : 'atd-ok')); }
function PainelDoDia(data) {
    if (!document.getElementById('atdPainel')) { return; }
    if (data) { AtdUltimo = data; }
    data = AtdUltimo;
    if (!data) { return; }
    var lista = data.Agenda || [];
    var espera = lista.filter(function (r) { return r.stt === 'AGUARDANDO'; })
        .sort(function (a, b) { return String(a.hora_chegada || '99').localeCompare(String(b.hora_chegada || '99')); });
    var atendendo = lista.filter(function (r) { return r.stt === 'ATENDIMENTO'; });

    // próximo paciente
    var $p = $('#atdProximo');
    if (espera.length) {
        var r = espera[0], min = AtdMinutosDesde(r.hora_chegada);
        $p.removeClass('atd-vazio').html(
            '<div class="atd-rotulo"><i class="fa fa-bell"></i> Próximo paciente</div>' +
            '<div class="atd-nome">' + AtdEsc(AtdNome(r)) + '</div>' +
            '<div class="atd-info">' +
                (r.hr_format ? '<span><i class="fa fa-clock-o"></i> marcado ' + AtdEsc(r.hr_format) + '</span>' : '') +
                (r.hora_chegada ? '<span><i class="fa fa-sign-in"></i> chegou ' + AtdEsc(r.hora_chegada) + '</span>' : '') +
                (r.procedimento ? '<span><i class="fa fa-stethoscope"></i> ' + AtdEsc(r.procedimento) + '</span>' : '') +
                (r.conv ? '<span><i class="fa fa-credit-card"></i> ' + AtdEsc(r.conv) + '</span>' : '') +
            '</div>' +
            '<div class="atd-acoes">' +
                '<button type="button" class="btn btn-warning atd-iniciar" data-id="' + r.id + '"><i class="fa fa-play"></i> Iniciar atendimento</button>' +
                (min !== null ? '<span class="atd-espera-tempo ' + AtdNivel(min) + '">esperando há ' + AtdTempo(min) + '</span>' : '') +
            '</div>');
    } else {
        $p.addClass('atd-vazio').html(
            '<div class="atd-rotulo"><i class="fa fa-bell-o"></i> Próximo paciente</div>' +
            '<div class="atd-nome atd-nome-vazio">Ninguém aguardando agora</div>' +
            '<div class="atd-info"><span>Quando a recepção marcar a chegada, o paciente aparece aqui.</span></div>');
    }

    // sala de espera
    $('#atdEsperaN').text(espera.length ? espera.length : '');
    $('#atdEspera').html(espera.length ? espera.slice(0, 6).map(function (x, i) {
        var mm = AtdMinutosDesde(x.hora_chegada);
        return '<li><span class="atd-pos">' + (i + 1) + '</span><span class="atd-quem">' + AtdEsc(AtdNome(x)) +
            '<small>' + AtdEsc(x.procedimento || '') + '</small></span>' +
            '<span class="atd-espera-tempo ' + AtdNivel(mm) + '">' + AtdTempo(mm) + '</span></li>';
    }).join('') + (espera.length > 6 ? '<li class="atd-mais">e mais ' + (espera.length - 6) + '</li>' : '')
        : '<li class="atd-mais">Sala de espera vazia.</li>');

    // progresso do dia
    var total = (+data.agendados || 0) + (+data.encaixes || 0) + (+data.balcao || 0);
    var feitos = +data.atendidos || 0, pct = total ? Math.min(100, Math.round(100 * feitos / total)) : 0;
    var C = 2 * Math.PI * 34;
    $('#atdAnel').html('<svg viewBox="0 0 80 80" width="92" height="92"><circle cx="40" cy="40" r="34" class="atd-anel-fundo"/>' +
        '<circle cx="40" cy="40" r="34" class="atd-anel-feito" stroke-dasharray="' + (C * pct / 100).toFixed(1) + ' ' + C.toFixed(1) + '"/></svg>' +
        '<div class="atd-anel-pct">' + pct + '%</div>');
    $('#atdProgressoTxt').html('<div class="atd-prog-num"><b>' + feitos + '</b> de ' + total + ' atendidos</div>' +
        '<div class="atd-prog-sub">' + (+data.aguardando || 0) + ' aguardando · ' + (+data.faltas || 0) + ' faltas</div>' +
        (atendendo.length ? '<div class="atd-agora"><span class="atd-pulso"></span> Em atendimento: <b>' + AtdEsc(AtdNome(atendendo[0])) + '</b>' +
            (atendendo.length > 1 ? ' <small>(+' + (atendendo.length - 1) + ')</small>' : '') + '</div>' : ''));
}
$(document).on('click', '#atdProximo .atd-iniciar', function () {
    var row = $tableConsultas.bootstrapTable('getRowByUniqueId', $(this).data('id'));
    if (row) { AtdInicia(row); }
});
setInterval(function () { if (!document.hidden) { PainelDoDia(); } }, 30000);   // tempos de espera ao vivo

// voltou do prontuário depois de encerrar: confirma qual consulta foi encerrada
try {
    var atdEncerrada = sessionStorage.getItem('inno_consulta_encerrada');
    if (atdEncerrada) { sessionStorage.removeItem('inno_consulta_encerrada'); setTimeout(function () { toastr.success('Consulta de ' + atdEncerrada + ' encerrada.', 'Atendimento'); }, 600); }
} catch (e) { }


function TabelaMedico(tipo){
    if (atdXhr) { atdXhr.abort(); }
    var seq = ++atdSeq;
    atdXhr = $.ajax({
        // com a barra final: sem ela cada atualização passava por um redirecionamento
        url: '/atendimento/AtendimentoMedico/',
        data: {
            tipo: tipo
        },
        method: 'GET',
    }).always(function () {
        if (seq === atdSeq) { atdXhr = null; }
    }).success(function Ret(data){
        if (seq !== atdSeq) { return; }   // resposta de um pedido já substituído
        atdVersao = data.versao === undefined ? '' : data.versao;
        var i,
            Agenda = data.Agenda,
            consultas = $tableConsultas.bootstrapTable('getData');
        $('#id_aguardando').html(data.aguardando);
        $('#id_atendidos').html(data.atendidos);
        $('#id_faltas').html(data.faltas);
        $('#titAgendados').html(data.total);
        $('#id_agendados').html(data.agendados);
        $('#id_encaixes').html(data.encaixes);
        $('#id_balcao').html(data.balcao);
        // visual moderno: os mesmos números nos cartões do cabeçalho
        $('#kpi_agendados').html(data.agendados); $('#kpi_encaixes').html(data.encaixes);
        $('#kpi_balcao').html(data.balcao); $('#kpi_aguardando').html(data.aguardando);
        $('#kpi_atendidos').html(data.atendidos); $('#kpi_faltas').html(data.faltas);
        PainelDoDia(data);
        if(Agenda?.length <= 0){
            $tableConsultas.bootstrapTable('removeAll');
        } else {
            if(!_.isEqual(Agenda, consultas)){
                if (!(JSON.stringify(Agenda) === JSON.stringify(consultas))){
                    if (Agenda?.length > 0) {
                        $.ajax({
                            url: '/agenda/consultas/Graficos.Agendamentos',
                            method: 'GET',
                            success: (function (data) {
                                if (!data || !data.success) { return; }
                                myNewChart = new Chart(ctx).Line(data.success.dados, lineOptions);
                                $('#total_agendamentos').html(data.success.total);
                                if (data.success.atraso.length > 0) {
                                    $('#idAtrasoMedico').removeClass('hidden');
                                    $('#titAtraso').html(data.success.atraso);
                                } else {
                                    $('#idAtrasoMedico').addClass('hidden');
                                }
                            })
                        });
                    }

                    $tableConsultas.bootstrapTable('removeAll');
                    for (i=0; i<Agenda?.length; i++){
                        if (!(JSON.stringify(Agenda[i]) === JSON.stringify(consultas[i]))){
                            $tableConsultas.bootstrapTable('insertRow', {index: Agenda[i].id, row: Agenda[i]});
                        }
                    }
                } else {
                    for (i=0; i<Agenda?.length; i++){
                        if (!(JSON.stringify(Agenda[i]) === JSON.stringify(consultas[i]))){
                            $tableConsultas.bootstrapTable('updateByUniqueId', {id: id, row: Agenda[i]});
                        }
                    }
                }
            }
        }
    });
}

/* Fim BootstrapTable Consulta */

function ImprimeAtestado(){
    var id_consulta = $('#_id_consulta').val();
    if (!formChanged($('.classAtestado'))){
        SalvaAtestado()
    }
    printPDF('/atendimento/ImprimeAtestado?id_consulta='+id_consulta);
}

/* Definição da Switchery */
var elem_Age = document.querySelector('#id_Age');
var switchery_Age = new Switchery(elem_Age, { color: '#BFBFBF', size: 'small' });

var elem_Agu = document.querySelector('#id_Agu');
var switchery_Agu = new Switchery(elem_Agu, { color: '#FCEC98', size: 'small' });

var elem_Att = document.querySelector('#id_Att');
var switchery_Att = new Switchery(elem_Att, { color: '#AEF291', size: 'small' });

var elem_Atd = document.querySelector('#id_Atd');
var switchery_Atd = new Switchery(elem_Atd, { color: '#90D5F8', size: 'small' });

var elem_Flt = document.querySelector('#id_Flt');
var switchery_Flt = new Switchery(elem_Flt, { color: '#F49797', size: 'small' });
/* Definição da Switchery */

/* visual moderno: o nome de cada filtro, ao lado da chave, também liga e desliga */
$('#id_stt').on('click', '.prm-filtro', function () {
    var sw = $(this).prev('.switchery')[0];
    if (sw) { sw.click(); }
});

$('input[type=checkbox]').change(function(){
    AtualizaTabela()
});

var lineOptions = {
    scaleShowGridLines: true,
    scaleGridLineColor: "rgba(0,0,0,.05)",
    scaleGridLineWidth: 1,
    bezierCurve: true,
    bezierCurveTension: 0.4,
    pointDot: true,
    pointDotRadius: 4,
    pointDotStrokeWidth: 1,
    pointHitDetectionRadius: 20,
    datasetStroke: true,
    datasetStrokeWidth: 2,
    datasetFill: true,
    responsive: true
};
