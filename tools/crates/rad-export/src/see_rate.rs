use super::VERSION;
use rad_see_rate::{Input, Response, ResultSet};
use serde_json::{Value, json};
use std::fmt::Write;

const MODEL: &str = "bin-center-see-v1";
const TOOL: &str = "see-rate-convolution";

pub fn see_rate_snapshot(input: &Input, result: &ResultSet) -> Value {
    json!({ "tool": TOOL, "version": VERSION, "model": MODEL, "basis": "omnidirectional",
        "input": input, "result": result })
}

fn value(n: Option<f64>) -> String {
    n.map_or_else(String::new, |v| v.to_string())
}

pub fn see_rate_csv(input: &Input, result: &ResultSet) -> String {
    let mut csv = String::from(concat!(
        "tool,version,model,basis,axis,spectrum,bin,coordinate,bin_width,flux_cm2_s_per_axis,fluence_cm2,",
        "integrated_exposure,bin_unevaluated_exposure,evaluation_coordinate,sigma_cm2_per_device,",
        "coverage,contribution_per_device,cumulative_per_device,",
        "total_input_exposure,unevaluated_exposure,unevaluated_fraction,events_per_second_per_device,",
        "events_per_day_per_device,events_per_year_per_device,mission_days,mission_years,device_count,",
        "expected_events,probability_at_least_one\r\n"
    ));
    for (i, (bin, row)) in input.bins.iter().zip(&result.rows).enumerate() {
        let _ = write!(
            csv,
            "{TOOL},{VERSION},{MODEL},omnidirectional,{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\r\n",
            input.axis.symbol(),
            result.exposure.symbol(),
            i + 1,
            row.coordinate,
            value(bin.bin_width),
            value(bin.flux_cm2_s),
            value(bin.fluence_cm2),
            row.integrated_exposure,
            row.unevaluated_exposure,
            value(row.evaluation_coordinate),
            value(row.sigma_cm2),
            row.coverage.symbol(),
            value(row.contribution_per_device),
            row.cumulative_per_device,
            result.total_input_exposure,
            result.unevaluated_exposure,
            value(result.unevaluated_fraction),
            value(result.events_per_second_per_device),
            value(result.events_per_day_per_device),
            value(result.events_per_year_per_device),
            value(input.mission_days),
            value(input.mission_years),
            input.device_count,
            result.expected_events,
            value(result.probability_at_least_one)
        );
    }
    csv
}

pub fn see_rate_ruby(input: &Input) -> String {
    let mut ruby = format!(
        "Radiation::SEERate.new(axis: :{}, device_count: \"{}\", poisson: {}",
        input.axis.symbol(),
        input.device_count,
        input.poisson
    );
    if let Some(days) = input.mission_days {
        let _ = write!(ruby, ", mission_days: {days:?}");
    }
    if let Some(years) = input.mission_years {
        let _ = write!(ruby, ", mission_years: {years:?}");
    }
    ruby.push_str(") do |r|\n");
    let axis = input.axis.coordinate_key();
    match &input.response {
        Response::Weibull {
            sigma_sat_cm2,
            threshold,
            w,
            s,
            min,
            max,
        } => {
            let _ = writeln!(
                ruby,
                "  r.weibull(sigma_sat_cm2: {sigma_sat_cm2:?}, threshold: {threshold:?}, w: {w:?}, s: {s:?}, min: {min:?}, max: {max:?})"
            );
        }
        Response::Table {
            interpolation,
            points,
        } => {
            let _ = writeln!(
                ruby,
                "  r.table(interpolation: :{}) do |t|",
                interpolation.symbol()
            );
            for p in points {
                let x = p.energy_mev.or(p.let_mev_cm2_mg).unwrap_or_default();
                let _ = writeln!(
                    ruby,
                    "    t.point({axis}: {x:?}, sigma_cm2: {:?})",
                    p.sigma_cm2
                );
            }
            ruby.push_str("  end\n");
        }
    }
    for bin in &input.bins {
        let x = bin.energy_mev.or(bin.let_mev_cm2_mg).unwrap_or_default();
        let _ = write!(ruby, "  r.bin({axis}: {x:?}");
        if let (Some(width), Some(flux)) = (bin.bin_width, bin.flux_cm2_s) {
            let _ = writeln!(ruby, ", bin_width: {width:?}, flux_cm2_s: {flux:?})");
        } else if let Some(fluence) = bin.fluence_cm2 {
            let _ = writeln!(ruby, ", fluence_cm2: {fluence:?})");
        }
    }
    ruby.push_str("end\n");
    ruby
}
