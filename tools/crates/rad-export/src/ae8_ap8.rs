use rad_ae8_ap8::{Input, Spectrum};
use std::fmt::Write;

pub fn belt_csv(input: &Input, result: &Spectrum) -> String {
    let mut csv = String::from(
        "model,l_shell,b_b0,energy_mev,upper_energy_mev,integral_cm2_s,differential_cm2_s_mev\r\n",
    );
    let optional = |value: Option<f64>| value.map_or_else(String::new, |v| v.to_string());
    for row in &result.rows {
        writeln!(
            csv,
            "{},{},{},{},{},{},{}\r",
            input.model.symbol(),
            input.l_shell,
            input.b_b0,
            row.energy_mev,
            optional(row.upper_energy_mev),
            optional(row.integral_cm2_s),
            optional(row.differential_cm2_s_mev)
        )
        .unwrap();
    }
    csv
}

pub fn belt_ruby(input: &Input) -> String {
    let mut rb = format!(
        "Radiation::AE8AP8.new(model: :{}, l_shell: {:e}, b_b0: {:e}) do |b|\n",
        input.model.symbol(),
        input.l_shell,
        input.b_b0
    );
    for energy in &input.energies_mev {
        writeln!(rb, "  b.energy({energy:e})").unwrap();
    }
    rb.push_str("end\n");
    rb
}
