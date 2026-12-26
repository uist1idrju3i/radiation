import csv
import math
import unittest
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "analysis/model-plots/results"
BLUE, ORANGE, GRAY = "#005a92", "#a74200", "#526580"


def records(name):
    with (RESULTS / name).open(newline="") as stream:
        return list(csv.DictReader(stream))


def rectangle(x, bottom, top, color):
    return color, x - 16, top, 32, bottom - top


def point(x, y, color, radius=5):
    return color, x - radius, y - radius, 2*radius, 2*radius


class WorkedPlotTests(unittest.TestCase):
    def test_set_output_changes_at_capture(self):
        svg = ET.parse(ROOT / "docs/see-set-capture.drawio.svg").getroot()
        paths = svg.findall(".//{*}path")
        _, capture = [node for node in paths if node.get("stroke") == "#08746d"]
        _, output = [node for node in paths if node.get("stroke") == "#984000"]
        capture_x = float(capture.attrib["d"].split()[1])
        self.assertEqual(capture_x, 270)
        coords = output.attrib["d"].split()
        self.assertEqual(coords[::3], ["M", "L", "L", "L"])
        points = list(zip(map(float, coords[1::3]), map(float, coords[2::3]), strict=True))
        self.assertEqual(points, [(100, 301), (capture_x, 301), (capture_x, 281), (400, 281)])

    def test_guide_solar_cell_iv(self):
        v_peak = 1 / math.sqrt(math.sqrt(5))
        marker = "#984000"
        self.assert_geometry("solar-cell-iv", [
            point(82, 45, marker, 4), point(362, 325, marker, 4),
            point(82 + 280*v_peak, 101, marker, 4),
        ], colors=(marker,))
        svg = ET.parse(ROOT / "docs/solar-cell-iv.drawio.svg").getroot()
        curve, = [node for node in svg.findall(".//{*}path") if node.get("stroke") == BLUE]
        coords = curve.attrib["d"].split()
        points = list(zip(map(float, coords[1::3]), map(float, coords[2::3]), strict=True))
        self.assertEqual(len(points), 82)
        self.assertEqual(points[0], (82, 45))
        self.assertEqual(points[-1], (362, 325))
        for x, y in points:
            self.assertAlmostEqual((325-y)/280, 1-((x-82)/280)**4, delta=1e-8)

    def test_guide_oblique_path(self):
        svg = ET.parse(ROOT / "docs/slab-oblique-incidence.drawio.svg").getroot()
        paths = [node for node in svg.findall(".//{*}path") if node.get("stroke") == "#984000"]
        self.assertEqual(len(paths), 2)
        for path, theta in zip(paths, (0, math.pi/4), strict=True):
            _, x0, y0, _, x1, y1 = path.attrib["d"].split()
            dx, dy = float(x1)-float(x0), float(y1)-float(y0)
            self.assertEqual(dy, 44)
            self.assertAlmostEqual(math.atan2(dx, dy), theta)
            self.assertAlmostEqual(math.hypot(dx, dy), 44/math.cos(theta))

    def test_guide_misse_yields(self):
        self.assert_geometry("misse-atomic-oxygen", [
            point(122 + 48*(value/1e-24), y, BLUE, 4)
            for value, y in ((1.98e-25, 107), (1.09e-24, 166), (5.05e-24, 225))
        ], colors=(BLUE,))

    def assert_geometry(self, name, expected, colors=(BLUE, ORANGE, GRAY)):
        svg = ET.parse(ROOT / "docs" / f"{name}.drawio.svg").getroot()
        graph = ET.fromstring(svg.attrib["content"])
        actual = []
        for cell in graph.findall(".//mxCell"):
            style = dict(entry.split("=", 1) for entry in cell.get("style", "").split(";") if "=" in entry)
            color = style.get("fillColor")
            if color not in colors:
                continue
            geo = cell.find("mxGeometry")
            coords = tuple(float(geo.get(k, "0")) for k in ("x", "y", "width", "height"))
            actual.append((color, *coords))
            group = svg.find(f".//{{*}}g[@data-cell-id='{cell.get('id')}']")
            self.assertIsNotNone(group)
            shape, = [node for node in group.iter() if node.tag.endswith(("ellipse", "rect"))]
            self.assertEqual(shape.get("fill"), color)
            if shape.tag.endswith("ellipse"):
                x, y, rx, ry = (float(shape.attrib[k]) for k in ("cx", "cy", "rx", "ry"))
                visible = x - rx, y - ry, 2 * rx, 2 * ry
            else:
                self.assertTrue(shape.tag.endswith("rect"))
                visible = tuple(float(shape.attrib[k]) for k in ("x", "y", "width", "height"))
            for a, b in zip(visible, coords, strict=True):
                self.assertAlmostEqual(a, b, delta=.011)
        self.assertEqual(len(actual), len(expected))
        for a, b in zip(actual, expected, strict=True):
            self.assertEqual(a[0], b[0])
            for rendered, calculated in zip(a[1:], b[1:], strict=True):
                self.assertAlmostEqual(rendered, calculated, places=6)

    def test_goes_intervals(self):
        rows = records("goes16-sgps-2017-09-28.csv")
        self.assertEqual([int(row["utc_hour"]) for row in rows], list(range(0, 24, 4)))
        self.assertEqual(sum(int(row["selected_seconds"]) for row in rows), 75239)
        expected = []
        for row in rows:
            x = 88 + 14 * int(row["utc_hour"])
            bottom = 255
            for key, color in (("selected_seconds", BLUE), ("flagged_seconds", ORANGE), ("missing_seconds", GRAY)):
                seconds = int(row[key])
                self.assertGreaterEqual(seconds, 0)
                if seconds:
                    top = bottom - seconds / 3600 * 32.5
                    expected.append(rectangle(x, bottom, top, color))
                    bottom = top
            self.assertAlmostEqual(bottom, 125)
            for dx, key, color in ((-8, "selected_fluence", BLUE), (8, "all_available_fluence", ORANGE)):
                expected.append(point(x + dx, 451 - .4 * float(row[key]), color))
        self.assert_geometry("goes16-sgps-screening", expected)

    def test_sector_thickness(self):
        white, ink = "#ffffff", "#1e293b"

        def disk(x, radius, color):
            return color, x - radius, 166 - radius, 2 * radius, 2 * radius

        thickness = {mm: 37 + 5 * mm for mm in (1, 5, 9)}
        self.assert_geometry("dose-sector-thickness", [
            (white, 0, 0, 418, 314),
            disk(100, thickness[5], BLUE),
            disk(292, thickness[9], BLUE),
            (white, 292 - thickness[9], 166 - thickness[9], thickness[9], 2 * thickness[9]),
            disk(292, thickness[1], BLUE),
            disk(100, 37, white), disk(100, 5, ink),
            disk(292, 37, white), disk(292, 5, ink),
        ], colors=(white, ink, BLUE))

    def test_sector_comparison(self):
        values = {int(float(row["depth_mm_Al"])): float(row["total_Gy_Si"])
                  for row in records("legacy-depth.csv")
                  if row["orbit"] == "geo" and float(row["depth_mm_Al"]) in (1, 5, 9)}
        uniform, mixed = values[5], math.fsum([.5 * values[1], .5 * values[9]])
        self.assertGreater(.5 * values[1] / mixed, .999)
        self.assertEqual((1 + 9) / 2, 5)
        self.assertAlmostEqual(mixed / uniform, 112, delta=.2)
        self.assert_geometry("dose-sector-comparison", [
            point(x, 108 + math.log10(10000 / dose) * 124 / 3, color)
            for x, dose, color in ((145, uniform, BLUE), (310, mixed, ORANGE))
        ])

    def test_see_scenarios(self):
        selected = 20 * Decimal("0.1") + 5 * Decimal("0.4")
        additional = 5 * Decimal("0.8")
        self.assertEqual((selected, selected + additional), (4, 8))
        known_y = 263 - float(selected) * 16
        bounded_y = known_y - float(additional) * 16
        self.assert_geometry("see-rate-unmeasured", [
            rectangle(145, 263, known_y, BLUE), rectangle(310, 263, known_y, BLUE),
            rectangle(310, known_y, bounded_y, ORANGE),
        ])
