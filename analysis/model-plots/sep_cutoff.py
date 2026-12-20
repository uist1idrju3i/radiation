import argparse
from bisect import bisect_right
import csv
from datetime import datetime, timezone
import math
from pathlib import Path

from belt_spectra import ORBITS
from legacy_dose import RE_KM, points
from sep_spectra import EVENT_SECONDS


START = datetime(2003, 10, 28, 11, tzinfo=timezone.utc)
J2000 = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)
MASS = {1: 1, 2: 4, 8: 16}
RADIUS = 6371.2


def dipole(start=START):
    year_start = datetime(start.year, 1, 1, tzinfo=timezone.utc)
    next_year = datetime(start.year + 1, 1, 1, tzinfo=timezone.utc)
    year = start.year + (start - year_start) / (next_year - year_start)
    epochs = {
        2000: (-1728.2, 5186.1, -29619.4),
        2005: (-1669.05, 5077.99, -29554.63),
        2020: (-1451.37, 4653.35, -29403.41),
        2025: (-1410.3, 4545.5, -29350.0),
    }
    lower = 5 * (int(year) // 5)
    fraction = (year - lower) / 5
    moment = tuple(a + (b - a) * fraction
                   for a, b in zip(epochs[lower], epochs[lower + 5], strict=True))
    strength = math.hypot(*moment)
    return tuple(-x / strength for x in moment), strength * 1e-9 * RADIUS * 1000 * 0.299792458


def earth_fixed(position, elapsed, start=START):
    days = ((start - J2000).total_seconds() + elapsed) / 86400
    sidereal = math.radians((280.46061837 + 360.98564736629 * days) % 360)
    x, y, z = position
    return (math.cos(sidereal) * x + math.sin(sidereal) * y,
            -math.sin(sidereal) * x + math.cos(sidereal) * y, z)


def cutoff(scale_gv, radius, cos_latitude, east):
    return scale_gv / radius**2 * cos_latitude**4 / (
        1 + math.sqrt(max(0., 1 - cos_latitude**3 * east)))**2


def directions(orbit, step, angles, phase=0, *, projected=False,
               start=START, duration=EVENT_SECONDS):
    if orbit == "outside":
        if not projected:
            yield 0., 1., 1.
            return
        for i in range(angles):
            mu = (i + .5) / angles
            yield 0., mu, 2 * mu / angles
        return
    axis, scale = dipole(start)
    _, elements = ORBITS[orbit]
    mu_grid = [(i + .5) / angles for i in range(angles)]
    east_grid = [math.cos(2 * math.pi * (i + .5) / (2 * angles))
                 for i in range(2 * angles)]
    for day, ut, position in points(orbit, step, elements=elements,
                                    duration=duration, phase_deg=phase):
        elapsed = (day - 1) * 86400 + ut
        if orbit != "geo":
            position = earth_fixed(position, elapsed, start)
        radius = math.hypot(*position)
        sin_latitude = sum(x * y for x, y in zip(position, axis)) / radius
        cos_latitude = math.sqrt(max(0., 1 - sin_latitude**2))
        minimum_mu = 0. if projected else -math.sqrt(1 - (RADIUS / RE_KM / radius)**2)
        weight = (1 - minimum_mu) / (2 * len(mu_grid) * len(east_grid))
        weight *= min(step, duration - elapsed) / duration
        for t in mu_grid:
            mu = minimum_mu + t * (1 - minimum_mu)
            tangent = math.sqrt(1 - mu**2)
            for east in east_grid:
                yield (cutoff(scale, radius * RE_KM / RADIUS, cos_latitude, tangent * east), mu,
                       weight * 4 * mu if projected else weight)


def cutoff_samples(orbit, step, angles, phase=0, *, projected=False):
    for edge, _, weight in directions(orbit, step, angles, phase, projected=projected):
        yield edge, weight


def transmission(samples, rigidities):
    totals = [0.]
    edges = []
    for edge, weight in sorted(samples):
        edges.append(edge)
        totals.append(totals[-1] + weight)
    return [min(1., totals[bisect_right(edges, rigidity)]) for rigidity in rigidities]


def rigidity(z, charge, energy):
    kinetic = energy / 1000
    rest = 0.938272 if z == 1 else 0.931494
    return MASS[z] / charge * math.sqrt(kinetic * (kinetic + 2 * rest))


def spectra(incident, step, angles, oxygen_charge, phase, *, projected=False):
    parsed = [(int(row["Z"]), float(row["energy_MeV_per_nucleon"]),
               float(row["mean_flux_per_cm2_sr_day_MeV_per_nucleon"])) for row in incident]
    rigidities = [rigidity(z, oxygen_charge if z == 8 else z, energy)
                  for z, energy, _ in parsed]
    for orbit in (*ORBITS, "outside"):
        fractions = transmission(cutoff_samples(orbit, step, angles, phase, projected=projected), rigidities
                                 ) if orbit != "outside" else [1.] * len(parsed)
        for (z, energy, flux), fraction in zip(parsed, fractions, strict=True):
            yield (orbit, z, oxygen_charge if z == 8 else z, energy, fraction,
                   flux * fraction * (math.pi if projected else 4 * math.pi))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("incident", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--step", type=int, default=60)
    parser.add_argument("--angles", type=int, default=16)
    parser.add_argument("--oxygen-charge", type=float, required=True)
    parser.add_argument("--projected", action="store_true", help="flux through a zenith-facing plane")
    parser.add_argument("--phase", type=float, default=0.)
    args = parser.parse_args()
    if args.step <= 0 or args.angles <= 0 or not math.isfinite(args.phase):
        parser.error("time step and angles must be positive; phase must be finite")
    if not 1 <= args.oxygen_charge <= 8:
        parser.error("mean oxygen charge must be in [1, 8]")
    with args.incident.open(newline="") as source:
        rows = list(spectra(csv.DictReader(source), args.step, args.angles,
                            args.oxygen_charge, args.phase, projected=args.projected))
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("orbit", "Z", "charge", "energy_MeV_per_nucleon",
                         "plane_transmission" if args.projected else "sky_transmission",
                         "mean_flux_per_cm2_day_MeV_per_nucleon"))
        writer.writerows(rows)


if __name__ == "__main__":
    main()
