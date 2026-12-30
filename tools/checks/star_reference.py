"""Generate STAR tables and optionally compare the WASM to native NIST STAR 1.2."""

import argparse
from hashlib import sha256
import json
from math import exp, isclose, isfinite, log
from pathlib import Path
import struct
import subprocess
import tarfile
from tempfile import TemporaryDirectory

ARCHIVE_SHA256 = "b8241beb0e721b6b89dd316e32b23ac6c80e9a8908bd43da1570216de51de2c6"
MODELS = (
    ("electron", "ESTAR", "EDCONV", "ENG.ELE", 81),
    ("proton", "PSTAR", "PCONV", "ENG.PRO", 133),
    ("alpha", "ASTAR", "ACONV", "ENG.ALF", 122),
)
MATERIALS = (("al", 13), ("si", 14), ("water", 276))
COMPOSITION_NAMES = {"al": "ALUMINUM", "si": "SILICON", "water": "WATER, LIQUID"}
TABLE = Path(__file__).resolve().parents[1] / "crates/rad-star/src/tables.bin"
NODE = """
const fs = require('node:fs');
(async () => {
  const {instance} = await WebAssembly.instantiate(fs.readFileSync(process.argv[1]));
  const w = instance.exports;
  const output = JSON.parse(fs.readFileSync(0, 'utf8')).map(spec => {
    const input = Buffer.from(JSON.stringify(spec));
    const ptr = w.alloc(input.length);
    try {
      new Uint8Array(w.memory.buffer, ptr, input.length).set(input);
      const out = w.rad_star_eval(ptr, input.length);
      const response = JSON.parse(Buffer.from(w.memory.buffer, out, w.result_len()));
      if (!response.ok) throw new Error(JSON.stringify(response));
      return response.result.result.result.rows;
    } finally { w.dealloc(ptr); }
  });
  process.stdout.write(JSON.stringify(output));
})().catch(err => { console.error(err); process.exitCode = 1; });
"""


def native_setup(source, model, converter):
    for program in (model, converter, "CONVERT"):
        result = subprocess.run(
            ["gfortran", "-std=legacy", "-O2", program + ".f", "-o", program],
            cwd=source, capture_output=True, text=True,
        )
        if result.returncode:
            raise RuntimeError(result.stderr)
    for program in (converter, "CONVERT"):
        subprocess.run([str(source / program)], cwd=source, check=True, capture_output=True)


def native_rows(source, model, material, energies=None):
    electron = model == "ESTAR"
    output = source / "rad-star.out"
    output.unlink(missing_ok=True)
    if energies is None:
        options = f"1\n1\n{material}\n1\n" if electron else f"{material}\n1\n"
    else:
        options = f"2\n1\n{material}\n1\n3\n" if electron else f"{material}\n3\n"
        options += f"{len(energies)}\n" + "\n".join(map(str, energies)) + "\n"
    result = subprocess.run(
        [str(source / model)], input=options + output.name + "\n",
        cwd=source, check=True, capture_output=True, text=True,
    )
    if not output.exists():
        raise RuntimeError(result.stdout)
    values = []
    for line in output.read_text(encoding="ascii").splitlines():
        parts = line.split()
        if len(parts) == (5 if electron and energies is not None else 7):
            try:
                row = tuple(map(float, parts))
            except ValueError:
                continue
            values.append(row)
    if energies is not None:
        if len(values) != len(energies) or any(
            not isclose(row[0], energy, rel_tol=0.00051)
            for row, energy in zip(values, energies, strict=True)
        ):
            raise ValueError(f"Unexpected {model} output for requested energy grid")
        return [
            (energy, row[3], None if electron else row[4])
            for row, energy in zip(values, energies, strict=True)
        ]
    return [(row[0], row[3], row[4]) for row in values]


def samples(energies, fractions):
    return [
        exp(log(low) + (log(high) - log(low)) * fraction)
        for low, high in zip(energies, energies[1:])
        for fraction in fractions
    ]


def reference(root, verify):
    data, checks = bytearray(), []
    for particle, model, converter, grid, count in MODELS:
        source = root / model
        native_setup(source, model, converter)
        composition = (source / "FCOMP").read_text(encoding="ascii").splitlines()
        if particle == "electron":
            grid_values = None
        else:
            grid_values = list(map(float, (source / grid).read_text().rstrip("\x1a").split()[1:]))
        for material, material_id in MATERIALS:
            rows = native_rows(source, model, material_id)
            energies = [row[0] for row in rows]
            if len(rows) != count or grid_values is not None and energies != grid_values:
                raise ValueError(f"Unexpected {model} standard grid")
            if particle != "electron":
                added = native_rows(source, model, material_id, samples(energies, (0.25, 0.5, 0.75)))
                rows = sorted(rows + added)
            index = next(i for i, line in enumerate(composition) if line.strip() == COMPOSITION_NAMES[material])
            density = float(composition[index + 1].split()[-1])
            data += struct.pack("<Hd", len(rows), density)
            for row in rows:
                if any(not isfinite(v) or v <= 0 for v in row):
                    raise ValueError(f"Invalid {model} value: {row}")
                data += struct.pack("<ddd", *row)
            if verify:
                expected = native_rows(source, model, material_id)
                holdout = samples(energies, (0.125, 0.375, 0.625, 0.875))
                expected += native_rows(source, model, material_id, holdout)
                checks.append((particle, material, expected))
    return data, checks


def compare(wasm, checks):
    specs, expected = [], []
    for particle, material, rows in checks:
        for i in range(0, len(rows), 64):
            chunk = rows[i:i + 64]
            specs.append(dict(particle=particle, material=material, energies_mev=[r[0] for r in chunk]))
            expected.append(chunk)
    result = subprocess.run(
        ["node", "-e", NODE, str(wasm.resolve())], input=json.dumps(specs),
        capture_output=True, text=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr)
    worst = {}
    for spec, rows, ref in zip(specs, json.loads(result.stdout), expected, strict=True):
        maxima = worst.setdefault((spec["particle"], spec["material"]), [0.0, 0.0, 0, 0])
        for row, (energy, stopping, range_) in zip(rows, ref, strict=True):
            for i, (key, expected_value) in enumerate((
                ("stopping_mev_cm2_g", stopping), ("csda_g_cm2", range_),
            )):
                if expected_value is None:
                    continue
                actual = row[key]
                err = abs(actual / expected_value - 1.0)
                limit = (0.015 if spec["particle"] == "electron" else 0.005) if i == 0 else 0.005
                if not isfinite(err) or err > limit:
                    raise ValueError(f"{spec}: {key} at {energy}: {actual} vs {expected_value} ({err:.3%})")
                maxima[i] = max(maxima[i], err)
                maxima[2 + i] += 1
    for (particle, material), (stop, range_, stop_count, range_count) in worst.items():
        print(f"{particle}/{material}: {stop_count} stopping ({stop:.3%} max), "
              f"{range_count} CSDA ({range_:.3%} max)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--wasm", type=Path, help="compare with the generated table and native references")
    args = parser.parse_args()
    if sha256(args.archive.read_bytes()).hexdigest() != ARCHIVE_SHA256:
        parser.error("NIST archive SHA-256 mismatch")
    with TemporaryDirectory() as tmp, tarfile.open(args.archive) as archive:
        archive.extractall(tmp, filter="data")
        data, checks = reference(Path(tmp), args.wasm is not None)
    if args.wasm:
        if data != TABLE.read_bytes():
            raise ValueError("Regenerated data differs from the embedded table")
        compare(args.wasm, checks)
    else:
        TABLE.write_bytes(data)
        print(f"{len(data)} B; SHA-256 {sha256(data).hexdigest()}")


if __name__ == "__main__":
    main()
