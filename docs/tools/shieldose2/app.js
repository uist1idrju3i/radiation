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
const source = $('ruby');
const auto = $('auto-run');
const caps = detectCapabilities();
const editor = createRubyEditor(source, $('highlighted'));
const consoleStatus = bindRubyConsole($('ruby-console'), $('clear-console'));
const showConsole = (status, log) => consoleStatus(status, log?.replace(/\n$/, '').split('\n')
  .map((line, index) => `${index + 1} | ${line}`).join('\n'));
const tool = 'shieldose2';
const screens = new Map();
const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
const selections = ['detector', 'geometry', 'nuclear', 'depth_unit'];
const spectra = [['solar_protons', '太陽陽子', 'solar_proton'], ['trapped_protons', '捕捉陽子', 'trapped_proton'], ['electrons', '捕捉電子', 'electron']];
const fields = [...selections, 'duration_s', 'depths', ...spectra.map(([key]) => key)];
const labels = ['検出材', '遮蔽形状', '陽子の核反応', '遮蔽厚の単位', '捕捉期間', '遮蔽厚', ...spectra.map(([, name]) => name)];
const columns = ['depth_g_cm2', 'solar_protons_rad', 'trapped_protons_rad', 'electrons_rad', 'bremsstrahlung_rad', 'total_rad'];
const option = (id, value) => Array.from($(id).options).find((item) => item.value === value);
const readForm = () => Object.fromEntries(fields.map((id) => [id, $(id).value]));
const readState = () => ({ form: readForm(), source: source.value });
const validState = (state) => typeof state?.source === 'string' && fields.every((id) =>
  typeof state.form?.[id] === 'string' && (!selections.includes(id) || option(id, state.form[id])));
const display = (value) => value === null ? '未評価' : Number(value.toPrecision(7)).toString();
const modelErrors = {
  'expected 1 to 71 aluminum depths': '遮蔽厚を1～71点入力してください。',
  'invalid mission duration': '捕捉期間には 0 より大きい値を入力してください。',
  'depths must increase and be within 0.000001 to 50 g/cm² of aluminum': '遮蔽厚は換算後の面密度で 0.000001～50 g/cm² の範囲とし、昇順で入力してください。',
  'invalid solar proton spectrum': '太陽陽子スペクトルの範囲、点数、並び順、微分値を確認してください。',
  'invalid trapped proton spectrum': '捕捉陽子スペクトルの範囲、点数、並び順、微分値を確認してください。',
  'invalid electron spectrum': '捕捉電子スペクトルの範囲、点数、並び順、微分値を確認してください。',
  'at least one spectrum is required': '少なくとも一つの入射スペクトルを入力してください。',
  'non-finite model result': '有限な線量を求められませんでした。入力スペクトルを確認してください。',
};

function describe(before, after) {
  return [...fields.flatMap((id, i) => {
    const a = before.form[id];
    const b = after.form[id];
    if (a === b) return [];
    if (id === 'depths' || spectra.some(([key]) => key === id)) {
      return [labels[i], ...rubyDiff(a, b)];
    }
    return [`${labels[i]}：${optionText(id, a) || '空欄'} → ${optionText(id, b) || '空欄'}`];
  }), ...rubyDiff(before.source, after.source)];
}

function optionText(id, value) {
  return selections.includes(id) ? option(id, value)?.textContent ?? value : value;
}

function numeric(text, name) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(Number(text))) {
    throw new Error(`${name}に有効な数字を入力してください。`);
  }
  return Number(text);
}

const lines = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

function rubySource() {
  const form = readForm();
  const duration = $('duration_s');
  if (duration.validity.badInput || !Number.isFinite(duration.valueAsNumber)) {
    throw new Error('捕捉期間に有効な数字を入力してください。');
  }
  const args = selections.map((id) => `${id}: :${form[id]}`).join(', ');
  return [`Radiation::SHIELDOSE2.new(${args}, duration_s: ${duration.valueAsNumber.toExponential()}) do |sd|`,
    ...lines(form.depths).map((s, i) => `  sd.depth(${numeric(s, `遮蔽厚 ${i + 1}行目`).toExponential()})`),
    ...spectra.flatMap(([id, label, method]) => lines(form[id]).map((s, i) => {
      const parts = s.split(',');
      const name = `${label} ${i + 1}行目`;
      if (parts.length !== 2) throw new Error(`${name}はエネルギーと微分値をカンマで区切ってください。`);
      const [energy, differential] = parts.map((part) => numeric(part.trim(), name));
      return `  sd.${method}(energy_mev: ${energy.toExponential()}, differential: ${differential.toExponential()})`;
    })), 'end', ''].join('\n');
}

function show(screen, { result, csv, rb, svg }) {
  const { output } = screen;
  output.querySelector('[data-context]').textContent = ['detector', 'geometry', 'nuclear']
    .map((id) => optionText(id, result.input[id])).join(' / ');
  output.querySelector('tbody').replaceChildren(...result.rows.map((row) => {
    const tr = document.createElement('tr');
    for (const key of columns) tr.insertCell().textContent = display(row[key]);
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
    const result = await requestWorker('run', code, 5000, controller.signal, tool);
    if (controller.signal.aborted) return;
    show(screen, result);
    screen.status.textContent = '計算結果を更新しました。';
    if (panel === ruby) {
      editor.showResult(code, result.highlighted);
      showConsole('計算しました。', result.log);
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    const message = modelErrors[error.message] ?? error.message;
    screen.status.textContent = message;
    if (panel === ruby) showConsole(message, error.log);
  }
}

function schedule(panel) {
  const screen = screens.get(panel);
  invalidate(screen);
  if (auto.checked && panel.open) screen.timer = setTimeout(() => run(panel), 250);
}

function restoreForm(form) {
  for (const field of fields) $(field).value = form[field];
  schedule(lookup);
}

function restoreRuby(code) {
  editor.setSource(code);
  schedule(ruby);
}

for (const panel of [lookup, ruby]) {
  const output = $('output-template').content.firstElementChild.cloneNode(true);
  panel.append(output);
  const screen = { output, status: panel.querySelector('[data-status]') };
  screens.set(panel, screen);
  panel.addEventListener('input', () => {
    draft.save(panel === lookup ? { form: readForm() } : { source: source.value });
    schedule(panel);
  });
  panel.addEventListener('toggle', () => {
    if (panel.open && auto.checked && !screen.files) schedule(panel);
  });
  for (const button of output.querySelectorAll('[data-save]')) {
    button.disabled = !caps.download;
    button.addEventListener('click', () => {
      const key = button.dataset.save;
      if (screen.files?.[key]) downloadFile(tool + formats[key][0], screen.files[key], formats[key][1]);
    });
  }
}
editor.setSource(rubySource());
const draft = createDraft(tool, $('storage-status'), (state) => {
  restoreForm(state.form);
  restoreRuby(state.source);
  draft.save(readState());
}, undefined, { scope: '計算フォームと Ruby を復元します。', valid: validState, describe });
draft.initialize(readState());
const initial = draft.load();
if (validState(initial)) {
  restoreForm(initial.form);
  restoreRuby(initial.source);
}
draft.sync((state) => {
  if (JSON.stringify(state.form) !== JSON.stringify(readForm())) restoreForm(state.form);
  if (state.source !== source.value) restoreRuby(state.source);
});

lookup.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); run(lookup); });
ruby.querySelector('[data-run]').addEventListener('click', () => run(ruby));
for (const link of document.querySelectorAll('.tool-workflow a')) {
  link.addEventListener('click', () => { $(link.hash.slice(1)).open = true; });
}
const linked = $(location.hash.slice(1));
if (screens.has(linked)) linked.open = true;
bindAutoRecalc(auto, $('auto-status'), (enabled) => {
  for (const [panel, screen] of screens) {
    if (enabled && !screen.files) schedule(panel);
    else if (!enabled) clearTimeout(screen.timer);
  }
});
bindWebMcpPreference($('webmcp'), $('mcp-status'), Boolean(caps.modelContext && caps.wasm && caps.worker),
  () => enableRubyWebMcp(caps.modelContext, 'radiation_shieldose2', 'SHIELDOSE-2 で遮蔽厚ごとの吸収線量を計算します。',
    async (code, signal) => (await requestWorker('run', code, 5000, signal, tool)).result));
