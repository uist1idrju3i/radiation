import argparse
import math
import os
import re
import subprocess
from pathlib import Path
from xml.etree import ElementTree as ET

from measure import aggregate, read_csv, ROOT


WIDTH, HEIGHT = 420, 979
INK = "#1e293b"
COLORS = ("#005a92", "#a74200", "#643b93")
DASHES = ("", "6 3", "2 3")
SVG_NS = "http://www.w3.org/2000/svg"
QUANTITIES = {
    "stopping": ("全質量阻止能", "運動エネルギー（MeV）", "MeV·cm²/g"),
    "range": ("CSDA 飛程", "運動エネルギー（MeV）", "g/cm²"),
    "bragg": ("深さ方向のエネルギー付与", "入射面からの深さ（mm）", "MeV/mm/入射粒子"),
}


class Drawing:
    def __init__(self, name, width=WIDTH, height=HEIGHT):
        self.doc = ET.Element("mxfile")
        model = ET.SubElement(ET.SubElement(self.doc, "diagram", name=name), "mxGraphModel",
                              page="1", pageWidth=str(width), pageHeight=str(height))
        self.root = ET.SubElement(model, "root")
        self.exact_lines = {}
        ET.SubElement(self.root, "mxCell", id="0")
        ET.SubElement(self.root, "mxCell", id="1", parent="0")
        self.box(0, 0, width - 2, height - 2, "", "fillColor=#ffffff;strokeColor=#dce3eb;")

    def cell(self, **attrs):
        return ET.SubElement(self.root, "mxCell", parent="1", id=str(len(self.root)), **attrs)

    def box(self, x, y, w, h, value, style):
        cell = self.cell(vertex="1", value=value, style="html=0;" + style)
        ET.SubElement(cell, "mxGeometry", x=str(x), y=str(y), width=str(w), height=str(h),
                      attrib={"as": "geometry"})

    def text(self, x, y, w, text, size=14, align="left", color=INK, bold=False):
        self.box(x, y, w, 22, text, "text;strokeColor=none;fillColor=none;"
                 f"align={align};verticalAlign=middle;spacing=0;fontFamily=sans-serif;"
                 f"fontSize={size};fontColor={color};fontStyle={int(bold)};")

    def line(self, points, color, width=1, dash="", *, exact=False):
        cell = self.cell(edge="1", style=f"strokeColor={color};strokeWidth={width};"
                         f"dashed={int(bool(dash))};dashPattern={dash};endArrow=none;startArrow=none;")
        if exact:
            cell.set("style", cell.get("style") + "rounded=0;edgeStyle=none;")
            self.exact_lines[cell.get("id")] = points
        geometry = ET.SubElement(cell, "mxGeometry", relative="1", attrib={"as": "geometry"})
        via = ET.SubElement(geometry, "Array", attrib={"as": "points"})
        for i, (x, y) in enumerate(points):
            target, role = (geometry, "sourcePoint") if i == 0 else (
                (geometry, "targetPoint") if i == len(points) - 1 else (via, None))
            attrs = {"as": role} if role else {}
            ET.SubElement(target, "mxPoint", x=f"{x:.3f}", y=f"{y:.3f}", attrib=attrs)

    def save(self, path):
        ET.ElementTree(self.doc).write(path, encoding="utf-8")


def linear_ticks(maximum):
    magnitude = 10 ** math.floor(math.log10(maximum / 4))
    step = next(magnitude * i for i in (1, 2, 2.5, 5, 10) if magnitude * i >= maximum / 4)
    return [step * i for i in range(math.ceil(maximum / step) + 1)]


def log_ticks(values):
    low = math.floor(math.log10(min(values)))
    high = math.ceil(math.log10(max(values)))
    return [10**n for n in range(low, max(high, low + 1) + 1)]


def rows_to_lines(directory, data, metric):
    if metric == "bragg":
        lines = []
        for row in data:
            case = directory / f"{row['particle']}-{row['material']}-{float(row['energy_MeV'])}"
            base = aggregate([{k: float(r[k]) for k in (
                "bin_mid_mm", "bin_width_mm", "events", "sum_MeV", "sum_sq_MeV2")}
                for r in read_csv(case / "bins.csv") if r["mode"] == "base"])
            lines.append([(r["depth_mm"], r["edep_MeV_mm_history"]) for r in base])
        return lines

    top = data[-1]
    case = directory / f"{top['particle']}-{top['material']}-{float(top['energy_MeV'])}"
    grid = read_csv(case / "stopping.csv")
    samples = []
    previous_energy, previous_stop = None, None
    path = 0
    for r in grid:
        energy, electronic, nuclear = map(float, r.values())
        stop = electronic + nuclear
        if previous_energy is not None:
            path += (energy - previous_energy) * (1 / previous_stop + 1 / stop) / 2
        previous_energy, previous_stop = energy, stop
        if energy >= 1:
            samples.append((energy, stop if metric == "stopping" else path))
    return [samples[::6] + samples[-1:]]


def figure(work, metric):
    heading, xlabel, ylabel = QUANTITIES[metric]
    drawing = Drawing(heading)
    drawing.text(18, 8, WIDTH - 36, heading, 21, bold=True)
    drawing.text(18, 34, WIDTH - 36, "Geant4 11.5.0 / QGSP_BIC_EMZ", 14)
    all_cases = read_csv(work / "comparison-local.csv")
    cases = [("proton", "Al", "陽子"), ("proton", "Si", "陽子"),
             ("alpha", "Al", "α粒子"), ("alpha", "Si", "α粒子")]
    for i, (particle, material, title) in enumerate(cases):
        top = 64 + i * 226
        data = sorted([row for row in all_cases if (row["particle"], row["material"]) ==
                       (particle, material)], key=lambda row: float(row["energy_MeV"]))
        lines = rows_to_lines(work / "runs", data, metric)
        xs, ys = zip(*(point for line in lines for point in line))
        xticks = linear_ticks(max(xs)) if metric == "bragg" else [1, 10, 100]
        yticks = linear_ticks(max(ys)) if metric == "bragg" else log_ticks(ys)
        f = (lambda v: v) if metric == "bragg" else math.log10
        drawing.text(18, top, 150, f"{title} → {material}", 17, bold=True)
        drawing.text(18, top + 25, 170, ylabel, 13)
        if metric == "bragg":
            for j, row in enumerate(data):
                x0 = 180 + 75 * j
                drawing.line([(x0, top + 36), (x0 + 14, top + 36)], COLORS[j], 2, DASHES[j])
                drawing.text(x0 + 19, top + 25, 56, f"{float(row['energy_MeV']):g} MeV",
                             13, color=COLORS[j], bold=True)
        else:
            drawing.text(218, top + 25, 177, "縦軸・横軸: 対数目盛り", 12, align="right")
        left, right, ceiling, floor = 76, 390, top + 56, top + 177

        def x(value):
            return left + (right - left) * (f(value) - f(xticks[0])) / (f(xticks[-1]) - f(xticks[0]))

        def y(value):
            return floor - (floor - ceiling) * (f(value) - f(yticks[0])) / (f(yticks[-1]) - f(yticks[0]))

        for tick in xticks:
            drawing.line([(x(tick), floor), (x(tick), ceiling)], "#dce3eb")
            drawing.text(x(tick) - 20, floor + 4, 40, f"{tick:g}", 12, "center")
        for tick in yticks:
            drawing.line([(left, y(tick)), (right, y(tick))], "#dce3eb")
            drawing.text(5, y(tick) - 11, 63, f"{tick:g}", 12, "right")
        drawing.line([(left, ceiling), (left, floor), (right, floor)], INK, 1.5)
        for j, line in enumerate(lines):
            drawing.line([(x(a), y(b)) for a, b in line], COLORS[j], 2, DASHES[j],
                         exact=metric == "bragg")
        if metric != "bragg":
            key = "stopping_MeV_cm2_g" if metric == "stopping" else "csda_g_cm2"
            for row in data:
                drawing.box(x(float(row["energy_MeV"])) - 3, y(float(row[key])) - 3, 6, 6, "",
                            f"ellipse;fillColor={COLORS[0]};strokeColor=#ffffff;")
        drawing.text(left, top + 198, right - left, xlabel, 13, "center")
    return drawing


def sanitized(path, target, *, exact_lines=None):
    ET.register_namespace("", SVG_NS)
    svg = ET.parse(path).getroot()
    if svg.tag != f"{{{SVG_NS}}}svg" or not svg.get("content"):
        raise ValueError(f"編集データのない SVG: {path}")
    if re.search(r"Text is not SVG", "".join(svg.itertext())):
        raise ValueError(path)
    svg.set("width", "100%")
    svg.set("preserveAspectRatio", "xMidYMin meet")
    for node in svg.iter():
        if node.tag.split("}")[-1] in {"foreignObject", "script", "image"}:
            raise ValueError(f"禁止された要素: {node.tag}")
        for key in node.attrib:
            if key.startswith("on") or key.split("}")[-1] == "href":
                raise ValueError(f"禁止された属性: {key}")
        style = node.attrib.pop("style", "")
        if node is svg and style == "background: transparent; background-color: transparent; color-scheme: light;":
            continue
        for declaration in style.split(";"):
            if not declaration.strip():
                continue
            color = re.fullmatch(r"\s*(fill|stroke): rgb\((\d+), (\d+), (\d+)\)", declaration)
            if not color:
                raise ValueError(f"未対応の SVG スタイル: {declaration}")
            node.set(color[1], "#" + "".join(f"{int(c):02x}" for c in color.groups()[1:]))
    for cell, points in (exact_lines or {}).items():
        group = svg.find(f".//{{{SVG_NS}}}g[@data-cell-id='{cell}']")
        paths = [] if group is None else group.findall(f".//{{{SVG_NS}}}path")
        if len(paths) != 1:
            raise ValueError(f"折れ線に対応する SVG パスが一意でない: {cell}")
        # draw.io は書き出し時に近接した頂点を省くため、計算した座標を戻す。
        paths[0].set("d", "M " + " L ".join(f"{x:.6f} {y:.6f}" for x, y in points))
    ET.ElementTree(svg).write(target, encoding="utf-8")


def export(drawing, drawio, work, target):
    editable = work / (target.stem + ".drawio")
    exported = work / (target.stem + ".svg")
    drawing.save(editable)
    command = [str(drawio), "--export", "--format", "svg", "--embed-diagram",
               "--theme", "light", "--embed-svg-fonts", "false", "--output",
               str(exported), str(editable)]
    if not os.environ.get("DISPLAY"):
        command = ["xvfb-run", "-a", *command]
    subprocess.run(command, check=True)
    sanitized(exported, target, exact_lines=drawing.exact_lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("--drawio", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=ROOT.parents[1] / "docs")
    args = parser.parse_args()
    rows = read_csv(args.work / "comparison-local.csv")
    if len(rows) != 12 or any(row[key] != "True" for row in rows for key in (
            "csda_ok", "stopping_ok", "peak_ok", "geometry_ok")):
        raise SystemExit("事前基準を満たしていないため公開用の図を生成しません。")
    for kind in QUANTITIES:
        export(figure(args.work, kind), args.drawio, args.work, args.out / f"geant4-{kind}.drawio.svg")


if __name__ == "__main__":
    main()
