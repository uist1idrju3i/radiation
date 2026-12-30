#![forbid(unsafe_code)]

use rad_see::{Estimate, Row};
use rad_units::{ConfidenceLevel, Observation};
use serde_json::{Value, json};
use std::fmt::Write;

mod ae8_ap8;
pub use ae8_ap8::{belt_csv, belt_ruby};
mod shieldose2;
pub use shieldose2::{shieldose2_csv, shieldose2_ruby};
mod igrf;
pub use igrf::{igrf_csv, igrf_ruby, igrf_snapshot};
mod see_rate;
pub use see_rate::{see_rate_csv, see_rate_ruby, see_rate_snapshot};
mod star;
pub use star::{star_csv, star_ruby, star_snapshot};

pub const TOOL: &str = "see-cross-section";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const MODEL: &str = "poisson-zero-one-sided";
pub const REFERENCE: &str = "/guide/see-testing/#cross-section";

pub fn shielding_snapshot(input: &rad_shielding::Input, result: &rad_shielding::Results) -> Value {
    json!({"tool":"shielding-dose-curve", "version":VERSION, "model":"log-linear-depth-v1",
        "input":input, "result":result})
}

pub fn shielding_csv(input: &rad_shielding::Input, result: &rad_shielding::Results) -> String {
    use rad_shielding::Required;
    let mut out = String::from(
        "tool,model,material,dose_unit,depth_unit,density_g_cm3,kind,curve_index,curve,depth,dose,ratio_to_first,difference_from_first,status,target_dose,rdm,effective_limit\r\n",
    );
    let show = |value: Option<f64>| value.map_or_else(String::new, |x| x.to_string());
    let mut append = |kind, i: usize, name: &str, depth, dose, ratio, difference, status| {
        let escaped = name.replace('"', "\"\"");
        let prefix = if name.trim_start().starts_with(['=', '+', '-', '@']) {
            "'"
        } else {
            ""
        };
        write!(out, "shielding-dose-curve,log-linear-depth-v1,{},{},{},{},{kind},{},\"{prefix}{escaped}\",{},{},{},{},{status},{},{},{}\r\n",
            input.material.label(),input.unit.label(),input.axis.label(),show(input.density_g_cm3),i+1,show(depth),show(dose),
            show(ratio),show(difference),show(input.target.map(|t|t.dose)),show(input.target.map(|t|t.rdm)),show(result.effective_limit)).unwrap();
    };
    for (i, curve) in result.curves.iter().enumerate() {
        for p in &curve.points {
            append(
                "point",
                i,
                &curve.name,
                Some(p.depth),
                Some(p.dose),
                None,
                None,
                "sample",
            );
        }
        for query in &result.queries {
            let value = &query.values[i];
            let status = if value.out_of_range {
                "out_of_range"
            } else if value.ratio.is_none() {
                "ratio_unavailable"
            } else {
                "ok"
            };
            append(
                "query",
                i,
                &curve.name,
                Some(query.depth),
                value.dose,
                value.ratio,
                value.difference,
                status,
            );
        }
        if let Some(required) = result.required.get(i) {
            let (depth, status) = match required {
                Required::AtFirstPoint { depth } => (Some(*depth), "at_first_point"),
                Required::Crossing { depth } => (Some(*depth), "crossing"),
                Required::NotReached => (None, "not_reached"),
            };
            append("target", i, &curve.name, depth, None, None, None, status);
        }
    }
    out
}

pub fn shielding_ruby(input: &rad_shielding::Input) -> String {
    use rad_shielding::{Axis, Depth, Material, Unit};
    let material = match input.material {
        Material::Si => "si",
        Material::SiO2 => "si_o2",
        Material::Al => "al",
    };
    let unit = match input.unit {
        Unit::Gy => "gy",
        Unit::Rad => "rad",
        Unit::Krad => "krad",
    };
    let axis = match input.axis {
        Axis::AlMm => "al_mm",
        Axis::ArealGCm2 => "areal_g_cm2",
    };
    let density = input
        .density_g_cm3
        .map_or(String::new(), |d| format!(", density_g_cm3: {d:?}"));
    let mut out = format!(
        "Radiation::Shielding.new(material: :{material}, unit: :{unit}, axis: :{axis}{density}) do |sh|\n"
    );
    let depth = |d: Depth| match d.al_mm {
        Some(x) => format!("al_mm: {x:?}"),
        None => format!("areal_g_cm2: {:?}", d.areal_g_cm2.unwrap()),
    };
    for curve in &input.curves {
        let name = curve.name.replace('\\', "\\\\").replace('\'', "\\'");
        writeln!(out, "  sh.curve(name: '{name}') do |c|").unwrap();
        for p in &curve.points {
            writeln!(out, "    c.point({}, dose: {:?})", depth(p.depth), p.dose).unwrap();
        }
        out.push_str("  end\n");
    }
    for q in &input.queries {
        writeln!(out, "  sh.query({})", depth(*q)).unwrap();
    }
    if let Some(t) = input.target {
        writeln!(out, "  sh.target(dose: {:?}, rdm: {:?})", t.dose, t.rdm).unwrap();
    }
    out.push_str("end\n");
    out
}

pub fn ddd_snapshot(input: &rad_ddd::Input, result: &rad_ddd::ResultSet) -> Value {
    json!({ "tool": "ddd-niel", "version": VERSION, "model": "bin-niel-v1",
        "source": "/guide/displacement-damage/", "input": input, "result": result })
}

pub fn ddd_csv(input: &rad_ddd::Input, result: &rad_ddd::ResultSet) -> String {
    let reference = input.reference;
    let mut out = String::from(
        "tool,version,model,material,reference_particle,reference_energy_mev,reference_niel_mev_cm2_g,bin,particle,energy_mev,fluence_cm2,niel_mev_cm2_g,ddd_mev_g,relative_damage,equivalent_fluence_cm2,cumulative_equivalent_fluence_cm2,total_ddd_mev_g,total_equivalent_fluence_cm2\r\n",
    );
    for (i, row) in result.rows.iter().enumerate() {
        let bin = row.bin;
        write!(
            out,
            "ddd-niel,{VERSION},bin-niel-v1,{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}\r\n",
            input.material.symbol(),
            reference.particle.symbol(),
            reference.energy_mev,
            reference.niel_mev_cm2_g,
            i + 1,
            bin.particle.symbol(),
            bin.energy_mev,
            bin.fluence_cm2,
            bin.niel_mev_cm2_g,
            row.ddd_mev_g,
            row.relative_damage,
            row.equivalent_fluence_cm2,
            row.cumulative_equivalent_fluence_cm2,
            result.ddd_mev_g,
            result.equivalent_fluence_cm2
        )
        .unwrap();
    }
    out
}

pub fn ddd_ruby(input: &rad_ddd::Input) -> String {
    let reference = input.reference;
    let mut out = format!(
        "Radiation::DDD.new(material: :{}, reference_particle: :{}, reference_energy_mev: {:?}, reference_niel_mev_cm2_g: {:?}) do |ddd|\n",
        input.material.symbol(),
        reference.particle.symbol(),
        reference.energy_mev,
        reference.niel_mev_cm2_g
    );
    for bin in &input.bins {
        writeln!(
            out,
            "  ddd.bin(particle: :{}, energy_mev: {:?}, fluence_cm2: {:?}, niel_mev_cm2_g: {:?})",
            bin.particle.symbol(),
            bin.energy_mev,
            bin.fluence_cm2,
            bin.niel_mev_cm2_g
        )
        .unwrap();
    }
    out.push_str("end\n");
    out
}

pub fn tid_snapshot(conditions: &[rad_tid::Condition], rows: &[rad_tid::ResultRow]) -> Value {
    json!({"tool": "tid-rdm", "version": VERSION, "model": "dose-and-rdm-v1",
        "reference": "/guide/tid-testing/", "conditions": conditions, "rows": rows})
}

pub fn tid_csv(conditions: &[rad_tid::Condition], rows: &[rad_tid::ResultRow]) -> String {
    const INPUT: &[&str] = &[
        "op",
        "material",
        "value",
        "from",
        "to",
        "density_g_cm3",
        "thickness_mm",
        "areal_g_cm2",
        "let_mev_cm2_mg",
        "fluence_cm2",
        "shielding_mm",
        "design_dose",
        "design_unit",
        "rdm",
        "eldrs_factor",
        "lot_factor",
        "tested_dose",
        "tested_unit",
        "tested_material",
        "output_unit",
    ];
    const RESULT: &[&str] = &[
        "unit",
        "value",
        "thickness_mm",
        "areal_g_cm2",
        "gy",
        "rad",
        "required_gy",
        "tested_gy",
        "required_dose",
        "tested_dose",
        "margin_dose",
        "achieved_rdm",
        "margin_gy",
        "meets_level",
    ];
    let mut out = String::from("case,tool,version,");
    out.push_str(&INPUT.join(","));
    for key in RESULT {
        write!(out, ",result_{key}").unwrap();
    }
    out.push_str("\r\n");
    for (i, (condition, row)) in conditions.iter().zip(rows).enumerate() {
        let input = json!(condition);
        let result = json!(row);
        write!(out, "{},tid-rdm,{VERSION}", i + 1).unwrap();
        for value in INPUT
            .iter()
            .map(|key| &input[key])
            .chain(RESULT.iter().map(|key| &result[key]))
        {
            out.push(',');
            match value {
                Value::String(value) => out.push_str(value),
                Value::Bool(_) | Value::Number(_) => write!(out, "{value}").unwrap(),
                _ => {}
            }
        }
        out.push_str("\r\n");
    }
    out
}

fn fields(
    row: &Row,
) -> (
    &'static str,
    Option<f64>,
    Option<f64>,
    Option<rad_see::Interval>,
) {
    match row.estimate {
        Estimate::Unobserved => ("unobserved", None, None, None),
        Estimate::Measured(value) => ("measured", Some(value.get()), None, None),
        Estimate::ZeroEvents {
            upper_limit,
            numeric_interval,
            ..
        } => (
            "zero_events",
            Some(0.0),
            Some(upper_limit.get()),
            numeric_interval,
        ),
    }
}

fn count(row: &Row) -> Option<String> {
    match row.condition.observation {
        Observation::Unobserved => None,
        Observation::Observed(count) => Some(count.to_string()),
    }
}

pub fn csv(rows: &[Row], confidence: ConfidenceLevel) -> String {
    let mut out = format!(
        "# tool={TOOL}\n# version={VERSION}\n# model={MODEL}\n# reference={REFERENCE}\n# confidence={}\n# units=MeV; cm^-2; cm^2/device\n",
        confidence.get()
    );
    out.push_str("energy_mev,fluence_cm2,events,status,cross_section_cm2,upper_limit_cm2,numeric_lower_cm2,numeric_upper_cm2\n");
    let opt_number = |value: Option<f64>| value.map(|n| format!("{n:e}")).unwrap_or_default();
    for row in rows {
        let (status, estimate, upper, interval) = fields(row);
        writeln!(
            out,
            "{:e},{:e},{},{status},{},{},{},{}",
            row.condition.energy.get(),
            row.condition.fluence.get(),
            count(row).unwrap_or_default(),
            opt_number(estimate),
            opt_number(upper),
            opt_number(interval.map(|i| i.lower)),
            opt_number(interval.map(|i| i.upper))
        )
        .unwrap();
    }
    out
}

pub fn snapshot(rows: &[Row], confidence: ConfidenceLevel) -> Value {
    let rows: Vec<_> = rows
        .iter()
        .map(|row| {
            let (status, estimate, upper, interval) = fields(row);
            json!({
                "energy_mev": row.condition.energy.get(),
                "fluence_cm2": row.condition.fluence.get(),
                "events": count(row),
                "status": status,
                "cross_section_cm2": estimate,
                "upper_limit_cm2": upper,
                "numeric_interval_cm2": interval.map(|i| [i.lower, i.upper])
            })
        })
        .collect();

    json!({
        "tool": TOOL, "version": VERSION, "model": MODEL, "reference": REFERENCE,
        "units": {"energy": "MeV", "fluence": "cm^-2", "cross_section": "cm^2/device"},
        "confidence": confidence.get(), "rows": rows
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use rad_see::{Condition, sweep};
    use rad_units::{EnergyMeV, FluenceCm2};

    #[test]
    fn preserves_u64_and_separates_blank_from_zero() {
        let confidence = ConfidenceLevel::new(0.95).unwrap();
        let rows = sweep(
            &[
                Observation::Observed(u64::MAX),
                Observation::Observed(0),
                Observation::Unobserved,
            ]
            .map(|observation| Condition {
                energy: EnergyMeV::new(200.0).unwrap(),
                fluence: FluenceCm2::new(1e7).unwrap(),
                observation,
            }),
            confidence,
        )
        .unwrap();
        let document = csv(&rows, confidence);
        assert!(document.starts_with("# tool=see-cross-section\n# version="));
        assert!(document.contains("18446744073709551615,measured,"));
        assert!(document.contains(",0,zero_events,0e0,"));
        assert!(document.ends_with(",unobserved,,,,\n"));
        let snapshot = snapshot(&rows, confidence);
        assert_eq!(snapshot["rows"][0]["events"], "18446744073709551615");
        assert!(snapshot["rows"][2]["events"].is_null());
        assert_eq!(snapshot["rows"][1]["cross_section_cm2"], 0.0);
    }

    #[test]
    fn empty_exports_keep_schema_and_metadata() {
        let confidence = ConfidenceLevel::new(0.50).unwrap();
        assert_eq!(snapshot(&[], confidence)["rows"], json!([]));
        assert_eq!(
            csv(&[], confidence)
                .lines()
                .last()
                .unwrap()
                .split(',')
                .count(),
            8
        );
    }
}
