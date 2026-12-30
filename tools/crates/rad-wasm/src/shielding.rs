use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(input: &str) -> Output {
    let input: rad_shielding::Input = parse(input)?;
    let result = rad_shielding::evaluate(&input)?;
    Ok(json!({
        "result": rad_export::shielding_snapshot(&input, &result),
        "svg": rad_drawio::shielding_svg(&input, &result),
        "csv": rad_export::shielding_csv(&input, &result),
        "rb": rad_export::shielding_ruby(&input),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typed_input_and_exports() {
        let input = r#"{"material":"si","unit":"krad","axis":"al_mm","curves":[{"name":"A","points":[{"depth":{"al_mm":1},"dose":40},{"depth":{"al_mm":3},"dose":10}]}],"queries":[{"al_mm":2},{"al_mm":4}],"target":{"dose":40,"rdm":2}}"#;
        let output = evaluate_request(input).unwrap();
        let queries = &output["result"]["result"]["queries"];
        assert!((queries[0]["values"][0]["dose"].as_f64().unwrap() - 20.0).abs() < 1e-12);
        assert!(queries[1]["values"][0]["dose"].is_null());
        assert!(output["svg"].as_str().unwrap().contains("&lt;mxfile"));
        assert!(output["csv"].as_str().unwrap().contains("out_of_range"));
        assert!(
            output["rb"]
                .as_str()
                .unwrap()
                .contains("sh.target(dose: 40.0, rdm: 2.0)")
        );
        assert!(evaluate_request(&input.replace("\"al_mm\":3", "\"al_mm\":1")).is_err());
        assert!(evaluate_request("{}").is_err());
    }
}
