import argparse
import csv
import itertools
import math
from pathlib import Path

from legacy_dose import DEPTHS
from plots import COLORS, DASHES, INK, WIDTH, Drawing, export


ORBITS = {"geo": "GEO", "iss": "ISS 類似", "sso": "太陽同期"}
MODELS = {"AE9": "捕捉電子・制動放射", "AP9": "捕捉陽子"}
SUPERSCRIPT = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def read(path):
    with path.open(newline="") as fp:
        return list(csv.DictReader(fp))


def annual_ratios(rows):
    for model, orbit in itertools.product(MODELS, ORBITS):
        batch = "annual-geo" if orbit == "geo" else "annual-leo"
        match = [r for r in rows if (r["batch"], r["orbit"], r["model"], r["geometry"],
                                    r["detector"], r["brems"], r["stat"], float(r["mjd_end"])) ==
                 (batch, orbit, model, "spherical2pi", "Si", "1", "mean", 60310.0)]
        if len(match) != 1:
            raise ValueError(f"Missing or duplicate annual mean: {orbit}/{model}")
        doses = [float(match[0][key]) if match[0][key] else math.nan
                 for key in (f"rad_at_{z:g}_mm_Al" for z in DEPTHS)]
        denom = doses[DEPTHS.index(1.)]
        if not math.isfinite(denom) or denom <= 0:
            raise ValueError(f"Invalid 1 mm denominator: {orbit}/{model}")
        for z, value in zip(DEPTHS, doses, strict=True):
            yield model, orbit, z, value / denom if math.isfinite(value) and value >= 0 else ""


def checked_absolute(base, refined):
    def keyed(rows):
        data = {(r["orbit"], float(r["depth_mm_Al"])): float(r["total_Gy_Si"]) for r in rows}
        if len(data) != len(rows) or set(data) != set(itertools.product(ORBITS, DEPTHS)):
            raise ValueError("Expected all 34 depths for each orbit")
        if any(not math.isfinite(v) or v < 0 for v in data.values()):
            raise ValueError("Invalid total dose")
        return data
    result, repeat = map(keyed, (base, refined))
    for orbit, z in itertools.product(ORBITS, (1., 3., 10.)):
        if repeat[orbit, z] <= 0 or abs(result[orbit, z] / repeat[orbit, z] - 1) > .05:
            raise ValueError(f"Time-step sensitivity exceeds 5%: {orbit}/{z:g} mm")
    return result


def absolute_panels(base, refined):
    total = checked_absolute(base, refined)
    yield "捕捉電子・制動放射・捕捉陽子の合計", total
    for title, component in (("捕捉電子（直接）", "electron"),
                             ("捕捉電子が生じる制動放射", "bremsstrahlung"),
                             ("捕捉陽子", "trapped_proton")):
        values = {(r["orbit"], float(r["depth_mm_Al"])): float(r[f"{component}_Gy_Si"]) for r in base}
        if any(not math.isfinite(v) or v < 0 for v in values.values()):
            raise ValueError(f"Invalid {component} dose")
        yield title, values


def drawing(panels, relative):
    heading = "遮蔽厚と相対線量" if relative else "遮蔽厚と吸収線量"
    software = "IRENE 1.58.001 / AE9・AP9" if relative else "IRBEM 5.1.1 / SHIELDOSE-2 2.10"
    plot = Drawing(heading, WIDTH, 140 + 209 * len(panels))
    plot.text(18, 7, 380, heading, 21, bold=True)
    plot.text(18, 33, 380, software, 15)
    plot.text(18, 56, 380, "捕捉粒子・1年・Al 半球・Si", 15)
    for i, (orbit, label) in enumerate(ORBITS.items()):
        left = 65 + 109 * i
        plot.line([(left, 92), (left + 19, 92)], COLORS[i], 2, DASHES[i])
        plot.text(left + 23, 81, 82, label, 14)
    for i, (title, data) in enumerate(panels):
        top = 107 + 209 * i
        label = "1 mm Al に対する比" if relative else "吸収線量（Gy(Si)）"
        plot.text(18, top, 390, title, 16, bold=True)
        plot.text(18, top + 20, 390, label, 14)
        left, right, ceil, floor = 66, 388, top + 49, top + 169
        logs = [math.log10(float(v)) for v in data.values() if v != "" and float(v) > 0]
        low, high = math.floor(min(logs)), math.ceil(max(logs))
        high = max(low + 1, high)
        stride = max(1, math.ceil((high - low) / 5))
        def x(z):
            return left + (right - left) * (math.log10(z) + 1) / 3
        def ylog(log):
            return floor - (floor - ceil) * (log - low) / (high - low)
        for z in (.1, 1, 10, 100):
            plot.line([(x(z), ceil), (x(z), floor)], "#dce3eb")
            plot.text(x(z) - 18, floor + 1, 36, f"{z:g}", 14, "center")
        for log in range(low, high + 1, stride):
            y = ylog(log)
            plot.line([(left, y), (right, y)], "#dce3eb")
            plot.text(10, y - 11, 49, "10" + str(log).translate(SUPERSCRIPT), 14, "right")
        plot.line([(left, ceil), (left, floor), (right, floor)], INK, 1.5)
        for j, orbit in enumerate(ORBITS):
            for valid, group in itertools.groupby(DEPTHS, lambda z: data[orbit, z] != "" and
                                                   float(data[orbit, z]) > 0):
                if valid:
                    points = [(x(z), ylog(math.log10(float(data[orbit, z])))) for z in group]
                    if len(points) >= 2:
                        plot.line(points, COLORS[j], 2, DASHES[j])
        plot.text(left, floor + 24, right - left, "遮蔽厚（mm Al）", 14, "center")
    return plot


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--absolute", nargs=2, type=Path, metavar=("BASE", "HALF_STEP"))
    mode.add_argument("--relative", type=Path, metavar="PRIVATE_CSV")
    parser.add_argument("--work", required=True, type=Path)
    parser.add_argument("--drawio", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if args.relative:
        rows = list(annual_ratios(read(args.relative)))
        with (args.work / "irene-ratios.csv").open("w", newline="") as fp:
            writer = csv.writer(fp)
            writer.writerow(("model", "orbit", "depth_mm_Al", "ratio_to_1_mm"))
            writer.writerows(rows)
        panels = [(title, {(orbit, z): v for m, orbit, z, v in rows if m == model})
                  for model, title in MODELS.items()]
        name = "irene-relative-dose"
    else:
        panels = list(absolute_panels(*map(read, args.absolute)))
        name = "irbem-dose-depth"
    export(drawing(panels, bool(args.relative)), args.drawio, args.work, args.out / f"{name}.drawio.svg")


if __name__ == "__main__":
    main()
