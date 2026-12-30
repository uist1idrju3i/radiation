#![forbid(unsafe_code)]

use rad_units::{
    AngleDeg, ConfidenceLevel, CrossSectionCm2, EnergyMeV, Error, FluenceCm2, LetMevCm2Mg,
    Observation,
};

pub mod weibull;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Interval {
    pub lower: f64,
    pub upper: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Estimate {
    Unobserved,
    Measured(CrossSectionCm2),
    ZeroEvents {
        upper_limit: CrossSectionCm2,
        confidence: ConfidenceLevel,
        numeric_interval: Option<Interval>,
    },
}

#[derive(Clone, Copy, Debug)]
pub struct Condition {
    pub energy: EnergyMeV,
    pub fluence: FluenceCm2,
    pub observation: Observation,
}

#[derive(Clone, Copy, Debug)]
pub struct Row {
    pub condition: Condition,
    pub estimate: Estimate,
}

pub fn evaluate(
    observation: Observation,
    fluence: FluenceCm2,
    confidence: ConfidenceLevel,
) -> Result<Estimate, Error> {
    match observation {
        Observation::Unobserved => Ok(Estimate::Unobserved),
        Observation::Observed(0) => {
            let (numerator, bracket) = match confidence.get() {
                // These enclosures are for the exact nominal decimal confidence levels.
                0.50 => (
                    0x3fe6_2e42_fefa_39ef,
                    [0x3fe6_2e42_fefa_39ef, 0x3fe6_2e42_fefa_39f0],
                ),
                0.90 => (
                    0x4002_6bb1_bbb5_5516,
                    [0x4002_6bb1_bbb5_5515, 0x4002_6bb1_bbb5_5516],
                ),
                0.95 => (
                    0x4007_f742_7b73_e391,
                    [0x4007_f742_7b73_e391, 0x4007_f742_7b73_e392],
                ),
                0.99 => (
                    0x4012_6bb1_bbb5_5516,
                    [0x4012_6bb1_bbb5_5515, 0x4012_6bb1_bbb5_5516],
                ),
                level => {
                    return Ok(Estimate::ZeroEvents {
                        upper_limit: divide(-(-level).ln_1p(), fluence)?,
                        confidence,
                        numeric_interval: None,
                    });
                }
            };

            let upper_limit = divide(f64::from_bits(numerator), fluence)?;
            let lower = (f64::from_bits(bracket[0]) / fluence.get())
                .next_down()
                .max(0.0);
            let upper = (f64::from_bits(bracket[1]) / fluence.get()).next_up();
            if !upper.is_finite() {
                return Err(Error::Unrepresentable("upper_limit_numeric_interval"));
            }
            Ok(Estimate::ZeroEvents {
                upper_limit,
                confidence,
                numeric_interval: Some(Interval { lower, upper }),
            })
        }
        Observation::Observed(count) => Ok(Estimate::Measured(divide(count as f64, fluence)?)),
    }
}

fn divide(numerator: f64, fluence: FluenceCm2) -> Result<CrossSectionCm2, Error> {
    let result = numerator / fluence.get();
    if !result.is_finite() || result == 0.0 {
        return Err(Error::Unrepresentable("cross_section_cm2"));
    }
    CrossSectionCm2::new(result)
}

pub fn sweep(conditions: &[Condition], confidence: ConfidenceLevel) -> Result<Vec<Row>, Error> {
    conditions
        .iter()
        .map(|&condition| {
            Ok(Row {
                estimate: evaluate(condition.observation, condition.fluence, confidence)?,
                condition,
            })
        })
        .collect()
}

pub fn tilt(
    angle: AngleDeg,
    let_si: LetMevCm2Mg,
    beam: FluenceCm2,
) -> Result<(LetMevCm2Mg, FluenceCm2), Error> {
    Ok((angle.effective_let(let_si)?, angle.projected_fluence(beam)?))
}

pub mod fluence;
#[cfg(kani)]
mod proofs;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distinguishes_observed_and_unobserved() {
        let f = FluenceCm2::new(1e7).unwrap();
        let c = ConfidenceLevel::new(0.95).unwrap();
        assert_eq!(
            evaluate(Observation::Unobserved, f, c).unwrap(),
            Estimate::Unobserved
        );
        assert_eq!(
            evaluate(Observation::Observed(2), f, c).unwrap(),
            Estimate::Measured(CrossSectionCm2::new(2e-7).unwrap())
        );
        let Estimate::ZeroEvents {
            upper_limit,
            numeric_interval: Some(bounds),
            ..
        } = evaluate(Observation::Observed(0), f, c).unwrap()
        else {
            panic!("expected bounded upper limit");
        };
        assert!((upper_limit.get() - 2.995_732_273_553_991e-7).abs() < 1e-22);
        assert!((bounds.lower..=bounds.upper).contains(&upper_limit.get()));
    }

    #[test]
    fn handles_tiny_nonstandard_confidence_and_rejects_overflow() {
        let c = ConfidenceLevel::new(1e-20).unwrap();
        let f = FluenceCm2::new(1.0).unwrap();
        let Estimate::ZeroEvents {
            upper_limit,
            numeric_interval: None,
            ..
        } = evaluate(Observation::Observed(0), f, c).unwrap()
        else {
            panic!("expected approximate upper limit");
        };
        assert_eq!(upper_limit.get(), 1e-20);
        assert!(
            evaluate(
                Observation::Observed(u64::MAX),
                FluenceCm2::new(f64::MIN_POSITIVE).unwrap(),
                c
            )
            .is_err()
        );
    }

    #[test]
    fn sweep_preserves_order_and_accepts_empty_input() {
        let f = FluenceCm2::new(1e7).unwrap();
        let c = ConfidenceLevel::new(0.90).unwrap();
        assert!(sweep(&[], c).unwrap().is_empty());
        let points = [200.0, 20.0].map(|energy| Condition {
            energy: EnergyMeV::new(energy).unwrap(),
            fluence: f,
            observation: Observation::Observed(1),
        });
        let rows = sweep(&points, c).unwrap();
        assert_eq!(
            rows.iter()
                .map(|r| r.condition.energy.get())
                .collect::<Vec<_>>(),
            [200.0, 20.0]
        );
    }

    #[test]
    fn tilt_applies_opposite_factors_at_sixty_degrees() {
        let (let_eff, fluence_die) = tilt(
            AngleDeg::new(60.0).unwrap(),
            LetMevCm2Mg::new(10.0).unwrap(),
            FluenceCm2::new(1e7).unwrap(),
        )
        .unwrap();
        assert!((let_eff.get() - 20.0).abs() < 1e-14);
        assert!((fluence_die.get() - 5e6).abs() < 1e-8);
    }
}
