import { detectCapabilities } from '../lib/capabilities.js';
import { copySource, downloadFile, readRubyFile } from '../lib/io.js';
import { createRubyEditor } from '../lib/ruby-editor.js';
import { createDraft, createEventLog } from '../lib/storage.js';
import { enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const get = (id) => document.getElementById(id);
const { wasm, worker, download, modelContext } = detectCapabilities();
const ready = wasm && worker;
const form = get('conditions');
const segments = get('segments');
const editor = get('ruby');
const ruby = createRubyEditor(editor, get('highlighted'));
const run = get('run');
const auto = get('auto-run');
const regenerate = get('regenerate');
const status = get('run-status');
const guiStatus = get('gui-status');
const fields = ['target', 'target-flux', 'direction', 'beam-value', 'beam-unit', 'beam-area', 'beam-charge', 'let'];
const phases = { active: '計測中', dead_time: '不感時間', off: 'ビーム停止' };
let dirty = false;
let initializing = true;
let valid = false;
let running = false;
let timer;
let queued = false;
let snapshot;
const draft = createDraft('fluence-calculator', get('storage-status'));
const log = createEventLog(get('event-log'), 'fluence-calculator', download, get('storage-status'));

function rows() {
  return [...segments.children].map((row) => ['state', 'flux', 'duration'].map((name) => row.querySelector('[name="' + name + '"]').value));
}

function save() {
  if (!initializing) draft.save({
    fields: Object.fromEntries(fields.map((id) => [id, get(id).value])),
    rows: rows(), source: editor.value, dirty,
  });
}

function updateRows() {
  [...segments.children].forEach((row, index) => {
    row.querySelector('legend').textContent = '照射区間 ' + (index + 1);
    row.querySelector('[name="flux"]').disabled = row.querySelector('[name="state"]').value === 'off';
  });
  get('add').disabled = segments.children.length >= 64;
}

function addRow([phase, flux, duration]) {
  const row = get('segment-template').content.firstElementChild.cloneNode(true);
  row.querySelector('[name="state"]').value = Object.hasOwn(phases, phase) ? phase : 'active';
  row.querySelector('[name="flux"]').value = flux;
  row.querySelector('[name="duration"]').value = duration;
  row.querySelector('button').addEventListener('click', () => {
    row.remove();
    generate();
    get('add').focus();
  });
  segments.append(row);
  return row;
}

function number(value, label) {
  if (!value || !Number.isFinite(Number(value))) throw new Error(label + 'を数値で入力してください。');
  const text = Number(value).toString();
  return /[.e]/.test(text) ? text : text + '.0';
}

function optionalNumber(id, label) {
  const input = get(id);
  if (input.validity.badInput) throw new Error(label + 'を数値で入力してください。');
  return input.value === '' ? null : number(input.value, label);
}

function makeSource() {
  const code = ['Radiation::Fluence.new do |beam|'];
  for (const [phase, flux, duration] of rows()) {
    code.push('  beam.segment(flux_cm2_s: ' + (phase === 'off' ? '0' : number(flux, 'フラックス'))
      + ', duration_s: ' + number(duration, '区間の長さ') + ', state: :' + phase + ')');
  }
  const target = optionalNumber('target', '目標フルエンス');
  const letSi = optionalNumber('let', 'LET');
  const beamValue = optionalNumber('beam-value', '換算する値');
  if (target !== null) code.push('  beam.target(fluence_cm2: ' + target
    + ', flux_cm2_s: ' + number(get('target-flux').value, '逆算用フラックス') + ')');
  if (letSi !== null) code.push('  beam.silicon(let_mev_cm2_mg_si: ' + letSi + ')');
  if (beamValue !== null) {
    const charge = Number(get('beam-charge').value);
    if (!Number.isInteger(charge) || charge < 1 || charge > 4294967295) throw new Error('電荷数を正の整数で入力してください。');
    code.push('  beam.beam(value: ' + beamValue
      + ', area_cm2: ' + number(get('beam-area').value, '照射面積')
      + ', direction: :' + get('direction').value + ', unit: :' + get('beam-unit').value + ', charge: ' + charge + ')');
  }
  return [...code, 'end', ''].join('\n');
}

function updateRun() {
  run.disabled = !ready || !valid || running;
}

function cancel() {
  clearTimeout(timer);
  queued = false;
}

function schedule() {
  cancel();
  if (!auto.checked || !ready || !valid) return;
  timer = setTimeout(() => {
    if (running) queued = true;
    else calculate();
  }, 250);
}

function generate() {
  updateRows();
  get('beam-value-label').textContent = get('direction').value === 'to_flux' ? '電流（選択した単位）' : 'フラックス（cm⁻² s⁻¹）';
  if (dirty) {
    guiStatus.textContent = '照射条件の変更は編集中の Ruby に反映されません。';
  } else {
    try {
      ruby.setSource(makeSource());
      valid = true;
      guiStatus.textContent = '';
    } catch (error) {
      valid = false;
      guiStatus.textContent = error.message;
    }
    updateRun();
    schedule();
  }
  save();
}

function edit() {
  cancel();
  dirty = true;
  valid = true;
  regenerate.hidden = false;
  guiStatus.textContent = '編集中の Ruby で計算します。再生成するとコードを置き換えます。';
  updateRun();
  save();
}

const fmt = (value) => value.toExponential(6);
function line(id, text) {
  const element = get(id);
  element.textContent = text;
  element.hidden = !text;
}

function show(data) {
  snapshot = data;
  const value = data?.result;
  const body = get('rows');
  body.replaceChildren();
  for (const row of value?.rows ?? []) {
    const tr = body.insertRow();
    for (const cell of [phases[row.state], fmt(row.end_s), fmt(row.effective_cm2), fmt(row.incident_cm2)]) {
      tr.insertCell().textContent = cell;
    }
  }
  get('summary').textContent = value
    ? '計測中の累積：' + fmt(value.effective_cm2) + ' cm⁻²。全入射の累積：' + fmt(value.incident_cm2) + ' cm⁻²。'
    : '実行すると結果を表示します。';
  get('table-wrap').hidden = !value?.rows.length;
  get('exports').hidden = !data;
  const time = value?.required_time;
  line('required', time ? '目標までの照射時間：' + fmt(time.seconds) + ' 秒 / ' + fmt(time.minutes) + ' 分 / ' + fmt(time.hours) + ' 時間' : '');
  const dose = value?.dose;
  line('dose', dose ? 'シリコンの概算線量：' + fmt(dose.gy_si) + ' Gy(Si) / ' + fmt(dose.krad_si) + ' krad(Si)' : '');
  const beam = value?.beam;
  line('beam', beam ? '換算結果：' + fmt(beam.current) + ' ' + beam.current_unit + ' ↔ ' + fmt(beam.flux_cm2_s) + ' cm⁻² s⁻¹' : '');
  const plot = get('plot');
  plot.hidden = !data;
  if (data) plot.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.svg);
  else plot.removeAttribute('src');
}

async function calculate(signal) {
  if (running || !valid || !ready) return;
  cancel();
  running = true;
  updateRun();
  const source = editor.value;
  show(null);
  status.textContent = '計算中です。';
  try {
    const data = await requestWorker('run', source, undefined, signal, 'fluence');
    signal?.throwIfAborted();
    ruby.showResult(source, data.highlighted);
    show(data);
    status.textContent = '計算が完了しました。結果は実行時の Ruby コードに対応します。';
    return data;
  } catch (error) {
    status.textContent = error.message;
    if (signal) throw error;
  } finally {
    running = false;
    updateRun();
    if (queued) schedule();
  }
}

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('input', generate);
get('add').addEventListener('click', () => {
  const row = addRow(['active', '1e5', '100']);
  generate();
  row.querySelector('[name="state"]').focus();
});
run.addEventListener('click', () => calculate());
auto.checked = false;
auto.disabled = !ready;
auto.addEventListener('change', () => { if (!auto.checked) cancel(); });
editor.addEventListener('input', edit);
editor.addEventListener('change', schedule);
regenerate.addEventListener('click', () => {
  dirty = false;
  generate();
  if (valid) {
    regenerate.hidden = true;
    run.focus();
  } else {
    const message = guiStatus.textContent;
    edit();
    guiStatus.textContent = message + ' 編集中の Ruby は保持されています。';
  }
});
get('copy').addEventListener('click', async () => {
  try {
    await copySource(editor);
    status.textContent = 'Ruby をコピーしました。';
  } catch (error) {
    status.textContent = error.message;
  }
});
get('open-ruby').addEventListener('change', async (event) => {
  const input = event.target;
  if (!input.files[0]) return;
  try {
    ruby.setSource(await readRubyFile(input.files[0]));
    edit();
    schedule();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    input.value = '';
  }
});
for (const id of ['save-ruby', 'save-svg', 'save-csv', 'save-json']) get(id).disabled = !download;
get('save-ruby').addEventListener('click', () => downloadFile('fluence-calculator.rb', editor.value, 'text/plain;charset=utf-8'));
get('save-svg').addEventListener('click', () => downloadFile('fluence-calculator.drawio.svg', snapshot.svg, 'image/svg+xml'));
get('save-csv').addEventListener('click', () => downloadFile('fluence-calculator.csv', snapshot.csv, 'text/csv;charset=utf-8'));
get('save-json').addEventListener('click', () => downloadFile('fluence-calculator.json',
  JSON.stringify({ spec: snapshot.spec, result: snapshot.result, event_log: log.entries() }, null, 2) + '\n', 'application/json'));

const mcp = get('webmcp');
const mcpStatus = get('mcp-status');
let disableMcp;
mcp.checked = false;
mcp.disabled = !ready || !modelContext;
if (mcp.disabled) mcpStatus.textContent = 'このブラウザーでは WebMCP を利用できません。';
mcp.addEventListener('change', () => {
  try {
    if (mcp.checked) {
      disableMcp = enableRubyWebMcp(modelContext, 'radiation_fluence_run_ruby', 'Ruby を置き換え、フルエンスと照射時間を計算します。', async (source, signal) => {
        if (running) throw new Error('計算中です。完了してから再試行してください。');
        ruby.setSource(source);
        edit();
        const { spec, result } = await calculate(signal);
        return { spec, result };
      });
      mcpStatus.textContent = 'WebMCP を有効にしました。';
    } else {
      disableMcp?.();
      disableMcp = undefined;
      mcpStatus.textContent = 'WebMCP の登録を解除しました。';
    }
  } catch (error) {
    mcp.checked = false;
    mcpStatus.textContent = error.message;
  }
});
addEventListener('pagehide', () => {
  disableMcp?.();
  disableMcp = undefined;
  mcp.checked = false;
});

const saved = draft.load();
if (Array.isArray(saved?.rows)) {
  for (const id of fields) if (typeof saved.fields?.[id] === 'string') get(id).value = saved.fields[id];
  for (const row of saved.rows.slice(0, 64)) {
    if (Array.isArray(row) && row.length === 3 && row.every((part) => typeof part === 'string')) addRow(row);
  }
  if (saved.dirty && typeof saved.source === 'string') {
    ruby.setSource(saved.source);
    edit();
  }
} else {
  addRow(['active', '1e5', '100']);
  addRow(['dead_time', '1e5', '20']);
  addRow(['off', '0', '30']);
}
generate();
initializing = false;
get('clear-draft').addEventListener('click', async () => {
  if (confirm('このブラウザーに保存した照射条件、Ruby コード、事象ログを消去しますか？') && await log.clear()) location.reload();
});
if (!ready) status.textContent = 'このブラウザーでは WebAssembly または Web Worker を利用できません。';
