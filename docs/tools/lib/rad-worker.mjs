import loadCore from './wasm/rad-wasm.mjs';
import loadMruby from './wasm/rad-mruby.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const rubyErrors = [
  '', 'Ruby の入力が空か、長さの上限を超えています。',
  'Ruby に構文エラーがあります。', 'Ruby の実行でエラーが発生しました。',
  'Ruby が返した計算条件の型、形式、または件数が不正です。',
  'Ruby の実行環境を初期化できませんでした。', 'Ruby の命令数が上限を超えました。',
];

function invoke(core, name, source) {
  const bytes = encoder.encode(source);
  const ptr = core.alloc(bytes.length);
  if (!ptr) throw new Error('計算用の入力領域を確保できませんでした。');
  try {
    new Uint8Array(core.memory.buffer, ptr, bytes.length).set(bytes);
    const out = core[name](ptr, bytes.length);
    const bytesOut = new Uint8Array(core.memory.buffer, out, core.result_len());
    const value = JSON.parse(decoder.decode(bytesOut));
    if (!value.ok) throw new Error(value.error);
    return value.result;
  } finally {
    core.dealloc(ptr);
  }
}

function evaluateRuby(vm, bytes) {
  vm.HEAPU8.set(bytes, vm._rad_input());
  const status = vm._rad_run(bytes.length);
  if (status !== 0) throw new Error(rubyErrors[status] ?? rubyErrors[5]);
  const ptr = vm._rad_output();
  return JSON.parse(decoder.decode(vm.HEAPU8.subarray(ptr, ptr + vm._rad_output_len())));
}

self.onmessage = async ({ data: { action, source, tool } }) => {
  try {
    if (typeof source !== 'string' || source.length > 65536 || encoder.encode(source).length > 65536) {
      throw new Error('Ruby の入力は UTF-8 で 64 KiB 以下にしてください。');
    }
    const core = await loadCore();
    const highlighted = source ? invoke(core, 'rad_ruby_highlight', source) : '';
    if (action === 'highlight') {
      self.postMessage({ ok: true, result: highlighted });
      return;
    }
    if (action !== 'run') throw new Error('未対応の操作です。');
    const spec = evaluateRuby(await loadMruby(), encoder.encode(source));
    const call = (fn, value) => invoke(core, fn, JSON.stringify(value));
    if (tool === 'fluence' && Array.isArray(spec.segments)) {
      self.postMessage({ ok: true, result: { spec, ...call('rad_fluence_eval', spec), highlighted } });
      return;
    }
    if (tool !== 'see' || Array.isArray(spec.segments)) {
      throw new Error('このツールに対応する Ruby のクラスを指定してください。');
    }
    const sweep = spec.sweep ?? (spec.points ? spec : null);
    const tiltSpec = spec.tilt ?? (spec.op === 'tilt' ? spec : null);
    const result = sweep ? call('rad_see_eval', { op: 'sweep', ...sweep }) : null;
    const tilt = tiltSpec ? call('rad_see_eval', tiltSpec) : null;
    const csv = sweep ? call('rad_csv_export', sweep) : null;
    const svg = sweep ? call('rad_drawio_svg', sweep) : null;
    self.postMessage({ ok: true, result: { spec, result, tilt, csv, svg, highlighted } });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
