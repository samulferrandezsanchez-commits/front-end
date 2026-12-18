'use strict';

const $ = selector => document.querySelector(selector);
const storageKey = 'voltio.history.v1';
const number = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dateTime = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'medium' });
const localFile = location.protocol === 'file:';

function formatEnergy(value) {
  if (value > 0 && value < 0.005) return '< 0,01';
  return number.format(value);
}

function storageWarning() {
  $('#storage-error').textContent = 'El navegador ha bloqueado el almacenamiento. Los nuevos resultados solo estarán disponibles en esta pestaña hasta que la recargues.';
  $('#storage-error').hidden = false;
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    storageWarning();
    return null;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    storageWarning();
  }
}

function validRecord(item) {
  return Number.isFinite(item?.prediction) &&
    typeof item.timestamp === 'string' && Number.isFinite(Date.parse(item.timestamp)) &&
    typeof item.dataId === 'string' && item.dataId.trim() !== '' &&
    (item.predictionId == null || typeof item.predictionId === 'string');
}

function loadRecords() {
  try {
    const data = JSON.parse(readStorage(storageKey));
    return Array.isArray(data) ? data.filter(validRecord).slice(0, 100) : [];
  } catch {
    return [];
  }
}

let records = loadRecords();

function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  $('#theme use').setAttribute('href', dark ? '#sun' : '#moon');
  $('#theme').setAttribute('aria-label', dark ? 'Activar modo claro' : 'Activar modo oscuro');
}

function updateDate() {
  const now = new Date();
  $('#today').textContent = day.format(now);
  $('#today').dateTime = now.toISOString();
}

function showDetails(item) {
  $('#detail-value').textContent = String(item.prediction).replace('.', ',') + ' kWh';
  $('#detail-time').textContent = dateTime.format(new Date(item.timestamp));
  $('#detail-prediction').textContent = item.predictionId || 'No disponible';
  $('#detail-sample').textContent = item.dataId;
  $('#details').showModal();
}

function renderTable() {
  const body = $('tbody');
  body.replaceChildren();
  $('#no-records').hidden = records.length > 0;
  $('table').hidden = !records.length;
  $('#export').disabled = !records.length;
  for (const item of records) {
    const row = body.insertRow();
    const date = dateTime.format(new Date(item.timestamp));
    row.insertCell().textContent = date;
    row.insertCell().textContent = formatEnergy(item.prediction) + ' kWh';
    const button = document.createElement('button');
    button.className = 'link';
    button.textContent = 'Ver';
    button.setAttribute('aria-label', 'Ver predicción del ' + date);
    button.onclick = () => showDetails(item);
    row.insertCell().append(button);
  }
}

function exportHistory() {
  // IDs may come from browser storage. Prevent spreadsheet formula evaluation.
  function csvId(value) {
    const text = value || '';
    const prefix = /^\s*[=+@-]/.test(text) ? "'" : '';
    return '"' + prefix + text.replaceAll('"', '""') + '"';
  }
  const lines = ['Fecha (ISO);Consumo previsto (kWh);ID de predicción;ID de muestra'];
  for (const item of records) {
    lines.push([new Date(item.timestamp).toISOString(), String(item.prediction).replace('.', ','),
      csvId(item.predictionId), csvId(item.dataId)].join(';'));
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  link.download = 'voltio-predicciones.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function drawChart() {
  const plot = $('#plot');
  const width = $('#chart-area').clientWidth;
  const height = $('#chart-area').clientHeight;
  if (!width || !height) return;
  const hours = Number($('#range').value);
  const since = Date.now() - hours * 3600000;
  const items = records.filter(r => Date.parse(r.timestamp) >= since)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  plot.replaceChildren();
  plot.toggleAttribute('hidden', !items.length);
  $('#chart-empty').hidden = !!items.length;
  if (!items.length) {
    $('#empty-title').textContent = records.length ? 'Sin datos en este periodo' : 'Aún no hay predicciones';
    $('#empty-description').textContent = records.length ? 'Amplía el periodo o genera otra predicción.' : 'Genera tu primera predicción para ver la evolución.';
    return;
  }
  plot.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  plot.setAttribute('aria-label', items.length + ' predicciones en kWh. Consulta los valores en Historial.');
  function svg(tag, attributes, text = '', parent = plot) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    el.textContent = text;
    parent.append(el);
    return el;
  }

  const values = items.map(r => r.prediction);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const scale = Math.max(max - min, 0.04) * 1.12;
  const floor = min - (min < 0 ? scale * 0.06 : 0);
  const start = Date.parse(items[0].timestamp);
  const duration = Date.parse(items.at(-1).timestamp) - start;
  const left = 54, right = width - 24, top = 27, bottom = height - 33;
  const points = items.map((item, index) => {
    const fraction = duration ? (Date.parse(item.timestamp) - start) / duration :
      (items.length === 1 ? 0.5 : index / (items.length - 1));
    return {
      x: left + (right - left) * fraction,
      y: bottom - (item.prediction - floor) / scale * (bottom - top),
    };
  });

  svg('text', { x: 0, y: 13 }, 'kWh');
  for (let i = 0; i <= 4; i++) {
    const y = bottom - (bottom - top) * i / 4;
    svg('line', { x1: left, x2: right, y1: y, y2: y, class: 'guide' });
    svg('text', { x: left - 12, y: y + 4, 'text-anchor': 'end' }, number.format(floor + scale * i / 4));
  }
  const formatter = new Intl.DateTimeFormat('es-ES', duration >= 86400000 ?
    { day: '2-digit', month: 'short' } : { timeStyle: duration < 300000 ? 'medium' : 'short' });
  const ticks = duration ? Math.min(items.length, Math.max(2, Math.floor((right - left) / 78)),
    Math.floor(duration / (duration >= 86400000 ? 86400000 : 1000)) + 1) : 1;
  for (let i = 0; i < ticks; i++) {
    const fraction = ticks === 1 ? 0.5 : i / (ticks - 1);
    svg('text', {
      x: left + (right - left) * fraction, y: height - 6,
      'text-anchor': fraction === 1 ? 'end' : 'middle',
    }, formatter.format(start + fraction * duration));
  }

  const path = points.map(p => p.x + ',' + p.y).join(' ');
  if (points.length > 1) {
    svg('polygon', { points: path + ' ' + right + ',' + bottom + ' ' + left + ',' + bottom,
      fill: 'var(--brand)', opacity: 0.08, stroke: 'none' });
  }
  svg('polyline', { class: 'series', points: path });
  points.forEach(({ x, y }, i) => {
    const point = svg('circle', { cx: x, cy: y, r: points.length > 40 ? 3 : 5 });
    const label = formatEnergy(items[i].prediction) + ' kWh';
    svg('title', {}, dateTime.format(new Date(items[i].timestamp)) + ' · ' + label, point);
    if (points.length === 1) svg('text', { x, y: y - 14, 'text-anchor': 'middle' }, label);
  });
}

function render() {
  const historyView = location.hash === '#historial';
  $('#summary').hidden = historyView;
  $('#records').hidden = !historyView;
  $('#title').textContent = historyView ? 'Historial de predicciones' : 'Resumen energético';
  document.title = $('#title').textContent + ' · Voltio';
  const active = historyView ? '#history-link' : '#home-link';
  $('#home-link').removeAttribute('aria-current');
  $('#history-link').removeAttribute('aria-current');
  $(active).setAttribute('aria-current', 'page');
  if (historyView) return renderTable();
  const last = records[0];
  $('#latest').hidden = !last;
  $('#value').textContent = last ? formatEnergy(last.prediction) : '—';
  $('#time').textContent = last ? 'Generada el ' + dateTime.format(new Date(last.timestamp)) : 'Intervalo de 15 minutos';
  drawChart();
}

async function request(name, method = 'GET') {
  const url = localFile ? 'http://localhost:8080/' + (name === 'executions' ? 'executions' : 'health') : '/api/' + name;
  const response = await fetch(url, { method, signal: AbortSignal.timeout(method === 'POST' ? 21000 : 6000) });
  const data = await response.json();
  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error : 'El servicio devolvió un error (HTTP ' + response.status + ').';
    throw new Error(message);
  }
  return data;
}

async function checkServices() {
  const refresh = $('#refresh');
  if (refresh.disabled) return;
  refresh.disabled = true;
  await Promise.all(['orchestrator', 'acquisition', 'prediction'].map(async name => {
    const badge = $('#' + name);
    if (localFile && name !== 'orchestrator') {
      badge.textContent = 'Sin verificar';
      return;
    }
    badge.dataset.state = 'checking';
    badge.textContent = 'Comprobando';
    try {
      const data = await request(name);
      const ready = data?.status === 'ok';
      badge.dataset.state = ready ? 'ok' : 'waiting';
      badge.textContent = ready ? 'En línea' : 'No disponible';
    } catch (error) {
      badge.dataset.state = 'offline';
      badge.textContent = 'No disponible';
    }
  }));
  refresh.disabled = false;
}

async function predict() {
  const button = $('#predict');
  if (button.disabled) return;
  button.disabled = true;
  $('#predict span').textContent = 'Generando…';
  $('#predict use').setAttribute('href', '#refresh');
  $('#error').hidden = true;
  try {
    const result = await request('executions', 'POST');
    if (!validRecord(result)) throw new Error('El orquestador devolvió una respuesta incompleta.');
    const { timestamp, dataId, predictionId, prediction } = result;
    records.unshift({ timestamp, dataId, predictionId, prediction });
    records = records.slice(0, 100);
    save(storageKey, JSON.stringify(records));
    render();
  } catch (error) {
    let message = error.message;
    if (error.name === 'TimeoutError') message = 'Se agotó el tiempo de espera.';
    if (error instanceof TypeError || error instanceof SyntaxError) message = 'Comprueba la conexión con el orquestador.';
    $('#error').textContent = 'No se pudo generar la predicción. ' + message + ' Vuelve a intentarlo.';
    $('#error').hidden = false;
    if (location.hash === '#historial') location.hash = '#resumen';
  } finally {
    button.disabled = false;
    $('#predict span').textContent = 'Generar predicción';
    $('#predict use').setAttribute('href', '#spark');
    checkServices();
  }
}

$('#theme').onclick = () => {
  const dark = !document.documentElement.classList.contains('dark');
  setTheme(dark);
  save('voltio.theme', dark ? 'dark' : 'light');
};
$('#open-help').onclick = () => $('#help-dialog').showModal();
$('#latest').onclick = () => showDetails(records[0]);
$('#refresh').onclick = checkServices;
$('#predict').onclick = predict;
$('#range').onchange = drawChart;
$('#export').onclick = exportHistory;
window.addEventListener('hashchange', render);
window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    records = loadRecords();
    render();
  }
});
new ResizeObserver(drawChart).observe($('#chart-area'));
setTheme(readStorage('voltio.theme') === 'dark');
updateDate();
render();
checkServices();
setInterval(() => {
  updateDate();
  if (!document.hidden) {
    checkServices();
    drawChart();
  }
}, 60000);
