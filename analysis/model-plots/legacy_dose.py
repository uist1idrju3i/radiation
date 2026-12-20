import argparse
import ctypes as c
import csv
import math
from pathlib import Path


NTIME = 100000
RE_KM = 6371.2
DAYS = 365
SECONDS = DAYS * 86400
DEPTHS = (.1, .15, .2, .3, .4, .5, .6, .75, 1, 1.25, 1.5, 1.75,
          2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 12.5, 15, 17.5, 20,
          25, 30, 40, 50, 75, 100)
ORBITS = {"iss": (400, 51.6, 0), "sso": (600, 97.787669525, 78.693634017)}
MODELS = {"AE8 MAX": (2, .05, 7.), "AP8 MIN": (3, .1, 250.)}
COMPONENTS = ("solar_proton", "trapped_proton", "electron", "bremsstrahlung", "total")


def points(orbit, step, *, elements=None, duration=SECONDS, phase_deg=0):
    if orbit == "geo":
        radius, longitude = 42164 / RE_KM, math.radians(140)
        position = (radius * math.cos(longitude), radius * math.sin(longitude), 0.)
        for elapsed in range(0, duration, step):
            day, ut = divmod(elapsed, 86400)
            yield day + 1, ut, position
        return
    altitude, angle, raan = ORBITS[orbit] if elements is None else elements
    radius, inclination = (RE_KM + altitude) / RE_KM, math.radians(angle)
    ra0 = math.radians(raan)
    phase = math.radians(phase_deg)
    motion = math.sqrt(398600.4418 / (radius * RE_KM)**3)
    term = 1.5 * 1.08262668e-3 * motion * (6378.137 / (radius * RE_KM))**2
    rate = -term * math.cos(inclination)
    motion += term * (4 * math.cos(inclination)**2 - 1)
    for elapsed in range(0, duration, step):
        day, ut = divmod(elapsed, 86400)
        ra, u = ra0 + rate * elapsed, phase + motion * elapsed
        cu, su = math.cos(u), math.sin(u)
        cr, sr = math.cos(ra), math.sin(ra)
        ci, si = math.cos(inclination), math.sin(inclination)
        yield day + 1, ut, (radius * (cr * cu - sr * su * ci),
                            radius * (sr * cu + cr * su * ci), radius * su * si)


def spectrum(lib, orbit, model, step, *, elements=None, count_zeros=False, days=None):
    which, lo, hi = MODELS[model]
    energy = [lo * (hi / lo)**(i / 40) for i in range(41)]
    energy[-1] = hi
    samples = [point for point in points(orbit, step, elements=elements)
               if days is None or point[0] in days]
    chunks = [samples[i:i + NTIME] for i in range(0, len(samples), NTIME)]
    coordinate_system = 1 if orbit == "geo" else 5
    partial = [flux_chunk(lib, which, coordinate_system, energy, chunk, count_zeros=count_zeros)
               for chunk in chunks]
    rows = []
    for e, band in zip(energy, zip(*partial), strict=True):
        sums, counts, negatives, removed, *zeros = zip(*band)
        rows.append((e, math.fsum(sums) / len(samples), sum(counts), sum(negatives),
                     math.fsum(removed) / len(samples), len(samples),
                     *(sum(group) for group in zeros)))
    return rows


def flux_chunk(lib, which, coordinate_system, energy, samples, *, count_zeros=False):
    n = len(samples)
    idoy, seconds, xyz = zip(*samples)
    integers, doubles = c.c_int * NTIME, c.c_double * NTIME
    years, days, ut = integers(*([2023] * n)), integers(*idoy), doubles(*seconds)
    coordinates = [doubles(*v) for v in zip(*xyz)]
    output = (c.c_double * (NTIME * 25))()
    flux = []
    for i in range(0, len(energy), 25):
        block = energy[i:i + 25]
        nodes = (c.c_double * 50)(*(v for e in block for v in (e, 0.)))
        dimensions = n, coordinate_system, which, 1, len(block)
        lib.fly_in_nasa_aeap1_(*(c.byref(c.c_int(x)) for x in dimensions),
                              nodes, years, days, ut, *coordinates, output)
        for j in range(len(block)):
            values = output[j * NTIME:j * NTIME + n]
            if any(not math.isfinite(v) for v in values):
                raise ValueError(f"Unexpected IRBEM flux for model {which}")
            valid = [v for v in values if v >= 0]
            negative = [v for v in values if v < 0 and v != -1e31]
            flux.append((math.fsum(valid), len(valid), len(negative), -math.fsum(negative),
                         *((valid.count(0),) if count_zeros else ())))
    return flux


def positive_spectrum(rows):
    if len(rows) > 301 or any(not math.isfinite(e) or not math.isfinite(f) or e <= 0 or f < 0 for e, f in rows):
        raise ValueError("Invalid spectral input")
    if any(a[0] >= b[0] for a, b in zip(rows, rows[1:])):
        raise ValueError("Invalid spectral input")
    nonzero = [i for i, (_, value) in enumerate(rows) if value > 0]
    if not nonzero:
        return []
    start, end = nonzero[0], nonzero[-1] + 1
    if len(nonzero) < 3 or len(nonzero) != end - start:
        raise ValueError("SHIELDOSE-2 requires a contiguous positive spectrum")
    return rows[start:end]


def dose(lib, electron, proton, depths=DEPTHS):
    if not 3 <= len(depths) <= 71 or not all(0 < x < y for x, y in zip(depths, depths[1:])):
        raise ValueError("Expected 3 to 71 increasing positive depths")
    integer, real = c.c_int, c.c_double
    e, p = map(positive_spectrum, (electron, proton))
    def array(rows, index):
        return (real * 301)(*(row[index] for row in rows))
    def limits(rows):
        return (rows[0][0], rows[-1][0]) if rows else (.1, 250.)
    z = (real * 71)(*depths)
    results = [(real * 213)() for _ in COMPONENTS]
    inputs = [
        integer(3), integer(3), integer(len(depths)), integer(3), z,
        real(.1), real(250), *map(real, limits(p)), integer(1001),
        *map(real, limits(e)), integer(1001),
        integer(0), integer(len(p)), integer(len(e)), real(1), real(SECONDS),
        array([], 0), array([], 1), array(p, 0), array(p, 1), array(e, 0), array(e, 1),
    ]
    lib.shieldose2_(*(arg if isinstance(arg, c.Array) else c.byref(arg) for arg in inputs), *results)
    hemispherical = [tuple(out[142 + j] for out in results) for j in range(len(depths))]
    for values in hemispherical:
        if any(not math.isfinite(v) or v < 0 for v in values) or not math.isclose(
                math.fsum(values[:-1]), values[-1], rel_tol=1e-10, abs_tol=1e-15):
            raise ValueError("Invalid or inconsistent hemispherical dose")
    return hemispherical


def load_irbem(library):
    lib = c.CDLL(str(library.resolve()))
    lib.fly_in_nasa_aeap1_.restype = None
    lib.get_irbem_ntime_max1_.restype = None
    capacity = c.c_int()
    lib.get_irbem_ntime_max1_(c.byref(capacity))
    if capacity.value != NTIME:
        raise ValueError(f"Expected IRBEM_NTIME_MAX={NTIME}, got {capacity.value}")
    return lib


def calculate(library, destination, half_step):
    lib = load_irbem(library)
    lib.shieldose2_.restype = None
    with (destination / "legacy-spectra.csv").open("w", newline="") as spectra, (
            destination / "legacy-depth.csv").open("w", newline="") as curves:
        flux, depth = csv.writer(spectra), csv.writer(curves)
        flux.writerow(("orbit", "model", "energy_MeV", "flux_per_cm2_s_MeV", "valid_samples",
                       "negative_samples", "excluded_negative_magnitude_per_cm2_s_MeV", "samples"))
        depth.writerow(("orbit", "depth_mm_Al", *(f"{name}_Gy_Si" for name in COMPONENTS)))
        for orbit in ("geo", *ORBITS):
            step = 3600 if orbit == "geo" else 60
            pair = []
            for model in MODELS:
                rows = spectrum(lib, orbit, model, step // 2 if half_step else step)
                flux.writerows((orbit, model, *row) for row in rows)
                pair.append([(e, f) for e, f, *_ in rows])
            for z, components in zip(DEPTHS, dose(lib, *pair), strict=True):
                depth.writerow((orbit, z, *(v / 100 for v in components)))
            spectra.flush()
            curves.flush()
            print(f"{orbit}: {len(DEPTHS)} depths", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("library", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--half-step", action="store_true")
    args = parser.parse_args()
    args.destination.mkdir(exist_ok=True)
    calculate(args.library, args.destination, args.half_step)


if __name__ == "__main__":
    main()
