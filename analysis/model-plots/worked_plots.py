import argparse
import math
from pathlib import Path

from dose_plots import read
from plots import COLORS, INK, WIDTH, Drawing, export


RESULTS = Path(__file__).with_name("results")
GRID = "#dce3eb"
LEFT, RIGHT = 60, 396


def axes(plot, label, top, bottom, ticks, scale):
    plot.text(18, top - 35, 385, label, 16)
    for tick, tick_label in ticks:
        y = scale(tick)
        plot.line([(LEFT, y), (RIGHT, y)], GRID)
        plot.text(5, y - 11, 46, tick_label, 14, "right")
    plot.line([(LEFT, top), (LEFT, bottom), (RIGHT, bottom)], INK, 1.5)


def point(plot, x, y, color, shape):
    plot.box(x - 5, y - 5, 10, 10, "", f"{shape};fillColor={color};strokeColor=none;")


def bar(plot, x, y0, y1, color):
    if y0 != y1:
        plot.box(x - 16, y1, 32, y0 - y1, "", f"fillColor={color};strokeColor=none;")


def category(plot, x, y, label):
    plot.text(x - 28, y, 56, label, 15, "center")


def observation_drawing(rows):
    plot = Drawing("GOES-16 の陽子観測", WIDTH, 508)
    plot.text(18, 7, 390, "GOES-16 の陽子観測", 22, bold=True)
    plot.text(18, 33, 390, "2017-09-28（UTC）／ −X・P1", 16)
    plot.text(18, 58, 80, "■ 採用", 15, color=COLORS[0])
    plot.text(105, 58, 145, "■ 品質で除外", 15, color=COLORS[1])
    plot.text(253, 58, 145, "■ 欠測", 15, color="#526580")

    def time_y(seconds):
        return 255 - 130 * seconds / 14400

    def fluence_y(value):
        return 451 - 120 * value / 300

    axes(plot, "各区間の時間（h）", 125, 255, [(n * 3600, str(n)) for n in range(5)], time_y)
    plot.text(18, 268, 390, "● 品質選別あり", 15, color=COLORS[0])
    plot.text(200, 268, 198, "■ 品質選別なし", 15, color=COLORS[1])
    axes(plot, "陽子の微分フルエンス（cm⁻² sr⁻¹ keV⁻¹）", 331, 451,
         [(n, str(n)) for n in range(0, 301, 100)], fluence_y)
    for i, row in enumerate(rows):
        x = 88 + i * 56
        cumulative = 0
        for key, color in zip(("selected_seconds", "flagged_seconds", "missing_seconds"),
                              (*COLORS[:2], "#526580"), strict=True):
            count = int(row[key])
            bar(plot, x, time_y(cumulative), time_y(cumulative + count), color)
            cumulative += count
        if cumulative != 14400:
            raise ValueError("Expected four hours per interval")
        for offset, key, color, shape in [(-8, "selected_fluence", COLORS[0], "ellipse"),
                                          (8, "all_available_fluence", COLORS[1], "rectangle")]:
            point(plot, x + offset, fluence_y(float(row[key])), color, shape)
        hour = int(row["utc_hour"])
        category(plot, x, 452, f"{hour:02d}–{hour + 4:02d}")
    plot.text(LEFT, 478, RIGHT - LEFT, "時刻（UTC）", 15, "center")
    return plot


def sector_drawing(rows):
    dose = {float(row["depth_mm_Al"]): float(row["total_Gy_Si"])
            for row in rows if row["orbit"] == "geo"}
    plot = Drawing("同じ平均厚で線量を比較", WIDTH, 306)
    plot.text(18, 7, 390, "同じ平均厚で線量を比較", 22, bold=True)
    plot.text(18, 34, 390, "GEO の捕捉粒子・1年・半球相当", 16)

    def y(value):
        return 232 - 124 * (math.log10(value) - 1) / 3

    axes(plot, "線量（Gy(Si)、対数）", 108, 232,
         [(10**n, f"10{digit}") for n, digit in enumerate("¹²³⁴", 1)], y)
    for x, label, value, color, shape in [(145, "一様 5 mm", dose[5], COLORS[0], "ellipse"),
                                          (310, "1 / 9 mm を半分ずつ", (dose[1] + dose[9]) / 2,
                                           COLORS[1], "rectangle")]:
        point(plot, x, y(value), color, shape)
        label_value = f"{round(value, -1):,.0f}" if value >= 1000 else f"{value:.1f}"
        plot.text(x - 60, y(value) - 24, 120, label_value, 16, "center", color)
        plot.text(x - 85, 236, 170, label, 15, "center")
    plot.text(LEFT, 269, RIGHT - LEFT, "どちらも平均 5 mm Al", 15, "center")
    return plot


def sector_thickness_drawing():
    plot = Drawing("遮蔽厚の断面模式図", WIDTH, 316)
    plot.text(18, 7, 390, "遮蔽厚の断面模式図", 22, bold=True)
    plot.text(18, 34, 390, "どちらも立体角で平均すると 5 mm Al", 16)
    plot.text(25, 63, 150, "一様な遮蔽", 18, "center", bold=True)
    plot.text(204, 63, 176, "厚さが異なる遮蔽", 18, "center", bold=True)
    y, cavity, scale = 166, 37, 5

    def disk(x, radius, color):
        plot.box(x - radius, y - radius, 2 * radius, 2 * radius, "",
                 f"ellipse;fillColor={color};strokeColor=none;")

    disk(100, cavity + scale * 5, COLORS[0])
    outer = cavity + scale * 9
    disk(292, outer, COLORS[0])
    plot.box(292 - outer, y - outer, outer, 2 * outer, "",
             "fillColor=#ffffff;strokeColor=none;")
    disk(292, cavity + scale, COLORS[0])
    for x in (100, 292):
        disk(x, cavity, "#ffffff")
        point(plot, x, y, INK, "ellipse")
        plot.text(x - 35, 173, 70, "評価点", 16, "center")

    for x, label, end in [(45, "5 mm Al", (82, 213)), (226, "1 mm Al", (263, 193)),
                          (338, "9 mm Al", (350, 222))]:
        plot.line([(x + 31, 249), (x + 31, 234), end], INK, 1.4)
        plot.text(x, 250, 70, label, 16, "center")
    plot.text(226, 271, 70, "50%", 16, "center")
    plot.text(338, 271, 70, "50%", 16, "center")
    plot.text(18, 289, 382, "GEO の例：薄い 1 mm 側が線量の大半を占める", 16, "center")
    return plot


def see_drawing():
    known = 20 * 1e-5 + 5 * 4e-5
    additional = 5 * 8e-5
    plot = Drawing("未試験区間の扱いと SEE 発生率", WIDTH, 329)
    plot.text(18, 7, 390, "未試験区間と SEE 発生率", 22, bold=True)
    plot.text(18, 34, 390, "フラックス・断面積ともに架空", 16)
    plot.text(18, 59, 185, "■ 既評価の寄与", 15, color=COLORS[0])
    plot.text(212, 59, 188, "■ 仮定による追加", 15, color=COLORS[1])

    def y(rate):
        return 263 - 16 * (rate / 1e-4)

    axes(plot, "発生率（10⁻⁴ events/device/day）", 119, 263,
         [(n * 1e-4, str(n)) for n in range(0, 9, 2)], y)
    for x, extra, label in [(145, 0, "未試験区間は未評価"), (310, additional, "未試験区間に仮の上限")]:
        bar(plot, x, y(0), y(known), COLORS[0])
        bar(plot, x, y(known), y(known + extra), COLORS[1])
        plot.text(x - 40, y(known + extra) - 24, 80, f"{(known + extra) / 1e-4:g}", 16, "center")
        plot.text(x - 88, 269, 176, label, 15, "center")
    return plot


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--drawio", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    for name, drawing in [
        ("goes16-sgps-screening", observation_drawing(read(RESULTS / "goes16-sgps-2017-09-28.csv"))),
        ("dose-sector-comparison", sector_drawing(read(RESULTS / "legacy-depth.csv"))),
        ("dose-sector-thickness", sector_thickness_drawing()),
        ("see-rate-unmeasured", see_drawing()),
    ]:
        export(drawing, args.drawio, args.work, args.out / f"{name}.drawio.svg")


if __name__ == "__main__":
    main()
