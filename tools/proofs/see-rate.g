@rnd = float<ieee_64, ne>;
integrated = flux * width;
contribution = integrated * sigma;
expected = contribution * seconds * devices;
integrated_round = rnd(flux * width);
contribution_round = rnd(integrated_round * sigma);
expected_round = rnd(rnd(contribution_round * seconds) * devices);
{
  flux in [1b-30, 1b40] /\ width in [1b-20, 1b20] /\
  sigma in [1b-60, 1b4] /\ seconds in [1, 1b40] /\ devices in [1, 1b32]
  ->
  integrated_round -/ integrated in [-1b-53, 1b-53] /\
  contribution_round -/ contribution in [-1b-51, 1b-51] /\
  expected_round -/ expected in [-5b-53, 5b-53]
}
