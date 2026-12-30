import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const lookup = $('lookup');
const ruby = $('ruby-panel');
const panels = [lookup, ruby];
const source = $('ruby');
const auto = $('auto-run');
const caps = detectCapabilities();
const editor = createRubyEditor(source, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const screens = new Map();
const domains = { ae8_min: '0.04～6.99984375', ae8_max: '0.04～6.99984375', ap8_min: '0.1～400', ap8_max: '0.1～400' };
const labels = { ae8_min: 'AE-8 MIN', ae8_max: 'AE-8 MAX', ap8_min: 'AP-8 MIN', ap8_max: 'AP-8 MAX' };
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const limit = 64;
const energies = () => [...$('energies').querySelectorAll('input')];
const display = (x) => x == null ? '—' : Number(x.toPrecision(7)).toString();

function addEnergy(value = '') {
  const row = $('energy-template').content.firstElementChild.cloneNode(true);
  const field = row.querySelector('input');
  field.value = value;
  $('energies').append(row);
  return field;
}

function syncForm() {
  $('domain').textContent = `このマップのエネルギー範囲：${domains[$('model').value]} MeV（外挿なし）`;
  const rows = [...$('energies').children];
  rows.forEach((row, i) => {
    row.querySelector('span').textContent = `エネルギー ${i + 1} (MeV)`;
    row.querySelector('button').disabled = rows.length === 1;
  });
  $('add-energy').disabled = rows.length >= limit;
}

const readForm = () => ({ model: $('model').value, l: $('l-shell').value, b: $('b-b0').value,
  energies: energies().map(({ value }) => value) });
const readState = () => ({ form: readForm(), source: source.value });
const textInput = (value) => typeof value === 'string';

function validState(state) {
  const form = state?.form;
  return form && Object.hasOwn(domains, form.model) && textInput(form.l) && textInput(form.b)
    && Array.isArray(form.energies) && form.energies.length > 0 && form.energies.length <= limit
    && form.energies.every(textInput) && typeof state.source === 'string';
}

function describe(before, after) {
  const a = before.form;
  const b = after.form;
  const changes = [];
  const add = (name, x, y) => { if (x !== y) changes.push(`${name}：${x || '空欄'} → ${y || '空欄'}`); };
  add('モデル', labels[a.model], labels[b.model]);
  add('L', a.l, b.l);
  add('B/B₀', a.b, b.b);
  for (let i = 0; i < Math.max(a.energies.length, b.energies.length); i += 1) {
    add(`エネルギー ${i + 1} (MeV)`, a.energies[i] ?? '行なし', b.energies[i] ?? '行なし');
  }
  return [...changes, ...rubyDiff(before.source, after.source)];
}

function numeric(input, label) {
  if (input.validity?.badInput || !Number.isFinite(input.valueAsNumber)) {
    throw new Error(`${label}に有効な数字を入力してください。`);
  }
  return input.valueAsNumber;
}

function rubySource() {
  const model = $('model').value;
  const l = numeric($('l-shell'), 'L');
  const b = numeric($('b-b0'), 'B/B₀');
  return [`Radiation::AE8AP8.new(model: :${model}, l_shell: ${l}, b_b0: ${b}) do |b|`,
    ...energies().map((input, i) => `  b.energy(${numeric(input, `エネルギー ${i + 1}`)})`), 'end', ''].join('\n');
}

function show(screen, { result, csv, rb, svg }) {
  const { spectrum, input, model } = result;
  const { output } = screen;
  output.querySelector('[data-model]').textContent = `${model} / L = ${input.l_shell}、B/B₀ = ${input.b_b0} / マップのエネルギー範囲：${spectrum.min_energy_mev}～${spectrum.max_energy_mev} MeV`;
  output.querySelector('tbody').replaceChildren(...spectrum.rows.map((row) => {
    const tr = document.createElement('tr');
    for (const value of [row.energy_mev, row.integral_cm2_s, row.upper_energy_mev, row.differential_cm2_s_mev]) {
      tr.insertCell().textContent = display(value);
    }
    return tr;
  }));
  output.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  screen.files = { csv, svg, rb, json: JSON.stringify(result, null, 2) + '\n' };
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
  invalidate(screen);
  const controller = new AbortController();
  screen.controller = controller;
  try {
    if (!caps.worker || !caps.wasm) throw new Error('このブラウザーでは Worker または WebAssembly を利用できません。');
    const code = panel === ruby ? source.value : rubySource();
    screen.status.textContent = '計算中です。';
    const result = await requestWorker('run', code, 5000, controller.signal, 'ae8-ap8');
    if (controller.signal.aborted) return;
    show(screen, result);
    screen.status.textContent = '計算結果を更新しました。';
    if (panel === ruby) {
      editor.showResult(code, result.highlighted);
      consoleStatus('計算しました。', result.log);
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    screen.status.textContent = error.message;
    if (panel === ruby) consoleStatus(error.message, error.log);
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

['2', '10', '20', '50'].forEach(addEnergy);
syncForm();
editor.setSource(rubySource());
const draft = createDraft('ae8-ap8', $('storage-status'), (state) => {
  restore(state);
  draft.save(readState());
}, undefined, { scope: 'モデル、L、B/B₀、エネルギー、Ruby を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) restore(initial);
draft.sync((state) => {
  if (JSON.stringify(state.form) !== JSON.stringify(readForm())) restoreForm(state.form);
  if (state.source !== source.value) restoreRuby(state.source);
});

function restore(state) {
  restoreForm(state.form);
  restoreRuby(state.source);
}

function restoreForm(form) {
  $('model').value = form.model;
  $('l-shell').value = form.l;
  $('b-b0').value = form.b;
  $('energies').replaceChildren();
  form.energies.forEach(addEnergy);
  syncForm();
  schedule(lookup);
}

function restoreRuby(code) {
  editor.setSource(code);
  schedule(ruby);
}

function changed(panel) {
  if (panel === lookup) syncForm();
  draft.save(panel === lookup ? { form: readForm() } : { source: source.value });
  schedule(panel);
}

$('add-energy').addEventListener('click', () => {
  if (energies().length >= limit) return;
  const field = addEnergy();
  changed(lookup);
  field.focus();
});
$('energies').addEventListener('click', ({ target }) => {
  if (!target.matches('[data-remove]') || energies().length <= 1) return;
  target.parentElement.remove();
  changed(lookup);
  $('add-energy').focus();
});
lookup.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); run(lookup); });
ruby.querySelector('[data-run]').addEventListener('click', () => run(ruby));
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
      if (screen.files?.[key]) downloadFile('ae8-ap8' + formats[key][0], screen.files[key], formats[key][1]);
    });
  }
}
for (const link of document.querySelectorAll('.tool-workflow a')) {
  link.addEventListener('click', () => { $(link.hash.slice(1)).open = true; });
}
const linked = $(location.hash.slice(1));
if (panels.includes(linked)) linked.open = true;
bindAutoRecalc(auto, $('auto-status'), (enabled) => {
  if (enabled) panels.filter((panel) => !screens.get(panel).files).forEach(schedule);
  else panels.forEach((panel) => clearTimeout(screens.get(panel).timer));
});
bindWebMcpPreference($('webmcp'), $('mcp-status'), Boolean(caps.modelContext && caps.wasm && caps.worker),
  () => enableRubyWebMcp(caps.modelContext, 'radiation_ae8_ap8', 'NASA AE-8/AP-8 の捕捉粒子フラックスを計算します。',
    async (code, signal) => (await requestWorker('run', code, 5000, signal, 'ae8-ap8')).result));
