#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};

pub const VERSION: &str = "IGRF-14";
pub const REFERENCE_RADIUS_KM: f64 = 6371.2;
const A: f64 = 6378.137;
const E2: f64 = 0.006_694_379_990_141_316_5;
const MIN_RADIUS: f64 = 3485.0;
const MAX_POINTS: usize = 64;
const N: usize = 14;
const COEFFICIENTS: &str = include_str!("igrf14coeffs.txt");

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Coordinates {
    #[default]
    Geodetic,
    Geocentric,
}

impl Coordinates {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Geodetic => "geodetic",
            Self::Geocentric => "geocentric",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub struct Point {
    #[serde(default)]
    pub coordinates: Coordinates,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub alt_km: f64,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Input {
    pub year: f64,
    pub points: Vec<Point>,
}

#[derive(Debug, Serialize)]
pub struct Field {
    pub north_nt: f64,
    pub east_nt: f64,
    pub down_nt: f64,
    pub total_nt: f64,
    pub horizontal_nt: f64,
    pub inclination_deg: Option<f64>,
    pub declination_deg: Option<f64>,
    pub dipole_lat_deg: f64,
    pub l_dipole: Option<f64>,
    pub vertical_cutoff_dipole_gv: f64,
}

type Grid = [[f64; N]; N];
type Coefficients = (Grid, Grid);

fn epoch(year: f64) -> Option<(usize, f64)> {
    if !(1900.0..=2030.0).contains(&year) {
        return None;
    }
    if year >= 2025.0 {
        Some((25, year - 2025.0))
    } else {
        let i = ((year - 1900.0) / 5.0) as usize;
        Some((i, (year - (1900.0 + 5.0 * i as f64)) / 5.0))
    }
}

fn coefficients(year: f64) -> Option<Coefficients> {
    let (i, t) = epoch(year)?;
    let (mut g, mut h) = ([[0.0; N]; N], [[0.0; N]; N]);
    for row in COEFFICIENTS.lines().skip(4) {
        let mut columns = row.split_whitespace();
        let is_g = columns.next()? == "g";
        let n = columns.next()?.parse::<usize>().ok()?;
        let m = columns.next()?.parse::<usize>().ok()?;
        let a = columns.nth(i)?.parse::<f64>().ok()?;
        let b = columns.next()?.parse::<f64>().ok()?;
        let coefficient = if i == 25 { a + t * b } else { a + t * (b - a) };
        let grid = if is_g { &mut g } else { &mut h };
        *grid.get_mut(n)?.get_mut(m)? = coefficient;
    }
    Some((g, h))
}

fn valid(point: Point) -> bool {
    (-90.0..=90.0).contains(&point.lat_deg) && point.lon_deg.is_finite() && point.alt_km.is_finite()
}

fn position(point: Point) -> Option<(f64, f64, f64, f64)> {
    if !valid(point) {
        return None;
    }
    let lat = point.lat_deg.to_radians();
    let lon = (point.lon_deg % 360.0).to_radians();
    match point.coordinates {
        Coordinates::Geocentric => {
            let radius = REFERENCE_RADIUS_KM + point.alt_km;
            (radius.is_finite() && radius > MIN_RADIUS).then_some((radius, lat, lon, 0.0))
        }
        Coordinates::Geodetic => {
            let (s, c) = lat.sin_cos();
            let n = A / (1.0 - E2 * s * s).sqrt();
            let x = (n + point.alt_km) * c;
            let z = (n * (1.0 - E2) + point.alt_km) * s;
            let radius = x.hypot(z);
            let geocentric = z.atan2(x);
            (x >= 0.0 && radius.is_finite() && radius > MIN_RADIUS).then_some((
                radius,
                geocentric,
                lon,
                lat - geocentric,
            ))
        }
    }
}

fn components((g, h): &Coefficients, radius: f64, lat: f64, lon: f64) -> (f64, f64, f64) {
    let (ct, st) = lat.sin_cos();
    let (mut p, mut q) = ([[0.0; N]; N], [[0.0; N]; N]);
    p[0][0] = 1.0;
    let (mut north, mut east, mut down) = (0.0, 0.0, 0.0);
    let radial = REFERENCE_RADIUS_KM / radius;
    let mut scale = radial * radial;
    for n in 1..N {
        scale *= radial;
        let nf = n as f64;
        for m in 0..=n {
            let mf = m as f64;
            if n == m {
                let k = if n == 1 { 1.0 } else { (1.0 - 0.5 / nf).sqrt() };
                p[n][m] = k * st * p[n - 1][m - 1];
                q[n][m] = k * (st * q[n - 1][m - 1] + ct * p[n - 1][m - 1]);
            } else {
                let den = (nf * nf - mf * mf).sqrt();
                let a = (2.0 * nf - 1.0) / den;
                p[n][m] = a * ct * p[n - 1][m];
                q[n][m] = a * (ct * q[n - 1][m] - st * p[n - 1][m]);
                if n > m + 1 {
                    let b = ((nf - 1.0).powi(2) - mf * mf).sqrt() / den;
                    p[n][m] -= b * p[n - 2][m];
                    q[n][m] -= b * q[n - 2][m];
                }
            }
            let (s, c) = (mf * lon).sin_cos();
            let term = scale * (g[n][m] * c + h[n][m] * s);
            north += term * q[n][m];
            down -= (nf + 1.0) * term * p[n][m];
            if m != 0 {
                let east_factor = if st.abs() <= f64::EPSILON {
                    q[n][m] * ct
                } else {
                    mf * p[n][m] / st
                };
                east += scale * (g[n][m] * s - h[n][m] * c) * east_factor;
            }
        }
    }
    (north, east, down)
}

fn magnitudes(north: f64, east: f64, down: f64) -> (f64, f64) {
    let h = north.hypot(east);
    (h, h.hypot(down))
}

fn field(coeff: &Coefficients, point: Point) -> Option<Field> {
    let (radius, lat, lon, rotation) = position(point)?;
    let (x, east, z) = components(coeff, radius, lat, lon);
    let (s, c) = rotation.sin_cos();
    let (north, down) = (x * c + z * s, z * c - x * s);
    let (horizontal, total) = magnitudes(north, east, down);
    let (g, h) = coeff;
    let (a, b, c) = (-g[1][1], -h[1][1], -g[1][0]);
    let strength = a.hypot(b).hypot(c);
    let (slat, clat) = lat.sin_cos();
    let (slon, clon) = lon.sin_cos();
    let sin_dipole = ((clat * (a * clon + b * slon) + c * slat) / strength).clamp(-1.0, 1.0);
    let cos_squared = 1.0 - sin_dipole * sin_dipole;
    let r = radius / REFERENCE_RADIUS_KM;
    let l = if cos_squared > 0.0 {
        Some(r / cos_squared).filter(|x| x.is_finite())
    } else {
        None
    };
    let cutoff = 2.997_924_58e-7 * strength * REFERENCE_RADIUS_KM / 4.0 * (cos_squared / r).powi(2);
    (total.is_finite() && cutoff.is_finite()).then(|| Field {
        north_nt: north,
        east_nt: east,
        down_nt: down,
        total_nt: total,
        horizontal_nt: horizontal,
        inclination_deg: (total > 0.0).then(|| down.atan2(horizontal).to_degrees()),
        declination_deg: (horizontal > 0.0).then(|| east.atan2(north).to_degrees()),
        dipole_lat_deg: sin_dipole.asin().to_degrees(),
        l_dipole: l,
        vertical_cutoff_dipole_gv: cutoff,
    })
}

pub fn evaluate(input: &Input) -> Result<Vec<Field>, String> {
    if !(1..=MAX_POINTS).contains(&input.points.len()) {
        return Err(format!("地点は1～{MAX_POINTS}件で入力してください。"));
    }
    let coeff = coefficients(input.year).ok_or("年は1900.0～2030.0で入力してください。")?;
    input
        .points
        .iter()
        .enumerate()
        .map(|(i, &p)| {
            field(&coeff, p).ok_or_else(|| {
                format!(
                    "地点{}：緯度、経度、高度と地心距離（3,485 km超）を確認してください。",
                    i + 1
                )
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Point {
        Point {
            coordinates: Coordinates::Geodetic,
            lat_deg: 35.0,
            lon_deg: 139.0,
            alt_km: 500.0,
        }
    }

    #[test]
    fn matches_reference_and_wraps_longitude() {
        let coeff = coefficients(2025.0).unwrap();
        let actual = field(&coeff, sample()).unwrap();
        for (v, expected) in [
            (actual.north_nt, 24089.0),
            (actual.east_nt, -2552.0),
            (actual.down_nt, 27618.0),
        ] {
            assert!((v - expected).abs() < 1.0, "{v} vs {expected}");
        }
        let other = field(
            &coeff,
            Point {
                lon_deg: -221.0,
                ..sample()
            },
        )
        .unwrap();
        assert!((actual.total_nt - other.total_nt).abs() < 1e-8);
        assert!(actual.l_dipole.unwrap() >= 1.0 && actual.vertical_cutoff_dipole_gv > 0.0);
    }

    #[test]
    fn handles_poles_and_epoch_limits() {
        for year in [1900.0, 1994.9, 1995.0, 2025.0, 2030.0] {
            for lat_deg in [-90.0, 90.0] {
                let p = Point {
                    lat_deg,
                    coordinates: Coordinates::Geocentric,
                    ..sample()
                };
                let f = evaluate(&Input {
                    year,
                    points: vec![p],
                })
                .unwrap();
                assert!(f[0].total_nt.is_finite() && f[0].total_nt >= f[0].horizontal_nt);
            }
        }
    }

    #[test]
    fn centered_aligned_dipole_has_expected_equator_and_pole_limits() {
        let mut g = [[0.0; N]; N];
        g[1][0] = -30_000.0;
        let coeff = (g, [[0.0; N]; N]);
        let p = Point {
            coordinates: Coordinates::Geocentric,
            lat_deg: 0.0,
            lon_deg: 0.0,
            alt_km: 0.0,
        };
        let equator = field(&coeff, p).unwrap();
        assert_eq!(equator.north_nt, 30_000.0);
        assert_eq!(equator.dipole_lat_deg, 0.0);
        assert_eq!(equator.l_dipole, Some(1.0));
        assert!((equator.vertical_cutoff_dipole_gv - 14.33).abs() < 0.01);
        let pole = field(&coeff, Point { lat_deg: 90.0, ..p }).unwrap();
        assert_eq!(pole.down_nt, 60_000.0);
        assert_eq!(pole.dipole_lat_deg, 90.0);
        assert_eq!(pole.l_dipole, None);
        assert_eq!(pole.vertical_cutoff_dipole_gv, 0.0);
    }

    #[test]
    fn rejects_empty_and_invalid_inputs() {
        assert!(
            evaluate(&Input {
                year: 2025.0,
                points: vec![]
            })
            .is_err()
        );
        for year in [1899.0, 2030.1, f64::NAN, f64::INFINITY] {
            assert!(
                evaluate(&Input {
                    year,
                    points: vec![sample()]
                })
                .is_err()
            );
        }
        for p in [
            Point {
                lat_deg: -91.0,
                ..sample()
            },
            Point {
                alt_km: -3000.0,
                ..sample()
            },
            Point {
                lon_deg: f64::NAN,
                ..sample()
            },
            Point {
                alt_km: f64::INFINITY,
                ..sample()
            },
        ] {
            assert!(
                evaluate(&Input {
                    year: 2025.0,
                    points: vec![p]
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
    fn epoch_does_not_extrapolate() {
        let year: f64 = kani::any();
        match epoch(year) {
            Some((i, t)) => {
                assert!((1900.0..=2030.0).contains(&year) && i < 26);
                assert!((0.0..=if i == 25 { 5.0 } else { 1.0 }).contains(&t));
            }
            None => assert!(!(1900.0..=2030.0).contains(&year)),
        }
    }

    fn hypot_range(a: f64, b: f64) -> f64 {
        let value: f64 = kani::any();
        kani::assume(
            value.is_finite() && value >= a.abs().max(b.abs()) && value <= a.abs() + b.abs(),
        );
        value
    }

    #[kani::proof]
    #[kani::stub(f64::hypot, hypot_range)]
    fn bounded_components_have_finite_nonnegative_magnitudes() {
        let x = f64::from(kani::any::<i16>());
        let y = f64::from(kani::any::<i16>());
        let z = f64::from(kani::any::<i16>());
        let (h, f) = magnitudes(x, y, z);
        assert!(h.is_finite() && h >= 0.0 && f.is_finite() && f >= h);
    }

    #[kani::proof]
    fn coordinate_validation_rejects_nonfinite_components() {
        let p = Point {
            coordinates: Coordinates::Geocentric,
            lat_deg: kani::any(),
            lon_deg: kani::any(),
            alt_km: kani::any(),
        };
        if valid(p) {
            assert!(
                (-90.0..=90.0).contains(&p.lat_deg)
                    && p.lon_deg.is_finite()
                    && p.alt_km.is_finite()
            );
        }
    }
}
