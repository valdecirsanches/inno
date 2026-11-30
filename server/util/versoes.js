'use strict';
/**
 * Controle de versões: versoes.json (na raiz) tem o histórico, a primeira é a
 * atual. O mesmo arquivo existe no AppClinic (appClinic/versoes.py): fonte única,
 * mudança num lado tem de ir para o outro (tools/versao/nova.js faz os dois).
 */
const fs = require('fs');
const path = require('path');

const ARQUIVO = path.join(__dirname, '..', '..', 'versoes.json');

function carrega() {
  try { return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')).versoes || []; } catch (e) { return []; }
}

function atual(padrao = '2.0.17') {
  const v = carrega();
  return v.length ? v[0].versao : padrao;
}

/** a versão que o aviso "Sistema atualizado" anuncia: a última que não é silenciosa */
function aviso(padrao = '2.0.17') {
  const v = carrega().find((x) => !x.silenciosa);
  return v ? v.versao : padrao;
}

// A versão das telas (e o "?release" que renova os arquivos .js/.css no navegador) segue o
// versoes.json do disco: depois de um "git pull" as telas já pedem os arquivos novos, mesmo
// antes de reiniciar o Inno. Antes a versão só mudava ao reiniciar, e o navegador podia
// misturar um .js novo com outro antigo guardado no cache (a tela quebrava sem aviso).
let cache = { mtime: -1, atual: null, aviso: null };
function vigente() {
  let mt = 0;
  try { mt = fs.statSync(ARQUIVO).mtimeMs; } catch (e) { mt = 0; }
  if (mt !== cache.mtime) cache = { mtime: mt, atual: atual(), aviso: aviso() };
  return cache;
}

module.exports = { ARQUIVO, carrega, atual, aviso, vigente };
