import argparse
import csv
import json
import math
from pathlib import Path


def month(year, number):
    return year * 12 + number - 1


MINIMA = {22: month(1986, 9) + .5, 23: month(1996, 8) + .5,
          24: month(2008, 12) + .5, 25: month(2019, 12) + .5}
REVERSALS = {23: 2000.71 * 12, 24: 2011.3 * 12}
EPOCHS = {"solar-max": 2000.6, "solar-min": 2009.0}


def swpc_months(rows):
    result = {}
    for row in rows:
        value = float(row["ssn"])
        if math.isfinite(value) and value >= 0:
            year, number = map(int, row["time-tag"].split("-"))
            result[month(year, number)] = .6 * value
    return result


def ncei_months(lines):
    result = {}
    for line in lines:
        if line.strip():
            year, number, value = line.split()
            if float(value) >= 0:
                result[month(int(year), int(number))] = float(value)
    return result


def coefficients(rows):
    result = {}
    for row in rows:
        z = int(row["Z"])
        params = tuple(float(row[key]) for key in ("A", "C", "gamma", "alpha"))
        if z in result or not all(math.isfinite(x) and x > 0 for x in params):
            raise ValueError(f"Invalid or duplicate coefficients: Z={z}")
        result[z] = params
    if set(result) != set(range(1, 29)):
        raise ValueError("Expected exactly one coefficient row for each Z=1–28")
    return result


class SolarActivity:
    def __init__(self, monthly, *, window_shift=0):
        self.smoothed = {}
        for i in monthly:
            left, right = i + .5 - 6 + window_shift, i + .5 + 6 + window_shift
            window = range(math.floor(left), math.ceil(right))
            if all(j in monthly for j in window):
                self.smoothed[i] = math.fsum(
                    monthly[j] * (min(right, j + 1) - max(left, j))
                    for j in window) / 12

    def at(self, time, *, nearest=False):
        if nearest:
            return self.smoothed[math.floor(time)]
        i = math.floor(time - .5)
        left = self.smoothed[i]
        fraction = time - .5 - i
        return left + fraction * (self.smoothed[i + 1] - left) if fraction else left

    def extrema(self, cycle):
        a, b = MINIMA[cycle], MINIMA[cycle + 1]
        return min(self.at(a), self.at(b)), max(
            self.smoothed[i] for i in range(int(a), int(b) + 1))


def cycle_at(time):
    return max(n for n, start in MINIMA.items() if start <= time)


class Modulation:
    def __init__(self, activity, time, *, nearest=False, lag_cycle=False):
        self.activity = activity
        self.time = time
        self.nearest = nearest
        cycle = cycle_at(time)
        if cycle not in REVERSALS:
            raise ValueError("Only cycles 23 and 24 have reversal dates in this calculation")
        w_min, w_max = activity.extrema(cycle)
        fraction = min(1., max(0., (activity.at(time) - w_min) / (w_max - w_min)))
        sign = (-1)**(cycle - 1) * (1 if time >= REVERSALS[cycle] else -1)
        self.field = sign * (1 - fraction**2.7)
        if lag_cycle:
            cycle = cycle_at(time - 16)
            w_min, w_max = activity.extrema(cycle)
        self.tau = (-1)**cycle * (max(0., activity.at(time - 16, nearest=nearest) - w_min)
                                 / w_max)**.2

    def potential(self, rigidity):
        t_minus = 7.5 * rigidity**-.45
        lag = (15 + t_minus + (15 - t_minus) * self.tau) / 2
        delayed = self.activity.at(self.time - lag, nearest=self.nearest)
        return .37 + .0003 * delayed**1.45


def differential(z, params, energy, modulation):
    mass, c, gamma, alpha = params
    rest = .938 if z == 1 else .939
    e = energy / 1000
    momentum = math.sqrt(e * (e + 2 * rest))
    beta = momentum / (e + rest)
    rigidity = mass / z * momentum
    r0 = modulation.potential(rigidity)
    x = beta * rigidity / r0
    delta = 5.5 + 1.13 * modulation.field * x * math.exp(-x)
    phi = c * beta**alpha / rigidity**gamma * (rigidity / (rigidity + r0))**delta
    return rigidity, phi * mass / (1000 * z * beta)


def spectra(params, activity, energies):
    for name, year in EPOCHS.items():
        modulation = Modulation(activity, year * 12)
        for z in sorted(params):
            for energy in energies:
                rigidity, flux_m2 = differential(z, params[z], energy, modulation)
                yield name, year, z, params[z][0], energy, rigidity, flux_m2 / 10000


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("swpc_json", type=Path)
    parser.add_argument("coefficient_csv", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--ncei-legacy", type=Path, help="Use the historical series for validation")
    args = parser.parse_args()
    with args.coefficient_csv.open(newline="") as source:
        params = coefficients(csv.DictReader(source))
    monthly = swpc_months(json.loads(args.swpc_json.read_text()))
    if args.ncei_legacy:
        legacy = ncei_months(args.ncei_legacy.read_text().splitlines())
        if not legacy:
            parser.error("empty NCEI historical series")
        last_legacy = max(legacy)
        monthly = legacy | {m: w for m, w in monthly.items() if m > last_legacy}
    activity = SolarActivity(monthly)
    energies = tuple(10**(1 + i / 100) for i in range(401))
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("period", "year", "Z", "A", "energy_MeV_per_nucleon",
                         "rigidity_GV", "flux_per_cm2_sr_s_MeV_per_nucleon"))
        writer.writerows(spectra(params, activity, energies))


if __name__ == "__main__":
    main()
