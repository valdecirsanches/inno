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

/* Pesquisa por voz (visual moderno): o microfone dentro da caixa de pesquisa. O que for falado
   vira o texto pesquisado e a lista de pacientes abre na hora; um clique no paciente abre a ficha,
   como sempre. Usa o reconhecimento de voz do navegador (Chrome e Edge; o Brave não tem). */
(function () {
    'use strict';
    var el = document.getElementById('pesquisa_str_iniciar');
    if (!el || !el.selectize) { return; }
    var sz = el.selectize;
    var Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
    var ehBrave = false;
    try { if (navigator.brave && navigator.brave.isBrave) { navigator.brave.isBrave().then(function (b) { ehBrave = !!b; }); } } catch (e) { }
    var OUTRO = 'Para pesquisar por voz, abra o sistema no <b>Google Chrome</b> ou no <b>Microsoft Edge</b>.<br><br>' +
        'Outra opção, em qualquer navegador: no Windows, clique na pesquisa e aperte <b>Windows + H</b>.';

    var $mic = $('<button type="button" class="pm-mic-pesquisa" title="Pesquisar falando o nome, o código ou o CPF">' +
        '<i class="fa fa-microphone"></i></button>');
    var $dica = $('<div class="pm-mic-dica" aria-live="polite"></div>');
    sz.$wrapper.append($mic).append($dica);

    var rec = null, ouvindo = false, ouviu = false;

    function limpa(t) {
        // "Maria da Silva." -> "Maria da Silva"; "123 456" (código falado em partes) -> "123456"
        t = String(t || '').replace(/[.!?,;:]+$/g, '').trim();
        if (/^[\d\s.\-]+$/.test(t)) { t = t.replace(/[\s.\-]/g, ''); }
        return t;
    }
    function pesquisa(t) {
        sz.focus();
        sz.setTextboxValue(t);
        sz.onSearchChange(t);
        sz.refreshOptions(true);
        sz.open();
    }
    function mostra(t) { $dica.text(t || '').toggleClass('pm-mic-dica-on', !!t); }
    function para() {
        ouvindo = false;
        $mic.removeClass('pm-mic-on');
        if (rec) { try { rec.abort(); } catch (e) { } rec = null; }
        setTimeout(function () { if (!ouvindo) { mostra(''); } }, 1200);
    }

    $mic.on('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); });   // não fecha a lista nem tira o foco
    $mic.on('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (ouvindo) { para(); return; }
        if (!Reconhecimento || ehBrave) {
            swal({ title: ehBrave ? 'O Brave não faz reconhecimento de voz' : 'Pesquisa por voz',
                html: (ehBrave ? 'O microfone funciona, mas o Brave não tem o serviço que transforma a fala em texto.<br><br>' : 'Este navegador não tem reconhecimento de voz.<br><br>') + OUTRO,
                type: 'info' });
            return;
        }
        rec = new Reconhecimento();
        rec.lang = 'pt-BR'; rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
        ouviu = false;
        rec.onresult = function (ev) {
            var txt = '', final = false;
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
                txt += ev.results[i][0].transcript;
                if (ev.results[i].isFinal) { final = true; }
            }
            txt = limpa(txt);
            if (!txt) { return; }
            ouviu = true;
            mostra('🎙 ' + txt);
            if (final) { pesquisa(txt); }
        };
        rec.onerror = function (ev) {
            var erro = ev && ev.error;
            if (erro === 'no-speech' || erro === 'aborted') { return; }
            para();
            if (erro === 'not-allowed' || erro === 'service-not-allowed') {
                swal('Microfone bloqueado', 'Libere o microfone para este site: clique no cadeado ao lado do endereço, em "Microfone", e escolha "Permitir".', 'warning');
            } else if (erro === 'network') {
                swal({ title: 'O texto falado não está chegando', html: 'O navegador não conseguiu falar com o serviço de reconhecimento de voz.<br><br>' + OUTRO, type: 'warning' });
            } else if (erro === 'audio-capture') {
                swal('Microfone não encontrado', 'Confira se o microfone está ligado e escolhido no computador.', 'warning');
            }
        };
        rec.onend = function () {
            if (!ouviu && ouvindo) { mostra('Não ouvi nada. Clique no microfone e fale o nome do paciente.'); }
            ouvindo = false; $mic.removeClass('pm-mic-on'); rec = null;
            setTimeout(function () { if (!ouvindo) { mostra(''); } }, 2500);
        };
        try {
            rec.start();
            ouvindo = true;
            $mic.addClass('pm-mic-on');
            mostra('🎙 Fale o nome, o código ou o CPF do paciente…');
        } catch (err) { para(); }
    });
})();
