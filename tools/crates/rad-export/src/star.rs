use rad_star::{Input, ResultSet};
use serde_json::{Value, json};
use std::fmt::Write;

pub fn star_snapshot(input: &Input, result: &ResultSet) -> Value {
    json!({"tool":"nist-star", "interpolation":"log-linear-table-v1", "input":input, "result":result})
}

pub fn star_csv(input: &Input, result: &ResultSet) -> String {
    let mut out = String::from(concat!(
        "model,version,particle,material,density_g_cm3,energy_mev,stopping_mev_cm2_g,csda_g_cm2,csda_mm,",
        "degrader_g_cm2,residual_status,residual_energy_mev,residual_csda_g_cm2\r\n"
    ));
    let show = |x: Option<f64>| x.map_or_else(String::new, |v| v.to_string());
    for row in &result.rows {
        let residual = row.residual.as_ref();
        write!(
            out,
            "{},{},{},{},{},{},{},{},{},{},{},{},{}\r\n",
            result.model,
            result.version,
            input.particle.symbol(),
            input.material.symbol(),
            result.density_g_cm3,
            row.energy_mev,
            row.stopping_mev_cm2_g,
            row.csda_g_cm2,
            row.csda_mm,
            show(result.degrader_g_cm2),
            residual.map_or("", |r| r.status.symbol()),
            show(residual.and_then(|r| r.energy_mev)),
            show(residual.map(|r| r.csda_g_cm2)),
        )
        .unwrap();
    }
    out
}

pub fn star_ruby(input: &Input) -> String {
    let mut ruby = format!(
        "Radiation::STAR.new(particle: :{}, material: :{}) do |s|\n",
        input.particle.symbol(),
        input.material.symbol()
    );
    for energy in &input.energies_mev {
        writeln!(ruby, "  s.energy(mev: {energy:e})").unwrap();
    }
    if let Some(degrader) = input.degrader {
        if let Some(mm) = degrader.thickness_mm {
            writeln!(ruby, "  s.degrader(thickness_mm: {mm:e})").unwrap();
        } else if let Some(mass) = degrader.areal_density_g_cm2 {
            writeln!(ruby, "  s.degrader(areal_density_g_cm2: {mass:e})").unwrap();
        }
    }
    ruby.push_str("end\n");
    ruby
}
