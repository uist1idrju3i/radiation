"""Compare the SHIELDOSE-2 WASM with the pinned native IRBEM reference."""

import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
WASM = ROOT / "target/wasm32-unknown-unknown/release/rad_wasm.wasm"
DRIVER = Path(__file__).with_suffix(".f90")
JS = """
const fs = require('node:fs');
const data = JSON.parse(fs.readFileSync(0, 'utf8'));
(async () => {
  const {instance: {exports: c}} = await WebAssembly.instantiate(fs.readFileSync(process.argv[1]));
  for (const input of data) {
    const bytes = Buffer.from(JSON.stringify(input));
    const ptr = c.alloc(bytes.length);
    Buffer.from(c.memory.buffer).set(bytes, ptr);
    const out = c.rad_shieldose2_eval(ptr, bytes.length);
    const response = JSON.parse(Buffer.from(c.memory.buffer, out, c.result_len()).toString());
    c.dealloc(ptr);
    if (!response.ok) throw new Error(JSON.stringify({input, response}));
    console.log(JSON.stringify(response.result.result.rows));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
"""

DETECTORS = "al graphite si air bone caf2 gaas lif sio2 tissue h2o".split()
GEOMETRIES = "semi_infinite_slab finite_slab spherical".split()
NUCLEAR = "none charged charged_and_neutrons".split()
KEYS = ["solar_protons_rad", "trapped_protons_rad", "electrons_rad", "bremsstrahlung_rad", "total_rad"]
DEPTHS = [0.0001, 0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1,
          2, 3, 5, 7, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50]


def spectrum(energies, scale=1):
    return [dict(energy_mev=e, differential=scale * 10 ** (8-i)) for i, e in enumerate(energies)]


def inputs():
    for scenario in range(1, 7):
        p = spectrum([0.1, 1, 10, 50, 100])
        e = spectrum([0.01, 0.1, 0.5, 2, 10])
        if scenario == 4:
            e = spectrum([0.005, 0.01, 0.025, 0.05, 0.1])
        if scenario == 5:
            p = spectrum([0.01, 0.1, 20, 2000, 10000])
            e = spectrum([0.005, 0.05, 2, 20, 50])
        for nu in NUCLEAR:
            for det in DETECTORS:
                for geom in GEOMETRIES:
                    yield dict(detector=det, geometry=geom, nuclear=nu, depth_unit="g_cm2",
                               depths=([5, 7, 15, 25, 50] if scenario == 6 else DEPTHS),
                               duration_s=1.0 if scenario <= 4 else 4.0,
                               solar_protons=p if scenario in (1, 5) else [],
                               trapped_protons=p if scenario in (2, 5) else [],
                               electrons=e if scenario >= 3 else [])


def main(directory):
    assert hashlib.sha256((directory / "shieldose2.f").read_bytes()).hexdigest() == (
        "b739e53445d2696917922df9289920613b1820eaf9de3fe716de5f13c1d62764"
    )
    tables = directory / "prot_and_elbr_bas2.f"
    assert hashlib.sha256(tables.read_bytes()).hexdigest() == (
        "0b51f107fcbd657ba2a6c88a5d976d3c9196f0d8f0dd2993ae13b6829316edfa"
    )
    source = (directory / "shieldose2.f").read_text()
    # Poison each call's untouched SPHERE elements, leaving all written values unchanged.
    source = source.replace("      implicit none", "      use, intrinsic :: ieee_arithmetic\n      implicit none", 1)
    assert source.count("      CALL SPHERE (ZL,dosSphIN,IMAX,dosSpOut)") == 4
    source = source.replace("      CALL SPHERE (ZL,dosSphIN,IMAX,dosSpOut)",
                            "      dosSpOut=ieee_value(0d0,ieee_quiet_nan)\n"
                            "      CALL SPHERE (ZL,dosSphIN,IMAX,dosSpOut)")
    with tempfile.TemporaryDirectory() as tmp:
        instrumented = Path(tmp) / "shieldose2.f"
        instrumented.write_text(source)
        exe = Path(tmp) / "reference"
        subprocess.run(["gfortran", "-O0", "-std=legacy", "-w", str(instrumented),
                        str(tables), str(DRIVER), "-o", str(exe)], check=True)
        reference = iter(subprocess.check_output([exe], text=True).splitlines())
    cases = list(inputs())
    results = subprocess.run(["node", "-e", JS, WASM], input=json.dumps(cases),
                             text=True, check=True, capture_output=True).stdout.splitlines()
    maxima = dict.fromkeys(GEOMETRIES, (0.0, 0.0, 0, 0))
    for case, rows in zip(cases, results, strict=True):
        geom = case["geometry"]
        abs_max, rel_max, compared, skipped = maxima[geom]
        for row, depth in zip(json.loads(rows), case["depths"], strict=True):
            z, *ref = map(float, next(reference).split())
            assert depth == z == row["depth_g_cm2"]
            for v, key in zip(ref, KEYS, strict=True):
                got = row[key]
                if math.isnan(v):
                    assert got is None, (key, got, depth, case)
                    skipped += 1
                    continue
                assert got is not None, (key, v, depth, case)
                absolute = abs(got-v)
                relative = absolute / abs(v) if v else 0.0
                assert (v != 0 and relative <= 1e-8) or got == v, (key, depth, v, got, case)
                abs_max, rel_max = max(abs_max, absolute), max(rel_max, relative)
                compared += 1
        maxima[geom] = (abs_max, rel_max, compared, skipped)
    assert next(reference, None) is None
    for geom, (absolute, relative, count, skipped) in maxima.items():
        print(f"{geom}: {count} values, {skipped} unevaluated; max abs {absolute:.17g} rad, max rel {relative:.17g}")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "crates/rad-shieldose2/upstream")
