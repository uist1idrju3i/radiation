import argparse
from bisect import bisect_left
import csv
from datetime import datetime, timezone
import math
from pathlib import Path

from belt_spectra import ORBITS
from gcr_iso import EPOCHS
from legacy_dose import SECONDS
from sep_cutoff import directions
from sep_let import integral


GEOMETRY_START = datetime(2023, 1, 1, tzinfo=timezone.utc)


def transmission(orbit, rigidities, step, angles):
    if orbit == "outside":
        return dict.fromkeys(rigidities, 1.)
    grid = sorted(set(rigidities))
    increments = [0.] * len(grid)
    for edge, _, weight in directions(orbit, step, angles, projected=True,
                                      start=GEOMETRY_START, duration=SECONDS):
        i = bisect_left(grid, edge)
        if i < len(grid):
            increments[i] += weight
    result = {}
    total = 0.
    for r, weight in zip(grid, increments, strict=True):
        total += weight
        result[r] = min(1., total)
    return result


def read_incident(source):
    records = {}
    for row in source:
        key = row["period"], int(row["Z"])
        records.setdefault(key, []).append(tuple(float(row[k]) for k in (
            "energy_MeV_per_nucleon", "rigidity_GV", "flux_per_cm2_sr_s_MeV_per_nucleon")))
    if set(records) != {(period, z) for period in EPOCHS for z in range(1, 29)}:
        raise ValueError("Expected H–Ni spectra for both solar conditions")
    return records


def spectra(records, stopping, orbit, step, angles, thresholds):
    by_rigidity = transmission(orbit, [r for rows in records.values() for _, r, _ in rows],
                               step, angles)
    for period in EPOCHS:
        curves = {}
        for z in range(1, 29):
            flux = [(energy, intensity * by_rigidity[r] * (86400 * math.pi))
                    for energy, r, intensity in records[period, z]]
            curves[z] = integral(flux, stopping[z], thresholds)
        for i, threshold in enumerate(thresholds):
            species = tuple(curves[z][i] for z in range(1, 29))
            yield orbit, period, threshold, math.fsum(species), *species


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("incident", type=Path)
    parser.add_argument("stopping_dir", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--orbit", choices=(*ORBITS, "outside"), action="append")
    parser.add_argument("--angles", type=int, default=8)
    parser.add_argument("--half-step", action="store_true")
    args = parser.parse_args()
    if args.angles <= 0:
        parser.error("angles must be positive")
    with args.incident.open(newline="") as source:
        records = read_incident(csv.DictReader(source))
    stopping = {}
    for z in range(1, 29):
        with (args.stopping_dir / f"si-z{z}.csv").open(newline="") as source:
            stopping[z] = [
                (float(row["energy_MeV_per_nucleon"]), float(row["LET_Si_MeV_cm2_mg"]))
                for row in csv.DictReader(source)
            ]
    thresholds = [10**(-3 + i / 40) for i in range(201)]
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("orbit", "period", "LET_Si_MeV_cm2_mg", "total_flux_per_cm2_day",
                         *(f"z{z}_flux_per_cm2_day" for z in range(1, 29))))
        for orbit in args.orbit or (*ORBITS, "outside"):
            step = ORBITS.get(orbit, (3600, None))[0]
            writer.writerows(spectra(records, stopping, orbit,
                                     step // 2 if args.half_step else step, args.angles, thresholds))
            output.flush()


if __name__ == "__main__":
    main()
