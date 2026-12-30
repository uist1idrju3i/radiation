import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const fields = (node) => [...node.querySelectorAll('[data-key]')];
const read = (node) => Object.fromEntries(fields(node).map(({ dataset, value }) => [dataset.key, value]));
const panels = [$('spectrum'), $('ruby-panel')];
const bins = $('bins');
const reference = $('reference');
const binTemplate = $('bin-template').content;
const auto = $('auto-run');
const input = $('ruby');
const caps = detectCapabilities();
const editor = createRubyEditor(input, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const limit = 64;
const screens = new Map();
const materialLabel = (value) => labelFor(reference.querySelector('[data-key="material"]'), value);
const particleLabel = (value) => labelFor(binTemplate.querySelector('[data-key="particle"]'), value);
const number = (value) => value === 0 ? '0' : value.toExponential(6);

function labelFor(field, value) {
  return [...field.options].find((option) => option.value === value)?.textContent ?? '未入力';
}

function apply(node, values) {
  for (const field of fields(node)) field.value = values[field.dataset.key];
}

function addBin(values) {
  const row = binTemplate.firstElementChild.cloneNode(true);
  if (values) apply(row, values);
  bins.append(row);
  return row;
}

function numberBins() {
  [...bins.children].forEach((row, i) => {
    row.querySelector('legend').textContent = 'ビン ' + (i + 1);
    row.querySelector('[data-remove]').disabled = bins.children.length === 1;
  });
  $('add-bin').disabled = bins.children.length >= limit;
}

function readSpectrum() {
  return { reference: read(reference), bins: [...bins.children].map(read) };
}

function validFields(node, state) {
  return state && fields(node).every((field) => {
    const value = state[field.dataset.key];
    return typeof value === 'string' && (field.tagName !== 'SELECT' || labelFor(field, value) !== '未入力');
  });
}

function validState(state) {
  return typeof state?.source === 'string' && validFields(reference, state.spectrum?.reference)
    && Array.isArray(state.spectrum.bins) && state.spectrum.bins.length >= 1 && state.spectrum.bins.length <= limit
    && state.spectrum.bins.every((row) => validFields(binTemplate, row));
}

function describe(before, after) {
  const changes = [];
  const compare = (node, a, b, prefix) => {
    for (const field of fields(node)) {
      const key = field.dataset.key;
      if (a?.[key] === b?.[key]) continue;
      const display = (value) => field.tagName === 'SELECT' ? labelFor(field, value) : value || '未入力';
      changes.push(prefix + field.parentElement.firstChild.textContent.trim() + '：' + display(a?.[key]) + ' → ' + display(b?.[key]));
    }
  };
  compare(reference, before.spectrum.reference, after.spectrum.reference, '');
  const a = before.spectrum.bins;
  const b = after.spectrum.bins;
  for (let i = 0; i < Math.max(a.length, b.length); i++) compare(binTemplate, a[i], b[i], 'ビン ' + (i + 1) + '・');
  if (before.source !== after.source) changes.push(...rubyDiff(before.source, after.source));
  return changes;
}

function rubySource() {
  const args = (node, prefix) => fields(node).map((field) => {
    const key = field.dataset.key;
    if (field.tagName === 'SELECT') return key + ': :' + field.value;
    const label = prefix + field.parentElement.firstChild.textContent.trim();
    if (field.validity?.badInput) throw new Error(label + 'に数値を入力してください。');
    if (!field.value) throw new Error(label + 'を入力してください。');
    const value = Number(field.value);
    if (!Number.isFinite(value) || (value === 0 && /[1-9]/.test(field.value.split(/[eE]/)[0]))) {
      throw new Error(label + 'は計算範囲外です。');
    }
    return key + ': ' + value.toExponential();
  }).join(', ');
  const rows = [...bins.children].map((bin, i) => '  ddd.bin(' + args(bin, 'ビン ' + (i + 1) + '・') + ')');
  return ['Radiation::DDD.new(' + args(reference, '') + ') do |ddd|', ...rows, 'end', ''].join('\n');
}

function show(screen, value) {
  const { input, result } = value.result;
  const ref = input.reference;
  const output = screen.output;
  output.querySelector('[data-reference]').textContent =
    '対象材料：' + materialLabel(input.material) + ' ／ 参照：' + particleLabel(ref.particle)
    + ' ' + number(ref.energy_mev) + ' MeV、NIEL ' + number(ref.niel_mev_cm2_g) + ' MeV·cm²/g';
  output.querySelector('[data-ddd]').textContent = number(result.ddd_mev_g);
  output.querySelector('[data-equivalent]').textContent = number(result.equivalent_fluence_cm2);
  output.querySelector('tbody').replaceChildren(...result.rows.map((row, i) => {
    const tr = document.createElement('tr');
    const b = row.bin;
    for (const text of [i + 1, particleLabel(b.particle), ...[b.energy_mev, b.fluence_cm2, b.niel_mev_cm2_g,
      row.ddd_mev_g, row.relative_damage, row.equivalent_fluence_cm2, row.cumulative_equivalent_fluence_cm2].map(number)]) {
      tr.insertCell().textContent = text;
    }
    return tr;
  }));
  output.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(value.svg);
  screen.files = { svg: value.svg, csv: value.csv, json: JSON.stringify(value.result, null, 2) + '\n', rb: value.rb };
  output.hidden = false;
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
    const result = await requestWorker('run', source, 5000, controller.signal, 'ddd');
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
  for (const tip of output.querySelectorAll('[data-tip]')) {
    tip.id = panel.id + '-' + tip.dataset.tip + '-tip';
    tip.previousElementSibling.setAttribute('aria-describedby', tip.id);
  }
  panel.append(output);
  screens.set(panel, { output, status: panel.querySelector('[data-status]') });
}

addBin({ particle: 'proton', energy_mev: '10', fluence_cm2: '1e8', niel_mev_cm2_g: '0.005' });
addBin({ particle: 'proton', energy_mev: '20', fluence_cm2: '2e7', niel_mev_cm2_g: '0.004' });
numberBins();
editor.setSource(rubySource());
const readState = () => ({ spectrum: readSpectrum(), source: input.value });
const draft = createDraft('ddd-niel', $('storage-status'), (state) => {
  restore(state);
  draft.save(readState());
}, undefined, { scope: 'スペクトル、参照条件、Ruby の入力を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) restore(initial);

function restore(state) {
  apply(reference, state.spectrum.reference);
  bins.replaceChildren();
  state.spectrum.bins.forEach(addBin);
  numberBins();
  editor.setSource(state.source);
  panels.forEach(schedule);
}

function changed(panel) {
  draft.save(panel.id === 'spectrum' ? { spectrum: readSpectrum() } : { source: input.value });
  schedule(panel);
}

$('add-bin').addEventListener('click', () => {
  if (bins.children.length >= limit) return;
  const row = addBin();
  numberBins();
  changed($('spectrum'));
  row.querySelector('input').focus();
});
bins.addEventListener('click', ({ target }) => {
  if (!target.matches('[data-remove]') || bins.children.length <= 1) return;
  target.closest('fieldset').remove();
  numberBins();
  changed($('spectrum'));
  $('add-bin').focus();
});

for (const panel of panels) {
  const screen = screens.get(panel);
  panel.addEventListener('input', (event) => {
    if (event.target.validity?.badInput && event.target.type === 'number') {
      schedule(panel);
      return;
    }
    changed(panel);
  });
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
      if (data) downloadFile('ddd-niel' + formats[key][0], data, formats[key][1]);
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
  () => enableRubyWebMcp(caps.modelContext, 'radiation_ddd_niel', 'DDD と参照条件付き等価フルエンスを Ruby の条件から計算します。',
    async (source, signal) => (await requestWorker('run', source, 5000, signal, 'ddd')).result));
