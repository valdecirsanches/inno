'use strict';
/**
 * Pesquisa de paciente sem acento e pelo som (só do Inno, 2.7.28).
 *
 * Quando a pesquisa exata do nome não acha ninguém (o banco compara letra por letra: "sônia" não
 * acha "SONIA"; o reconhecimento de voz escreve "Cananda" para "Canança"), procura:
 *   1. sem acento e sem diferença de maiúsculas ("sônia" -> "SONIA");
 *   2. pelo som em português ("Cananda", "Kananca" -> "Canança"; "Tais" -> "Thaís"; "Rafael" -> "Raphael");
 *   3. por nomes parecidos (uma letra de diferença no som), do mais parecido para o menos.
 * Cada palavra pesquisada tem de casar com alguma palavra do nome (em qualquer ordem, como na
 * pesquisa normal). Os nomes ficam guardados na memória por alguns minutos.
 */

const IGNORA = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'di', 'du']);

function semAcento(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** como a palavra soa em português (as vogais ficam, para medir a semelhança) */
function fonetica(palavra) {
  let s = String(palavra || '').toLowerCase().replace(/ç/g, 's');
  s = semAcento(s).replace(/[^a-z]/g, '');
  if (!s) return '';
  s = s
    .replace(/sch/g, 'x').replace(/ph/g, 'f').replace(/th/g, 't')
    .replace(/lh/g, 'li').replace(/nh/g, 'ni').replace(/ch/g, 'x').replace(/sh/g, 'x')
    .replace(/q[u]?(?=[ei])/g, 'k').replace(/q/g, 'k')
    .replace(/gu(?=[ei])/g, 'g').replace(/g(?=[eiy])/g, 'j')
    .replace(/[sx]c(?=[eiy])/g, 's').replace(/c(?=[eiy])/g, 's').replace(/ck/g, 'k').replace(/c/g, 'k')
    .replace(/z/g, 's').replace(/w/g, 'v').replace(/y/g, 'i').replace(/h/g, '')
    .replace(/l(?=[^aeiou]|$)/g, 'u').replace(/m(?=[^aeiou]|$)/g, 'n')
    .replace(/e(s?)$/, 'i$1').replace(/o(s?)$/, 'u$1');
  return s.replace(/(.)\1+/g, '$1');
}

function distancia(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let ant = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    ant = cur;
  }
  return ant[n];
}

/** 0 a 1: quanto a palavra pesquisada combina com a palavra do nome */
function nota(q, qf, w, wf) {
  if (w.includes(q)) return 1;                       // como a pesquisa normal, mas sem acento
  if (!qf || !wf) return 0;
  if (qf === wf) return 0.97;                        // soa igual
  if (qf.length >= 3 && wf.startsWith(qf)) return 0.93;   // começo do nome, pelo som
  if (qf.length < 4) return 0;
  const sim = 1 - distancia(qf, wf) / Math.max(qf.length, wf.length);
  return sim >= 0.75 ? sim * 0.9 : 0;                // parecido (uma letra de diferença no som)
}

/** as palavras como escritas (para o som: o "ç" conta) */
function tokens(texto) {
  return String(texto || '').toLowerCase().split(/[^0-9a-zà-ÿ]+/).filter(Boolean);
}

/** guarda os nomes por alguns minutos: [{ id, palavras, fons }] */
const cache = { em: 0, lista: null, carregando: null };
const VALIDADE_MS = 3 * 60 * 1000;

async function nomes(carrega) {
  if (cache.lista && Date.now() - cache.em < VALIDADE_MS) return cache.lista;
  if (!cache.carregando) {
    cache.carregando = (async () => {
      try {
        const linhas = await carrega();
        cache.lista = linhas.map((r) => {
          const t = tokens(r.paciente);
          return { id: r.id, palavras: t.map(semAcento), fons: t.map(fonetica) };
        });
        cache.em = Date.now();
        return cache.lista;
      } finally { cache.carregando = null; }
    })();
  }
  return cache.carregando;
}

function esquece() { cache.em = 0; cache.lista = null; }

/**
 * ids dos pacientes que combinam com o texto, do mais parecido para o menos.
 * carrega(): Promise<[{ id, paciente }]> (todos os pacientes)
 */
async function procura(texto, carrega, limite = 100) {
  const qs = tokens(texto).map((t) => ({ q: semAcento(t), f: fonetica(t) })).filter((x) => !IGNORA.has(x.q));
  if (!qs.length) return [];
  const lista = await nomes(carrega);
  const achados = [];
  for (const p of lista) {
    let soma = 0;
    let ok = true;
    for (const { q, f } of qs) {
      let melhor = 0;
      for (let i = 0; i < p.palavras.length && melhor < 1; i++) {
        const n = nota(q, f, p.palavras[i], p.fons[i]);
        if (n > melhor) melhor = n;
      }
      if (!melhor) { ok = false; break; }
      soma += melhor;
    }
    if (ok) achados.push({ id: p.id, nota: soma / qs.length });
  }
  achados.sort((a, b) => b.nota - a.nota);
  return achados.slice(0, limite);
}

module.exports = { procura, fonetica, semAcento, esquece, distancia };
