#![forbid(unsafe_code)]

// Copyright © 2020 United States Government as represented by the Administrator
// of the National Aeronautics and Space Administration. No copyright is claimed
// in the United States under Title 17, U.S. Code. All Other Rights Reserved.

mod trara;

use serde::{Deserialize, Serialize};

const MAX_ENERGIES: usize = 64;
const MAX_L: f64 = 15.6;

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Model {
    Ae8Min,
    Ae8Max,
    Ap8Min,
    Ap8Max,
}

impl Model {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Ae8Min => "ae8_min",
            Self::Ae8Max => "ae8_max",
            Self::Ap8Min => "ap8_min",
            Self::Ap8Max => "ap8_max",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Ae8Min => "AE-8 MIN",
            Self::Ae8Max => "AE-8 MAX",
            Self::Ap8Min => "AP-8 MIN",
            Self::Ap8Max => "AP-8 MAX",
        }
    }

    fn source(self) -> &'static str {
        match self {
            Self::Ae8Min => include_str!("maps/ae8min.asc"),
            Self::Ae8Max => include_str!("maps/ae8max.asc"),
            Self::Ap8Min => include_str!("maps/ap8min.asc"),
            Self::Ap8Max => include_str!("maps/ap8max.asc"),
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Input {
    pub model: Model,
    pub l_shell: f64,
    pub b_b0: f64,
    pub energies_mev: Vec<f64>,
}

#[derive(Debug, Serialize)]
pub struct Row {
    pub energy_mev: f64,
    pub integral_cm2_s: Option<f64>,
    pub differential_cm2_s_mev: Option<f64>,
    pub upper_energy_mev: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct Spectrum {
    pub min_energy_mev: f64,
    pub max_energy_mev: f64,
    pub rows: Vec<Row>,
}

fn valid_position(l: f64, b: f64) -> bool {
    l > 0.0 && l <= MAX_L && b.is_finite() && b >= 1.0
}

fn differential(lo: f64, hi: f64, a: f64, b: f64) -> Option<f64> {
    let width = b - a;
    if width <= 0.0 || lo < hi {
        return None;
    }
    let value = (lo - hi) / width;
    value.is_finite().then_some(value)
}

pub fn evaluate(input: &Input) -> Result<Spectrum, String> {
    if !valid_position(input.l_shell, input.b_b0) {
        return Err("L は 0 より大きく 15.6 以下、B/B₀ は有限の 1 以上で入力してください。".into());
    }
    if !(1..=MAX_ENERGIES).contains(&input.energies_mev.len()) {
        return Err(format!(
            "エネルギーは1～{MAX_ENERGIES}件で入力してください。"
        ));
    }
    let map = trara::model_map(input.model).ok_or("NASA のマップを読み込めません。")?;
    let (min, max) = map.range();
    let mut energies = input.energies_mev.clone();
    if energies.iter().any(|e| !(min..=max).contains(e)) {
        return Err(format!(
            "エネルギーは {min}～{max} MeV の範囲で入力してください。"
        ));
    }
    energies.sort_by(f64::total_cmp);
    if energies.windows(2).any(|w| w[0] == w[1]) {
        return Err("同じエネルギーを重ねて入力することはできません。".into());
    }
    let logs = map.at_position(input.l_shell, input.b_b0);
    let mut rows: Vec<_> = energies
        .into_iter()
        .map(|energy_mev| Row {
            energy_mev,
            integral_cm2_s: map.log_flux(&logs, energy_mev).map(|v| 10.0_f64.powf(v)),
            differential_cm2_s_mev: None,
            upper_energy_mev: None,
        })
        .collect();
    for i in 1..rows.len() {
        let b = rows[i].energy_mev;
        let hi = rows[i].integral_cm2_s;
        let row = &mut rows[i - 1];
        row.upper_energy_mev = Some(b);
        if let (Some(lo), Some(hi)) = (row.integral_cm2_s, hi) {
            row.differential_cm2_s_mev = differential(lo, hi, row.energy_mev, b);
        }
    }
    Ok(Spectrum {
        min_energy_mev: min,
        max_energy_mev: max,
        rows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn example(model: Model) -> Input {
        Input {
            model,
            l_shell: 2.0,
            b_b0: 1.2,
            energies_mev: vec![0.5, 1.0, 2.0],
        }
    }

    #[test]
    fn maps_produce_finite_integral_and_differential_results() {
        for model in [Model::Ae8Min, Model::Ae8Max, Model::Ap8Min, Model::Ap8Max] {
            let output = evaluate(&example(model)).unwrap();
            assert!(
                output
                    .rows
                    .windows(2)
                    .all(|w| w[0].integral_cm2_s.unwrap() >= w[1].integral_cm2_s.unwrap())
            );
            assert!(output.rows[0].differential_cm2_s_mev.unwrap() > 0.0);
            assert!(output.rows[2].differential_cm2_s_mev.is_none());
        }
    }

    #[test]
    fn missing_coverage_is_not_a_physical_zero() {
        let input = Input {
            b_b0: f64::MAX,
            ..example(Model::Ap8Min)
        };
        let output = evaluate(&input).unwrap();
        assert!(
            output
                .rows
                .iter()
                .all(|row| row.integral_cm2_s.is_none() && row.differential_cm2_s_mev.is_none())
        );
    }

    #[test]
    fn empty_and_invalid_requests_are_rejected() {
        for energies_mev in [
            vec![],
            vec![0.04],
            vec![400.001],
            vec![f64::NAN],
            vec![f64::INFINITY],
            vec![1.0, 1.0],
        ] {
            assert!(
                evaluate(&Input {
                    energies_mev,
                    ..example(Model::Ap8Min)
                })
                .is_err()
            );
        }
        for (l_shell, b_b0) in [
            (0.0, 1.0),
            (1.0, 0.999),
            (15.61, 1.0),
            (1.0, f64::INFINITY),
            (f64::NAN, 1.0),
        ] {
            assert!(
                evaluate(&Input {
                    l_shell,
                    b_b0,
                    ..example(Model::Ap8Min)
                })
                .is_err()
            );
        }
    }
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn accepted_position_is_finite_and_not_below_equatorial_field() {
        let l: f64 = kani::any();
        let b: f64 = kani::any();
        if valid_position(l, b) {
            assert!(l.is_finite() && l > 0.0 && l <= MAX_L);
            assert!(b.is_finite() && b >= 1.0);
        }
    }

    #[kani::proof]
    fn ordered_integral_flux_gives_nonnegative_finite_bin_average() {
        let lo: f64 = kani::any();
        let hi: f64 = kani::any();
        kani::assume((0.0..=1.0e12).contains(&lo) && (0.0..=1.0e12).contains(&hi));
        match differential(lo, hi, 1.0, 2.0) {
            Some(value) => assert!(lo >= hi && value >= 0.0 && value.is_finite()),
            None => assert!(lo < hi),
        }
    }
}
