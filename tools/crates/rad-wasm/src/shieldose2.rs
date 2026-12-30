use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(request: &str) -> Output {
    let input: rad_shieldose2::Input = parse(request)?;
    let rows = rad_shieldose2::solve(&input)?;
    Ok(json!({
        "result": {"tool": "shieldose2", "input": input, "rows": rows},
        "csv": rad_export::shieldose2_csv(&rows),
        "rb": rad_export::shieldose2_ruby(&input),
        "svg": rad_drawio::shieldose2_svg(&rows),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_dose_results_without_treating_null_as_zero() {
        let request = r#"{"detector":"si","geometry":"spherical","nuclear":"none","depth_unit":"g_cm2","depths":[5,7,15],"duration_s":1,
          "electrons":[{"energy_mev":0.01,"differential":1e8},{"energy_mev":0.5,"differential":1e6},{"energy_mev":10,"differential":1e4}]}"#;
        let output = evaluate_request(request).unwrap();
        assert!(output["result"]["rows"][0]["electrons_rad"].is_null());
        assert_eq!(output["result"]["rows"][2]["electrons_rad"], 0.0);
        assert!(output["csv"].as_str().unwrap().contains("5,0,0,,"));
        let svg = output["svg"].as_str().unwrap();
        assert!(svg.contains("<text") && svg.contains("&lt;mxfile&gt;"));
        assert!(!svg.contains("foreignObject") && !svg.contains("<script"));
        assert!(
            output["rb"]
                .as_str()
                .unwrap()
                .starts_with("Radiation::SHIELDOSE2.new")
        );
        assert!(evaluate_request(&request.replace("[5,7,15]", "[]")).is_err());
        assert!(evaluate_request(&request.replace("\"si\"", "\"iron\"")).is_err());
    }
}
