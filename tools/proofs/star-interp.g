@rnd = float<ieee_64, ne>;
num = log_energy - log_min;
den = log_max - log_min;
t = num / den;
t_round = rnd(rnd(log_energy - log_min) / rnd(log_max - log_min));
step = t * log_delta;
step_round = rnd(t_round * log_delta);
{
  num in [1b-20, 1b5] /\ den in [1b-20, 1b5] /\ log_delta in [-1b5, 1b5] /\ t in [0, 1]
  ->
  |t_round - t| in [0, 1b-50] /\ |step_round - step| in [0, 1b-44]
}
