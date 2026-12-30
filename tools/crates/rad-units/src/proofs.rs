use super::*;

#[kani::proof]
fn quantities_accept_only_their_finite_domain() {
    let x: f64 = kani::any();
    let positive = x >= f64::from_bits(1) && x <= f64::MAX;
    let nonnegative = x >= 0.0 && x <= f64::MAX;
    assert_eq!(FluenceCm2::new(x).is_ok(), positive);
    assert_eq!(EnergyMeV::new(x).is_ok(), positive);
    assert_eq!(LetMevCm2Mg::new(x).is_ok(), nonnegative);
    assert_eq!(CrossSectionCm2::new(x).is_ok(), nonnegative);
    assert_eq!(DoseGySi::new(x).is_ok(), nonnegative);
    assert_eq!(DoseRadSi::new(x).is_ok(), nonnegative);
    assert_eq!(DoseKradSi::new(x).is_ok(), nonnegative);
    assert_eq!(AngleDeg::new(x).is_ok(), x >= 0.0 && x < 90.0);
    assert_eq!(
        ConfidenceLevel::new(x).is_ok(),
        x >= f64::from_bits(1) && x < 1.0
    );
}

fn cosine_factor(_: AngleDeg) -> f64 {
    kani::any_where(|factor: &f64| *factor >= 0.5 && *factor <= 1.0)
}

#[kani::proof]
#[kani::stub(AngleDeg::cosine, cosine_factor)]
fn projection_with_positive_bounded_cosine() {
    let angle = AngleDeg::new(0.0).unwrap();
    let let_si = LetMevCm2Mg::new(1.0).unwrap();
    let beam = FluenceCm2::new(1.0).unwrap();
    let factor = angle.cosine();
    assert!(factor > 0.0);
    let effective = angle.effective_let(let_si).unwrap().get();
    let projected = angle.projected_fluence(beam).unwrap().get();
    assert!(effective >= let_si.get() && effective <= 2.0);
    assert!(projected >= 0.5 && projected <= beam.get());
}
