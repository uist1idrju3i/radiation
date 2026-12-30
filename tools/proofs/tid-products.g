@rnd = float<ieee_64, ne>;

required = dose * eldrs * lot * rdm;
rounded_required = rnd(rnd(rnd(dose * eldrs) * lot) * rdm);
gy = larger * coefficient * smaller;
rounded_gy = rnd(rnd(larger * coefficient) * smaller);
{
  dose in [1b-20, 1b20] /\ eldrs in [1, 100] /\ lot in [1, 100] /\ rdm in [1, 100] /\
  larger in [1b-30, 1b60] /\ smaller in [1b-30, 1b60] /\ coefficient in [1b-23, 1b-22]
  ->
  rounded_required -/ required in [-1b-51, 1b-51] /\
  rounded_gy -/ gy in [-1b-51, 1b-51]
}
