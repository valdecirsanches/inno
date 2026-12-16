/*
 * Menu lateral: o usuário escolhe entre o clássico (padrão) e o moderno. A escolha fica no
 * usuário (servidor, inno_preferencias). O moderno só acrescenta coisas por cima do mesmo menu:
 * cartão do usuário, títulos de seção, destaque da página atual e o
 * rodapé com a troca de estilo. Nada disso existe no clássico.
 */
var InnoMenu = (function () {
    'use strict';
    var CHAVE = 'inno_menu';
    var montado = false;

    function le() { return moderno() ? 'moderno' : 'classico'; }
    // a escolha fica no usuário (servidor); o localStorage antigo (2.6.0) só serve para migrar
    function grava(v) {
        $.ajax({ url: '/inno/preferencias/', method: 'POST', data: { chave: 'menu', valor: v } });
        if (window.__innoPref) { window.__innoPref.menu = v; }
        try { localStorage.removeItem(CHAVE); } catch (e) { }
    }
    function moderno() { return document.documentElement.classList.contains('menu-moderno'); }

    function iniciais(t) {
        var p = String(t || '').trim().split(/[\s._@-]+/).filter(Boolean);
        return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : (p[0] || '').charAt(1) || '')).toUpperCase();
    }

    /* marca o item da página atual (as telas novas não marcam pelo template) */
    function marcaAtual() {
        var aqui = window.location.pathname;
        var $menu = $('#side-menu');
        if ($menu.find('li.active').length && aqui !== '/') { return; }
        var melhor = null, tam = 0;
        $menu.find('a[href^="/"]').each(function () {
            var h = $(this).attr('href').split('?')[0];
            if (h && (aqui === h || (h !== '/' && aqui.indexOf(h) === 0)) && h.length > tam) { melhor = this; tam = h.length; }
        });
        if (melhor) {
            var $li = $(melhor).closest('li');
            $li.addClass('active');
            $li.parents('#side-menu > li').addClass('active').children('ul').addClass('in');
        }
    }

    function monta() {
        if (montado) { return; }
        montado = true;
        var $header = $('#side-menu > li.nav-header');
        var texto = $.trim($header.find('.profile-element strong').first().text());
        var partes = texto.split('/');
        var nome = $.trim(partes[0] || ''), clinica = $.trim(partes.slice(1).join('/') || '');
        var $rel = $header.find('h3 a').first();
        var versao = $.trim($rel.text()).replace(/^Release:\s*/i, '');

        var $cartao = $('<div class="mm-cartao mm-extra">' +
            '<div class="mm-avatar"></div><span class="mm-online" title="Conectado"></span>' +
            '<div class="mm-quem"><div class="mm-nome"></div><div class="mm-clinica"></div>' +
            '<a class="mm-versao" href="/versoes/" title="Novidades de cada versão"></a></div></div>');
        $cartao.find('.mm-avatar').text(iniciais(nome));
        $cartao.find('.mm-nome').text(nome || 'Usuário');
        $cartao.find('.mm-clinica').text(clinica);
        $cartao.find('.mm-versao').text('versão ' + versao);
        $header.prepend($cartao);
        // na Agenda, o menu traz o médico, o calendário e os filtros: ganham um painel próprio
        $('#datepicker_agenda').closest('#side-menu > li').addClass('mm-agenda');
        $header.find('.profile-element > a .clear').after('<span class="mm-conta"><i class="fa fa-cog"></i> Minha conta <b class="caret"></b></span>');

        $header.after('<li class="mm-titulo-secao mm-extra">Navegação</li>');

        var $rodape = $('<div class="mm-rodape mm-extra"><div class="mm-rodape-caixa"><i class="fa fa-magic"></i>' +
            '<span><b class="mm-relogio"></b></span><a title="Voltar ao visual clássico (menu e telas)">visual clássico</a></div></div>');
        $('.navbar-static-side').append($rodape);
        $rodape.find('a').on('click', function () { aplica('classico'); });
        relogio();
        setInterval(relogio, 15000);
        whatsapp();
        // superusuário (o único que vê "Gerenciar logs"): atalho para o uso do visual moderno
        var $logs = $('.profile-element .dropdown-menu a[href="/logs/painel/"]').closest('li');
        if ($logs.length && !$('.mm-uso-visual').length) {
            $logs.after('<li class="mm-extra mm-uso-visual"><a href="/inno/visual/">Uso do visual moderno</a></li>');
        }
    }

    /* WhatsApp no topo (só no moderno): verde conectado, vermelho desconectado; o clique leva
     * direto à configuração do WhatsApp no cadastro da clínica. Endereço só do Inno: no AppClinic
     * (404) o ícone some. */
    var waTimer = null;
    function whatsapp() {
        if ($('.mm-wa').length) { return; }
        var $li = $('<li class="mm-extra mm-wa-li"><a class="mm-wa mm-wa-carregando" href="/cadastros/clinica/?whatsapp=1">' +
            '<i class="fa fa-whatsapp"></i><span class="mm-wa-txt">WhatsApp</span><span class="mm-wa-ponto"></span></a></li>');
        $('.navbar-top-links.navbar-right').prepend($li);
        var confere = function () {
            if (!moderno() || document.hidden) { return; }
            $.ajax({ url: '/inno/whatsapp/situacao/', dataType: 'json', global: false }).done(function (r) {
                var $a = $li.find('.mm-wa').removeClass('mm-wa-carregando mm-wa-ok mm-wa-off');
                $a.addClass(r.conectado ? 'mm-wa-ok' : 'mm-wa-off');
                $a.attr('href', '/cadastros/clinica/?whatsapp=' + (r.id_clinica || 1));
                $a.attr('title', r.conectado ? 'WhatsApp conectado (' + (r.provedor || '') + '). Clique para ver a configuração.'
                    : 'WhatsApp NÃO conectado' + (r.mensagem ? ' (' + r.mensagem + ')' : '') + '. Clique para configurar.');
                $a.find('.mm-wa-txt').text(r.conectado ? 'WhatsApp' : 'WhatsApp desconectado');
            }).fail(function (x) {
                if (x.status === 404) { $li.remove(); clearInterval(waTimer); }
            });
        };
        confere();
        waTimer = setInterval(confere, 60000);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) { confere(); } });
    }

    function relogio() {
        var d = new Date();
        $('.mm-relogio').text(('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2));
    }

    function aplica(estilo) {
        var html = document.documentElement;
        html.classList.add('mm-trocando');
        setTimeout(function () { html.classList.remove('mm-trocando'); }, 500);
        grava(estilo);
        // uma escolha só: o visual moderno vale para o menu, a tela de pacientes e o prontuário
        ['paciente-moderno', 'prontuario-moderno'].forEach(function (c) { html.classList.toggle(c, estilo === 'moderno'); });
        if (estilo === 'moderno') {
            html.classList.add('menu-moderno');
            monta();
            marcaAtual();
        } else {
            html.classList.remove('menu-moderno');
        }
        $('.mm-troca-estilo span').text(estilo === 'moderno' ? 'Visual clássico' : 'Visual moderno');
    }

    function alterna() { aplica(moderno() ? 'classico' : 'moderno'); }

    $(function () {
        // menu clássico: a troca fica no pé do menu lateral (no moderno, o rodapé dele já tem a troca)
        $('.navbar-static-side').append('<div class="mm-pe-classico"><a href="#" class="mm-troca-estilo" title="Trocar o visual do sistema (menu e telas)">' +
            '<i class="fa fa-magic"></i> <span></span></a></div>');
        $(document).on('click', '.mm-troca-estilo', function (e) { e.preventDefault(); alterna(); });
        $('.mm-troca-estilo span').text(moderno() ? 'Visual clássico' : 'Visual moderno');
        if (moderno()) { monta(); marcaAtual(); }
        // superusuário (o único que vê "Gerenciar logs"): atalho para a auditoria, nos dois visuais
        var $logsAud = $('.profile-element .dropdown-menu a[href="/logs/painel/"]').closest('li');
        if ($logsAud.length && !$('.mm-auditoria').length) {
            $logsAud.after('<li class="mm-auditoria"><a href="/inno/auditoria/">Auditoria (antes e depois)</a></li>');
        }
        // escolha antiga só deste navegador: passa a ser do usuário
        if (window.__innoPref && window.__innoPref.menuDoNavegador) { grava(window.__innoPref.menuDoNavegador); }
    });

    return { aplica: aplica, alterna: alterna, estilo: le };
})();

/* Pesquisa de paciente por voz (visual moderno), na tela Iniciar e no Histórico: o microfone fica
   dentro da caixa de pesquisa (#pesquisa_str_iniciar). Cada fala começa uma pesquisa nova; o que
   foi falado vira o texto pesquisado e a lista de pacientes abre; um clique no paciente faz o de
   sempre. Usa o reconhecimento de voz do navegador (Chrome e Edge; o Brave não tem). */
function InnoPesquisaVoz(el) {
    'use strict';
    if (!el || !el.selectize || el.__innoVoz) { return; }
    el.__innoVoz = true;
    var sz = el.selectize;
    var Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
    var ehBrave = false;
    try { if (navigator.brave && navigator.brave.isBrave) { navigator.brave.isBrave().then(function (b) { ehBrave = !!b; }); } } catch (e) { }
    var OUTRO = 'Para pesquisar por voz, abra o sistema no <b>Google Chrome</b> ou no <b>Microsoft Edge</b>.<br><br>' +
        'Outra opção, em qualquer navegador: no Windows, clique na pesquisa e aperte <b>Windows + H</b>.';

    var $mic = $('<button type="button" class="mv-mic" title="Pesquisar falando o nome, o código ou o CPF">' +
        '<i class="fa fa-microphone"></i></button>');
    var $dica = $('<div class="mv-dica" aria-live="polite"></div>');
    sz.$wrapper.addClass('mv-com-mic').append($mic).append($dica);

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
    // cada fala começa uma pesquisa nova: apaga o texto e a lista anteriores (o paciente aberto
    // na ficha continua; "silencioso" para não disparar a troca de paciente)
    function zera() {
        try {
            sz.close();
            sz.clear(true);
            sz.clearOptions();
            sz.setTextboxValue('');
            sz.lastQuery = null;
        } catch (e) { }
    }
    function mostra(t) { $dica.text(t || '').toggleClass('mv-dica-on', !!t); }
    function para() {
        ouvindo = false;
        $mic.removeClass('mv-mic-on');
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
        zera();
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
            ouvindo = false; $mic.removeClass('mv-mic-on'); rec = null;
            setTimeout(function () { if (!ouvindo) { mostra(''); } }, 2500);
        };
        try {
            rec.start();
            ouvindo = true;
            $mic.addClass('mv-mic-on');
            mostra('🎙 Fale o nome, o código ou o CPF do paciente…');
        } catch (err) { para(); }
    });
}
$(window).on('load', function () {
    var liga = function () { InnoPesquisaVoz(document.getElementById('pesquisa_str_iniciar')); };
    liga(); setTimeout(liga, 800);
});

/* Janela "Cadastra Novo Paciente" (Agenda e atendimento) no visual moderno: cabeçalho com as
   iniciais, o nome e os dados principais do paciente, e títulos dos grupos de campos. Os campos,
   a ordem, os botões e as cores continuam os mesmos; no clássico nada disso aparece (.mf-extra). */
function InnoFichaModal() {
    'use strict';
    var $m = $('#modalCadastrar');
    var $f = $m.find('#formCadastrar');
    if (!$f.length || $m.data('innoFicha')) { return; }
    $m.data('innoFicha', true).addClass('mf-ficha');

    var $heroi = $('<div class="mf-heroi mf-extra"><div class="mf-avatar"></div>' +
        '<div class="mf-quem"><div class="mf-nome"></div><div class="mf-chips"></div></div></div>');
    $m.find('.modal-header').append($heroi);

    var secoes = [
        ['#id_id_div', 'fa-user', 'Identificação'],
        ['#id_data_nasc_div', 'fa-birthday-cake', 'Nascimento e filiação'],
        [$f.find('#id_cep_id').closest('.row').closest('.row')[0] || '#id_cep_id', 'fa-map-marker', 'Endereço'],
        ['#id_telefone_div', 'fa-phone', 'Contato'],
        [$f.find('#id_reg_conv_div').closest('.row').closest('.row')[0] || '#id_reg_conv_div', 'fa-credit-card', 'Convênio e médico'],
    ];
    secoes.forEach(function (s) {
        var $alvo = $f.find(s[0]).first();
        if (!$alvo.length && s[0].nodeType) { $alvo = $(s[0]); }
        if ($alvo.length) { $alvo.before('<div class="mf-secao mf-extra col-xs-12"><i class="fa ' + s[1] + '"></i>' + s[2] + '</div>'); }
    });

    function iniciais(n) {
        var p = String(n || '').trim().split(/\s+/).filter(function (x) { return x.length > 2; });
        if (!p.length) { p = String(n || '').trim().split(/\s+/); }
        return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
    }
    function chip(icone, texto) { return '<span class="mf-chip"><i class="fa ' + icone + '"></i>' + $('<div>').text(texto).html() + '</span>'; }
    var ultimo = '';
    function atualiza() {
        var nome = $.trim($f.find('#id_paciente').val() || ''), id = $.trim($f.find('#id_id').val() || '');
        var cod = $.trim($f.find('#id_codigo').val() || ''), idade = $.trim($f.find('#id_idade').val() || '');
        var conv = '';
        try { var c = $f.find('#id_fk_convenio')[0]; var z = c && c.selectize; var v = z && z.getValue(); if (v && z.options[v]) { conv = z.$control.find('.item').first().text() || ''; } } catch (e) { }
        var novo = !id || id === '0';
        var chave = [nome, id, cod, idade, conv].join('|');
        if (chave === ultimo) { return; }
        ultimo = chave;
        $heroi.find('.mf-nome').text(nome || (novo ? 'Novo paciente' : 'Paciente'));
        $heroi.find('.mf-avatar').html(nome ? $('<div>').text(iniciais(nome)).html() : '<i class="fa fa-user-plus"></i>');
        var chips = chip(novo ? 'fa-plus-circle' : 'fa-check-circle', novo ? 'Cadastro novo' : 'Cadastrado');
        if (cod) { chips += chip('fa-hashtag', 'Prontuário ' + cod); }
        if (idade) { chips += chip('fa-birthday-cake', idade + ' anos'); }
        if (conv) { chips += chip('fa-credit-card', conv); }
        $heroi.find('.mf-chips').html(chips);
    }
    var timer = null;
    $m.on('shown.bs.modal', function () { ultimo = ''; atualiza(); clearInterval(timer); timer = setInterval(atualiza, 500); });
    $m.on('hidden.bs.modal', function () { clearInterval(timer); });
    $f.on('input change', ':input', atualiza);
    atualiza();
}
$(window).on('load', function () { InnoFichaModal(); setTimeout(InnoFichaModal, 800); });
