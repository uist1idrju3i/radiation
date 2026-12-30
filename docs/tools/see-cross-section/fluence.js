import { detectCapabilities } from '../lib/capabilities.js';
import { copySource, downloadFile, readRubyFile } from '../lib/io.js';
import { bindRubyConsole, createRubyEditor } from '../lib/ruby-editor.js';
import { enableRubyWebMcp } from '../lib/webmcp.js';
import { requestWorker } from '../lib/worker-host.js';

export function createFluence({ saveDraft, autoEnabled, exportJson, initial }) {
  const get = (id) => document.getElementById('fluence-' + id);
  const { wasm, worker, download, modelContext } = detectCapabilities();
  const ready = wasm && worker;
  const form = get('conditions');
  const segments = get('segments');
  const preset = get('preset');
  const example = ['active', '1e5', '100'];
  const editor = get('ruby');
  const ruby = createRubyEditor(editor, get('highlighted'));
  const rubyConsole = bindRubyConsole(get('ruby-console'), get('clear-console'));
  const run = get('run');
  const regenerate = get('regenerate');
  const status = get('run-status');
  const guiStatus = get('gui-status');
  const fields = ['direction', 'beam-value', 'beam-unit', 'beam-area', 'beam-charge', 'let', 'preset'];
  const phases = { active: '計測中', dead_time: '不感時間', off: 'ビーム停止' };
  let dirty = false;
  let initializing = true;
  let valid = false;
  let running = false;
  let timer;
  let queued = false;
  let snapshot;
  let revision = 0;

  function rows() {
    return [...segments.children].map((row) => ['state', 'flux', 'duration'].map((name) => row.querySelector('[name="' + name + '"]').value));
  }

  function draftState() {
    return {
      fields: Object.fromEntries(fields.map((id) => [id, get(id).value])),
      rows: rows(), source: editor.value, dirty,
    };
  }

  function save() {
    if (!initializing) saveDraft(draftState());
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
      preset.value = '';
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
    const letSi = optionalNumber('let', 'LET');
    if (letSi !== null) code.push('  beam.silicon(let_mev_cm2_mg_si: ' + letSi + ')');
    return [...code, 'end', ''].join('\n');
  }

  function beamSource() {
    const value = optionalNumber('beam-value', '換算する値');
    if (value === null) throw new Error('換算する値を入力してください。');
    const charge = Number(get('beam-charge').value);
    if (!Number.isInteger(charge) || charge < 1 || charge > 4294967295) throw new Error('電荷数を正の整数で入力してください。');
    return 'Radiation::Fluence.new do |beam|\n  beam.beam(value: ' + value
      + ', area_cm2: ' + number(get('beam-area').value, '照射面積')
      + ', direction: :' + get('direction').value + ', unit: :' + get('beam-unit').value + ', charge: ' + charge + ')\nend';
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
    if (!autoEnabled() || !ready || !valid) return;
    timer = setTimeout(() => {
      if (running) queued = true;
      else calculate();
    }, 250);
  }

  function generate() {
    revision++;
    show(null);
    status.textContent = '';
    updateRows();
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
    revision++;
    show(null);
    status.textContent = '';
    cancel();
    dirty = true;
    valid = true;
    regenerate.hidden = false;
    guiStatus.textContent = '編集中の Ruby で計算します。再生成するとコードを置き換えます。';
    updateRun();
    save();
  }

  const fmt = (value) => value.toExponential(6);
  const formatBeam = (beam) => '換算結果：' + fmt(beam.current)
    + ' ' + beam.current_unit + ' ↔ ' + fmt(beam.flux_cm2_s) + ' cm⁻² s⁻¹';
  function line(id, text) {
    const element = get(id);
    element.textContent = text;
    element.hidden = !text;
  }

  function show(data, showBeam = false) {
    if (showingRubyBeam) {
      beamOutput.textContent = beamPrompt();
      showingRubyBeam = false;
    }
    snapshot = data;
    const value = data?.result;
    if (showBeam && value?.beam) {
      standaloneBeam = undefined;
      beamOutput.textContent = formatBeam(value.beam);
      showingRubyBeam = true;
    }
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
    get('exports').hidden = !data || !download;
    const dose = value?.dose;
    line('dose', dose ? 'シリコンの概算線量：' + fmt(dose.gy_si) + ' Gy(Si) / ' + fmt(dose.krad_si) + ' krad(Si)' : '');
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
    const submittedRevision = revision;
    const submittedBeamRevision = beamRevision;
    show(null);
    status.textContent = '計算中です。';
    rubyConsole(status.textContent);
    try {
      const data = await requestWorker('run', source, undefined, signal, 'fluence');
      signal?.throwIfAborted();
      ruby.showResult(source, data.highlighted);
      rubyConsole('計算が完了しました。', data.log);
      if (revision === submittedRevision) {
        show(data, beamRevision === submittedBeamRevision && !beamButton.disabled);
        status.textContent = '計算が完了しました。';
      }
      return data;
    } catch (error) {
      if (revision === submittedRevision) status.textContent = error.message;
      rubyConsole(error.message, error.log);
      if (signal) throw error;
    } finally {
      running = false;
      updateRun();
      if (queued) schedule();
    }
  }

  const beamButton = get('beam-run');
  const beamOutput = get('beam');
  let beamRevision = 0;
  let beamTimer;
  let showingRubyBeam = false;
  let standaloneBeam;
  const beamPrompt = () => get('beam-value').value
    ? '換算を実行すると結果を表示します。' : '換算する値を入力してください。';
  function updateBeam() {
    showingRubyBeam = false;
    standaloneBeam = undefined;
    beamRevision++;
    clearTimeout(beamTimer);
    get('beam-value-label').textContent = get('direction').value === 'to_flux' ? '電流（選択した単位）' : 'フラックス（cm⁻² s⁻¹）';
    beamButton.disabled = !ready;
    beamOutput.textContent = beamPrompt();
  }

  async function convertBeam() {
    if (!ready) return;
    showingRubyBeam = false;
    standaloneBeam = undefined;
    clearTimeout(beamTimer);
    const submitted = ++beamRevision;
    beamButton.disabled = true;
    beamOutput.textContent = '換算中です。';
    try {
      const data = await requestWorker('run', beamSource(), undefined, undefined, 'fluence');
      if (submitted === beamRevision) {
        standaloneBeam = data;
        beamOutput.textContent = formatBeam(data.result.beam);
      }
    } catch (error) {
      if (submitted === beamRevision) beamOutput.textContent = error.message;
    } finally {
      if (submitted === beamRevision) beamButton.disabled = false;
    }
  }

  function exportResult() {
    if (!snapshot || !standaloneBeam) return snapshot;
    const prefix = '# beam_flux_cm2_s=';
    const beamLine = standaloneBeam.csv.split('\n').find((line) => line.startsWith(prefix));
    const lines = snapshot.csv.split('\n').filter((line) => !line.startsWith(prefix));
    if (beamLine) lines.splice(2, 0, beamLine);
    return {
      ...snapshot,
      spec: { ...snapshot.spec, beam: standaloneBeam.spec.beam },
      result: { ...snapshot.result, beam: standaloneBeam.result.beam },
      csv: lines.join('\n'),
    };
  }

  get('beam-form').addEventListener('input', () => {
    updateBeam();
    save();
    if (autoEnabled()) beamTimer = setTimeout(convertBeam, 250);
  });
  get('beam-form').addEventListener('submit', (event) => {
    event.preventDefault();
    convertBeam();
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', (event) => {
    if (event.target === preset && preset.value === 'single') {
      segments.replaceChildren();
      addRow(example);
    } else if (segments.contains(event.target)) {
      preset.value = '';
    }
    generate();
  });
  get('add').addEventListener('click', () => {
    const row = addRow(example);
    preset.value = '';
    generate();
    row.querySelector('[name="state"]').focus();
  });
  run.addEventListener('click', () => calculate());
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
  get('save-ruby').disabled = !download;
  get('save-ruby').addEventListener('click', () => downloadFile('fluence-calculator.rb', editor.value, 'text/plain;charset=utf-8'));
  get('save-svg').addEventListener('click', () => downloadFile('fluence-calculator.drawio.svg', snapshot.svg, 'image/svg+xml'));
  get('save-csv').addEventListener('click', () => downloadFile('fluence-calculator.csv', exportResult().csv, 'text/csv;charset=utf-8'));
  get('save-json').addEventListener('click', () => exportJson('fluence-calculator.json', exportResult()));

  const defaults = Object.fromEntries(fields.map((id) => [id, get(id).value]));
  function restoreDraft(saved) {
    for (const id of fields) get(id).value = typeof saved?.fields?.[id] === 'string' ? saved.fields[id] : defaults[id];
    segments.replaceChildren();
    const savedRows = Array.isArray(saved?.rows) ? saved.rows : [example];
    if (Array.isArray(saved?.rows) && saved.fields?.preset !== 'single') preset.value = '';
    for (const row of savedRows.slice(0, 64)) {
      if (Array.isArray(row) && row.length === 3 && row.every((part) => typeof part === 'string')) addRow(row);
    }
    dirty = false;
    regenerate.hidden = true;
    ruby.setSource(typeof saved?.source === 'string' ? saved.source : '');
    if (saved?.dirty && typeof saved?.source === 'string') edit();
    updateBeam();
    generate();
  }

  restoreDraft(initial);
  initializing = false;
  if (!ready) get('capability-status').textContent = 'このブラウザーでは WebAssembly または Web Worker を利用できません。';
  return {
    draftState, restoreDraft,
    cancelAutomatic() { cancel(); clearTimeout(beamTimer); },
    running: () => running,
    result: exportResult,
    register: () => enableRubyWebMcp(modelContext, 'radiation_fluence_run_ruby',
      'Ruby を置き換え、区間のフルエンスと概算線量を計算します。', async (source, signal) => {
        if (running) throw new Error('計算中です。完了してから再試行してください。');
        ruby.setSource(source);
        edit();
        const { spec, result } = await calculate(signal);
        return { spec, result };
      }),
  };
}
