use super::*;

#[kani::proof]
fn unobserved_has_no_estimate() {
    let fluence: f64 = kani::any();
    let confidence: f64 = kani::any();
    if let (Ok(fluence), Ok(confidence)) =
        (FluenceCm2::new(fluence), ConfidenceLevel::new(confidence))
    {
        assert_eq!(
            evaluate(Observation::Unobserved, fluence, confidence),
            Ok(Estimate::Unobserved)
        );
    }
}

#[kani::proof]
fn zero_event_preset_bounds_on_dyadic_fluence() {
    let confidence = ConfidenceLevel::new(match kani::any::<u8>() % 4 {
        0 => 0.5,
        1 => 0.9,
        2 => 0.95,
        _ => 0.99,
    })
    .unwrap();
    let fluence = FluenceCm2::new(if kani::any() { 1.0 } else { 2.0 }).unwrap();
    match evaluate(Observation::Observed(0), fluence, confidence).unwrap() {
        Estimate::ZeroEvents {
            upper_limit,
            confidence: returned,
            numeric_interval: Some(interval),
        } => {
            assert_eq!(returned, confidence);
            assert!(upper_limit.get().is_finite() && upper_limit.get() > 0.0);
            assert!(interval.lower <= upper_limit.get() && upper_limit.get() <= interval.upper);
        }
        _ => panic!("expected a zero-event estimate with numeric enclosure"),
    }
}

#[kani::proof]
fn measured_cross_section_decreases_with_doubled_fluence() {
    let count = 1 + u64::from(kani::any::<u8>());
    let confidence = ConfidenceLevel::new(0.95).unwrap();
    let measure = |fluence| match evaluate(
        Observation::Observed(count),
        FluenceCm2::new(fluence).unwrap(),
        confidence,
    )
    .unwrap()
    {
        Estimate::Measured(result) => result.get(),
        _ => panic!("expected a measured cross section"),
    };
    let low_fluence = measure(1.0);
    let high_fluence = measure(2.0);
    assert!(high_fluence.is_finite() && high_fluence > 0.0);
    assert_eq!(low_fluence, count as f64);
    assert_eq!(high_fluence * 2.0, low_fluence);
    assert!(high_fluence < low_fluence);
}
