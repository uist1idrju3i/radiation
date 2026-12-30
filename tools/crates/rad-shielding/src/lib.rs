#![forbid(unsafe_code)]

pub use rad_tid::{Material, Unit};
use serde::{Deserialize, Serialize};

pub const MAX_CURVES: usize = 4;
pub const MAX_POINTS: usize = 32;
pub const MAX_QUERIES: usize = 16;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    #[default]
    AlMm,
    ArealGCm2,
}

impl Axis {
    pub fn label(self) -> &'static str {
        match self {
            Self::AlMm => "mm Al",
            Self::ArealGCm2 => "g/cm²",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Depth {
    pub al_mm: Option<f64>,
    pub areal_g_cm2: Option<f64>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Sample {
    pub depth: Depth,
    pub dose: f64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Curve {
    pub name: String,
    pub points: Vec<Sample>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    pub dose: f64,
    #[serde(default = "default_rdm")]
    pub rdm: f64,
}

fn default_rdm() -> f64 {
    1.0
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Input {
    pub material: Material,
    pub unit: Unit,
    pub axis: Axis,
    pub density_g_cm3: Option<f64>,
    pub curves: Vec<Curve>,
    pub queries: Vec<Depth>,
    pub target: Option<Target>,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Point {
    pub depth: f64,
    pub dose: f64,
}

#[derive(Debug, Serialize)]
pub struct Series {
    pub name: String,
    pub points: Vec<Point>,
}

#[derive(Debug, Serialize)]
pub struct Comparison {
    pub dose: Option<f64>,
    pub out_of_range: bool,
    pub ratio: Option<f64>,
    pub difference: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct Query {
    pub depth: f64,
    pub values: Vec<Comparison>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Required {
    AtFirstPoint { depth: f64 },
    Crossing { depth: f64 },
    NotReached,
}

#[derive(Debug, Serialize)]
pub struct Results {
    pub curves: Vec<Series>,
    pub queries: Vec<Query>,
    pub effective_limit: Option<f64>,
    pub required: Vec<Required>,
}

fn positive(x: f64) -> bool {
    x > 0.0 && x.is_normal()
}

fn valid_depth(x: f64) -> bool {
    x == 0.0 || positive(x)
}

fn normalize(depth: Depth, axis: Axis, density: Option<f64>) -> Result<f64, &'static str> {
    let (source, value) = match (depth.al_mm, depth.areal_g_cm2) {
        (Some(value), None) => (Axis::AlMm, value),
        (None, Some(value)) => (Axis::ArealGCm2, value),
        _ => return Err("深さは mm Al または g/cm² の一方だけを指定してください。"),
    };
    if !valid_depth(value) {
        return Err("深さは計算範囲内の非負値を指定してください。");
    }
    if source == axis {
        return Ok(value);
    }
    let density = density.ok_or("深さの単位を混ぜる場合は Al の密度を指定してください。")?;
    let scale = density / 10.0;
    let converted = if source == Axis::AlMm {
        value * scale
    } else {
        value / scale
    };
    if !valid_depth(converted) || value > 0.0 && converted == 0.0 {
        return Err("深さの換算結果が計算範囲外です。");
    }
    Ok(converted)
}

fn ordered_after(previous: f64, point: Point) -> bool {
    valid_depth(point.depth) && point.depth > previous && positive(point.dose)
}

fn log_delta(from: f64, to: f64) -> f64 {
    let relative = (to - from) / from;
    if relative.abs() <= 0.5 {
        relative.ln_1p()
    } else {
        to.ln() - from.ln()
    }
}

fn fraction(lo: f64, hi: f64, x: f64) -> f64 {
    (x - lo) / (hi - lo)
}

fn interpolate(lo: Point, hi: Point, x: f64) -> f64 {
    let t = fraction(lo.depth, hi.depth, x);
    let delta = log_delta(lo.dose, hi.dose);
    let lo_min = lo.dose.min(hi.dose);
    let hi_max = lo.dose.max(hi.dose);
    let dose = if delta.abs() <= 0.5 {
        lo.dose * (t * delta).exp()
    } else {
        (lo.dose.ln() + t * delta).exp()
    };
    dose.clamp(lo_min, hi_max)
}

fn comparison_tolerance(bound: f64) -> f64 {
    1e-12 * bound.abs().max(1.0)
}

fn bracket(points: &[Point], x: f64) -> Option<(Point, Point)> {
    let i = points.partition_point(|p| p.depth < x);
    if let Some(&point) = points.get(i)
        && point.depth == x
    {
        return Some((point, point));
    }
    let first = *points.first()?;
    let last = *points.last()?;
    let near_first = i <= 1 && (x - first.depth).abs() <= comparison_tolerance(first.depth);
    let near_last =
        i >= points.len() - 1 && (x - last.depth).abs() <= comparison_tolerance(last.depth);
    if near_first && (!near_last || (x - first.depth).abs() <= (x - last.depth).abs()) {
        return Some((first, first));
    }
    if near_last {
        return Some((last, last));
    }
    let right = *points.get(i)?;
    Some((*points.get(i.checked_sub(1)?)?, right))
}

fn query(points: &[Point], x: f64) -> Option<f64> {
    let (a, b) = bracket(points, x)?;
    Some(if a.depth == b.depth {
        a.dose
    } else {
        interpolate(a, b, x)
    })
}

fn required(points: &[Point], limit: f64) -> Required {
    let meets_limit = |dose: f64| dose - limit <= comparison_tolerance(limit);
    if meets_limit(points[0].dose) {
        return Required::AtFirstPoint {
            depth: points[0].depth,
        };
    }
    for pair in points.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        if meets_limit(b.dose) {
            let depth = if b.dose >= limit {
                b.depth
            } else {
                let t = (log_delta(a.dose, limit) / log_delta(a.dose, b.dose)).clamp(0.0, 1.0);
                (a.depth + t * (b.depth - a.depth)).clamp(a.depth, b.depth)
            };
            return Required::Crossing { depth };
        }
    }
    Required::NotReached
}

pub fn evaluate(input: &Input) -> Result<Results, String> {
    if !(1..=MAX_CURVES).contains(&input.curves.len()) || input.queries.len() > MAX_QUERIES {
        return Err(format!(
            "曲線は1～{MAX_CURVES}本、比較深さは{MAX_QUERIES}件以下にしてください。"
        ));
    }
    if input
        .density_g_cm3
        .is_some_and(|d| !positive(d) || !positive(d / 10.0))
    {
        return Err("Al の密度は計算範囲内の正値を指定してください。".into());
    }
    let effective_limit = input
        .target
        .map(|target| {
            let limit = target.dose / target.rdm;
            if !positive(target.dose)
                || !positive(target.rdm)
                || target.rdm < 1.0
                || !positive(limit)
            {
                Err("目標線量には正値、RDM には1以上の有限値を指定してください。")
            } else {
                Ok(limit)
            }
        })
        .transpose()?;
    let depth = |depth| normalize(depth, input.axis, input.density_g_cm3);
    let mut curves = Vec::new();
    for (i, curve) in input.curves.iter().enumerate() {
        let invalid = |msg| format!("曲線 {}：{msg}", i + 1);
        if curve.name.trim().is_empty()
            || curve.name.len() > 80
            || curve
                .name
                .chars()
                .any(|c| c.is_control() || matches!(c, '\u{fffe}' | '\u{ffff}'))
        {
            return Err(invalid(
                "曲線名を UTF-8 で80バイト以下の1行にしてください。",
            ));
        }
        if !(2..=MAX_POINTS).contains(&curve.points.len()) {
            return Err(invalid("各曲線には2～32点が必要です。"));
        }
        let mut previous = -1.0;
        let mut points = Vec::new();
        for sample in &curve.points {
            let point = Point {
                depth: depth(sample.depth).map_err(invalid)?,
                dose: sample.dose,
            };
            if !ordered_after(previous, point) {
                return Err(invalid(
                    "深さは重複のない昇順、線量は計算範囲内の正値にしてください。",
                ));
            }
            previous = point.depth;
            points.push(point);
        }
        curves.push(Series {
            name: curve.name.clone(),
            points,
        });
    }
    let mut queries = Vec::new();
    for &raw in &input.queries {
        let depth = depth(raw)?;
        let base = query(&curves[0].points, depth);
        let values = curves
            .iter()
            .map(|curve| {
                let dose = query(&curve.points, depth);
                let pair = dose.zip(base);
                Comparison {
                    dose,
                    out_of_range: dose.is_none(),
                    ratio: pair.map(|(d, b)| d / b).filter(|&x| positive(x)),
                    difference: pair.map(|(d, b)| d - b),
                }
            })
            .collect();
        queries.push(Query { depth, values });
    }
    let required = effective_limit.map_or_else(Vec::new, |limit| {
        curves.iter().map(|c| required(&c.points, limit)).collect()
    });
    Ok(Results {
        curves,
        queries,
        effective_limit,
        required,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(depth: f64, dose: f64) -> Point {
        Point { depth, dose }
    }

    #[test]
    fn domain_and_nonmonotone_first_crossing() {
        let pts = [p(1.0, 100.0), p(3.0, 1.0), p(4.0, 80.0)];
        assert_eq!(query(&pts, 0.0), None);
        assert_eq!(query(&pts, 5.0), None);
        assert_eq!(query(&pts, 3.0), Some(1.0));
        assert!((query(&pts, 2.0).unwrap() - 10.0).abs() < 1e-12);
        assert!(matches!(
            required(&pts, 100.0),
            Required::AtFirstPoint { depth: 1.0 }
        ));
        assert!(
            matches!(required(&pts, 10.0), Required::Crossing { depth } if (depth - 2.0).abs() < 1e-12)
        );
        assert!(matches!(required(&pts, 0.5), Required::NotReached));
    }

    #[test]
    fn unit_converted_queries_snap_to_endpoints_without_extrapolating() {
        let mm = Depth {
            al_mm: Some(7.0),
            areal_g_cm2: None,
        };
        let bound = normalize(mm, Axis::ArealGCm2, Some(2.7)).unwrap();
        assert_ne!(bound, 1.89);
        assert_eq!(query(&[p(bound, 40.0), p(3.0, 10.0)], 1.89), Some(40.0));
        assert_eq!(query(&[p(1.0, 40.0), p(bound, 10.0)], 1.89), Some(10.0));
        assert_eq!(query(&[p(bound, 40.0), p(3.0, 10.0)], 1.88), None);
        assert_eq!(query(&[p(1.0, 40.0), p(bound, 10.0)], 1.90), None);
    }

    #[test]
    fn target_lookup_accepts_rounding_at_threshold() {
        let limit = 0.3_f64 / 3.0;
        assert!(limit < 0.1);
        assert!(matches!(
            required(&[p(2.0, 0.1), p(3.0, 0.2)], limit),
            Required::AtFirstPoint { depth: 2.0 }
        ));
        assert!(matches!(
            required(&[p(2.0, 0.2), p(3.0, 0.1)], limit),
            Required::Crossing { depth: 3.0 }
        ));
        assert!(matches!(
            required(&[p(2.0, 0.2), p(3.0, 0.10000000001)], limit),
            Required::NotReached
        ));
    }

    #[test]
    fn validates_depth_points_and_density() {
        let mm = Depth {
            al_mm: Some(1.0),
            areal_g_cm2: None,
        };
        assert_eq!(normalize(mm, Axis::ArealGCm2, Some(2.7)), Ok(0.27));
        assert!(normalize(mm, Axis::ArealGCm2, None).is_err());
        assert!(
            normalize(
                Depth {
                    areal_g_cm2: Some(0.27),
                    ..mm
                },
                Axis::AlMm,
                Some(2.7)
            )
            .is_err()
        );
        for a in [
            p(1.0, 1.0),
            p(0.0, 1.0),
            p(f64::INFINITY, 1.0),
            p(2.0, 0.0),
            p(2.0, f64::NAN),
        ] {
            assert!(!ordered_after(1.0, a));
        }
    }

    #[test]
    fn extremes_and_adjacent_depths() {
        let a = p(0.0, f64::MAX);
        let b = p(f64::MAX, f64::MIN_POSITIVE);
        let value = query(&[a, b], 1.0).unwrap();
        assert!(positive(value) && value <= a.dose);
        let close = f64::from_bits(1.0_f64.to_bits() + 1);
        assert_eq!(query(&[p(1.0, 9.0), p(close, 4.0)], close), Some(4.0));
    }
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn bounded_bracket_and_order() {
        let x: u8 = kani::any();
        let a = Point {
            depth: 1.0,
            dose: 4.0,
        };
        let b = Point {
            depth: 127.0,
            dose: 1.0,
        };
        assert!(ordered_after(a.depth, b));
        assert!(!ordered_after(b.depth, b));
        let x = f64::from(x);
        match bracket(&[a, b], x) {
            None => assert!(!(a.depth..=b.depth).contains(&x)),
            Some((lo, hi)) => {
                assert!(lo.depth <= x && x <= hi.depth);
                if lo.depth != hi.depth {
                    let t = fraction(lo.depth, hi.depth, x);
                    assert!(t.is_finite() && (0.0..=1.0).contains(&t));
                    assert!(fraction(lo.depth, hi.depth, x + 1.0) >= t);
                }
            }
        }
    }

    #[kani::proof]
    fn invalid_dose_and_depth_are_rejected() {
        let bits: u64 = kani::any();
        let value = f64::from_bits(bits);
        assert_eq!(
            positive(value),
            value.is_finite() && value >= f64::MIN_POSITIVE
        );
        let depth = Depth {
            al_mm: Some(value),
            areal_g_cm2: Some(0.0),
        };
        assert!(normalize(depth, Axis::AlMm, None).is_err());
    }
}
