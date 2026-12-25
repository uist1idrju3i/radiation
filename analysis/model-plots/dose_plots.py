import argparse
import csv
import itertools
import math
import zipfile
from pathlib import Path

from legacy_dose import DEPTHS
from plots import COLORS, DASHES, INK, WIDTH, Drawing, export


ORBITS = {"geo": "GEO", "iss": "ISS 類似", "sso": "SSO 類似"}
MODELS = {"AE9": "捕捉電子・制動放射", "AP9": "捕捉陽子"}
LEGACY = {"AE9": "AE8", "AP9": "AP8"}
IRENE_DEPTHS = (.1, .2, .3, .5, 1., 3., 10.)
PERCENTILE_DEPTHS = (1., 3., 10.)
PERCENTILES = (50, 75, 95)
SUPERSCRIPT = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def read(path):
    with path.open(newline="") as fp:
        return list(csv.DictReader(fp))


def annual_dose(rows, orbit, model, z, geometry="spherical2pi", stat="mean", *, day=False):
    if orbit == "geo" and model == "AP9" and z >= .4:
        return None
    batch = "calibration-day" if day else ("annual-geo" if orbit == "geo" else "annual-leo")
    match = [r for r in rows if (r["batch"], r["orbit"], r["model"], r["geometry"],
                                r["detector"], r["brems"], r["stat"],
                                float(r["mjd_start"]), float(r["mjd_end"])) ==
             (batch, orbit, model, geometry, "Si", "1", stat, 59945., 59946. if day else 60310.)]
    if len(match) != 1:
        raise ValueError(f"Missing or duplicate annual dose: {orbit}/{model}/{geometry}/{stat}")
    cell = match[0][f"rad_at_{z:g}_mm_Al"]
    dose = float(cell) if cell else math.nan
    return dose if math.isfinite(dose) and dose > 0 else None


def annual_ratios(rows):
    for model, orbit in itertools.product(MODELS, ORBITS):
        denom = annual_dose(rows, orbit, model, .1)
        if denom is None:
            raise ValueError(f"Invalid 0.1 mm denominator: {orbit}/{model}")
        for z in IRENE_DEPTHS:
            dose = annual_dose(rows, orbit, model, z)
            yield model, orbit, z, float(f"{dose / denom:.2g}") if dose is not None else ""


def irene_absolute_panels(rows):
    for model, title in MODELS.items():
        data = {}
        for orbit, z in itertools.product(ORBITS, IRENE_DEPTHS):
            dose = annual_dose(rows, orbit, model, z)
            data[orbit, z] = float(f"{dose / 100:.2g}") if dose is not None else ""
        yield title, data


def percentile_drawing(rows, *, day=False):
    title = "1日の統計モード比較" if day else "Mean に対する百分位"
    plot = Drawing(title, WIDTH, 537)
    plot.text(18, 7, 390, title, 21, bold=True)
    plot.text(18, 34, 390, f"IRENE 1.58.001 / ISS 類似・{'1日' if day else '1年'}・Al 半球・Si", 14)
    plot.text(18, 58, 390, "● P50       ■ P75       ◆ P95", 15)
    for i, (model, title) in enumerate(MODELS.items()):
        top = 92 + 209 * i
        plot.text(18, top, 390, f"{model}：{title}", 16, bold=True)
        plot.text(18, top + 21, 390,
                  "Monte Carlo ÷ Perturbed Mean（対数）" if day else "百分位 ÷ Mean（対数）", 14)
        left, right, ceil, floor = 66, 388, top + 56, top + 159
        values = {}
        for z, p in itertools.product(PERCENTILE_DEPTHS, PERCENTILES):
            mean = annual_dose(rows, "iss", model, z, stat=f"perturbed_percent{p}" if day else "mean", day=day)
            value = annual_dose(rows, "iss", model, z, stat=f"{'mc' if day else 'perturbed'}_percent{p}", day=day)
            if mean is None or value is None:
                raise ValueError(f"Invalid annual percentile or mean: {model}/{z:g}/{p}")
            values[z, p] = float(f"{value / mean:.2g}")
        lo = min(0, math.floor(math.log10(min(values.values()))))
        hi = max(1, math.ceil(math.log10(max(values.values()))))
        def y(value):
            return floor - (floor - ceil) * (math.log10(value) - lo) / (hi - lo)
        for log in range(lo, hi + 1):
            tick = 10**log
            plot.line([(left, y(tick)), (right, y(tick))], INK if log == 0 else "#dce3eb")
            plot.text(10, y(tick) - 11, 49, f"{tick:g}", 14, "right")
        plot.line([(left, ceil), (left, floor), (right, floor)], INK, 1.5)
        for j, z in enumerate(PERCENTILE_DEPTHS):
            center = left + (right - left) * (j + .5) / len(PERCENTILE_DEPTHS)
            plot.text(center - 25, floor + 2, 50, f"{z:g}", 14, "center")
            for k, (p, marker) in enumerate(zip(PERCENTILES, ("ellipse", "rectangle", "rhombus"), strict=True)):
                plot.box(center + (k - 1) * 18 - 5, y(values[z, p]) - 5, 10, 10, "",
                         f"{marker};fillColor={COLORS[k]};strokeColor=none;")
        plot.text(left, floor + 25, right - left, "遮蔽厚（mm Al）", 14, "center")
    return plot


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


def drawing(panels, relative, *, irene=False):
    heading = "遮蔽厚と相対線量" if relative else "遮蔽厚と吸収線量"
    software = "IRENE 1.58.001 / AE9・AP9" if irene else "IRBEM 5.1.1 / SHIELDOSE-2 2.10"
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
        label = "0.1 mm Al に対する比" if relative else "吸収線量（Gy(Si)）"
        plot.text(18, top, 390, title, 16, bold=True)
        plot.text(18, top + 20, 390, label, 14)
        left, right, ceil, floor = 66, 388, top + 49, top + 169
        logs = [math.log10(float(v)) for v in data.values() if v != "" and float(v) > 0]
        low, high = math.floor(min(logs)), math.ceil(max(logs))
        high = max(low + 1, high)
        stride = max(1, math.ceil((high - low) / 5))
        def x(z):
            return left + (right - left) * (math.log10(z) + 1) / (2 if irene else 3)
        def ylog(log):
            return floor - (floor - ceil) * (log - low) / (high - low)
        for z in ((.1, 1, 10) if irene else (.1, 1, 10, 100)):
            plot.line([(x(z), ceil), (x(z), floor)], "#dce3eb")
            plot.text(x(z) - 18, floor + 1, 36, f"{z:g}", 14, "center")
        for log in range(low, high + 1, stride):
            y = ylog(log)
            plot.line([(left, y), (right, y)], "#dce3eb")
            plot.text(10, y - 11, 49, "10" + str(log).translate(SUPERSCRIPT), 14, "right")
        plot.line([(left, ceil), (left, floor), (right, floor)], INK, 1.5)
        for j, orbit in enumerate(ORBITS):
            for valid, group in itertools.groupby(IRENE_DEPTHS if irene else DEPTHS, lambda z: data[orbit, z] != "" and
                                                   float(data[orbit, z]) > 0):
                if valid:
                    points = [(x(z), ylog(math.log10(float(data[orbit, z])))) for z in group]
                    if len(points) >= 2:
                        plot.line(points, COLORS[j], 2, DASHES[j])
                    if irene:
                        for x0, y0 in points:
                            marker = ("ellipse", "rectangle", "rhombus")[j]
                            plot.box(x0 - 3, y0 - 3, 6, 6, "",
                                     f"{marker};fillColor={COLORS[j]};strokeColor=none;")
        plot.text(left, floor + 24, right - left, "遮蔽厚（mm Al）", 14, "center")
    return plot


def comparison(rows, kind, model, orbit, z):
    mean = annual_dose(rows, orbit, model, z)
    if mean is None:
        return None
    if kind == "orbit":
        denom = annual_dose(rows, "iss", model, z)
    elif kind == "model":
        denom = annual_dose(rows, orbit, LEGACY[model], z)
    elif kind == "geometry":
        mean, denom = annual_dose(rows, orbit, model, z, "finiteslab"), mean
    elif kind == "electron-share":
        proton = annual_dose(rows, orbit, "AP9", z)
        denom, mean = (mean + proton if proton is not None else None), mean * 100
    else:
        raise ValueError(kind)
    return None if mean is None or denom is None else float(f"{mean / denom:.2g}")


def series_drawing(title, subtitle, xlabel, ylabel, panels, *, percent_max=None):
    plot = Drawing(title, WIDTH, 67 + 205 * len(panels))
    plot.text(18, 7, 390, title, 21, bold=True)
    plot.text(18, 34, 390, subtitle, 14)
    for i, (heading, series, ticks) in enumerate(panels):
        top = 65 + 205 * i
        plot.text(18, top, 390, heading, 16, bold=True)
        plot.text(18, top + 22, 390, ylabel, 14)
        left, right, ceiling, floor = 66, 388, top + 67, top + 154
        logs = [math.log10(y) for _label, points in series for _, y in points if y is not None and y > 0]
        lo = min(0, math.floor(min(logs))) if "比（" in ylabel else math.floor(min(logs))
        hi = max(lo + 1, math.ceil(max(logs)))
        def x(value):
            return left + (right - left) * math.log(value / ticks[0]) / math.log(ticks[-1] / ticks[0])
        def y(value):
            return floor - (floor - ceiling) * (value / percent_max if percent_max else (math.log10(value) - lo) / (hi - lo))
        yticks = ([percent_max * k / 4 for k in range(5)] if percent_max else
                  [10.**n for n in sorted(set(range(lo, hi + 1, max(1, math.ceil((hi - lo) / 3)))) | ({0} if "比（" in ylabel else set()))])
        for tick in yticks:
            plot.line([(left, y(tick)), (right, y(tick))], INK if not percent_max and tick == 1 else "#dce3eb")
            label = f"{tick:g}" if percent_max else "10" + str(round(math.log10(tick))).translate(SUPERSCRIPT)
            plot.text(10, y(tick) - 11, 49, label, 13, "right")
        for tick in ticks:
            plot.line([(x(tick), ceiling), (x(tick), floor)], "#dce3eb")
            plot.text(x(tick) - 24, floor + 1, 48, f"{tick:g}", 13, "center")
        plot.line([(left, ceiling), (left, floor), (right, floor)], INK, 1.5)
        for k, (label, points) in enumerate(series):
            start = left + k * 109
            plot.line([(start, top + 55), (start + 18, top + 55)], COLORS[k], 2, DASHES[k])
            plot.text(start + 23, top + 43, 83, label, 13)
            for valid, group in itertools.groupby(points, lambda p: p[1] is not None and (percent_max or p[1] > 0)):
                if valid:
                    coords = [(x(a), y(b)) for a, b in group]
                    if len(coords) > 1:
                        plot.line(coords, COLORS[k], 2, DASHES[k], exact=True)
                    for px, py in coords:
                        plot.box(px - 3, py - 3, 6, 6, "",
                                 f"{('ellipse', 'rectangle', 'rhombus')[k]};fillColor={COLORS[k]};strokeColor=none;")
        plot.text(left, floor + 21, right - left, xlabel, 14, "center")
    return plot


def comparison_drawing(rows, kind):
    title = {"orbit": "軌道による年間線量の違い", "model": "新旧モデルの年間線量の違い",
             "geometry": "遮蔽形状による年間線量の違い", "electron-share": "年間線量に占める電子側の割合"}[kind]
    panels = []
    for model in (("AE9",) if kind == "electron-share" else MODELS):
        series = [(ORBITS[orbit], [(z, comparison(rows, kind, model, orbit, z)) for z in IRENE_DEPTHS])
                  for orbit in ORBITS if orbit != "iss" or kind != "orbit"]
        panels.append(("捕捉電子・制動放射の寄与" if kind == "electron-share" else f"{model}：{MODELS[model]}",
                       series, (.1, 1, 10)))
    return series_drawing(title, "IRENE 1.58.001 / Al・Si・1年・Mean", "遮蔽厚（mm Al）",
                          "AE9 ÷ (AE9 + AP9)（%）" if kind == "electron-share" else "線量比（対数）",
                          panels, percent_max=100 if kind == "electron-share" else None)


def fluence_series(archive, orbit, model):
    batch = "annual-geo" if orbit == "geo" else "annual-leo"
    name = f"irene-runs/{batch}/{orbit}-{model}-spherical2pi/out_mean_fluenceFull.txt"
    lines = archive.read(name).decode().splitlines()
    header = next(line for line in lines if line.startswith("# Energy levels (MeV):"))
    energies = list(map(float, header.split(":", 1)[1].split()))
    data, = [line for line in lines if line and not line.startswith("#")]
    end, _, _, _, *values = map(float, data.split(","))
    if end != 60310 or len(energies) != 41 or len(values) != 41:
        raise ValueError(f"Unexpected Full fluence: {name}")
    return [(e, float(f"{v:.2g}") if math.isfinite(v) and v > 0 else None)
            for e, v in zip(energies, values, strict=True)]


def archive_drawings(archive):
    panels = [(model, [(label, fluence_series(archive, orbit, model)) for orbit, label in ORBITS.items()], ticks)
              for model, ticks in (("AE9", (.04, .1, 1, 10)), ("AP9", (.1, 1, 10, 100, 2000)))]
    yield "irene-annual-fluence", series_drawing(
        "年間の入射フルエンス", "IRENE 1.58.001 / 捕捉粒子・Mean", "運動エネルギー（MeV）",
        "微分フルエンス（cm⁻² MeV⁻¹・対数）", panels)
    rows = list(csv.DictReader(archive.read("sso800/comparison.csv").decode().splitlines()))
    panels = []
    for model, ticks in (("AE8 MAX", (.05, .1, 1, 7)), ("AP8 MIN", (.1, 1, 10, 250))):
        points = []
        for row in rows:
            if row["model"] == model:
                reference, refined = float(row["flux60"]), float(row["flux30"])
                percent = float(f"{100 * abs(reference / refined - 1):.2g}") if min(reference, refined) > 0 else None
                points.append((float(row["energy_MeV"]), percent))
        if len(points) != 41:
            raise ValueError(f"Expected 41 cadence comparisons: {model}")
        panels.append((model, [("絶対相対差", points)], ticks))
    yield "irbem-sso-time-step", series_drawing(
        "SSO 800 km：時間刻みの比較", "IRBEM 5.1.1 / 2023年の4日・30秒と60秒", "運動エネルギー（MeV）",
        "30秒を基準とした差（%）", panels, percent_max=2)


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--absolute", nargs=2, type=Path, metavar=("BASE", "HALF_STEP"))
    mode.add_argument("--irene", "--relative", type=Path, metavar="SUMMARY_CSV")
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--work", required=True, type=Path)
    parser.add_argument("--drawio", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if args.irene:
        summary = read(args.irene)
        ratios = list(annual_ratios(summary))
        panels = [(f"{model}：{title}", {(orbit, z): v for m, orbit, z, v in ratios if m == model})
                  for model, title in MODELS.items()]
        absolute = [(f"{model}：{title}", data) for model, (title, data) in
                    zip(MODELS, irene_absolute_panels(summary), strict=True)]
        figures = {
            "irene-absolute-dose": drawing(absolute, False, irene=True),
            "irene-relative-dose": drawing(panels, True, irene=True),
            "irene-dose-percentiles": percentile_drawing(summary),
            "irene-orbit-ratios": comparison_drawing(summary, "orbit"),
            "irene-model-ratios": comparison_drawing(summary, "model"),
            "irene-geometry-ratios": comparison_drawing(summary, "geometry"),
            "irene-electron-share": comparison_drawing(summary, "electron-share"),
            "irene-one-day-statistics": percentile_drawing(summary, day=True),
        }
        if args.archive:
            with zipfile.ZipFile(args.archive) as archive:
                figures.update(archive_drawings(archive))
    else:
        panels = list(absolute_panels(*map(read, args.absolute)))
        figures = {"irbem-dose-depth": drawing(panels, False)}
    for name, figure in figures.items():
        export(figure, args.drawio, args.work, args.out / f"{name}.drawio.svg")


if __name__ == "__main__":
    main()
