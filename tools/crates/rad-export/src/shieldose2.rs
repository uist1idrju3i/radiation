use rad_shieldose2::{Input, Row};
use std::fmt::Write;

pub fn shieldose2_csv(rows: &[Row]) -> String {
    let mut csv = String::from(
        "depth_g_cm2,solar_protons_rad,trapped_protons_rad,electrons_rad,bremsstrahlung_rad,total_rad\r\n",
    );
    for r in rows {
        write!(csv, "{}", r.depth_g_cm2).unwrap();
        for v in [
            r.solar_protons_rad,
            r.trapped_protons_rad,
            r.electrons_rad,
            r.bremsstrahlung_rad,
            r.total_rad,
        ] {
            csv.push(',');
            if let Some(v) = v {
                write!(csv, "{v}").unwrap();
            }
        }
        csv.push_str("\r\n");
    }
    csv
}

pub fn shieldose2_ruby(input: &Input) -> String {
    use rad_shieldose2::DepthUnit;
    let symbol = |value: &str| value.trim_matches('"').to_owned();
    let detector = symbol(&serde_json::to_string(&input.detector).unwrap());
    let geometry = symbol(&serde_json::to_string(&input.geometry).unwrap());
    let nuclear = symbol(&serde_json::to_string(&input.nuclear).unwrap());
    let unit = match input.depth_unit {
        DepthUnit::GCm2 => "g_cm2",
        DepthUnit::Mm => "mm",
        DepthUnit::Mils => "mils",
    };
    let duration = input.duration_s;
    let mut rb = format!(
        "Radiation::SHIELDOSE2.new(detector: :{detector}, geometry: :{geometry}, nuclear: :{nuclear}, depth_unit: :{unit}, duration_s: {duration:e}) do |sd|\n"
    );
    for d in &input.depths {
        writeln!(rb, "  sd.depth({d:e})").unwrap();
    }
    for (method, points) in [
        ("solar_proton", &input.solar_protons),
        ("trapped_proton", &input.trapped_protons),
        ("electron", &input.electrons),
    ] {
        for point in points {
            writeln!(
                rb,
                "  sd.{method}(energy_mev: {:e}, differential: {:e})",
                point.energy_mev, point.differential
            )
            .unwrap();
        }
    }
    rb.push_str("end\n");
    rb
}
