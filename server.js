const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

const orchestrator = process.env.ORCHESTRATOR_URL || 'http://localhost:8080';
const acquisition = process.env.ACQUISITION_URL || 'http://localhost:3001';
const prediction = process.env.PREDICTION_URL || 'http://localhost:3002';

// Only these four operations are exposed to the browser.
const endpoints = new Map([
  ['/api/executions', ['POST', orchestrator + '/executions']],
  ['/api/orchestrator', ['GET', orchestrator + '/health']],
  ['/api/acquisition', ['GET', acquisition + '/health']],
  ['/api/prediction', ['GET', prediction + '/ready']],
]);

const assets = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/public/app.js', 'text/javascript; charset=utf-8'],
  ['/public/styles.css', 'text/css; charset=utf-8'],
  ['/public/valle.svg', 'image/svg+xml'],
  ['/public/logo.svg', 'image/svg+xml'],
  ['/public/adwaita.woff2', 'font/woff2'],
  ['/public/OFL.txt', 'text/plain; charset=utf-8'],
]);

async function handle(req, res) {
  const path = req.url.split('?')[0];
  const endpoint = endpoints.get(path);
  const asset = path === '/' ? '/index.html' : path;
  const mime = assets.get(asset);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
  if (!endpoint && !mime) return res.writeHead(404).end();
  const method = endpoint ? endpoint[0] : 'GET';
  if (req.method !== method && !(mime && req.method === 'HEAD')) {
    return res.writeHead(405, { Allow: mime ? 'GET, HEAD' : method }).end();
  }
  if (mime) {
    try {
      const file = await readFile(join(__dirname, asset));
      return res.writeHead(200, { 'Content-Type': mime }).end(file);
    } catch {
      return res.writeHead(500).end();
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (method === 'POST' && req.headers['sec-fetch-site'] === 'cross-site') {
    return res.writeHead(403).end();
  }
  try {
    const response = await fetch(endpoint[1], {
      method, redirect: 'error', signal: AbortSignal.timeout(method === 'POST' ? 18000 : 4000),
    });
    const data = await response.json();
    res.writeHead(response.status).end(JSON.stringify(data));
  } catch (error) {
    const timeout = error.name === 'TimeoutError';
    res.writeHead(timeout ? 504 : 502).end(JSON.stringify({
      error: timeout ? 'El servicio tardó demasiado en responder.' : 'No se pudo contactar con el servicio.',
    }));
  }
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8000);
  http.createServer(handle).listen(port, () => console.log('Voltio en http://localhost:' + port));
}
module.exports = handle;
