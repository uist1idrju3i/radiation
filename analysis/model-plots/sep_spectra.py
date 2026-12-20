import argparse
import csv
import math
from collections import defaultdict
from pathlib import Path


DAY_SECONDS = 86400
EVENT_SECONDS = 33 * 3600
SPECIES = (1, 2, 8)


def measured_limits(stream):
    if next(stream, "").strip() != "October 28 2003":
        raise ValueError("Expected the 28 October 2003 fluence data")
    if next(stream, "").split()[:3] != ["Z", "E", "Fluence"]:
        raise ValueError("Unexpected measurement columns")
    energies = defaultdict(list)
    for line in stream:
        if line.strip():
            values = line.split()
            z, energy, fluence = int(values[0]), float(values[1]), float(values[2])
            if z not in SPECIES or not all(math.isfinite(v) and v > 0 for v in (energy, fluence)):
                raise ValueError(line)
            energies[z].append(energy)
    if set(energies) != set(SPECIES) or any(len(set(v)) < 2 for v in energies.values()):
        raise ValueError("Incomplete H/He/O measurements")
    return {z: (min(v), max(v)) for z, v in energies.items()}


def spectrum(stream, limits):
    if next(stream, "").strip() != "October 28 2003":
        raise ValueError("Expected the 28 October 2003 fit")
    if next(stream, "").split() != ["E", "Hfit", "HeFit", "OFIT"]:
        raise ValueError("Unexpected fit columns")
    counts = defaultdict(int)
    previous = 0.
    for line in stream:
        if not line.strip():
            continue
        energy_field, *values = line.rstrip("\r\n").split("\t")
        energy = float(energy_field)
        if not math.isfinite(energy) or energy <= previous:
            raise ValueError(line)
        if len(values) not in (0, len(SPECIES)):
            raise ValueError(line)
        previous = energy
        for z, raw in zip(SPECIES, values):
            if raw.strip():
                fluence = float(raw)
                if not math.isfinite(fluence) or fluence <= 0:
                    raise ValueError(line)
                if limits[z][0] <= energy <= limits[z][1]:
                    counts[z] += 1
                    yield z, energy, fluence, fluence * DAY_SECONDS / EVENT_SECONDS
    if any(counts[z] < 2 for z in SPECIES):
        raise ValueError("Incomplete H/He/O fits in measured energy ranges")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("measurements", type=Path)
    parser.add_argument("fit", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    with args.measurements.open() as measurements, args.fit.open() as fit:
        rows = list(spectrum(fit, measured_limits(measurements)))
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("Z", "energy_MeV_per_nucleon", "fluence_per_cm2_sr_MeV_per_nucleon",
                         "mean_flux_per_cm2_sr_day_MeV_per_nucleon"))
        writer.writerows(rows)


if __name__ == "__main__":
    main()
