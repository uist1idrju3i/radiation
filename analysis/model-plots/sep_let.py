import argparse
from bisect import bisect_left
import csv
from itertools import groupby
import math
from pathlib import Path

from sep_cutoff import MASS


def validate(points, *, positive):
    if len(points) < 2 or any(not math.isfinite(x) or not math.isfinite(y) or
                             x <= 0 or y < 0 or (positive and y == 0) for x, y in points):
        raise ValueError("Invalid tabulation")
    if any(x0[0] >= x1[0] for x0, x1 in zip(points, points[1:])):
        raise ValueError("Energies must be strictly increasing")


def interpolate(table, energies, energy):
    i = bisect_left(energies, energy)
    if i < len(table) and energies[i] == energy:
        return table[i][1]
    if not 0 < i < len(table):
        raise ValueError(f"Energy outside tabulation: {energy}")
    x0, y0 = table[i - 1]
    x1, y1 = table[i]
    return y0 + (y1 - y0) * (energy - x0) / (x1 - x0)


def integral(flux, stopping, thresholds):
    validate(flux, positive=False)
    validate(stopping, positive=True)
    fgrid, sgrid = [x for x, _ in flux], [x for x, _ in stopping]
    energies = sorted(set(fgrid) | {x for x in sgrid if fgrid[0] < x < fgrid[-1]})
    nodes = [(x, interpolate(flux, fgrid, x), interpolate(stopping, sgrid, x)) for x in energies]
    sums = [0.] * len(thresholds)
    for (x0, y0, let0), (x1, y1, let1) in zip(nodes, nodes[1:]):
        for i, threshold in enumerate(thresholds):
            if max(let0, let1) < threshold:
                continue
            a, b = 0., 1.
            if let0 < threshold:
                a = (threshold - let0) / (let1 - let0)
            elif let1 < threshold:
                b = (threshold - let0) / (let1 - let0)
            sums[i] += (x1 - x0) * (b - a) * (y0 + (y1 - y0) * (a + b) / 2)
    return sums


def stopping_table(stream, z):
    return [(float(row["energy_MeV"]) / MASS[z], float(row["electronic_MeV_cm2_g"]) / 1000)
            for row in csv.DictReader(stream)]


def spectra(source, stopping, thresholds):
    records = {}
    for row in source:
        key = row["orbit"], float(row["charge"]), int(row["Z"])
        records.setdefault(key, []).append((float(row["energy_MeV_per_nucleon"]),
                                            float(row["mean_flux_per_cm2_day_MeV_per_nucleon"])))
    for orbit, items in groupby(sorted(records), key=lambda key: key[0]):
        keys = list(items)
        if sorted(z for _, _, z in keys) != sorted(MASS):
            raise ValueError(f"Expected exactly one charge case per species: {orbit}")
        curves = {z: integral(records[orbit, charge, z], stopping[z], thresholds)
                  for _, charge, z in keys}
        for i, threshold in enumerate(thresholds):
            h, he, o = (curves[z][i] for z in MASS)
            yield orbit, threshold, h, he, o, math.fsum((h, he, o))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("incident", type=Path)
    parser.add_argument("proton_si", type=Path)
    parser.add_argument("alpha_si", type=Path)
    parser.add_argument("oxygen_si", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    stopping = {}
    for z, path in zip(MASS, (args.proton_si, args.alpha_si, args.oxygen_si), strict=True):
        with path.open(newline="") as stream:
            stopping[z] = stopping_table(stream, z)
    thresholds = [10**(-3 + i / 40) for i in range(161)]
    with args.incident.open(newline="") as incoming:
        rows = list(spectra(csv.DictReader(incoming), stopping, thresholds))
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("orbit", "LET_Si_MeV_cm2_mg", "H_flux_per_cm2_day",
                         "He_flux_per_cm2_day", "O_flux_per_cm2_day", "total_flux_per_cm2_day"))
        writer.writerows(rows)


if __name__ == "__main__":
    main()
