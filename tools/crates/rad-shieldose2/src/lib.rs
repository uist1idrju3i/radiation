#![forbid(unsafe_code)]

mod model;
mod spline;

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Detector {
    Al,
    Graphite,
    Si,
    Air,
    Bone,
    Caf2,
    Gaas,
    Lif,
    Sio2,
    Tissue,
    H2o,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Geometry {
    SemiInfiniteSlab,
    FiniteSlab,
    Spherical,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Nuclear {
    None,
    Charged,
    ChargedAndNeutrons,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DepthUnit {
    #[serde(rename = "g_cm2")]
    GCm2,
    Mm,
    Mils,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SpectrumPoint {
    pub energy_mev: f64,
    pub differential: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Input {
    pub detector: Detector,
    pub geometry: Geometry,
    pub nuclear: Nuclear,
    pub depth_unit: DepthUnit,
    pub depths: Vec<f64>,
    pub duration_s: f64,
    #[serde(default)]
    pub solar_protons: Vec<SpectrumPoint>,
    #[serde(default)]
    pub trapped_protons: Vec<SpectrumPoint>,
    #[serde(default)]
    pub electrons: Vec<SpectrumPoint>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Row {
    pub depth_g_cm2: f64,
    pub solar_protons_rad: Option<f64>,
    pub trapped_protons_rad: Option<f64>,
    pub electrons_rad: Option<f64>,
    pub bremsstrahlung_rad: Option<f64>,
    pub total_rad: Option<f64>,
}

const Z_MIN: f64 = 1e-6_f32 as f64;
const Z_MAX: f64 = 50.0;

impl DepthUnit {
    fn convert(self, value: f64) -> f64 {
        match self {
            Self::GCm2 => value,
            Self::Mm => value / (10.0 / 2.70),
            Self::Mils => value * (0.001 * 2.540005 * 2.70),
        }
    }
}

fn valid_depth(value: f64) -> bool {
    (Z_MIN..=Z_MAX).contains(&value)
}

fn valid_spectrum_point(p: &SpectrumPoint, min: f64, max: f64) -> bool {
    (min..=max).contains(&p.energy_mev) && (1e-100..=1e100).contains(&p.differential)
}

fn spectrum_valid(points: &[SpectrumPoint], min: f64, max: f64) -> bool {
    points.is_empty()
        || ((3..=301).contains(&points.len())
            && points.iter().all(|p| valid_spectrum_point(p, min, max))
            && points
                .windows(2)
                .all(|w| w[1].energy_mev / w[0].energy_mev >= 1.000001))
}

pub fn solve(input: &Input) -> Result<Vec<Row>, &'static str> {
    if !(1..=71).contains(&input.depths.len()) {
        return Err("expected 1 to 71 aluminum depths");
    }
    if !(1e-100..=1e100).contains(&input.duration_s) {
        return Err("invalid mission duration");
    }
    let depths: Vec<_> = input
        .depths
        .iter()
        .map(|&v| input.depth_unit.convert(v))
        .collect();
    if !depths.iter().copied().all(valid_depth)
        || !depths.windows(2).all(|w| w[1] / w[0] >= 1.000001)
    {
        return Err("depths must increase and be within 0.000001 to 50 g/cm² of aluminum");
    }
    for (points, min, max, error) in [
        (
            &input.solar_protons,
            0.01,
            10000.0,
            "invalid solar proton spectrum",
        ),
        (
            &input.trapped_protons,
            0.01,
            10000.0,
            "invalid trapped proton spectrum",
        ),
        (&input.electrons, 0.005, 50.0, "invalid electron spectrum"),
    ] {
        if !spectrum_valid(points, min, max) {
            return Err(error);
        }
    }
    if input.solar_protons.is_empty()
        && input.trapped_protons.is_empty()
        && input.electrons.is_empty()
    {
        return Err("at least one spectrum is required");
    }
    model::calculate(input, &depths)
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn accepts_only_finite_positive_aluminum_depths() {
        let value: f64 = kani::any();
        let unit = match kani::any::<u8>() {
            0 => DepthUnit::GCm2,
            1 => DepthUnit::Mm,
            _ => DepthUnit::Mils,
        };
        let depth = unit.convert(value);
        if valid_depth(depth) {
            assert!(depth.is_finite() && depth > 0.0 && depth <= 50.0);
        }
    }

    #[kani::proof]
    fn accepted_spectrum_points_have_finite_positive_coordinates() {
        let p = SpectrumPoint {
            energy_mev: kani::any(),
            differential: kani::any(),
        };
        let (min, max) = if kani::any() {
            (0.005, 50.0)
        } else {
            (0.01, 10000.0)
        };
        if valid_spectrum_point(&p, min, max) {
            assert!(p.energy_mev.is_finite() && p.energy_mev > 0.0);
            assert!(p.differential.is_finite() && p.differential > 0.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sphere_distinguishes_unwritten_and_explicit_results() {
        let z = [0.0, 1.0, 2.0];
        assert_eq!(model::sphere(&z, &[1.0, 0.5, 0.0]), [None, None, Some(0.0)]);
        assert_eq!(model::sphere(&z, &[0.0, 0.5, 0.0]), [Some(0.0); 3]);
        let increasing = model::sphere(&z, &[1.0, 10.0, 100.0]);
        assert!(increasing.iter().all(|v| v.is_some_and(|v| v < 0.0)));
    }

    #[test]
    fn solves_slab_and_rejects_empty_or_outside_model_bounds() {
        let mut input = Input {
            detector: Detector::Si,
            geometry: Geometry::FiniteSlab,
            nuclear: Nuclear::None,
            depth_unit: DepthUnit::GCm2,
            depths: vec![5.0, 15.0, 50.0],
            duration_s: 1.0,
            solar_protons: vec![],
            trapped_protons: vec![],
            electrons: [(0.01, 1e8), (0.1, 1e7), (0.5, 1e6), (2.0, 1e5), (10.0, 1e4)]
                .into_iter()
                .map(|(energy_mev, differential)| SpectrumPoint {
                    energy_mev,
                    differential,
                })
                .collect(),
        };
        let rows = solve(&input).unwrap();
        assert_eq!(rows[1].electrons_rad, Some(0.0));
        assert!((rows[1].bremsstrahlung_rad.unwrap() - 2.563398577699846e-6).abs() < 1e-17);
        input.depths[2] = 51.0;
        assert!(solve(&input).is_err());
        input.depths.clear();
        assert!(solve(&input).is_err());
        input.depths.push(1.0);
        input.electrons[0].energy_mev = 0.0049;
        assert!(solve(&input).is_err());
        input.electrons.clear();
        assert!(solve(&input).is_err());
    }
}
