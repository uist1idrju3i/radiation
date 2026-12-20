import argparse
from bisect import bisect_right
import csv
import math
from pathlib import Path

from al_slab import BelowStoppingTable, Slab
from belt_plots import ORBITS, spectra
from belt_spectra import MODELS
from shielded_let import THICKNESSES, energy_cells


MIN_SHIELDED_ELECTRON_MEV = .01


def transport(spectrum, slab, thickness, angles, subdivisions, edges):
    bins = [0.] * (len(edges) - 1)
    unresolved = 0.
    for e, flux in energy_cells(spectrum, subdivisions):
        for i in range(angles):
            mu = (i + .5) / angles
            rate = flux * mu / (2 * angles)
            try:
                after, survival = slab.transmit(e, thickness, mu)
            except BelowStoppingTable:
                unresolved += rate
                continue
            if not survival:
                continue
            index = bisect_right(edges, after) - 1
            if not 0 <= index < len(bins):
                raise ValueError(f"Exit energy outside output grid: {after}")
            bins[index] += rate * survival
    return bins, unresolved


def electron_exit_edges(edges):
    return sorted(set(edges[::2]) | {edges[-1], MIN_SHIELDED_ELECTRON_MEV})


def rows(data, slabs, angles, subdivisions):
    for model in MODELS:
        energies = {e for _, m, e in data if m == model}
        minimum = min(energies)
        edges = sorted(energies | {10**(-4 + i / 12) for i in range(49)
                                   if 10**(-4 + i / 12) < minimum})
        for orbit in ORBITS:
            spectrum = sorted((e, j) for (o, m, e), j in data.items() if (o, m) == (orbit, model))
            covered = [(a, b) for (a, j0), (b, j1) in zip(spectrum, spectrum[1:])
                       if j0 is not None and j1 is not None]
            for thickness in THICKNESSES:
                electron_shielded = model == "AE8 MAX" and thickness > 0
                exit_edges = electron_exit_edges(edges) if electron_shielded else edges
                refinement = 4 if electron_shielded else 1
                results = [transport([(a, data[orbit, model, a]), (b, data[orbit, model, b])],
                                     slabs[model], thickness, angles * refinement,
                                     subdivisions * refinement, exit_edges)
                           for a, b in covered]
                bins = (map(math.fsum, zip(*(values for values, _ in results)))
                        if results else [0.] * (len(exit_edges) - 1))
                unresolved = math.fsum(value for _, value in results)
                for lo, hi, count in zip(exit_edges[:-1], exit_edges[1:], bins, strict=True):
                    flux = count / (hi - lo)
                    if thickness == 0 and not any(a <= lo <= hi <= b for a, b in covered):
                        flux = ""
                    yield orbit, model, thickness, lo, hi, math.sqrt(lo * hi), flux, unresolved


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("csv", type=Path, nargs="+")
    parser.add_argument("--al-electron", type=Path, required=True)
    parser.add_argument("--al-proton", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--angles", type=int, default=32)
    parser.add_argument("--subdivisions", type=int, default=16)
    args = parser.parse_args()
    if min(args.angles, args.subdivisions) <= 0:
        parser.error("Expected positive angles and subdivisions")
    data = spectra(args.csv)
    slabs = {}
    for model, path, hadronic in (("AE8 MAX", args.al_electron, False),
                                  ("AP8 MIN", args.al_proton, True)):
        with path.open(newline="") as source:
            slabs[model] = Slab.from_stopping_rows(csv.DictReader(source), hadronic=hadronic)
    with args.out.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("orbit", "model", "al_mm", "energy_lo_MeV", "energy_hi_MeV",
                         "energy_MeV", "flux_per_cm2_s_MeV",
                         "possibly_stopped_or_untabulated_flux_upper_bound_per_cm2_s"))
        writer.writerows(rows(data, slabs, args.angles, args.subdivisions))


if __name__ == "__main__":
    main()
