import csv
import importlib.util
import io
import math
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET


MODULE = Path(__file__).resolve().parents[1] / "analysis" / "model-plots" / "measure.py"
SPEC = importlib.util.spec_from_file_location("model_plots_measure", MODULE)
measure = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(measure)
DOSE_SPEC = importlib.util.spec_from_file_location("legacy_dose", MODULE.with_name("legacy_dose.py"))
legacy_dose = importlib.util.module_from_spec(DOSE_SPEC)
DOSE_SPEC.loader.exec_module(legacy_dose)
with patch.object(sys, "path", [str(MODULE.parent), *sys.path]):
    import belt_plots
    import belt_shielding
    import al_slab
    import belt_spectra
    import dose_plots
    import gcr_iso
    import gcr_let
    import plots
    import sep_cutoff
    import sep_let
    import sep_shielding
    import sep_spectra
    import shielded_let
    import spectra_plots


class ModelPlotsTests(unittest.TestCase):
    def test_published_bragg_polylines_match_all_depth_bins(self):
        totals = {}
        with (MODULE.parent / "results/bins.csv").open(newline="") as source:
            for row in csv.DictReader(source):
                if row["mode"] != "base":
                    continue
                key = row["particle"], row["material"], float(row["incident_MeV"])
                bin_key = float(row["bin_mid_mm"]), float(row["bin_width_mm"])
                total = totals.setdefault(key, {}).setdefault(bin_key, [0., 0.])
                total[0] += float(row["sum_MeV"])
                total[1] += float(row["events"])

        svg = ET.parse(MODULE.parents[2] / "docs/geant4-bragg.drawio.svg")
        paths = [node for node in svg.iter(f"{{{plots.SVG_NS}}}path")
                 if node.get("stroke") in plots.COLORS and len(node.get("d", "").split()) > 6]
        panels = (("proton", "Al"), ("proton", "Si"), ("alpha", "Al"), ("alpha", "Si"))
        self.assertEqual(len(paths), len(totals))
        self.assertEqual(len(paths), 12)
        for i, (particle, material) in enumerate(panels):
            depth_max, edep_max = (30, 60) if particle == "proton" else (4, 300)
            for j, key in enumerate(sorted(key for key in totals if key[:2] == (particle, material))):
                with self.subTest(case=key):
                    path = paths[i * 3 + j].attrib["d"]
                    self.assertTrue(path.startswith("M "))
                    points = [tuple(map(float, pair.split())) for pair in path[2:].split(" L ")]
                    expected = [(76 + 314 * depth / depth_max,
                                 241 + 226 * i - 121 * energy / (count * width * edep_max))
                                for (depth, width), (energy, count) in sorted(totals[key].items())]
                    self.assertEqual(len(points), len(expected))
                    for actual, coordinates in zip(points, expected, strict=True):
                        self.assertAlmostEqual(actual[0], coordinates[0], places=5)
                        self.assertAlmostEqual(actual[1], coordinates[1], places=5)

    def test_let_plot_groups_keep_every_gcr_ion_and_outside_only(self):
        columns = [f"z{z}_flux_per_cm2_day" for z in range(1, 29)]
        self.assertEqual([col for group in spectra_plots.GCR_IONS.values() for col in group],
                         columns)
        csv_data = (
            f"orbit,period,{spectra_plots.LET}," + ",".join(columns) + "\n" +
            "iss,solar-max,1," + ",".join(["0"] * 28) + "\n" +
            "outside,solar-min,2," + ",".join(map(str, range(1, 29))) + "\n"
        )
        with patch.object(Path, "open", return_value=io.StringIO(csv_data)):
            panels = spectra_plots.read_ions(Path("gcr.csv"), spectra_plots.GCR_IONS, by_period=True)
        self.assertEqual(panels, {"solar-min": [[(2., j)] for j in (1., 2., 33., 100., 74., 196.)]})

    def test_shielded_electron_binning_keeps_domain_and_display_boundary(self):
        edges = [.001, .003, .009, .04, .1, 1.]
        self.assertEqual(belt_shielding.electron_exit_edges(edges), [.001, .009, .01, .1, 1.])

    def test_shielding_plot_uses_four_thicknesses_and_no_outside_belts(self):
        curve = [(0.01, 1.), (100., .1)]
        gcr = {("outside", t, period): curve for t in shielded_let.THICKNESSES
               for period in gcr_iso.EPOCHS}
        sep = {("outside", t): curve for t in shielded_let.THICKNESSES}
        plot = spectra_plots.shield_drawing("outside", {}, gcr, sep)
        labels = [cell.get("value") for cell in plot.root]
        self.assertIn("一次粒子のみ・捕捉成分は適用外", labels)
        self.assertEqual(labels.count("Fe 参照 29.4"), 2)
        for thickness in shielded_let.THICKNESSES:
            self.assertIn(f"{thickness:g} mm", labels)

    def test_belt_shielding_conserves_covered_plane_flux(self):
        slab = al_slab.Slab([(0., 1., 0.), (4., 1., 0.)])
        for thickness in (0., 1.):
            bins, unresolved = belt_shielding.transport(
                [(2., 8.), (4., 8.)], slab, thickness, 2, 2, [0., 2., 4.])
            self.assertAlmostEqual(sum(bins), 4.)
            self.assertEqual(unresolved, 0.)
            self.assertEqual(bins[0] == 0., thickness == 0.)

    def test_shielded_let_keeps_exit_below_incident_energy_limit(self):
        slab = al_slab.Slab([(0., 4., 0.), (30., 4., 0.)])
        stopping = [(1., 2.), (10., 1.), (30., .5)]
        cells = [(15., 1., 2.)]
        weights = shielded_let.projected_weights([(1., .5, 1.)], [1.], 1)
        self.assertEqual(shielded_let.exit_let(cells, weights, 1., slab, 0., stopping, [1.]),
                         ([0.], 0., 0.))
        self.assertEqual(shielded_let.exit_let(cells, weights, 1., slab, 4., stopping, [1., 2.]),
                         ([2., 0.], 2., 0.))
        finite = al_slab.Slab([(1., 4., 0.), (30., 4., 0.)])
        self.assertEqual(shielded_let.exit_let(cells, weights, 1., finite, 10., stopping, [1.]),
                         ([0.], 0., 2.))

    def test_gcr_centered_window_and_linear_interpolation(self):
        monthly = dict.fromkeys(range(30), 0.)
        monthly[6] = 120.
        activity = gcr_iso.SolarActivity(monthly)
        self.assertEqual(activity.at(12.5), 5.)
        self.assertEqual(activity.at(13.), 2.5)
        self.assertEqual(activity.at(13., nearest=True), 0.)

    def test_gcr_ncei_months_skips_negative_sentinels_and_blanks(self):
        self.assertEqual(gcr_iso.ncei_months(["2000 07 170.1", "", "2000 08 -1"]),
                         {gcr_iso.month(2000, 7): 170.1})

    def test_gcr_differential_rigidity_and_energy_jacobian(self):
        modulation = type("ConstantModulation", (), {
            "field": 0., "potential": staticmethod(lambda _: .5),
        })
        z = 8
        mass, c = 16., 100.
        energy = 939. * (1.25 - 1)
        rigidity, flux = gcr_iso.differential(z, (mass, c, 2., 1.), energy, modulation)
        expected_rigidity = 2 * .939 * .75
        self.assertAlmostEqual(rigidity, expected_rigidity)
        self.assertAlmostEqual(flux, c / expected_rigidity**2 * (
            expected_rigidity / (expected_rigidity + .5))**5.5 * 2e-3)

    def test_gcr_projected_cutoff_at_rigidity_boundary(self):
        with patch.object(gcr_let, "directions", return_value=[
            (1., .25, .25), (2., .75, .75),
        ]) as directions:
            result = gcr_let.transmission("geo", [2., .9, 1., 1.5], 3600, 4)
            self.assertEqual(result, {.9: 0., 1.: .25, 1.5: .25, 2.: 1.})
            self.assertTrue(directions.call_args.kwargs["projected"])
        self.assertEqual(gcr_let.transmission("outside", [.5, 2.], 3600, 4),
                         {.5: 1., 2.: 1.})

    def test_range_uses_total_mass_stopping_power(self):
        grid = [
            {"energy_MeV": x, "electronic_MeV_cm2_g": 3, "nuclear_MeV_cm2_g": 1}
            for x in [0.5, 1.5, 2.5, 3.5, 4.5]
        ]
        self.assertAlmostEqual(measure.csda(grid), 1.0)
        self.assertAlmostEqual(measure.csda(grid, stride=2), 1.0)
        self.assertAlmostEqual(measure.csda(grid, lower=1.5), 0.75)

    def test_depth_bin_error_uses_events_including_zero_deposits(self):
        # 0、2、0、2 MeV の 4 事象を、幅 2 mm の同じビンに集計する。
        batches = [
            {"bin_mid_mm": 1, "bin_width_mm": 2, "events": 2, "sum_MeV": 2, "sum_sq_MeV2": 4},
            {"bin_mid_mm": 1, "bin_width_mm": 2, "events": 2, "sum_MeV": 2, "sum_sq_MeV2": 4},
        ]
        result, = measure.aggregate(batches)
        self.assertAlmostEqual(result["edep_MeV_mm_history"], 0.5)
        self.assertAlmostEqual(result["se_MeV_mm_history"], (1 / 12)**0.5)

    def test_sd2_trims_only_unsupported_spectrum_edges(self):
        rows = [(1, 0), (2, 4), (3, 3), (4, 2), (5, 0)]
        self.assertEqual(legacy_dose.positive_spectrum(rows), rows[1:4])
        self.assertEqual(legacy_dose.positive_spectrum([(1, 0), (2, 0)]), [])
        with self.assertRaises(ValueError):
            legacy_dose.positive_spectrum([(1, 4), (2, 3), (3, 0), (4, 2)])

    def test_geo_coordinates_stay_fixed_over_model_period(self):
        geo = list(legacy_dose.points("geo", 86400))
        self.assertEqual((geo[0][:2], geo[-1][:2]), ((1, 0), (365, 0)))
        self.assertEqual(geo[0][2], geo[-1][2])
        self.assertAlmostEqual(geo[0][2][2], 0)

    def test_belt_spectrum_preserves_zero_negative_and_undefined_counts(self):
        class Lib:
            @staticmethod
            def fly_in_nasa_aeap1_(*args):
                output = args[-1]
                output[0:4] = [8.0, 0.0, -4.0, -1e31]

        samples = list(legacy_dose.points("geo", 365 * 86400 // 4))
        baseline = legacy_dose.flux_chunk(Lib(), 2, 1, [1.0], samples)
        detailed = legacy_dose.flux_chunk(Lib(), 2, 1, [1.0], samples, count_zeros=True)
        self.assertEqual(baseline, [(8.0, 2, 1, 4.0)])
        self.assertEqual(detailed, [(8.0, 2, 1, 4.0, 1)])

    def test_sso_belt_rows_use_new_orbit_and_report_undefined_counts(self):
        with patch.object(belt_spectra, "spectrum",
                          return_value=[(1., 2., 10, 3, 4., 20, 2)]) as compute:
            first, *_ = belt_spectra.rows(None, "sso-800", half_step=True)
        self.assertEqual(first, ("sso-800", "AE8 MAX", 1., 2., 10, 3, 4., 20, 2, 7))
        compute.assert_any_call(None, "sso-800", "AE8 MAX", 30,
                                elements=(800, 98.6, 78.693634017), count_zeros=True)
        base, = legacy_dose.points("sso", 365 * 86400)
        revised, = legacy_dose.points("sso-800", 365 * 86400,
                                      elements=belt_spectra.SSO_ELEMENTS)
        self.assertAlmostEqual(sum(x*x for x in revised[2])**0.5 * legacy_dose.RE_KM, 7171.2)
        self.assertNotEqual(base[2], revised[2])

    def test_belt_spectrum_selects_days_without_restarting_orbit(self):
        points = [(1, 0, (1, 0, 0)), (106, 0, (2, 0, 0)), (197, 0, (3, 0, 0))]
        with patch.object(legacy_dose, "points", return_value=points), patch.object(
                legacy_dose, "flux_chunk", return_value=[(6., 2, 0, 0.)] * 41) as compute:
            result = legacy_dose.spectrum(None, "iss", "AE8 MAX", 60, days={106, 197})
        self.assertEqual(compute.call_args.args[4], points[1:])
        self.assertEqual(result[0][1:], (3., 2, 0, 0., 2))

    def test_belt_plot_does_not_bridge_zeros_or_missing_values(self):
        self.assertEqual(list(belt_plots.positive_runs(
            [(1, 3), (2, 4), (3, 0), (4, 5), (5, None), (6, 7)])),
            [[(1, 3), (2, 4)], [(4, 5)], [(6, 7)]])

    def test_sep_fit_clips_each_species_and_keeps_directional_units(self):
        measurements = io.StringIO(
            "October 28 2003\nZ E Fluence\n1 1 3\n1 3 3\n"
            "2 2 3\n2 3 3\n8 1 3\n8 2 3\n")
        fit = io.StringIO("October 28 2003\nE\tHfit\t\tHeFit\t\tOFIT\n"
                          "1\t11\t22\t33\n2\t11\t22\t33\n3\t11\t22\t\n4\n")
        rows = list(sep_spectra.spectrum(fit, sep_spectra.measured_limits(measurements)))
        self.assertEqual(rows, [(1, 1, 11, 8), (8, 1, 33, 24), (1, 2, 11, 8),
                                (2, 2, 22, 16), (8, 2, 33, 24), (1, 3, 11, 8), (2, 3, 22, 16)])

    def test_sep_directional_cutoff_and_earth_shadow(self):
        self.assertEqual(sep_cutoff.cutoff(64, 1, 1, 0), 16)
        self.assertGreater(sep_cutoff.cutoff(64, 1, 1, 1),
                           sep_cutoff.cutoff(64, 1, 1, -1))
        self.assertGreater(sep_cutoff.rigidity(8, 7, 20), sep_cutoff.rigidity(8, 8, 20))
        with patch.object(sep_cutoff, "points", return_value=[(1, 0, (2, 0, 0))]):
            grid = sep_cutoff.cutoff_samples("geo", sep_spectra.EVENT_SECONDS, 4)
            below, above = sep_cutoff.transmission(grid, [-1, 1000])
            plane = sep_cutoff.cutoff_samples("geo", sep_spectra.EVENT_SECONDS, 4, projected=True)
            self.assertAlmostEqual(sep_cutoff.transmission(plane, [1000])[0], 1)
        self.assertEqual(below, 0)
        self.assertAlmostEqual(above, (1 + 3**.5 / 2) / 2)

    def test_sep_let_integrates_both_sides_of_stopping_peak(self):
        self.assertEqual(sep_let.integral([(1, 2), (3, 6)], [(1, 1), (2, 3), (3, 1)],
                                          [1, 2, 3, 4]), [8, 4, 0, 0])
        with self.assertRaisesRegex(ValueError, "outside tabulation"):
            sep_let.integral([(1, 2), (4, 6)], [(1, 1), (2, 3), (3, 1)], [1])

    def test_sep_let_accepts_mean_charge(self):
        source = [{"orbit": "geo", "Z": z, "charge": q, "energy_MeV_per_nucleon": e,
                   "mean_flux_per_cm2_day_MeV_per_nucleon": 1}
                  for z, q in ((1, 1), (2, 2), (8, "6.8")) for e in (1, 2)]
        stopping = {z: [(1, 2), (2, 2)] for z in (1, 2, 8)}
        self.assertEqual(list(sep_let.spectra(source, stopping, [2])),
                         [("geo", 2, 1, 1, 1, 3)])

    def test_sep_zero_shielding_matches_unshielded_let_integral(self):
        incident = {z: [(1., 2.), (3., 6.)] for z in sep_cutoff.MASS}
        source = [{"Z": z, "energy_MeV_per_nucleon": e,
                   "mean_flux_per_cm2_sr_day_MeV_per_nucleon": j}
                  for z, points in incident.items() for e, j in points]
        stopping = {z: [(1., 1.), (1.2, 3.), (3., 1.)] for z in incident}
        samples = [(0., .25, .25), (.1, .75, .75)]
        with patch.object(sep_cutoff, "ORBITS", {"geo": None}), \
                patch.object(sep_cutoff, "directions", return_value=samples), \
                patch.object(sep_shielding, "directions", return_value=samples), \
                patch.object(sep_shielding, "THICKNESSES", (0.,)):
            projected = [dict(zip(("orbit", "Z", "charge", "energy_MeV_per_nucleon",
                                   "transmission", "mean_flux_per_cm2_day_MeV_per_nucleon"), row))
                         for row in sep_cutoff.spectra(source, 60, 2, 6.8, 0., projected=True)
                         if row[0] == "geo"]
            thresholds = [2.75]
            expected = list(sep_let.spectra(projected, stopping, thresholds))
            flux = "mean_flux_per_cm2_day_MeV_per_nucleon"
            expected_total = sum(row[flux] for row in projected)  # 2 MeV-wide trapezoids
            self.assertGreater(expected[0][-1], 0.)
            for subdivisions in (1, 4):
                actual = list(sep_shielding.spectra(incident, {}, stopping, "geo", 60, 2,
                                                    6.8, thresholds, subdivisions))
                self.assertEqual([row[:-1] for row in actual],
                                 [(o, 0., let, total, 0., h, he, ox)
                                  for o, let, h, he, ox, total in expected])
                self.assertAlmostEqual(actual[0][-1], expected_total)

    def test_sep_shielding_conserves_projected_input_and_keeps_let_migration(self):
        incident = {z: [(8., float(z == 1)), (10., float(z == 1))] for z in sep_cutoff.MASS}
        stopping = {z: [(1., 3.), (8., 1.), (10., .5)] for z in incident}
        slabs = {z: al_slab.Slab([(0., 4., .1), (160., 4., .1)]) for z in incident}
        cutoff = sep_cutoff.rigidity(1, 1, 8.1)
        with patch.object(sep_shielding, "directions", return_value=[(cutoff, .5, 1.)]):
            for subdivisions in (1, 4):
                rows = list(sep_shielding.spectra(incident, slabs, stopping, "geo", 60, 1,
                                                  6.8, [.001, 1.1], subdivisions))
                low, high = rows[::2], rows[1::2]
                incident_total = math.pi
                self.assertAlmostEqual(low[0][-1], incident_total)
                self.assertAlmostEqual(low[1][-1], incident_total * math.exp(-.054))
                self.assertEqual([row[-1] for row in low], [row[-1] for row in high])
                self.assertEqual([row[-1] for row in low], sorted((row[-1] for row in low), reverse=True))
                self.assertEqual(high[0][3], 0.)
                self.assertGreater(high[1][3], 0.)

    def test_transmitted_primary_total_counts_exits_below_si_table(self):
        slab = al_slab.Slab([(0., 4., 0.), (10., 4., 0.)])
        curve, _, unresolved, surviving = shielded_let.transport_let(
            [(4., (2.,))], 1., slab, 1., [(2., 3.), (10., .5)], [.001])
        self.assertEqual((curve, unresolved, surviving), ([0.], 2., 2.))

    def test_al_slab_range_and_attenuation(self):
        rows = [{"energy_MeV": e, "electronic_MeV_cm2_g": 3,
                 "nuclear_MeV_cm2_g": 1, "inelastic_cm2_g": .5}
                for e in (0, 8, 16)]
        slab = al_slab.Slab.from_stopping_rows(rows, hadronic=True)
        self.assertEqual(slab.transmit(8, 0, .5), (8, 1))
        energy, survival = slab.transmit(8, 2.54, .5)
        path = .254 * 2.70 / .5
        self.assertAlmostEqual(energy, 8 - path * 4)
        self.assertAlmostEqual(survival, math.exp(-path * .5))
        self.assertEqual(slab.transmit(8, 10, 1), (0., 0.))
        with self.assertRaisesRegex(ValueError, "Outside slab tabulation"):
            slab.transmit(17, 1, 1)
        with self.assertRaisesRegex(ValueError, "Expected energy from zero"):
            al_slab.Slab([(1, 4, .5), (8, 4, .5)]).transmit(8, 10, 1)

    def test_bragg_plot_uses_bin_centers_without_extrapolation(self):
        rows = [{"mode": "base", "bin_mid_mm": mid, "bin_width_mm": "1",
                 "events": "2", "sum_MeV": total, "sum_sq_MeV2": squared}
                for mid, total, squared in [("0.5", "2", "2"), ("1.5", "4", "8")]]
        case = {"particle": "proton", "material": "Al", "energy_MeV": "10"}
        with patch.object(plots, "read_csv", return_value=rows):
            self.assertEqual(plots.rows_to_lines(MODULE.parent, [case], "bragg"),
                             [[(0.5, 1.0), (1.5, 2.0)]])

    def test_irene_relative_data_requires_annual_means_and_keeps_invalid_cells_blank(self):
        source = [{
            "batch": "annual-geo" if orbit == "geo" else "annual-leo",
            "orbit": orbit, "model": model, "geometry": "spherical2pi", "detector": "Si",
            "brems": "1", "stat": "mean", "mjd_start": "59945", "mjd_end": "60310",
            **{f"rad_at_{z:g}_mm_Al": str(42 / z) for z in legacy_dose.DEPTHS},
        } for model in dose_plots.MODELS for orbit in dose_plots.ORBITS]
        source[0]["rad_at_10_mm_Al"] = ""
        result = list(dose_plots.annual_ratios(source))
        self.assertEqual(len(result), 6 * 7)
        self.assertIn(("AE9", "geo", .1, 1), result)
        self.assertIn(("AE9", "geo", 10, ""), result)
        self.assertIn(("AP9", "geo", 1, ""), result)
        self.assertIn(("AP9", "sso", 10, .01), result)
        self.assertIsNone(dose_plots.annual_dose(source, "geo", "AP9", .4, "finiteslab"))
        self.assertIsNone(dose_plots.annual_dose(source, "geo", "AP9", .4, stat="perturbed_percent95"))
        ae9, _ = dose_plots.irene_absolute_panels(source)
        self.assertEqual(ae9[1]["geo", .1], 4.2)
        source[0]["batch"] = "baseline-annual"
        with self.assertRaises(ValueError):
            list(dose_plots.annual_ratios(source))

    def test_absolute_panels_use_separate_components_and_require_time_step_agreement(self):
        rows = [{
            "orbit": orbit, "depth_mm_Al": str(z), "total_Gy_Si": "6",
            "electron_Gy_Si": "1", "bremsstrahlung_Gy_Si": "2", "trapped_proton_Gy_Si": "3",
        } for orbit in dose_plots.ORBITS for z in legacy_dose.DEPTHS]
        panels = list(dose_plots.absolute_panels(rows, rows))
        self.assertEqual([data["geo", 1] for _, data in panels], [6, 1, 2, 3])
        repeat = [dict(row) for row in rows]
        next(row for row in repeat if row["orbit"] == "iss" and float(row["depth_mm_Al"]) == 3
             )["total_Gy_Si"] = "5"
        with self.assertRaisesRegex(ValueError, "Time-step sensitivity"):
            list(dose_plots.absolute_panels(rows, repeat))


if __name__ == "__main__":
    unittest.main()
