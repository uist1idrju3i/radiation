use crate::{Estimate, Row};

#[derive(Clone, Copy, Debug)]
pub struct Weibull {
    sigma_sat: f64,
    threshold: f64,
    width: f64,
    shape: f64,
}

impl Weibull {
    pub fn new(sigma_sat: f64, threshold: f64, width: f64, shape: f64) -> Option<Self> {
        ([sigma_sat, threshold, width, shape]
            .into_iter()
            .all(f64::is_finite)
            && sigma_sat > 0.0
            && threshold >= 0.0
            && width > 0.0
            && shape > 0.0)
            .then_some(Self {
                sigma_sat,
                threshold,
                width,
                shape,
            })
    }

    pub fn parameters(self) -> [f64; 4] {
        [self.sigma_sat, self.threshold, self.width, self.shape]
    }

    pub fn evaluate(self, energy: f64) -> f64 {
        if energy <= self.threshold {
            return 0.0;
        }
        self.sigma_sat * -(-((energy - self.threshold) / self.width).powf(self.shape)).exp_m1()
    }
}

pub fn reference_fit(rows: &[Row]) -> Option<Weibull> {
    let points: Vec<_> = rows
        .iter()
        .filter_map(|row| match row.estimate {
            Estimate::Measured(sigma) if sigma.get() > 0.0 => {
                Some((row.condition.energy.get(), sigma.get().ln()))
            }
            _ => None,
        })
        .collect();
    let first = points.iter().map(|&(e, _)| e).reduce(f64::min)?;
    let last = points.iter().map(|&(e, _)| e).reduce(f64::max)?;
    if first == last {
        return None;
    }
    let mut best = None;
    let mut best_loss = f64::INFINITY;
    for shape in [1.0, 0.5, 0.75, 1.5, 2.0, 3.0, 4.0] {
        for fraction in [0.0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 0.95] {
            for scale in [1.0, 0.125, 0.25, 0.5, 2.0, 4.0, 8.0] {
                let threshold = first * fraction;
                let width = (last - first) * scale;
                let Some(model) = Weibull::new(1.0, threshold, width, shape) else {
                    continue;
                };
                let residual =
                    |&(energy, log_sigma): &(f64, f64)| log_sigma - model.evaluate(energy).ln();
                let amplitude = points.iter().map(residual).sum::<f64>() / points.len() as f64;
                let loss = points
                    .iter()
                    .map(|point| (residual(point) - amplitude).powi(2))
                    .sum::<f64>();
                if loss < best_loss
                    && let Some(model) = Weibull::new(amplitude.exp(), threshold, width, shape)
                {
                    best_loss = loss;
                    best = Some(model);
                }
            }
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_threshold_monotonicity_and_saturation() {
        let curve = Weibull::new(2e-6, 10.0, 5.0, 2.0).unwrap();
        assert_eq!(curve.evaluate(9.0), 0.0);
        assert_eq!(curve.evaluate(10.0), 0.0);
        assert!((curve.evaluate(15.0) - 2e-6 * (1.0 - (-1.0_f64).exp())).abs() < 1e-20);
        assert!(
            (10..100).all(|e| curve.evaluate(f64::from(e)) <= curve.evaluate(f64::from(e + 1)))
        );
        assert_eq!(curve.evaluate(1e6), 2e-6);
        assert!(Weibull::new(1.0, 0.0, 1.0, 1.0).unwrap().evaluate(1e-20) > 0.0);
    }

    #[test]
    fn rejects_invalid_parameters_and_empty_fit() {
        for [sat, threshold, width, shape] in [
            [0.0, 0.0, 1.0, 1.0],
            [1.0, -1.0, 1.0, 1.0],
            [1.0, 0.0, 0.0, 1.0],
            [1.0, 0.0, 1.0, -1.0],
            [f64::NAN, 0.0, 1.0, 1.0],
            [1.0, 0.0, f64::INFINITY, 1.0],
        ] {
            assert!(Weibull::new(sat, threshold, width, shape).is_none());
        }
        assert!(reference_fit(&[]).is_none());
    }
}
