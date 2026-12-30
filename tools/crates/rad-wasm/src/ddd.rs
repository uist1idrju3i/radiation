use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(input: &str) -> Output {
    let input: rad_ddd::Input = parse(input)?;
    let results = rad_ddd::evaluate(&input)?;
    Ok(json!({
        "result": rad_export::ddd_snapshot(&input, &results),
        "csv": rad_export::ddd_csv(&input, &results),
        "rb": rad_export::ddd_ruby(&input),
        "svg": rad_drawio::ddd_svg(&input, &results),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_reference_and_returns_replayable_exports() {
        let input = r#"{"material":"si","reference":{"material":"si","particle":"neutron","energy_mev":1,"niel_mev_cm2_g":0.002},"bins":[{"particle":"proton","energy_mev":10,"fluence_cm2":100000000,"niel_mev_cm2_g":0.005}]}"#;
        let output = evaluate_request(input).unwrap();
        assert_eq!(output["result"]["result"]["equivalent_fluence_cm2"], 2.5e8);
        assert!(output["rb"].as_str().unwrap().contains(":neutron"));
        assert!(output["csv"].as_str().unwrap().contains("si,neutron,1,"));
        assert!(output["svg"].as_str().unwrap().contains("&lt;mxfile&gt;"));
        assert!(evaluate_request(&input.replacen("\"si\"", "\"ge\"", 1)).is_err());
    }
}
