#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/docs/tools/lib/wasm"
"$root/scripts/build-mruby-wasm.sh"
(
  cd "$root/tools"
  cargo build --config 'build.warnings="deny"' --offline --locked \
    --release --target wasm32-unknown-unknown -p rad-wasm
)
mkdir -p "$out"

python3 - "$root/tools/target/wasm32-unknown-unknown/release/rad_wasm.wasm" "$out/rad-wasm.mjs" <<'PY'
from base64 import b64encode
from pathlib import Path
from sys import argv

wasm = b64encode(Path(argv[1]).read_bytes()).decode("ascii")
Path(argv[2]).write_text(
    'export default async function loadRadWasm() {\n'
    f'  const bytes = Uint8Array.from(atob("{wasm}"), (byte) => byte.charCodeAt(0));\n'
    '  const { instance } = await WebAssembly.instantiate(bytes);\n'
    '  return instance.exports;\n'
    '}\n',
    encoding="ascii",
)
PY
cp "$root/tools/target/mruby-wasm/rad-mruby.mjs" "$out/rad-mruby.mjs"
python3 "$root/tools/mruby-wasm/check_bundle.py" --svg-namespace "$out/rad-wasm.mjs"
python3 "$root/tools/mruby-wasm/check_bundle.py" "$out/rad-mruby.mjs"
