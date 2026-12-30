import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const pick = (node, selector) => node.querySelector(selector);
const children = (node) => [...node.children];
const clone = (id) => $(id + '-template').content.firstElementChild.cloneNode(true);
const caps = detectCapabilities();
const formPanel = $('curves-panel');
const rubyPanel = $('ruby-panel');
const panels = [formPanel, rubyPanel];
const curves = $('curves');
const queries = $('queries');
const input = $('ruby');
const editor = createRubyEditor(input, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const auto = $('auto-run');
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const fields = { material: '線量を評価する材料', unit: '吸収線量の単位', axis: '曲線の深さの単位',
  'output-axis': '結果の深さの単位', density: 'Al の密度', 'target-dose': '目標線量', rdm: 'RDM' };
const keys = Object.keys(fields);
const units = { gy: 'Gy', rad: 'rad', krad: 'krad' };
const materials = { si: 'Si', si_o2: 'SiO₂', al: 'Al' };
const axes = { al_mm: 'mm Al', areal_g_cm2: 'g/cm²' };
const maxCurves = 4;
const maxPoints = 32;
const maxQueries = 16;
const screens = new Map();

function addPoint(curve, [depth, dose] = ['', '']) {
  const row = clone('point');
  pick(row, '[data-depth]').value = depth;
  pick(row, '[data-dose]').value = dose;
  pick(curve, '[data-points]').append(row);
  return row;
}

function addCurve({ name, points } = { name: '', points: [['', ''], ['', '']] }) {
  const row = clone('curve');
  pick(row, '[data-name]').value = name;
  points.forEach((point) => addPoint(row, point));
  curves.append(row);
  return row;
}

function addQuery([depth, axis] = ['', $('axis').value]) {
  const row = clone('query');
  pick(row, '[data-depth]').value = depth;
  pick(row, '[data-axis]').value = axis;
  queries.append(row);
  return row;
}

function updateRows() {
  children(curves).forEach((curve, i) => {
    pick(curve, 'legend').textContent = '曲線 ' + (i + 1) + (i === 0 ? '（比較基準）' : '');
    const points = children(pick(curve, '[data-points]'));
    pick(curve, '[data-remove-curve]').disabled = curves.children.length === 1;
    pick(curve, '[data-add-point]').disabled = points.length >= maxPoints;
    points.forEach((point, j) => {
      pick(point, '[data-depth]').setAttribute('aria-label', '点 ' + (j + 1) + '：深さ (' + axes[$('axis').value] + ')');
      pick(point, '[data-dose]').setAttribute('aria-label', '点 ' + (j + 1) + '：吸収線量 (' + units[$('unit').value] + ')');
      pick(point, '[data-remove-point]').disabled = points.length <= 2;
    });
  });
  $('add-curve').disabled = curves.children.length >= maxCurves;
  $('add-query').disabled = queries.children.length >= maxQueries;
}

function readForm() {
  return {
    settings: Object.fromEntries(keys.map((key) => [key, $(key).value])),
    curves: children(curves).map((row) => ({ name: pick(row, '[data-name]').value,
      points: children(pick(row, '[data-points]')).map((point) => [pick(point, '[data-depth]').value, pick(point, '[data-dose]').value]) })),
    queries: children(queries).map((row) => [pick(row, '[data-depth]').value, pick(row, '[data-axis]').value]),
  };
}

const readState = () => ({ comparison: readForm(), source: input.value });
const strings = (row) => Array.isArray(row) && row.length === 2 && row.every((v) => typeof v === 'string');
const sized = (rows, min, max) => Array.isArray(rows) && rows.length >= min && rows.length <= max;
const has = (entries, key) => Object.hasOwn(entries, key);

function validState(state) {
  const form = state?.comparison;
  const s = form?.settings;
  return typeof state?.source === 'string' && s && keys.every((key) => typeof s[key] === 'string')
    && has(materials, s.material) && has(units, s.unit) && has(axes, s.axis) && has(axes, s['output-axis'])
    && sized(form.curves, 1, maxCurves) && form.curves.every((c) => typeof c?.name === 'string'
      && sized(c.points, 2, maxPoints) && c.points.every(strings))
    && sized(form.queries, 0, maxQueries) && form.queries.every((q) => strings(q) && has(axes, q[1]));
}

function describe(before, after) {
  const a = before.comparison;
  const b = after.comparison;
  const changes = [];
  const diff = (label, x, y) => {
    if (x !== y) changes.push(label + '：' + (x || '未入力') + ' → ' + (y || '未入力'));
  };
  const labels = { material: materials, unit: units, axis: axes, 'output-axis': axes };
  for (const key of keys) diff(fields[key], labels[key]?.[a.settings[key]] ?? a.settings[key],
    labels[key]?.[b.settings[key]] ?? b.settings[key]);
  for (let i = 0; i < Math.max(a.curves.length, b.curves.length); i++) {
    const x = a.curves[i];
    const y = b.curves[i];
    const prefix = '曲線 ' + (i + 1);
    diff(prefix + ' の曲線名', x?.name, y?.name);
    for (let j = 0; j < Math.max(x?.points.length ?? 0, y?.points.length ?? 0); j++) {
      const label = prefix + '・点 ' + (j + 1);
      diff(label + ' の深さ', x?.points[j]?.[0], y?.points[j]?.[0]);
      diff(label + ' の線量', x?.points[j]?.[1], y?.points[j]?.[1]);
    }
  }
  for (let i = 0; i < Math.max(a.queries.length, b.queries.length); i++) {
    diff('比較深さ ' + (i + 1), a.queries[i]?.join(' ')?.replace(/ (al_mm|areal_g_cm2)$/, (_, u) => ' ' + axes[u]),
      b.queries[i]?.join(' ')?.replace(/ (al_mm|areal_g_cm2)$/, (_, u) => ' ' + axes[u]));
  }
  if (before.source !== after.source) changes.push(...rubyDiff(before.source, after.source));
  return changes;
}

function numeric(field, label, optional = false) {
  if (field.validity?.badInput) throw new Error(label + 'に数値を入力してください。');
  if (field.value === '') {
    if (optional) return null;
    throw new Error(label + 'を入力してください。');
  }
  const value = Number(field.value);
  if (!Number.isFinite(value) || (value === 0 && /[1-9]/.test(field.value.split(/[eE]/)[0]))) {
    throw new Error(label + 'は計算範囲外です。');
  }
  return value.toExponential();
}

function rubySource() {
  const density = numeric($('density'), fields.density, true);
  const args = ['material: :' + $('material').value, 'unit: :' + $('unit').value, 'axis: :' + $('output-axis').value];
  if (density !== null) args.push('density_g_cm3: ' + density);
  const lines = ['Radiation::Shielding.new(' + args.join(', ') + ') do |sh|'];
  children(curves).forEach((curve, i) => {
    const raw = pick(curve, '[data-name]').value;
    if (!raw.trim() || new TextEncoder().encode(raw).length > 80 || /\p{Cc}/u.test(raw)) {
      throw new Error('曲線 ' + (i + 1) + ' の名前を UTF-8 で80バイト以下の1行にしてください。');
    }
    const name = raw.replace(/\\/g, () => '\\\\').replace(/'/g, () => "\\'");
    lines.push("  sh.curve(name: '" + name + "') do |c|");
    children(pick(curve, '[data-points]')).forEach((point, j) => {
      const label = '曲線 ' + (i + 1) + '・点 ' + (j + 1);
      const depth = numeric(pick(point, '[data-depth]'), label + ' の深さ');
      const dose = numeric(pick(point, '[data-dose]'), label + ' の線量');
      lines.push('    c.point(' + $('axis').value + ': ' + depth + ', dose: ' + dose + ')');
    });
    lines.push('  end');
  });
  children(queries).forEach((query, i) => {
    const depth = numeric(pick(query, '[data-depth]'), '比較深さ ' + (i + 1));
    lines.push('  sh.query(' + pick(query, '[data-axis]').value + ': ' + depth + ')');
  });
  const target = numeric($('target-dose'), fields['target-dose'], true);
  const rdm = numeric($('rdm'), fields.rdm, true);
  if (target === null && rdm !== null) throw new Error('RDM を使う場合は目標線量を入力してください。');
  if (target !== null) lines.push('  sh.target(dose: ' + target + (rdm === null ? '' : ', rdm: ' + rdm) + ')');
  return [...lines, 'end', ''].join('\n');
}

const number = (value) => value === null || value === undefined ? '—' : value === 0 ? '0' : value.toExponential(6);

function row(values) {
  const tr = document.createElement('tr');
  for (const value of values) tr.insertCell().textContent = value;
  return tr;
}

function show(screen, value) {
  const { input: condition, result } = value.result;
  const { output } = screen;
  const doseUnit = units[condition.unit] + '(' + materials[condition.material] + ')';
  const depthUnit = axes[condition.axis];
  const name = (i) => (i + 1) + '：' + result.curves[i].name;
  pick(output, '[data-summary]').textContent = '線量：' + doseUnit + ' ／ 深さ：' + depthUnit + ' ／ 比較基準：' + name(0);
  for (const th of output.querySelectorAll('[data-depth-heading]')) th.textContent = '深さ (' + depthUnit + ')';
  pick(output, '[data-dose-heading]').textContent = '線量 (' + doseUnit + ')';
  pick(output, '[data-query-empty]').hidden = result.queries.length > 0;
  const queryTable = pick(output, '[data-query-table]');
  queryTable.hidden = result.queries.length === 0;
  pick(queryTable, 'tbody').replaceChildren(...result.queries.flatMap((query) => query.values.map((v, i) =>
    row([number(query.depth), name(i), v.out_of_range ? '範囲外' : number(v.dose), number(v.ratio), number(v.difference)]))));
  const summary = pick(output, '[data-target-summary]');
  summary.textContent = result.effective_limit === null ? '目標線量は指定されていません。'
    : '比較の上限（目標線量 ÷ RDM）：' + number(result.effective_limit) + ' ' + doseUnit;
  const targetTable = pick(output, '[data-target-table]');
  const states = { at_first_point: '曲線の最初の点で達成', crossing: '曲線内で初めて達成', not_reached: '曲線内では未達' };
  targetTable.hidden = result.required.length === 0;
  pick(targetTable, 'tbody').replaceChildren(...result.required.map((entry, i) =>
    row([name(i), number(entry.depth), states[entry.status]])));
  pick(output, 'img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(value.svg);
  screen.files = { svg: value.svg, csv: value.csv, json: JSON.stringify(value.result, null, 2) + '\n', rb: value.rb };
  output.hidden = false;
}

function invalidate(screen) {
  clearTimeout(screen.timer);
  screen.controller?.abort();
  screen.files = undefined;
  screen.output.hidden = true;
  pick(screen.output, 'img').removeAttribute('src');
  screen.status.textContent = '';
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
    const result = await requestWorker('run', source, 5000, controller.signal, 'shielding');
    if (controller.signal.aborted) return;
    show(screen, result);
    screen.status.textContent = '計算結果を更新しました。';
    if (ruby) {
      editor.showResult(source, result.highlighted);
      consoleStatus('計算しました。', result.log);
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
  const output = clone('output');
  panel.append(output);
  screens.set(panel, { output, status: pick(panel, '[data-status]') });
}
addCurve({ name: '曲線 A (例)', points: [['1', '40'], ['3', '10'], ['5', '12']] });
addCurve({ name: '曲線 B (例)', points: [['1', '32'], ['3', '8'], ['4', '6']] });
addQuery(['2', 'al_mm']);
addQuery(['5', 'al_mm']);
updateRows();
editor.setSource(rubySource());

function restore(state) {
  for (const key of keys) $(key).value = state.comparison.settings[key];
  curves.replaceChildren();
  queries.replaceChildren();
  state.comparison.curves.forEach(addCurve);
  state.comparison.queries.forEach(addQuery);
  updateRows();
  editor.setSource(state.source);
  panels.forEach(schedule);
}

const draft = createDraft('shielding-dose-curve', $('storage-status'), (state) => {
  restore(state);
  draft.save(readState());
}, undefined, { scope: '曲線、比較する深さ、目標線量、Ruby の入力を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) restore(initial);

function changed(panel) {
  if (panel === rubyPanel) draft.save({ source: input.value });
  else {
    updateRows();
    if (![...formPanel.querySelectorAll('input[type="number"]')].some((field) => field.validity?.badInput)) {
      draft.save({ comparison: readForm() });
    }
  }
  schedule(panel);
}

formPanel.addEventListener('click', ({ target }) => {
  const curve = target.closest('[data-curve]');
  let focus;
  if (target.id === 'add-curve') focus = pick(addCurve(), 'input');
  else if (target.id === 'add-query') focus = pick(addQuery(), 'input');
  else if (target.matches('[data-add-point]')) focus = pick(addPoint(curve), 'input');
  else if (target.matches('[data-remove-point]')) {
    target.parentElement.remove();
    focus = pick(curve, '[data-add-point]');
  } else if (target.matches('[data-remove-query]')) {
    target.parentElement.remove();
    focus = $('add-query');
  } else if (target.matches('[data-remove-curve]')) {
    curve.remove();
    focus = $('add-curve');
  } else return;
  changed(formPanel);
  focus.focus();
});

pick(formPanel, 'form').addEventListener('submit', (event) => { event.preventDefault(); run(formPanel); });
pick(rubyPanel, '[data-run]').addEventListener('click', () => run(rubyPanel));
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
      const data = screen.files?.[key];
      if (data) downloadFile('shielding-dose-curve' + formats[key][0], data, formats[key][1]);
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
  () => enableRubyWebMcp(caps.modelContext, 'radiation_shielding_dose_curve', '遮蔽深さと線量の曲線を Ruby の条件から比較します。',
    async (source, signal) => (await requestWorker('run', source, 5000, signal, 'shielding')).result));
