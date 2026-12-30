#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};

pub const MAX_CASES: usize = 32;
pub const LET_TO_GY: f64 = 1.602176634e-7;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Material {
    Si,
    SiO2,
    Al,
}

impl Material {
    pub fn label(self) -> &'static str {
        match self {
            Self::Si => "Si",
            Self::SiO2 => "SiO₂",
            Self::Al => "Al",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    #[default]
    Gy,
    Rad,
    Krad,
}

impl Unit {
    pub fn label(self) -> &'static str {
        match self {
            Self::Gy => "Gy",
            Self::Rad => "rad",
            Self::Krad => "krad",
        }
    }

    fn gy(self) -> f64 {
        match self {
            Self::Gy => 1.0,
            Self::Rad => 0.01,
            Self::Krad => 10.0,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum Condition {
    Dose {
        material: Material,
        value: f64,
        from: Unit,
        to: Unit,
    },
    ArealDensity {
        density_g_cm3: f64,
        thickness_mm: Option<f64>,
        areal_g_cm2: Option<f64>,
    },
    IonizingEstimate {
        material: Material,
        let_mev_cm2_mg: f64,
        fluence_cm2: f64,
    },
    Margin {
        material: Material,
        shielding_mm: Option<f64>,
        #[serde(alias = "design_gy")]
        design_dose: f64,
        #[serde(default)]
        design_unit: Unit,
        rdm: f64,
        eldrs_factor: f64,
        lot_factor: f64,
        #[serde(alias = "tested_gy")]
        tested_dose: Option<f64>,
        #[serde(default)]
        tested_unit: Unit,
        tested_material: Option<Material>,
        #[serde(default)]
        output_unit: Unit,
    },
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum ResultRow {
    Dose {
        material: Material,
        value: f64,
        unit: Unit,
    },
    ArealDensity {
        thickness_mm: f64,
        areal_g_cm2: f64,
    },
    IonizingEstimate {
        material: Material,
        gy: f64,
        rad: f64,
    },
    Margin {
        material: Material,
        shielding_mm: Option<f64>,
        required_gy: f64,
        tested_gy: Option<f64>,
        achieved_rdm: Option<f64>,
        margin_gy: Option<f64>,
        unit: Unit,
        required_dose: f64,
        tested_dose: Option<f64>,
        margin_dose: Option<f64>,
        meets_level: Option<bool>,
    },
}

fn quantity(value: f64) -> bool {
    value == 0.0 || (value > 0.0 && value.is_normal())
}

fn nonnegative(value: f64, name: &'static str) -> Result<f64, &'static str> {
    if !quantity(value) {
        return Err(name);
    }
    Ok(if value == 0.0 { 0.0 } else { value })
}

fn positive(value: f64, name: &'static str) -> Result<f64, &'static str> {
    if !quantity(value) || value == 0.0 {
        return Err(name);
    }
    Ok(value)
}

fn product(a: f64, b: f64) -> Result<f64, &'static str> {
    if a == 0.0 || b == 0.0 {
        return Ok(0.0);
    }
    positive(a * b, "積が計算範囲外です。")
}

fn ratio(a: f64, b: f64) -> Result<f64, &'static str> {
    if a == 0.0 {
        return Ok(0.0);
    }
    positive(a / b, "商が計算範囲外です。")
}

pub fn evaluate(condition: Condition) -> Result<ResultRow, &'static str> {
    match condition {
        Condition::Dose {
            material,
            value,
            from,
            to,
        } => Ok(ResultRow::Dose {
            material,
            value: product(
                nonnegative(value, "線量は有限の非負値を入力してください。")?,
                from.gy() / to.gy(),
            )?,
            unit: to,
        }),
        Condition::ArealDensity {
            density_g_cm3,
            thickness_mm,
            areal_g_cm2,
        } => {
            let per_mm = ratio(
                positive(density_g_cm3, "密度は有限の正値を入力してください。")?,
                10.0,
            )?;
            let (thickness_mm, areal_g_cm2) = match (thickness_mm, areal_g_cm2) {
                (Some(mm), None) => {
                    let mm = nonnegative(mm, "厚さは有限の非負値を入力してください。")?;
                    (mm, product(mm, per_mm)?)
                }
                (None, Some(areal)) => {
                    let areal = nonnegative(areal, "面密度は有限の非負値を入力してください。")?;
                    (ratio(areal, per_mm)?, areal)
                }
                _ => return Err("厚さと面密度は片方だけを入力してください。"),
            };
            Ok(ResultRow::ArealDensity {
                thickness_mm,
                areal_g_cm2,
            })
        }
        Condition::IonizingEstimate {
            material,
            let_mev_cm2_mg,
            fluence_cm2,
        } => {
            let let_value = nonnegative(let_mev_cm2_mg, "LET は有限の非負値を入力してください。")?;
            let fluence = nonnegative(fluence_cm2, "フルエンスは有限の非負値を入力してください。")?;
            let gy = product(
                product(let_value.max(fluence), LET_TO_GY)?,
                let_value.min(fluence),
            )?;
            Ok(ResultRow::IonizingEstimate {
                material,
                gy,
                rad: product(gy, 100.0)?,
            })
        }
        Condition::Margin {
            material,
            shielding_mm,
            design_dose,
            design_unit,
            rdm,
            eldrs_factor,
            lot_factor,
            tested_dose,
            tested_unit,
            tested_material,
            output_unit,
        } => {
            let shielding_mm = shielding_mm
                .map(|v| nonnegative(v, "遮蔽厚は有限の非負値を入力してください。"))
                .transpose()?;
            let design = product(
                positive(design_dose, "予測線量は有限の正値を入力してください。")?,
                design_unit.gy(),
            )?;
            if [rdm, eldrs_factor, lot_factor]
                .into_iter()
                .any(|v| !v.is_finite() || v < 1.0)
            {
                return Err("RDM・ELDRS・ロット係数は1以上の有限値を入力してください。");
            }
            let tested_gy = match (tested_dose, tested_material) {
                (None, None) => None,
                (Some(v), Some(test_material)) if test_material == material => Some(product(
                    nonnegative(v, "試験線量は有限の非負値を入力してください。")?,
                    tested_unit.gy(),
                )?),
                _ => return Err("試験線量と材料をそろえ、予測と同じ材料で指定してください。"),
            };
            let adjusted = product(product(design, eldrs_factor)?, lot_factor)?;
            let required_gy = product(adjusted, rdm)?;
            let achieved_rdm = tested_gy.map(|test| ratio(test, design)).transpose()?;
            let margin_gy = tested_gy.map(|test| test - required_gy);
            if margin_gy.is_some_and(|v| v != 0.0 && !v.is_normal()) {
                return Err("線量差が計算範囲外です。");
            }
            let in_output_unit = |v: f64| ratio(v.abs(), output_unit.gy()).map(|n| n.copysign(v));
            Ok(ResultRow::Margin {
                material,
                shielding_mm,
                required_gy,
                tested_gy,
                achieved_rdm,
                margin_gy,
                unit: output_unit,
                required_dose: in_output_unit(required_gy)?,
                tested_dose: tested_gy.map(in_output_unit).transpose()?,
                margin_dose: margin_gy.map(in_output_unit).transpose()?,
                meets_level: tested_gy.map(|test| {
                    test >= required_gy || test.to_bits().abs_diff(required_gy.to_bits()) <= 8
                }),
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn margin(tested_gy: Option<f64>, tested_material: Option<Material>) -> Condition {
        Condition::Margin {
            material: Material::Si,
            shielding_mm: Some(2.0),
            design_dose: 40.0,
            design_unit: Unit::Gy,
            rdm: 1.5,
            eldrs_factor: 2.0,
            lot_factor: 1.25,
            tested_dose: tested_gy,
            tested_unit: Unit::Gy,
            tested_material,
            output_unit: Unit::Gy,
        }
    }

    #[test]
    fn unit_and_density_examples() {
        let row = evaluate(Condition::Dose {
            material: Material::SiO2,
            value: 1.0,
            from: Unit::Krad,
            to: Unit::Gy,
        });
        assert!(matches!(
            row,
            Ok(ResultRow::Dose {
                material: Material::SiO2,
                value: 10.0,
                ..
            })
        ));
        for (thickness_mm, areal_g_cm2) in [(Some(1.0), None), (None, Some(0.27))] {
            assert!(matches!(
                evaluate(Condition::ArealDensity {
                    density_g_cm3: 2.7,
                    thickness_mm,
                    areal_g_cm2
                }),
                Ok(ResultRow::ArealDensity {
                    thickness_mm: 1.0,
                    areal_g_cm2: 0.27
                })
            ));
        }
        assert!(
            evaluate(Condition::ArealDensity {
                density_g_cm3: 0.0,
                thickness_mm: None,
                areal_g_cm2: Some(1.0)
            })
            .is_err()
        );
    }

    #[test]
    fn let_scaling_and_invalid_inputs() {
        for (fluence_cm2, expected) in [(1e7, 16.02176634), (0.0, 0.0)] {
            let row = evaluate(Condition::IonizingEstimate {
                material: Material::Si,
                let_mev_cm2_mg: 10.0,
                fluence_cm2,
            })
            .unwrap();
            let ResultRow::IonizingEstimate { gy, rad, .. } = row else {
                panic!()
            };
            assert!((gy - expected).abs() < 1e-13);
            assert!((rad - expected * 100.0).abs() < 1e-11);
        }
        for fluence_cm2 in [f64::NAN, f64::INFINITY, -1.0, f64::MIN_POSITIVE] {
            assert!(
                evaluate(Condition::IonizingEstimate {
                    material: Material::Si,
                    let_mev_cm2_mg: 0.1,
                    fluence_cm2
                })
                .is_err()
            );
        }
        assert!(
            evaluate(Condition::IonizingEstimate {
                material: Material::Si,
                let_mev_cm2_mg: f64::MAX,
                fluence_cm2: f64::MAX
            })
            .is_err()
        );
    }

    #[test]
    fn margin_comparison_allows_rounding_at_the_required_level() {
        for (tested, expected) in [(165.0, true), (165.0 - 1e-10, false)] {
            let result = evaluate(Condition::Margin {
                material: Material::Si,
                shielding_mm: None,
                design_dose: 100.0,
                design_unit: Unit::Gy,
                rdm: 1.5,
                eldrs_factor: 1.1,
                lot_factor: 1.0,
                tested_dose: Some(tested),
                tested_unit: Unit::Gy,
                tested_material: Some(Material::Si),
                output_unit: Unit::Gy,
            })
            .unwrap();
            let ResultRow::Margin {
                required_gy,
                meets_level,
                ..
            } = result
            else {
                panic!()
            };
            assert!(required_gy > 165.0);
            assert_eq!(meets_level, Some(expected));
        }
    }

    #[test]
    fn margin_converts_mixed_units_without_changing_material() {
        let result = evaluate(Condition::Margin {
            material: Material::Al,
            shielding_mm: None,
            design_dose: 4.0,
            design_unit: Unit::Krad,
            rdm: 1.5,
            eldrs_factor: 1.0,
            lot_factor: 1.0,
            tested_dose: Some(5000.0),
            tested_unit: Unit::Rad,
            tested_material: Some(Material::Al),
            output_unit: Unit::Krad,
        });
        assert!(matches!(
            result,
            Ok(ResultRow::Margin {
                material: Material::Al,
                required_gy: 60.0,
                required_dose: 6.0,
                tested_dose: Some(5.0),
                margin_dose: Some(-1.0),
                meets_level: Some(false),
                unit: Unit::Krad,
                ..
            })
        ));
    }

    #[test]
    fn margin_comparison_requires_same_material() {
        assert!(matches!(
            evaluate(margin(Some(150.0), Some(Material::Si))),
            Ok(ResultRow::Margin {
                required_gy: 150.0,
                achieved_rdm: Some(3.75),
                margin_gy: Some(0.0),
                meets_level: Some(true),
                ..
            })
        ));
        assert!(matches!(
            evaluate(margin(Some(0.0), Some(Material::Si))),
            Ok(ResultRow::Margin {
                meets_level: Some(false),
                ..
            })
        ));
        assert!(matches!(
            evaluate(margin(None, None)),
            Ok(ResultRow::Margin {
                meets_level: None,
                ..
            })
        ));
        assert!(evaluate(margin(Some(200.0), Some(Material::SiO2))).is_err());
    }
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn material_mismatch_and_zero_density_fail() {
        let tested_gy: f64 = kani::any();
        assert!(
            evaluate(Condition::Margin {
                material: Material::Si,
                shielding_mm: None,
                design_dose: 40.0,
                design_unit: Unit::Gy,
                rdm: 2.0,
                eldrs_factor: 1.0,
                lot_factor: 1.0,
                tested_dose: Some(tested_gy),
                tested_unit: Unit::Gy,
                tested_material: Some(Material::SiO2),
                output_unit: Unit::Gy,
            })
            .is_err()
        );
        assert!(
            evaluate(Condition::ArealDensity {
                density_g_cm3: 0.0,
                thickness_mm: None,
                areal_g_cm2: Some(tested_gy),
            })
            .is_err()
        );
    }

    #[kani::proof]
    fn margin_monotone_in_rdm_on_integer_grid() {
        let a: u8 = kani::any();
        let b: u8 = kani::any();
        kani::assume(1 <= a && a <= b);
        let required = |rdm| match evaluate(Condition::Margin {
            material: Material::Si,
            shielding_mm: None,
            design_dose: 2.0,
            design_unit: Unit::Gy,
            rdm,
            eldrs_factor: 1.0,
            lot_factor: 1.0,
            tested_dose: None,
            tested_unit: Unit::Gy,
            tested_material: None,
            output_unit: Unit::Gy,
        }) {
            Ok(ResultRow::Margin { required_gy, .. }) => required_gy,
            _ => panic!(),
        };
        let low = required(f64::from(a));
        let high = required(f64::from(b));
        assert!(low.is_finite() && low >= 0.0 && low <= high && high.is_finite());
    }
}
