import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const fields = (node) => [...node.querySelectorAll('[data-key]')];
const get = (node, key) => node.querySelector('[data-key="' + key + '"]');
const read = (node) => Object.fromEntries(fields(node).map(({ dataset, value, type, checked }) =>
  [dataset.key, type === 'checkbox' ? checked : value]));
const label = (field) => field.parentElement.querySelector('span')?.textContent ?? field.parentElement.textContent.trim();
const option = (field, value) => [...field.options].find((item) => item.value === value)?.textContent;
const panels = [$('spectrum'), $('ruby-panel')];
const settings = $('settings');
const response = $('response');
const auto = $('auto-run');
const input = $('ruby');
const caps = detectCapabilities();
const editor = createRubyEditor(input, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const limit = 64;
const screens = new Map();
const groups = [
  { name: 'points', title: '測定点', list: $('points'), template: $('point-template').content, add: $('add-point'), min: 2 },
  { name: 'bins', title: 'ビン', list: $('bins'), template: $('bin-template').content, add: $('add-bin'), min: 1 },
];
const [points, bins] = groups;
const axes = {
  proton_energy_mev: { key: 'energy_mev', unit: 'MeV', title: '陽子エネルギー' },
  heavy_ion_let_mev_cm2_mg: { key: 'let_mev_cm2_mg', unit: 'MeV·cm²/mg', title: '重イオンの Si LET' },
};
const axis = () => axes[$('axis').value];
const number = (value) => value == null ? '—' : value === 0 ? '0' : value.toExponential(6);

function apply(node, values) {
  for (const field of fields(node)) {
    if (field.type === 'checkbox') field.checked = values[field.dataset.key];
    else field.value = values[field.dataset.key];
  }
}

function addRow(group, values) {
  const row = group.template.firstElementChild.cloneNode(true);
  if (values) apply(row, values);
  group.list.append(row);
  return row;
}

function syncForm() {
  const isFlux = $('exposure').value === 'flux';
  const isTable = $('model').value === 'table';
  $('weibull-settings').hidden = isTable;
  $('table-settings').hidden = !isTable;
  for (const node of bins.list.querySelectorAll('[data-flux]')) node.hidden = !isFlux;
  for (const node of bins.list.querySelectorAll('[data-fluence]')) node.hidden = isFlux;
  for (const node of $('spectrum').querySelectorAll('[data-unit]')) {
    const span = node.querySelector('span');
    span.dataset.base ??= span.textContent;
    const unit = node.dataset.unit === 'axis' ? axis().unit : 'cm⁻² s⁻¹ / (' + axis().unit + ')';
    span.textContent = span.dataset.base + ' (' + unit + ')';
  }
  for (const group of groups) {
    [...group.list.children].forEach((row, i) => {
      row.querySelector('legend').textContent = group.title + ' ' + (i + 1);
      row.querySelector('[data-remove]').disabled = group.list.children.length === group.min;
    });
    group.add.disabled = group.list.children.length >= limit;
  }
}

function readSpectrum() {
  return { settings: read(settings), response: read(response.querySelector('#weibull-settings')),
    model: $('model').value, interpolation: $('interpolation').value,
    ...Object.fromEntries(groups.map(({ name, list }) => [name, [...list.children].map(read)])) };
}

function validFields(node, state) {
  return state && fields(node).every((field) => {
    const value = state[field.dataset.key];
    if (field.type === 'checkbox') return typeof value === 'boolean';
    if (field.tagName === 'SELECT') return Boolean(option(field, value));
    return typeof value === 'string';
  });
}

function validState(state) {
  const s = state?.spectrum;
  return typeof state?.source === 'string' && validFields(settings, s?.settings)
    && validFields($('weibull-settings'), s.response) && option($('model'), s.model)
    && option($('interpolation'), s.interpolation)
    && groups.every(({ name, template, min }) => Array.isArray(s[name]) && s[name].length >= min
      && s[name].length <= limit && s[name].every((row) => validFields(template, row)));
}

function describe(before, after) {
  const changes = [];
  const compare = (node, a, b, prefix = '') => {
    for (const field of fields(node)) {
      const key = field.dataset.key;
      if (a?.[key] === b?.[key]) continue;
      const display = (value) => field.tagName === 'SELECT' ? option(field, value) ?? '未入力'
        : typeof value === 'boolean' ? (value ? '有効' : '無効') : value || '未入力';
      changes.push(prefix + label(field) + '：' + display(a?.[key]) + ' → ' + display(b?.[key]));
    }
  };
  const a = before.spectrum;
  const b = after.spectrum;
  compare(settings, a.settings, b.settings);
  compare($('weibull-settings'), a.response, b.response);
  for (const key of ['model', 'interpolation']) {
    if (a[key] !== b[key]) changes.push(label($(key)) + '：' + option($(key), a[key]) + ' → ' + option($(key), b[key]));
  }
  for (const { name, template, title } of groups) {
    for (let i = 0; i < Math.max(a[name].length, b[name].length); i++) {
      compare(template, a[name][i], b[name][i], title + ' ' + (i + 1) + '・');
    }
  }
  if (before.source !== after.source) changes.push(...rubyDiff(before.source, after.source));
  return changes;
}

function numeric(field, optional = false) {
  if (field.validity.badInput) throw new Error(label(field) + 'に数値を入力してください。');
  if (optional && !field.value) return null;
  if (!field.value) throw new Error(label(field) + 'を入力してください。');
  const value = Number(field.value);
  if (!Number.isFinite(value) || (value === 0 && /[1-9]/.test(field.value.split(/[eE]/)[0]))) {
    throw new Error(label(field) + 'は計算範囲外です。');
  }
  return value.toExponential();
}

function rubySource() {
  const count = get(settings, 'device_count').value;
  if (!/^[0-9]{1,20}$/.test(count) || BigInt(count) === 0n || BigInt(count) > 18446744073709551615n) {
    throw new Error('台数は 1 以上の整数で入力してください。');
  }
  const isFlux = $('exposure').value === 'flux';
  const mission = numeric(get(settings, 'mission'), !isFlux);
  const span = mission === null ? '' : ', ' + $('duration').value + ': ' + mission;
  const head = 'Radiation::SEERate.new(axis: :' + $('axis').value + ', device_count: "' + count +
    '", poisson: ' + get(settings, 'poisson').checked + span + ') do |r|';
  const val = (node, key) => numeric(get(node, key));
  const coord = (row) => axis().key + ': ' + val(row, 'coordinate');
  const curve = $('model').value === 'weibull'
    ? ['  r.weibull(' + fields($('weibull-settings')).map((field) => field.dataset.key + ': ' + numeric(field)).join(', ') + ')']
    : ['  r.table(interpolation: :' + $('interpolation').value + ') do |t|',
      ...[...points.list.children].map((row) => '    t.point(' + coord(row) + ', sigma_cm2: ' + val(row, 'sigma_cm2') + ')'),
      '  end'];
  const lines = [...bins.list.children].map((row) => '  r.bin(' + coord(row) +
    (isFlux ? ', bin_width: ' + val(row, 'bin_width') + ', flux_cm2_s: ' + val(row, 'flux_cm2_s')
      : ', fluence_cm2: ' + val(row, 'fluence_cm2')) + ')');
  return [head, ...curve, ...lines, 'end', ''].join('\n');
}

function show(screen, value) {
  const { input, result, model } = value.result;
  const set = (key, text) => { screen.output.querySelector('[data-' + key + ']').textContent = text; };
  const usedAxis = axes[input.axis];
  const isFlux = result.exposure === 'differential_flux';
  const contribution = isFlux ? '件/s/台' : '件/台';
  const exposure = isFlux ? 'cm⁻² s⁻¹' : 'cm⁻²';
  const duration = input.mission_days != null ? number(input.mission_days) + ' 日'
    : input.mission_years != null ? number(input.mission_years) + ' 年' : '期間フルエンスの集計期間';
  set('axis', usedAxis.title + ' (' + usedAxis.unit + ') ／ ' + duration + ' ／ ' + input.device_count + ' 台');
  set('exposure', '入力の全方向積算値：' + number(result.total_input_exposure) + ' ' + exposure + ' ／ ' + model);
  set('coverage', '未評価のビン：' + result.rows.filter((row) => row.coverage === 'unevaluated').length
    + ' 件 ／ 一部未評価：' + result.rows.filter((row) => row.coverage === 'partial').length
    + ' 件 ／ 未評価の積算値：' + number(result.unevaluated_exposure) + ' ' + exposure
    + ' ／ 入力に占める割合：' + (result.unevaluated_fraction === null ? '算出不可 (入力合計が0)'
      : number(100 * result.unevaluated_fraction) + ' %'));
  set('rate', isFlux ? [result.events_per_second_per_device, result.events_per_day_per_device,
    result.events_per_year_per_device].map(number).join(' ／ ') : '期間フルエンスからは算出しません。');
  set('expected', number(result.expected_events));
  set('probability', number(result.probability_at_least_one));
  set('coordinate', usedAxis.title + ' (' + usedAxis.unit + ')');
  set('integrated', '積算値 (' + exposure + ')');
  set('missing', '未評価の積算値 (' + exposure + ')');
  set('contribution', '寄与 (' + contribution + ')');
  set('cumulative', '評価済み寄与の累積 (' + contribution + ')');
  screen.output.querySelector('tbody').replaceChildren(...result.rows.map((row, i) => {
    const tr = document.createElement('tr');
    const status = { evaluated: '評価済み', partial: '一部未評価', unevaluated: '未評価' }[row.coverage];
    for (const text of [i + 1, number(row.coordinate), number(row.integrated_exposure),
      number(row.unevaluated_exposure), number(row.evaluation_coordinate), number(row.sigma_cm2), status, number(row.contribution_per_device),
      number(row.cumulative_per_device)]) tr.insertCell().textContent = text;
    return tr;
  }));
  screen.output.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(value.svg);
  screen.files = { svg: value.svg, csv: value.csv, json: JSON.stringify(value.result, null, 2) + '\n', rb: value.rb };
  screen.output.hidden = false;
}

function invalidate(screen) {
  clearTimeout(screen.timer);
  screen.controller?.abort();
  screen.files = undefined;
  screen.output.hidden = true;
  screen.output.querySelector('img').removeAttribute('src');
  screen.status.textContent = '';
}

async function run(panel) {
  const screen = screens.get(panel);
  const ruby = panel.id === 'ruby-panel';
  invalidate(screen);
  const controller = new AbortController();
  screen.controller = controller;
  try {
    if (!caps.worker || !caps.wasm) throw new Error('このブラウザーでは Worker または WebAssembly を利用できません。');
    const source = ruby ? input.value : rubySource();
    screen.status.textContent = '計算中です。';
    const result = await requestWorker('run', source, 5000, controller.signal, 'see-rate');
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
  const output = $('output-template').content.firstElementChild.cloneNode(true);
  panel.append(output);
  screens.set(panel, { output, status: panel.querySelector('[data-status]') });
}

addRow(points, { coordinate: '10', sigma_cm2: '1e-7' });
addRow(points, { coordinate: '20', sigma_cm2: '1e-7' });
addRow(bins, { coordinate: '12', bin_width: '2', flux_cm2_s: '50', fluence_cm2: '1e5' });
addRow(bins, { coordinate: '24', bin_width: '2', flux_cm2_s: '50', fluence_cm2: '1e5' });
syncForm();
editor.setSource(rubySource());
const readState = () => ({ spectrum: readSpectrum(), source: input.value });
const draft = createDraft('see-rate-convolution', $('storage-status'), (state) => {
  restore(state);
  draft.save(readState());
}, undefined, { scope: 'スペクトル、断面積、計算条件、Ruby を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) restore(initial);

function restore(state) {
  const s = state.spectrum;
  apply(settings, s.settings);
  apply($('weibull-settings'), s.response);
  $('model').value = s.model;
  $('interpolation').value = s.interpolation;
  for (const group of groups) {
    group.list.replaceChildren();
    for (const row of s[group.name]) addRow(group, row);
  }
  syncForm();
  editor.setSource(state.source);
  panels.forEach(schedule);
}

function changed(panel) {
  if (panel.id === 'spectrum') syncForm();
  draft.save(panel.id === 'spectrum' ? { spectrum: readSpectrum() } : { source: input.value });
  schedule(panel);
}

for (const group of groups) {
  group.add.addEventListener('click', () => {
    if (group.list.children.length >= limit) return;
    const row = addRow(group);
    changed($('spectrum'));
    row.querySelector('input').focus();
  });
  group.list.addEventListener('click', ({ target }) => {
    if (!target.matches('[data-remove]') || group.list.children.length <= group.min) return;
    target.closest('fieldset').remove();
    changed($('spectrum'));
    group.add.focus();
  });
}

for (const panel of panels) {
  const screen = screens.get(panel);
  panel.addEventListener('input', () => changed(panel));
  panel.addEventListener('toggle', () => {
    if (panel.open && auto.checked && !screen.files) schedule(panel);
  });
  panel.querySelector('form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    run(panel);
  });
  if (panel.id === 'ruby-panel') panel.querySelector('[data-run]').addEventListener('click', () => run(panel));
  for (const button of panel.querySelectorAll('[data-save]')) {
    button.disabled = !caps.download;
    button.addEventListener('click', () => {
      const key = button.dataset.save;
      const data = screen.files?.[key];
      if (data) downloadFile('see-rate-convolution' + formats[key][0], data, formats[key][1]);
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
  () => enableRubyWebMcp(caps.modelContext, 'radiation_see_rate', '入力スペクトルと断面積から SEE 発生率と期待件数を計算します。',
    async (source, signal) => (await requestWorker('run', source, 5000, signal, 'see-rate')).result));
