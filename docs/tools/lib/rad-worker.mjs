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
  const ptr = vm._rad_output();
  const display = new TextDecoder();
  const read = (ptr, length, limit) => display.decode(vm.HEAPU8.subarray(ptr, ptr + Math.min(length, limit)))
    + (length > limit ? '\n…（上限に達しました）' : '');
  const log = read(vm._rad_log(), vm._rad_log_len(), 8192);
  const detail = read(vm._rad_error(), vm._rad_error_len(), 4096);
  const spec = status === 0 && JSON.parse(decoder.decode(vm.HEAPU8.subarray(ptr, ptr + vm._rad_output_len())));
  return { spec, log, detail, status };
}

self.onmessage = async ({ data: { action, source, tool } }) => {
  let log = '';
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
    const ruby = evaluateRuby(await loadMruby(), encoder.encode(source));
    log = ruby.log;
    if (ruby.status !== 0) throw new Error([rubyErrors[ruby.status] ?? rubyErrors[5], ruby.detail].filter(Boolean).join('\n'));
    const { spec } = ruby;
    const call = (fn, value) => invoke(core, fn, JSON.stringify(value));
    if (tool === 'shieldose2' && 'detector' in spec && Array.isArray(spec.depths)) {
      self.postMessage({ ok: true, result: { ...call('rad_shieldose2_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'igrf' && 'year' in spec && Array.isArray(spec.points)) {
      self.postMessage({ ok: true, result: { ...call('rad_igrf_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'ae8-ap8' && 'l_shell' in spec && Array.isArray(spec.energies_mev)) {
      self.postMessage({ ok: true, result: { ...call('rad_ae8_ap8_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'star' && 'particle' in spec && Array.isArray(spec.energies_mev)) {
      self.postMessage({ ok: true, result: { ...call('rad_star_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'shielding' && Array.isArray(spec.curves)) {
      self.postMessage({ ok: true, result: { ...call('rad_shielding_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'see-rate' && Array.isArray(spec.bins) && 'response' in spec) {
      self.postMessage({ ok: true, result: { ...call('rad_see_rate_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'ddd' && Array.isArray(spec.bins) && 'reference' in spec) {
      self.postMessage({ ok: true, result: { ...call('rad_ddd_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'tid' && Array.isArray(spec.conditions)) {
      self.postMessage({ ok: true, result: { ...call('rad_tid_eval', spec), highlighted, log } });
      return;
    }
    if (tool === 'fluence' && Array.isArray(spec.segments)) {
      self.postMessage({ ok: true, result: { spec, ...call('rad_fluence_eval', spec), highlighted, log } });
      return;
    }
    if (tool !== 'see' || Array.isArray(spec.segments) || Array.isArray(spec.conditions) || Array.isArray(spec.bins) || Array.isArray(spec.curves) || Array.isArray(spec.energies_mev) || 'year' in spec) {
      throw new Error('このツールに対応する Ruby のクラスを指定してください。');
    }
    const sweep = spec.sweep ?? (spec.points ? spec : null);
    const tiltSpec = spec.tilt ?? (spec.op === 'tilt' ? spec : null);
    const result = sweep ? call('rad_see_eval', { op: 'sweep', ...sweep }) : null;
    const tilt = tiltSpec ? call('rad_see_eval', tiltSpec) : null;
    const csv = sweep ? call('rad_csv_export', sweep) : null;
    const svg = sweep ? call('rad_drawio_svg', sweep) : null;
    self.postMessage({ ok: true, result: { spec, result, tilt, csv, svg, highlighted, log } });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error), log });
  }
};
