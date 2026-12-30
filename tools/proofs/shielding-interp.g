@rnd = float<ieee_64, ne>;
num = x - lo;
den = hi - lo;
t = num / den;
t_round = rnd(rnd(x - lo) / rnd(hi - lo));
step = t * log_delta;
step_round = rnd(t_round * log_delta);
{
  num in [1b-20, 1b20] /\ den in [1b-20, 1b20] /\ log_delta in [1b-20, 1b10]
  ->
  t_round -/ t in [-1b-50, 1b-50] /\ step_round -/ step in [-1b-49, 1b-49]
}
