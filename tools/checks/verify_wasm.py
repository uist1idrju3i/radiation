from csv import DictReader
from fractions import Fraction
from html.parser import HTMLParser
import json
from math import expm1, inf, isclose, nextafter
from pathlib import Path
import subprocess
from xml.etree import ElementTree as ET


NODE = r"""
const fs = require("node:fs");
(async () => {
  const bytes = fs.readFileSync(process.argv[1]);
  const { module, instance } = await WebAssembly.instantiate(bytes);
  const wasm = instance.exports;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  function call(fn, input) {
    const bytes = input instanceof Uint8Array ? input : encoder.encode(
      typeof input === "string" ? input : JSON.stringify(input)
    );
    const ptr = wasm.alloc(bytes.length);
    if (!ptr) throw new Error("allocation refused");
    try {
      new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
      const result = wasm[fn](ptr, bytes.length);
      return JSON.parse(decoder.decode(
        new Uint8Array(wasm.memory.buffer, result, wasm.result_len())
      ));
    } finally {
      wasm.dealloc(ptr);
    }
  }
  const { points, presets, ruby } = JSON.parse(fs.readFileSync(0, "utf8"));
  const sweep = (confidence, points) => call("rad_see_eval", {op: "sweep", confidence, points});
  const tid = (conditions) => call("rad_tid_eval", {conditions});
  const ref = {material: "si", particle: "electron", energy_mev: 1, niel_mev_cm2_g: 0.002};
  const ddd = (bins, reference = ref) => call("rad_ddd_eval", {material: "si", reference, bins});
  const bin = (energy_mev, fluence_cm2, niel_mev_cm2_g) => ({particle: "proton", energy_mev, fluence_cm2, niel_mev_cm2_g});
  const spectrum = [bin(10, 1e8, 0.005), bin(20, 2e7, 0.004), bin(30, 0, 0.01)];
  const shieldSample = (al_mm, dose) => ({depth: {al_mm}, dose});
  const shield = {material: "si", unit: "krad", axis: "areal_g_cm2", density_g_cm3: 2.7,
    curves: [
      {name: "A", points: [shieldSample(1, 40), shieldSample(3, 10), shieldSample(4, 12)]},
      {name: "B", points: [shieldSample(1, 32), shieldSample(3, 8)]},
    ], queries: [{al_mm: 1}, {areal_g_cm2: 0.54}, {al_mm: 4}], target: {dose: 40, rdm: 2}};
  const shielding = (input) => call("rad_shielding_eval", input);
  const rateInput = {axis: "proton_energy_mev", device_count: "1", mission_days: 1000 / 86400, poisson: true,
    response: {kind: "table", interpolation: "linear", points: [
      {energy_mev: 10, sigma_cm2: 1e-7}, {energy_mev: 20, sigma_cm2: 1e-7}]},
    bins: [12, 24].map(energy_mev => ({energy_mev, bin_width: 2, flux_cm2_s: 50}))};
  const rate = input => call("rad_see_rate_eval", input);
  const starInput = {particle: "proton", material: "al", energies_mev: [0.001, 10], degrader: {areal_density_g_cm2: 0.1}};
  const star = input => call("rad_star_eval", input);
  const fieldInput = {year: 2025, points: [{coordinates: "geodetic", lat_deg: 35, lon_deg: 139, alt_km: 500}]};
  const igrf = input => call("rad_igrf_eval", input);
  const beltInput = {model: "ap8_min", l_shell: 2, b_b0: 1.2, energies_mev: [10, 20]};
  const belt = input => call("rad_ae8_ap8_eval", input);
  const dose = {op: "dose", material: "si_o2", value: 1, from: "krad", to: "gy"};
  const areal = {op: "areal_density", density_g_cm3: 2.7, thickness_mm: 1};
  const letDose = {op: "ionizing_estimate", material: "si", let_mev_cm2_mg: 10, fluence_cm2: 1e7};
  const margin = {op: "margin", material: "si", design_gy: 40, rdm: 1.5, eldrs_factor: 1.25,
    lot_factor: 1.1, tested_gy: 80, tested_material: "si"};
  const tilt = (angle_deg, let_mev_cm2_mg_si, beam_fluence_cm2) =>
    call("rad_see_eval", {op: "tilt", angle_deg, let_mev_cm2_mg_si, beam_fluence_cm2});
  const invalid = wasm.rad_see_eval(1, 10);
  const badPtr = JSON.parse(decoder.decode(
    new Uint8Array(wasm.memory.buffer, invalid, wasm.result_len())
  ));
  const emptyPtr = wasm.alloc(0);
  const secondAlloc = wasm.alloc(1);
  const invalidLength = wasm.rad_ruby_highlight(emptyPtr, 1);
  const badLength = JSON.parse(decoder.decode(
    new Uint8Array(wasm.memory.buffer, invalidLength, wasm.result_len())
  ));
  wasm.dealloc(emptyPtr);
  process.stdout.write(JSON.stringify({
    imports: WebAssembly.Module.imports(module),
    exports: Object.keys(wasm).sort(),
    bounds: presets.map(c => sweep(c, points.slice(0, 1))),
    numerators: presets.map(c => sweep(c, [{...points[0], fluence_cm2: 1}])),
    mixed: sweep(0.95, points),
    empty: sweep(0.95, []),
    small: sweep(1e-20, points.slice(0, 1)),
    tilt: [tilt(0, 10, 1e7), tilt(30, 10, 1e7), tilt(60, 10, 1e7)],
    tid: tid([dose, areal, letDose, margin]),
    badTid: [tid([]), tid([{...margin, tested_material: "al"}]), tid([{...dose, value: -1}])],
    ddd: ddd(spectrum),
    dddCompensated: ddd([bin(1, 1e16, 1), bin(2, 1, 1), bin(3, 1, 1)], {...ref, niel_mev_cm2_g: 1}),
    badDdd: [ddd([]), ddd(spectrum, {...ref, material: "ga_as"}),
      ddd(spectrum, {...ref, niel_mev_cm2_g: 0}), ddd([bin(1, 1e300, 1e100)])],
    shielding: shielding(shield),
    star: star(starInput),
    badStar: [star({...starInput, energies_mev: []}), star({...starInput, energies_mev: [10001]})],
    igrf: igrf(fieldInput),
    belt: belt(beltInput),
    badBelt: [belt({...beltInput, energies_mev: []}), belt({...beltInput, b_b0: 0.999})],
    badIgrf: [igrf({...fieldInput, points: []}), igrf({...fieldInput, year: 2030.001})],
    seeRate: rate(rateInput),
    invalidSeeRate: rate({...rateInput, bins: []}),
    badShielding: [shielding({...shield, curves: []}), shielding({...shield, density_g_cm3: null}),
      shielding({...shield, curves: [{name: "A", points: [shieldSample(1, 40), shieldSample(1, 10)]}]})],
    csv: call("rad_csv_export", {confidence: 0.95, points}),
    svg: call("rad_drawio_svg", {confidence: 0.95, points}),
    emptySvg: call("rad_drawio_svg", {confidence: 0.95, points: []}),
    highlight: call("rad_ruby_highlight", ruby),
    bad: [
      tilt(90, 10, 1e7), sweep(1, points), sweep(0.95, [
        {...points[0], observation: {status: "observed", events: "18446744073709551616"}}
      ]), sweep(0.95, [{...points[0], fluence_cm2: 0}]),
      call("rad_ruby_highlight", Uint8Array.of(255)), badPtr, badLength
    ],
    blockedAlloc: [secondAlloc, wasm.alloc(262145)]
  }));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
"""


def log_from_one_to_two(x):
    z = (x - 1) / (x + 1)
    assert 0 <= z <= Fraction(1, 3)
    n = 32
    low = 2 * sum(z ** (2*k + 1) / (2*k + 1) for k in range(n))
    tail = 2 * z ** (2*n + 1) / ((2*n + 1) * (1 - z*z))
    return low, low + tail


def log_bracket(x):
    # ln(x) = k ln(2) + 2 atanh((x / 2**k - 1) / (x / 2**k + 1)).
    # Bound the omitted odd-power series by a geometric tail, using exact rationals.
    k = 0
    while x >= 2:
        x /= 2
        k += 1
    low, high = log_from_one_to_two(x)
    lo2, hi2 = log_from_one_to_two(Fraction(2))
    return low + k*lo2, high + k*hi2


class Highlight(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = []
        self.depth = 0

    def handle_starttag(self, tag, attrs):
        assert tag == "span" and self.depth == 0
        assert len(attrs) == 1 and attrs[0][0] == "class"
        assert attrs[0][1] in {
            "tok-string", "tok-symbol", "tok-identifier", "tok-keyword",
            "tok-number", "tok-comment", "tok-operator",
        }
        self.depth += 1

    def handle_endtag(self, tag):
        assert tag == "span" and self.depth == 1
        self.depth -= 1

    def handle_data(self, text):
        self.text.append(text)


def verify_svg(document):
    svg = ET.fromstring(document)
    ns = "{http://www.w3.org/2000/svg}"
    assert svg.tag == ns + "svg"
    assert svg.findall(".//" + ns + "text")
    mx = ET.fromstring(svg.attrib["content"])
    assert mx.tag == "mxfile"
    assert mx.find("./diagram/mxGraphModel/root") is not None
    assert len(mx.findall(".//mxGeometry")) > 4
    assert len({cell.get("id") for cell in mx.findall(".//mxCell")}) == len(mx.findall(".//mxCell"))
    for tree in [svg, mx]:
        for node in tree.iter():
            assert node.tag.split("}")[-1] in {
                "svg", "g", "title", "text", "circle", "rect", "path",
                "mxfile", "diagram", "mxGraphModel", "root", "mxCell", "mxGeometry", "mxPoint",
            }
            for key, value in node.attrib.items():
                assert not key.startswith("on") and "href" not in key
                assert "url(" not in value and "http:" not in value and "https:" not in value
    return svg


def main():
    workspace = Path(__file__).resolve().parents[1]
    wasm = workspace / "target/wasm32-unknown-unknown/release/rad_wasm.wasm"
    event_counts = ["0", "2", None, "18446744073709551615"]
    points = [
        {"energy_mev": energy, "fluence_cm2": 1e7, "observation": (
            {"status": "unobserved"} if count is None else {"status": "observed", "events": count}
        )}
        for energy, count in zip([20, 70, 100, 200], event_counts, strict=True)
    ]
    decimals = ["0.50", "0.90", "0.95", "0.99"]
    ruby = 'if 測定[:ok] != "</span><img onerror=\'x\'>&" # test\r\n1.5e-3\nend'
    proc = subprocess.run(
        ["node", "-e", NODE, str(wasm)], capture_output=True, text=True,
        input=json.dumps({"points": points, "presets": list(map(float, decimals)), "ruby": ruby}),
    )
    if proc.returncode:
        raise RuntimeError(proc.stderr)
    out = json.loads(proc.stdout)
    assert not out["imports"]
    assert set(out["exports"]) - {"__data_end", "__heap_base"} == {
        "memory", "alloc", "dealloc", "result_len",
        "rad_see_eval", "rad_drawio_svg", "rad_csv_export", "rad_ruby_highlight", "rad_fluence_eval",
        "rad_tid_eval",
        "rad_ddd_eval",
        "rad_shielding_eval",
        "rad_see_rate_eval",
        "rad_star_eval",
        "rad_igrf_eval",
        "rad_ae8_ap8_eval",
        "rad_shieldose2_eval",
    }

    for nominal, envelope, numerator in zip(decimals, out["bounds"], out["numerators"], strict=True):
        bracket = log_bracket(1 / (1 - Fraction(nominal)))
        row = envelope["result"]["rows"][0]
        numeric_lower, numeric_upper = row["numeric_interval_cm2"]
        assert Fraction(numeric_lower) <= bracket[0] / 10**7
        assert Fraction(numeric_upper) >= bracket[1] / 10**7
        lo, hi = numerator["result"]["rows"][0]["numeric_interval_cm2"]
        assert Fraction(nextafter(lo, inf)) < bracket[0] <= bracket[1] < Fraction(nextafter(hi, -inf))
        expected = float(bracket[0] / 10**7)
        assert abs(row["upper_limit_cm2"] / expected - 1) < 4e-16
    assert out["small"]["result"]["rows"][0]["numeric_interval_cm2"] is None
    assert abs(out["small"]["result"]["rows"][0]["upper_limit_cm2"] - 1e-27) < 1e-42

    for case, cosine in zip(out["tilt"], [1.0, 3**0.5/2, 0.5], strict=True):
        assert abs(case["result"]["effective_let_mev_cm2_mg_si"] - 10/cosine) < 1e-13
        assert abs(case["result"]["die_fluence_cm2"] - 1e7*cosine) < 1e-8

    rows = out["mixed"]["result"]["rows"]
    assert [row["events"] for row in rows] == event_counts
    assert [row["status"] for row in rows] == ["zero_events", "measured", "unobserved", "measured"]
    assert rows[0]["cross_section_cm2"] == 0
    assert rows[1]["cross_section_cm2"] == 2e-7
    assert rows[2]["cross_section_cm2"] is None and rows[2]["upper_limit_cm2"] is None
    assert out["empty"]["result"]["rows"] == []
    assert all(not item["ok"] for item in out["bad"])
    assert out["blockedAlloc"] == [0, 0]

    dose, areal, let_dose, margin = out["tid"]["result"]["result"]["rows"]
    assert dose["value"] == 10 and dose["material"] == "si_o2"
    assert abs(Fraction(areal["areal_g_cm2"]) - Fraction("0.27")) < Fraction("1e-16")
    expected_gy = Fraction("1.602176634e-7") * 10 * 10**7
    assert abs(Fraction(let_dose["gy"]) - expected_gy) < Fraction("1e-13")
    assert abs(Fraction(let_dose["rad"]) - expected_gy * 100) < Fraction("1e-11")
    expected_required = 40 * Fraction("1.25") * Fraction("1.1") * Fraction("1.5")
    assert abs(Fraction(margin["required_gy"]) - expected_required) < Fraction("1e-13")
    assert not margin["meets_level"] and all(not error["ok"] for error in out["badTid"])
    tid_csv = list(DictReader(out["tid"]["result"]["csv"].splitlines()))
    assert float(tid_csv[3]["result_required_gy"]) == margin["required_gy"]
    verify_svg(out["tid"]["result"]["svg"])

    ddd_output = out["ddd"]["result"]
    ddd_snapshot = ddd_output["result"]
    actual = ddd_snapshot["result"]
    ddd_reference = Fraction("0.002")
    expected = [Fraction("0.005") * 10**8, Fraction("0.004") * (2 * 10**7), Fraction(0)]
    assert [row["ddd_mev_g"] for row in actual["rows"]] == expected
    assert actual["ddd_mev_g"] == sum(expected)
    assert abs(Fraction(actual["equivalent_fluence_cm2"]) - sum(expected) / ddd_reference) < Fraction("1e-6")
    for i, row in enumerate(actual["rows"]):
        assert abs(Fraction(row["cumulative_equivalent_fluence_cm2"]) - sum(expected[:i+1]) / ddd_reference) < Fraction("1e-6")
    ddd_csv = list(DictReader(ddd_output["csv"].splitlines()))
    assert all(row["material"] == "si" and row["reference_particle"] == "electron" for row in ddd_csv)
    assert float(ddd_csv[-1]["total_ddd_mev_g"]) == actual["ddd_mev_g"]
    verify_svg(ddd_output["svg"])
    assert out["dddCompensated"]["result"]["result"]["result"]["ddd_mev_g"] == 10**16 + 2
    assert all(not error["ok"] for error in out["badDdd"])

    shielding = out["shielding"]["result"]
    result = shielding["result"]["result"]
    endpoint, midpoint, outside = [q["values"] for q in result["queries"]]
    assert endpoint[0]["dose"] == 40
    # The midpoint dose between positive endpoints is their geometric mean.
    assert abs(midpoint[0]["dose"] - (40 * 10) ** 0.5) < 1e-12
    assert abs(midpoint[1]["ratio"] - (32 * 8 / (40 * 10)) ** 0.5) < 1e-12
    assert outside[1]["out_of_range"] and outside[1]["dose"] is None
    assert abs(result["required"][0]["depth"] - 0.54) < 1e-12
    assert any(row["status"] == "out_of_range" for row in DictReader(shielding["csv"].splitlines()))
    verify_svg(shielding["svg"])
    star = out["star"]["result"]
    stopped, transmitted = star["result"]["result"]["rows"]
    assert stopped["residual"]["status"] == "stopped"
    assert transmitted["stopping_mev_cm2_g"] == 33.76
    assert transmitted["csda_g_cm2"] == 0.1705
    assert 0 < transmitted["residual"]["energy_mev"] < 10
    assert all(not response["ok"] for response in out["badStar"])
    assert list(DictReader(star["csv"].splitlines()))[1]["csda_g_cm2"] == "0.1705"
    verify_svg(star["svg"])
    igrf = out["igrf"]["result"]
    (field,) = igrf["result"]["rows"]
    assert abs(field["total_nt"] - 36736) < 1
    assert 0 < field["vertical_cutoff_dipole_gv"] < 15
    assert all(not response["ok"] for response in out["badIgrf"])
    (csv_field,) = list(DictReader(igrf["csv"].splitlines()))
    assert abs(float(csv_field["total_nt"]) - field["total_nt"]) < 1e-8
    verify_svg(igrf["svg"])
    belt = out["belt"]["result"]
    first, last = belt["result"]["spectrum"]["rows"]
    assert first["integral_cm2_s"] > last["integral_cm2_s"] > 0
    assert isclose(first["differential_cm2_s_mev"], (first["integral_cm2_s"] - last["integral_cm2_s"]) / 10)
    assert last["differential_cm2_s_mev"] is None
    csv_first, csv_last = DictReader(belt["csv"].splitlines())
    assert float(csv_first["integral_cm2_s"]) == first["integral_cm2_s"]
    assert csv_last["differential_cm2_s_mev"] == ""
    assert all(not result["ok"] for result in out["badBelt"])
    verify_svg(belt["svg"])
    assert all(not error["ok"] for error in out["badShielding"])

    rate = out["seeRate"]["result"]
    result = rate["result"]["result"]
    assert abs(result["events_per_second_per_device"] - 1e-5) < 1e-20
    assert abs(result["expected_events"] - 0.01) < 1e-17
    assert abs(result["probability_at_least_one"] + expm1(-0.01)) < 1e-17
    assert result["unevaluated_fraction"] == 0.5 and result["rows"][1]["sigma_cm2"] is None
    rate_rows = list(DictReader(rate["csv"].splitlines()))
    assert [row["coverage"] for row in rate_rows] == ["evaluated", "unevaluated"]
    assert abs(float(rate_rows[0]["contribution_per_device"]) - 1e-5) < 1e-20
    assert not rate_rows[1]["contribution_per_device"]
    verify_svg(rate["svg"])
    assert not out["invalidSeeRate"]["ok"]

    lines = out["csv"]["result"].splitlines()
    meta = dict(line[2:].split("=", 1) for line in lines if line.startswith("# "))
    assert set(meta) == {"tool", "version", "model", "reference", "confidence", "units"}
    assert meta["model"] == "poisson-zero-one-sided"
    assert meta["confidence"] == "0.95"
    assert meta["units"] == "MeV; cm^-2; cm^2/device"
    csv_rows = list(DictReader(line for line in lines if not line.startswith("# ")))
    assert [r["events"] for r in csv_rows] == ["0", "2", "", "18446744073709551615"]
    assert csv_rows[2]["numeric_lower_cm2"] == csv_rows[2]["upper_limit_cm2"] == ""
    assert float(csv_rows[0]["upper_limit_cm2"]) == rows[0]["upper_limit_cm2"]

    svg = verify_svg(out["svg"]["result"])
    assert len(svg.findall(".//{*}circle")) == 3  # 2 measured and 1 legend
    assert len(svg.findall(".//{*}path")) == 2  # 1 upper limit and 1 legend
    verify_svg(out["emptySvg"]["result"])
    hi = Highlight()
    hi.feed(out["highlight"]["result"])
    hi.close()
    assert "".join(hi.text) == ruby and hi.depth == 0

    print(f"WASM: {wasm.stat().st_size} bytes, 0 imports")
    print("Exports: " + " ".join(out["exports"]))
    print("Independent WASM checks: Poisson intervals, tilt, TID, DDD, shielding, SEE rate, STAR, IGRF, AE-8/AP-8, errors, CSV, draw.io XML, Ruby escaping: OK")


if __name__ == "__main__":
    main()
