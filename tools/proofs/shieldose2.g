@rnd = float<ieee_64, ne>;

depth = thickness / (10 / 2.7);
factor = rnd(10 / rnd(2.7));
depth_fp = rnd(thickness / factor);

{
  thickness in [0, 185]
  -> depth_fp in [0, 50] /\ |depth_fp - depth| in [0, 1b-45]
}
