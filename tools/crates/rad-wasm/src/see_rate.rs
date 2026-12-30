use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(input: &str) -> Output {
    let input: rad_see_rate::Input = parse(input)?;
    let result = rad_see_rate::evaluate(&input)?;
    Ok(json!({
        "result": rad_export::see_rate_snapshot(&input, &result),
        "csv": rad_export::see_rate_csv(&input, &result),
        "rb": rad_export::see_rate_ruby(&input),
        "svg": rad_drawio::see_rate_svg(&input, &result),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emits_partial_results_and_rejects_empty_spectrum() {
        let input = r#"{"axis":"proton_energy_mev","device_count":"2","response":{"kind":"weibull","sigma_sat_cm2":0.0001,"threshold":2,"w":1,"s":1,"min":1,"max":4},"bins":[{"energy_mev":2,"fluence_cm2":5},{"energy_mev":5,"fluence_cm2":5}]}"#;
        let output = evaluate_request(input).unwrap();
        assert_eq!(output["result"]["result"]["unevaluated_fraction"], 0.5);
        assert!(output["result"]["result"]["rows"][1]["sigma_cm2"].is_null());
        assert!(output["svg"].as_str().unwrap().contains("&lt;mxfile&gt;"));
        assert!(
            evaluate_request(
                input
                    .split_once("\"bins\":")
                    .map(|(head, _)| format!("{head}\"bins\":[]}}"))
                    .unwrap()
                    .as_str()
            )
            .is_err()
        );
    }
}
