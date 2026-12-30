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
}

pub fn see_svg(rows: &[Row]) -> String {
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
    if points.is_empty() {
        diagram.label(X0 + 12.0, 170.0, "表示できる観測点がありません", INK);
    } else {
        let xmax = points.iter().map(|p| p.0).fold(0.0_f64, f64::max);
        let ymax = points.iter().map(|p| p.1).fold(0.0_f64, f64::max);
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
    let edit_data = format!(
        r#"<mxfile><diagram id="see" name="SEE"><mxGraphModel page="1" pageScale="1" pageWidth="{WIDTH}" pageHeight="{HEIGHT}"><root><mxCell id="0"/><mxCell id="1" parent="0"/>{}</root></mxGraphModel></diagram></mxfile>"#,
        diagram.cells
    );
    format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}" content="{}"><title>陽子 SEE 断面積・0件上限</title><g font-family="sans-serif" font-size="14">{}</g></svg>"#,
        xml(&edit_data),
        diagram.svg
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_plot_has_native_text_and_edit_data() {
        let svg = see_svg(&[]);
        assert!(svg.contains("表示できる観測点がありません"));
        assert!(svg.contains("<text"));
        assert!(svg.contains("content=\"&lt;mxfile&gt;"));
        assert!(!svg.contains("foreignObject"));
    }
}
