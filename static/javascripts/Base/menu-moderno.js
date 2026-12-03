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
        // escolha antiga só deste navegador: passa a ser do usuário
        if (window.__innoPref && window.__innoPref.menuDoNavegador) { grava(window.__innoPref.menuDoNavegador); }
    });

    return { aplica: aplica, alterna: alterna, estilo: le };
})();
