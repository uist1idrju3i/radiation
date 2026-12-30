pub(crate) struct Spline<'a> {
    x: &'a [f64],
    y: Vec<f64>,
    b: Vec<f64>,
    c: Vec<f64>,
    d: Vec<f64>,
}

impl<'a> Spline<'a> {
    pub(crate) fn new(x: &'a [f64], y: Vec<f64>, cubic: bool) -> Self {
        let n = x.len();
        let mut b = vec![0.0; n];
        let mut c = vec![0.0; n];
        let mut d = vec![0.0; n];
        let mut previous = 0.0;
        for i in 0..n - 1 {
            d[i] = x[i + 1] - x[i];
            let slope = (y[i + 1] - y[i]) / d[i];
            b[i] = slope;
            c[i] = slope - previous;
            previous = slope;
        }
        if cubic {
            c[0] = 0.0;
            let (mut s, mut r) = (0.0, 0.0);
            for i in 1..n - 1 {
                c[i] += r * c[i - 1];
                b[i] = 2.0 * (x[i - 1] - x[i + 1]) - r * s;
                s = d[i];
                r = s / b[i];
            }
            for i in (1..n - 1).rev() {
                c[i] = (d[i] * c[i + 1] - c[i]) / b[i];
            }
            for i in 0..n - 1 {
                let s = d[i];
                let r = c[i + 1] - c[i];
                d[i] = r / s;
                c[i] *= 3.0;
                b[i] = (y[i + 1] - y[i]) / s - (c[i] + r) * s;
            }
        } else {
            c.fill(0.0);
            d.fill(0.0);
        }
        Self { x, y, b, c, d }
    }

    pub(crate) fn at(&self, x: f64) -> f64 {
        let i = if self.x[0] < self.x[self.x.len() - 1] {
            self.x.partition_point(|&v| v <= x)
        } else {
            self.x.partition_point(|&v| v > x)
        }
        .saturating_sub(1)
        .min(self.x.len() - 2);
        let q = x - self.x[i];
        ((self.d[i] * q + self.c[i]) * q + self.b[i]) * q + self.y[i]
    }

    pub(crate) fn derivative_at_knot(&self, i: usize) -> f64 {
        if i + 1 < self.x.len() {
            return self.b[i];
        }
        let j = i - 1;
        let dx = self.x[i] - self.x[j];
        self.b[j] + (2.0 * self.c[j] + 3.0 * self.d[j] * dx) * dx
    }
}
