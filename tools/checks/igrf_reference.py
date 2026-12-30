"""Compare built IGRF-14 WASM with the official IAGA Fortran synthesis routine."""

import argparse
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

FORTRAN_SHA256 = "0c4fe0664d837b86c1d1fb4d2a354d6a14a29bbf028b550ab1342e1b828dd2c0"
DRIVER = """
      program compare
      implicit none
      integer kind, ios
      double precision yr, alt, theta, lon, x, y, z, f
   10 read(*,*,iostat=ios) yr, kind, alt, theta, lon
      if (ios.ne.0) stop
      call igrf14syn(0, yr, kind, alt, theta, lon, x, y, z, f)
      write(*,'(5ES25.16)') x,y,z,f,sqrt(x*x+y*y)
      go to 10
      end
"""
NODE = """
const fs = require('node:fs');
const buffer = fs.readFileSync(process.argv[1]);
const w = new WebAssembly.Instance(new WebAssembly.Module(buffer)).exports;
const batches = JSON.parse(fs.readFileSync(0, 'utf8')).map(spec => {
  const input = Buffer.from(JSON.stringify(spec));
  const ptr = w.alloc(input.length);
  try {
    new Uint8Array(w.memory.buffer, ptr, input.length).set(input);
    const out = w.rad_igrf_eval(ptr, input.length);
    const response = JSON.parse(Buffer.from(w.memory.buffer, out, w.result_len()));
    if (!response.ok) throw Error(response.error);
    return response.result.result.rows;
  } finally {
    w.dealloc(ptr);
  }
});
process.stdout.write(JSON.stringify(batches.flat()));
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fortran", type=Path)
    parser.add_argument("wasm", type=Path)
    args = parser.parse_args()
    source = args.fortran.read_bytes()
    if sha256(source).hexdigest() != FORTRAN_SHA256:
        raise ValueError("Unexpected IAGA IGRF-14 Fortran SHA-256")
    epochs = (1900.0, 1902.3, 1945.0, 1994.99, 1995.0, 1999.7, 2000.0,
              2017.5, 2020.0, 2024.99, 2025.0, 2027.7, 2030.0)
    locations = ((0, 0, 0), (35, 139, 500), (-40, -95, 700), (78, 15, 1200),
                 (-90, -179, 0), (90, 300, 0), (89.999, 180, 900),
                 (-0.01, -0.01, 35786), (67, 270, 22000), (25, -450, -0.4))
    points = [dict(coordinates=coordinates, lat_deg=lat, lon_deg=lon, alt_km=alt)
              for coordinates in ("geodetic", "geocentric") for lat, lon, alt in locations]
    specs = [dict(year=year, points=points) for year in epochs]
    native_input = "".join(
        f"{year} {kind} {alt + (6371.2 if kind == 2 else 0)} {90 - lat} {lon % 360}\n"
        for year in epochs for kind in (1, 2) for lat, lon, alt in locations
    )
    with TemporaryDirectory() as directory:
        work = Path(directory)
        marker = b"      subroutine igrf14syn ("
        offset = source.index(marker)
        (work / "synthesis.f").write_bytes(source[offset:])
        (work / "driver.f").write_text(DRIVER)
        subprocess.run(["gfortran", "-std=legacy", "-O2", "driver.f", "synthesis.f", "-o", "igrf"],
                       cwd=work, capture_output=True, text=True, check=True)
        native = subprocess.run([str(work / "igrf")], input=native_input,
                                capture_output=True, text=True, check=True).stdout.splitlines()
    browser = subprocess.run(["node", "-e", NODE, str(args.wasm.resolve())], input=json.dumps(specs),
                             capture_output=True, text=True, check=True)
    keys = ("north_nt", "east_nt", "down_nt", "total_nt", "horizontal_nt")
    maxima = dict.fromkeys(keys, 0.0)
    rows = json.loads(browser.stdout)
    if len(rows) != len(epochs) * len(points):
        raise ValueError("Incomplete WASM response")
    for i, (expected, row) in enumerate(zip(native, rows, strict=True)):
        for key, value in zip(keys, map(float, expected.split()), strict=True):
            diff = abs(row[key] - value)
            if not isfinite(diff) or diff > 1.0:
                raise ValueError(f"Case {i} {key}: native={value}, WASM={row[key]}")
            maxima[key] = max(maxima[key], diff)
    print(f"IAGA Fortran vs WASM: {len(rows)} locations/epochs, maximum absolute difference (nT):")
    print(", ".join(f"{k}={v:.6f}" for k, v in maxima.items()))


if __name__ == "__main__":
    main()
