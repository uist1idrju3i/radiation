#[derive(Clone, Copy, Debug, PartialEq)]
pub enum State {
    Active,
    DeadTime,
    Off,
}

#[derive(Clone, Copy, Debug)]
pub struct Segment {
    pub flux: f64,
    pub duration: f64,
    pub state: State,
}

#[derive(Debug)]
pub struct Row {
    pub segment: Segment,
    pub end: f64,
    pub effective: f64,
    pub incident: f64,
}

pub fn profile(segments: &[Segment]) -> Result<Vec<Row>, &'static str> {
    let (mut end, mut effective, mut incident) = (0.0, 0.0, 0.0);
    let mut rows = Vec::with_capacity(segments.len());
    for &segment in segments {
        if !segment.flux.is_finite()
            || segment.flux < 0.0
            || !segment.duration.is_finite()
            || segment.duration <= 0.0
            || (segment.state == State::Off && segment.flux != 0.0)
        {
            return Err("区間のフラックス、時間、ビーム状態を確認してください。");
        }
        let next = end + segment.duration;
        let exposure = segment.flux * segment.duration;
        let next_incident = incident + exposure;
        let next_effective = if segment.state == State::Active {
            effective + exposure
        } else {
            effective
        };
        if !next.is_finite()
            || next <= end
            || !next_incident.is_finite()
            || !next_effective.is_finite()
            || (segment.flux > 0.0
                && (exposure == 0.0
                    || next_incident <= incident
                    || (segment.state == State::Active && next_effective <= effective)))
        {
            return Err("区間の加算または積の結果を倍精度で表せません。");
        }
        (end, effective, incident) = (next, next_effective, next_incident);
        rows.push(Row {
            segment,
            end,
            effective,
            incident,
        });
    }
    Ok(rows)
}

pub fn required_time(target: f64, flux: f64) -> Result<f64, &'static str> {
    let seconds = target / flux;
    if !target.is_finite()
        || target < 0.0
        || !flux.is_finite()
        || flux <= 0.0
        || !seconds.is_finite()
        || (target > 0.0 && seconds == 0.0)
    {
        return Err("目標フルエンスと逆算用のフラックスを確認してください。");
    }
    Ok(seconds)
}

pub fn convert_current(
    value: f64,
    area: f64,
    charge: u32,
    unit: f64,
    to_flux: bool,
) -> Result<f64, &'static str> {
    let error = "ビーム電流、フラックス、面積、電荷数の範囲を確認してください。";
    if !value.is_finite() || value < 0.0 || !area.is_finite() || area <= 0.0 || charge == 0 {
        return Err(error);
    }
    let factor = area * (f64::from(charge) * 1.602_176_634e-19 / unit);
    let converted = if to_flux {
        value / factor
    } else {
        value * factor
    };
    if !factor.is_finite()
        || factor <= 0.0
        || !converted.is_finite()
        || (value > 0.0 && converted == 0.0)
    {
        return Err(error);
    }
    Ok(converted)
}

pub fn silicon_dose(let_si: f64, incident: f64) -> Result<(f64, f64), &'static str> {
    use rad_units::{DoseGySi, LetMevCm2Mg};
    let error = "シリコンの LET または線量を倍精度で表せません。";
    let let_si = LetMevCm2Mg::new(let_si).map_err(|_| error)?;
    let gy = let_si.get() * (incident * 1.602_176_634e-7);
    let dose = DoseGySi::new(gy).map_err(|_| error)?;
    let krad = dose.to_krad().map_err(|_| error)?.get();
    if let_si.get() > 0.0 && incident > 0.0 && krad == 0.0 {
        return Err(error);
    }
    Ok((gy, krad))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn integrates_live_and_incident_fluence_separately() {
        let rows = profile(&[
            Segment {
                flux: 100.0,
                duration: 10.0,
                state: State::Active,
            },
            Segment {
                flux: 100.0,
                duration: 2.0,
                state: State::DeadTime,
            },
            Segment {
                flux: 0.0,
                duration: 5.0,
                state: State::Off,
            },
        ])
        .unwrap();
        assert_eq!(
            (rows[2].end, rows[2].effective, rows[2].incident),
            (17.0, 1000.0, 1200.0)
        );
        assert_eq!(required_time(1200.0, 100.0).unwrap(), 12.0);
        let (gy, krad) = silicon_dose(1.0, 1200.0).unwrap();
        assert!((gy - 0.00019226119608).abs() < 1e-18);
        assert_eq!(krad, gy / 10.0);
    }

    #[test]
    fn empty_and_invalid_profiles() {
        assert!(profile(&[]).unwrap().is_empty());
        for (flux, duration, state) in [
            (f64::MAX, 2.0, State::Active),
            (1.0, 1.0, State::Off),
            (1.0, 0.0, State::Active),
            (f64::NAN, 1.0, State::Active),
        ] {
            assert!(
                profile(&[Segment {
                    flux,
                    duration,
                    state
                }])
                .is_err()
            );
        }
        assert!(required_time(1.0, 0.0).is_err());
        assert!(silicon_dose(-1.0, 100.0).is_err());
    }

    #[test]
    fn beam_current_converts_in_both_directions() {
        let flux = convert_current(1.602_176_634, 2.0, 1, 1e-12, true).unwrap();
        assert!((flux - 5e6).abs() < 1e-8);
        assert!(
            (convert_current(flux, 2.0, 1, 1e-12, false).unwrap() - 1.602_176_634).abs() < 1e-15
        );
        assert_eq!(convert_current(0.0, 1.0, 1, 1e-9, true).unwrap(), 0.0);
        assert!(convert_current(1.0, 0.0, 1, 1.0, true).is_err());
    }
}
