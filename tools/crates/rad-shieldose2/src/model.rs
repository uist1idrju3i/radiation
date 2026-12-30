use crate::{Detector, Geometry, Input, Nuclear, Row, SpectrumPoint, spline::Spline};

const TABLES: &[u8] = include_bytes!("tables.bin");
const RADCON: f64 = 1.6021892e-8_f32 as f64;
const ENMU: f64 = 0.03_f32 as f64;
const MESH: usize = 301;

struct Cursor(usize);

impl Cursor {
    fn get(&mut self, count: usize) -> Vec<f64> {
        let offset = self.0;
        self.0 += 8 * count;
        TABLES[offset..self.0]
            .as_chunks::<8>()
            .0
            .iter()
            .map(|&b| f64::from_le_bytes(b))
            .collect()
    }
}

fn log(values: &[f64]) -> Vec<f64> {
    values.iter().map(|v| v.ln()).collect()
}

fn columns<'a>(x: &'a [f64], source: &[f64], logged: bool, cubic: bool) -> Vec<Spline<'a>> {
    source
        .chunks_exact(x.len())
        .map(|column| Spline::new(x, if logged { log(column) } else { column.to_vec() }, cubic))
        .collect()
}

fn spectrum(points: &[SpectrumPoint]) -> (Vec<f64>, Vec<f64>, Vec<f64>, f64) {
    let x: Vec<_> = points.iter().map(|p| p.energy_mev.ln()).collect();
    let y: Vec<_> = points.iter().map(|p| p.differential.ln()).collect();
    let start = points[0].energy_mev;
    let end = points[points.len() - 1].energy_mev;
    let dx = (end / start).ln() / (MESH - 1) as f64;
    let spline = Spline::new(&x, y, true);
    let grid: Vec<_> = (0..MESH).map(|i| x[0] + i as f64 * dx).collect();
    let energies: Vec<_> = grid.iter().map(|&v| v.exp()).collect();
    let weighted: Vec<_> = grid
        .iter()
        .zip(&energies)
        .map(|(&v, e)| e * spline.at(v.clamp(x[0], x[x.len() - 1])).exp())
        .collect();
    (grid, energies, weighted, dx)
}

fn integral(values: &[f64], dx: f64, duration: f64) -> f64 {
    let mut odd = 0.0;
    let mut even = 0.0;
    for i in (1..MESH - 1).step_by(2) {
        odd += values[i];
    }
    for i in (2..MESH - 1).step_by(2) {
        even += values[i];
    }
    let sum = values[0] + 4.0 * odd + 2.0 * even + values[MESH - 1];
    (duration * RADCON * (dx / 3.0) / 4.0) * sum
}

struct ProtonTables {
    ep: Vec<f64>,
    rp: Vec<f64>,
    tepn: Vec<f64>,
    fepn: Vec<f64>,
    tp: Vec<f64>,
    zrp: Vec<f64>,
    dalp: Vec<f64>,
    dratp: Vec<f64>,
}

fn proton_tables(cursor: &mut Cursor, nuclear: Nuclear, detector: Detector) -> ProtonTables {
    let ep = log(&cursor.get(133));
    let rp = log(&cursor.get(133));
    let tepn = log(&cursor.get(28));
    let fepn = cursor.get(28);
    let tp = log(&cursor.get(49));
    let zrp = cursor.get(51);
    let size = tp.len() * zrp.len();
    let start = cursor.0;
    cursor.0 += usize::from(!matches!(nuclear, Nuclear::None)) * size * 8;
    let dalp = cursor.get(size);
    cursor.0 = start + (2 + detector as usize) * size * 8;
    let dratp = cursor.get(size);
    cursor.0 = start + 13 * size * 8;
    ProtonTables {
        ep,
        rp,
        tepn,
        fepn,
        tp,
        zrp,
        dalp,
        dratp,
    }
}

fn proton(
    t: &ProtonTables,
    input: &Input,
    points: &[SpectrumPoint],
    z: &[f64],
    duration: f64,
) -> Vec<f64> {
    if points.is_empty() {
        return vec![0.0; z.len()];
    }
    let range = Spline::new(&t.ep, t.rp.clone(), true);
    let neutron = Spline::new(&t.tepn, t.fepn.clone(), true);
    let response = columns(&t.tp, &t.dalp, true, true);
    let ratios = columns(&t.tp, &t.dratp, false, true);
    let (grid, energies, flux, dx) = spectrum(points);
    let mut values = vec![[0.0; MESH]; z.len()];
    let neutron_transport = matches!(input.nuclear, Nuclear::ChargedAndNeutrons);
    let aluminum = matches!(input.detector, Detector::Al);
    let last = t.tp.len() - 1;
    for (i, (&x, &energy)) in grid.iter().zip(&energies).enumerate() {
        let r = range.at(x).exp();
        let din: Vec<_> = response
            .iter()
            .zip(&ratios)
            .enumerate()
            .map(|(j, (response, ratio))| {
                let offset = j * t.tp.len();
                if x >= t.tp[last] {
                    t.dalp[offset + last].ln() + t.dratp[offset + last].ln()
                } else if x <= t.tp[0] {
                    t.dalp[offset].ln() + t.dratp[offset].ln()
                } else {
                    response.at(x) + if aluminum { 0.0 } else { ratio.at(x).ln() }
                }
            })
            .collect();
        let scaled = Spline::new(&t.zrp, din, true);
        for (j, &depth) in z.iter().enumerate() {
            let scaled_depth = depth / r;
            let mut value = if scaled_depth < t.zrp[t.zrp.len() - 1] {
                energy * scaled.at(scaled_depth).exp() / r
            } else {
                0.0
            };
            if neutron_transport && x > t.tepn[0] {
                value += (energy * neutron.at(x) * ENMU) * (-ENMU * depth).exp();
            }
            values[j][i] = flux[i] * value;
        }
    }
    values.iter().map(|v| integral(v, dx, duration)).collect()
}

struct ElectronTables {
    ee: Vec<f64>,
    re: Vec<f64>,
    ye: Vec<f64>,
    te: Vec<f64>,
    ar: Vec<f64>,
    rs: Vec<f64>,
    bs: Vec<f64>,
    zre: Vec<f64>,
    zs: Vec<f64>,
    zb: Vec<f64>,
    dale: Vec<f64>,
    dalb: Vec<f64>,
    drate: Vec<f64>,
    dratb: Vec<f64>,
}

fn electron_tables(cursor: &mut Cursor, detector: Detector) -> ElectronTables {
    let ee = log(&cursor.get(81));
    let re = log(&cursor.get(81));
    let ye = log(&cursor.get(81));
    let te = log(&cursor.get(14));
    let ar = log(&cursor.get(14));
    let rs = log(&cursor.get(14));
    let bs = cursor.get(34);
    let zre = cursor.get(51);
    let zs = log(&cursor.get(37));
    let zb = log(&cursor.get(47));
    let dale = cursor.get(14 * 34);
    let dalb = cursor.get(14 * 37);
    cursor.0 += detector as usize * 2 * 14 * (51 + 47) * 8;
    let drate = cursor.get(2 * 14 * 51);
    let dratb = cursor.get(2 * 14 * 47);
    ElectronTables {
        ee,
        re,
        ye,
        te,
        ar,
        rs,
        bs,
        zre,
        zs,
        zb,
        dale,
        dalb,
        drate,
        dratb,
    }
}

fn electrons(
    t: &ElectronTables,
    input: &Input,
    z: &[f64],
    finite_slab: bool,
) -> (Vec<f64>, Vec<f64>) {
    if input.electrons.is_empty() {
        return (vec![0.0; z.len()], vec![0.0; z.len()]);
    }
    let range = Spline::new(&t.ee, t.re.clone(), true);
    let yield_ = Spline::new(&t.ee, t.ye.clone(), true);
    let rscale = Spline::new(&t.te, t.rs.clone(), true);
    let amplitude = Spline::new(&t.te, t.ar.clone(), true);
    let e_response = columns(&t.te, &t.dale, true, false);
    let b_response = columns(&t.te, &t.dalb, true, false);
    let geom = usize::from(finite_slab);
    let e_ratios = columns(&t.te, &t.drate[geom * 14 * 51..][..14 * 51], false, false);
    let b_ratios = columns(&t.te, &t.dratb[geom * 14 * 47..][..14 * 47], false, false);
    let al_halfspace = matches!(input.detector, Detector::Al) && !finite_slab;
    let (mut e_values, mut b_values) = (vec![[0.0; MESH]; z.len()], vec![[0.0; MESH]; z.len()]);
    let (grid, energies, flux, dx) = spectrum(&input.electrons);
    let last = t.te.len() - 1;
    for (i, (&x, &e)) in grid.iter().zip(&energies).enumerate() {
        let r = range.at(x).exp();
        let scaled_range = r * rscale.at(x).exp();
        let amp = amplitude.at(x).exp();
        let brems_yield = yield_.at(x).exp();
        let clamped = x.clamp(t.te[0], t.te[last]);
        let e_dose = Spline::new(
            &t.bs,
            e_response.iter().map(|s| s.at(clamped)).collect(),
            true,
        );
        let b_dose = Spline::new(
            &t.zs,
            b_response.iter().map(|s| s.at(clamped)).collect(),
            false,
        );
        let ratio_values = |ratios: &[Spline<'_>], raw: &[f64]| -> Vec<f64> {
            ratios
                .iter()
                .enumerate()
                .map(|(j, s)| {
                    if al_halfspace {
                        1.0
                    } else if x <= t.te[0] {
                        raw[j * 14]
                    } else if x >= t.te[last] {
                        raw[j * 14 + last]
                    } else {
                        s.at(x).max(0.0)
                    }
                })
                .collect()
        };
        let e_convert = ratio_values(&e_ratios, &t.drate[geom * 14 * 51..]);
        let b_convert = ratio_values(&b_ratios, &t.dratb[geom * 14 * 47..]);
        let e_last = e_convert[e_convert.len() - 1];
        let b_last = b_convert[b_convert.len() - 1];
        let e_ratio = Spline::new(&t.zre, e_convert, true);
        let b_ratio = Spline::new(&t.zb, b_convert, false);
        for (j, &depth) in z.iter().enumerate() {
            let scaled_depth = depth / scaled_range;
            let rdepth = depth / r;
            let log_depth = depth.ln();
            let direct = if scaled_depth < t.bs[t.bs.len() - 1] {
                let v = e * e_dose.at(scaled_depth).exp() * amp / scaled_range;
                let factor = if rdepth < t.zre[t.zre.len() - 1] {
                    e_ratio.at(rdepth).max(0.0)
                } else {
                    e_last
                };
                v * factor
            } else {
                0.0
            };
            let brems = e * b_dose.at(rdepth.ln()).exp() * brems_yield / r;
            let factor = if log_depth < t.zb[t.zb.len() - 1] {
                b_ratio.at(log_depth).max(0.0)
            } else {
                b_last
            };
            e_values[j][i] = flux[i] * direct;
            b_values[j][i] = flux[i] * (brems * factor);
        }
    }
    let integrate = |values: Vec<[f64; MESH]>| {
        values
            .iter()
            .map(|v| integral(v, dx, input.duration_s))
            .collect()
    };
    (integrate(e_values), integrate(b_values))
}

pub(crate) fn sphere(z_log: &[f64], dose: &[f64]) -> Vec<Option<f64>> {
    let leading = dose.iter().take_while(|&&v| v > 0.0).count();
    let mut result = vec![Some(0.0); dose.len()];
    if leading < 3 {
        result[..leading].fill(None);
    } else {
        let spline = Spline::new(&z_log[..leading], log(&dose[..leading]), true);
        for (i, &value) in dose[..leading].iter().enumerate() {
            result[i] = Some(value * (1.0 - spline.derivative_at_knot(i)));
        }
    }
    result
}

pub(crate) fn calculate(input: &Input, z: &[f64]) -> Result<Vec<Row>, &'static str> {
    let mut cursor = Cursor(0);
    let p = proton_tables(&mut cursor, input.nuclear, input.detector);
    let t = electron_tables(&mut cursor, input.detector);
    let solar = proton(&p, input, &input.solar_protons, z, 1.0);
    let trapped = proton(&p, input, &input.trapped_protons, z, input.duration_s);
    let (electrons, brems) =
        electrons(&t, input, z, matches!(input.geometry, Geometry::FiniteSlab));
    if [&solar, &trapped, &electrons, &brems]
        .into_iter()
        .flatten()
        .any(|v| !v.is_finite())
    {
        return Err("non-finite model result");
    }
    let values = |dose: &[f64]| {
        if matches!(input.geometry, Geometry::Spherical) {
            sphere(&log(z), dose)
        } else {
            dose.iter().copied().map(Some).collect()
        }
    };
    let (s, p, e, b) = (
        values(&solar),
        values(&trapped),
        values(&electrons),
        values(&brems),
    );
    let rows: Vec<_> = z
        .iter()
        .enumerate()
        .map(|(i, &depth_g_cm2)| Row {
            depth_g_cm2,
            solar_protons_rad: s[i],
            trapped_protons_rad: p[i],
            electrons_rad: e[i],
            bremsstrahlung_rad: b[i],
            total_rad: p[i]
                .zip(s[i])
                .zip(e[i])
                .zip(b[i])
                .map(|(((p, s), e), b)| p + s + e + b),
        })
        .collect();
    if rows
        .iter()
        .flat_map(|r| {
            [
                r.solar_protons_rad,
                r.trapped_protons_rad,
                r.electrons_rad,
                r.bremsstrahlung_rad,
                r.total_rad,
            ]
        })
        .flatten()
        .any(|v| !v.is_finite())
    {
        return Err("non-finite model result");
    }
    Ok(rows)
}
