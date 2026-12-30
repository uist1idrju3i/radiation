#![forbid(unsafe_code)]

use std::fmt;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    OutOfRange(&'static str),
    Unrepresentable(&'static str),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::OutOfRange(name) => write!(f, "{name}: outside the allowed finite range"),
            Self::Unrepresentable(name) => write!(f, "{name}: result outside the numeric range"),
        }
    }
}

impl std::error::Error for Error {}

macro_rules! quantity {
    ($name:ident, $label:literal, $value:ident => $valid:expr) => {
        #[derive(Clone, Copy, Debug, PartialEq)]
        pub struct $name(f64);

        impl $name {
            pub fn new($value: f64) -> Result<Self, Error> {
                if $value.is_finite() && $valid {
                    Ok(Self(if $value == 0.0 { 0.0 } else { $value }))
                } else {
                    Err(Error::OutOfRange($label))
                }
            }

            pub fn get(self) -> f64 {
                self.0
            }
        }
    };
}

quantity!(FluenceCm2, "fluence_cm2", x => x > 0.0);
quantity!(LetMevCm2Mg, "let_mev_cm2_mg_si", x => x >= 0.0);
quantity!(AngleDeg, "angle_deg", x => (0.0..90.0).contains(&x));
quantity!(CrossSectionCm2, "cross_section_cm2", x => x >= 0.0);
quantity!(ConfidenceLevel, "confidence", x => x > 0.0 && x < 1.0);
quantity!(EnergyMeV, "energy_mev", x => x > 0.0);
quantity!(DoseGySi, "dose_gy_si", x => x >= 0.0);
quantity!(DoseRadSi, "dose_rad_si", x => x >= 0.0);
quantity!(DoseKradSi, "dose_krad_si", x => x >= 0.0);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Observation {
    Observed(u64),
    Unobserved,
}

fn scaled(value: f64, result: f64, name: &'static str) -> Result<f64, Error> {
    if !result.is_finite() || (value != 0.0 && result == 0.0) {
        return Err(Error::Unrepresentable(name));
    }
    Ok(result)
}

impl DoseGySi {
    pub fn to_rad(self) -> Result<DoseRadSi, Error> {
        DoseRadSi::new(scaled(self.0, self.0 * 100.0, "dose_rad_si")?)
    }

    pub fn to_krad(self) -> Result<DoseKradSi, Error> {
        DoseKradSi::new(scaled(self.0, self.0 / 10.0, "dose_krad_si")?)
    }
}

impl DoseRadSi {
    pub fn to_gy(self) -> Result<DoseGySi, Error> {
        DoseGySi::new(scaled(self.0, self.0 / 100.0, "dose_gy_si")?)
    }
}

impl DoseKradSi {
    pub fn to_gy(self) -> Result<DoseGySi, Error> {
        DoseGySi::new(scaled(self.0, self.0 * 10.0, "dose_gy_si")?)
    }
}

impl AngleDeg {
    pub fn cosine(self) -> f64 {
        if self.0 <= 45.0 {
            self.0.to_radians().cos()
        } else {
            (90.0 - self.0).to_radians().sin()
        }
    }

    pub fn effective_let(self, let_si: LetMevCm2Mg) -> Result<LetMevCm2Mg, Error> {
        LetMevCm2Mg::new(scaled(let_si.0, let_si.0 / self.cosine(), "effective_let")?)
    }

    pub fn projected_fluence(self, beam: FluenceCm2) -> Result<FluenceCm2, Error> {
        FluenceCm2::new(scaled(beam.0, beam.0 * self.cosine(), "projected_fluence")?)
    }
}

#[cfg(kani)]
mod proofs;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quantities_reject_invalid_and_normalize_zero() {
        for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY, -1.0] {
            assert!(FluenceCm2::new(value).is_err());
            assert!(LetMevCm2Mg::new(value).is_err());
            assert!(CrossSectionCm2::new(value).is_err());
            assert!(EnergyMeV::new(value).is_err());
            assert!(DoseGySi::new(value).is_err());
            assert!(ConfidenceLevel::new(value).is_err());
            assert!(AngleDeg::new(value).is_err());
        }
        assert!(FluenceCm2::new(0.0).is_err());
        assert!(ConfidenceLevel::new(0.0).is_err());
        assert!(ConfidenceLevel::new(1.0).is_err());
        assert!(AngleDeg::new(90.0).is_err());
        assert_eq!(LetMevCm2Mg::new(-0.0).unwrap().get().to_bits(), 0);
    }

    #[test]
    fn converts_si_dose_and_checks_range() {
        let gy = DoseGySi::new(10.0).unwrap();
        assert_eq!(gy.to_rad().unwrap().get(), 1000.0);
        assert_eq!(gy.to_rad().unwrap().to_gy().unwrap(), gy);
        assert_eq!(gy.to_krad().unwrap().get(), 1.0);
        assert_eq!(gy.to_krad().unwrap().to_gy().unwrap(), gy);
        assert!(DoseGySi::new(f64::MAX).unwrap().to_rad().is_err());
        assert!(DoseRadSi::new(f64::from_bits(1)).unwrap().to_gy().is_err());
    }

    #[test]
    fn angle_has_positive_cosine_up_to_exclusive_limit() {
        assert_eq!(AngleDeg::new(0.0).unwrap().cosine(), 1.0);
        let angle = AngleDeg::new(90.0_f64.next_down()).unwrap();
        assert!((angle.cosine() - 2.480_262_043_028_360_4e-16).abs() < 1e-30);
        assert!(
            angle
                .effective_let(LetMevCm2Mg::new(f64::MAX).unwrap())
                .is_err()
        );
        assert!(
            angle
                .projected_fluence(FluenceCm2::new(f64::from_bits(1)).unwrap())
                .is_err()
        );
    }
}
