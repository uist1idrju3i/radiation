use rad_igrf::{Field, Input, VERSION};
use serde_json::{Value, json};
use std::fmt::Write;

pub fn igrf_snapshot(input: &Input, rows: &[Field]) -> Value {
    json!({"tool":"igrf-14", "model":VERSION, "input":input, "rows":rows})
}

pub fn igrf_csv(input: &Input, rows: &[Field]) -> String {
    let mut csv = String::from(concat!(
        "model,year,coordinates,lat_deg,lon_deg,alt_km,north_nt,east_nt,down_nt,total_nt,horizontal_nt,",
        "inclination_deg,declination_deg,dipole_lat_deg,l_dipole,vertical_cutoff_dipole_gv\r\n"
    ));
    let optional = |value: Option<f64>| value.map_or_else(String::new, |v| v.to_string());
    for (p, f) in input.points.iter().zip(rows) {
        write!(
            csv,
            "{VERSION},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\r\n",
            input.year,
            p.coordinates.symbol(),
            p.lat_deg,
            p.lon_deg,
            p.alt_km,
            f.north_nt,
            f.east_nt,
            f.down_nt,
            f.total_nt,
            f.horizontal_nt,
            optional(f.inclination_deg),
            optional(f.declination_deg),
            f.dipole_lat_deg,
            optional(f.l_dipole),
            f.vertical_cutoff_dipole_gv
        )
        .unwrap();
    }
    csv
}

pub fn igrf_ruby(input: &Input) -> String {
    let mut source = format!("Radiation::IGRF.new(year: {:e}) do |m|\n", input.year);
    for p in &input.points {
        writeln!(
            source,
            "  m.point(lat_deg: {:e}, lon_deg: {:e}, alt_km: {:e}, coordinates: :{})",
            p.lat_deg,
            p.lon_deg,
            p.alt_km,
            p.coordinates.symbol()
        )
        .unwrap();
    }
    source.push_str("end\n");
    source
}
