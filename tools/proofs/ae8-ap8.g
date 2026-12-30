@rnd = float<ieee_64, ne>;
delta = lo - hi;
delta_fp = rnd(lo - hi);
rate = delta / width;
rate_fp = rnd(delta_fp / width);
{
  lo in [0, 1000000000000] /\ hi in [0, 1000000000000] /\
  delta in [0, 1000000000000] /\ width in [0.125, 400]
  ->
  rate_fp in [0, 8000000000000] /\ |rate_fp - rate| in [0, 1b-9]
}
