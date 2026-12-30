#![forbid(unsafe_code)]

use rad_see::weibull::Weibull;
use rad_see::{Estimate, Row};
use std::fmt::Write;

const WIDTH: u32 = 760;
const HEIGHT: u32 = 415;
const X0: f64 = 118.0;
const X1: f64 = 690.0;
const Y0: f64 = 55.0;
const Y1: f64 = 325.0;
const INK: &str = "#18283d";
const MEASURED: &str = "#205b9f";
const UPPER: &str = "#a34e00";

fn xml(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

struct Diagram {
    svg: String,
    cells: String,
    id: usize,
}

impl Diagram {
    fn cell(&mut self, value: &str, style: &str, x: f64, y: f64, w: f64, h: f64) {
        self.id += 1;
        writeln!(self.cells,
            r#"<mxCell id="{}" value="{}" style="{style}" parent="1" vertex="1"><mxGeometry x="{x:.3}" y="{y:.3}" width="{w:.3}" height="{h:.3}" as="geometry"/></mxCell>"#,
            self.id, xml(value)).unwrap();
    }

    fn label(&mut self, x: f64, y: f64, value: &str, color: &str) {
        writeln!(
            self.svg,
            r#"<text x="{x:.3}" y="{y:.3}" fill="{color}">{}</text>"#,
            xml(value)
        )
        .unwrap();
        self.cell(value, &format!("text;html=0;align=left;verticalAlign=middle;whiteSpace=nowrap;spacing=0;strokeColor=none;fillColor=none;fontSize=14;fontColor={color};"),
            x, y-16.0, 200.0_f64.min(f64::from(WIDTH)-x), 20.0);
    }

    fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, color: &str) {
        writeln!(
            self.svg,
            r#"<rect x="{x:.3}" y="{y:.3}" width="{w:.3}" height="{h:.3}" fill="{color}"/>"#
        )
        .unwrap();
        self.cell(
            "",
            &format!("shape=rectangle;html=0;strokeColor=none;fillColor={color};"),
            x,
            y,
            w,
            h,
        );
    }

    fn marker(&mut self, x: f64, y: f64, upper: bool) {
        if upper {
            writeln!(
                self.svg,
                r#"<path d="M {:.3},{:.3} h 10 l -5,8 Z" fill="{UPPER}"/>"#,
                x - 5.0,
                y - 4.0
            )
            .unwrap();
            self.cell(
                "",
                &format!(
                    "shape=triangle;direction=south;html=0;strokeColor=none;fillColor={UPPER};"
                ),
                x - 5.0,
                y - 4.0,
                10.0,
                8.0,
            );
        } else {
            writeln!(
                self.svg,
                r#"<circle cx="{x:.3}" cy="{y:.3}" r="4" fill="{MEASURED}"/>"#
            )
            .unwrap();
            self.cell(
                "",
                &format!("shape=ellipse;html=0;strokeColor=none;fillColor={MEASURED};"),
                x - 4.0,
                y - 4.0,
                8.0,
                8.0,
            );
        }
    }

    fn line(&mut self, from: (f64, f64), to: (f64, f64), color: &str, dashed: bool) {
        let (x, y) = from;
        let (a, b) = to;
        let dash = if dashed {
            r#" stroke-dasharray="5 4""#
        } else {
            ""
        };
        writeln!(self.svg, r#"<path d="M {x:.3},{y:.3} L {a:.3},{b:.3}" stroke="{color}" stroke-width="2" fill="none"{dash}/>"#).unwrap();
        self.id += 1;
        let dashed = u8::from(dashed);
        writeln!(self.cells, r#"<mxCell id="{}" style="endArrow=none;strokeColor={color};strokeWidth=2;dashed={dashed};" parent="1" edge="1"><mxGeometry relative="1" as="geometry"><mxPoint x="{x:.3}" y="{y:.3}" as="sourcePoint"/><mxPoint x="{a:.3}" y="{b:.3}" as="targetPoint"/></mxGeometry></mxCell>"#,self.id).unwrap();
    }
}

pub fn fluence_svg(rows: &[rad_see::fluence::Row]) -> String {
    use rad_see::fluence::State;
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let duration = rows.last().map_or(1.0, |row| row.end);
    let flux_max = rows.iter().map(|row| row.segment.flux).fold(0.0, f64::max);
    let fluence_max = rows.last().map_or(0.0, |row| row.incident);
    let x = |value| X0 + (X1 - X0) * (value / duration);
    let flux_y = |value| 143.0 - 84.0 * (value / if flux_max > 0.0 { flux_max } else { 1.0 });
    let fluence_y =
        |value| 296.0 - 93.0 * (value / if fluence_max > 0.0 { fluence_max } else { 1.0 });
    let (mut start, mut incident, mut effective, mut previous_flux) = (0.0, 0.0, 0.0, None);
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(HEIGHT), "#ffffff");
    for row in rows {
        let band = match row.segment.state {
            State::Active => "#e4f3ea",
            State::DeadTime => "#ffe8c9",
            State::Off => "#eef0f3",
        };
        diagram.rect(x(start), 59.0, x(row.end) - x(start), 237.0, band);
        start = row.end;
    }
    start = 0.0;
    for row in rows {
        let level = flux_y(row.segment.flux);
        if let Some(previous) = previous_flux {
            diagram.line((x(start), previous), (x(start), level), INK, false);
        }
        diagram.line((x(start), level), (x(row.end), level), INK, false);
        diagram.line(
            (x(start), fluence_y(incident)),
            (x(row.end), fluence_y(row.incident)),
            UPPER,
            true,
        );
        diagram.line(
            (x(start), fluence_y(effective)),
            (x(row.end), fluence_y(row.effective)),
            MEASURED,
            false,
        );
        (start, incident, effective, previous_flux) =
            (row.end, row.incident, row.effective, Some(level));
    }
    diagram.label(X0, 43.0, "フラックス（cm⁻² s⁻¹）", INK);
    diagram.label(X0, 189.0, "累積フルエンス（cm⁻²）", INK);
    diagram.label(8.0, 71.0, &format!("{flux_max:.3e}"), INK);
    diagram.label(8.0, 213.0, &format!("{fluence_max:.3e}"), INK);
    if rows.is_empty() {
        diagram.label(X0, 270.0, "入力された区間はありません", INK);
    } else {
        diagram.label(X0, 319.0, "0 秒", INK);
        diagram.label(X1 - 125.0, 319.0, &format!("{duration:.3e} 秒"), INK);
    }
    diagram.label(
        X0,
        342.0,
        "背景：緑＝計測中、橙＝不感時間、灰＝ビーム停止",
        INK,
    );
    diagram.label(X0, 359.0, "青の実線：計測中のみ　茶の破線：全入射", INK);
    finish(diagram, "fluence", "フルエンスと照射時間")
}

pub fn see_svg(rows: &[Row], curve: Option<Weibull>) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let points: Vec<_> = rows
        .iter()
        .filter_map(|row| {
            let (cross_section, upper) = match row.estimate {
                Estimate::Unobserved => return None,
                Estimate::Measured(value) => (value.get(), false),
                Estimate::ZeroEvents { upper_limit, .. } => (upper_limit.get(), true),
            };
            Some((row.condition.energy.get(), cross_section, upper))
        })
        .collect();

    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(HEIGHT), "#ffffff");
    diagram.label(25.0, 31.0, "陽子 SEE 断面積・0件上限（cm²/device）", INK);
    diagram.rect(X0, Y0, 1.0, Y1 - Y0, INK);
    diagram.rect(X0, Y1, X1 - X0, 1.0, INK);
    if points.is_empty() && curve.is_none() {
        diagram.label(X0 + 12.0, 170.0, "表示できる観測点がありません", INK);
    } else {
        let mut xmax = points.iter().map(|p| p.0).fold(0.0_f64, f64::max);
        let mut ymax = points.iter().map(|p| p.1).fold(0.0_f64, f64::max);
        if let Some(curve) = curve {
            const COLOR: &str = "#704898";
            let [sat, threshold, width, _] = curve.parameters();
            if xmax <= threshold {
                xmax = (threshold + width * 5.0).min(f64::MAX);
            }
            ymax = ymax.max(sat);
            let point = |energy: f64| {
                (
                    X0 + (X1 - X0) * (energy / xmax),
                    Y1 - (Y1 - Y0) * (curve.evaluate(energy) / ymax),
                )
            };
            if xmax > threshold {
                let mut previous = point(threshold);
                for i in 1..=96 {
                    let energy = threshold + (xmax - threshold) * (f64::from(i) / 96.0);
                    let next = point(energy);
                    diagram.line(previous, next, COLOR, false);
                    previous = next;
                }
            }
            diagram.line((435.0, 370.0), (453.0, 370.0), COLOR, false);
            diagram.label(459.0, 375.0, "ワイブル曲線", COLOR);
        }
        for n in 0..=4 {
            let t = f64::from(n) / 4.0;
            let x = X0 + (X1 - X0) * t;
            let y = Y1 - (Y1 - Y0) * t;
            diagram.rect(x, Y1, 1.0, 5.0, INK);
            diagram.label(x - 12.0, Y1 + 22.0, &format!("{:.2e}", xmax * t), INK);
            diagram.rect(X0 - 5.0, y, 5.0, 1.0, INK);
            diagram.label(27.0, y + 5.0, &format!("{:.2e}", ymax * t), INK);
        }
        for (energy, cross_section, upper) in points {
            diagram.marker(
                X0 + (X1 - X0) * (energy / xmax),
                Y1 - (Y1 - Y0) * (cross_section / ymax),
                upper,
            );
        }
    }
    diagram.label(550.0, 375.0, "エネルギー（MeV）", INK);
    diagram.marker(124.0, 370.0, false);
    diagram.label(135.0, 375.0, "測定断面積", MEASURED);
    diagram.marker(271.0, 370.0, true);
    diagram.label(282.0, 375.0, "0件時の片側上限", UPPER);
    finish(diagram, "see", "陽子 SEE 断面積・0件上限")
}

pub fn tid_svg(rows: &[rad_tid::ResultRow]) -> String {
    use rad_tid::ResultRow;
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 80 + 22 * rows.len() as u32;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(25.0, 32.0, "TID・面密度：入力ケース別の結果", INK);
    for (i, row) in rows.iter().enumerate() {
        let y = 58.0 + 22.0 * i as f64;
        let (label, comparison) = match *row {
            ResultRow::Dose {
                material,
                value,
                unit,
            } => (
                format!("{value:.7e} {}({})", unit.label(), material.label()),
                None,
            ),
            ResultRow::ArealDensity {
                thickness_mm,
                areal_g_cm2,
            } => (
                format!("{thickness_mm:.7e} mm / {areal_g_cm2:.7e} g/cm²"),
                None,
            ),
            ResultRow::IonizingEstimate { material, gy, .. } => {
                (format!("{gy:.7e} Gy({})", material.label()), None)
            }
            ResultRow::Margin {
                material,
                shielding_mm,
                unit,
                required_dose,
                tested_dose,
                ..
            } => {
                let depth = shielding_mm.map_or(String::new(), |mm| format!("{mm:.4e} mm / "));
                let test = tested_dose.map_or("未入力".into(), |test| format!("{test:.4e}"));
                (
                    format!(
                        "{depth}必要 {required_dose:.4e} / 試験 {test} {}({})",
                        unit.label(),
                        material.label()
                    ),
                    tested_dose.map(|test| (required_dose, test)),
                )
            }
        };
        diagram.label(25.0, y, &format!("{}: {label}", i + 1), INK);
        if let Some((required, tested)) = comparison {
            let max = required.max(tested);
            diagram.rect(530.0, y - 9.0, 200.0 * (required / max), 3.0, MEASURED);
            diagram.rect(530.0, y - 4.0, 200.0 * (tested / max), 3.0, UPPER);
        }
    }
    diagram.label(
        25.0,
        f64::from(height) - 14.0,
        "青: 必要線量 / 茶: 試験線量（ケース内の相対幅）",
        INK,
    );
    finish_sized(diagram, "tid-rdm", "TID・面密度の計算結果", height)
}

pub fn ddd_svg(input: &rad_ddd::Input, result: &rad_ddd::ResultSet) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 100 + 23 * result.rows.len() as u32;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(
        24.0,
        28.0,
        &format!("{}：ビンごとの DDD 寄与 (MeV/g)", input.material.label()),
        INK,
    );
    diagram.label(
        24.0,
        50.0,
        &format!(
            "参照: {} {} MeV / NIEL {:.6e} MeV·cm²/g",
            input.reference.particle.label(),
            input.reference.energy_mev,
            input.reference.niel_mev_cm2_g
        ),
        INK,
    );
    let max = result
        .rows
        .iter()
        .map(|row| row.ddd_mev_g)
        .fold(0.0_f64, f64::max);
    for (i, row) in result.rows.iter().enumerate() {
        let y = 76.0 + 23.0 * i as f64;
        diagram.label(
            24.0,
            y,
            &format!(
                "{}: {} {:.5e} MeV / {:.6e}",
                i + 1,
                row.bin.particle.label(),
                row.bin.energy_mev,
                row.ddd_mev_g
            ),
            INK,
        );
        if row.ddd_mev_g > 0.0 {
            diagram.rect(
                420.0,
                y - 12.0,
                300.0 * (row.ddd_mev_g / max),
                12.0,
                MEASURED,
            );
        }
    }
    finish_sized(diagram, "ddd-niel", "ビンごとの変位損傷線量", height)
}

pub fn shielding_svg(input: &rad_shielding::Input, result: &rad_shielding::Results) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let colors = [MEASURED, UPPER, "#28734d", "#804f91"];
    let points = || result.curves.iter().flat_map(|c| &c.points);
    let xmin = points().map(|p| p.depth).fold(f64::MAX, f64::min);
    let xmax = points().map(|p| p.depth).fold(0.0, f64::max);
    let dmin = points().map(|p| p.dose).fold(f64::MAX, f64::min);
    let dmax = points().map(|p| p.dose).fold(0.0, f64::max);
    let ymin = dmin.ln();
    let ymax = dmax.ln();
    let xy = |depth: f64, dose: f64| {
        let x = X0 + (X1 - X0) * ((depth - xmin) / (xmax - xmin));
        let y = if ymax == ymin {
            (Y0 + Y1) / 2.0
        } else {
            Y1 - (Y1 - Y0) * ((dose.ln() - ymin) / (ymax - ymin))
        };
        (x, y)
    };
    let height = 400 + 24 * result.curves.len() as u32;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(
        24.0,
        28.0,
        &format!(
            "吸収線量 {}({})（対数目盛）",
            input.unit.label(),
            input.material.label()
        ),
        INK,
    );
    diagram.line((X0, Y0), (X0, Y1), INK, false);
    diagram.line((X0, Y1), (X1, Y1), INK, false);
    if ymin == ymax {
        diagram.label(8.0, (Y0 + Y1) / 2.0, &format!("{dmin:.4e}"), INK);
    } else {
        for i in 0..=4 {
            let t = f64::from(i) / 4.0;
            let y = Y1 - (Y1 - Y0) * t;
            let dose = match i {
                0 => dmin,
                4 => dmax,
                _ => (ymin + (ymax - ymin) * t).exp(),
            };
            diagram.line((X0, y), (X1, y), "#dce2ea", false);
            diagram.label(8.0, y + 4.0, &format!("{dose:.4e}"), INK);
        }
    }
    diagram.label(X0, Y1 + 23.0, &format!("{xmin:.4e}"), INK);
    diagram.label(X1 - 65.0, Y1 + 23.0, &format!("{xmax:.4e}"), INK);
    diagram.label(
        310.0,
        Y1 + 45.0,
        &format!("深さ ({})", input.axis.label()),
        INK,
    );
    for (i, curve) in result.curves.iter().enumerate() {
        let color = colors[i % colors.len()];
        for pair in curve.points.windows(2) {
            diagram.line(
                xy(pair[0].depth, pair[0].dose),
                xy(pair[1].depth, pair[1].dose),
                color,
                false,
            );
        }
        for point in &curve.points {
            let (x, y) = xy(point.depth, point.dose);
            diagram.rect(x - 2.0, y - 2.0, 4.0, 4.0, color);
        }
        let y = 397.0 + i as f64 * 24.0;
        diagram.line((24.0, y - 5.0), (51.0, y - 5.0), color, false);
        diagram.label(58.0, y, &format!("{}: {}", i + 1, curve.name), INK);
    }
    finish_sized(
        diagram,
        "shielding-dose-curve",
        "遮蔽深さと吸収線量",
        height,
    )
}

pub fn see_rate_svg(input: &rad_see_rate::Input, result: &rad_see_rate::ResultSet) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 100 + 23 * result.rows.len() as u32;
    let unit = match result.exposure {
        rad_see_rate::Exposure::DifferentialFlux => "件/s/台",
        rad_see_rate::Exposure::MissionFluence => "件/台",
    };
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(24.0, 28.0, &format!("ビンごとの SEE 寄与 ({unit})"), INK);
    diagram.label(24.0, 50.0, input.axis.label(), INK);
    let max = result
        .rows
        .iter()
        .filter_map(|row| row.contribution_per_device)
        .fold(0.0, f64::max);
    for (i, row) in result.rows.iter().enumerate() {
        let y = 76.0 + 23.0 * i as f64;
        let value = row
            .contribution_per_device
            .map_or_else(|| "未評価".into(), |v| format!("{v:.6e}"));
        let status = if row.coverage == rad_see_rate::Coverage::Partial {
            " (一部未評価)"
        } else {
            ""
        };
        diagram.label(
            24.0,
            y,
            &format!("{}: {:.5e} / {value}{status}", i + 1, row.coordinate),
            INK,
        );
        if let Some(v) = row.contribution_per_device.filter(|&v| v > 0.0) {
            diagram.rect(420.0, y - 12.0, 300.0 * (v / max), 12.0, MEASURED);
        }
    }
    finish_sized(
        diagram,
        "see-rate-convolution",
        "ビンごとの SEE 寄与",
        height,
    )
}

pub fn shieldose2_svg(rows: &[rad_shieldose2::Row]) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 364;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(24.0, 28.0, "SHIELDOSE-2：合計吸収線量 (rad)", INK);
    let first = rows.first().map_or(1.0, |r| r.depth_g_cm2).ln();
    let last = rows.last().map_or(1.0, |r| r.depth_g_cm2).ln();
    let (min, max) = rows
        .iter()
        .filter_map(|r| r.total_rad)
        .fold((0.0_f64, 0.0_f64), |(min, max), v| (min.min(v), max.max(v)));
    let y = |v: f64| {
        280.0
            - 210.0
                * if min == max {
                    0.0
                } else {
                    (v - min) / (max - min)
                }
    };
    for i in 0..=4 {
        let value = min + (max - min) * f64::from(i) / 4.0;
        diagram.line((X0, y(value)), (X1, y(value)), "#d8e0e8", false);
        diagram.label(24.0, y(value) + 4.0, &format!("{value:.1e}"), INK);
        if min == max {
            break;
        }
    }
    let mut previous = None;
    for r in rows {
        let x = if first == last {
            (X0 + X1) / 2.0
        } else {
            X0 + (X1 - X0) * (r.depth_g_cm2.ln() - first) / (last - first)
        };
        let point = r.total_rad.map(|v| (x, y(v)));
        if let Some(p) = point {
            if let Some(q) = previous {
                diagram.line(q, p, MEASURED, false);
            }
            diagram.marker(p.0, p.1, false);
        }
        previous = point;
    }
    diagram.label(X0, 300.0, &format!("{:.2e}", first.exp()), INK);
    if first != last {
        diagram.label(X1 - 52.0, 300.0, &format!("{:.2e}", last.exp()), INK);
    }
    diagram.label(X0, 326.0, "アルミニウム面密度 (g/cm²、対数軸)", INK);
    finish_sized(diagram, "shieldose2", "SHIELDOSE-2", height)
}

pub fn belt_svg(model: &str, rows: &[rad_ae8_ap8::Row]) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 610;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(24.0, 28.0, model, INK);
    let first = rows.first().map_or(0.1, |r| r.energy_mev);
    let last = rows.last().map_or(400.0, |r| r.energy_mev);
    let log_span = last.ln() - first.ln();
    let x = |energy: f64| {
        if first == last {
            (X0 + X1) / 2.0
        } else if log_span == 0.0 {
            X0 + (X1 - X0) * (energy - first) / (last - first)
        } else {
            X0 + (X1 - X0) * (energy.ln() - first.ln()) / log_span
        }
    };
    for (panel, (label, color)) in [
        ("積分フラックス (cm⁻² s⁻¹)", MEASURED),
        ("区間平均の微分フラックス (cm⁻² s⁻¹ MeV⁻¹)", UPPER),
    ]
    .into_iter()
    .enumerate()
    {
        let top = 65.0 + 270.0 * panel as f64;
        let bottom = top + 196.0;
        let value = |r: &rad_ae8_ap8::Row| {
            if panel == 0 {
                r.integral_cm2_s
            } else {
                r.differential_cm2_s_mev
            }
        };
        let max = rows.iter().filter_map(value).fold(0.0, f64::max).max(1.0);
        let y = |v: f64| bottom - (bottom - top) * v / max;
        diagram.label(24.0, top - 11.0, label, color);
        for i in 0..=4 {
            let v = f64::from(i) * max / 4.0;
            diagram.line((X0, y(v)), (X1, y(v)), "#d8e0e8", false);
            diagram.label(32.0, y(v) + 4.0, &format!("{v:.1e}"), INK);
        }
        let mut prior = None;
        for row in rows {
            if panel == 0 {
                let point = value(row).map(|v| (x(row.energy_mev), y(v)));
                if let Some(p) = point {
                    if let Some(prev) = prior {
                        diagram.line(prev, p, color, false);
                    }
                    diagram.marker(p.0, p.1, false);
                }
                prior = point;
            } else if let (Some(v), Some(end)) = (value(row), row.upper_energy_mev) {
                diagram.line((x(row.energy_mev), y(v)), (x(end), y(v)), color, false);
            }
        }
        diagram.label(X0, bottom + 20.0, &format!("{first}"), INK);
        if first != last {
            diagram.label(X1 - 38.0, bottom + 20.0, &format!("{last}"), INK);
        }
        diagram.label(X0, bottom + 40.0, "エネルギー (MeV、対数軸)", INK);
    }
    finish_sized(diagram, "ae8-ap8", model, height)
}

pub fn igrf_svg(year: f64, rows: &[rad_igrf::Field]) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 620;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    diagram.label(24.0, 28.0, &format!("IGRF-14 / {year}"), INK);
    type Axis = (&'static str, fn(&rad_igrf::Field) -> f64, &'static str);
    let axes: [Axis; 2] = [
        ("全磁力 |B| (nT)", |f| f.total_nt, MEASURED),
        (
            "双極子近似の鉛直遮断剛性 (GV)",
            |f| f.vertical_cutoff_dipole_gv,
            UPPER,
        ),
    ];
    let x = |i: usize| {
        if rows.len() <= 1 {
            (X0 + X1) / 2.0
        } else {
            X0 + (X1 - X0) * i as f64 / (rows.len() - 1) as f64
        }
    };
    for (panel, (label, value, color)) in axes.into_iter().enumerate() {
        let top = 75.0 + panel as f64 * 275.0;
        let bottom = top + 201.0;
        let scale = rows.iter().map(value).fold(0.0, f64::max).max(1.0);
        let y = |v: f64| bottom - (bottom - top) * v / scale;
        diagram.label(24.0, top - 12.0, label, color);
        for i in 0..=4 {
            let v = f64::from(i) / 4.0 * scale;
            diagram.line((X0, y(v)), (X1, y(v)), "#d8e0e8", false);
            diagram.label(32.0, y(v) + 4.0, &format!("{v:.2}"), INK);
        }
        let mut previous = None;
        for (i, row) in rows.iter().enumerate() {
            let point = (x(i), y(value(row)));
            if let Some(p) = previous {
                diagram.line(p, point, color, false);
            }
            diagram.marker(point.0, point.1, panel == 1);
            if i % rows.len().div_ceil(9) == 0 || i + 1 == rows.len() {
                diagram.label(point.0 - 6.0, bottom + 19.0, &(i + 1).to_string(), INK);
            }
            previous = Some(point);
        }
        diagram.label(X0, bottom + 40.0, "地点番号（入力順）", INK);
    }
    finish_sized(diagram, "igrf-14", "IGRF-14 地磁気と双極子近似", height)
}

pub fn star_svg(input: &rad_star::Input, result: &rad_star::ResultSet) -> String {
    let mut diagram = Diagram {
        svg: String::new(),
        cells: String::new(),
        id: 1,
    };
    let height = 670;
    diagram.rect(0.0, 0.0, f64::from(WIDTH), f64::from(height), "#ffffff");
    let name = format!("{} 1.2 / {}", result.model, input.material.label());
    diagram.label(24.0, 28.0, &name, INK);
    let xmin = result.min_energy_mev.log10();
    let xmax = result.max_energy_mev.log10();
    let x = |e: f64| X0 + (X1 - X0) * (e.log10() - xmin) / (xmax - xmin);
    let stop = |p: rad_star::Point| p.stopping_mev_cm2_g;
    let range = |p: rad_star::Point| p.csda_g_cm2;
    type Axis = (&'static str, fn(rad_star::Point) -> f64, &'static str, bool);
    let axes: [Axis; 2] = [
        ("全質量阻止能 (MeV·cm²/g)", stop, MEASURED, false),
        ("CSDA 飛程 (g/cm²)", range, "#28734d", true),
    ];
    for (i, (title, value, color, is_range)) in axes.into_iter().enumerate() {
        let top = 84.0 + 303.0 * i as f64;
        let bottom = top + 220.0;
        let ymin = result
            .curve
            .iter()
            .map(|p| value(*p).log10())
            .reduce(f64::min)
            .unwrap_or(0.0)
            .floor();
        let ymax = result
            .curve
            .iter()
            .map(|p| value(*p).log10())
            .reduce(f64::max)
            .unwrap_or(1.0)
            .ceil()
            .max(ymin + 1.0);
        let y = |v: f64| bottom - (bottom - top) * (v.log10() - ymin) / (ymax - ymin);
        diagram.label(24.0, top - 12.0, title, color);
        for tick in ymin as i32..=ymax as i32 {
            let tick_y = y(10.0_f64.powi(tick));
            diagram.line((X0, tick_y), (X1, tick_y), "#d8e0e8", false);
            diagram.label(58.0, tick_y + 5.0, &format!("10^{tick}"), INK);
        }
        for tick in xmin.ceil() as i32..=xmax.floor() as i32 {
            let tick_x = x(10.0_f64.powi(tick));
            diagram.line((tick_x, top), (tick_x, bottom), "#d8e0e8", false);
            diagram.label(tick_x - 14.0, bottom + 20.0, &format!("10^{tick}"), INK);
        }
        for p in result.curve.windows(2) {
            diagram.line(
                (x(p[0].energy_mev), y(value(p[0]))),
                (x(p[1].energy_mev), y(value(p[1]))),
                color,
                false,
            );
        }
        for row in &result.rows {
            let v = if is_range {
                row.csda_g_cm2
            } else {
                row.stopping_mev_cm2_g
            };
            diagram.marker(x(row.energy_mev), y(v), false);
        }
        diagram.label(
            X0,
            bottom + 44.0,
            "入射エネルギー (MeV、両軸とも対数目盛)",
            INK,
        );
    }
    finish_sized(
        diagram,
        "nist-star",
        "NIST STAR stopping power and CSDA range",
        height,
    )
}

fn finish(diagram: Diagram, id: &str, title: &str) -> String {
    finish_sized(diagram, id, title, HEIGHT)
}

fn finish_sized(diagram: Diagram, id: &str, title: &str, height: u32) -> String {
    let edit_data = format!(
        r#"<mxfile><diagram id="{id}" name="{id}"><mxGraphModel page="1" pageScale="1" pageWidth="{WIDTH}" pageHeight="{height}"><root><mxCell id="0"/><mxCell id="1" parent="0"/>{}</root></mxGraphModel></diagram></mxfile>"#,
        diagram.cells
    );
    format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{height}" viewBox="0 0 {WIDTH} {height}" content="{}"><title>{title}</title><g font-family="sans-serif" font-size="14">{}</g></svg>"#,
        xml(&edit_data),
        diagram.svg
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use rad_see::Condition;
    use rad_units::{CrossSectionCm2, EnergyMeV, FluenceCm2, Observation};

    #[test]
    fn weibull_rise_starts_at_threshold_between_grid_points() {
        let rows = [Row {
            condition: Condition {
                energy: EnergyMeV::new(200.0).unwrap(),
                fluence: FluenceCm2::new(1e7).unwrap(),
                observation: Observation::Observed(1),
            },
            estimate: Estimate::Measured(CrossSectionCm2::new(1e-7).unwrap()),
        }];
        let curve = Weibull::new(1e-7, 199.0, 1.0, 1.0).unwrap();
        let svg = see_svg(&rows, Some(curve));
        let x = X0 + (X1 - X0) * (199.0 / 200.0);
        let first = svg
            .lines()
            .find(|line| line.contains("stroke=\"#704898\""))
            .unwrap();
        assert!(first.starts_with(&format!("<path d=\"M {x:.3},{Y1:.3} L ")));
        assert!(svg.contains(&format!(
            "&lt;mxPoint x=&quot;{x:.3}&quot; y=&quot;{Y1:.3}&quot; as=&quot;sourcePoint&quot;/&gt;"
        )));
    }

    #[test]
    fn empty_plot_has_native_text_and_edit_data() {
        let svg = see_svg(&[], None);
        assert!(svg.contains("表示できる観測点がありません"));
        assert!(svg.contains("<text"));
        assert!(svg.contains("content=\"&lt;mxfile&gt;"));
        assert!(!svg.contains("foreignObject"));
    }
}
