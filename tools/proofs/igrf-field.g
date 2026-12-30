@rnd = float<ieee_64, ne>;
t = offset / 5;
t_fp = rnd(offset / 5);
d = b - a;
d_fp = rnd(b - a);
c = a + t * d;
c_fp = rnd(a + rnd(t_fp * d_fp));
{
  offset in [0, 5] /\ a in [-32768, 32768] /\ b in [-32768, 32768] /\
  t in [0, 1]
  ->
  |t_fp - t| in [0, 1b-53] /\ |c_fp - c| in [0, 1b-33]
}
