import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const formPanel = $('field-panel');
const rubyPanel = $('ruby-panel');
const panels = [formPanel, rubyPanel];
const input = $('ruby');
const auto = $('auto-run');
const caps = detectCapabilities();
const editor = createRubyEditor(input, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const screens = new Map();
const limit = 64;
const coordinates = { geodetic: '測地 (WGS 84)', geocentric: '地心' };
const fields = { lat_deg: '緯度', lon_deg: '経度', alt_km: '高度' };
const dataKeys = ['coordinates', ...Object.keys(fields)];
const metrics = ['north_nt', 'east_nt', 'down_nt', 'total_nt', 'horizontal_nt', 'inclination_deg',
  'declination_deg', 'dipole_lat_deg', 'l_dipole', 'vertical_cutoff_dipole_gv'];
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const number = (x) => x == null ? '—' : Number(x.toPrecision(7)).toString();
const pointRows = () => [...$('points').children];
const field = (row, key) => row.querySelector(`[data-key="${key}"]`);

function addPoint(value = {}) {
  const row = $('point-template').content.firstElementChild.cloneNode(true);
  for (const key of dataKeys) field(row, key).value = value[key] ?? (key === 'coordinates' ? 'geodetic' : '');
  $('points').append(row);
  return row;
}

function syncForm() {
  const rows = pointRows();
  rows.forEach((row, i) => {
    row.querySelector('legend').textContent = `地点 ${i + 1}`;
    row.querySelector('[data-remove]').disabled = rows.length === 1;
  });
  $('add-point').disabled = rows.length >= limit;
}

const readForm = () => ({ year: $('year').value, points: pointRows().map((row) =>
  Object.fromEntries(dataKeys.map((key) => [key, field(row, key).value]))) });
const readState = () => ({ form: readForm(), source: input.value });
const textInput = (v) => typeof v === 'string' && v.length <= 128;

function validState(state) {
  const f = state?.form;
  return f && textInput(f.year) && typeof state.source === 'string' && Array.isArray(f.points)
    && f.points.length > 0 && f.points.length <= limit
    && f.points.every((p) => p && Object.hasOwn(coordinates, p.coordinates)
      && Object.keys(fields).every((key) => textInput(p[key])));
}

function describe(before, after) {
  const a = before.form;
  const b = after.form;
  const diff = [];
  const change = (label, x, y) => { if (x !== y) diff.push(`${label}：${x || '空欄'} → ${y || '空欄'}`); };
  change('十進年', a.year, b.year);
  for (let i = 0; i < Math.max(a.points.length, b.points.length); i += 1) {
    const x = a.points[i];
    const y = b.points[i];
    if (!x || !y) diff.push(`地点 ${i + 1}：${x ? '削除' : '追加'}`);
    else {
      change(`地点 ${i + 1}・座標系`, coordinates[x.coordinates], coordinates[y.coordinates]);
      for (const [key, label] of Object.entries(fields)) change(`地点 ${i + 1}・${label}`, x[key], y[key]);
    }
  }
  return before.source === after.source ? diff : [...diff, ...rubyDiff(before.source, after.source)];
}

function numeric(el, label) {
  if (el.validity?.badInput || !Number.isFinite(el.valueAsNumber)) {
    throw new Error(`${label}に有効な数字を入力してください。`);
  }
  return el.valueAsNumber;
}

function rubySource() {
  const year = numeric($('year'), '十進年');
  const points = pointRows().map((row, i) => {
    const c = field(row, 'coordinates').value;
    const [lat, lon, alt] = Object.entries(fields).map(([key, label]) => numeric(field(row, key), `地点 ${i + 1}の${label}`));
    return `  m.point(lat_deg: ${lat}, lon_deg: ${lon}, alt_km: ${alt}, coordinates: :${c})`;
  });
  return [`Radiation::IGRF.new(year: ${year}) do |m|`, ...points, 'end', ''].join('\n');
}

function invalidate(screen) {
  clearTimeout(screen.timer);
  screen.controller?.abort();
  screen.files = undefined;
  screen.output.hidden = true;
  screen.output.querySelector('img').removeAttribute('src');
  screen.status.textContent = '';
}

function show(screen, { result, csv, rb, svg }) {
  const { output } = screen;
  output.querySelector('[data-model]').textContent = `${result.model} / 十進年 ${result.input.year}`;
  const rows = result.rows.map((value, i) => {
    const p = result.input.points[i];
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = `${i + 1}. ${coordinates[p.coordinates]} / ${number(p.lat_deg)}°, ${number(p.lon_deg)}°, ${number(p.alt_km)} km`;
    tr.append(th);
    for (const key of metrics) {
      const td = document.createElement('td');
      td.className = 'tool-number';
      td.textContent = number(value[key]);
      tr.append(td);
    }
    return tr;
  });
  output.querySelector('tbody').replaceChildren(...rows);
  output.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  screen.files = { svg, csv, rb, json: JSON.stringify(result, null, 2) + '\n' };
  output.hidden = false;
}

async function run(panel) {
  const screen = screens.get(panel);
  const ruby = panel === rubyPanel;
  invalidate(screen);
  const controller = new AbortController();
  screen.controller = controller;
  try {
    if (!caps.worker || !caps.wasm) throw new Error('このブラウザーでは Worker または WebAssembly を利用できません。');
    const source = ruby ? input.value : rubySource();
    screen.status.textContent = '計算中です。';
    const value = await requestWorker('run', source, 5000, controller.signal, 'igrf');
    if (controller.signal.aborted) return;
    show(screen, value);
    screen.status.textContent = '計算結果を更新しました。';
    if (ruby) {
      editor.showResult(source, value.highlighted);
      consoleStatus('計算しました。', value.log);
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    screen.status.textContent = error.message;
    if (ruby) consoleStatus(error.message, error.log);
  }
}

function schedule(panel) {
  const screen = screens.get(panel);
  invalidate(screen);
  if (auto.checked && panel.open) screen.timer = setTimeout(() => run(panel), 250);
}

for (const panel of panels) {
  const output = $('output-template').content.firstElementChild.cloneNode(true);
  output.querySelectorAll('.tool-help').forEach((help, i) => {
    const id = `${panel.id}-result-tip-${i + 1}`;
    help.nextElementSibling.id = id;
    help.setAttribute('aria-describedby', id);
  });
  panel.append(output);
  screens.set(panel, { output, status: panel.querySelector('[data-status]') });
}

for (const altitude of ['0', '500', '2000']) addPoint({ lat_deg: '35', lon_deg: '139', alt_km: altitude });
syncForm();
editor.setSource(rubySource());
const draft = createDraft('igrf-14', $('storage-status'), (state) => {
  restore(state);
  draft.save(readState());
}, undefined, { scope: '十進年、地点、Ruby を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) restore(initial);

function restore(state) {
  $('year').value = state.form.year;
  $('points').replaceChildren();
  state.form.points.forEach(addPoint);
  syncForm();
  editor.setSource(state.source);
  panels.forEach(schedule);
}

function changed(panel) {
  if (panel === formPanel) syncForm();
  draft.save(panel === formPanel ? { form: readForm() } : { source: input.value });
  schedule(panel);
}

$('add-point').addEventListener('click', () => {
  if (pointRows().length >= limit) return;
  const row = addPoint();
  changed(formPanel);
  field(row, 'lat_deg').focus();
});
$('points').addEventListener('click', ({ target }) => {
  if (!target.matches('[data-remove]') || pointRows().length <= 1) return;
  target.closest('fieldset').remove();
  changed(formPanel);
  $('add-point').focus();
});
formPanel.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); run(formPanel); });
rubyPanel.querySelector('[data-run]').addEventListener('click', () => run(rubyPanel));
for (const panel of panels) {
  const screen = screens.get(panel);
  panel.addEventListener('input', () => changed(panel));
  panel.addEventListener('toggle', () => {
    if (panel.open && auto.checked && !screen.files) schedule(panel);
  });
  for (const button of panel.querySelectorAll('[data-save]')) {
    button.disabled = !caps.download;
    button.addEventListener('click', () => {
      const key = button.dataset.save;
      if (screen.files?.[key]) downloadFile('igrf-14' + formats[key][0], screen.files[key], formats[key][1]);
    });
  }
}
for (const link of document.querySelectorAll('.tool-workflow a')) {
  link.addEventListener('click', () => { $(link.hash.slice(1)).open = true; });
}
const linkedPanel = $(location.hash.slice(1));
if (panels.includes(linkedPanel)) linkedPanel.open = true;
bindAutoRecalc(auto, $('auto-status'), (enabled) => {
  if (enabled) panels.filter((panel) => !screens.get(panel).files).forEach(schedule);
  else panels.forEach((panel) => clearTimeout(screens.get(panel).timer));
});
bindWebMcpPreference($('webmcp'), $('mcp-status'), Boolean(caps.modelContext && caps.wasm && caps.worker),
  () => enableRubyWebMcp(caps.modelContext, 'radiation_igrf14', 'IGRF-14 の主磁場と双極子近似を計算します。',
    async (source, signal) => (await requestWorker('run', source, 5000, signal, 'igrf')).result));
