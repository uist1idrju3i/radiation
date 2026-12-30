import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { detectCapabilities } from '../lib/capabilities.js';
import { downloadFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, rubyDiff } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const $ = (id) => document.getElementById(id);
const fields = (container) => [...container.querySelectorAll('[data-key]')];
const formValues = (container) => Object.fromEntries(fields(container).map((input) => [input.dataset.key, input.value]));
const ids = ['units', 'let', 'margin', 'ruby-panel'];
const auto = $('auto-run');
const caseList = $('margin-cases');
const input = $('ruby');
const editor = createRubyEditor(input, $('highlighted'));
const showConsole = bindRubyConsole($('ruby-console'), $('clear-console'));
const caps = detectCapabilities();
const limit = 32;
const operations = { dose: '線量換算', areal_density: '面密度換算', ionizing_estimate: '線量概算', margin: 'TID マージン' };
const materials = { si: 'Si', si_o2: 'SiO₂', al: 'Al' };
const units = { gy: 'Gy', rad: 'rad', krad: 'krad' };
const screens = Object.fromEntries(ids.map((id) => [id, { panel: $(id) }]));
const sample = [
  'Radiation::TID.new do |tid|',
  '  tid.dose(material: :si, value: 1, from: :krad, to: :gy)',
  '  tid.areal_density(density_g_cm3: 2.7, thickness_mm: 1)',
  '  tid.ionizing_estimate(material: :si, let_mev_cm2_mg: 10, fluence_cm2: 1e7)',
  '  tid.margin(material: :si, design_dose: 40, design_unit: :gy, rdm: 1.5, tested_dose: 6, tested_unit: :krad, tested_material: :si)',
  'end',
].join('\n') + '\n';

function addCase(values) {
  const row = $('margin-template').content.firstElementChild.cloneNode(true);
  if (values) setFields(row, values);
  caseList.append(row);
}

function numberCases() {
  const rows = [...caseList.children];
  rows.forEach((row, i) => {
    row.querySelector('legend').textContent = '条件 ' + (i + 1);
    row.querySelector('[data-remove]').disabled = rows.length === 1;
    for (const tip of row.querySelectorAll('[role="tooltip"]')) {
      const key = tip.dataset.tip ?? tip.id;
      tip.dataset.tip = key;
      tip.id = 'case-' + (i + 1) + '-' + key;
      tip.previousElementSibling.setAttribute('aria-describedby', tip.id);
    }
  });
  $('add-case').disabled = rows.length >= limit;
}

function setFields(container, values) {
  for (const field of fields(container)) {
    const value = values?.[field.dataset.key];
    if (typeof value !== 'string') continue;
    if (field.tagName !== 'SELECT' || [...field.options].some((o) => o.value === value)) field.value = value;
  }
}

function readState(id) {
  if (id === 'margin') return [...caseList.children].map(formValues);
  return id === 'ruby-panel' ? input.value : formValues($(id));
}

function describeDiff(previous, current) {
  const changes = [];
  function compare(container, before, after, prefix = '') {
    for (const field of fields(container)) {
      const key = field.dataset.key;
      const label = field.parentElement.firstChild.textContent.trim();
      const display = (value) => field.tagName === 'SELECT'
        ? ([...field.options].find((item) => item.value === value)?.textContent ?? '未入力')
        : value || '未入力';
      if (before?.[key] !== after?.[key]) changes.push(prefix + label + '：' + display(before?.[key]) + ' → ' + display(after?.[key]));
    }
  }
  compare($('units'), previous.units, current.units);
  compare($('let'), previous.let, current.let);
  for (let i = 0; i < Math.max(previous.margin.length, current.margin.length); i++) {
    compare($('margin-template').content, previous.margin[i], current.margin[i], '条件 ' + (i + 1) + '・');
  }
  if (previous['ruby-panel'] !== current['ruby-panel']) changes.push(...rubyDiff(previous['ruby-panel'], current['ruby-panel']));
  return changes;
}

function validState(state) {
  return state && typeof state['ruby-panel'] === 'string' && state.units && state.let
    && Array.isArray(state.margin) && state.margin.length > 0 && state.margin.length <= limit;
}

function restore(state, save = false) {
  setFields($('units'), state.units);
  setFields($('let'), state.let);
  caseList.replaceChildren();
  state.margin.forEach(addCase);
  numberCases();
  editor.setSource(state['ruby-panel']);
  if (save) draft.save(Object.fromEntries(ids.map((id) => [id, readState(id)])));
  ids.forEach(schedule);
}

addCase();
numberCases();
editor.setSource(sample);

const draft = createDraft('tid-rdm', $('storage-status'), (state) => restore(state, true), undefined, {
  scope: '線量と面密度、LET、TID マージンの入力と Ruby を復元します。',
  valid: validState,
  describe: describeDiff,
});
draft.initialize(Object.fromEntries(ids.map((id) => [id, readState(id)])));
const initial = draft.load();
if (validState(initial)) restore(initial);

function quantity(text, label, optional = false) {
  if (text === '') {
    if (optional) return 'nil';
    throw new Error(label + 'を入力してください。');
  }
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error(label + 'を有限の数値で入力してください。');
  // A Float literal avoids the fixed-size mruby Integer range; reject numerical underflow.
  if (value === 0 && /[1-9]/.test(text.split(/[eE]/)[0])) throw new Error(label + 'が計算範囲外です。');
  return value.toExponential();
}

function symbol(value, allowed) {
  if (!Object.hasOwn(allowed, value)) throw new Error('材料と単位を選んでください。');
  return ':' + value;
}

function rubySource(id) {
  for (const field of fields($(id))) {
    if (field.validity?.badInput) {
      throw new Error(field.labels[0].textContent.trim() + 'を有効な数値で入力してください。');
    }
  }
  const v = readState(id);
  const m = (material) => symbol(material, materials);
  const u = (unit) => symbol(unit, units);
  const n = quantity;
  let lines;
  if (id === 'units') {
    lines = [];
    if (v['dose-value'] !== '') {
      lines.push('tid.dose(material: ' + m(v['dose-material']) + ', value: ' + n(v['dose-value'], '吸収線量')
        + ', from: ' + u(v.from) + ', to: ' + u(v.to) + ')');
    }
    if (v.thickness_mm !== '' || v.areal_g_cm2 !== '') {
      lines.push('tid.areal_density(density_g_cm3: ' + n(v.density_g_cm3, '密度') + ', thickness_mm: '
        + n(v.thickness_mm, '厚さ', true) + ', areal_g_cm2: ' + n(v.areal_g_cm2, '面密度', true) + ')');
    }
    if (!lines.length) throw new Error('吸収線量、厚さ、面密度のいずれかを入力してください。');
  } else if (id === 'let') {
    lines = ['tid.ionizing_estimate(material: ' + m(v.material)
      + ', let_mev_cm2_mg: ' + n(v.let_mev_cm2_mg, 'LET') + ', fluence_cm2: ' + n(v.fluence_cm2, 'フルエンス') + ')'];
  } else if (id === 'margin') {
    lines = v.map((row) => 'tid.margin(material: ' + m(row.material) + ', shielding_mm: ' + n(row.shielding_mm, '遮蔽厚', true)
      + ', design_dose: ' + n(row.design_gy, '予測線量') + ', design_unit: ' + u(row.design_unit)
      + ', output_unit: ' + u(row.output_unit) + ', rdm: ' + n(row.rdm, '要求 RDM')
      + ', eldrs_factor: ' + n(row.eldrs_factor, 'ELDRS 係数') + ', lot_factor: ' + n(row.lot_factor, 'ロット係数')
      + ', tested_dose: ' + n(row.tested_gy, '試験線量', true) + ', tested_unit: ' + u(row.tested_unit) + ', tested_material: '
      + (row.tested_gy === '' || row.tested_material === '' ? 'nil' : m(row.tested_material)) + ')');
  } else {
    return v;
  }
  return 'Radiation::TID.new do |tid|\n  ' + lines.join('\n  ') + '\nend\n';
}

const format = (value) => String(value);
function resultFields(row) {
  const unit = (label) => label + '(' + materials[row.material] + ')';
  switch (row.op) {
    case 'dose': return [['換算後の線量', format(row.value) + ' ' + unit(units[row.unit])]];
    case 'areal_density': return [['厚さ', format(row.thickness_mm) + ' mm'], ['面密度', format(row.areal_g_cm2) + ' g/cm²']];
    case 'ionizing_estimate': return [['概算線量', format(row.gy) + ' ' + unit('Gy')], ['概算線量', format(row.rad) + ' ' + unit('rad')]];
    case 'margin': {
      const doseUnit = unit(units[row.unit]);
      const fields = [['必要試験線量', format(row.required_dose) + ' ' + doseUnit]];
      if (row.shielding_mm != null) fields.unshift(['遮蔽厚', format(row.shielding_mm) + ' mm']);
      if (row.tested_dose == null) fields.push(['線量の比較', '試験線量なし']);
      else fields.push(['試験線量', format(row.tested_dose) + ' ' + doseUnit],
        ['達成 RDM（試験線量 ÷ 予測線量）', format(row.achieved_rdm)], ['試験線量 − 必要線量', format(row.margin_dose) + ' ' + doseUnit],
        ['線量の比較', row.meets_level ? '必要線量以上' : '必要線量未満']);
      return fields;
    }
    default: return [];
  }
}

function show(screen, value, source) {
  const output = screen.panel.querySelector('[data-output]');
  const body = output.querySelector('tbody');
  const rows = value.result.rows.flatMap((row, i) => resultFields(row).map(([name, result]) => {
    const tr = document.createElement('tr');
    for (const text of [(i + 1) + '・' + operations[row.op], name, result]) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.append(td);
    }
    return tr;
  }));
  body.replaceChildren(...rows);
  output.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(value.svg);
  screen.export = { svg: value.svg, csv: value.csv, json: JSON.stringify(value.result, null, 2) + '\n', rb: source };
  output.hidden = false;
}

function invalidate(screen) {
  clearTimeout(screen.timer);
  screen.controller?.abort();
  screen.controller = undefined;
  screen.panel.querySelector('[data-output]').hidden = true;
  screen.panel.querySelector('img').removeAttribute('src');
  screen.export = undefined;
  screen.panel.querySelector('[data-status]').textContent = '';
}

async function run(id) {
  const screen = screens[id];
  invalidate(screen);
  const controller = new AbortController();
  screen.controller = controller;
  const status = screen.panel.querySelector('[data-status]');
  try {
    if (!caps.worker || !caps.wasm) throw new Error('このブラウザーでは Worker または WebAssembly を利用できません。');
    const source = rubySource(id);
    status.textContent = '計算中です。';
    const result = await requestWorker('run', source, 5000, controller.signal, 'tid');
    if (controller.signal.aborted) return;
    show(screen, result, source);
    status.textContent = '計算結果を更新しました。';
    if (id === 'ruby-panel') {
      editor.showResult(source, result.highlighted);
      showConsole('計算しました。', result.log);
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      status.textContent = error.message;
      if (id === 'ruby-panel') showConsole(error.message, error.log);
    }
  }
}

function schedule(id) {
  const screen = screens[id];
  invalidate(screen);
  if (auto.checked && screen.panel.open) screen.timer = setTimeout(() => run(id), 250);
}

function changed(id) {
  draft.save({ [id]: readState(id) });
  schedule(id);
}

$('add-case').addEventListener('click', () => {
  if (caseList.children.length >= limit) return;
  addCase(formValues(caseList.lastElementChild));
  numberCases();
  changed('margin');
  caseList.lastElementChild.querySelector('[data-key]').focus();
});
caseList.addEventListener('click', ({ target }) => {
  if (!target.matches('[data-remove]') || caseList.children.length <= 1) return;
  target.closest('fieldset').remove();
  numberCases();
  changed('margin');
  $('add-case').focus();
});

const formats = { svg: ['.drawio.svg', 'image/svg+xml'], csv: ['.csv', 'text/csv;charset=utf-8'],
  json: ['.json', 'application/json'], rb: ['.rb', 'text/plain;charset=utf-8'] };
for (const id of ids) {
  const { panel } = screens[id];
  panel.addEventListener('input', () => changed(id));
  panel.addEventListener('toggle', () => {
    if (panel.open && auto.checked && !screens[id].export) schedule(id);
  });
  panel.querySelector('form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    run(id);
  });
  if (id === 'ruby-panel') panel.querySelector('[data-run]').addEventListener('click', () => run(id));
  for (const button of panel.querySelectorAll('[data-save]')) {
    button.disabled = !caps.download;
    button.addEventListener('click', () => {
      const key = button.dataset.save;
      const data = screens[id].export?.[key];
      if (data) downloadFile('tid-rdm-' + id + formats[key][0], data, formats[key][1]);
    });
  }
}

for (const link of document.querySelectorAll('.tool-workflow a')) {
  link.addEventListener('click', () => { $(link.hash.slice(1)).open = true; });
}
if (ids.includes(location.hash.slice(1))) $(location.hash.slice(1)).open = true;
bindAutoRecalc(auto, $('auto-status'), (enabled) => {
  if (enabled) ids.filter((id) => !screens[id].export).forEach(schedule);
  else ids.forEach((id) => clearTimeout(screens[id].timer));
});
bindWebMcpPreference($('webmcp'), $('mcp-status'), Boolean(caps.modelContext && caps.wasm && caps.worker),
  () => enableRubyWebMcp(caps.modelContext, 'radiation_tid_rdm', 'TID・面密度・設計マージンを Ruby の条件から計算します。',
    async (source, signal) => (await requestWorker('run', source, 5000, signal, 'tid')).result));
