const { test } = require('node:test');
const assert = require('node:assert/strict');
const handle = require('./server');

async function request(url, method = 'GET', headers = {}) {
  const response = {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); return this; },
    end(body) { this.body = body; },
  };
  await handle({ url, method, headers }, response);
  return response;
}

test('sirve la portada y todos sus recursos locales', async () => {
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(page.body.toString(), /Consumo previsto/);
  const css = await request('/public/styles.css');
  const assets = [...page.body.toString().matchAll(/(?:href|src)="(public\/[^"]+)"/g)].map(m => '/' + m[1]);
  for (const match of css.body.toString().matchAll(/url\("([^"]+)"\)/g)) assets.push('/public/' + match[1]);
  for (const asset of assets) assert.equal((await request(asset)).status, 200, asset);
});

test('solo permite las rutas y los métodos previstos', async () => {
  for (const path of ['/.env', '/server.js', '/../.env', '/api/samples', '/api/predictions']) {
    assert.equal((await request(path)).status, 404);
  }
  assert.equal((await request('/api/executions')).status, 405);
  assert.equal((await request('/api/prediction', 'POST')).status, 405);
  assert.equal((await request('/api/executions', 'POST', { 'sec-fetch-site': 'cross-site' })).status, 403);
});

test('consulta la salud de los servicios y la disponibilidad del modelo', async t => {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push([new URL(url).pathname, options.method]);
    return Response.json({ status: 'ok' });
  });
  for (const service of ['orchestrator', 'acquisition', 'prediction']) {
    const response = await request('/api/' + service);
    assert.deepEqual(JSON.parse(response.body), { status: 'ok' });
  }
  assert.deepEqual(calls, [['/health', 'GET'], ['/health', 'GET'], ['/ready', 'GET']]);
});

test('conserva los datos de la predicción y los errores del orquestador', async t => {
  const result = { prediction: 0, dataId: 'm1', predictionId: null, timestamp: new Date().toISOString() };
  const error = { error: 'Error en el servicio de adquisición' };
  const mock = t.mock.method(global, 'fetch', async () => Response.json(result));
  const ok = await request('/api/executions', 'POST');
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(ok.body), result);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(new URL(url).pathname, '/executions');
  assert.equal(options.method, 'POST');
  mock.mock.mockImplementation(async () => Response.json(error, { status: 502 }));
  const failed = await request('/api/executions', 'POST');
  assert.equal(failed.status, 502);
  assert.deepEqual(JSON.parse(failed.body), error);
});

test('gestiona desconexiones, respuestas no JSON y tiempos de espera', async t => {
  const mock = t.mock.method(global, 'fetch', async () => { throw new TypeError('fetch failed'); });
  assert.equal((await request('/api/acquisition')).status, 502);
  mock.mock.mockImplementation(async () => new Response('<html>'));
  assert.equal((await request('/api/prediction')).status, 502);
  mock.mock.mockImplementation(async () => { throw new DOMException('timeout', 'TimeoutError'); });
  assert.equal((await request('/api/executions', 'POST')).status, 504);
});
