import argparse
import itertools
import json
from pathlib import Path

from measure import read_csv, write_csv


def observed(rows, column, digits):
    values = [float(row[column]) for row in rows]
    return {"min": round(min(values), digits), "max": round(max(values), digits)}


def collect(work, out):
    complete = (work / "comparison-local.csv").exists()
    rows = read_csv(work / ("comparison-local.csv" if complete else "benchmark-local.csv"))
    if len(rows) != 12:
        raise ValueError("12 条件の結果が必要です。")
    source = work / ("runs" if complete else "benchmark")

    def grids():
        for row in rows:
            particle, material, energy = row["particle"], row["material"], row["energy_MeV"]
            case = source / f"{particle}-{material}-{float(energy)}"
            for point in read_csv(case / "stopping.csv"):
                yield dict(particle=particle, material=material, incident_MeV=energy, **point)

    out.mkdir(exist_ok=True)
    write_csv(out / "stopping-grid.csv", list(grids()))
    if complete:
        for csv in ("bins.csv", "events.csv"):
            write_csv(out / csv, list(itertools.chain.from_iterable(
                read_csv(path) for path in sorted(source.glob(f"*/{csv}")))))
    summary = {
        "nist_normalized_input_sha256": json.loads((work / "nist-input-sha256.json").read_text()),
        "relative_difference_pct": {
            particle: {column: observed(group, column, 1)
                       for column in ("csda_diff_pct", "stopping_diff_pct")}
            for particle in ("proton", "alpha")
            for group in [[r for r in rows if r["particle"] == particle]]
        },
        "checks": {
            label: sum(row[label] == "True" for row in rows)
            for label in ("csda_ok", "stopping_ok", "peak_ok", "geometry_ok") if label in rows[0]
        },
    }
    if complete:
        summary["transport"] = {name: observed(rows, name, 3) for name in (
            "peak_se_pct", "peak_diff_bins", "geometry_diff_pct", "escaped_kinetic_pct",
            "energy_balance_residual_pct")}
    (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    collect(args.work, args.out)


if __name__ == "__main__":
    main()
