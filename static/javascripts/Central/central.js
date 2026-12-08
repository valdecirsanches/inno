/* Central do Dia (/central/): painel ao vivo, só de leitura. Atualiza a cada 30 s; os
   cronômetros da sala de espera andam a cada segundo. */
(function () {
    'use strict';

    var dados = null, filtroLinha = 'todos', difServidor = 0, anterior = {}, carregando = false;
    var ehMedico = $('#cenPage').data('medico') === 'sim';
    var CORES = ['#1ab394', '#1c84c6', '#6f42c1', '#d6336c', '#f8ac59', '#23c6c8', '#ed5565', '#2f4050', '#8e44ad', '#16a085'];
    var DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    var DIAS_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

    function esc(s) { return $('<div>').text(s === null || s === undefined ? '' : String(s)).html(); }
    function ehDoMedico(c) { return !!(dados && dados.medico && String(c.medico.id) === String(dados.medico)); }
    function iniciais(nome) {
        var p = String(nome || '?').trim().split(/\s+/).filter(function (x) { return x.length > 2 || /^[A-ZÁÉÍÓÚ]/i.test(x); });
        return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
    }
    function cor(id) { return CORES[Math.abs(parseInt(id, 10) || 0) % CORES.length]; }
    function primeiroNome(n) { var p = String(n || '').trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : p[0]; }

    function agoraServidor() { return new Date(Date.now() + difServidor); }
    function minutosDesde(hhmmss) {
        if (!hhmmss) { return null; }
        var p = hhmmss.split(':'), a = agoraServidor();
        var ini = new Date(a.getFullYear(), a.getMonth(), a.getDate(), +p[0], +p[1], +(p[2] || 0));
        return (a - ini) / 60000;
    }
    function cronometro(min) {
        if (min === null || min < 0) { return '--:--'; }
        var s = Math.floor(min * 60), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
        return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + ss).slice(-2);
    }
    function duracao(min) {
        if (min === null || min === undefined) { return '–'; }
        min = Math.round(min);
        return min >= 60 ? Math.floor(min / 60) + 'h' + ('0' + (min % 60)).slice(-2) : min + ' min';
    }
    function minutosHora(hhmm) { var p = String(hhmm || '').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
    function agoraMin() { var a = agoraServidor(); return a.getHours() * 60 + a.getMinutes(); }

    /* ------------------------------------------------------------ cabeçalho */
    function relogio() {
        var a = agoraServidor();
        $('#cenRelogio').text(('0' + a.getHours()).slice(-2) + ':' + ('0' + a.getMinutes()).slice(-2));
        var h = a.getHours();
        $('#cenSaudacao').text(h < 12 ? 'Bom dia' : (h < 18 ? 'Boa tarde' : 'Boa noite'));
        $('#cenDataExtenso').text(DIAS_LONGOS[a.getDay()] + ', ' + a.getDate() + ' de ' + MESES[a.getMonth()] + ' de ' + a.getFullYear());
    }

    /* ------------------------------------------------------------ números */
    function poeNumero(id, valor, html) {
        var $n = $('#' + id);
        var txt = html !== undefined ? html : String(valor);
        if (anterior[id] !== undefined && anterior[id] !== txt) {
            var $k = $n.closest('.cen-kpi').removeClass('cen-mudou');
            setTimeout(function () { $k.addClass('cen-mudou'); }, 10);
        }
        anterior[id] = txt;
        $n.html(txt);
    }
    function numeros(r) {
        poeNumero('kTotal', r.total);
        poeNumero('kAguardando', r.aguardando);
        poeNumero('kAtendimento', r.atendimento);
        poeNumero('kAtendidos', r.atendidos);
        poeNumero('kFaltas', r.faltas);
        poeNumero('kEspera', null, r.esperaMedia === null ? '–' : r.esperaMedia + '<small>min</small>');
        poeNumero('kConfirmados', null, r.confirmados + '<small>/ ' + r.total + '</small>');
        var feitos = r.atendidos + r.faltas;
        $('#kProgresso').css('width', (r.total ? Math.round(100 * feitos / r.total) : 0) + '%');
    }

    /* ------------------------------------------------------------ sala de espera */
    function salaDeEspera() {
        var lista = dados.consultas.filter(function (c) { return c.status === 'AGUARDANDO' || c.status === 'ATENDIMENTO'; });
        lista.sort(function (x, y) {
            if (x.status !== y.status) { return x.status === 'ATENDIMENTO' ? -1 : 1; }
            return (x.chegada || '99') < (y.chegada || '99') ? -1 : 1;
        });
        if (!lista.length) {
            $('#cenEspera').html('<div class="cen-vazio"><i class="fa fa-coffee"></i>Ninguém aguardando agora.</div>');
            return;
        }
        $('#cenEspera').html(lista.map(function (c) {
            var atend = c.status === 'ATENDIMENTO';
            var info = atend ? 'em atendimento · ' + esc(primeiroNome(c.medico.nome))
                             : 'chegou ' + esc((c.chegada || '').slice(0, 5)) + ' · marcado ' + esc(c.hora) + ' · ' + esc(primeiroNome(c.medico.nome));
            return '<div class="cen-pessoa' + (atend ? ' cen-p-atend' : '') + '" data-consulta="' + c.id + '" data-paciente="' + c.paciente.id + '"' +
                   ' data-medico="' + (c.medico.id || 0) + '" data-data="' + esc(dados.hoje) + '"' +
                   ' data-desde="' + esc(atend ? c.inicio : c.chegada) + '" title="' + (ehDoMedico(c) ? 'Abrir o prontuário (atendimento)' : 'Abrir na agenda') + '">' +
                   '<div class="cen-cronometro">--:--</div>' +
                   '<a class="cen-pessoa-resumo" title="Resumo do paciente"><i class="fa fa-id-card-o"></i></a>' +
                   '<div class="cen-pessoa-nome">' + esc(c.paciente.nome) + (c.paciente.aniversario ? ' 🎂' : '') + '</div>' +
                   '<div class="cen-pessoa-info">' + info + '</div>' +
                   '<div class="cen-pessoa-info">' + esc(c.convenio) + (c.paciente.idade !== null ? ' · ' + c.paciente.idade + ' anos' : '') +
                   (c.tipo === 'encaixe' ? '<span class="cen-etiqueta cen-e-encaixe">encaixe</span>' : '') +
                   (c.tipo === 'balcão' ? '<span class="cen-etiqueta cen-e-balcao">balcão</span>' : '') + '</div>' +
                   '</div>';
        }).join(''));
        cronometros();
    }
    function cronometros() {
        $('#cenEspera .cen-pessoa').each(function () {
            var $p = $(this), min = minutosDesde($p.data('desde') || '');
            $p.find('.cen-cronometro').text(cronometro(min));
            if (!$p.hasClass('cen-p-atend')) {
                $p.toggleClass('cen-p-amarelo', min !== null && min >= 15 && min < 30).toggleClass('cen-p-vermelho', min !== null && min >= 30);
            }
        });
    }

    /* ------------------------------------------------------------ linha do dia */
    var ROTULO = { AGENDADO: 'agendado', AGUARDANDO: 'aguardando', ATENDIMENTO: 'em atendimento', ATENDIDO: 'atendido', FALTOU: 'faltou' };
    function linhaDoDia() {
        var agora = agoraMin(), marcou = false;
        var lista = dados.consultas.filter(function (c) {
            if (filtroLinha === 'todos') { return true; }
            if (filtroLinha === 'proximos') { return (c.status === 'AGENDADO' || c.status === 'AGUARDANDO') && minutosHora(c.hora) >= agora - 15; }
            return c.status === filtroLinha;
        });
        if (!lista.length) {
            $('#cenLinha').html('<div class="cen-vazio"><i class="fa fa-calendar-o"></i>Nenhuma consulta aqui.</div>');
            return;
        }
        var html = '';
        lista.forEach(function (c) {
            var min = minutosHora(c.hora);
            if (!marcou && filtroLinha === 'todos' && min > agora) {
                html += '<div class="cen-agora-marca"><span>agora</span></div>';
                marcou = true;
            }
            var conf = c.confirmacao === 1 ? '<i class="fa fa-check-circle cen-conf-1" title="Confirmou pelo WhatsApp"></i>'
                     : c.confirmacao === 2 ? '<i class="fa fa-times-circle cen-conf-2" title="Cancelou pelo WhatsApp"></i>'
                     : '<i class="fa fa-circle-o cen-conf-0" title="Sem confirmação"></i>';
            var sub = [primeiroNome(c.medico.nome), c.convenio, c.procedimento].filter(Boolean).map(esc).join(' · ');
            if (c.paciente.idade !== null) { sub = c.paciente.idade + ' anos · ' + sub; }
            html += '<div class="cen-item' + (min < agora - 30 ? ' cen-passado' : '') + '" data-consulta="' + c.id + '" data-paciente="' + c.paciente.id + '">' +
                '<div class="cen-item-hora">' + esc(c.hora) + '</div>' +
                '<div class="cen-avatar" style="background:' + cor(c.paciente.id) + '">' + esc(iniciais(c.paciente.nome)) + '</div>' +
                '<div class="cen-item-corpo"><div class="cen-item-nome">' + esc(c.paciente.nome) +
                (c.paciente.aniversario ? '<span class="cen-etiqueta cen-e-niver">🎂 aniversário</span>' : '') +
                (c.tipo === 'encaixe' ? '<span class="cen-etiqueta cen-e-encaixe">encaixe</span>' : '') +
                (c.tipo === 'balcão' ? '<span class="cen-etiqueta cen-e-balcao">balcão</span>' : '') +
                '</div><div class="cen-item-sub">' + sub + '</div></div>' +
                '<div class="cen-conf">' + conf + '</div>' +
                '<div class="cen-status cen-s-' + esc(c.status) + '">' + esc(ROTULO[c.status] || c.status.toLowerCase()) + '</div>' +
                '</div>';
        });
        $('#cenLinha').html(html);
    }

    /* ------------------------------------------------------------ alertas */
    function alertas() {
        var l = [], r = dados.resumo, niver = {};
        dados.consultas.forEach(function (c) {
            if (c.status === 'AGUARDANDO') {
                var m = minutosDesde(c.chegada);
                if (m !== null && m >= 30) { l.push(['vermelho', 'fa-clock-o', '<b>' + esc(primeiroNome(c.paciente.nome)) + '</b> espera há <b>' + Math.floor(m) + ' min</b> (' + esc(primeiroNome(c.medico.nome)) + ').', m]); }
            }
            if (c.status === 'ATENDIMENTO') {
                var d = minutosDesde(c.inicio);
                if (d !== null && d >= 60) { l.push(['amarelo', 'fa-stethoscope', 'Atendimento de <b>' + esc(primeiroNome(c.paciente.nome)) + '</b> já dura ' + duracao(d) + '.', d / 2]); }
            }
            if (c.paciente.aniversario && c.status !== 'FALTOU' && !niver[c.paciente.id]) {
                niver[c.paciente.id] = true;
                l.push(['rosa', 'fa-birthday-cake', 'Hoje é aniversário de <b>' + esc(primeiroNome(c.paciente.nome)) + '</b>' +
                    (c.paciente.idade !== null ? ' (' + c.paciente.idade + ' anos)' : '') + ', consulta às ' + esc(c.hora) + '. Dê os parabéns!', 5]);
            }
            if (c.confirmacao === 2 && c.status === 'AGENDADO') {
                l.push(['amarelo', 'fa-whatsapp', '<b>' + esc(primeiroNome(c.paciente.nome)) + '</b> cancelou pelo WhatsApp (' + esc(c.hora) + '): horário pode ser liberado.', 20]);
            }
            if (c.status === 'AGENDADO' && minutosHora(c.hora) < agoraMin() - 20) {
                l.push(['azul', 'fa-question-circle', '<b>' + esc(primeiroNome(c.paciente.nome)) + '</b> (' + esc(c.hora) + ') ainda não chegou.', 10]);
            }
        });
        dados.medicos.forEach(function (m) {
            if (m.atrasoMedio !== null && m.atrasoMedio >= 20) {
                l.push(['amarelo', 'fa-user-md', '<b>' + esc(m.nome) + '</b> está em média <b>' + m.atrasoMedio + ' min</b> atrasado hoje.', 15]);
            }
        });
        if (r.amanhaPendentes) {
            l.push(['azul', 'fa-calendar', '<b>' + r.amanhaPendentes + '</b> de ' + r.amanhaTotal + ' paciente(s) de amanhã ainda sem confirmação.', 8]);
        }
        l.sort(function (x, y) { return y[3] - x[3]; });
        if (!l.length) {
            $('#cenAlertas').html('<div class="cen-alerta cen-a-verde"><i class="fa fa-check-circle"></i><span>Tudo em dia por aqui. Nenhum alerta agora.</span></div>');
            return;
        }
        $('#cenAlertas').html(l.slice(0, 12).map(function (a) {
            return '<div class="cen-alerta cen-a-' + a[0] + '"><i class="fa ' + a[1] + '"></i><span>' + a[2] + '</span></div>';
        }).join(''));
    }

    /* ------------------------------------------------------------ médicos */
    function medicos() {
        if (!dados.medicos.length) { $('#cenMedicos').html('<div class="cen-vazio">Sem agenda hoje.</div>'); return; }
        $('#cenMedicos').html(dados.medicos.map(function (m) {
            var p = function (n) { return m.total ? (100 * n / m.total) + '%' : '0'; };
            var atend = m.emAtendimento ? 1 : 0;
            var info = [];
            if (m.emAtendimento) { info.push('<i class="fa fa-circle" style="color:#1c84c6;font-size:9px"></i> atendendo <b>' + esc(primeiroNome(m.emAtendimento.paciente)) + '</b>'); }
            else if (m.proximo) { info.push('próximo: <b>' + esc(primeiroNome(m.proximo.paciente)) + '</b> ' + esc(m.proximo.hora)); }
            if (m.duracaoMedia !== null) { info.push('consulta média ' + duracao(m.duracaoMedia)); }
            if (m.atrasoMedio !== null) { info.push(m.atrasoMedio > 0 ? 'atraso ' + duracao(m.atrasoMedio) : 'no horário'); }
            return '<div class="cen-medico">' +
                '<div class="cen-medico-topo"><div class="cen-medico-nome">' + esc(m.nome) + '</div>' +
                '<div class="cen-medico-cont">' + m.atendidos + '/' + m.total + (m.aguardando ? ' · ' + m.aguardando + ' na espera' : '') + '</div></div>' +
                '<div class="cen-medico-barra">' +
                '<span class="cen-mb-atendido" style="width:' + p(m.atendidos) + '"></span>' +
                '<span class="cen-mb-atend" style="width:' + p(atend) + '"></span>' +
                '<span class="cen-mb-aguard" style="width:' + p(m.aguardando) + '"></span>' +
                '<span class="cen-mb-falta" style="width:' + p(m.faltas) + '"></span></div>' +
                '<div class="cen-medico-info">' + (info.join(' · ') || '&nbsp;') + '</div></div>';
        }).join(''));
    }

    /* ------------------------------------------------------------ semana */
    function semana() {
        var max = Math.max.apply(null, dados.semana.map(function (d) { return d.total; }).concat([1]));
        $('#cenSemana').html(dados.semana.map(function (d) {
            var dt = new Date(d.data + 'T12:00:00'), resto = Math.max(0, d.total - d.atendidos - d.faltas);
            var h = function (n) { return (100 * n / max) + '%'; };
            var titulo = d.data.split('-').reverse().join('/') + ': ' + d.total + ' consultas, ' + d.atendidos + ' atendidas, ' + d.faltas + ' faltas';
            return '<div class="cen-dia' + (d.data === dados.hoje ? ' cen-hoje' : '') + '" title="' + esc(titulo) + '">' +
                '<div class="cen-dia-barras"><span class="cen-db-resto" style="height:' + h(resto) + '"></span>' +
                '<span class="cen-db-falta" style="height:' + h(d.faltas) + '"></span>' +
                '<span class="cen-db-atend" style="height:' + h(d.atendidos) + '"></span></div>' +
                '<div class="cen-dia-rot">' + (d.data === dados.hoje ? 'Hoje' : DIAS[dt.getDay()]) + '</div></div>';
        }).join(''));
        if (!$('.cen-semana-leg').length) {
            $('#cenSemana').after('<div class="cen-semana-leg"><i style="background:#1ab394"></i>atendidos<i style="background:#f6a4ad"></i>faltas<i style="background:#e3e8ee"></i>outros</div>');
        }
    }

    /* ------------------------------------------------------------ amanhã */
    function pendentes() {
        $('#cenPendN').text(dados.pendentes.length);
        if (!dados.pendentes.length) {
            $('#cenPendentes').html('<div class="cen-vazio"><i class="fa fa-thumbs-o-up"></i>' +
                (dados.resumo.amanhaTotal ? 'Todos os pacientes de amanhã já responderam.' : 'Nenhuma consulta marcada para amanhã.') + '</div>');
            return;
        }
        $('#cenPendentes').html(dados.pendentes.map(function (p) {
            return '<div class="cen-pend" data-consulta="' + p.id + '" data-medico="' + (p.medicoId || 0) + '" data-data="' + esc(dados.amanha) + '">' +
                '<div class="cen-pend-hora">' + esc(p.hora) + '</div>' +
                '<div class="cen-pend-nome" title="Abrir na agenda de amanhã">' + esc(p.paciente) + '<small>' + esc(p.medico) + (p.celular ? ' · ' + esc(p.celular) : '') + '</small></div>' +
                '<a class="cen-zap" title="Enviar pedido de confirmação pelo WhatsApp"><i class="fa fa-whatsapp"></i></a>' +
                '</div>';
        }).join(''));
    }

    /* ------------------------------------------------------------ filtro de médicos (recepção) */
    function filtroMedicos() {
        var $s = $('#cenMedico');
        if (!$s.length) { return; }
        dados.medicos.forEach(function (m) {
            if (m.id && !$s.find('option[value="' + m.id + '"]').length) { $s.append($('<option>').val(m.id).text(m.nome)); }
        });
    }

    /* ------------------------------------------------------------ carga */
    function carrega() {
        if (carregando) { return; }
        carregando = true;
        var med = $('#cenMedico').val() || 0;
        $.ajax({ url: '/central/dados/', data: { medico: med, _: Date.now() }, method: 'GET' })
            .done(function (d) {
                dados = d;
                var srv = new Date(d.agora.replace(' ', 'T'));
                if (!isNaN(srv)) { difServidor = srv - new Date(); }
                relogio();
                numeros(d.resumo);
                salaDeEspera();
                linhaDoDia();
                alertas();
                medicos();
                semana();
                pendentes();
                filtroMedicos();
                var a = agoraServidor();
                $('#cenAtualizado').text('· atualizado às ' + ('0' + a.getHours()).slice(-2) + ':' + ('0' + a.getMinutes()).slice(-2) + ':' + ('0' + a.getSeconds()).slice(-2));
            })
            .always(function () { carregando = false; });
    }

    /* ------------------------------------------------------------ resumo do paciente */
    function abreResumo(idPaciente, idConsulta) {
        $('#cenResumo').html('<div class="cen-vazio"><i class="fa fa-spinner fa-spin"></i>Carregando…</div>');
        $('#cenModalPaciente').modal('show');
        $.ajax({ url: '/central/paciente/', data: { id: idPaciente }, method: 'GET' }).done(function (r) {
            var p = r.paciente, h = r.historico, c = r.clinico;
            var linhaC = function (x) {
                var acoes = '';
                if (x.data >= dados.hoje) {
                    acoes = '<span class="cen-r-li-acoes"><a href="' + urlAgenda(x.data, x.medicoId, x.id) + '" title="Ver na agenda"><i class="fa fa-calendar"></i></a>' +
                        (x.status === 'AGENDADO' || !x.status ? '<a class="cen-r-whats" data-consulta="' + x.id + '" title="Pedir confirmação pelo WhatsApp"><i class="fa fa-whatsapp"></i></a>' : '') + '</span>';
                }
                return '<li><b>' + esc(x.data.split('-').reverse().join('/')) + '</b><span>' + esc(x.hora) + ' · ' + esc(x.medico) + ' · ' + esc((x.status || '').toLowerCase()) +
                    (x.confirmacao === 1 ? ' · <i class="fa fa-check-circle cen-conf-1"></i> confirmou' : '') + '</span>' + acoes + '</li>';
            };
            var html = '<div class="cen-r-topo">' +
                '<div class="cen-avatar" style="background:' + cor(p.id) + '">' + esc(iniciais(p.nome)) + '</div>' +
                '<div><div class="cen-r-nome">' + esc(p.nome) + (p.aniversario ? ' 🎂' : '') + '</div>' +
                '<div class="cen-r-sub">Prontuário ' + esc(p.codigo) + (p.idade !== null ? ' · ' + p.idade + ' anos' : '') +
                (p.sexo ? ' · ' + (p.sexo === 'F' ? 'feminino' : p.sexo === 'M' ? 'masculino' : esc(p.sexo)) : '') +
                ' · ' + esc(p.convenio) + (p.plano ? ' ' + esc(p.plano) : '') + '</div></div>' +
                '<button type="button" class="cen-r-fecha" data-dismiss="modal">&times;</button></div>' +
                '<div class="cen-r-corpo">' +
                '<div class="cen-r-numeros">' +
                '<div class="cen-r-num"><b>' + h.atendidas + '</b><span>consultas atendidas</span></div>' +
                '<div class="cen-r-num"><b>' + h.faltas + '</b><span>faltas</span></div>' +
                '<div class="cen-r-num"><b>' + (h.primeira ? esc(h.primeira.data.slice(0, 4)) : '–') + '</b><span>paciente desde</span></div>' +
                '<div class="cen-r-num"><b>' + (h.ultima ? esc(h.ultima.data.split('-').reverse().join('/')) : '–') + '</b><span>última consulta</span></div>' +
                '</div>';
            if (c) {
                if (c.queixa && c.queixa.texto) {
                    html += '<div class="cen-r-secao"><h4>Última queixa principal</h4><div class="cen-r-caixa cen-r-azul">' + esc(c.queixa.texto) +
                        '<small>' + esc(c.queixa.data.split('-').reverse().join('/')) + ' · ' + esc(c.queixa.medico) + '</small></div></div>';
                }
                if (c.hipotese && c.hipotese.texto) {
                    html += '<div class="cen-r-secao"><h4>Última hipótese diagnóstica</h4><div class="cen-r-caixa">' + esc(c.hipotese.texto) +
                        '<small>' + esc(c.hipotese.data.split('-').reverse().join('/')) + ' · ' + esc(c.hipotese.medico) + '</small></div></div>';
                }
                if (c.prescricoes.length) {
                    html += '<div class="cen-r-secao"><h4>Prescrições recentes</h4>' + c.prescricoes.map(function (x) {
                        return '<div class="cen-r-caixa cen-r-roxo">' + esc(x.texto || '(sem texto)') + '<small>' + esc(x.data.split('-').reverse().join('/')) +
                            ' · ' + esc(x.medico) + (x.controlada ? ' · <b>controle especial</b>' : '') + '</small></div>';
                    }).join('') + '</div>';
                }
                if (!(c.queixa && c.queixa.texto) && !(c.hipotese && c.hipotese.texto) && !c.prescricoes.length) {
                    html += '<div class="cen-r-secao"><div class="cen-r-caixa">Primeira vez: ainda não há registros clínicos deste paciente.</div></div>';
                }
            }
            html += '<div class="cen-r-secao"><h4>Contato</h4><div class="cen-r-dados">' +
                '<div><span>Celular</span>' + esc(p.celular || '–') + '</div><div><span>Telefone</span>' + esc(p.telefone || '–') + '</div>' +
                '<div><span>E-mail</span>' + esc(p.email || '–') + '</div><div><span>Cidade</span>' + esc(p.cidade || '–') + '</div>' +
                '<div><span>Profissão</span>' + esc(p.profissao || '–') + '</div><div><span>Nascimento</span>' + esc(p.nasc ? p.nasc.split('-').reverse().join('/') : '–') + '</div>' +
                '</div></div>';
            if (h.recentes.length) { html += '<div class="cen-r-secao"><h4>Consultas anteriores</h4><ul class="cen-r-lista">' + h.recentes.map(linhaC).join('') + '</ul></div>'; }
            if (h.proximas.length) { html += '<div class="cen-r-secao"><h4>Próximas consultas</h4><ul class="cen-r-lista">' + h.proximas.map(linhaC).join('') + '</ul></div>'; }
            html += '<div class="cen-r-acoes">';
            var cons = idConsulta && dados ? dados.consultas.filter(function (x) { return String(x.id) === String(idConsulta); })[0] : null;
            if (cons) {
                html += '<a class="btn btn-white" href="' + urlAgenda(dados.hoje, cons.medico.id, cons.id) + '"><i class="fa fa-calendar"></i> Ver na agenda</a>';
                if (cons.status === 'AGENDADO') {
                    html += '<a class="btn btn-white cen-r-whats" data-consulta="' + cons.id + '"><i class="fa fa-whatsapp" style="color:#25d366"></i> Pedir confirmação</a>';
                }
            }
            if (ehMedico && idConsulta) { html += '<a class="btn btn-primary" href="/atendimento/?consulta=' + encodeURIComponent(idConsulta) + '"><i class="fa fa-user-md"></i> Abrir atendimento</a>'; }
            html += '<button type="button" class="btn btn-white" data-dismiss="modal">Fechar</button></div>';
            if (!c) { html += '<div class="cen-r-privado"><i class="fa fa-lock"></i> Os dados clínicos aparecem só para médicos.</div>'; }
            html += '</div>';
            $('#cenResumo').html(html);
        }).fail(function () {
            $('#cenResumo').html('<div class="cen-vazio"><i class="fa fa-exclamation-triangle"></i>Não foi possível carregar o resumo.</div>');
        });
    }

    /* ------------------------------------------------------------ eventos */
    // Endereço da agenda já no dia, no médico e na consulta (a agenda rola até ela e destaca)
    function urlAgenda(data, medico, consulta, acao) {
        return '/agenda/consultas/?data=' + encodeURIComponent(data) + '&id_medico=' + encodeURIComponent(medico || 0) +
            '&consulta=' + encodeURIComponent(consulta) + (acao ? '&acao=' + acao : '');
    }
    // Pedido de confirmação: a mesma janela de WhatsApp da agenda, aberta aqui mesmo
    function pedeConfirmacao(idConsulta) {
        if (typeof EnviaWhatsApp !== 'function') { return; }
        $('#cenModalPaciente').modal('hide');
        setTimeout(function () { EnviaWhatsApp({ id: idConsulta }); }, 250);
    }
    // a janela do WhatsApp chama AtualizaTabela() depois de enviar/confirmar/cancelar
    window.AtualizaTabela = function () { setTimeout(carrega, 800); };

    // paciente da sala de espera: o médico que vai atender (o usuário logado) cai direto no
    // prontuário (atendimento, como o clique no paciente na agenda); os outros vão para a agenda
    // de hoje, no médico dele, já na linha da consulta
    $(document).on('click', '#cenEspera .cen-pessoa', function (e) {
        if ($(e.target).closest('.cen-pessoa-resumo').length) { return; }
        var $p = $(this);
        if (dados && dados.medico && String($p.data('medico')) === String(dados.medico)) {
            window.location.href = '/atendimento/?consulta=' + encodeURIComponent($p.data('consulta'));
            return;
        }
        window.location.href = urlAgenda($p.data('data'), $p.data('medico'), $p.data('consulta'));
    });
    $(document).on('click', '#cenEspera .cen-pessoa-resumo', function (e) {
        e.stopPropagation();
        var $p = $(this).closest('.cen-pessoa');
        abreResumo($p.data('paciente'), $p.data('consulta'));
    });
    $(document).on('click', '#cenLinha .cen-item', function () {
        abreResumo($(this).data('paciente'), $(this).data('consulta'));
    });
    $(document).on('click', '#cenPendentes .cen-zap', function (e) {
        e.stopPropagation();
        pedeConfirmacao($(this).closest('.cen-pend').data('consulta'));
    });
    $(document).on('click', '#cenPendentes .cen-pend-nome', function () {
        var $p = $(this).closest('.cen-pend');
        window.location.href = urlAgenda($p.data('data'), $p.data('medico'), $p.data('consulta'));
    });
    $(document).on('click', '.cen-r-whats', function () { pedeConfirmacao($(this).data('consulta')); });
    $(document).on('click', '#cenAbas a', function () {
        $('#cenAbas a').removeClass('ativa'); $(this).addClass('ativa');
        filtroLinha = $(this).data('filtro');
        if (dados) { linhaDoDia(); }
    });
    $(document).on('click', '.cen-kpi[data-filtro]', function () {
        var f = $(this).data('filtro');
        $('#cenAbas a[data-filtro="' + f + '"]').trigger('click');
        var $l = $('#cenLinha');
        if ($l.length && $l.offset()) { $('html, body').animate({ scrollTop: $l.offset().top - 120 }, 300); }
    });
    $('#cenMedico').on('change', function () { $('#cenMedico').blur(); carrega(); });
    $('#cenModoPainel').on('click', function () {
        var el = document.documentElement;
        $('body').toggleClass('cen-painel');
        if ($('body').hasClass('cen-painel')) {
            if (el.requestFullscreen) { el.requestFullscreen().catch(function () {}); }
            $(this).html('<i class="fa fa-compress"></i> Sair do painel');
        } else {
            if (document.fullscreenElement && document.exitFullscreen) { document.exitFullscreen().catch(function () {}); }
            $(this).html('<i class="fa fa-desktop"></i> Modo painel');
        }
    });
    document.addEventListener('fullscreenchange', function () {
        if (!document.fullscreenElement && $('body').hasClass('cen-painel')) { $('#cenModoPainel').trigger('click'); }
    });

    relogio();
    carrega();
    setInterval(function () { relogio(); if (dados) { cronometros(); } }, 1000);
    setInterval(function () { if (!document.hidden) { carrega(); } }, 30000);
    setInterval(function () { if (dados) { alertas(); linhaDoDia(); } }, 60000);
})();
