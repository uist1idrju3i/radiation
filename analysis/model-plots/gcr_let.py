import argparse
from bisect import bisect_left
import csv
from datetime import datetime, timezone
import math
from pathlib import Path

from al_slab import Slab
from belt_spectra import ORBITS
from gcr_iso import EPOCHS
from legacy_dose import SECONDS
from sep_cutoff import directions
from sep_let import integral, interpolate
from shielded_let import THICKNESSES, energy_cells, exit_let, projected_weights


GEOMETRY_START = datetime(2023, 1, 1, tzinfo=timezone.utc)
ISOTOPES = (1, 4, 7, 9, 11, 12, 14, 16, 19, 20, 23, 24, 27, 28,
            31, 32, 35, 40, 39, 40, 45, 48, 51, 52, 55, 56, 59, 58)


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


def shielded_spectra(records, stopping, slabs, orbit, step, angles, thresholds, subdivisions):
    incident = {}
    for key, rows in records.items():
        rigidity = [(e, r) for e, r, _ in rows]
        energies = [e for e, _ in rigidity]
        incident[key] = [
            (e, interpolate(rigidity, energies, e), j * (86400 * math.pi))
            for e, j in energy_cells([(e, j) for e, _, j in rows], subdivisions)
        ]
    weights = projected_weights(
        directions(orbit, step, angles, projected=True, start=GEOMETRY_START, duration=SECONDS),
        [r for cells in incident.values() for _, r, _ in cells], angles,
    )
    for period in EPOCHS:
        for thickness in THICKNESSES:
            curves = [
                exit_let(incident[period, z], weights, mass, slabs[z], thickness,
                         stopping[z], thresholds)
                for z, mass in enumerate(ISOTOPES, 1)
            ]
            low_exit = math.fsum(low for _, low, _ in curves)
            unresolved = math.fsum(x for _, _, x in curves)
            for i, threshold in enumerate(thresholds):
                species = tuple(curve[i] for curve, _, _ in curves)
                yield orbit, period, thickness, threshold, math.fsum(species), low_exit, unresolved, *species


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("incident", type=Path)
    parser.add_argument("stopping_dir", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--orbit", choices=(*ORBITS, "outside"), action="append")
    parser.add_argument("--angles", type=int, default=8)
    parser.add_argument("--half-step", action="store_true")
    parser.add_argument("--al-dir", type=Path)
    parser.add_argument("--subdivisions", type=int, default=4)
    args = parser.parse_args()
    if args.angles <= 0 or args.subdivisions <= 0:
        parser.error("angles and subdivisions must be positive")
    with args.incident.open(newline="") as source:
        records = read_incident(csv.DictReader(source))
    stopping = {}
    slabs = {}
    for z in range(1, 29):
        with (args.stopping_dir / f"si-z{z}.csv").open(newline="") as source:
            stopping[z] = [
                (float(row["energy_MeV_per_nucleon"]), float(row["LET_Si_MeV_cm2_mg"]))
                for row in csv.DictReader(source)
            ]
        if args.al_dir:
            with (args.al_dir / f"al-z{z}.csv").open(newline="") as source:
                slabs[z] = Slab.from_stopping_rows(csv.DictReader(source), hadronic=True)
    thresholds = [10**(-3 + i / 40) for i in range(201)]
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        header = ["orbit", "period", "LET_Si_MeV_cm2_mg", "total_flux_per_cm2_day"]
        if args.al_dir:
            header.insert(2, "al_mm")
            header.extend(("resolved_exit_below_10_MeV_per_nucleon_flux_per_cm2_day",
                           "possibly_stopped_or_untabulated_flux_upper_bound_per_cm2_day"))
        writer.writerow((*header, *(f"z{z}_flux_per_cm2_day" for z in range(1, 29))))
        for orbit in args.orbit or (*ORBITS, "outside"):
            step = ORBITS.get(orbit, (3600, None))[0]
            step = step // 2 if args.half_step else step
            rows = (shielded_spectra(records, stopping, slabs, orbit, step, args.angles,
                                     thresholds, args.subdivisions)
                    if args.al_dir else spectra(records, stopping, orbit, step, args.angles, thresholds))
            writer.writerows(rows)
            output.flush()


if __name__ == "__main__":
    main()
