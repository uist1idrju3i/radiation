import importlib.util
import sys
import unittest
from pathlib import Path
from unittest.mock import patch


MODULE = Path(__file__).resolve().parents[1] / "analysis" / "model-plots" / "measure.py"
SPEC = importlib.util.spec_from_file_location("model_plots_measure", MODULE)
measure = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(measure)
DOSE_SPEC = importlib.util.spec_from_file_location("legacy_dose", MODULE.with_name("legacy_dose.py"))
legacy_dose = importlib.util.module_from_spec(DOSE_SPEC)
DOSE_SPEC.loader.exec_module(legacy_dose)
with patch.object(sys, "path", [str(MODULE.parent), *sys.path]):
    import dose_plots
    import plots


class ModelPlotsTests(unittest.TestCase):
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
            "brems": "1", "stat": "mean", "mjd_end": "60310",
            **{f"rad_at_{z:g}_mm_Al": str(42 / z) for z in legacy_dose.DEPTHS},
        } for model in dose_plots.MODELS for orbit in dose_plots.ORBITS]
        source[0]["rad_at_10_mm_Al"] = ""
        result = list(dose_plots.annual_ratios(source))
        self.assertEqual(len(result), 6 * 34)
        self.assertIn(("AE9", "geo", 1, 1), result)
        self.assertIn(("AE9", "geo", 10, ""), result)
        self.assertIn(("AP9", "sso", 10, .1), result)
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
