#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};

pub const VERSION: &str = "NIST STAR 1.2";
const MAX_ENERGIES: usize = 64;
const DATA: &[u8] = include_bytes!("tables.bin");

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Particle {
    Electron,
    Proton,
    Alpha,
}

impl Particle {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Electron => "electron",
            Self::Proton => "proton",
            Self::Alpha => "alpha",
        }
    }

    pub fn model(self) -> &'static str {
        match self {
            Self::Electron => "ESTAR",
            Self::Proton => "PSTAR",
            Self::Alpha => "ASTAR",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Material {
    Al,
    Si,
    Water,
}

impl Material {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Al => "al",
            Self::Si => "si",
            Self::Water => "water",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Al => "Al",
            Self::Si => "Si",
            Self::Water => "水（液体）",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Degrader {
    pub thickness_mm: Option<f64>,
    pub areal_density_g_cm2: Option<f64>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Input {
    pub particle: Particle,
    pub material: Material,
    pub energies_mev: Vec<f64>,
    pub degrader: Option<Degrader>,
}

#[derive(Clone, Copy, Debug)]
pub struct Point {
    pub energy_mev: f64,
    pub stopping_mev_cm2_g: f64,
    pub csda_g_cm2: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Evaluated,
    Stopped,
    BelowDomain,
}

impl Status {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Evaluated => "evaluated",
            Self::Stopped => "stopped",
            Self::BelowDomain => "below_domain",
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Residual {
    pub energy_mev: Option<f64>,
    pub csda_g_cm2: f64,
    pub status: Status,
}

#[derive(Debug, Serialize)]
pub struct Row {
    pub energy_mev: f64,
    pub stopping_mev_cm2_g: f64,
    pub csda_g_cm2: f64,
    pub csda_mm: f64,
    pub residual: Option<Residual>,
}

#[derive(Debug, Serialize)]
pub struct ResultSet {
    pub model: &'static str,
    pub version: &'static str,
    pub density_g_cm3: f64,
    pub min_energy_mev: f64,
    pub max_energy_mev: f64,
    pub degrader_g_cm2: Option<f64>,
    pub rows: Vec<Row>,
    #[serde(skip)]
    pub curve: Vec<Point>,
}

fn read_f64(bytes: &[u8]) -> Option<f64> {
    Some(f64::from_le_bytes(bytes.try_into().ok()?))
}

fn table(particle: Particle, material: Material) -> Option<(f64, Vec<Point>)> {
    let mut data = DATA;
    for i in 0..=particle as usize * 3 + material as usize {
        let (header, rest) = data.split_at_checked(10)?;
        let count = usize::from(u16::from_le_bytes([header[0], header[1]]));
        let (rows, remaining) = rest.split_at_checked(count * 24)?;
        if i == particle as usize * 3 + material as usize {
            let (records, _) = rows.as_chunks::<24>();
            let points = records
                .iter()
                .map(|row| {
                    Some(Point {
                        energy_mev: read_f64(&row[..8])?,
                        stopping_mev_cm2_g: read_f64(&row[8..16])?,
                        csda_g_cm2: read_f64(&row[16..])?,
                    })
                })
                .collect::<Option<Vec<_>>>()?;
            return Some((read_f64(&header[2..])?, points));
        }
        data = remaining;
    }
    None
}

fn offset(x: f64, low: f64, high: f64) -> Option<f64> {
    (low <= x && x <= high && low > 0.0 && high.is_finite() && low < high && low.ln() < high.ln())
        .then(|| (x.ln() - low.ln()) / (high.ln() - low.ln()))
}

fn blend(t: f64, low: f64, high: f64) -> f64 {
    let a = low.ln();
    let b = high.ln();
    (a + t * (b - a)).exp().clamp(low.min(high), low.max(high))
}

fn lookup(points: &[Point], x: f64, inverse: bool) -> Option<Point> {
    let coordinate = |p: Point| if inverse { p.csda_g_cm2 } else { p.energy_mev };
    let index = points.partition_point(|p| coordinate(*p) < x);
    let &right = points.get(index)?;
    if coordinate(right) == x {
        return Some(right);
    }
    let &left = points.get(index.checked_sub(1)?)?;
    let t = offset(x, coordinate(left), coordinate(right))?;
    Some(Point {
        energy_mev: if inverse {
            blend(t, left.energy_mev, right.energy_mev)
        } else {
            x
        },
        stopping_mev_cm2_g: blend(t, left.stopping_mev_cm2_g, right.stopping_mev_cm2_g),
        csda_g_cm2: if inverse {
            x
        } else {
            blend(t, left.csda_g_cm2, right.csda_g_cm2)
        },
    })
}

fn areal_density(degrader: Degrader, density: f64) -> Option<f64> {
    let valid = |x: f64| x.is_finite() && x >= 0.0;
    match (degrader.thickness_mm, degrader.areal_density_g_cm2) {
        (Some(mm), None) if valid(mm) => {
            let mass = mm / 10.0 * density;
            (mass.is_finite() && (mm == 0.0 || mass > 0.0)).then_some(mass)
        }
        (None, Some(mass)) if valid(mass) => Some(mass),
        _ => None,
    }
}

fn residual(points: &[Point], incident: Point, areal: f64, stopped: bool) -> Residual {
    let (energy_mev, csda_g_cm2, status) = if stopped || areal >= incident.csda_g_cm2 {
        (Some(0.0), 0.0, Status::Stopped)
    } else if areal == 0.0 {
        (
            Some(incident.energy_mev),
            incident.csda_g_cm2,
            Status::Evaluated,
        )
    } else {
        let remaining = incident.csda_g_cm2 - areal;
        match lookup(points, remaining, true) {
            Some(p) => (
                Some(p.energy_mev.min(incident.energy_mev)),
                remaining,
                Status::Evaluated,
            ),
            None => (None, remaining, Status::BelowDomain),
        }
    };
    Residual {
        energy_mev,
        csda_g_cm2,
        status,
    }
}

pub fn evaluate(input: &Input) -> Result<ResultSet, String> {
    if !(1..=MAX_ENERGIES).contains(&input.energies_mev.len()) {
        return Err(format!(
            "エネルギーは1～{MAX_ENERGIES}件で入力してください。"
        ));
    }
    let (density, points) =
        table(input.particle, input.material).ok_or("参照表を読み込めません。")?;
    let (first, last) = points
        .first()
        .zip(points.last())
        .ok_or("参照表が空です。")?;
    let degrader_g_cm2 = input
        .degrader
        .map(|d| {
            areal_density(d, density)
                .ok_or("ディグレーダーには厚さまたは面密度の非負値を一つ入力してください。")
        })
        .transpose()?;
    let rows = input
        .energies_mev
        .iter()
        .enumerate()
        .map(|(i, &x)| {
            let p = lookup(&points, x, false).ok_or_else(|| {
                format!(
                    "行{}：エネルギーは {}～{} MeV の範囲で入力してください。",
                    i + 1,
                    first.energy_mev,
                    last.energy_mev
                )
            })?;
            let mm = p.csda_g_cm2 / density * 10.0;
            let stopped = input
                .degrader
                .and_then(|d| d.thickness_mm)
                .is_some_and(|d| d >= mm);
            Ok(Row {
                energy_mev: x,
                stopping_mev_cm2_g: p.stopping_mev_cm2_g,
                csda_g_cm2: p.csda_g_cm2,
                csda_mm: mm,
                residual: degrader_g_cm2.map(|a| residual(&points, p, a, stopped)),
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(ResultSet {
        model: input.particle.model(),
        version: VERSION,
        density_g_cm3: density,
        min_energy_mev: first.energy_mev,
        max_energy_mev: last.energy_mev,
        degrader_g_cm2,
        rows,
        curve: points,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Input {
        Input {
            particle: Particle::Proton,
            material: Material::Al,
            energies_mev: vec![10.0],
            degrader: None,
        }
    }

    #[test]
    fn table_is_positive_with_strictly_increasing_energy_and_range() {
        for particle in [Particle::Electron, Particle::Proton, Particle::Alpha] {
            for material in [Material::Al, Material::Si, Material::Water] {
                let (density, p) = table(particle, material).unwrap();
                assert!(density.is_finite() && density > 0.0);
                assert!(p.len() >= 2);
                assert!(p.iter().all(|p| {
                    [p.energy_mev, p.csda_g_cm2, p.stopping_mev_cm2_g]
                        .iter()
                        .all(|x| x.is_finite() && *x > 0.0)
                }));
                assert!(p.windows(2).all(
                    |a| a[0].energy_mev < a[1].energy_mev && a[0].csda_g_cm2 < a[1].csda_g_cm2
                ));
            }
        }
    }

    #[test]
    fn agrees_with_pstar_al_and_distinguishes_residual_states() {
        let mut input = sample();
        let no_degrader = evaluate(&input).unwrap();
        let row = &no_degrader.rows[0];
        assert_eq!(row.csda_g_cm2, 0.1705);
        assert_eq!(row.stopping_mev_cm2_g, 33.76);
        assert!((row.csda_mm - 0.1705 / 2.6989 * 10.0).abs() < 1e-14);
        assert!(row.residual.is_none());
        for (thickness_mm, areal_density_g_cm2, state, energy) in [
            (None, Some(0.0), Status::Evaluated, Some(10.0)),
            (Some(row.csda_mm), None, Status::Stopped, Some(0.0)),
            (None, Some(0.170499999), Status::BelowDomain, None),
        ] {
            input.degrader = Some(Degrader {
                thickness_mm,
                areal_density_g_cm2,
            });
            let result = evaluate(&input).unwrap();
            let residual = result.rows[0].residual.as_ref().unwrap();
            assert_eq!((residual.status, residual.energy_mev), (state, energy));
        }
        input.degrader = Some(Degrader {
            thickness_mm: None,
            areal_density_g_cm2: Some(0.1),
        });
        let result = evaluate(&input).unwrap();
        let r = result.rows[0].residual.as_ref().unwrap();
        let e = r.energy_mev.unwrap();
        assert!(e > 0.0 && e < 10.0);
        input.energies_mev = vec![e];
        input.degrader = None;
        assert!((evaluate(&input).unwrap().rows[0].csda_g_cm2 - r.csda_g_cm2).abs() < 1e-14);
    }

    #[test]
    fn plot_curve_retains_every_table_node() {
        let mut input = sample();
        input.energies_mev = vec![1_500.0];
        let result = evaluate(&input).unwrap();
        let (_, table) = table(input.particle, input.material).unwrap();
        assert_eq!(result.curve.len(), table.len());
        for (actual, expected) in result.curve.iter().zip(table) {
            assert_eq!(actual.energy_mev, expected.energy_mev);
            assert_eq!(actual.stopping_mev_cm2_g, expected.stopping_mev_cm2_g);
            assert_eq!(actual.csda_g_cm2, expected.csda_g_cm2);
        }
        let row = &result.rows[0];
        let plotted = lookup(&result.curve, row.energy_mev, false).unwrap();
        assert_eq!(plotted.stopping_mev_cm2_g, row.stopping_mev_cm2_g);
        assert_eq!(plotted.csda_g_cm2, row.csda_g_cm2);
    }

    #[test]
    fn rejects_empty_invalid_and_out_of_domain_inputs() {
        let mut input = sample();
        for energies in [
            vec![],
            vec![f64::NAN],
            vec![f64::INFINITY],
            vec![0.0],
            vec![0.000999],
            vec![10_000.001],
            vec![10.0; 65],
        ] {
            input.energies_mev = energies;
            assert!(evaluate(&input).is_err());
        }
        input.energies_mev = vec![0.001, 10_000.0];
        assert!(evaluate(&input).is_ok());
        for (mm, mass) in [
            (None, None),
            (Some(-1.0), None),
            (Some(1.0), Some(0.0)),
            (None, Some(f64::INFINITY)),
        ] {
            input.degrader = Some(Degrader {
                thickness_mm: mm,
                areal_density_g_cm2: mass,
            });
            assert!(evaluate(&input).is_err());
        }
    }
}

#[cfg(kani)]
mod proofs {
    use super::*;

    #[kani::proof]
    fn thickness_validation_is_finite_and_nonnegative() {
        let mm: f64 = kani::any();
        let value = areal_density(
            Degrader {
                thickness_mm: Some(mm),
                areal_density_g_cm2: None,
            },
            2.6989,
        );
        match value {
            Some(x) => assert!(mm.is_finite() && mm >= 0.0 && x.is_finite() && x >= 0.0),
            None => assert!(!mm.is_finite() || mm < 0.0 || (mm > 0.0 && mm / 10.0 * 2.6989 == 0.0)),
        }
    }

    #[kani::proof]
    fn grid_endpoints_are_returned_without_extrapolation() {
        let upper: bool = kani::any();
        let points = [
            Point {
                energy_mev: 1.0,
                stopping_mev_cm2_g: 4.0,
                csda_g_cm2: 1.0,
            },
            Point {
                energy_mev: 4.0,
                stopping_mev_cm2_g: 1.0,
                csda_g_cm2: 4.0,
            },
        ];
        let endpoint = if upper { 4.0 } else { 1.0 };
        let p = lookup(&points, endpoint, false).unwrap();
        assert_eq!(p.energy_mev, endpoint);
        assert!(p.csda_g_cm2.is_finite() && (1.0..=4.0).contains(&p.csda_g_cm2));
        assert!(p.stopping_mev_cm2_g.is_finite() && (1.0..=4.0).contains(&p.stopping_mev_cm2_g));
        assert!(lookup(&points, 0.0, false).is_none());
        assert!(lookup(&points, 5.0, false).is_none());
        assert!(lookup(&points, f64::NAN, false).is_none());
        assert!(lookup(&points, f64::INFINITY, false).is_none());
    }
}
