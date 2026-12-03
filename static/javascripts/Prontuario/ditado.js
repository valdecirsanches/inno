/*
 * Ditado por voz no prontuário (visual moderno): um microfone nos campos de texto principais
 * (queixa, história, exame físico, diagnóstico, evolução, prescrição, exames, relatório,
 * atestado). Usa o reconhecimento de voz do próprio navegador (Chrome ou Edge), em português.
 * O texto entra onde está o cursor e o campo salva sozinho como se tivesse sido digitado.
 * O botão fica em posição absoluta sobre o canto do campo: não muda o lugar de nada na tela.
 *
 * Comandos falados: "vírgula", "ponto" / "ponto final", "dois pontos", "ponto e vírgula",
 * "interrogação", "exclamação", "nova linha" / "próxima linha", "novo parágrafo",
 * "apagar última palavra", "parar ditado".
 */
(function () {
    'use strict';
    var CAMPOS = [
        '#id_queixa_principal', '#id_queixa_historia', '#id_obs_exame_fisico', '#id_obs_diagnostico',
        '#id_evolucao', '#id_prescricao', '#id_descricao_exames', '#id_pedido_exames', '#id_motivo_exames',
        '#id_titulo_relatorio', '#id_texto_relatorio', '#id_para_outra_finalidade'
    ];
    var Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = null, alvo = null, $botao = null, ativo = false, $balao = null;
    var salvaTimer = null, ouviuAlgo = false, avisoTimer = null, reiniciar = false;
    var falhasRede = 0;   // erros "network" seguidos (o Chrome dá alguns de passagem e volta sozinho)
    // O Brave diz que tem reconhecimento de voz, mas não tem o serviço por trás: toda escuta falha
    // com "network". Ele é reconhecido aqui para explicar na hora, em vez de deixar o campo em branco.
    var ehBrave = false;
    try { if (navigator.brave && navigator.brave.isBrave) { navigator.brave.isBrave().then(function (b) { ehBrave = !!b; }); } } catch (e) { }
    var MSG_OUTRO_NAVEGADOR = 'Para ditar no prontuário, abra o sistema no <b>Google Chrome</b> ou no <b>Microsoft Edge</b>.<br><br>' +
        'Outra opção, em qualquer navegador (inclusive o Brave): no Windows, clique no campo e aperte ' +
        '<b>Windows + H</b>, que abre o ditado do próprio Windows.';

    // grava pouco depois de cada trecho ditado (o mesmo salvamento de quando se sai do campo),
    // sem depender de clicar no microfone para parar nem de o cursor estar no campo
    function agendaSalvar(el) {
        clearTimeout(salvaTimer);
        salvaTimer = setTimeout(function () { $(el).triggerHandler('blur'); }, 1500);
    }

    function moderno() { return document.documentElement.classList.contains('prontuario-moderno'); }

    /* ---------- botões ---------- */
    function cria() {
        CAMPOS.forEach(function (sel) {
            var $c = $(sel);
            if (!$c.length || $c.data('ditado')) { return; }
            var $b = $('<button type="button" class="prm-mic prm-extra-moderno" tabindex="-1" title="Ditar por voz (clique para começar e para parar)">' +
                '<i class="fa fa-microphone"></i></button>');
            $c.data('ditado', $b).parent().append($b);
            $b.on('mousedown', function (e) { e.preventDefault(); })   // não tira o foco do campo
              .on('click', function () { alterna($c[0], $b); });
        });
        posiciona();
    }
    function posiciona() {
        CAMPOS.forEach(function (sel) {
            var $c = $(sel), $b = $c.data('ditado');
            if (!$b) { return; }
            var el = $c[0], $pai = $c.parent();
            if (!el.offsetParent) { if ($b.data('pos')) { $b.data('pos', '').hide(); } return; }
            if ($pai.css('position') === 'static') { $pai.css('position', 'relative'); }
            var p = $c.position();
            var alto = el.tagName === 'TEXTAREA' ? 8 : Math.max(2, (el.offsetHeight - 26) / 2);
            // só mexe no botão quando a posição muda (a cada 1,5 s; escrever sempre forçava o navegador a refazer a tela)
            var pos = Math.round(p.top + alto) + ',' + Math.round(p.left + el.offsetWidth - 34);
            if ($b.data('pos') !== pos || !$b.is(':visible')) { $b.data('pos', pos).css({ top: p.top + alto, left: p.left + el.offsetWidth - 34 }).show(); }
        });
    }

    /* ---------- texto ---------- */
    var COMANDOS = [
        [/\s*\bponto e v[íi]rgula\b/gi, ';'],
        [/\s*\b(ponto de )?interroga[çc][ãa]o\b/gi, '?'],
        [/\s*\b(ponto de )?exclama[çc][ãa]o\b/gi, '!'],
        [/\s*\bponto final\b/gi, '.'],
        [/\s*\bv[íi]rgula\b/gi, ','],
        [/\s*\bdois pontos\b/gi, ':'],
        [/\s*\bponto\b/gi, '.'],
        [/\s*\bnovo par[áa]grafo\b\s*/gi, '\n\n'],
        [/\s*\b(nova|pr[óo]xima) linha\b\s*/gi, '\n']
    ];
    function trata(t) {
        var s = ' ' + String(t || '').trim();
        COMANDOS.forEach(function (c) { s = s.replace(c[0], c[1]); });
        return s.replace(/^ /, '').replace(/ +([,.;:?!])/g, '$1');
    }
    function insere(el, falado) {
        var bruto = String(falado || '').trim();
        if (!bruto) { return; }
        if (/^parar ditado$/i.test(bruto)) { para(); return; }
        if (/^apagar (a )?[úu]ltima palavra$/i.test(bruto)) {
            var v0 = el.value, fim0 = el.selectionEnd != null ? el.selectionEnd : v0.length;
            var antes0 = v0.slice(0, fim0).replace(/\s*\S+\s*$/, '');
            el.value = antes0 + v0.slice(fim0);
            el.selectionStart = el.selectionEnd = antes0.length;
            $(el).trigger('input');
            agendaSalvar(el);
            return;
        }
        var txt = trata(bruto);
        var v = el.value || '';
        var ini = el.selectionStart != null ? el.selectionStart : v.length;
        var fim = el.selectionEnd != null ? el.selectionEnd : v.length;
        var antes = v.slice(0, ini), depois = v.slice(fim);
        if (el.tagName !== 'TEXTAREA') { txt = txt.replace(/\n+/g, ' '); }
        var comecaFrase = !antes.trim() || /[.!?\n]\s*$/.test(antes);
        if (comecaFrase) { txt = txt.replace(/^\s*([a-zà-ú])/i, function (m, l) { return l.toUpperCase(); }); }
        txt = txt.replace(/([.!?]\s+|\n)([a-zà-ú])/g, function (m, a, l) { return a + l.toUpperCase(); });
        if (antes && !/[\s\n]$/.test(antes) && !/^[,.;:?!\n]/.test(txt)) { txt = ' ' + txt; }
        el.value = antes + txt + depois;
        var pos = (antes + txt).length;
        try { el.selectionStart = el.selectionEnd = pos; } catch (e) { }
        if (el.tagName === 'TEXTAREA') { el.scrollTop = el.scrollHeight; }
        $(el).trigger('input');   // marca o campo como alterado (o salvamento automático de sempre)
        agendaSalvar(el);
    }

    /* ---------- reconhecimento ---------- */
    function balao(texto) {
        if (!$balao) { $balao = $('<div class="prm-mic-balao prm-extra-moderno"></div>').appendTo('body'); }
        if (!texto || !$botao) { $balao.hide(); return; }
        var o = $botao.offset();
        $balao.text(texto).css({ top: o.top - 34, left: Math.max(10, o.left - 220) }).show();
    }
    function para() {
        ativo = false;
        clearTimeout(avisoTimer); clearTimeout(salvaTimer);
        if (rec) { try { rec.stop(); } catch (e) { } }
        if ($botao) { $botao.removeClass('prm-mic-ativo'); }
        if (alvo) {
            $(alvo).removeClass('prm-ditando');
            $(alvo).triggerHandler('blur');   // salva como ao sair do campo
        }
        balao('');
        alvo = null; $botao = null;
    }
    function comeca(el, $b) {
        if (!Reconhecimento || ehBrave) {
            swal({ title: ehBrave ? 'O Brave não faz ditado' : 'Ditado por voz',
                html: (ehBrave ? 'O Brave não tem o serviço de reconhecimento de voz (o microfone funciona, mas o texto não chega).<br><br>'
                               : 'Este navegador não tem reconhecimento de voz.<br><br>') + MSG_OUTRO_NAVEGADOR,
                type: 'info' });
            return;
        }
        if (!rec) {
            rec = new Reconhecimento();
            rec.lang = 'pt-BR';
            rec.continuous = true;
            rec.interimResults = true;
            rec.onresult = function (ev) {
                ouviuAlgo = true; falhasRede = 0; clearTimeout(avisoTimer);
                var parcial = '';
                for (var i = ev.resultIndex; i < ev.results.length; i++) {
                    var r = ev.results[i];
                    if (r.isFinal) { if (alvo) { insere(alvo, r[0].transcript); } } else { parcial += r[0].transcript; }
                }
                balao(parcial ? '🎙 ' + parcial : '');
            };
            rec.onerror = function (ev) {
                if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
                    para();
                    swal('Microfone bloqueado', 'Permita o uso do microfone para este site (ícone do cadeado ao lado do endereço) e tente de novo.', 'warning');
                } else if (ev.error === 'audio-capture') {
                    para();
                    swal('Microfone não encontrado', 'Confira se há um microfone ligado a este computador.', 'warning');
                } else if (ev.error === 'network') {
                    // o Chrome solta "network" de passagem (escuta longa, pausa grande): recomeça sozinho;
                    // só avisa se falhar várias vezes seguidas sem ouvir nada no meio
                    falhasRede++;
                    if (falhasRede >= 4) {
                        para();
                        swal({ title: 'O texto falado não está chegando',
                            html: 'O navegador não conseguiu falar com o serviço de reconhecimento de voz. Se a internet está normal, ' +
                                'este navegador provavelmente não tem esse serviço (Brave, Opera e outros não têm), ' +
                                'ou a rede da clínica bloqueia o endereço www.google.com.<br><br>' + MSG_OUTRO_NAVEGADOR,
                            type: 'warning' });
                    } else {
                        balao('🎙 Reconectando o reconhecimento de voz…');
                    }
                }
            };
            rec.onend = function () {
                // o navegador encerra sozinho depois de um silêncio: continua enquanto o botão estiver ligado
                // (e começa aqui quando o clique veio antes de a escuta anterior terminar de fechar)
                reiniciar = false;
                if (ativo) {
                    // pequena pausa antes de recomeçar (recomeçar na hora pode falhar de novo)
                    setTimeout(function () {
                        if (!ativo) { return; }
                        try { rec.start(); } catch (e) { /* já recomeçou */ }
                    }, falhasRede ? 400 * falhasRede : 0);
                }
            };
        }
        alvo = el; $botao = $b; ativo = true; ouviuAlgo = false; falhasRede = 0;
        $b.addClass('prm-mic-ativo');
        $(el).addClass('prm-ditando');
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        try { rec.start(); } catch (e) {
            // a escuta anterior ainda está fechando: o onend começa a nova
            reiniciar = true;
            try { rec.abort(); } catch (e2) { }
        }
        balao('🎙 Pode falar…');
        clearTimeout(avisoTimer);
        avisoTimer = setTimeout(function () {
            if (ativo && !ouviuAlgo) { balao('🎙 Não estou ouvindo nada: confira o microfone ou fale mais perto'); }
        }, 7000);
    }
    function alterna(el, $b) {
        if (ativo && alvo === el) { para(); return; }
        if (ativo) { para(); }
        comeca(el, $b);
    }

    // atalho: Ctrl+Shift+Espaço liga/desliga o ditado no campo em que está o cursor
    $(document).on('keydown', function (e) {
        if (!(e.ctrlKey && e.shiftKey && (e.key === ' ' || e.code === 'Space')) || !moderno()) { return; }
        var el = document.activeElement, $b = el && $(el).data('ditado');
        if ($b) { e.preventDefault(); alterna(el, $b); }
    });
    // troca de aba, de visual ou de tamanho: reposiciona; sair do visual moderno desliga o ditado
    $(document).on('shown.bs.tab', function () { if (ativo) { para(); } setTimeout(posiciona, 50); });
    $(window).on('resize', posiciona);
    setInterval(function () {
        if (!moderno()) { if (ativo) { para(); } return; }   // no clássico os microfones nem aparecem
        if (!document.hidden) { posiciona(); }
    }, 1500);
    $(cria);

    window.InnoDitado = { para: para, trata: trata, insere: insere };
})();
