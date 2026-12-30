import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const formPanel = $('lookup');
const rubyPanel = $('ruby-panel');
const panels = [formPanel, rubyPanel];
const input = $('ruby');
const auto = $('auto-run');
const caps = detectCapabilities();
const editor = createRubyEditor(input, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const screens = new Map();
const limit = 64;
const modes = ['none', 'thickness_mm', 'areal_density_g_cm2'];
const domains = { electron: '0.01～1,000', proton: '0.001～10,000', alpha: '0.001～1,000' };
const materials = { al: 'Al', si: 'Si', water: '水（液体）' };
const statuses = { evaluated: '算出', below_domain: '表の下限未満（未評価）', stopped: '板内で停止（CSDA）' };
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const number = (x) => x == null ? '—' : x === 0 ? '0' : Number(x.toPrecision(5)).toString();
const option = (id, value) => [...$(id).options].find((item) => item.value === value)?.textContent;

function addEnergy(value = '') {
  const row = $('energy-template').content.firstElementChild.cloneNode(true);
  row.querySelector('input').value = value;
  $('energies').append(row);
  return row;
}

function syncForm() {
  const mode = $('degrader-mode').value;
  $('degrader-label').hidden = mode === 'none';
  $('degrader-unit').textContent = option('degrader-mode', mode);
  $('degrader').disabled = mode === 'none';
  $('domain').textContent = `入射運動エネルギー：${domains[$('particle').value]} MeV（粒子1個当たり、外挿なし）`;
  const rows = [...$('energies').children];
  rows.forEach((row, i) => {
    row.querySelector('span').textContent = `エネルギー ${i + 1} (MeV)`;
    row.querySelector('button').disabled = rows.length === 1;
  });
  $('add-energy').disabled = rows.length >= limit;
}

function readForm() {
  return { particle: $('particle').value, material: $('material').value, mode: $('degrader-mode').value,
    degrader: $('degrader').value, energies: [...$('energies').querySelectorAll('input')].map(({ value }) => value) };
}

const readState = () => ({ lookup: readForm(), source: input.value });
const textInput = (value) => typeof value === 'string' && value.length <= 128;
function validState(state) {
  const s = state?.lookup;
  return s && Object.hasOwn(domains, s.particle) && Object.hasOwn(materials, s.material) && modes.includes(s.mode)
    && textInput(s.degrader) && Array.isArray(s.energies) && s.energies.length > 0 && s.energies.length <= limit
    && s.energies.every(textInput) && typeof state.source === 'string' && state.source.length <= 65536;
}

function describe(before, after) {
  const a = before.lookup;
  const b = after.lookup;
  const changes = [];
  const add = (name, x, y) => { if (x !== y) changes.push(`${name}：${x || '空欄'} → ${y || '空欄'}`); };
  add('粒子', option('particle', a.particle), option('particle', b.particle));
  add('材料', materials[a.material], materials[b.material]);
  add('板の指定', option('degrader-mode', a.mode), option('degrader-mode', b.mode));
  add('板の入力値', a.degrader, b.degrader);
  for (let i = 0; i < Math.max(a.energies.length, b.energies.length); i += 1) {
    add(`エネルギー ${i + 1}`, a.energies[i] ?? '行なし', b.energies[i] ?? '行なし');
  }
  return [...changes, ...rubyDiff(before.source, after.source)];
}

function numeric(field, label, minimum) {
  if (field.validity?.badInput) throw new Error(`${label}に有効な数字を入力してください。`);
  const value = field.valueAsNumber;
  if (!Number.isFinite(value) || value < minimum) throw new Error(`${label}に有効な数字を入力してください。`);
  return value;
}

function rubySource() {
  const { particle, material, mode } = readForm();
  const energies = [...$('energies').querySelectorAll('input')].map((field, i) =>
    `  s.energy(mev: ${numeric(field, `エネルギー ${i + 1}`, 0)})`);
  const plate = mode === 'none' ? [] : [`  s.degrader(${mode}: ${numeric($('degrader'), '板の値', 0)})`];
  return [`Radiation::STAR.new(particle: :${particle}, material: :${material}) do |s|`, ...energies, ...plate, 'end', ''].join('\n');
}

function show(screen, value) {
  const { result: snapshot, svg, csv, rb } = value;
  const { result, input: spec } = snapshot;
  const output = screen.output;
  output.querySelector('[data-model]').textContent = `${result.model} 1.2 / ${materials[spec.material]}、密度 ${result.density_g_cm3} g/cm³、参照範囲 ${result.min_energy_mev}～${result.max_energy_mev} MeV`;
  output.querySelector('[data-degrader]').textContent = result.degrader_g_cm2 == null ? '板の指定なし'
    : `板の面密度：${number(result.degrader_g_cm2)} g/cm²。残りの飛程が正でも表の下限に届かない場合は、エネルギーを外挿しません。`;
  const rows = result.rows.map((row) => {
    const tr = document.createElement('tr');
    for (const x of [row.energy_mev, row.stopping_mev_cm2_g, row.csda_g_cm2, row.csda_mm,
      row.residual?.energy_mev, row.residual?.csda_g_cm2]) {
      const cell = tr.insertCell();
      cell.className = 'tool-number';
      cell.textContent = number(x);
    }
    tr.insertCell().textContent = row.residual ? statuses[row.residual.status] : '指定なし';
    return tr;
  });
  output.querySelector('tbody').replaceChildren(...rows);
  output.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  screen.files = { svg, csv, rb, json: JSON.stringify(snapshot, null, 2) + '\n' };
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
  const ruby = panel === rubyPanel;
  invalidate(screen);
  const controller = new AbortController();
  screen.controller = controller;
  try {
    if (!caps.worker || !caps.wasm) throw new Error('このブラウザーでは Worker または WebAssembly を利用できません。');
    const source = ruby ? input.value : rubySource();
    screen.status.textContent = '計算中です。';
    const value = await requestWorker('run', source, 5000, controller.signal, 'star');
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

addEnergy('10');
addEnergy('20');
syncForm();
editor.setSource(rubySource());
const draft = createDraft('nist-star', $('storage-status'), (state) => {
  restore(state);
  draft.save(readState());
}, undefined, { scope: '粒子、材料、エネルギー、板の設定、Ruby を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) restore(initial);

function restore(state) {
  const s = state.lookup;
  $('particle').value = s.particle;
  $('material').value = s.material;
  $('degrader-mode').value = s.mode;
  $('degrader').value = s.degrader;
  $('energies').replaceChildren();
  s.energies.forEach(addEnergy);
  syncForm();
  editor.setSource(state.source);
  panels.forEach(schedule);
}

function changed(panel) {
  if (panel === formPanel) syncForm();
  draft.save(panel === formPanel ? { lookup: readForm() } : { source: input.value });
  schedule(panel);
}

$('add-energy').addEventListener('click', () => {
  if ($('energies').children.length >= limit) return;
  const row = addEnergy();
  changed(formPanel);
  row.querySelector('input').focus();
});
$('energies').addEventListener('click', ({ target }) => {
  if (!target.matches('[data-remove]') || $('energies').children.length <= 1) return;
  target.parentElement.remove();
  changed(formPanel);
  $('add-energy').focus();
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
      if (screen.files?.[key]) downloadFile('nist-star' + formats[key][0], screen.files[key], formats[key][1]);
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
  () => enableRubyWebMcp(caps.modelContext, 'radiation_nist_star', 'NIST STAR の阻止能、飛程、残存エネルギーを求めます。',
    async (source, signal) => (await requestWorker('run', source, 5000, signal, 'star')).result));
