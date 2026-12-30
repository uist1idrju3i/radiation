use super::{Output, parse};
use serde_json::json;

pub fn evaluate_request(input: &str) -> Output {
    let input: rad_igrf::Input = parse(input)?;
    let rows = rad_igrf::evaluate(&input)?;
    Ok(json!({
        "result": rad_export::igrf_snapshot(&input, &rows),
        "csv": rad_export::igrf_csv(&input, &rows),
        "rb": rad_export::igrf_ruby(&input),
        "svg": rad_drawio::igrf_svg(input.year, &rows),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_fields_with_units_and_rejects_empty_requests() {
        let response = evaluate_request(
            r#"{"year":2025,"points":[{"lat_deg":35,"lon_deg":139,"alt_km":500}]}"#,
        )
        .unwrap();
        let value = response["result"]["rows"][0]["total_nt"].as_f64().unwrap();
        assert!((value - 36736.0).abs() < 1.0);
        assert!(
            response["csv"]
                .as_str()
                .unwrap()
                .contains("vertical_cutoff_dipole_gv")
        );
        assert!(
            response["rb"]
                .as_str()
                .unwrap()
                .contains("coordinates: :geodetic")
        );
        assert!(response["svg"].as_str().unwrap().contains("&lt;mxfile&gt;"));
        assert!(evaluate_request(r#"{"year":2025,"points":[]}"#).is_err());
    }
}
