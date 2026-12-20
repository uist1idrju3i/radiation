from bisect import bisect_left, bisect_right
import math

from al_slab import BelowStoppingTable
from sep_let import interpolate, validate


THICKNESSES = (0., 1., 2.54, 10.)


def energy_cells(spectrum, subdivisions):
    validate(spectrum, positive=False)
    if subdivisions < 1:
        raise ValueError("Expected positive subdivisions")
    for (e0, j0), (e1, j1) in zip(spectrum, spectrum[1:]):
        width = (e1 - e0) / subdivisions
        for i in range(subdivisions):
            f = (i + .5) / subdivisions
            yield e0 + f * (e1 - e0), width * (j0 + f * (j1 - j0))


def projected_weights(samples, rigidities, angles):
    grid = sorted(set(rigidities))
    increments = [[0.] * len(grid) for _ in range(angles)]
    for cutoff, mu, weight in samples:
        i = bisect_left(grid, cutoff)
        if i < len(grid):
            increments[min(angles - 1, int(mu * angles))][i] += weight
    result = {}
    totals = [0.] * angles
    for i, r in enumerate(grid):
        totals = [x + increments[j][i] for j, x in enumerate(totals)]
        result[r] = tuple(totals)
    return result


def exit_let(cells, weights, mass, slab, thickness, stopping, thresholds):
    angular_cells = ((e, tuple(flux * weight for weight in weights[rigidity]))
                     for e, rigidity, flux in cells)
    curve, low_exit, unresolved, _ = transport_let(
        angular_cells, mass, slab, thickness, stopping, thresholds)
    return curve, low_exit, unresolved


def transport_let(angular_cells, mass, slab, thickness, stopping, thresholds):
    validate(stopping, positive=True)
    energies = [e for e, _ in stopping]
    if not thresholds or any(x >= y for x, y in zip(thresholds, thresholds[1:])):
        raise ValueError("Expected strictly increasing LET thresholds")
    bins = [0.] * (len(thresholds) + 1)
    low_exit = unresolved = surviving = 0.
    for e, by_angle in angular_cells:
        for i, rate in enumerate(by_angle):
            if rate == 0:
                continue
            mu = (i + .5) / len(by_angle)
            try:
                after, survival = slab.transmit(e * mass, thickness, mu)
            except BelowStoppingTable:
                unresolved += rate
                continue
            if survival == 0:
                continue
            after /= mass
            rate *= survival
            surviving += rate
            if after < energies[0]:
                unresolved += rate
                continue
            if after < 10:
                low_exit += rate
            let = interpolate(stopping, energies, after)
            bins[bisect_right(thresholds, let)] += rate
    for i in range(len(bins) - 2, 0, -1):
        bins[i] += bins[i + 1]
    return bins[1:], low_exit, unresolved, surviving
