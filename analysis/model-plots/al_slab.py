from bisect import bisect_left
import math


class BelowStoppingTable(ValueError):
    pass


class Slab:
    @classmethod
    def from_stopping_rows(cls, rows, *, hadronic):
        return cls((float(row["energy_MeV"]),
                    float(row["electronic_MeV_cm2_g"]) + float(row["nuclear_MeV_cm2_g"]),
                    float(row["inelastic_cm2_g"]) if hadronic else 0.)
                   for row in rows)

    def __init__(self, table):
        rows = list(table)
        if (len(rows) < 2 or rows[0][0] < 0 or
                any(not all(map(math.isfinite, (e, stopping, attenuation))) or
                    stopping <= 0 or attenuation < 0 for e, stopping, attenuation in rows) or
                any(a[0] >= b[0] for a, b in zip(rows, rows[1:]))):
            raise ValueError("Expected increasing energy, positive total stopping and nonnegative attenuation")
        self.energies = [row[0] for row in rows]
        self.ranges = [0.]
        self.optical_depths = [0.]
        for (e0, s0, k0), (e1, s1, k1) in zip(rows, rows[1:]):
            dx = (e1 - e0) * (1 / s0 + 1 / s1) / 2
            self.ranges.append(self.ranges[-1] + dx)
            self.optical_depths.append(self.optical_depths[-1] + dx * (k0 + k1) / 2)

    @staticmethod
    def _interpolate(xs, ys, value):
        if not xs[0] <= value <= xs[-1]:
            raise ValueError(f"Outside slab tabulation: {value}")
        i = bisect_left(xs, value)
        if xs[i] == value:
            return ys[i]
        return ys[i - 1] + (ys[i] - ys[i - 1]) * (value - xs[i - 1]) / (xs[i] - xs[i - 1])

    def transmit(self, energy, thickness_mm, mu, density=2.70):
        if (not math.isfinite(thickness_mm) or thickness_mm < 0 or
                not 0 < mu <= 1 or not math.isfinite(density) or density <= 0):
            raise ValueError("Invalid slab thickness, density or direction cosine")
        incident_range = self._interpolate(self.energies, self.ranges, energy)
        if thickness_mm == 0:
            return energy, 1.
        residual_range = incident_range - (thickness_mm / 10) * density / mu
        if residual_range <= 0:
            if self.energies[0] > 0:
                raise BelowStoppingTable("Expected energy from zero to classify a stopped particle")
            return 0., 0.
        residual_energy = self._interpolate(self.ranges, self.energies, residual_range)
        incoming_depth = self._interpolate(self.ranges, self.optical_depths, incident_range)
        outgoing_depth = self._interpolate(self.ranges, self.optical_depths, residual_range)
        return residual_energy, math.exp(outgoing_depth - incoming_depth)
