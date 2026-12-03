/*
 * Prontuário: o usuário escolhe o visual clássico (padrão) ou o moderno. Só o visual muda
 * (prontuario-moderno.css); aqui fica apenas o botãozinho de troca no canto do cabeçalho,
 * em posição absoluta para não empurrar nada. A escolha fica no usuário (servidor).
 */
(function () {
    'use strict';
    var $cab = $('.page-heading').first();
    if (!$cab.length) { return; }
    $cab.addClass('prm-troca-caixa').append(
        '<a class="prm-troca prm-extra-classico" title="Mesmas telas, com visual novo"><i class="fa fa-magic"></i> Visual moderno</a>' +
        '<a class="prm-troca prm-extra-moderno" title="Voltar ao visual de sempre"><i class="fa fa-columns"></i> Visual clássico</a>');
    $(document).on('click', '.prm-troca', function (e) {
        e.preventDefault();
        var nova = document.documentElement.classList.contains('prontuario-moderno') ? 'classica' : 'moderna';
        document.documentElement.classList.toggle('prontuario-moderno', nova === 'moderna');
        $.ajax({ url: '/inno/preferencias/', method: 'POST', data: { chave: 'tela_prontuario', valor: nova } });
        if (window.__innoPref) { window.__innoPref.tela_prontuario = nova; }
    });
})();
