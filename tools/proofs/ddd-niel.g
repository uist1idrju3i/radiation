@rnd = float<ieee_64, ne>;
ddd = fluence * niel;
eq = ddd / ref;
relative = niel / ref;
ddd_round = rnd(fluence * niel);
eq_round = rnd(ddd_round / ref);
relative_round = rnd(niel / ref);
{
  fluence in [1b-20, 1b60] /\ niel in [1b-30, 1b10] /\ ref in [1b-30, 1b10]
  ->
  ddd_round -/ ddd in [-1b-53, 1b-53] /\
  eq_round -/ eq in [-1b-51, 1b-51] /\
  relative_round -/ relative in [-1b-53, 1b-53]
}
