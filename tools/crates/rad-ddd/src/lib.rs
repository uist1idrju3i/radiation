#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};

pub const MAX_BINS: usize = 64;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Material {
    Si,
    GaAs,
    InGaP,
    Ge,
    SiO2,
    Al,
}

impl Material {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Si => "si",
            Self::GaAs => "ga_as",
            Self::InGaP => "in_ga_p",
            Self::Ge => "ge",
            Self::SiO2 => "si_o2",
            Self::Al => "al",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Si => "Si",
            Self::GaAs => "GaAs",
            Self::InGaP => "InGaP",
            Self::Ge => "Ge",
            Self::SiO2 => "SiO₂",
            Self::Al => "Al",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Particle {
    Electron,
    Neutron,
    Proton,
}

impl Particle {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Electron => "electron",
            Self::Neutron => "neutron",
            Self::Proton => "proton",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Electron => "電子",
            Self::Neutron => "中性子",
            Self::Proton => "陽子",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Reference {
    pub material: Material,
    pub particle: Particle,
    pub energy_mev: f64,
    pub niel_mev_cm2_g: f64,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Bin {
    pub particle: Particle,
    pub energy_mev: f64,
    pub fluence_cm2: f64,
    pub niel_mev_cm2_g: f64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Input {
    pub material: Material,
    pub reference: Reference,
    pub bins: Vec<Bin>,
}

#[derive(Debug, Serialize)]
pub struct Row {
    pub bin: Bin,
    pub ddd_mev_g: f64,
    pub relative_damage: f64,
    pub equivalent_fluence_cm2: f64,
    pub cumulative_equivalent_fluence_cm2: f64,
}

#[derive(Debug, Serialize)]
pub struct ResultSet {
    pub rows: Vec<Row>,
    pub ddd_mev_g: f64,
    pub equivalent_fluence_cm2: f64,
}

fn nonnegative(value: f64) -> bool {
    value == 0.0 || value.is_normal() && value > 0.0
}

fn positive(value: f64) -> bool {
    value.is_normal() && value > 0.0
}

fn check_reference(material: Material, reference: Reference) -> Result<(), &'static str> {
    if reference.material != material {
        return Err("参照 NIEL と入力の対象材料をそろえてください。");
    }
    if !positive(reference.energy_mev) || !positive(reference.niel_mev_cm2_g) {
        return Err("参照エネルギーと参照 NIEL は計算範囲内の正値を入力してください。");
    }
    Ok(())
}

fn scaled(value: f64, factor: f64, result: f64) -> Result<f64, &'static str> {
    if value == 0.0 || factor == 0.0 {
        return Ok(0.0);
    }
    if positive(result) {
        Ok(result)
    } else {
        Err("正値の積または商が計算範囲外です。")
    }
}

fn terms(bin: Bin, reference_niel: f64) -> Result<(f64, f64), &'static str> {
    if !positive(bin.energy_mev)
        || !nonnegative(bin.fluence_cm2)
        || !nonnegative(bin.niel_mev_cm2_g)
    {
        return Err("エネルギーは正値、フルエンスと NIEL は非負値を入力してください。");
    }
    Ok((
        scaled(
            bin.niel_mev_cm2_g,
            bin.fluence_cm2,
            bin.niel_mev_cm2_g * bin.fluence_cm2,
        )?,
        scaled(
            bin.niel_mev_cm2_g,
            reference_niel,
            bin.niel_mev_cm2_g / reference_niel,
        )?,
    ))
}

#[derive(Default)]
struct Sum {
    sum: f64,
    correction: f64,
}

impl Sum {
    fn add(&mut self, value: f64) -> Result<f64, &'static str> {
        let next = self.sum + value;
        let (larger, smaller) = if self.sum >= value {
            (self.sum, value)
        } else {
            (value, self.sum)
        };
        self.correction += (larger - next) + smaller;
        self.sum = next;
        let total = next + self.correction;
        if nonnegative(total) {
            Ok(total)
        } else {
            Err("DDD の積算値が計算範囲外です。")
        }
    }
}

pub fn evaluate(input: &Input) -> Result<ResultSet, String> {
    check_reference(input.material, input.reference)?;
    if !(1..=MAX_BINS).contains(&input.bins.len()) {
        return Err(format!("ビンは 1～{MAX_BINS} 件で入力してください。"));
    }
    let reference_niel = input.reference.niel_mev_cm2_g;
    let equivalent = |dose| scaled(dose, reference_niel, dose / reference_niel);
    let mut last_energy = [0.0; 3];
    let mut sum = Sum::default();
    let mut ddd_mev_g = 0.0;
    let mut rows = Vec::with_capacity(input.bins.len());
    for (i, &bin) in input.bins.iter().enumerate() {
        let row_error = |message| format!("ビン {}：{message}", i + 1);
        let (ddd, relative_damage) = terms(bin, reference_niel).map_err(row_error)?;
        let previous = &mut last_energy[bin.particle as usize];
        if bin.energy_mev <= *previous {
            return Err(row_error(
                "同じ粒子のエネルギーは重複のない昇順にしてください。",
            ));
        }
        *previous = bin.energy_mev;
        ddd_mev_g = sum.add(ddd).map_err(row_error)?;
        rows.push(Row {
            bin,
            ddd_mev_g: ddd,
            relative_damage,
            equivalent_fluence_cm2: equivalent(ddd).map_err(row_error)?,
            cumulative_equivalent_fluence_cm2: equivalent(ddd_mev_g).map_err(row_error)?,
        });
    }
    Ok(ResultSet {
        rows,
        ddd_mev_g,
        equivalent_fluence_cm2: equivalent(ddd_mev_g)?,
    })
}

#[cfg(any(test, kani))]
fn reference(niel_mev_cm2_g: f64) -> Reference {
    Reference {
        material: Material::Si,
        particle: Particle::Electron,
        energy_mev: 1.0,
        niel_mev_cm2_g,
    }
}

#[cfg(any(test, kani))]
fn bin(energy_mev: f64, fluence_cm2: f64, niel_mev_cm2_g: f64) -> Bin {
    Bin {
        particle: Particle::Proton,
        energy_mev,
        fluence_cm2,
        niel_mev_cm2_g,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn example_and_compensated_sum() {
        let mut input = Input {
            material: Material::Si,
            reference: reference(0.002),
            bins: vec![bin(10.0, 1e8, 0.005)],
        };
        let result = evaluate(&input).unwrap();
        assert_eq!(result.ddd_mev_g, 5e5);
        assert_eq!(result.equivalent_fluence_cm2, 2.5e8);
        assert_eq!(result.rows[0].relative_damage, 2.5);
        input.reference = reference(1.0);
        input.bins = vec![bin(1.0, 1e16, 1.0), bin(2.0, 1.0, 1.0), bin(3.0, 1.0, 1.0)];
        assert_eq!(evaluate(&input).unwrap().ddd_mev_g, 1e16 + 2.0);
        input.bins = vec![bin(1.0, 0.0, 1.0), bin(2.0, 5.0, 0.0)];
        assert_eq!(evaluate(&input).unwrap().equivalent_fluence_cm2, 0.0);
    }

    #[test]
    fn rejects_empty_bad_reference_bins_and_overflow() {
        let mut input = Input {
            material: Material::Si,
            reference: reference(1.0),
            bins: vec![],
        };
        assert!(evaluate(&input).is_err());
        for bad in [f64::NAN, f64::INFINITY, -1.0, 0.0] {
            assert!(check_reference(Material::Si, reference(bad)).is_err());
        }
        assert!(check_reference(Material::GaAs, input.reference).is_err());
        for bad in [f64::NAN, f64::INFINITY, -1.0] {
            assert!(terms(bin(1.0, bad, 1.0), 1.0).is_err());
        }
        input.bins = vec![bin(1.0, 1.0, 1.0); 2];
        assert!(evaluate(&input).is_err());
        input.bins[1].particle = Particle::Electron;
        assert!(evaluate(&input).is_ok());
        input.bins = vec![bin(1.0, f64::MAX, 2.0)];
        assert!(evaluate(&input).is_err());
        input.bins = vec![bin(1.0, f64::MAX, 1.0), bin(2.0, f64::MAX, 1.0)];
        assert!(evaluate(&input).is_err());
    }
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn reference_contract() {
        let niel: f64 = kani::any();
        assert!(check_reference(Material::Al, reference(niel)).is_err());
        assert_eq!(
            check_reference(Material::Si, reference(niel)).is_ok(),
            niel > 0.0 && niel.is_normal()
        );
    }

    #[kani::proof]
    fn increasing_fluence_increases_finite_damage() {
        let fluence: u8 = kani::any();
        let f = f64::from(fluence);
        let (dose, relative) = terms(bin(1.0, f, 0.25), 0.5).unwrap();
        let (larger, _) = terms(bin(1.0, 2.0 * f, 0.25), 0.5).unwrap();
        let eq = scaled(dose, 0.5, dose / 0.5).unwrap();
        assert!(eq.is_finite() && eq >= 0.0 && relative == 0.5);
        assert!(larger.is_finite() && larger >= dose && larger == 2.0 * dose);
    }
}
