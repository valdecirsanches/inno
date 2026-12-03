/*
 * Tela de pacientes: o usuário escolhe entre a clássica (padrão) e a moderna. É a mesma tela,
 * com os mesmos campos, botões e funções (iniciar.js); aqui só se acrescenta o cabeçalho do
 * paciente e a troca de estilo. A escolha fica no usuário (servidor), em qualquer computador.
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
            '<div class="pm-heroi-acoes"><a class="pm-troca-estilo" title="Voltar para a tela de pacientes de sempre"><i class="fa fa-columns"></i> Tela clássica</a></div>' +
        '</div>');
    $raiz.prepend($heroi);
    $raiz.find('> label[for="pesquisa_str_iniciar"]').append(
        '<a class="pm-troca pm-troca-classica pm-troca-estilo" title="Mesma tela, com visual novo"><i class="fa fa-magic"></i> Experimentar a tela moderna</a>');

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

    $(document).on('click', '.pm-troca-estilo', function (e) {
        e.preventDefault();
        var nova = moderna() ? 'classica' : 'moderna';
        document.documentElement.classList.toggle('paciente-moderno', nova === 'moderna');
        ultimo = '';
        atualiza();
        $.ajax({ url: '/inno/preferencias/', method: 'POST', data: { chave: 'tela_paciente', valor: nova } });
        if (window.__innoPref) { window.__innoPref.tela_paciente = nova; }
    });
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
