"""Compare the browser integral spectrum to NASA RADBELT TRARA1/TRARA2."""

import argparse
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

REFERENCE_HASH = "e07fe6c237dc79dccbc487ccd96f692838145739e75940ce8455829c4307ee3d"
MAPS = Path(__file__).resolve().parents[1] / "crates/rad-ae8-ap8/src/maps"
DRIVER = """
      program compare
      integer header(8), map(20000), n, ios
      real e(1), f(1), l, b
      character(4096) filename
      call get_command_argument(1,filename)
      open(10,file=filename,status='old')
      read(10,100) header
      n=header(8)
      read(10,100) (map(i),i=1,n)
      close(10)
  100 format(1x,12i6)
   10 read(*,*,iostat=ios) e(1),l,b
      if (ios.ne.0) stop
      call trara1(header,map,l,b,e,f,1)
      if (f(1).gt.0.0) f(1)=10.**f(1)
      write(*,'(ES25.16)') f(1)
      go to 10
      end
"""
NODE = """
const fs = require('node:fs');
const w = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(process.argv[1]))).exports;
const result = JSON.parse(fs.readFileSync(0, 'utf8')).map(input => {
  const bytes = Buffer.from(JSON.stringify(input));
  const ptr = w.alloc(bytes.length);
  try {
    new Uint8Array(w.memory.buffer, ptr, bytes.length).set(bytes);
    const out = w.rad_ae8_ap8_eval(ptr, bytes.length);
    const envelope = JSON.parse(Buffer.from(w.memory.buffer, out, w.result_len()));
    if (!envelope.ok) throw Error(envelope.error);
    return envelope.result.result.spectrum.rows.map(row => row.integral_cm2_s ?? 0);
  } finally {
    w.dealloc(ptr);
  }
});
process.stdout.write(JSON.stringify(result.flat()));
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trmfun", type=Path)
    parser.add_argument("wasm", type=Path)
    args = parser.parse_args()
    source = args.trmfun.resolve()
    if sha256(source.read_bytes()).hexdigest() != REFERENCE_HASH:
        raise ValueError("Unexpected NASA RADBELT trmfun.f SHA-256")
    with TemporaryDirectory() as directory:
        work = Path(directory)
        (work / "driver.f").write_text(DRIVER)
        exe = work / "reference"
        subprocess.run(["gfortran", "-std=legacy", "-O0", str(source), "driver.f", "-o", str(exe)],
                       cwd=work, check=True, capture_output=True, text=True)
        for model in ("ae8_min", "ae8_max", "ap8_min", "ap8_max"):
            energies = ([0.04, 0.0625, 0.1, 0.125, 0.25, 0.5, 0.75, 1, 1.25, 2, 3, 4.5, 5, 6.75, 6.99984375]
                        if model.startswith("ae") else
                        [0.1, 0.125, 0.2, 0.4, 0.6, 0.8, 1, 2, 4, 6, 10, 12.5, 30, 50, 100, 250, 400])
            specs = [dict(model=model, l_shell=l, b_b0=b, energies_mev=energies)
                     for l in (0.5, 1.125, 1.1875, 1.25, 1.5, 2, 2.75, 4, 6, 8, 10, 12, 15)
                     for b in (1, 1.015625, 1.125, 1.5, 2, 4, 32)]
            cases = [(spec["l_shell"], spec["b_b0"], e) for spec in specs for e in energies]
            native = subprocess.run([str(exe), str(MAPS / (model.replace("_", "") + ".asc"))],
                                    input="".join(f"{e} {l} {b}\n" for l, b, e in cases),
                                    stdout=subprocess.PIPE, text=True, check=True)
            wasm = subprocess.run(["node", "-e", NODE, str(args.wasm.resolve())], input=json.dumps(specs),
                                  capture_output=True, text=True, check=True)
            absolute = relative = 0.0
            nonzero = 0
            for case, a, b in zip(cases, map(float, native.stdout.split()), json.loads(wasm.stdout), strict=True):
                if not isfinite(a) or not isfinite(b) or (a == 0.0) != (b == 0.0):
                    raise ValueError(f"{model} {case}: native={a}, WASM={b}")
                error = abs(a - b)
                absolute = max(absolute, error)
                if a:
                    nonzero += 1
                    relative = max(relative, error / a)
                    if error / a > 0.001:
                        raise ValueError(f"{model} {case}: native={a}, WASM={b}")
            print(f"{model}: {len(cases)} cases ({nonzero} positive); max abs {absolute:.9g} cm^-2 s^-1; max rel {relative:.9g}")


if __name__ == "__main__":
    main()
