import { detectCapabilities } from '../lib/capabilities.js';
import { copySource, downloadFile, readRubyFile } from '../lib/io.js';
import { createRubyEditor } from '../lib/ruby-editor.js';
import { makeSweepSource } from '../lib/see-source.js';
import { enableSeeWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

const get = (id) => document.getElementById(id);
const caps = detectCapabilities();
const editor = get('ruby');
const ruby = createRubyEditor(editor, get('highlighted'));
const points = get('points');
const run = get('run');
const status = get('run-status');
const presets = {
  single: [[200, '1e7', '0']],
  sweep: [[30, '1e7', '0'], [60, '2e7', '2'], [100, '1e7', null], [200, '1e7', '6']],
};
let result;
let running = false;
let valid = true;
let rubyDirty = false;

function updateRun() {
  run.disabled = running || !valid || !caps.wasm || !caps.worker;
}

function field(row, name) {
  return row.querySelector('[name="' + name + '"]');
}

function renumber() {
  [...points.children].forEach((row, index) => {
    row.querySelector('legend').textContent = '照射点 ' + (index + 1);
  });
  get('add-point').disabled = points.children.length >= 64;
}

function addPoint([energy, fluence, events]) {
  const row = get('point-template').content.firstElementChild.cloneNode(true);
  field(row, 'energy').value = energy;
  field(row, 'fluence').value = fluence;
  field(row, 'observed').checked = events !== null;
  field(row, 'events').value = events ?? '';
  field(row, 'events').disabled = events === null;
  row.querySelector('button').addEventListener('click', () => {
    row.remove();
    get('preset').value = '';
    renumber();
    get('add-point').focus();
    generate();
  });
  points.append(row);
  return row;
}

function generate() {
  const confidence = get('confidence').value;
  const useTilt = get('use-tilt').checked;
  get('custom-field').hidden = confidence !== 'custom';
  get('tilt-fields').hidden = !useTilt;
  for (const row of points.children) field(row, 'events').disabled = !field(row, 'observed').checked;
  if (rubyDirty) {
    get('gui-status').textContent = '照射条件の変更は編集中の Ruby に反映されません。再生成するまで、編集中のコードで計算します。';
    return;
  }
  try {
    const input = [...points.children].map((row) => {
      const observed = field(row, 'observed').checked;
      return {
        energy_mev: field(row, 'energy').value,
        fluence_cm2: field(row, 'fluence').value,
        events: observed ? field(row, 'events').value : null,
      };
    });
    const tilt = useTilt ? {
      let_mev_cm2_mg_si: get('let').value,
      angle_deg: get('angle').value,
      beam_fluence_cm2: get('beam').value,
    } : null;
    ruby.setSource(makeSweepSource(input, confidence === 'custom' ? get('custom').value : confidence, tilt));
    get('gui-status').textContent = '';
    valid = true;
  } catch (error) {
    get('gui-status').textContent = error.message + ' 入力を直すか、Ruby を直接編集してください。';
    valid = false;
  }
  updateRun();
}

function setPreset(name) {
  points.replaceChildren();
  for (const point of presets[name]) addPoint(point);
  renumber();
  generate();
}

get('conditions').addEventListener('submit', (event) => event.preventDefault());
get('conditions').addEventListener('input', (event) => {
  if (event.target.id === 'preset') setPreset(event.target.value);
  else {
    if (points.contains(event.target)) get('preset').value = '';
    generate();
  }
});
get('add-point').addEventListener('click', () => {
  const row = addPoint([200, '1e7', '0']);
  get('preset').value = '';
  renumber();
  generate();
  field(row, 'energy').focus();
});

function edited() {
  rubyDirty = true;
  get('regenerate').hidden = false;
  get('gui-status').textContent = '編集中の Ruby で計算します。照射条件から再生成すると、編集中のコードを置き換えます。';
  valid = true;
  updateRun();
}
editor.addEventListener('input', edited);
get('regenerate').addEventListener('click', () => {
  rubyDirty = false;
  generate();
  if (valid) {
    get('regenerate').hidden = true;
    run.focus();
  } else {
    rubyDirty = true;
    valid = true;
    get('gui-status').textContent += ' 編集中の Ruby は保持されています。';
    updateRun();
  }
});

const format = (value) => value == null ? '—' : value.toExponential(6);
const observations = { measured: '観測あり', zero_events: '観測して0件', unobserved: '未評価' };

function showResult(data) {
  result = data;
  const snapshot = data?.result;
  const tilt = data?.tilt;
  const rows = get('rows');
  rows.replaceChildren();
  for (const row of snapshot?.rows ?? []) {
    const tr = rows.insertRow();
    for (const text of [row.energy_mev, format(row.fluence_cm2), row.events ?? '—',
      observations[row.status], format(row.cross_section_cm2), format(row.upper_limit_cm2)]) {
      tr.insertCell().textContent = text;
    }
  }
  get('table-wrap').hidden = !snapshot?.rows.length;
  get('result-summary').textContent = snapshot
    ? snapshot.rows.length + ' 点。片側信頼水準 ' + (snapshot.confidence * 100).toPrecision(6)
      + '%。モデル: ' + snapshot.model + '（' + snapshot.version + '）。'
    : tilt ? '斜入射換算のみ。モデル: ' + tilt.model + '。' : '実行すると結果を表示します。';
  const tiltBox = get('tilt-result');
  tiltBox.hidden = !tilt;
  tiltBox.textContent = tilt ? '換算 LET: ' + format(tilt.effective_let_mev_cm2_mg_si)
    + ' MeV·cm²/mg、ダイのフルエンス: ' + format(tilt.die_fluence_cm2) + ' cm⁻²。' : '';
  const plot = get('plot');
  plot.hidden = !data?.svg;
  if (data?.svg) plot.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.svg);
  else plot.removeAttribute('src');
  get('exports').hidden = !data || !caps.download;
  get('save-csv').disabled = !data?.csv;
  get('save-svg').disabled = !data?.svg;
}

run.addEventListener('click', async () => {
  const source = editor.value;
  running = true;
  updateRun();
  showResult(null);
  status.textContent = '計算中です。';
  try {
    const data = await requestWorker('run', source);
    ruby.showResult(source, data.highlighted);
    showResult(data);
    status.textContent = '計算が完了しました。結果は実行時の Ruby コードに対応します。';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    running = false;
    updateRun();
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
  const file = event.target.files[0];
  if (!file) return;
  try {
    ruby.setSource(await readRubyFile(file));
    edited();
    status.textContent = 'Ruby ファイルを読み込みました。コードはまだ実行していません。';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.target.value = '';
  }
});
get('save-ruby').disabled = !caps.download;
get('save-ruby').addEventListener('click', () => downloadFile('see-cross-section.rb', editor.value, 'text/plain;charset=utf-8'));
get('save-csv').addEventListener('click', () => downloadFile('see-cross-section.csv', result.csv, 'text/csv;charset=utf-8'));
get('save-svg').addEventListener('click', () => downloadFile('see-cross-section.drawio.svg', result.svg, 'image/svg+xml'));
get('save-json').addEventListener('click', () => {
  const snapshot = { spec: result.spec, result: result.result, tilt: result.tilt };
  downloadFile('see-cross-section.json', JSON.stringify(snapshot, null, 2) + '\n', 'application/json');
});

const mcp = get('webmcp');
mcp.checked = false;
let disableMcp;
if (caps.modelContext && caps.wasm && caps.worker) mcp.disabled = false;
else get('mcp-status').textContent = 'このブラウザーでは WebMCP を利用できません。Ruby による計算は WebMCP を必要としません。';
mcp.addEventListener('change', () => {
  try {
    if (mcp.checked) disableMcp = enableSeeWebMcp(caps.modelContext);
    else {
      disableMcp?.();
      disableMcp = undefined;
    }
    get('mcp-status').textContent = mcp.checked
      ? '新たに指定された条件の計算結果だけを WebMCP の呼び出し元に返します。' : 'WebMCP の登録を解除しました。';
  } catch (error) {
    mcp.checked = false;
    get('mcp-status').textContent = error.message;
  }
});
addEventListener('pagehide', () => {
  disableMcp?.();
  disableMcp = undefined;
  mcp.checked = false;
});

setPreset('single');
if (!caps.wasm || !caps.worker) status.textContent = 'このブラウザーでは WebAssembly または Web Worker を利用できません。';
