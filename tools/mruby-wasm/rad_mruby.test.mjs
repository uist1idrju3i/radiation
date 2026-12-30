import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import loadMruby from "../target/mruby-wasm/rad-mruby.mjs";

const rustPath = new URL("../target/wasm32-unknown-unknown/release/rad_wasm.wasm", import.meta.url);
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

test("SHIELDOSE2 DSL preserves undefined sphere entries, replays exports and validates inputs", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const start = "Radiation::SHIELDOSE2.new(detector: :si, geometry: :spherical)";
    const run = (source) => {
        const spec = rubyRun(mruby, source);
        assert.equal(spec.status, 0);
        return call("rad_shieldose2_eval", spec.text);
    };
    const out = run(start + " do |sd|; sd.depth(5).depth(7).depth(15); sd.electron(energy_mev: 0.01, differential: 1e8); sd.electron(energy_mev: 0.5, differential: 1e6); sd.electron(energy_mev: 10, differential: 1e4); end").result;
    assert.equal(out.result.rows[0].electrons_rad, null);
    assert.equal(out.result.rows[2].electrons_rad, 0);
    assert.ok(out.svg.includes("&lt;mxfile&gt;"));
    assert.deepEqual(run(out.rb).result.result, out.result);
    assert.equal(run(start).ok, false);
    assert.equal(run(out.rb.replace("5e0", "51e0")).ok, false);
    assert.notEqual(rubyRun(mruby, start.replace(":si", ":bad")).status, 0);
});

test("AE8AP8 DSL replays exported spectra and rejects empty and invalid inputs", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const start = "Radiation::AE8AP8.new(model: :ap8_min, l_shell: 2, b_b0: 1.2)";
    const run = (source) => {
        const spec = rubyRun(mruby, source);
        assert.equal(spec.status, 0);
        return call("rad_ae8_ap8_eval", spec.text);
    };
    const out = run(start + " { |b| b.energy(10).energy(20) }").result;
    assert.ok(out.result.spectrum.rows[0].integral_cm2_s > 0);
    assert.ok(out.result.spectrum.rows[0].differential_cm2_s_mev > 0);
    assert.deepEqual(run(out.rb).result.result, out.result);
    assert.equal(run(start).ok, false);
    assert.equal(run(start + ".energy(401)").ok, false);
    assert.notEqual(rubyRun(mruby, start.replace("ap8_min", "ap9")).status, 0);
});

test("IGRF DSL preserves coordinate conventions, replays Ruby and rejects invalid requests", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const open = "Radiation::IGRF.new(year: 2025.0)";
    const run = (source) => {
        const spec = rubyRun(mruby, source);
        assert.equal(spec.status, 0);
        return call("rad_igrf_eval", spec.text);
    };
    const out = run(open + " do |m|; m.point(lat_deg: 35, lon_deg: 139, alt_km: 500); m.point(lat_deg: 0, lon_deg: 0, alt_km: 0, coordinates: :geocentric); end").result;
    assert.ok(Math.abs(out.result.rows[0].total_nt - 36736) < 1);
    assert.equal(out.result.input.points[1].coordinates, "geocentric");
    assert.deepEqual(run(out.rb).result.result, out.result);
    assert.equal(run(open).ok, false);
    assert.equal(run(open + ".point(lat_deg: 91, lon_deg: 0, alt_km: 0)").ok, false);
    assert.notEqual(rubyRun(mruby, open + ".point(lat_deg: 0, lon_deg: 0, alt_km: 0, coordinates: :other)").status, 0);
});

test("STAR DSL runs, replays exports and separates empty and invalid input", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const open = "Radiation::STAR.new(particle: :proton, material: :al)";
    const run = (source) => {
        const spec = rubyRun(mruby, source);
        assert.equal(spec.status, 0);
        return call("rad_star_eval", spec.text);
    };
    const out = run(open + " do |s|; s.energy(mev: 10); s.degrader(areal_density_g_cm2: 1); end").result;
    assert.equal(out.result.result.rows[0].csda_g_cm2, 0.1705);
    assert.equal(out.result.result.rows[0].residual.energy_mev, 0);
    assert.deepEqual(run(out.rb).result.result, out.result);
    assert.equal(run(open).ok, false);
    assert.equal(run(open + ".energy(mev: 0.0001)").ok, false);
    assert.notEqual(rubyRun(mruby, open + ".energy(mev: false)").status, 0);
    assert.notEqual(rubyRun(mruby, open + ".degrader").status, 0);
});

test("SEE-rate DSL evaluates heavy-ion fluence, preserves integer count, and replays Ruby", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const source = `Radiation::SEERate.new(axis: :heavy_ion_let_mev_cm2_mg, device_count: "2", poisson: true) do |r|
  r.table(interpolation: :log_linear) do |t|
    t.point(let_mev_cm2_mg: 1, sigma_cm2: 1e-8)
    t.point(let_mev_cm2_mg: 3, sigma_cm2: 1e-6)
  end
  r.bin(let_mev_cm2_mg: 2, fluence_cm2: 500)
  r.bin(let_mev_cm2_mg: 4, fluence_cm2: 500)
end`;
    const run = (ruby) => {
        const result = rubyRun(mruby, ruby);
        assert.equal(result.status, 0);
        return call("rad_see_rate_eval", result.text);
    };
    const output = run(source).result;
    assert.equal(output.result.input.device_count, "2");
    assert.equal(output.result.result.unevaluated_fraction, 0.5);
    assert.ok(Math.abs(output.result.result.expected_events - 1e-4) < 1e-17);
    assert.equal(output.result.result.events_per_second_per_device, null);
    assert.deepEqual(run(output.rb).result.result, output.result);
    assert.equal(run(source.replace('"2"', '"18446744073709551615"')).result.result.input.device_count, "18446744073709551615");
    assert.equal(run(source.split("\n").filter((line) => !line.includes("r.bin")).join("\n")).ok, false);
    assert.equal(rubyRun(mruby, source.replace("let_mev_cm2_mg: 2", "energy_mev: 2")).status, 4);
    assert.equal(rubyRun(mruby, source.replace("poisson: true", "poisson: nil")).status, 4);
});

test("TID block preserves material, explicit units and optional values", async () => {
    const mruby = await loadMruby();
    const result = rubyRun(mruby, `Radiation::TID.new do |tid|
  tid.dose(material: :si_o2, value: 1, from: :krad, to: :gy)
  tid.areal_density(density_g_cm3: 2.7, thickness_mm: 1)
  tid.ionizing_estimate(material: :si, let_mev_cm2_mg: 10, fluence_cm2: 1e7)
  tid.margin(material: :si, design_gy: 40, rdm: 1.5)
end`);
    assert.equal(result.status, 0);
    const { conditions } = JSON.parse(result.text);
    assert.deepEqual(conditions[0], { op: "dose", material: "si_o2", value: 1, from: "krad", to: "gy" });
    assert.equal(conditions[1].areal_g_cm2, null);
    assert.equal(conditions[2].fluence_cm2, 1e7);
    assert.equal(conditions[3].eldrs_factor, 1);
    assert.equal(conditions[3].tested_dose, null);
    assert.equal(conditions[3].design_unit, "gy");
    assert.deepEqual(JSON.parse(rubyRun(mruby, "Radiation::TID.new").text), { conditions: [] });
    assert.equal(rubyRun(mruby, "Radiation::TID.new { |t| t.dose(material: :steel, value: 1, from: :gy, to: :rad) }").status, 4);
});

test("TID krad margin reaches Rust through mruby and preserves the output unit", async () => {
    const mruby = await loadMruby();
    const result = rubyRun(mruby, `Radiation::TID.new do |tid|
  tid.margin(material: :si_o2, design_dose: 4, design_unit: :krad, rdm: 1.5,
             tested_dose: 6000, tested_unit: :rad, tested_material: :si_o2, output_unit: :krad)
end`);
    assert.equal(result.status, 0);
    const { result: output } = (await loadCore())("rad_tid_eval", result.text);
    const { result: { rows: [row] }, csv, svg } = output;
    assert.equal(row.material, "si_o2");
    assert.equal(row.unit, "krad");
    assert.equal(row.required_dose, 6);
    assert.equal(row.tested_dose, 6);
    assert.equal(row.meets_level, true);
    assert.match(csv, /result_required_dose/);
    assert.match(svg, /krad\(SiO₂\)/);
    assert.equal(rubyRun(mruby, "Radiation::TID.new { |t| t.margin(material: :si, design_dose: 4, design_unit: :gray, rdm: 1.5) }").status, 4);
});

test("DDD block, normalized reference, and replayable exports", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const start = "Radiation::DDD.new(material: :si, reference_particle: :electron_1mev, reference_niel_mev_cm2_g: 0.002)";
    const run = (source) => {
        const { status, text } = rubyRun(mruby, source);
        assert.equal(status, 0);
        return call("rad_ddd_eval", text);
    };
    const { result } = run(start + " { |ddd| ddd.bin(energy_mev: 10, fluence_cm2: 1e8, niel_mev_cm2_g: 0.005) }");
    assert.equal(result.result.input.reference.energy_mev, 1);
    assert.equal(result.result.result.ddd_mev_g, 5e5);
    assert.equal(result.result.result.equivalent_fluence_cm2, 2.5e8);
    assert.match(result.csv, /si,electron,1,0.002/);
    assert.match(result.svg, /&lt;mxfile&gt;/);
    assert.deepEqual(run(result.rb).result, result);
    assert.equal(run(start).ok, false);
    assert.equal(run(start.replace("0.002", "0") + " { |ddd| ddd.bin(energy_mev: 10, fluence_cm2: 1e8, niel_mev_cm2_g: 0.005) }").ok, false);
    assert.equal(rubyRun(mruby, start.replace(":si", ":unknown")).status, 4);
    assert.equal(rubyRun(mruby, start.replace(":electron_1mev", ":neutron")).status, 3);
    assert.equal(rubyRun(mruby, start.replace("0.002", "0.002, reference_energy_mev: false")).status, 3);
});

test("Shielding DSL runs in mruby and replays exported Ruby", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const start = "Radiation::Shielding.new(material: :si, unit: :krad, density_g_cm3: 2.7)";
    const source = start + ` do |sh|
  sh.curve(name: %q(A'&")) do |c|
    c.point(al_mm: 1, dose: 40).point(al_mm: 3, dose: 10)
  end
  sh.query(areal_g_cm2: 0.54).query(al_mm: 4)
  sh.target(dose: 40, rdm: 2)
end`;
    const run = (code) => {
        const { status, text } = rubyRun(mruby, code);
        assert.equal(status, 0);
        return call("rad_shielding_eval", text);
    };
    const { result: output } = run(source);
    const { input, result } = output.result;
    assert.equal(input.unit, "krad");
    assert.equal(input.curves[0].name, "A'&\"");
    assert.ok(Math.abs(result.queries[0].values[0].dose - 20) < 1e-12);
    assert.equal(result.queries[1].values[0].out_of_range, true);
    assert.ok(Math.abs(result.required[0].depth - 2) < 1e-12);
    assert.deepEqual(run(output.rb).result, output);
    assert.equal(run(start).ok, false);
    assert.equal(run(source.replace("al_mm: 3", "al_mm: 1")).ok, false);
    assert.equal(run(source.replace("al_mm: 3", "al_mm: 0")).ok, false);
    assert.equal(run(source.replace("dose: 40", "dose: 0")).ok, false);
    assert.equal(rubyRun(mruby, source.replace(":krad", ":unknown")).status, 4);
    assert.equal(rubyRun(mruby, source.replace("dose: 40", "dose: 1.0 / 0.0")).status, 4);
    assert.equal(rubyRun(mruby, source.replace("al_mm: 4", "")).status, 3);
});

function rubyRun(mruby, source) {
    const bytes = encoder.encode(source);
    assert.ok(bytes.length <= 65536);
    mruby.HEAPU8.set(bytes, mruby._rad_input());
    const status = mruby._rad_run(bytes.length);
    const ptr = mruby._rad_output();
    const text = decoder.decode(mruby.HEAPU8.subarray(ptr, ptr + mruby._rad_output_len()));
    return { status, text };
}

async function loadCore() {
    const { instance } = await WebAssembly.instantiate(await readFile(rustPath));
    const rust = instance.exports;
    return (fn, input) => {
        const bytes = encoder.encode(input);
        const ptr = rust.alloc(bytes.length);
        assert.ok(ptr);
        try {
            new Uint8Array(rust.memory.buffer, ptr, bytes.length).set(bytes);
            const resultPtr = rust[fn](ptr, bytes.length);
            return JSON.parse(decoder.decode(
                new Uint8Array(rust.memory.buffer, resultPtr, rust.result_len()),
            ));
        } finally {
            rust.dealloc(ptr);
        }
    };
}

test("Ruby loop and helpers → JSON sweep → Rust SEE, CSV and editable SVG", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const { status, text } = rubyRun(mruby, [
        "def events_at(energy_mev)",
        "  return nil if energy_mev == 21",
        '  return "18446744073709551615" if energy_mev == 22',
        "  energy_mev == 20 ? 0 : 2",
        "end",
        "points = []",
        "(20..23).each do |energy_mev|",
        "  points << Radiation::SEE.point(energy_mev: energy_mev,",
        "    fluence_cm2: 1.0e7, events: events_at(energy_mev))",
        "end",
        "Radiation::SEE.sweep(points)",
    ].join("\n"));

    assert.equal(status, 0);
    const spec = JSON.parse(text);
    assert.equal(spec.confidence, 0.95);
    assert.deepEqual(spec.points.map((p) => p.observation), [
        { status: "observed", events: "0" },
        { status: "unobserved" },
        { status: "observed", events: "18446744073709551615" },
        { status: "observed", events: "2" },
    ]);
    const evaluation = call("rad_see_eval", '{"op":"sweep",' + text.slice(1));
    assert.equal(evaluation.ok, true);
    const rows = evaluation.result.rows;
    assert.deepEqual(rows.map((row) => row.status), ["zero_events", "unobserved", "measured", "measured"]);
    assert.equal(rows[2].events, "18446744073709551615");
    assert.equal(rows[3].cross_section_cm2, 2e-7);
    const expected = -Math.log(0.05) / 1e7;
    assert.ok(Math.abs(rows[0].upper_limit_cm2 - expected) < 1e-22);
    const [lo, hi] = rows[0].numeric_interval_cm2;
    assert.ok(lo <= expected && expected <= hi);

    const csv = call("rad_csv_export", text);
    assert.equal(csv.ok, true);
    assert.match(csv.result, /^# tool=see-cross-section/m);
    assert.match(csv.result, /,unobserved,,,,\n/);
    assert.match(csv.result, /,18446744073709551615,measured,/);
    const svg = call("rad_drawio_svg", text);
    assert.equal(svg.ok, true);
    assert.match(svg.result, /^<svg[^>]+content="&lt;mxfile&gt;/);
    assert.match(svg.result, /&lt;mxGraphModel/);
    assert.match(svg.result, /<text /);
    assert.doesNotMatch(svg.result, /foreignObject|<script|\bhref=/i);
});

test("a SEE block builds a sweep and tilt without exposing a partial result", async () => {
    const mruby = await loadMruby();
    const { status, text } = rubyRun(mruby, [
        "Radiation::SEE.new(confidence: 0.9) do |see|",
        "  [0, nil, '18446744073709551615'].each do |events|",
        "    see.point(energy_mev: 30, fluence_cm2: 1e7, events: events)",
        "  end",
        "  see.tilt(let_mev_cm2_mg_si: 10, beam_fluence_cm2: 1e7)",
        "end",
    ].join("\n"));
    assert.equal(status, 0);
    const { sweep, tilt } = JSON.parse(text);
    assert.equal(sweep.confidence, 0.9);
    assert.deepEqual(sweep.points.map(({ observation }) => observation), [
        { status: "observed", events: "0" },
        { status: "unobserved" },
        { status: "observed", events: "18446744073709551615" },
    ]);
    assert.equal(tilt.angle_deg, 0);
    assert.deepEqual(JSON.parse(rubyRun(mruby, "Radiation::SEE.new").text).points, []);
    assert.deepEqual(rubyRun(mruby, "Radiation::SEE.new { |see| see.point(energy_mev: 30, fluence_cm2: 1e7, events: -1) }"), { status: 4, text: "" });
});

test("binary64 is round-tripped without turning a non-preset into a confidence preset", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const { status, text } = rubyRun(mruby, [
        "point = Radiation::SEE.point(energy_mev: 1.0000000000000002,",
        "  fluence_cm2: 1.0e7, events: 0)",
        "Radiation::SEE.sweep([point], confidence: 0.9500000000000001)",
    ].join("\n"));
    assert.equal(status, 0);
    const result = call("rad_see_eval", '{"op":"sweep",' + text.slice(1)).result;
    assert.equal(result.confidence, 0.9500000000000001);
    assert.equal(result.rows[0].energy_mev, 1.0000000000000002);
    assert.equal(result.rows[0].numeric_interval_cm2, null);
});

test("Ruby subclasses and beam current reach the shared WASM core", async () => {
    const mruby = await loadMruby();
    assert.deepEqual(JSON.parse(rubyRun(mruby, "class MySee < Radiation::SEE; end; MySee.new").text).points, []);
    const { status, text } = rubyRun(mruby, [
        "class MyFluence < Radiation::Fluence; end",
        "MyFluence.new do |f|",
        "  f.segment(flux_cm2_s: 100, duration_s: 20, state: :active)",
        "  f.segment(flux_cm2_s: 100, duration_s: 2, state: :dead_time)",
        "  f.beam(value: 1.602176634, area_cm2: 2)",
        "end",
    ].join("\n"));
    assert.equal(status, 0);
    const call = await loadCore();
    const output = call("rad_fluence_eval", text);
    assert.equal(output.ok, true);
    assert.equal(output.result.result.incident_cm2, 2200);
    assert.equal(output.result.result.effective_cm2, 2000);
    assert.ok(Math.abs(output.result.result.beam.flux_cm2_s - 5e6) < 1e-8);
    assert.match(output.result.svg, /&lt;mxfile&gt;/);
    assert.deepEqual(JSON.parse(rubyRun(mruby, "Radiation::Fluence.new").text), { segments: [] });
    assert.equal(rubyRun(mruby, "Radiation::Fluence.new { |f| f.beam(value: 1, area_cm2: 1, charge: 1.5) }").status, 4);
});

test("Ruby passes unit-named tilt inputs to the same Rust core", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const run = (args) => rubyRun(mruby, "Radiation::SEE.tilt(" +
        "let_mev_cm2_mg_si: 10, beam_fluence_cm2: 1.0e7" + args + ")");
    const normal = run("");
    assert.equal(normal.status, 0);
    assert.equal(JSON.parse(normal.text).angle_deg, 0);
    assert.equal(call("rad_see_eval", normal.text).result.effective_let_mev_cm2_mg_si, 10);
    const tilted = run(", angle_deg: 60");
    assert.equal(tilted.status, 0);
    const result = call("rad_see_eval", tilted.text).result;
    assert.ok(Math.abs(result.effective_let_mev_cm2_mg_si - 20) < 1e-12);
    assert.ok(Math.abs(result.die_fluence_cm2 - 5e6) < 1e-8);
    assert.equal(call("rad_see_eval", run(", angle_deg: 90").text).ok, false);
    assert.deepEqual(run(", angle_deg: nil"), { status: 4, text: "" });
});

test("empty result, failures without partial output and isolation on the same WASM instance", async () => {
    const mruby = await loadMruby();
    const empty = "Radiation::SEE.sweep([])";
    const emptySpec = rubyRun(mruby, empty);
    assert.equal(emptySpec.status, 0);
    assert.deepEqual(JSON.parse(emptySpec.text), { confidence: 0.95, points: [] });
    const call = await loadCore();
    assert.deepEqual(call("rad_see_eval", '{"op":"sweep",' + emptySpec.text.slice(1)).result.rows, []);
    assert.deepEqual(rubyRun(mruby, ""), { status: 1, text: "" });
    assert.deepEqual(rubyRun(mruby, "\0"), { status: 1, text: "" });
    assert.deepEqual(rubyRun(mruby, "def ("), { status: 2, text: "" });
    assert.deepEqual(rubyRun(mruby, "raise 'broken'"), { status: 3, text: "" });
    assert.deepEqual(rubyRun(mruby, "nil"), { status: 4, text: "" });
    const point = (events) => "Radiation::SEE.sweep([Radiation::SEE.point(" +
        "energy_mev: 20, fluence_cm2: 1.0e7, events: " + events + ")])";
    for (const value of ["false", "-1", "0.0", '"18446744073709551616"', '"a\\""']) {
        assert.deepEqual(rubyRun(mruby, point(value)), { status: 4, text: "" });
    }
    assert.deepEqual(rubyRun(mruby, "Radiation::SEE.sweep([nil] * 1025)"), { status: 4, text: "" });
    assert.deepEqual(rubyRun(mruby, "while true; end"), { status: 6, text: "" });

    assert.equal(rubyRun(mruby, "$prior = true\n" + empty).status, 0);
    assert.equal(rubyRun(mruby, "raise 'state leaked' if $prior\n" + empty).status, 0);
});

test("Ruby cannot use I/O, filesystem, host/time APIs or dynamic source evaluation", async () => {
    const mruby = await loadMruby();
    const result = rubyRun(mruby, [
        "[:IO, :File, :Dir, :Socket, :Process, :Time, :ENV].each do |name|",
        "  raise name.to_s if Object.const_defined?(name)",
        "end",
        "[:eval, :require, :load, :system, :exec, :sleep, :rand, :printf].each do |name|",
        "  raise name.to_s if Kernel.respond_to?(name) || respond_to?(name, true)",
        "end",
        "Radiation::SEE.sweep([])",
    ].join("\n"));
    assert.equal(result.status, 0);
});

test("console output and exceptions are bounded, isolated, and separate from the spec", async () => {
    const mruby = await loadMruby();
    const read = (ptr, len, cap = len) => decoder.decode(mruby.HEAPU8.subarray(ptr, ptr + Math.min(len, cap)));
    const log = () => read(mruby._rad_log(), mruby._rad_log_len(), 8192);
    const error = () => read(mruby._rad_error(), mruby._rad_error_len(), 4096);
    const { status, text } = rubyRun(mruby, 'print "A"; Kernel.puts "B"; p [1, 2]; Radiation::SEE.new');
    assert.equal(status, 0);
    assert.deepEqual(JSON.parse(text).points, []);
    assert.equal(log(), "AB\n[1, 2]\n");
    assert.equal(error(), "");

    assert.equal(rubyRun(mruby, 'puts "before"\nraise ArgumentError, "bad input"').status, 3);
    assert.equal(log(), "before\n");
    assert.match(error(), /ArgumentError: bad input[\s\S]*input\.rb:2/);
    assert.equal(rubyRun(mruby, "def (").status, 2);
    assert.match(error(), /^SyntaxError: .+/);
    assert.equal(log(), "");

    assert.equal(rubyRun(mruby, 'print "x" * 9000; Radiation::SEE.new').status, 0);
    assert.equal(log(), "x".repeat(8192));
    assert.ok(mruby._rad_log_len() > 8192);
    assert.equal(error(), "");
    assert.equal(rubyRun(mruby, "").status, 1);
    assert.equal(log(), "");
});

test("syntax errors identify the failing source line", async () => {
    const mruby = await loadMruby();
    const result = rubyRun(mruby, "value = 1\nvalue = )");
    assert.deepEqual(result, { status: 2, text: "" });
    const ptr = mruby._rad_error();
    const detail = decoder.decode(mruby.HEAPU8.subarray(ptr, ptr + mruby._rad_error_len()));
    assert.match(detail, /^SyntaxError: input\.rb:2: .+/);
});

test("manual and fitted Weibull requests reach the Rust evaluator", async () => {
    const mruby = await loadMruby();
    const call = await loadCore();
    const run = (body) => {
        const { status, text } = rubyRun(mruby, "Radiation::SEE.new do |see|\n" + body + "\nend");
        assert.equal(status, 0);
        return text;
    };
    const manual = run("see.weibull(sigma_sat_cm2: 1e-6, e_th_mev: 10, w_mev: 15, s: 2)");
    assert.equal(call("rad_see_eval", '{"op":"sweep",' + manual.slice(1)).result.weibull.source, "manual");
    assert.match(call("rad_csv_export", manual).result, /# weibull=manual,/);
    assert.match(call("rad_drawio_svg", manual).result, /<path [^>]*stroke="#704898"/);
    assert.match(call("rad_drawio_svg", manual).result, /strokeColor=#704898/);
    const insufficient = run("see.fit_weibull");
    assert.equal(call("rad_see_eval", '{"op":"sweep",' + insufficient.slice(1)).ok, false);
    const fit = run("see.fit_weibull\nsee.point(energy_mev: 15, fluence_cm2: 1e7, events: 1)\nsee.point(energy_mev: 30, fluence_cm2: 1e7, events: 3)");
    assert.equal(call("rad_see_eval", '{"op":"sweep",' + fit.slice(1)).result.weibull.source, "reference_fit");
});
