'use strict';
/**
 * Registro de pedidos lentos (só do Inno): todo pedido que leva mais de LENTO_MS (padrão 1500 ms)
 * vai para o log do servidor como "[lento] 2345 ms GET /endereco (usuário)", e os últimos 200 ficam
 * em memória para a página /inno/lentidao/ (só administradores). Serve para achar, em produção,
 * a tela ou a consulta que está demorando: aqui não há como medir o banco de verdade.
 */
const LIMITE = parseInt(process.env.LENTO_MS || '1500', 10);
const ultimos = [];

function middleware(req, res, next) {
  const t0 = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e6);
    if (ms < LIMITE) return;
    const u = (req.user && req.user.username) || '-';
    const url = (req.originalUrl || req.url || '').slice(0, 200);
    console.warn(`[lento] ${ms} ms ${req.method} ${url} (${u}) status ${res.statusCode}`);
    ultimos.unshift({ quando: new Date().toISOString(), ms, metodo: req.method, url, usuario: u, status: res.statusCode });
    if (ultimos.length > 200) ultimos.length = 200;
  });
  next();
}

function rota(app) {
  app.get('/inno/lentidao/', (req, res) => {
    if (!req.user || !req.user.id || !(req.user.is_superuser || String(req.user.administrador) === 'True' || req.user.administrador === true)) {
      return res.status(403).json({ erro: 'só administradores' });
    }
    res.json({ limite_ms: LIMITE, pedidos: ultimos });
  });
}

module.exports = { middleware, rota, LIMITE };
