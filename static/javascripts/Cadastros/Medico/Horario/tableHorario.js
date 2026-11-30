

var $tableHorario = $('#tabelaHorario');
// var $tableHorariosVespertino = $('#tabelaHorariosVespertino');
//
// function ExcluirHorario(id, periodo){
//     $.ajax({
//         url: '/cadastros/medicos/ExcluirHorario',
//         data: {
//            'id': id,
//         },
//         method: 'GET',
//     }).success(function Ret(data){
//         if(data.success){
//             toastr.success('Horario excluido com exito!', 'Excluso');
//             if (periodo === 'M'){
//                 DiaSemanaMatutino($("input[name='dia_semana']:checked").val(), $('#id_id').val());
//             } else {
//                 DiaSemanaVespertino($("input[name='dia_semana']:checked").val(), $('#id_id').val());
//             }
//         } else {
//             toastr.error('Horario não excluido!', 'Não excluso');
//         }
//     });
// }

function FormatoExcluirHorario(value, row, index){
    return [
        '<a class="excluir ml10" title="Excluir Horário">',
            '<i class="fa fa-trash"></i>',
        '</a>'
    ].join('');
}

window.EventoExcluirHorario = {
    'click .excluir': function (e, value, row) {
        DeleteHorario(row.id);
    }
};

function rowStyleHorario(row, index) {
    return {
        classes: $(".periodo:checked").val()
    };
}

$("input[name='dia_semana']").on("change", function(e){
    $tableHorario.bootstrapTable('refresh', {
        query: {
            fk_medico: medico.object.id || 0,
            dia_semana: e.target.value,
            periodo: $(".periodo:checked").val(),
        }
    });
});

$(".periodo").on("change", function(e){
    $tableHorario.bootstrapTable('refresh', {
        query: {
            fk_medico: medico.object.id || 0,
            dia_semana: $(".dia_semana:checked").val(),
            periodo: e.target.value,
        }
    });
});

//
function DiaSemana(dia, id){
    //DiaSemanaMatutino(dia, id);
    //DiaSemanaVespertino(dia, id);
}

// function DiaSemanaMatutino(dia, id) {
//     $tableHorariosMatutino.bootstrapTable('refresh', {query: {
//         periodo: 'M',
//         medico: id,
//         dia_semana: dia
//     }});
// }
// function DiaSemanaVespertino(dia, id){
//     $tableHorariosVespertino.bootstrapTable('refresh', {query: {
//         periodo: 'T',
//         medico: id,
//         dia_semana: dia
//     }});
// }


/* Inicio BootstrapTable Matutino */

/* Fim BootstrapTable Matutino */

/* Inicio BootstrapTable Vespertino */

/* Fim BootstrapTable Vespertino */
//
var NOMES_DIAS = {1: 'segunda', 2: 'terça', 3: 'quarta', 4: 'quinta', 5: 'sexta', 6: 'sábado', 7: 'domingo'};

// Abre a janela já preenchida com os horários atuais do médico (antes vinha vazia): é só alterar.
function ConfHorarios(){
    $('#horariosAtuaisAviso').hide().empty();
    $('#horariosSubstituirDiv').hide();
    $('#horariosSubstituir').prop('checked', false);
    $('#modalMedicoHorarios').modal('show');
    var id = parseInt($('#id_id').val(), 10);
    if (!(id > 0)) { return; }
    $.ajax({ url: '/cadastros/medicos/HorariosAtuais/', data: { medico: id, _: Date.now() }, method: 'GET' }).done(function (h) {
        if (h.dia_receita) { selecionaDiaReceita.setValue(String(h.dia_receita)); }
        if (!h.existe) {
            $('#horariosAtuaisAviso').html('<i class="fa fa-info-circle"></i> Este médico ainda não tem horários. Preencha os turnos e clique em <b>Gerar Agenda</b>.').show();
            return;
        }
        selecionaDiasMatutino.setValue((h.dia_matutino || []).map(String));
        selecionaDiasVespertino.setValue((h.dia_vespertino || []).map(String));
        $('#id_hora_inicio_matutino').val(h.hora_inicio_matutino || '');
        $('#id_hora_fim_matutino').val(h.hora_fim_matutino || '');
        $('#id_hora_inicio_vespertino').val(h.hora_inicio_vespertino || '');
        $('#id_hora_fim_vespertino').val(h.hora_fim_vespertino || '');
        $('#id_duracao_consulta').val(h.duracao_consulta || 0);
        $('#id_intervalo_encaixes').val(h.intervalo_encaixes || 0);
        $('#id_intervalo_balcao').val(h.intervalo_balcao || 0);
        var msg = '<i class="fa fa-check-circle"></i> Preenchido com os <b>horários atuais</b> deste médico. Altere o que precisar e clique em <b>Gerar Agenda</b>.';
        (h.diferentes || []).forEach(function (d) {
            msg += '<br><i class="fa fa-exclamation-triangle"></i> No turno ' + (d.turno === 'matutino' ? 'da manhã' : 'da tarde') + ', ' +
                d.dias.map(function (x, i) { return NOMES_DIAS[x] + ' (' + d.faixas[i].replace('-', ' às ') + ')'; }).join(', ') +
                ' tem horário diferente do mostrado aqui.';
        });
        $('#horariosAtuaisAviso').html(msg).show();
        $('#horariosSubstituirDiv').show();
    });
}

// "Substituir os horários atuais": apaga os horários dos dias marcados antes de gerar
async function SubstituiHorariosAntes(){
    if (!$('#horariosSubstituir').is(':checked')) { return true; }
    // getValue() destes campos devolve "1,3,5" (texto) ou uma lista, conforme o campo
    var lista = function (v) { return $.isArray(v) ? v : String(v || '').split(','); };
    var dias = lista(selecionaDiasMatutino.getValue()).concat(lista(selecionaDiasVespertino.getValue()))
        .map(function (d) { return $.trim(String(d)); })
        .filter(function (d, i, l) { return d && l.indexOf(d) === i; })
        .sort();
    if (!dias.length) { return true; }
    try {
        await swal({
            title: 'Substituir os horários?',
            html: 'Os horários atuais de <b>' + dias.map(function (d) { return NOMES_DIAS[d] || d; }).join(', ') +
                  '</b> serão apagados e criados de novo com o que está na tela.',
            type: 'warning', showCancelButton: true, confirmButtonText: 'Substituir', cancelButtonText: 'Voltar'
        });
    } catch (e) { return false; }
    for (var i = 0; i < dias.length; i++) {
        await api.post('/medico/horario/limpa-horarios/', { dia_semana: dias[i], medico: $('#id_id').val() });
    }
    return true;
}

//
async function CriarHorarios(){
    if (!(await SubstituiHorariosAntes())) { return; }
    const resp = await api.post('/medico/horario/cria-horarios/', {dia_semana: $("input[name='dia_semana']:checked").val(), medico: $('#id_id').val(), form: $('#formMedicoHorarios').serialize(true)})
    if (resp.data.success){
        toastr.success('Horários criados com sucesso!', resp.data.success);
        $('#modalMedicoHorarios').modal('hide');
        $tableHorario.bootstrapTable('refresh', {
            query: {
                fk_medico: $('#id_id').val() || 0,
                dia_semana: $("input[name='dia_semana']:checked").val(),
                periodo: $(".periodo:checked").val(),
            }
        });
    } else {
        toastr.error('Erro ao criar horários!', 'Erro');
    }
}

async function LimparHorarios(){
    const resp = await api.post('/medico/horario/limpa-horarios/', {dia_semana: $("input[name='dia_semana']:checked").val(), medico: $('#id_id').val()})
    if (resp.data.success){
        toastr.success('Horários criados com sucesso!', resp.data.success);
        // $('#modalMedicoHorarios').modal('hide');
        $tableHorario.bootstrapTable('refresh', {
            query: {
                fk_medico: $('#id_id').val() || 0,
                dia_semana: $("input[name='dia_semana']:checked").val(),
                // periodo: $(".periodo:checked").val(),
            }
        });
    } else {
        toastr.error('Erro ao criar horários!', 'Erro');
    }
    // $.ajax({
    //     url: '/cadastros/medicos/LimparHorarios',
    //     data: {
    //         'medico': $('#id_id').val()
    //     },
    //     method: 'GET',
    // }).success(function Rer(data){
    //     if (data.success){
    //         toastr.success('Horários limpos com sucesso!', data.success);
    //         DiaSemana($("input[name='dia_semana']:checked").val(), $('#id_id').val());
    //     }
    // });
}
