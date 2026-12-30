#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
sdk="$root/vendor/emsdk"
mruby="$root/vendor/mruby"
prism="$mruby/mrbgems/mruby-compiler/lib/prism"
app="$root/tools/mruby-wasm"
out="$root/tools/target/mruby-wasm"
sdk_version=7.0.5
sdk_bundle=0c579737e35d4ae5609d3984dbda51ac113f7dff
compiler_commit=8a4769663e53a3b44b1da03809cb079b45e032a4

check_pin() {
  local repo="$1" expected="$2"
  if [[ "$(git -C "$repo" rev-parse HEAD)" != "$expected" ]] ||
     [[ -n "$(git -C "$repo" status --porcelain --untracked-files=normal)" ]]; then
    echo "Expected clean ${repo#"$root"/} at $expected; initialize the pinned submodules first." >&2
    exit 1
  fi
}

check_pin "$sdk" 5ae2b4675db7bf3f066f9b2c74f6e45837e2c0dd
check_pin "$mruby" 350774d833c2f44dd3af5b128180e070443ee165
check_pin "$prism" c0e37816e97e23e92524a4070e1b99a4025bc63f

mkdir -p "$out"
if [[ -n "${RAD_EMSDK_ROOT:-}" ]]; then
  active_sdk="$(cd "$RAD_EMSDK_ROOT" && pwd)"
else
  active_sdk="$out/emsdk-$sdk_version"
  mkdir -p "$active_sdk"
  git -C "$sdk" archive HEAD | tar -x -C "$active_sdk"
  if [[ ! -f "$active_sdk/.emscripten" ]]; then
    "$active_sdk/emsdk" install "$sdk_version"
    "$active_sdk/emsdk" activate "$sdk_version"
  fi
fi

if [[ "$(cat "$active_sdk/upstream/.emsdk_version")" != "releases-$sdk_bundle-64bit" ]]; then
  echo "Expected emsdk bundle releases-$sdk_bundle-64bit." >&2
  exit 1
fi
unset CC CXX CFLAGS CPPFLAGS CXXFLAGS LDFLAGS EMCC_CFLAGS
export PATH="$active_sdk/upstream/emscripten:$active_sdk/upstream/bin:$PATH"
export EM_CONFIG="$active_sdk/.emscripten"
export EM_CACHE="$out/em-cache"
export LC_ALL=C
compiler_version="$(emcc --version)"
if [[ "$compiler_version" != *"$sdk_version ($compiler_commit)"* ]]; then
  echo "Expected Emscripten $sdk_version ($compiler_commit)." >&2
  exit 1
fi

(
  cd "$mruby"
  MRUBY_CONFIG="$app/build_config.rb" MRUBY_BUILD_DIR="$out/build" \
    rake -j"${MRUBY_BUILD_JOBS:-4}" "$out/build/rad-mruby/lib/libmruby.a"
)

python3 - "$app/radiation.rb" "$out/radiation.inc" <<'PY'
from pathlib import Path
from sys import argv
source = Path(argv[1]).read_bytes()
Path(argv[2]).write_text(",\n".join(
    ", ".join(map(str, source[index:index+16])) for index in range(0, len(source), 16)
) + "\n", encoding="ascii")
PY

flags=(
  -Oz -flto -fstack-protector-strong -Werror=format-security
  -fwasm-exceptions -sSUPPORT_LONGJMP=wasm
  -sSTRICT=1 -sMINIMAL_RUNTIME=1 -sSINGLE_FILE=1 -sSINGLE_FILE_BINARY_ENCODE=0 -sWASM_ASYNC_COMPILATION=0
  -sDYNAMIC_EXECUTION=0 -sFILESYSTEM=0 -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker
  -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=33554432 -sSTACK_SIZE=1048576 -sNO_EXIT_RUNTIME=1
  -sEXPORT_KEEPALIVE=1
  -sSTACK_OVERFLOW_CHECK=2 '-sINCOMING_MODULE_JS_API=[]'
  '-Wl,--wrap=__wasi_fd_write' '-Wl,--wrap=__wasi_fd_seek' '-Wl,--wrap=__wasi_fd_close'
  '-sEXPORTED_FUNCTIONS=_rad_input,_rad_run,_rad_output,_rad_output_len,_rad_log,_rad_log_len,_rad_error,_rad_error_len'
  -sEXPORTED_RUNTIME_METHODS=HEAPU8
)
emcc "$app/rad_mruby.c" "$app/no_wasi_io.c" "$out/build/rad-mruby/lib/libmruby.a" \
  -I"$mruby/include" -I"$out/build/rad-mruby/include" -I"$out" \
  -DMRB_NO_STDIO -DMRB_INT64 -DMRB_NO_BOXING -DMRB_USE_DEBUG_HOOK \
  "${flags[@]}" --no-entry -o "$out/rad-mruby.mjs"

python3 "$app/check_bundle.py" "$out/rad-mruby.mjs"
