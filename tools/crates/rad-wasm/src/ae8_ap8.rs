use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(input: &str) -> Output {
    let input: rad_ae8_ap8::Input = parse(input)?;
    let result = rad_ae8_ap8::evaluate(&input)?;
    Ok(json!({
        "result": {"tool": "ae8-ap8", "model": input.model.label(), "input": input, "spectrum": result},
        "csv": rad_export::belt_csv(&input, &result),
        "rb": rad_export::belt_ruby(&input),
        "svg": rad_drawio::belt_svg(input.model.label(), &result.rows),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_a_spectrum_and_rejects_empty_and_invalid_requests() {
        let output =
            evaluate_request(r#"{"model":"ap8_min","l_shell":2,"b_b0":1.2,"energies_mev":[1,10]}"#)
                .unwrap();
        assert_eq!(
            output["result"]["spectrum"]["rows"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert!(output["csv"].as_str().unwrap().contains("integral_cm2_s"));
        assert!(output["rb"].as_str().unwrap().contains("Radiation::AE8AP8"));
        assert!(output["svg"].as_str().unwrap().contains("&lt;mxfile&gt;"));
        for energies in ["[]", "[401]"] {
            assert!(
                evaluate_request(&format!(
                    r#"{{"model":"ap8_min","l_shell":2,"b_b0":1.2,"energies_mev":{energies}}}"#
                ))
                .is_err()
            );
        }
    }
}
