use super::{Output, parse};
use rad_tid::{Condition, MAX_CASES, evaluate};
use serde::Deserialize;
use serde_json::json;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    conditions: Vec<Condition>,
}

pub fn evaluate_request(input: &str) -> Output {
    let request: Request = parse(input)?;
    if !(1..=MAX_CASES).contains(&request.conditions.len()) {
        return Err(format!("計算条件は 1～{MAX_CASES} 件としてください。"));
    }
    let rows = request
        .conditions
        .iter()
        .copied()
        .enumerate()
        .map(|(i, condition)| {
            evaluate(condition).map_err(|message| format!("条件 {}：{message}", i + 1))
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(json!({
        "result": rad_export::tid_snapshot(&request.conditions, &rows),
        "csv": rad_export::tid_csv(&request.conditions, &rows),
        "svg": rad_drawio::tid_svg(&rows),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typed_results_and_exports() {
        let value = evaluate_request(r#"{"conditions":[{"op":"dose","material":"si_o2","value":1,"from":"krad","to":"gy"}]}"#).unwrap();
        assert_eq!(value["result"]["rows"][0]["value"], 10.0);
        assert_eq!(value["result"]["rows"][0]["material"], "si_o2");
        assert!(value["csv"].as_str().unwrap().contains("si_o2"));
        let svg = value["svg"].as_str().unwrap();
        assert!(svg.contains("&lt;mxfile&gt;") && svg.contains("<text"));
        assert!(!svg.contains("foreignObject") && !svg.contains("<script"));
        assert!(evaluate_request(r#"{"conditions":[]}"#).is_err());
        assert!(evaluate_request(r#"{"conditions":[{"op":"dose","material":"si","value":-1,"from":"gy","to":"rad"}]}"#).is_err());
    }
}
