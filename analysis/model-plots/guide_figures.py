import argparse
import math
from pathlib import Path
from xml.etree import ElementTree as ET

from plots import Drawing, INK, SVG_NS, export


BLUE, ORANGE, TEAL = "#005a92", "#984000", "#08746d"


def label(d, x, y, w, value, size=17, color=INK, bold=False):
    d.text(x, y, w, value, size, "center", color, bold)


def arrow(d, points, color=INK):
    d.line(points, color, 2)
    cell = d.root[-1]
    cell.set("style", cell.get("style").replace("endArrow=none", "endArrow=block;endFill=1"))


def dot(d, x, y, color, radius=4):
    d.box(x-radius, y-radius, 2*radius, 2*radius, "",
          f"ellipse;fillColor={color};strokeColor={color};")


def timing():
    d = Drawing("SET を取り込むタイミング（模式図）", 420, 358)
    label(d, 8, 10, 404, "SET を取り込むタイミング（模式図）", 20, bold=True)
    label(d, 210, 45, 120, "取り込み時点", 16, TEAL)
    for top, start, captured in ((76, 134, False), (198, 238, True)):
        label(d, 8, top, 404, "パルス中に取り込む" if captured else "パルス終了後に取り込む", bold=True)
        d.line([(270, top+30), (270, top+112)], TEAL, 1, "4 4")
        label(d, 14, top+40, 74, "入力", color=BLUE)
        label(d, 14, top+81, 74, "出力", color=ORANGE)
        for y in (top+62, top+103):
            label(d, 75, y-11, 20, "0", 14)
            label(d, 75, y-31, 20, "1", 14)
        y = top+62
        d.line([(100,y),(start,y),(start,y-20),(start+64,y-20),(start+64,y),(400,y)], BLUE, 2)
        y = top+103
        points = [(100,y),(270,y),(270,y-20),(400,y-20)] if captured else [(100,y),(400,y)]
        d.line(points, ORANGE, 2, exact=True)
    arrow(d, [(100, 327), (400, 327)])
    label(d, 14, 316, 74, "時間")
    return d


def solar_cell():
    d = Drawing("太陽電池の I–V 曲線（架空例）", 420, 395)
    label(d, 8, 9, 404, "太陽電池の I–V 曲線（架空例）", 20, bold=True)
    x0, y0, scale = 82, 325, 280
    v_max = 5 ** (-1/4)
    p = (x0 + scale*v_max, y0 - scale*(1-v_max**4))
    d.box(x0, p[1], p[0]-x0, y0-p[1], "",
          "fillColor=#e1f5ee;strokeColor=#08746d;dashed=1;")
    arrow(d, [(x0, y0), (382, y0)])
    arrow(d, [(x0, y0), (x0, 35)])
    d.line([(x0+scale*v, y0-scale*(1-v**4))
            for v in sorted([k/80 for k in range(81)] + [v_max])], BLUE, 2, exact=True)
    for x, y in ((x0, y0-scale), (x0+scale, y0), p):
        dot(d, x, y, ORANGE)
    label(d, 0, 45, 74, "短絡電流", 16)
    label(d, 295, 335, 116, "開放電圧", 16)
    label(d, 261, 64, 126, "最大出力点", 17)
    d.line([p, (p[0]+30, 85)], INK)
    label(d, 102, 191, 151, "面積：最大出力", color=TEAL)
    label(d, 117, 214, 121, "（正規化）", 16, TEAL)
    label(d, 2, 317, 74, "0", 14)
    label(d, 1, 110, 74, "電流 i", 16)
    label(d, 135, 351, 154, "電圧 v", 16)
    return d


def projection():
    d = Drawing("平板への入射（模式図）", 420, 354)
    label(d, 8, 10, 404, "平板への入射（模式図）", 21, bold=True)
    for center, angle in ((104, 0), (312, 45)):
        d.box(center-85, 157, 170, 44, "", "fillColor=#e7f3ff;strokeColor=#005a92;")
        label(d, center-95, 47, 190, "正面入射" if angle == 0 else "斜入射", bold=True)
        tangent = math.tan(math.radians(angle))
        d.line([(center, 91), (center, 157)], TEAL, 1, "3 3")
        start, entry, exit_point, finish = [(center + (y-157)*tangent, y) for y in (83, 157, 201, 230)]
        arrow(d, [start, finish], BLUE)
        d.line([entry, exit_point], ORANGE, 3, exact=True)
        label(d, center-9, 97, 78, "法線", 16, TEAL)
        if angle:
            label(d, center-64, 120, 58, "θ", 17, TEAL)
        label(d, center-96, 243, 192, "投影面積", 16)
        label(d, center-96, 265, 192, "A" if angle == 0 else "A cos θ", 18, BLUE)
        label(d, center-96, 293, 192, "板内の経路長", 16)
        label(d, center-96, 315, 192, "t" if angle == 0 else "t / cos θ", 18, ORANGE)
    d.line([(195,157), (195,201)], INK, 1)
    label(d, 197, 168, 20, "t", 16)
    return d


def misse():
    d = Drawing("MISSE 2 の侵食収率（飛行試料）", 420, 325)
    label(d, 8, 10, 404, "MISSE 2 の侵食収率（飛行試料）", 20, bold=True)
    label(d, 8, 42, 404, "進行方向側：8.43 × 10²¹ atoms/cm²", 17)
    x0, scale = 122, 48
    # NASA/TM–2019-219982, Table 3, p.13, MISSE 2 ram (cm³/atom).
    for y, (abbr, sample, value) in zip((107, 166, 225), (
        ("AF", "2-E5-45", 1.98e-25), ("ABS", "2-E5-6", 1.09e-24), ("CA", "2-E5-7", 5.05e-24),
    )):
        label(d, 8, y-20, 102, abbr, 18, bold=True)
        label(d, 8, y, 102, sample, 15)
        d.line([(x0, y), (x0+264, y)], "#b6c5d0")
        scaled = value / 1e-24
        cx = x0 + scale * scaled
        dot(d, cx, y, BLUE)
        label(d, max(cx-33, x0+4), y-28, 66, f"{scaled:.3g}", 17, BLUE)
    d.line([(x0, 81), (x0, 253), (x0+264, 253)], INK)
    for tick in range(6):
        x = x0+scale*tick
        d.line([(x, 253), (x, 259)], INK)
        label(d, x-12, 260, 24, str(tick), 15)
    label(d, 100, 290, 302, "侵食収率（10⁻²⁴ cm³/atom）", 16)
    return d


def verify_lines(d, path):
    root = ET.parse(path).getroot()
    graph = ET.fromstring(root.attrib["content"])
    for cell, points in d.exact_lines.items():
        group = root.find(f".//{{{SVG_NS}}}g[@data-cell-id='{cell}']")
        svg = group.find(f".//{{{SVG_NS}}}path").get("d").split()
        actual = list(zip(map(float, svg[1::3]), map(float, svg[2::3])))
        source = graph.find(f".//mxCell[@id='{cell}']/mxGeometry")
        embedded_points = [source.find("mxPoint[@as='sourcePoint']"),
                           *source.findall("Array/mxPoint"), source.find("mxPoint[@as='targetPoint']")]
        if len(actual) != len(points) or len(actual) != len(embedded_points):
            raise ValueError(f"点数が一致しません: {path}:{cell}")
        for (x, y), (sx, sy), node in zip(points, actual, embedded_points):
            if (abs(x-sx) > 0.000001 or abs(y-sy) > 0.000001
                    or abs(x-float(node.get("x"))) > 0.000501
                    or abs(y-float(node.get("y"))) > 0.000501):
                raise ValueError(f"描画座標が一致しません: {path}:{cell}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--drawio", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[2] / "docs")
    args = parser.parse_args()
    for name, figure in (
        ("see-set-capture", timing), ("solar-cell-iv", solar_cell),
        ("slab-oblique-incidence", projection), ("misse-atomic-oxygen", misse),
    ):
        drawing = figure()
        path = args.out / f"{name}.drawio.svg"
        export(drawing, args.drawio, args.work, path)
        verify_lines(drawing, path)


if __name__ == "__main__":
    main()
