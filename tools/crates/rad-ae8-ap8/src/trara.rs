use std::sync::OnceLock;

use crate::MAX_L;

struct Energy {
    mev: f64,
    shells: Vec<Shell>,
}

struct Shell {
    l: i32,
    log: f64,
    increments: Vec<i32>,
}

pub(crate) struct Map {
    energies: Vec<Energy>,
    l_scale: f64,
    b_scale: f64,
    flux_scale: f64,
    step: f64,
}

fn fields(line: &str) -> impl Iterator<Item = Option<i32>> {
    line.as_bytes()
        .get(1..)
        .unwrap_or_default()
        .chunks(6)
        .map(|field| std::str::from_utf8(field).ok()?.trim().parse().ok())
}

impl Map {
    pub(crate) fn decode(text: &str) -> Option<Self> {
        let mut lines = text.lines();
        let [
            _,
            steps,
            _,
            energy_scale,
            l_scale,
            b_scale,
            flux_scale,
            count,
        ]: [i32; 8] = fields(lines.next()?)
            .collect::<Option<Vec<_>>>()?
            .try_into()
            .ok()?;
        let data = lines.flat_map(fields).collect::<Option<Vec<_>>>()?;
        if data.len() != usize::try_from(count).ok()?
            || [steps, energy_scale, l_scale, b_scale, flux_scale]
                .iter()
                .any(|&x| x <= 0)
        {
            return None;
        }
        let mut energies: Vec<Energy> = Vec::new();
        let mut rest = data.as_slice();
        while *rest.first()? != 0 {
            let size = usize::try_from(rest[0]).ok()?;
            let current = rest.get(..size)?;
            rest = rest.get(size..)?;
            let mev = f64::from(*current.get(1)?) / f64::from(energy_scale);
            if mev <= 0.0 || energies.last().is_some_and(|e| e.mev >= mev) {
                return None;
            }
            let mut shells: Vec<Shell> = Vec::new();
            let mut records = current.get(2..)?;
            while let Some(&n) = records.first() {
                let n = usize::try_from(n).ok()?;
                let record = records.get(..n)?;
                let l = *record.get(1)?;
                let log = f64::from(*record.get(2)?);
                let increments = record.get(3..)?;
                if log < 0.0 || increments.iter().any(|&v| v < 0) {
                    return None;
                }
                shells.push(Shell {
                    l,
                    log,
                    increments: increments.to_vec(),
                });
                records = records.get(n..)?;
            }
            if shells.first()?.l != 0 || shells.last()?.l != 32767 {
                return None;
            }
            energies.push(Energy { mev, shells });
        }
        if energies.len() < 2 || rest.iter().any(|&v| v != 0) {
            return None;
        }
        Some(Self {
            energies,
            l_scale: l_scale.into(),
            b_scale: b_scale.into(),
            flux_scale: flux_scale.into(),
            step: f64::from(flux_scale / steps),
        })
    }

    pub(crate) fn range(&self) -> (f64, f64) {
        (
            self.energies[0].mev,
            self.energies[self.energies.len() - 1].mev,
        )
    }

    pub(crate) fn at_position(&self, l: f64, b: f64) -> Vec<f64> {
        let nl = (l.min(MAX_L) * self.l_scale).trunc();
        let nb = ((b - 1.0) * self.b_scale).trunc();
        self.energies
            .iter()
            .map(|e| {
                let i = e.shells.iter().take_while(|s| f64::from(s.l) <= nl).count();
                if i == 0 || i == e.shells.len() || !nb.is_finite() {
                    0.0
                } else {
                    trara2(&e.shells[i - 1], &e.shells[i], nl, nb, self.step).unwrap_or(0.0)
                        / self.flux_scale
                }
            })
            .collect()
    }

    pub(crate) fn log_flux(&self, logs: &[f64], e: f64) -> Option<f64> {
        let hi = self.energies.partition_point(|node| node.mev < e).max(1);
        let lo = hi - 1;
        let between = |a: usize, b: usize| {
            let x = self.energies[a].mev;
            let y = self.energies[b].mev;
            logs[a] + (logs[b] - logs[a]) * (e - x) / (y - x)
        };
        let mut log = between(lo, hi);
        if logs[hi] == 0.0 && lo > 0 {
            log = log.min(between(lo - 1, lo));
        }
        (log.is_finite() && log > 0.0).then_some(log)
    }
}

pub(crate) fn model_map(model: crate::Model) -> Option<&'static Map> {
    static MODELS: [OnceLock<Option<Map>>; 4] = [const { OnceLock::new() }; 4];
    MODELS[model as usize]
        .get_or_init(|| Map::decode(model.source()))
        .as_ref()
}

struct Cursor<'a> {
    shell: &'a Shell,
    x: f64,
    y: f64,
    dx: f64,
    next: usize,
}

impl<'a> Cursor<'a> {
    fn new(shell: &'a Shell) -> Self {
        Self {
            shell,
            x: 0.0,
            y: shell.log,
            dx: 0.0,
            next: 0,
        }
    }

    fn advance(&mut self, step: f64) -> Option<()> {
        self.dx = f64::from(*self.shell.increments.get(self.next)?);
        self.y -= step;
        self.x += self.dx;
        self.next += 1;
        Some(())
    }

    fn before(shell: &'a Shell, nb: f64, step: f64) -> Option<Self> {
        let mut current = Self::new(shell);
        for &increment in &shell.increments {
            current.dx = f64::from(increment);
            if current.x + current.dx > nb {
                return Some(current);
            }
            current.advance(step)?;
        }
        None
    }

    fn slope(&self) -> f64 {
        if self.x != 0.0 {
            self.y / self.x
        } else if self.y < 0.0 {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        }
    }

    fn intersection(&self, slope: f64, step: f64) -> f64 {
        let denominator = self.dx / step * slope + 1.0;
        if denominator == 0.0 {
            f64::INFINITY
        } else {
            (self.y / step * self.dx + self.x) / denominator
        }
    }
}

fn trara2(left: &Shell, right: &Shell, nl: f64, nb: f64, step: f64) -> Option<f64> {
    if left.increments.is_empty() && right.increments.is_empty() {
        return None;
    }
    let (mut a, mut b) = if right.log > left.log {
        (left, right)
    } else {
        (right, left)
    };
    let mut first = Cursor::new(a);
    let mut second = Cursor::new(b);
    let mut anchor = None;
    if !a.increments.is_empty() {
        if let Some(before) = Cursor::before(b, nb, step) {
            if before.next > 0 {
                second = before;
                let slope = second.slope();
                let mut cross;
                loop {
                    first.advance(step)?;
                    cross = first.intersection(slope, step);
                    if cross <= first.x || first.next == a.increments.len() {
                        break;
                    }
                }
                if cross <= second.x {
                    if cross > first.x {
                        return None;
                    }
                    anchor = Some((cross, slope));
                } else {
                    first = Cursor::new(a);
                    second = Cursor::new(b);
                }
            }
        } else {
            std::mem::swap(&mut a, &mut b);
            Cursor::before(b, nb, step)?;
            first = Cursor::new(a);
            second = Cursor::new(b);
        }
    }
    let width = f64::from(b.l - a.l);
    if width == 0.0 {
        return None;
    }
    let t = (nl - f64::from(a.l)) / width;
    let mix = |x, y| x + (y - x) * t;
    let (mut previous_x, mut previous_y) = if let Some((cross, slope)) = anchor {
        let x = mix(cross, second.x);
        (x, x * slope)
    } else {
        if !a.increments.is_empty() {
            first.advance(step)?;
        }
        (0.0, mix(a.log, b.log))
    };
    second.advance(step)?;
    loop {
        let s1 = if a.increments.is_empty() {
            -900_000.0
        } else {
            first.slope()
        };
        let s2 = second.slope();
        let advance_second = s1 < s2;
        let (x, slope) = if advance_second {
            (mix(first.intersection(s2, step), second.x), s2)
        } else {
            (mix(first.x, second.intersection(s1, step)), s1)
        };
        let y = x * slope;
        if x >= nb {
            let width = x - previous_x;
            if width < 1e-10 {
                return None;
            }
            let log = previous_y + (y - previous_y) * ((nb - previous_x) / width);
            return log.is_finite().then_some(log.max(0.0));
        }
        previous_x = x;
        previous_y = y;
        if advance_second {
            second.advance(step)?;
        } else {
            first.advance(step)?;
        }
    }
}
