import argparse
import csv
import math
from pathlib import Path

from al_slab import Slab
from belt_spectra import ORBITS
from sep_cutoff import MASS, directions, rigidity
from sep_let import integral, stopping_table
from shielded_let import THICKNESSES, energy_cells, exit_let, projected_weights


def spectra(incident, slabs, stopping, orbit, step, angles, oxygen_charge,
            thresholds, subdivisions):
    nodes, cells = {}, {}
    for z, spectrum in incident.items():
        charge = oxygen_charge if z == 8 else z
        nodes[z] = [(energy, rigidity(z, charge, energy), flux)
                    for energy, flux in spectrum]
        cells[z] = [(energy, rigidity(z, charge, energy), flux * math.pi)
                    for energy, flux in energy_cells(spectrum, subdivisions)]
    weights = projected_weights(
        directions(orbit, step, angles, projected=True),
        [r for grid in (nodes, cells) for species in grid.values() for _, r, _ in species], angles,
    )
    for thickness in THICKNESSES:
        if thickness == 0:
            curves = [(integral([(e, flux * min(1., math.fsum(weights[r])) * math.pi)
                                 for e, r, flux in nodes[z]], stopping[z], thresholds), 0., 0.)
                      for z in MASS]
        else:
            curves = [exit_let(cells[z], weights, mass, slabs[z], thickness,
                               stopping[z], thresholds) for z, mass in MASS.items()]
        unresolved = math.fsum(value for _, _, value in curves)
        for i, threshold in enumerate(thresholds):
            species = tuple(curve[i] for curve, _, _ in curves)
            yield orbit, thickness, threshold, math.fsum(species), unresolved, *species


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("incident", type=Path)
    parser.add_argument("al_dir", type=Path)
    parser.add_argument("proton_si", type=Path)
    parser.add_argument("alpha_si", type=Path)
    parser.add_argument("oxygen_si", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--step", type=int, default=60)
    parser.add_argument("--angles", type=int, default=16)
    parser.add_argument("--subdivisions", type=int, default=4)
    parser.add_argument("--oxygen-charge", type=float, default=6.8)
    args = parser.parse_args()
    if min(args.step, args.angles, args.subdivisions) <= 0 or not 1 <= args.oxygen_charge <= 8:
        parser.error("Expected positive step, angles and subdivisions, and oxygen charge in [1, 8]")
    incident = {z: [] for z in MASS}
    with args.incident.open(newline="") as source:
        for row in csv.DictReader(source):
            incident[int(row["Z"])].append((float(row["energy_MeV_per_nucleon"]),
                                            float(row["mean_flux_per_cm2_sr_day_MeV_per_nucleon"])))
    slabs, stopping = {}, {}
    for z, path in zip(MASS, (args.proton_si, args.alpha_si, args.oxygen_si), strict=True):
        with (args.al_dir / f"al-z{z}.csv").open(newline="") as source:
            slabs[z] = Slab.from_stopping_rows(csv.DictReader(source), hadronic=True)
        with path.open(newline="") as source:
            stopping[z] = stopping_table(source, z)
    thresholds = [10**(-3 + i / 40) for i in range(161)]
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("orbit", "al_mm", "LET_Si_MeV_cm2_mg", "total_flux_per_cm2_day",
                         "possibly_stopped_or_untabulated_flux_upper_bound_per_cm2_day",
                         "H_flux_per_cm2_day", "He_flux_per_cm2_day", "O_flux_per_cm2_day"))
        for orbit in (*ORBITS, "outside"):
            writer.writerows(spectra(incident, slabs, stopping, orbit, args.step, args.angles,
                                     args.oxygen_charge, thresholds, args.subdivisions))


if __name__ == "__main__":
    main()
