import argparse
from collections import defaultdict
import csv
import math
from pathlib import Path

from belt_plots import ORBITS, SUPERSCRIPT, positive_runs
from belt_shielding import MIN_SHIELDED_ELECTRON_MEV
from plots import COLORS, DASHES, INK, WIDTH, Drawing, export
from shielded_let import THICKNESSES


ORBITS = ORBITS | {"outside": "磁気圏外"}
ORBIT_STYLES = tuple(zip((*COLORS, "#176446"), (*DASHES, "8 3 2 3"), strict=True))
ION_STYLES = ORBIT_STYLES + (("#8b2346", "10 3"), ("#435a18", "3 2 1 2"))
GCR_IONS = {
    label: tuple(f"z{z}_flux_per_cm2_day" for z in range(first, last + 1))
    for label, first, last in (
        ("H", 1, 1), ("He", 2, 2), ("Li〜O", 3, 8),
        ("F〜S", 9, 16), ("Cl〜Ca", 17, 20), ("Sc〜Ni", 21, 28),
    )
}
SEP_IONS = {ion: (f"{ion}_flux_per_cm2_day",) for ion in ("H", "He", "O")}
LET = "LET_Si_MeV_cm2_mg"
INTENSITY = "total_flux_per_cm2_day"
ENERGY = "energy_MeV"
DIFFERENTIAL = "flux_per_cm2_s_MeV"
X_LET = "Si 中 LET（MeV·cm²/mg）"
Y_LET = "積分フラックス（cm⁻² day⁻¹、片面）"
Y_BELT = "微分フラックス（cm⁻² s⁻¹ MeV⁻¹、片面）"


def read_curves(path, keys, x_column, y_column):
    curves = defaultdict(list)
    with path.open(newline="") as source:
        for row in csv.DictReader(source):
            key = tuple(float(row[name]) if name == "al_mm" else row[name] for name in keys)
            x, y = float(row[x_column]), float(row[y_column]) if row[y_column] else None
            if (not math.isfinite(x) or x <= 0 or
                    (y is not None and (not math.isfinite(y) or y < 0)) or
                    (curves[key] and x <= curves[key][-1][0])):
                raise ValueError(f"{path}: invalid curve point {key}, {x}, {y}")
            curves[key].append((x, y))
    return dict(curves)


def read_ions(path, groups, *, by_period):
    panels = defaultdict(lambda: [[] for _ in groups])
    with path.open(newline="") as source:
        for row in csv.DictReader(source):
            if row["orbit"] != "outside":
                continue
            curves = panels[row["period"] if by_period else None]
            for curve, columns in zip(curves, groups.values(), strict=True):
                values = [float(row[column]) for column in columns]
                if any(not math.isfinite(value) or value < 0 for value in values):
                    raise ValueError(f"{path}: invalid ion fluxes")
                curve.append((float(row[LET]), math.fsum(values)))
    return dict(panels)


def limits(curves):
    xs = [x for curve in curves for x, _ in curve]
    ys = [y for curve in curves for _, y in curve if y is not None and y > 0]
    return (math.log10(min(xs)), math.log10(max(xs)),
            math.floor(math.log10(min(ys))), math.ceil(math.log10(max(ys))))


def legend(plot, labels):
    for i, (label, (color, dash)) in enumerate(zip(labels, ORBIT_STYLES, strict=True)):
        left = 20 + 98 * i
        plot.line([(left, 62), (left + 16, 62)], color, 2, dash)
        plot.text(left + 19, 51, 78, label, 12)


def panel(plot, top, title, xlabel, ylabel, curves, bounds, *, fe=False, styles=ORBIT_STYLES):
    xmin, xmax, ymin, ymax = bounds
    ymax = max(ymin + 1, ymax)
    left, right, ceiling, floor = 68, 394, top + 50, top + 170

    def x(value):
        return left + (right - left) * (math.log10(value) - xmin) / (xmax - xmin)

    def y(exponent):
        return floor - (floor - ceiling) * (exponent - ymin) / (ymax - ymin)

    plot.text(18, top, 380, title, 16, bold=True)
    plot.text(18, top + 21, 380, ylabel, 13)
    for exp in range(math.ceil(xmin), math.floor(xmax) + 1):
        tick = x(10**exp)
        plot.line([(tick, ceiling), (tick, floor)], "#dce3eb")
        plot.text(tick - 22, floor + 1, 44, f"{10**exp:g}", 12, "center")
    for exp in range(ymin, ymax + 1, max(1, math.ceil((ymax - ymin) / 5))):
        axis = y(exp)
        plot.line([(left, axis), (right, axis)], "#dce3eb")
        plot.text(8, axis - 11, 53, "10" + str(exp).translate(SUPERSCRIPT), 12, "right")
    plot.line([(left, ceiling), (left, floor), (right, floor)], INK, 1.5)
    if fe:
        reference = x(29.4)
        plot.line([(reference, ceiling), (reference, floor)], "#64748b", 1, "3 3")
        plot.text(reference - 90, ceiling - 20, 86, "Fe 参照 29.4", 12, "right")
    for curve, (color, dash) in zip(curves, styles, strict=True):
        for run in positive_runs(curve):
            points = [(x(a), y(math.log10(b))) for a, b in run]
            if len(points) > 1:
                plot.line(points, color, 2, dash)
            else:
                px, py = points[0]
                plot.box(px - 2, py - 2, 4, 4, "", f"ellipse;fillColor={color};strokeColor=none;")
    plot.text(left, floor + 22, right - left, xlabel, 13, "center")


def let_drawing(title, groups, notes, *, ion_labels, ion_groups):
    ion_top = 78 + 215 * len(groups)
    notes_top = ion_top + 36 + 215 * len(ion_groups)
    plot = Drawing(title, WIDTH, notes_top + 12 + 19 * len(notes))
    plot.text(18, 7, 380, title, 20, bold=True)
    plot.text(18, 32, 380, "天頂向き平板の片面・追加遮蔽なし", 14)
    legend(plot, tuple(ORBITS.values()))
    for i, (name, curves, fe) in enumerate(groups):
        panel(plot, 78 + 215 * i, name, X_LET, Y_LET, curves, limits(curves), fe=fe)
    plot.text(18, ion_top, 384, "磁気圏外の元素別寄与（追加遮蔽なし）", 16, bold=True)
    styles = ION_STYLES[:len(ion_labels)]
    for i, (label, (color, dash)) in enumerate(zip(ion_labels, styles, strict=True)):
        left = 18 + 65 * i
        plot.line([(left, ion_top + 28), (left + 13, ion_top + 28)], color, 2, dash)
        plot.text(left + 16, ion_top + 17, 49, label, 12)
    ion_bounds = limits([curve for _, curves, _ in ion_groups for curve in curves])
    for i, (name, curves, fe) in enumerate(ion_groups):
        panel(plot, ion_top + 36 + 215 * i, name, X_LET, Y_LET, curves,
              ion_bounds, fe=fe, styles=styles)
    for i, note in enumerate(notes):
        plot.text(18, notes_top + 2 + 19 * i, 384, note, 13)
    return plot


def shield_drawing(orbit, belt, gcr, sep):
    title = f"{ORBITS[orbit]}：Al 平板による変化"
    groups = []
    for model, name in (("AE8 MAX", "捕捉電子（AE8 MAX）"), ("AP8 MIN", "捕捉陽子（AP8 MIN）")):
        if orbit != "outside":
            groups.append((name, "出口運動エネルギー（MeV）", Y_BELT, belt, orbit, model, False))
    groups.extend([
        ("GCR・太陽活動極大", X_LET, Y_LET, gcr, orbit, "solar-max", True),
        ("GCR・太陽活動極小", X_LET, Y_LET, gcr, orbit, "solar-min", True),
        ("SEP・2003年10月28日事象", X_LET, Y_LET, sep, orbit, None, False),
    ])
    notes = [
        "出口の未評価範囲・二次粒子は描かない。",
        "Fe 参照は粒子全体の LET 上限ではない。",
        "SEP は O の停止ピークより高い LET を未評価。",
    ]
    if orbit != "outside":
        notes[:0] = [
            "捕捉成分の入射は等方と仮定（片面は全方向量の 1/4）。",
            "遮蔽後の電子は 0.01 MeV 未満の点が疎なため省略。",
        ]
    plot = Drawing(title, WIDTH, 99 + 215 * len(groups) + 19 * len(notes))
    plot.text(18, 7, 380, title, 20, bold=True)
    basis = {"outside": "捕捉成分は適用外", "sso-800": "捕捉成分：代表4日平均"}.get(orbit, "捕捉成分：年平均")
    plot.text(18, 32, 380, f"一次粒子のみ・{basis}", 14)
    legend(plot, tuple(f"{thickness:g} mm" for thickness in THICKNESSES))
    for i, (name, xlabel, ylabel, data, orbit_key, series, fe) in enumerate(groups):
        curves = [data[(orbit_key, thickness, series) if series else (orbit_key, thickness)]
                  for thickness in THICKNESSES]
        common = [curve for key, curve in data.items() if len(key) == 2 or key[-1] == series]
        panel(plot, 78 + 215 * i, name, xlabel, ylabel, curves, limits(common), fe=fe)
    for i, note in enumerate(notes):
        plot.text(18, 82 + 215 * len(groups) + 19 * i, 384, note, 13)
    return plot


def main():
    parser = argparse.ArgumentParser()
    for name in ("gcr", "sep", "gcr-shield", "sep-shield", "belt-shield", "work", "drawio", "out"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    args = parser.parse_args()
    gcr = read_curves(args.gcr, ("orbit", "period"), LET, INTENSITY)
    sep = read_curves(args.sep, ("orbit",), LET, INTENSITY)
    gcr_ions = read_ions(args.gcr, GCR_IONS, by_period=True)
    sep_ions = read_ions(args.sep, SEP_IONS, by_period=False)
    gcr_shield = read_curves(args.gcr_shield, ("orbit", "al_mm", "period"), LET, INTENSITY)
    sep_shield = read_curves(args.sep_shield, ("orbit", "al_mm"), LET, INTENSITY)
    belt = read_curves(args.belt_shield, ("orbit", "al_mm", "model"), ENERGY, DIFFERENTIAL)
    for key, curve in belt.items():
        if key[1] > 0 and key[2] == "AE8 MAX":
            belt[key] = [(e, j if e >= MIN_SHIELDED_ELECTRON_MEV else None) for e, j in curve]
    for orbit in ORBITS:
        export(shield_drawing(orbit, belt, gcr_shield, sep_shield), args.drawio, args.work,
               args.out / f"spectra-shield-{orbit}.drawio.svg")
    export(let_drawing("銀河宇宙線の Si 中 LET", [
        ("太陽活動極大（2000年）", [gcr[(orbit, "solar-max")] for orbit in ORBITS], True),
        ("太陽活動極小（2009年）", [gcr[(orbit, "solar-min")] for orbit in ORBITS], True),
    ], ("ISO 15390：H〜Ni、入射 10 MeV/核子以上。",
        "曲線の終端はゼロを意味しない。",
        "ACE/CRIS に対する入射微分フラックスの差：",
        "極大 O +91〜110%、Fe +70〜124%",
        "極小 O −32〜−26%、Fe −22〜−14%"), ion_labels=GCR_IONS, ion_groups=[
        ("太陽活動極大（2000年）", gcr_ions["solar-max"], True),
        ("太陽活動極小（2009年）", gcr_ions["solar-min"], True),
    ]), args.drawio, args.work,
           args.out / "spectra-gcr-let.drawio.svg")
    export(let_drawing("太陽高エネルギー粒子の Si 中 LET", [
        ("2003年10月28日事象（33時間平均）", [sep[(orbit,)] for orbit in ORBITS], False),
    ], ("H・He・O のみ。酸素の平均電荷数は 6.8。",
        "Fe などは計算に含まない。",
        "O の停止ピークより高い LET は未評価。"), ion_labels=SEP_IONS, ion_groups=[
        ("2003年10月28日事象（33時間平均）", sep_ions[None], False),
    ]), args.drawio, args.work,
           args.out / "spectra-sep-let.drawio.svg")


if __name__ == "__main__":
    main()
