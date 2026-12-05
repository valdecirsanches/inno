/*
 * Tela de pacientes no visual moderno (ligado junto com o menu, no pé do menu lateral). É a mesma
 * tela, com os mesmos campos, botões e funções (iniciar.js); aqui só se acrescenta o cabeçalho do
 * paciente e os títulos dos grupos de campos.
 */
(function () {
    'use strict';
    var $raiz = $('#pesquisa_str_iniciar').closest('.form-group.ibox-content').addClass('pm-raiz');
    if (!$raiz.length) { return; }

    function moderna() { return document.documentElement.classList.contains('paciente-moderno'); }
    function iniciais(n) {
        var p = String(n || '').trim().split(/\s+/).filter(function (x) { return x.length > 2; });
        if (!p.length) { p = String(n || '').trim().split(/\s+/); }
        return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
    }

    var $heroi = $(
        '<div class="pm-heroi pm-extra">' +
            '<div class="pm-avatar"></div>' +
            '<div class="pm-quem"><div class="pm-nome"></div><div class="pm-chips"></div></div>' +
        '</div>');
    $raiz.prepend($heroi);

    // títulos dos grupos de campos (só aparecem na tela moderna; não são campos do formulário)
    var $comp = $('#formComplementosPaciente');
    [['contato', 'fa-phone', 'Contato'], ['endereco', 'fa-map-marker', 'Endereço'], ['convenio', 'fa-credit-card', 'Convênio e observações']]
        .forEach(function (s) { $comp.append('<div class="pm-secao pm-extra pm-secao-' + s[0] + '"><i class="fa ' + s[1] + '"></i>' + s[2] + '</div>'); });

    function chip(icone, texto, classe) {
        return '<span class="pm-chip ' + (classe || '') + '"><i class="fa ' + icone + '"></i>' + $('<div>').text(texto).html() + '</span>';
    }
    var ultimo = '';
    function atualiza() {
        if (!moderna()) { return; }
        var $f = $('#formDadosPaciente');
        var nome = $.trim($f.find('#id_paciente').val() || ''), id = $.trim($f.find('#id_id').val() || '');
        var cod = $.trim($f.find('#id_codigo').val() || ''), idade = $.trim($f.find('#id_idade').val() || '');
        var sexo = $f.find('#id_sexo option:selected').val() ? $.trim($f.find('#id_sexo option:selected').text()) : '';
        var conv = '';
        try { var sz = window.selecionaConvenio; var v = sz && sz.getValue(); if (v && sz.options[v]) { conv = sz.options[v].descricao || sz.options[v].convenio || ''; } } catch (e) { }
        var desabilitada = $f.find('#id_paciente').is(':disabled');
        var suja = window.Fichas && Fichas.suja('paciente');
        var estado = desabilitada ? ['fa-search', 'Pesquise um paciente ou clique em Novo prontuário', ''] :
            (!id || id === '0') ? ['fa-plus-circle', 'Paciente novo', 'pm-novo'] :
            suja ? ['fa-pencil', 'Alterações não salvas', 'pm-sujo'] : ['fa-check-circle', 'Salvo', ''];
        var chave = [nome, id, cod, idade, sexo, conv, estado[1]].join('|');
        if (chave === ultimo) { return; }
        ultimo = chave;
        $heroi.find('.pm-nome').text(nome || (desabilitada ? 'Cadastro de pacientes' : 'Novo paciente'));
        $heroi.find('.pm-avatar').text(nome ? iniciais(nome) : '').toggleClass('pm-vazio', !nome)
            .html(nome ? $('<div>').text(iniciais(nome)).html() : '<i class="fa fa-user"></i>');
        var chips = chip(estado[0], estado[1], 'pm-estado ' + estado[2]);
        if (cod) { chips += chip('fa-hashtag', 'Prontuário ' + cod); }
        if (idade) { chips += chip('fa-birthday-cake', idade + ' anos'); }
        if (sexo) { chips += chip('fa-venus-mars', sexo); }
        if (conv) { chips += chip('fa-credit-card', conv); }
        $heroi.find('.pm-chips').html(chips);
    }
    setInterval(atualiza, 400);
    $(document).on('input change', '#formDadosPaciente :input', atualiza);

    atualiza();
})();

/* Ao entrar na tela (clássica ou moderna), o cursor já fica na pesquisa de paciente.
   Também é o que o item "Iniciar" do menu desta tela chama (FocaPesquisa não existia e o
   clique dava erro). Espera a tela terminar de abrir e não tira o foco de uma janela aberta
   (ex.: a oferta de recuperar um cadastro não salvo). */
function FocaPesquisa() {
    var el = document.getElementById('pesquisa_str_iniciar');
    var sz = el && el.selectize;
    if (!sz) { return; }
    if ($('.swal2-container:visible, .modal.in, .bootbox:visible').length) { return; }
    var ativo = document.activeElement;
    if (ativo && ativo !== document.body && $(ativo).closest('#formDadosPaciente, #formComplementosPaciente').length) { return; }
    sz.focus();
}
$(window).load(function () {
    setTimeout(FocaPesquisa, 300);
    setTimeout(FocaPesquisa, 1200);   // depois de carregar o último paciente aberto
});

/* Aba Agendamentos no visual moderno (2.7.23): cartão da próxima consulta (com "Ver na agenda",
   que faz o mesmo que o duplo clique na linha) e os números do paciente. A tabela e as cores
   dela continuam as de sempre; no clássico nada disso aparece (.mf-extra). */
(function () {
    'use strict';
    var $tab = $('#tabelaConsultasPaciente');
    if (!$tab.length) { return; }
    var $painel = $('<div class="pa-painel mf-extra"><div class="pa-proxima"></div><div class="pa-numeros"></div></div>' +
        '<div class="pa-dica mf-extra"><i class="fa fa-hand-pointer-o"></i> Clique duas vezes numa consulta para abri-la na agenda.</div>');
    $tab.closest('.ibox-content').prepend($painel);
    var esc = function (t) { return $('<div>').text(t === null || t === undefined ? '' : t).html(); };
    var dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    function dataDe(r) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(r.dt || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
    function quando(d) {
        var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        var n = Math.round((d - hoje) / 86400000);
        return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n > 1 ? 'em ' + n + ' dias' : (n === -1 ? 'ontem' : 'há ' + (-n) + ' dias');
    }
    function abreNaAgenda(r) {
        get('/agenda/consultas/', {'id_medico': r.id_med, 'data': r.dt, 'consulta': r.id, 'volta_paciente': r.paciente, 'volta': window.location.pathname}, 'get');
    }
    function desenha() {
        var linhas = $tab.bootstrapTable('getData') || [];
        var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        var futuras = linhas.filter(function (r) { var d = dataDe(r); return d && d >= hoje && r.status !== 'FALTOU' && r.status !== 'ATENDIDO'; })
            .sort(function (a, b) { return (a.dt + a.hr).localeCompare(b.dt + b.hr); });
        var atendidas = linhas.filter(function (r) { return r.status === 'ATENDIDO'; }).length;
        var faltas = linhas.filter(function (r) { return r.status === 'FALTOU'; }).length;
        var p = futuras[0], $p = $painel.find('.pa-proxima');
        if (p) {
            var d = dataDe(p), q = quando(d);
            $p.removeClass('pa-vazia').html(
                '<div class="pa-rotulo"><i class="fa fa-calendar-check-o"></i> Próxima consulta</div>' +
                '<div class="pa-quando"><b>' + esc(dias[d.getDay()]) + ', ' + esc(p.dte) + '</b> às <b>' + esc(p.hr) + '</b>' +
                    ' <span class="pa-falta ' + (q === 'hoje' ? 'pa-hoje' : '') + '">' + esc(q) + '</span></div>' +
                '<div class="pa-info"><span><i class="fa fa-user-md"></i> ' + esc(p.med) + '</span>' +
                    (p.procedimento ? '<span><i class="fa fa-stethoscope"></i> ' + esc(p.procedimento) + '</span>' : '') +
                    (p.status ? '<span><i class="fa fa-info-circle"></i> ' + esc(p.status) + '</span>' : '') + '</div>' +
                '<button type="button" class="btn btn-primary btn-sm pa-ir"><i class="fa fa-arrow-right"></i> Ver na agenda</button>');
            $p.find('.pa-ir').on('click', function () { abreNaAgenda(p); });
        } else {
            $p.addClass('pa-vazia').html('<div class="pa-rotulo"><i class="fa fa-calendar-o"></i> Próxima consulta</div>' +
                '<div class="pa-quando pa-nenhuma">Nenhuma consulta marcada daqui para a frente.</div>');
        }
        $painel.find('.pa-numeros').html(
            '<div><b>' + linhas.length + '</b><span>consultas</span></div>' +
            '<div><b>' + futuras.length + '</b><span>próximas</span></div>' +
            '<div><b>' + atendidas + '</b><span>atendidas</span></div>' +
            '<div class="' + (faltas ? 'pa-tem-falta' : '') + '"><b>' + faltas + '</b><span>faltas</span></div>');
        // consultas daqui para a frente em destaque na tabela
        $tab.find('tbody tr[data-uniqueid]').each(function () {
            var r = $tab.bootstrapTable('getRowByUniqueId', $(this).data('uniqueid'));
            var d = r && dataDe(r);
            $(this).toggleClass('pa-futura', !!(d && d >= hoje));
        });
    }
    $tab.on('load-success.bs.table post-body.bs.table', desenha);
    desenha();
})();
