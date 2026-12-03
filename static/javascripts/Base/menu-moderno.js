/*
 * Menu lateral: o usuário escolhe entre o clássico (padrão) e o moderno. A escolha fica neste
 * navegador (localStorage 'inno_menu'). O moderno só acrescenta coisas por cima do mesmo menu:
 * cartão do usuário, busca no menu (Ctrl+K), títulos de seção, destaque da página atual e o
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
    function semAcento(s) { return String(s || '').toLowerCase().normalize ? String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : String(s || '').toLowerCase(); }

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
        $header.find('.profile-element > a .clear').after('<span class="mm-conta"><i class="fa fa-cog"></i> Minha conta <b class="caret"></b></span>');

        var $busca = $('<li class="mm-busca mm-extra"><div class="mm-busca-caixa"><i class="fa fa-search"></i>' +
            '<input type="text" placeholder="Buscar…" aria-label="Buscar no menu" autocomplete="off"><kbd>Ctrl K</kbd></div></li>');
        $header.after($busca);
        $busca.after('<li class="mm-titulo-secao mm-extra">Navegação</li>');

        var $rodape = $('<div class="mm-rodape mm-extra"><div class="mm-rodape-caixa"><i class="fa fa-magic"></i>' +
            '<span><b class="mm-relogio"></b></span><a title="Voltar ao menu clássico">clássico</a></div></div>');
        $('.navbar-static-side').append($rodape);
        $rodape.find('a').on('click', function () { aplica('classico'); });
        relogio();
        setInterval(relogio, 15000);

        $busca.find('input').on('input', function () { filtra(this.value); })
            .on('keydown', function (e) {
                if (e.key === 'Enter') {
                    var $a = $('#side-menu a[href^="/"]:visible').filter(function () { return $(this).closest('li.mm-escondido').length === 0; }).first();
                    if ($a.length) { window.location.href = $a.attr('href'); }
                } else if (e.key === 'Escape') { this.value = ''; filtra(''); this.blur(); }
            });
    }

    function relogio() {
        var d = new Date();
        $('.mm-relogio').text(('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2));
    }

    function filtra(q) {
        var t = semAcento($.trim(q));
        var $itens = $('#side-menu > li').not('.nav-header, .mm-busca, .mm-titulo-secao, .mm-nada');
        $('#side-menu .mm-nada').remove();
        $itens.removeClass('mm-escondido mm-achado').find('li').removeClass('mm-escondido mm-achado');
        if (!t) { return; }
        var algum = false;
        $itens.each(function () {
            var $li = $(this), proprio = semAcento($li.children('a').text()).indexOf(t) >= 0, filho = false;
            $li.find('.nav-second-level > li').each(function () {
                var ok = proprio || semAcento($(this).text()).indexOf(t) >= 0;
                $(this).toggleClass('mm-escondido', !ok).toggleClass('mm-achado', ok && !proprio);
                filho = filho || ok;
            });
            var mostra = proprio || filho;
            $li.toggleClass('mm-escondido', !mostra);
            if (filho) { $li.children('ul').addClass('in').css('height', ''); }
            algum = algum || mostra;
        });
        if (!algum) { $('#side-menu').append('<li class="mm-nada">Nada encontrado no menu.</li>'); }
    }

    function aplica(estilo) {
        var html = document.documentElement;
        html.classList.add('mm-trocando');
        setTimeout(function () { html.classList.remove('mm-trocando'); }, 500);
        grava(estilo);
        if (estilo === 'moderno') {
            html.classList.add('menu-moderno');
            monta();
            marcaAtual();
        } else {
            html.classList.remove('menu-moderno');
            filtra('');
        }
        $('.mm-troca-estilo span').text(estilo === 'moderno' ? 'Menu clássico' : 'Menu moderno');
    }

    function alterna() { aplica(moderno() ? 'classico' : 'moderno'); }

    $(function () {
        // opção nos dois estilos: no menu do usuário e um botão na barra de cima
        $('#side-menu .profile-element .dropdown-menu .divider').first()
            .before('<li><a href="#" class="mm-troca-estilo"><i class="fa fa-magic"></i> <span></span></a></li>');
        $('.navbar-top-links.navbar-right').prepend(
            '<li><a href="#" class="mm-troca-estilo" title="Trocar o estilo do menu lateral"><i class="fa fa-magic"></i> <span></span></a></li>');
        $(document).on('click', '.mm-troca-estilo', function (e) { e.preventDefault(); alterna(); });
        $('.mm-troca-estilo span').text(moderno() ? 'Menu clássico' : 'Menu moderno');
        if (moderno()) { monta(); marcaAtual(); }
        // escolha antiga só deste navegador: passa a ser do usuário
        if (window.__innoPref && window.__innoPref.menuDoNavegador) { grava(window.__innoPref.menuDoNavegador); }
        $(document).on('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K') && moderno()) {
                e.preventDefault();
                $('.mm-busca input').focus().select();
            }
        });
    });

    return { aplica: aplica, alterna: alterna, estilo: le };
})();
