import { detectCapabilities } from '../lib/capabilities.js';
import { copySource, downloadFile, readRubyFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { makeSweepSource } from '../lib/see-source.js';
import { createDraft } from '../lib/storage.js';
import { bindWebMcpPreference, enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';
import { bindAutoRecalc } from '../lib/auto-recalc.js';
import { createFluence } from './fluence.js';

const get = (id) => document.getElementById(id);
const caps = detectCapabilities();
const editor = get('ruby');
const ruby = createRubyEditor(editor, get('highlighted'));
const rubyConsole = bindRubyConsole(get('ruby-console'), get('clear-console'));
const points = get('points');
const run = get('run');
const autoRun = get('auto-run');
const status = get('run-status');
const presets = {
  single: [[200, '1e7', '0']],
  sweep: [[30, '1e7', '0'], [60, '2e7', '2'], [100, '1e7', null], [200, '1e7', '6']],
};
let result;
let running = false;
let valid = true;
let rubyDirty = false;
let autoTimer;
let recalculate = false;
let restoring = true;
const storageStatus = get('storage-status');
const draft = createDraft('see-cross-section', storageStatus, (state) => {
  if (running || fluence.running()) return;
  draft.flush();
  showResult(null);
  restoring = true;
  restoreDraft(state);
  if (state.fluence) fluence.restoreDraft(state.fluence);
  restoring = false;
  draft.save(state.fluence ? { ...seeDraftState(), fluence: fluence.draftState() } : seeDraftState());
  draft.flush();
}, 'fluence-calculator');
const draftFields = ['confidence', 'custom', 'use-tilt', 'let', 'angle', 'beam', 'preset',
  'weibull-mode', 'weibull-sat', 'weibull-threshold', 'weibull-width', 'weibull-shape'];

function seeDraftState() {
  return {
    fields: Object.fromEntries(draftFields.map((id) => [id, get(id).type === 'checkbox' ? get(id).checked : get(id).value])),
    points: [...points.children].map((row) => ['energy', 'fluence', 'events', 'observed']
      .map((name) => name === 'observed' ? field(row, name).checked : field(row, name).value)),
    source: editor.value,
    rubyDirty,
  };
}

function saveDraft() {
  if (!restoring) draft.save(seeDraftState());
}

function restoreDraft(saved) {
  if (!saved || !Array.isArray(saved.points)) return;
  for (const id of draftFields) {
    const input = get(id);
    const value = saved.fields?.[id];
    if (input.type === 'checkbox') input.checked = value === true;
    else if (typeof value === 'string') input.value = value;
    else if (id.startsWith('weibull-')) input.value = id === 'weibull-mode' ? 'off' : '';
  }
  points.replaceChildren();
  for (const row of saved.points.slice(0, 64)) {
    if (!Array.isArray(row) || row.length !== 4 || !row.slice(0, 3).every((item) => typeof item === 'string')) continue;
    const [energy, fluence, events, observed] = row;
    field(addPoint([energy, fluence, observed ? events : null]), 'events').value = events;
  }
  renumber();
  rubyDirty = false;
  get('regenerate').hidden = true;
  ruby.setSource(typeof saved.source === 'string' ? saved.source : '');
  if (saved.rubyDirty && typeof saved.source === 'string') edited();
  generate();
}

function cancelAutomaticRun() {
  clearTimeout(autoTimer);
  recalculate = false;
}

function scheduleAutomaticRun() {
  cancelAutomaticRun();
  if (!autoRun.checked || !valid || !caps.wasm || !caps.worker) return;
  autoTimer = setTimeout(() => {
    if (running) recalculate = true;
    else calculate();
  }, 250);
}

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
  const weibullMode = get('weibull-mode').value;
  get('weibull-fields').hidden = weibullMode !== 'manual';
  const useTilt = get('use-tilt').checked;
  get('custom-field').hidden = confidence !== 'custom';
  get('tilt-fields').hidden = !useTilt;
  for (const row of points.children) field(row, 'events').disabled = !field(row, 'observed').checked;
  if (rubyDirty) {
    get('gui-status').textContent = '照射条件の変更は編集中の Ruby に反映されません。再生成するまで、編集中のコードで計算します。';
    saveDraft();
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
    const weibull = weibullMode === 'manual' ? {
      sigma_sat_cm2: get('weibull-sat').value,
      e_th_mev: get('weibull-threshold').value,
      w_mev: get('weibull-width').value,
      s: get('weibull-shape').value,
    } : weibullMode === 'fit' ? 'fit' : null;
    ruby.setSource(makeSweepSource(input, confidence === 'custom' ? get('custom').value : confidence, tilt, weibull));
    get('gui-status').textContent = '';
    valid = true;
  } catch (error) {
    get('gui-status').textContent = error.message + ' 入力を直すか、Ruby を直接編集してください。';
    valid = false;
  }
  updateRun();
  scheduleAutomaticRun();
  saveDraft();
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
  cancelAutomaticRun();
  rubyDirty = true;
  get('regenerate').hidden = false;
  get('gui-status').textContent = '編集中の Ruby で計算します。照射条件から再生成すると、編集中のコードを置き換えます。';
  valid = true;
  updateRun();
  saveDraft();
}
editor.addEventListener('input', edited);
editor.addEventListener('change', scheduleAutomaticRun);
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
    saveDraft();
  }
});

const format = (value) => value == null ? '—' : value.toExponential(6);
const observations = { measured: '観測あり', zero_events: '観測して0件', unobserved: '未評価' };

function showResult(data) {
  result = data;
  const snapshot = data?.result;
  const tilt = data?.tilt;
  const weibull = snapshot?.weibull;
  const weibullBox = get('weibull-result');
  weibullBox.hidden = !weibull;
  weibullBox.textContent = weibull
    ? (weibull.source === 'reference_fit' ? 'ワイブル参考フィット：' : 'ワイブル曲線（手入力）：')
      + 'σ_sat = ' + format(weibull.sigma_sat_cm2) + ' cm²、E_th = ' + format(weibull.e_th_mev)
      + ' MeV、W = ' + format(weibull.w_mev) + ' MeV、s = ' + format(weibull.s)
    : '';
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

async function calculate(signal) {
  if (running || !valid || !caps.wasm || !caps.worker) return;
  cancelAutomaticRun();
  const source = editor.value;
  running = true;
  updateRun();
  showResult(null);
  status.textContent = '計算中です。';
  rubyConsole(status.textContent);
  try {
    const data = await requestWorker('run', source, undefined, signal);
    signal?.throwIfAborted();
    ruby.showResult(source, data.highlighted);
    showResult(data);
    status.textContent = '計算が完了しました。結果は実行時の Ruby コードに対応します。';
    rubyConsole(status.textContent, data.log);
    return data;
  } catch (error) {
    status.textContent = error.message;
    rubyConsole(error.message, error.log);
    if (signal) throw error;
  } finally {
    running = false;
    updateRun();
    if (recalculate) scheduleAutomaticRun();
  }
}

run.addEventListener('click', () => calculate());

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
    status.textContent = autoRun.checked ? 'Ruby ファイルを読み込みました。'
      : 'Ruby ファイルを読み込みました。コードはまだ実行していません。';
    scheduleAutomaticRun();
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
  exportJson('see-cross-section.json', result);
});

function exportJson(filename, primary) {
  const summary = ({ spec, result, tilt }) => ({ spec, result, tilt });
  const plan = fluence.result();
  const snapshot = {
    ...summary(primary),
    see: result ? summary(result) : null,
    fluence: plan ? summary(plan) : null,
  };
  downloadFile(filename, JSON.stringify(snapshot, null, 2) + '\n', 'application/json');
}

const mcp = get('webmcp');
async function runMcpRuby(source, signal) {
  if (running) throw new Error('計算中です。完了してから再試行してください。');
  ruby.setSource(source);
  edited();
  const { spec, result, tilt } = await calculate(signal);
  return { spec, result, tilt };
}


autoRun.disabled = !caps.wasm || !caps.worker;
const saved = draft.load();
const fluence = createFluence({
  saveDraft: (state) => { if (!restoring) draft.save({ fluence: state }); },
  autoEnabled: () => autoRun.checked, exportJson, initial: saved?.fluence,
});
setPreset('single');
restoreDraft(saved);
restoring = false;
draft.initialize({ ...seeDraftState(), fluence: fluence.draftState() });
bindAutoRecalc(autoRun, get('auto-status'), (enabled) => {
  if (!enabled) {
    cancelAutomaticRun();
    fluence.cancelAutomatic();
  }
});
for (const [target, panel] of [['fluence-planning', 'fluence-planning'], ['see-points', 'see-points'], ['results', 'see-points']]) {
  document.querySelector(`a[href="#${target}"]`).addEventListener('click', () => {
    get(panel).open = true;
  });
}
bindWebMcpPreference(mcp, get('mcp-status'), Boolean(caps.modelContext && caps.wasm && caps.worker),
  () => {
    const stopSee = enableRubyWebMcp(caps.modelContext, 'radiation_see_run_ruby',
      'SEE の Ruby を置き換え、断面積や斜入射換算を実行します。', runMcpRuby);
    try {
      const stopFluence = fluence.register();
      return () => {
        try { stopFluence(); } finally { stopSee(); }
      };
    } catch (error) {
      stopSee();
      throw error;
    }
  });
get('clear-draft').addEventListener('click', () => {
  if (!confirm('このブラウザーに保存した入力、Ruby コード、保存履歴を消去しますか？')) return;
  if (draft.clear()) {
    location.reload();
  }
});
if (!caps.wasm || !caps.worker) status.textContent = 'このブラウザーでは WebAssembly または Web Worker を利用できません。';
