use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(input: &str) -> Output {
    let input: rad_star::Input = parse(input)?;
    let result = rad_star::evaluate(&input)?;
    Ok(json!({
        "result": rad_export::star_snapshot(&input, &result),
        "csv": rad_export::star_csv(&input, &result),
        "rb": rad_export::star_ruby(&input),
        "svg": rad_drawio::star_svg(&input, &result),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_star_units_and_residual_states() {
        let input = r#"{"particle":"proton","material":"al","energies_mev":[0.001,10],"degrader":{"areal_density_g_cm2":0.1}}"#;
        let output = evaluate_request(input).unwrap();
        assert_eq!(output["result"]["result"]["rows"][1]["csda_g_cm2"], 0.1705);
        assert_eq!(
            output["result"]["result"]["rows"][0]["residual"]["status"],
            "stopped"
        );
        let csv = output["csv"].as_str().unwrap();
        assert!(csv.contains("residual_energy_mev") && csv.contains(",stopped,0,0"));
        assert!(
            output["rb"]
                .as_str()
                .unwrap()
                .contains("s.energy(mev: 1e1)")
        );
        assert!(output["svg"].as_str().unwrap().contains("&lt;mxfile&gt;"));
        assert!(
            evaluate_request(r#"{"particle":"proton","material":"al","energies_mev":[]}"#).is_err()
        );
    }
}
