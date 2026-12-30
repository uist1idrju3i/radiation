use rad_see::{Estimate, Row};
use rad_units::{ConfidenceLevel, Observation};
use serde_json::{Value, json};
use std::fmt::Write;

pub const TOOL: &str = "see-cross-section";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const MODEL: &str = "poisson-zero-one-sided";
pub const REFERENCE: &str = "/guide/see-testing/#cross-section";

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
