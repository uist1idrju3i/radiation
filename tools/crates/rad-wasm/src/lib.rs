#![cfg(any(target_arch = "wasm32", test))]

use rad_see::{Condition, Row, sweep, tilt};
use rad_units::{AngleDeg, ConfidenceLevel, EnergyMeV, FluenceCm2, LetMevCm2Mg, Observation};
use serde::Deserialize;
use serde_json::{Value, json};

mod fluence;

const MAX_POINTS: usize = 1024;

#[derive(Deserialize)]
#[serde(tag = "status", rename_all = "snake_case", deny_unknown_fields)]
enum InputObservation {
    Observed { events: String },
    Unobserved {},
}

impl InputObservation {
    fn parse(self) -> Result<Observation, String> {
        match self {
            Self::Unobserved {} => Ok(Observation::Unobserved),
            Self::Observed { events } => {
                if events.len() <= 20
                    && events.bytes().all(|b| b.is_ascii_digit())
                    && let Ok(count) = events.parse::<u64>()
                {
                    return Ok(Observation::Observed(count));
                }
                Err("events: expected a decimal u64 string".into())
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Point {
    energy_mev: f64,
    fluence_cm2: f64,
    observation: InputObservation,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Sweep {
    confidence: f64,
    points: Vec<Point>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Tilt {
    angle_deg: f64,
    let_mev_cm2_mg_si: f64,
    beam_fluence_cm2: f64,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    Sweep(Sweep),
    Tilt(Tilt),
}

type Output = Result<Value, String>;

fn parse<T: serde::de::DeserializeOwned>(input: &str) -> Result<T, String> {
    serde_json::from_str(input).map_err(|e| e.to_string())
}

fn numeric<T>(result: Result<T, rad_units::Error>) -> Result<T, String> {
    result.map_err(|e| e.to_string())
}

fn evaluate_sweep(request: Sweep) -> Result<(Vec<Row>, ConfidenceLevel), String> {
    if request.points.len() > MAX_POINTS {
        return Err(format!("points: maximum {MAX_POINTS}"));
    }
    let confidence = numeric(ConfidenceLevel::new(request.confidence))?;
    let points = request
        .points
        .into_iter()
        .enumerate()
        .map(|(i, point)| {
            let convert = || -> Result<Condition, String> {
                Ok(Condition {
                    energy: numeric(EnergyMeV::new(point.energy_mev))?,
                    fluence: numeric(FluenceCm2::new(point.fluence_cm2))?,
                    observation: point.observation.parse()?,
                })
            };
            convert().map_err(|err| format!("points[{i}]: {err}"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok((numeric(sweep(&points, confidence))?, confidence))
}

fn see_eval(input: &str) -> Output {
    match parse(input)? {
        Request::Sweep(request) => {
            let (rows, confidence) = evaluate_sweep(request)?;
            Ok(rad_export::snapshot(&rows, confidence))
        }
        Request::Tilt(request) => {
            let (effective_let, fluence) = numeric(tilt(
                numeric(AngleDeg::new(request.angle_deg))?,
                numeric(LetMevCm2Mg::new(request.let_mev_cm2_mg_si))?,
                numeric(FluenceCm2::new(request.beam_fluence_cm2))?,
            ))?;
            Ok(json!({
                "effective_let_mev_cm2_mg_si": effective_let.get(),
                "die_fluence_cm2": fluence.get(),
                "model": "thin-slab-normal-incidence-equivalent",
                "reference": "/guide/see-testing/#tilt-angle"
            }))
        }
    }
}

fn drawio_svg(input: &str) -> Output {
    let (rows, _) = evaluate_sweep(parse(input)?)?;
    Ok(json!(rad_drawio::see_svg(&rows)))
}

fn csv_export(input: &str) -> Output {
    let (rows, confidence) = evaluate_sweep(parse(input)?)?;
    Ok(json!(rad_export::csv(&rows, confidence)))
}

fn ruby_highlight(input: &str) -> Output {
    Ok(json!(rad_ruby_hl::highlight(input)))
}

#[cfg(target_arch = "wasm32")]
mod abi {
    use super::*;
    use std::cell::RefCell;

    const MAX_BYTES: u32 = 256 * 1024;

    #[derive(Default)]
    struct Buffers {
        input: Option<Vec<u8>>,
        output: Vec<u8>,
    }

    thread_local! {
        static BUFFERS: RefCell<Buffers> = RefCell::new(Buffers::default());
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn alloc(len: u32) -> u32 {
        BUFFERS.with_borrow_mut(|buffers| {
            if len > MAX_BYTES || buffers.input.is_some() {
                return 0;
            }
            let mut input = Vec::with_capacity((len as usize).max(1));
            input.resize(len as usize, 0);
            let ptr = input.as_mut_ptr() as u32;
            buffers.input = Some(input);
            ptr
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn dealloc(ptr: u32) {
        BUFFERS.with_borrow_mut(|buffers| {
            if buffers
                .input
                .as_ref()
                .is_some_and(|v| v.as_ptr() as u32 == ptr)
            {
                buffers.input = None;
            }
        });
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn result_len() -> u32 {
        BUFFERS.with_borrow(|buffers| buffers.output.len() as u32)
    }

    fn dispatch(ptr: u32, len: u32, run: impl FnOnce(&str) -> Output) -> u32 {
        BUFFERS.with_borrow_mut(|buffers| {
            let result = buffers
                .input
                .as_ref()
                .filter(|v| v.as_ptr() as u32 == ptr)
                .and_then(|v| v.get(..len as usize))
                .ok_or_else(|| "invalid input buffer".to_owned())
                .and_then(|bytes| std::str::from_utf8(bytes).map_err(|e| e.to_string()))
                .and_then(run);
            let envelope = match result {
                Ok(result) => json!({"ok": true, "result": result}),
                Err(error) => json!({"ok": false, "error": error}),
            };
            buffers.output = serde_json::to_vec(&envelope).expect("JSON value serializes");
            buffers.output.as_ptr() as u32
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn rad_see_eval(ptr: u32, len: u32) -> u32 {
        dispatch(ptr, len, see_eval)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn rad_ruby_highlight(ptr: u32, len: u32) -> u32 {
        dispatch(ptr, len, ruby_highlight)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn rad_drawio_svg(ptr: u32, len: u32) -> u32 {
        dispatch(ptr, len, drawio_svg)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn rad_csv_export(ptr: u32, len: u32) -> u32 {
        dispatch(ptr, len, csv_export)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn rad_fluence_eval(ptr: u32, len: u32) -> u32 {
        dispatch(ptr, len, fluence::evaluate)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strict_sweep_and_unobserved_validation() {
        let input = r#"{"confidence":0.95,"points":[{"energy_mev":200,"fluence_cm2":1e7,"observation":{"status":"unobserved"}}]}"#;
        let eval = see_eval(&format!(r#"{{"op":"sweep",{}"#, &input[1..])).unwrap();
        assert_eq!(eval["rows"][0]["status"], "unobserved");
        assert!(eval["rows"][0]["upper_limit_cm2"].is_null());
        assert!(
            csv_export(input)
                .unwrap()
                .as_str()
                .unwrap()
                .contains("unobserved")
        );
        assert!(
            drawio_svg(input)
                .unwrap()
                .as_str()
                .unwrap()
                .contains("<svg")
        );
        assert!(
            csv_export(&input.replace("unobserved\"", "unobserved\",\"events\":\"0\"")).is_err()
        );
        assert!(drawio_svg(&input.replace("1e7", "0")).is_err());
        assert!(
            see_eval(r#"{"op":"sweep","confidence":0.95,"points":[],"unknown":true}"#).is_err()
        );
    }

    #[test]
    fn tilt_and_highlight_use_input_verbatim() {
        let input = r#"{"op":"tilt","angle_deg":0,"let_mev_cm2_mg_si":10,"beam_fluence_cm2":1e7}"#;
        assert_eq!(
            see_eval(input).unwrap()["effective_let_mev_cm2_mg_si"],
            10.0
        );
        assert!(see_eval(&input.replace(":0,", ":90,")).is_err());
        assert!(
            ruby_highlight("<")
                .unwrap()
                .as_str()
                .unwrap()
                .contains("&lt;")
        );
    }

    #[test]
    fn limits_point_count() {
        let points = vec![
            json!({"energy_mev": 20, "fluence_cm2": 1e7,
            "observation": {"status": "observed", "events": "0"}});
            MAX_POINTS + 1
        ];
        let input = json!({"confidence": 0.95,"points": points});
        assert!(
            csv_export(&input.to_string())
                .unwrap_err()
                .contains("maximum")
        );
    }
}
