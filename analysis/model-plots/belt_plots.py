import argparse
import csv
import itertools
import math
from pathlib import Path

from belt_spectra import MODELS
from plots import COLORS, DASHES, INK, WIDTH, Drawing, export


ORBITS = {"iss": "LEO 400 km", "sso-800": "SSO 800 km", "geo": "GEO"}
SUPERSCRIPT = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def spectra(paths):
    data = {}
    for path in paths:
        with path.open(newline="") as stream:
            for row in csv.DictReader(stream):
                orbit, model = row["orbit"], row["model"]
                if orbit not in ORBITS:
                    continue
                energy = float(row["energy_MeV"])
                flux = float(row["flux_per_cm2_s_MeV"])
                key = orbit, model, energy
                if key in data or not math.isfinite(flux) or flux < 0:
                    raise ValueError(f"{path}: {key}")
                data[key] = flux if int(row["valid_samples"]) > 0 else None
    for model in MODELS:
        energy = {e for _, m, e in data if m == model}
        if len(energy) != 41 or any((o, model, e) not in data for o in ORBITS for e in energy):
            raise ValueError(f"Missing spectrum bins: {model}")
    return data


def positive_runs(pairs):
    for positive, run in itertools.groupby(pairs, lambda pair: pair[1] is not None and pair[1] > 0):
        if positive:
            yield list(run)


def drawing(data, proton_peak):
    title = "地球放射線帯の捕捉粒子"
    plot = Drawing(title, WIDTH, 574)
    plot.text(18, 7, 380, title, 21, bold=True)
    plot.text(18, 34, 380, "IRBEM 5.1.1・2023年・追加遮蔽なし", 14)
    for i, name in enumerate(ORBITS.values()):
        x0 = 48 + i * 117
        plot.line([(x0, 72), (x0 + 19, 72)], COLORS[i], 2, DASHES[i])
        plot.text(x0 + 23, 61, 91, name, 13)
    for i, (model, name) in enumerate(zip(MODELS, ("捕捉電子", "捕捉陽子"), strict=True)):
        top = 87 + 222 * i
        plot.text(18, top, 380, f"{name}（{model}）", 16, bold=True)
        plot.text(18, top + 22, 380, "全方向微分フラックス（cm⁻² s⁻¹ MeV⁻¹）", 13)
        energies = [math.log10(e) for _, m, e in data if m == model]
        if name == "捕捉陽子":
            energies.append(math.floor(math.log10(proton_peak[0])))
        fluxes = [math.log10(v) for (_, m, _), v in data.items()
                  if m == model and v is not None and v > 0]
        xmin, xmax = min(energies), max(energies)
        ymin = math.floor(min(fluxes))
        ymax = max(ymin + 1, math.ceil(max(fluxes)))
        left, right, ceiling, floor = 68, 389, top + 51, top + 171

        def x(e):
            return left + (right - left) * (math.log10(e) - xmin) / (xmax - xmin)

        def y(log):
            return floor - (floor - ceiling) * (log - ymin) / (ymax - ymin)

        for exp in range(math.ceil(xmin), math.floor(xmax) + 1):
            tick = x(10 ** exp)
            plot.line([(tick, ceiling), (tick, floor)], "#dce3eb")
            plot.text(tick - 22, floor + 1, 44, f"{10**exp:g}", 13, "center")
        for exp in range(ymin, ymax + 1, max(1, math.ceil((ymax - ymin) / 5))):
            axis = y(exp)
            plot.line([(left, axis), (right, axis)], "#dce3eb")
            plot.text(8, axis - 11, 53, "10" + str(exp).translate(SUPERSCRIPT), 13, "right")
        plot.line([(left, ceiling), (left, floor), (right, floor)], INK, 1.5)
        if name == "捕捉陽子":
            peak_energy, peak_let = proton_peak
            ref = x(peak_energy)
            plot.line([(ref, ceiling), (ref, floor)], "#64748b", 1, "3 3")
            plot.text(right - 235, top + 2, 235, f"Si 中の陽子 LET ピーク：{peak_let:.2f} MeV·cm²/mg", 11, "right")
        for j, orbit in enumerate(ORBITS):
            values = sorted((e, v) for (o, m, e), v in data.items() if (o, m) == (orbit, model))
            for run in positive_runs(values):
                points = [(x(e), y(math.log10(v))) for e, v in run]
                if len(points) > 1:
                    plot.line(points, COLORS[j], 2, DASHES[j])
                else:
                    px, py = points[0]
                    plot.box(px - 2, py - 2, 4, 4, "", f"ellipse;fillColor={COLORS[j]};strokeColor=none;")
        plot.text(left, floor + 21, right - left, "運動エネルギー（MeV）", 13, "center")
    plot.text(18, 531, 380, "LEO・GEO：年平均。SSO：代表4日平均。", 13)
    plot.text(18, 550, 380, "未定義・ゼロは非表示。磁気圏外は適用外。", 13)
    return plot


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("csv", type=Path, nargs="+")
    parser.add_argument("--proton-si", type=Path, required=True)
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--drawio", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    with args.proton_si.open(newline="") as source:
        proton_peak = max(((float(row["energy_MeV_per_nucleon"]), float(row["LET_Si_MeV_cm2_mg"]))
                           for row in csv.DictReader(source)), key=lambda point: point[1])
    export(drawing(spectra(args.csv), proton_peak), args.drawio, args.work, args.out)


if __name__ == "__main__":
    main()
