use super::*;
use rad_see::fluence::{Segment, State, convert_current, profile, required_time, silicon_dose};
use std::fmt::Write;

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Phase {
    Active,
    DeadTime,
    Off,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Interval {
    flux_cm2_s: f64,
    duration_s: f64,
    state: Phase,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Reverse {
    fluence_cm2: f64,
    flux_cm2_s: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum CurrentUnit {
    A,
    Ua,
    Na,
    Pa,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Direction {
    ToFlux,
    ToCurrent,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Beam {
    value: f64,
    unit: CurrentUnit,
    area_cm2: f64,
    charge: u32,
    direction: Direction,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    segments: Vec<Interval>,
    target: Option<Reverse>,
    let_mev_cm2_mg_si: Option<f64>,
    beam: Option<Beam>,
}

pub(super) fn evaluate(input: &str) -> Output {
    let request: Request = parse(input)?;
    if request.segments.len() > MAX_POINTS {
        return Err("区間は1024件以下にしてください。".into());
    }
    let segments: Vec<_> = request
        .segments
        .into_iter()
        .map(|interval| Segment {
            flux: interval.flux_cm2_s,
            duration: interval.duration_s,
            state: match interval.state {
                Phase::Active => State::Active,
                Phase::DeadTime => State::DeadTime,
                Phase::Off => State::Off,
            },
        })
        .collect();
    let rows = profile(&segments)?;
    let time = request
        .target
        .as_ref()
        .map(|target| required_time(target.fluence_cm2, target.flux_cm2_s))
        .transpose()?;
    let incident = rows.last().map_or(0.0, |row| row.incident);
    let dose = request
        .let_mev_cm2_mg_si
        .map(|value| silicon_dose(value, incident))
        .transpose()?;
    let mut csv = String::from("# tool=fluence-calculator\n# model=piecewise-constant-flux\n");
    let beam = request.beam.map(|beam| {
        let (unit, scale) = match beam.unit { CurrentUnit::A => ("A", 1.0), CurrentUnit::Ua => ("µA", 1e-6), CurrentUnit::Na => ("nA", 1e-9), CurrentUnit::Pa => ("pA", 1e-12) };
        let to_flux = matches!(beam.direction, Direction::ToFlux);
        let converted = convert_current(beam.value, beam.area_cm2, beam.charge, scale, to_flux)?;
        let (flux, current) = if to_flux { (converted, beam.value) } else { (beam.value, converted) };
        writeln!(csv, "# beam_flux_cm2_s={flux},current={current},current_unit={unit},area_cm2={},charge={}", beam.area_cm2, beam.charge).unwrap();
        Ok::<_, &'static str>(json!({ "flux_cm2_s": flux, "current": current, "current_unit": unit }))
    }).transpose()?;
    if let Some(target) = &request.target {
        writeln!(
            csv,
            "# target_cm2={},target_flux_cm2_s={},required_s={}",
            target.fluence_cm2,
            target.flux_cm2_s,
            time.unwrap()
        )
        .unwrap();
    }
    if let Some((gy, krad)) = dose {
        writeln!(
            csv,
            "# let_mev_cm2_mg_si={},dose_gy_si={gy},dose_krad_si={krad}",
            request.let_mev_cm2_mg_si.unwrap()
        )
        .unwrap();
    }
    csv.push_str("state,flux_cm2_s,duration_s,end_s,effective_cm2,incident_cm2\n");
    let data: Vec<_> = rows
        .iter()
        .map(|row| {
            let state = match row.segment.state {
                State::Active => "active",
                State::DeadTime => "dead_time",
                State::Off => "off",
            };
            writeln!(
                csv,
                "{state},{},{},{},{},{}",
                row.segment.flux, row.segment.duration, row.end, row.effective, row.incident
            )
            .unwrap();
            json!({
                "state": state, "flux_cm2_s": row.segment.flux, "duration_s": row.segment.duration,
                "end_s": row.end, "effective_cm2": row.effective, "incident_cm2": row.incident
            })
        })
        .collect();
    Ok(json!({
        "result": {
            "rows": data, "incident_cm2": incident, "effective_cm2": rows.last().map_or(0.0, |row| row.effective), "beam": beam,
            "required_time": time.map(|seconds| json!({ "seconds": seconds, "minutes": seconds / 60.0, "hours": seconds / 3600.0 })),
            "dose": dose.map(|(gy, krad)| json!({ "gy_si": gy, "krad_si": krad })),
        },
        "csv": csv,
        "svg": rad_drawio::fluence_svg(&rows, request.target.map(|target| target.fluence_cm2)),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fluence_payload_contains_plot_and_exports() {
        let result = evaluate(r#"{"segments":[{"flux_cm2_s":10,"duration_s":2,"state":"dead_time"}],"target":{"fluence_cm2":40,"flux_cm2_s":20}}"#).unwrap();
        assert_eq!(result["result"]["required_time"]["seconds"], 2.0);
        assert_eq!(result["result"]["incident_cm2"], 20.0);
        assert_eq!(result["result"]["effective_cm2"], 0.0);
        assert!(
            result["csv"]
                .as_str()
                .unwrap()
                .contains("dead_time,10,2,2,0,20")
        );
        assert!(result["svg"].as_str().unwrap().contains("&lt;mxfile&gt;"));
        assert!(
            evaluate(r#"{"segments":[]}"#).unwrap()["result"]["rows"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        assert!(
            evaluate(r#"{"segments":[{"flux_cm2_s":10,"duration_s":2,"state":"unsupported"}]}"#)
                .is_err()
        );
    }
}
