#![forbid(unsafe_code)]

use rad_see::weibull::Weibull;
use serde::{Deserialize, Serialize};

pub const MAX_BINS: usize = 64;
pub const MAX_POINTS: usize = 64;
const DAY: f64 = 86_400.0;
const YEAR: f64 = 365.25 * DAY;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    ProtonEnergyMev,
    HeavyIonLetMevCm2Mg,
}

impl Axis {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::ProtonEnergyMev => "proton_energy_mev",
            Self::HeavyIonLetMevCm2Mg => "heavy_ion_let_mev_cm2_mg",
        }
    }

    pub fn coordinate_key(self) -> &'static str {
        match self {
            Self::ProtonEnergyMev => "energy_mev",
            Self::HeavyIonLetMevCm2Mg => "let_mev_cm2_mg",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::ProtonEnergyMev => "陽子エネルギー (MeV)",
            Self::HeavyIonLetMevCm2Mg => "重イオンの Si LET (MeV·cm²/mg)",
        }
    }

    fn coordinate(self, energy: Option<f64>, let_value: Option<f64>) -> Option<f64> {
        match (self, energy, let_value) {
            (Self::ProtonEnergyMev, Some(x), None) | (Self::HeavyIonLetMevCm2Mg, None, Some(x))
                if nonnegative(x) =>
            {
                Some(x)
            }
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Interpolation {
    Linear,
    LogLinear,
}

impl Interpolation {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Linear => "linear",
            Self::LogLinear => "log_linear",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Point {
    pub energy_mev: Option<f64>,
    pub let_mev_cm2_mg: Option<f64>,
    pub sigma_cm2: f64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Response {
    Weibull {
        sigma_sat_cm2: f64,
        threshold: f64,
        w: f64,
        s: f64,
        min: f64,
        max: f64,
    },
    Table {
        interpolation: Interpolation,
        points: Vec<Point>,
    },
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Bin {
    pub energy_mev: Option<f64>,
    pub let_mev_cm2_mg: Option<f64>,
    pub bin_width: Option<f64>,
    pub flux_cm2_s: Option<f64>,
    pub fluence_cm2: Option<f64>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Input {
    pub axis: Axis,
    pub mission_days: Option<f64>,
    pub mission_years: Option<f64>,
    #[serde(with = "count")]
    pub device_count: u64,
    #[serde(default)]
    pub poisson: bool,
    pub response: Response,
    pub bins: Vec<Bin>,
}

mod count {
    use serde::{Deserialize, Deserializer, Serializer, de::Error};

    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Count {
        Integer(u64),
        Digits(String),
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<u64, D::Error> {
        match Count::deserialize(d)? {
            Count::Integer(n) => Ok(n),
            Count::Digits(s) if !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()) => {
                s.parse().map_err(Error::custom)
            }
            _ => Err(Error::custom("台数は非負整数で入力してください。")),
        }
    }

    pub fn serialize<S: Serializer>(n: &u64, s: S) -> Result<S::Ok, S::Error> {
        s.collect_str(n)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Exposure {
    DifferentialFlux,
    MissionFluence,
}

impl Exposure {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::DifferentialFlux => "differential_flux",
            Self::MissionFluence => "mission_fluence",
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Row {
    pub coordinate: f64,
    pub evaluation_coordinate: Option<f64>,
    pub integrated_exposure: f64,
    pub unevaluated_exposure: f64,
    pub coverage: Coverage,
    pub sigma_cm2: Option<f64>,
    pub contribution_per_device: Option<f64>,
    pub cumulative_per_device: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Coverage {
    Evaluated,
    Partial,
    Unevaluated,
}

impl Coverage {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Evaluated => "evaluated",
            Self::Partial => "partial",
            Self::Unevaluated => "unevaluated",
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ResultSet {
    pub exposure: Exposure,
    pub rows: Vec<Row>,
    pub total_input_exposure: f64,
    pub unevaluated_exposure: f64,
    pub unevaluated_fraction: Option<f64>,
    pub events_per_second_per_device: Option<f64>,
    pub events_per_day_per_device: Option<f64>,
    pub events_per_year_per_device: Option<f64>,
    pub expected_events: f64,
    pub probability_at_least_one: Option<f64>,
}

fn positive(value: f64) -> bool {
    value.is_normal() && value > 0.0
}

fn nonnegative(value: f64) -> bool {
    value == 0.0 || positive(value)
}

fn product(a: f64, b: f64) -> Result<f64, &'static str> {
    let product = a * b;
    if positive(product) || product == 0.0 && (a == 0.0 || b == 0.0) {
        Ok(product)
    } else {
        Err("積が計算範囲外です。")
    }
}

#[derive(Default)]
struct Sum {
    sum: f64,
    correction: f64,
}

impl Sum {
    fn add(&mut self, term: f64) -> Result<f64, &'static str> {
        let next = self.sum + term;
        let (larger, smaller) = if self.sum >= term {
            (self.sum, term)
        } else {
            (term, self.sum)
        };
        self.correction += (larger - next) + smaller;
        self.sum = next;
        let total = next + self.correction;
        if nonnegative(total) {
            Ok(total)
        } else {
            Err("積算値が計算範囲外です。")
        }
    }
}

enum Curve {
    Weibull {
        model: Weibull,
        min: f64,
        max: f64,
    },
    Table {
        interpolation: Interpolation,
        points: Vec<(f64, f64)>,
    },
}

impl Curve {
    fn new(axis: Axis, response: &Response) -> Result<Self, &'static str> {
        match response {
            &Response::Weibull {
                sigma_sat_cm2,
                threshold,
                w,
                s,
                min,
                max,
            } => {
                if !positive(sigma_sat_cm2)
                    || !nonnegative(threshold)
                    || !positive(w)
                    || !positive(s)
                    || !nonnegative(min)
                    || !positive(max)
                    || min >= max
                {
                    return Err(
                        "Weibull の飽和断面積、幅、形状は正値とし、しきい値と適用範囲を確認してください。",
                    );
                }
                let model = Weibull::new(sigma_sat_cm2, threshold, w, s)
                    .ok_or("Weibull の条件を確認してください。")?;
                Ok(Self::Weibull { model, min, max })
            }
            Response::Table {
                interpolation,
                points,
            } => {
                if !(2..=MAX_POINTS).contains(&points.len()) {
                    return Err("測定点は 2～64 件で入力してください。");
                }
                let mut table = Vec::with_capacity(points.len());
                for point in points {
                    let x = axis
                        .coordinate(point.energy_mev, point.let_mev_cm2_mg)
                        .ok_or("測定点の座標は選んだ軸の非負値を入力してください。")?;
                    if !nonnegative(point.sigma_cm2)
                        || matches!(interpolation, Interpolation::LogLinear)
                            && point.sigma_cm2 == 0.0
                    {
                        return Err(
                            "断面積は非負値を入力してください。対数線形補間では正値が必要です。",
                        );
                    }
                    if table.last().is_some_and(|&(previous, _)| previous >= x) {
                        return Err("測定点の座標は重複のない昇順にしてください。");
                    }
                    table.push((x, point.sigma_cm2));
                }
                Ok(Self::Table {
                    interpolation: *interpolation,
                    points: table,
                })
            }
        }
    }

    fn domain(&self) -> (f64, f64) {
        match self {
            Self::Weibull { min, max, .. } => (*min, *max),
            Self::Table { points, .. } => (points[0].0, points[points.len() - 1].0),
        }
    }

    fn sigma(&self, x: f64) -> Option<f64> {
        match self {
            Self::Weibull { model, min, max } => {
                (*min <= x && x <= *max).then(|| model.evaluate(x))
            }
            Self::Table {
                interpolation,
                points,
            } => {
                let i = points.partition_point(|p| p.0 < x);
                let &(right, b) = points.get(i)?;
                if right == x {
                    return Some(b);
                }
                let &(left, a) = points.get(i.checked_sub(1)?)?;
                let t = (x - left) / (right - left);
                Some(
                    match interpolation {
                        Interpolation::Linear => a + t * (b - a),
                        Interpolation::LogLinear => (a.ln() + t * (b.ln() - a.ln())).exp(),
                    }
                    .clamp(a.min(b), a.max(b)),
                )
            }
        }
    }
}

fn exposure(bin: Bin) -> Result<(Exposure, f64), &'static str> {
    match (bin.flux_cm2_s, bin.bin_width, bin.fluence_cm2) {
        (Some(flux), Some(width), None) if nonnegative(flux) && positive(width) => {
            Ok((Exposure::DifferentialFlux, product(flux, width)?))
        }
        (None, None, Some(fluence)) if nonnegative(fluence) => {
            Ok((Exposure::MissionFluence, fluence))
        }
        _ => Err("微分フラックスと正のビン幅、または期間フルエンスだけを入力してください。"),
    }
}

fn mission_seconds(input: &Input, kind: Exposure) -> Result<Option<f64>, &'static str> {
    match (input.mission_days, input.mission_years) {
        (Some(days), None) if positive(days) => Ok(Some(product(days, DAY)?)),
        (None, Some(years)) if positive(years) => Ok(Some(product(years, YEAR)?)),
        (None, None) if kind == Exposure::MissionFluence => Ok(None),
        _ => Err(
            "期間は日または年の正値を一つ入力してください。フルエンスのみの場合は省略できます。",
        ),
    }
}

fn poisson(expected: f64) -> f64 {
    -(-expected).exp_m1()
}

fn coverage(
    bin: Bin,
    x: f64,
    (min, max): (f64, f64),
    quantity: f64,
) -> Result<(Coverage, Option<f64>, f64, f64), &'static str> {
    let half = bin.bin_width.unwrap_or_default() / 2.0;
    let (lower, upper) = (min - x, max - x);
    if lower <= -half && upper >= half {
        return Ok((Coverage::Evaluated, Some(x), quantity, 0.0));
    }
    let start = lower.max(-half);
    let end = upper.min(half);
    let edge_roundoff = (x < min && half - lower <= f64::EPSILON * min)
        || (x > max && half + upper <= f64::EPSILON * x);
    if let (Some(flux), Some(width)) = (bin.flux_cm2_s, bin.bin_width)
        && start < end
        && !edge_roundoff
    {
        let inside = (end - start).min(width);
        let outside = ((start + half) + (half - end)).min(width);
        let coordinate = (x + (start + (end - start) / 2.0)).clamp(min, max);
        return Ok((
            Coverage::Partial,
            Some(coordinate),
            product(flux, inside)?,
            product(flux, outside)?,
        ));
    }
    Ok((Coverage::Unevaluated, None, 0.0, quantity))
}

pub fn evaluate(input: &Input) -> Result<ResultSet, String> {
    if !(1..=MAX_BINS).contains(&input.bins.len()) {
        return Err(format!("ビンは 1～{MAX_BINS} 件で入力してください。"));
    }
    if input.device_count == 0 {
        return Err("台数は 1 以上の整数を入力してください。".into());
    }
    let curve = Curve::new(input.axis, &input.response)?;
    let (kind, _) = exposure(input.bins[0])?;
    let seconds = mission_seconds(input, kind)?;
    let mut spectrum = Sum::default();
    let mut missing = Sum::default();
    let mut contribution = Sum::default();
    let mut total = 0.0;
    let mut unevaluated = 0.0;
    let mut cumulative = 0.0;
    let mut previous = None;
    let mut rows = Vec::with_capacity(input.bins.len());
    for (i, &bin) in input.bins.iter().enumerate() {
        let error = |msg| format!("ビン {}：{msg}", i + 1);
        let (bin_kind, quantity) = exposure(bin).map_err(error)?;
        if bin_kind != kind {
            return Err(error(
                "微分フラックスと期間フルエンスは同じ計算で混ぜられません。",
            ));
        }
        let x = input
            .axis
            .coordinate(bin.energy_mev, bin.let_mev_cm2_mg)
            .ok_or_else(|| error("ビン中心は選んだ軸の非負値を入力してください。"))?;
        let half = bin.bin_width.unwrap_or_default() / 2.0;
        let (left, right) = (x - half, x + half);
        if left < 0.0
            || !right.is_finite()
            || bin.bin_width.is_some() && (left >= x || right <= x)
            || previous.is_some_and(|(center, end): (f64, f64)| {
                center >= x || end - left > 4.0 * f64::EPSILON * end.max(left)
            })
        {
            return Err(error("ビンは非負の範囲で重ならない昇順にしてください。"));
        }
        previous = Some((x, right));
        total = spectrum.add(quantity).map_err(error)?;
        let (coverage, evaluation_coordinate, evaluated, outside) =
            coverage(bin, x, curve.domain(), quantity).map_err(error)?;
        unevaluated = missing.add(outside).map_err(error)?;
        let sigma = evaluation_coordinate.and_then(|x| curve.sigma(x));
        let term = if let Some(sigma) = sigma {
            if !nonnegative(sigma) {
                return Err(error("断面積が計算範囲外です。"));
            }
            let term = product(sigma, evaluated).map_err(error)?;
            cumulative = contribution.add(term).map_err(error)?;
            Some(term)
        } else {
            None
        };
        rows.push(Row {
            coordinate: x,
            evaluation_coordinate,
            integrated_exposure: quantity,
            unevaluated_exposure: outside,
            coverage,
            sigma_cm2: sigma,
            contribution_per_device: term,
            cumulative_per_device: cumulative,
        });
    }
    let rate = (kind == Exposure::DifferentialFlux).then_some(cumulative);
    let per_device = match rate {
        Some(rate) => product(rate, seconds.ok_or("計算期間が必要です。")?)?,
        None => cumulative,
    };
    let expected = product(per_device, input.device_count as f64)?;
    Ok(ResultSet {
        exposure: kind,
        rows,
        total_input_exposure: total,
        unevaluated_exposure: unevaluated,
        unevaluated_fraction: (total > 0.0).then(|| (unevaluated / total).min(1.0)),
        events_per_second_per_device: rate,
        events_per_day_per_device: rate.map(|r| product(r, DAY)).transpose()?,
        events_per_year_per_device: rate.map(|r| product(r, YEAR)).transpose()?,
        expected_events: expected,
        probability_at_least_one: input.poisson.then(|| poisson(expected)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point(x: f64, sigma: f64) -> Point {
        Point {
            energy_mev: Some(x),
            let_mev_cm2_mg: None,
            sigma_cm2: sigma,
        }
    }

    fn flux(x: f64) -> Bin {
        Bin {
            energy_mev: Some(x),
            let_mev_cm2_mg: None,
            bin_width: Some(2.0),
            flux_cm2_s: Some(50.0),
            fluence_cm2: None,
        }
    }

    fn example() -> Input {
        Input {
            axis: Axis::ProtonEnergyMev,
            mission_days: Some(1000.0 / DAY),
            mission_years: None,
            device_count: 1,
            poisson: true,
            response: Response::Table {
                interpolation: Interpolation::Linear,
                points: vec![point(10.0, 1e-7), point(20.0, 1e-7)],
            },
            bins: vec![flux(12.0), flux(24.0)],
        }
    }

    #[test]
    fn partial_flux_rate_and_probability() {
        let result = evaluate(&example()).unwrap();
        assert!((result.events_per_second_per_device.unwrap() - 1e-5).abs() < 1e-20);
        assert!((result.expected_events - 0.01).abs() < 1e-17);
        assert!(
            (result.probability_at_least_one.unwrap() - 0.009_950_166_250_831_947).abs() < 1e-17
        );
        assert_eq!(result.rows[1].sigma_cm2, None);
        assert_eq!(result.unevaluated_fraction, Some(0.5));
    }

    #[test]
    fn clips_flux_bins_at_the_response_domain_without_extrapolating() {
        let mut input = example();
        input.bins = vec![flux(10.0), flux(21.0)];
        input.response = Response::Table {
            interpolation: Interpolation::Linear,
            points: vec![point(10.0, 1.0), point(20.0, 21.0)],
        };
        let result = evaluate(&input).unwrap();
        let [a, b] = result.rows.as_slice() else {
            panic!("expected two rows")
        };
        assert_eq!(a.coverage, Coverage::Partial);
        assert_eq!(a.evaluation_coordinate, Some(10.5));
        assert_eq!(a.unevaluated_exposure, 50.0);
        assert_eq!(a.contribution_per_device, Some(100.0));
        assert_eq!(b.coverage, Coverage::Unevaluated);
        assert_eq!(result.unevaluated_fraction, Some(0.75));
    }

    #[test]
    fn endpoint_contact_does_not_contribute_a_flux_rate() {
        for (center, min, max, overlapping_center) in [
            (0.2, 0.3, 0.6, 0.200_000_000_000_01),
            (0.3, 0.0, 0.2, 0.299_999_999_999_99),
        ] {
            let mut input = example();
            input.response = Response::Table {
                interpolation: Interpolation::Linear,
                points: vec![point(min, 1.0), point(max, 1.0)],
            };
            input.bins = vec![Bin {
                bin_width: Some(0.2),
                ..flux(center)
            }];
            let result = evaluate(&input).unwrap();
            assert_eq!(result.rows[0].coverage, Coverage::Unevaluated);
            assert_eq!(result.rows[0].contribution_per_device, None);
            assert_eq!(result.unevaluated_fraction, Some(1.0));
            assert_eq!(result.events_per_second_per_device, Some(0.0));
            assert_eq!(result.expected_events, 0.0);

            input.bins[0].energy_mev = Some(overlapping_center);
            let result = evaluate(&input).unwrap();
            assert_eq!(result.rows[0].coverage, Coverage::Partial);
            assert!(result.events_per_second_per_device.unwrap() > 0.0);
        }
    }

    #[test]
    fn log_linear_and_weibull_are_bounded() {
        let mut input = example();
        input.response = Response::Table {
            interpolation: Interpolation::LogLinear,
            points: vec![point(10.0, 1.0), point(14.0, 100.0)],
        };
        assert!((evaluate(&input).unwrap().rows[0].sigma_cm2.unwrap() - 10.0).abs() < 1e-13);
        input.response = Response::Weibull {
            sigma_sat_cm2: 1e-6,
            threshold: 12.0,
            w: 2.0,
            s: 1.0,
            min: 10.0,
            max: 20.0,
        };
        input.bins.insert(1, flux(14.0));
        let result = evaluate(&input).unwrap();
        assert_eq!(result.rows[0].sigma_cm2, Some(0.0));
        assert!((result.rows[1].sigma_cm2.unwrap() - 6.321_205_588_285_577e-7).abs() < 1e-20);
        assert_eq!(result.rows[2].sigma_cm2, None);
    }

    #[test]
    fn fluence_has_no_rate_and_keeps_small_probability() {
        let mut input = example();
        input.bins = vec![Bin {
            energy_mev: Some(10.0),
            let_mev_cm2_mg: None,
            fluence_cm2: Some(1e-13),
            bin_width: None,
            flux_cm2_s: None,
        }];
        input.mission_days = None;
        input.device_count = 2;
        let result = evaluate(&input).unwrap();
        assert_eq!(result.events_per_second_per_device, None);
        assert_eq!(result.expected_events, 2e-20);
        assert_eq!(result.probability_at_least_one, Some(2e-20));
    }

    #[test]
    fn rejects_invalid_and_empty_input() {
        let mut input = example();
        for x in [-1.0, f64::NAN, f64::INFINITY, f64::MAX] {
            input.bins[0].flux_cm2_s = Some(x);
            assert!(evaluate(&input).is_err());
        }
        input.bins[0] = flux(23.5);
        assert!(evaluate(&input).is_err());
        input.bins[0] = flux(12.0);
        input.axis = Axis::HeavyIonLetMevCm2Mg;
        assert!(evaluate(&input).is_err());
        input.bins.clear();
        assert!(evaluate(&input).is_err());
    }

    #[test]
    fn sums_small_terms_and_handles_zero_exposure() {
        let mut sum = Sum::default();
        for term in [1e16, 1.0] {
            sum.add(term).unwrap();
        }
        assert_eq!(sum.add(1.0).unwrap(), 1e16 + 2.0);
        let mut input = example();
        input.bins.iter_mut().for_each(|b| b.flux_cm2_s = Some(0.0));
        let result = evaluate(&input).unwrap();
        assert_eq!(result.unevaluated_fraction, None);
        assert_eq!(result.expected_events, 0.0);
        assert_eq!(result.probability_at_least_one, Some(0.0));
    }
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn checked_bin_product_is_finite_and_nonnegative() {
        let flux: f64 = kani::any();
        let width: f64 = kani::any();
        let bin = Bin {
            energy_mev: Some(10.0),
            let_mev_cm2_mg: None,
            bin_width: Some(width),
            flux_cm2_s: Some(flux),
            fluence_cm2: None,
        };
        match exposure(bin) {
            Ok((_, scaled)) => {
                assert!(nonnegative(flux) && positive(width));
                assert!(scaled.is_finite() && scaled >= 0.0);
            }
            Err(_) => assert!(!nonnegative(flux) || !positive(width) || !positive(flux * width)),
        }
    }

    #[kani::proof]
    #[kani::stub(f64::exp_m1, exp_m1_range)]
    fn poisson_stays_in_unit_interval() {
        let expected: f64 = kani::any();
        kani::assume(expected.is_finite() && expected >= 0.0);
        let probability = poisson(expected);
        assert!(probability.is_finite() && (0.0..=1.0).contains(&probability));
    }

    fn exp_m1_range(argument: f64) -> f64 {
        assert!(argument.is_finite() && argument <= 0.0);
        let value: f64 = kani::any();
        kani::assume((-1.0..=0.0).contains(&value));
        value
    }
}
