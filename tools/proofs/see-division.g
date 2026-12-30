@rnd = float<ieee_64, ne>;

sigma = count / fluence;
rounded_sigma = rnd(sigma);
upper = numerator / fluence;
rounded_upper = rnd(upper);
{
  count in [1, 1b64] /\ fluence in [1b-20, 1b67] /\ numerator in [0.5, 5]
  ->
  rounded_sigma in [1b-68, 1b85] /\ rounded_upper in [1b-69, 1b23] /\
  rounded_sigma -/ sigma in [-1b-53, 1b-53] /\
  rounded_upper -/ upper in [-1b-53, 1b-53]
}
