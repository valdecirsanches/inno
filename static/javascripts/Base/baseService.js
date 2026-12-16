
axios.defaults.xsrfHeaderName = "X-CSRFTOKEN";
axios.defaults.xsrfCookieName = "csrftoken";
const api = axios.create({
    baseURL: '/api',
});


function getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie != '') {
        let cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            let cookie = jQuery.trim(cookies[i]);
            // Does this cookie string begin with the name we want?
            if (cookie.substring(0, name.length + 1) == (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
}

let csrftoken = getCookie('csrftoken');

function csrfSafeMethod(method) {
    // these HTTP methods do not require CSRF protection
    return (/^(GET|HEAD|OPTIONS|TRACE)$/.test(method));
}

$.ajaxSetup({
    beforeSend: function(xhr, settings) {
        if (!csrfSafeMethod(settings.type) && !this.crossDomain) {
            // lido a cada envio: depois de entrar de novo (em outra aba) o token muda
            xhr.setRequestHeader("X-CSRFToken", getCookie('csrftoken') || csrftoken);
        }
    }
});

const myRequest = (path, params, method='post', notSubmit=false, target='_blank') => {
    const form = document.createElement("form");
    form.setAttribute("method", method);
    form.setAttribute("action", path);

    if (!csrfSafeMethod(method)){
        const csrftoken = getCookie('csrftoken');
        const hiddenField = document.createElement("input");
        hiddenField.setAttribute("type", "hidden");
        hiddenField.setAttribute("name", 'csrfmiddlewaretoken');
        hiddenField.setAttribute("value", csrftoken);
        form.appendChild(hiddenField);
    }

    for(const key in params) {
        if(params.hasOwnProperty(key)) {
            const hiddenField = document.createElement("input");
            hiddenField.setAttribute("type", "hidden");
            hiddenField.setAttribute("name", key);
            hiddenField.setAttribute("value", params[key]);

            form.appendChild(hiddenField);
         }
    }

    document.body.appendChild(form);
    if (notSubmit) {
        return $(form).serializeObject();
    }
    form.setAttribute("target", target);
    form.submit();
};

const post = myRequest;


function getUrlParameter(sParam) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get(sParam);
}


// Sessão expirada: o servidor responde 401 e a tela volta para o login,
// em vez de mostrar "erro inesperado" e não salvar nada.
function irParaLogin() {
    if (window.__indoParaLogin) { return; }
    window.__indoParaLogin = true;
    window.location.href = '/login/?next=' + encodeURIComponent(window.location.pathname + window.location.search);
}
// Com uma ficha alterada e não salva, a tela NÃO sai para o login (perderia o que foi
// digitado): avisa, abre o login em outra aba e o usuário volta e clica em Salvar.
function sessaoExpirada() {
    if (window.Fichas && Fichas.algumaSuja()) { avisoLoginOutraAba(); } else { irParaLogin(); }
}
function avisoLoginOutraAba() {
    if (window.__avisoLogin) { return; }
    window.__avisoLogin = true;
    swal({
        title: 'Sua sessão expirou',
        html: 'Os dados que você digitou <b>continuam nesta tela</b> e não foram perdidos.<br><br>' +
              'Clique no botão abaixo, entre de novo na aba que vai abrir e depois volte a esta aba e clique em <b>Salvar</b> outra vez.',
        type: 'warning',
        allowOutsideClick: false,
        confirmButtonText: 'Entrar de novo (abre outra aba)'
    }).then(function () {
        window.__avisoLogin = false;
        window.open('/login/?next=/', '_blank');
    }, function () { window.__avisoLogin = false; });
}
$(document).ajaxError(function (evento, xhr) {
    if (xhr && xhr.status === 401) { sessaoExpirada(); }
});
api.interceptors.response.use(null, function (erro) {
    if (erro && erro.response && erro.response.status === 401) { sessaoExpirada(); }
    return Promise.reject(erro);
});

/*
 * Fichas com alterações não salvas (cadastro de paciente na tela de pacientes, na agenda
 * e no atendimento). Cada ficha:
 *  - fica "suja" quando o usuário digita ou escolhe algo nela (só ações do usuário, não o
 *    preenchimento feito pelo sistema);
 *  - pede confirmação antes de ser trocada por outra ficha ou de a página ser fechada;
 *  - com a opção rascunho, guarda o que foi digitado neste navegador enquanto não é salvo,
 *    para recuperar se a página fechar, recarregar ou a sessão cair.
 */
var Fichas = (function () {
    var fichas = {};
    var DIAS_RASCUNHO = 7;

    function campos(f) { return f.seletor.split(',').map(function (x) { return $.trim(x); }); }
    function $forms(f) { return $(campos(f).join(',')); }

    function serializa(f) {
        var lista = [], rotulos = {};
        $forms(f).find(':input[name]').each(function () {
            if (this.disabled || this.type === 'button' || this.type === 'submit') { return; }
            if ((this.type === 'checkbox' || this.type === 'radio') && !this.checked) { return; }
            var v = $(this).val();
            if (v === null || v === undefined) { v = ''; }
            if ($.isArray(v)) { v.forEach(function (x) { lista.push([this.name, x]); }, this); }
            else { lista.push([this.name, v]); }
            var sz = this.selectize;
            if (sz && v !== '' && sz.options[v]) { rotulos[this.name] = sz.options[v]; }
        });
        return { campos: lista, rotulos: rotulos };
    }

    function chave(nome) { return 'inno_rascunho_' + nome; }
    function guardaRascunho(nome) {
        var f = fichas[nome];
        if (!f || !f.rascunho || !f.suja) { return; }
        try {
            var dados = serializa(f);
            localStorage.setItem(chave(nome), JSON.stringify({
                quando: Date.now(), id: f.id ? String(f.id() || '0') : '0',
                nome: f.titulo ? (f.titulo() || '') : '', ficha: dados
            }));
        } catch (e) { /* navegador sem localStorage: segue sem rascunho */ }
    }
    function apagaRascunho(nome) { try { localStorage.removeItem(chave(nome)); } catch (e) { } }
    function leRascunho(nome) {
        try {
            var r = JSON.parse(localStorage.getItem(chave(nome)) || 'null');
            if (!r || !r.ficha || (Date.now() - r.quando) > DIAS_RASCUNHO * 864e5) { apagaRascunho(nome); return null; }
            return r;
        } catch (e) { return null; }
    }

    function sujou(nome) {
        var f = fichas[nome];
        if (!f) { return; }
        f.suja = true;
        clearTimeout(f.timer);
        f.timer = setTimeout(function () { guardaRascunho(nome); }, 600);
    }

    window.addEventListener('beforeunload', function (e) {
        var alguma = false;
        for (var n in fichas) { if (fichas[n].suja) { guardaRascunho(n); alguma = true; } }
        if (alguma && !window.__indoParaLogin) { e.preventDefault(); e.returnValue = ''; return ''; }
    });

    return {
        /** opcoes: { rascunho: true, id: fn, titulo: fn } */
        registra: function (nome, seletor, opcoes) {
            var f = fichas[nome] = $.extend({ seletor: seletor, suja: false }, opcoes || {});
            var alvo = campos(f).map(function (x) { return x + ' :input'; }).join(',');
            $(document).on('input change', alvo, function (e) {
                // só o que o usuário faz: o preenchimento pelo sistema não suja a ficha
                if (e.originalEvent && e.originalEvent.isTrusted !== false) { sujou(nome); }
            });
            var opcoesSel = campos(f).map(function (x) { return x + ' .selectize-dropdown .option'; }).join(',');
            $(document).on('mousedown', opcoesSel, function () { setTimeout(function () { sujou(nome); }, 0); });
        },
        serializa: function (nome) { return serializa(fichas[nome]); },
        suja: function (nome) { return !!(fichas[nome] && fichas[nome].suja); },
        algumaSuja: function () { for (var n in fichas) { if (fichas[n].suja) { return true; } } return false; },
        /** a ficha passou a mostrar o que está gravado (carregou ou é nova) */
        limpa: function (nome) { var f = fichas[nome]; if (f) { f.suja = false; clearTimeout(f.timer); } },
        /** salvou, ou o usuário descartou: some também o rascunho */
        descarta: function (nome) { this.limpa(nome); apagaRascunho(nome); },
        marcaSuja: function (nome) { sujou(nome); },
        /** pergunta antes de trocar uma ficha alterada; segue() roda se puder trocar */
        confirma: function (nome, segue, cancela) {
            if (!this.suja(nome)) { segue(); return; }
            var self = this;
            swal({
                title: 'Alterações não salvas',
                html: 'A ficha de <b>' + $('<div>').text((fichas[nome].titulo && fichas[nome].titulo()) || 'paciente').html() +
                      '</b> tem alterações que ainda não foram salvas.<br>Deseja descartá-las?',
                type: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Descartar alterações',
                cancelButtonText: 'Voltar para a ficha',
                confirmButtonColor: '#ed5565'
            }).then(function () { self.descarta(nome); segue(); },
                    function () { if (cancela) { cancela(); } });
        },
        /** preenche a ficha com um rascunho (campos e rótulos dos selectize) */
        preenche: function (nome, rascunho, ignora) {
            var f = fichas[nome], $f = $forms(f), pular = ignora || [];
            var vistos = {};
            rascunho.ficha.campos.forEach(function (par) {
                var n = par[0], v = par[1];
                if (pular.indexOf(n) >= 0) { return; }
                var $c = $f.find(':input[name="' + n + '"]');
                if (!$c.length) { return; }
                var el = $c[0];
                if (el.selectize) {
                    var rot = rascunho.ficha.rotulos[n];
                    if (rot) { el.selectize.addOption(rot); }
                    el.selectize.setValue(v);
                } else if (el.type === 'checkbox' || el.type === 'radio') {
                    $c.filter(function () { return this.value === v; }).prop('checked', true);
                } else { $c.val(v); }
                vistos[n] = true;
            });
            $f.find(':input[type=checkbox][name]').each(function () { if (!vistos[this.name] && pular.indexOf(this.name) < 0) { this.checked = false; } });
            // segunda passada nos selectize: escolher um (ex.: convênio) pode limpar outro que
            // depende dele (o plano); o que já está certo não muda e não dispara nada
            rascunho.ficha.campos.forEach(function (par) {
                var el = $f.find(':input[name="' + par[0] + '"]')[0];
                if (!el || !el.selectize || pular.indexOf(par[0]) >= 0 || String(el.selectize.getValue()) === String(par[1])) { return; }
                var rot = rascunho.ficha.rotulos[par[0]];
                if (rot) { el.selectize.addOption(rot); }
                el.selectize.setValue(par[1]);
            });
            sujou(nome);
        },
        /**
         * Há rascunho desta ficha? Oferece recuperar. restaura(rascunho) abre a ficha certa e
         * preenche; nao() roda se não houver rascunho ou o usuário descartar. Devolve se havia.
         */
        ofereceRascunho: function (nome, restaura, nao) {
            var r = leRascunho(nome), self = this;
            if (!r) { if (nao) { nao(); } return false; }
            var d = new Date(r.quando);
            var quando = ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' às ' +
                         ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
            var quem = r.nome ? '<b>' + $('<div>').text(r.nome).html() + '</b>' : 'um paciente';
            swal({
                title: 'Cadastro não salvo',
                html: 'Há um cadastro de ' + quem + (r.id && r.id !== '0' ? '' : ' (paciente novo)') +
                      ' digitado em ' + quando + ' que não chegou a ser salvo.<br>Deseja recuperá-lo?',
                type: 'question',
                showCancelButton: true,
                allowOutsideClick: false,
                confirmButtonText: 'Recuperar',
                cancelButtonText: 'Descartar'
            }).then(function () { restaura(r); },
                    function () { self.descarta(nome); if (nao) { nao(); } });
            return true;
        }
    };
})();
window.Fichas = Fichas;

// Põe num selectize o valor que veio do servidor. Sem valor (o servidor manda 'None' para
// convênio, plano ou médico vazios), LIMPA o campo: antes o 'None' virava uma opção
// inválida (o Salvar dava erro no plano) ou nada mudava e ficava o valor do paciente
// aberto antes (o Salvar gravava o convênio/médico de outro paciente).
function poeSelectize(sz, valor, rotulo) {
    if (!sz) { return; }
    if (valor === null || valor === undefined || valor === '' || valor === 'None') { sz.clear(); return; }
    if (rotulo !== undefined && rotulo !== null && rotulo !== '') { sz.addOption({ id: valor, descricao: rotulo }); }
    sz.setValue(valor);
}


// Erro de validação ao salvar uma ficha: marca os campos em vermelho, abre a aba onde está
// o primeiro deles e diz QUAIS são (antes só dizia "verifique os campos em vermelho", e o
// campo podia estar numa aba escondida: o usuário não via o problema).
// O servidor não deixa o nome de um paciente cadastrado virar o de outra pessoa sem confirmação
// (2.7.32): pergunta, com "Não salvar" como padrão. grava() salva de novo com confirma_nome=1.
function confirmaTrocaNome(t, grava) {
    var e = function (x) { return $('<div>').text(x || '').html(); };
    swal({
        title: 'Este prontuário é de outra pessoa?',
        html: 'O prontuário <b>' + e(t.codigo) + '</b> é de <b>' + e(t.de) + '</b>.<br>' +
              'Você digitou o nome <b>' + e(t.para) + '</b>.<br><br>' +
              'Se <b>' + e(t.para) + '</b> é outro paciente, <b>não salve aqui</b>: clique em ' +
              '<b>Novo prontuário</b> e cadastre como paciente novo. Salvar aqui troca a pessoa deste ' +
              'prontuário, e <b>' + e(t.de) + '</b> some do cadastro.<br><br>Nada foi gravado ainda.',
        type: 'warning',
        showCancelButton: true,
        focusCancel: true,
        confirmButtonText: 'É a mesma pessoa: corrigir o nome',
        cancelButtonText: 'Não salvar',
        confirmButtonColor: '#ed5565'
    }).then(function () { grava(); }, function () {
        toastr.warning('Nada foi gravado. Para um paciente novo, use "Novo prontuário".', 'Ficha não salva');
    });
}

function mostraErrosFicha(erros, $onde) {
    var $ctx = $onde && $onde.length ? $onde : $(document);
    $ctx.find('.form-group').removeClass('has-error');
    var nomes = [], primeiro = null;
    (erros || []).forEach(function (campo) {
        var $div = $ctx.find('#id_' + campo + '_div');
        $div.addClass('has-error');
        var rot = $.trim($ctx.find('label[for="id_' + campo + '"]').first().text()) || campo;
        nomes.push(rot);
        if (!primeiro && $div.length) { primeiro = $div; }
    });
    if (primeiro) {
        var $aba = primeiro.closest('.tab-pane');
        if ($aba.length && !$aba.hasClass('active')) { $('a[data-toggle="tab"][href="#' + $aba.attr('id') + '"]').tab('show'); }
        var $campo = primeiro.find(':input:visible').first();
        if ($campo.length) { setTimeout(function () { $campo.focus(); }, 300); }
    }
    swal({
        title: 'Dados NÃO salvos',
        html: 'Corrija ' + (nomes.length > 1 ? 'os campos' : 'o campo') + ' assinalado' + (nomes.length > 1 ? 's' : '') +
              ' em vermelho e clique em Salvar de novo:<br><br><b>' +
              nomes.map(function (n) { return $('<div>').text(n).html(); }).join('<br>') + '</b>',
        type: 'error'
    });
}
