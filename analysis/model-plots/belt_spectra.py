import argparse
import csv
from pathlib import Path

from legacy_dose import DAYS, MODELS, load_irbem, spectrum


SSO_ELEMENTS = (800, 98.6, 78.693634017)
ORBITS = {"iss": (60, None), "sso-800": (60, SSO_ELEMENTS), "geo": (3600, None)}
FIELDS = ("orbit", "model", "energy_MeV", "flux_per_cm2_s_MeV", "valid_samples",
          "negative_samples", "excluded_negative_magnitude_per_cm2_s_MeV", "samples",
          "zero_samples", "undefined_samples")


def rows(lib, orbit, half_step, *, days=None):
    step, elements = ORBITS[orbit]
    selection = {} if days is None else {"days": days}
    for model in MODELS:
        for row in spectrum(lib, orbit, model, step // 2 if half_step else step,
                            elements=elements, count_zeros=True, **selection):
            _, _, valid, negative, _, samples, _ = row
            yield orbit, model, *row, samples - valid - negative


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("library", type=Path)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--orbit", choices=ORBITS, action="append")
    parser.add_argument("--half-step", action="store_true")
    parser.add_argument("--day", type=int, action="append", help="Sample only this day of 2023")
    args = parser.parse_args()
    if args.day and any(not 1 <= day <= DAYS for day in args.day):
        parser.error(f"day must be in [1, {DAYS}]")
    lib = load_irbem(args.library)
    with args.csv.open("x", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(FIELDS)
        output.flush()
        for orbit in args.orbit or ORBITS:
            print(f"{orbit}: start", flush=True)
            writer.writerows(rows(lib, orbit, args.half_step, days=set(args.day) if args.day else None))
            output.flush()
            print(f"{orbit}: {len(MODELS)} spectra", flush=True)


if __name__ == "__main__":
    main()
