import argparse
import csv
import hashlib
import itertools
import json
import math
import re
import shlex
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


ROOT = Path(__file__).resolve().parent
REFERENCE_URL = "https://physics.nist.gov/cgi-bin/Star/ap_table-t.pl"
PROGRAM = {"proton": ("PSTAR", "PROTON"), "alpha": ("ASTAR", "ALPHA PARTICLE")}
MATERIAL = {"Al": "ALUMINUM", "Si": "SILICON"}
FIELDS = ("energy_MeV", "electronic_MeV_cm2_g", "nuclear_MeV_cm2_g",
          "total_MeV_cm2_g", "csda_g_cm2", "projected_g_cm2", "detour")
RUNS = ("base", "fine", "wide")


def read_csv(path):
    with path.open(newline="") as src:
        return list(csv.DictReader(src))


def write_csv(path, rows):
    with path.open("w", newline="") as out:
        writer = csv.DictWriter(out, list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def parse_reference(html, particle, material, energies):
    block = re.search(r"<pre>(.*?)</pre>", html, re.S)
    expected = (
        f"{PROGRAM[particle][1]} STOPPING POWER AND RANGE", MATERIAL[material],
        "STOP(e) = electronic stopping power, MeV cm2/g",
        "STOP(n) = nuclear stopping power, MeV cm2/g",
        "STOP(t) = total stopping power, MeV cm2/g",
        "RANGE(c) = csda range, g/cm2", "RANGE(p) = projected range, g/cm2",
    )
    if not block or any(item not in block[1] for item in expected):
        raise ValueError(f"unexpected NIST quantities, material or particle: {particle}/{material}")
    lines = re.sub(r"<br\s*/?>", "\n", block[1], flags=re.I).splitlines()
    rows = {}
    for line in lines:
        values = line.split()
        if len(values) == 7 and re.fullmatch(r"[0-9.]+E[+-][0-9]+", values[0]):
            row = dict(zip(FIELDS, map(float, values), strict=True))
            energy = row["energy_MeV"]
            if energy in rows or not all(math.isfinite(x) and x > 0 for x in row.values()):
                raise ValueError(f"invalid or duplicate NIST row at {energy}")
            rows[energy] = row
    if set(rows) != set(energies):
        raise ValueError(f"unexpected NIST energies for {particle}/{material}: {list(rows)}")
    return rows


def reference(work, particle, material, number, energies):
    path = work / f"{PROGRAM[particle][0]}-{material}.html"
    if not path.exists():
        html = subprocess.check_output([
            "curl", "--fail", "--silent", "--show-error", "--max-time", "60",
            "--data-urlencode", f"prog={PROGRAM[particle][0]}",
            "--data-urlencode", f"matno={number}",
            "--data-urlencode", "Energies=" + "\n".join(map(str, energies)), REFERENCE_URL,
        ], text=True)
        rows = parse_reference(html, particle, material, energies)
        path.write_text(html)
    else:
        rows = parse_reference(path.read_text(), particle, material, energies)
    digest = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()
    return rows, digest


def stopping_rows(path, case):
    return [dict(case, **{key: float(val) for key, val in row.items()}) for row in read_csv(path)]


def csda(rows, stride=1, lower=0):
    points = [
        (r["energy_MeV"], 1 / (r["electronic_MeV_cm2_g"] + r["nuclear_MeV_cm2_g"]))
        for r in rows[::stride] if r["energy_MeV"] >= lower
    ]
    return sum((e2 - e1) * (inv1 + inv2) / 2
               for (e1, inv1), (e2, inv2) in itertools.pairwise(points))


def pct(value, reference_value):
    return 100 * (value / reference_value - 1)


def run_transport(binary, command_log, cfg, key, scale, mode, seed, histories, prefix):
    particle, material, energy = key
    dz = scale / (200 if mode == "fine" else 100)
    width, bins = (4 * scale, 300) if mode == "wide" else (2 * scale, round(1.5 * scale / dz))
    cmd = list(map(str, [
        binary, cfg["physics_list"], f"G4_{material}", particle, energy, dz, bins, width,
        dz / cfg["steps_per_bin"], dz * cfg["production_cut_bins"], seed, histories, prefix,
    ]))
    command_log.write_text(shlex.join(cmd) + "\n")
    with prefix.with_suffix(".log").open("w") as out:
        subprocess.run(cmd, stdout=out, stderr=subprocess.STDOUT, check=True)
    log = prefix.with_suffix(".log").read_text()
    density = re.search(r"density_g_cm3=([0-9.]+)", log)
    if not density or not math.isclose(float(density[1]), cfg["materials"][material]["geant4_g_cm3"]):
        raise ValueError(f"Geant4 material density changed: {prefix}.log")


def aggregate(rows):
    curve = []
    for _, group in itertools.groupby(sorted(rows, key=lambda row: row["bin_mid_mm"]),
                                     key=lambda row: row["bin_mid_mm"]):
        group = list(group)
        n = sum(r["events"] for r in group)
        total = sum(r["sum_MeV"] for r in group)
        square = sum(r["sum_sq_MeV2"] for r in group)
        mid, dz = group[0]["bin_mid_mm"], group[0]["bin_width_mm"]
        variance = max(0, (square - total**2 / n) / (n - 1))
        curve.append(dict(depth_mm=mid, bin_width_mm=dz, edep_MeV_mm_history=total / n / dz,
                          se_MeV_mm_history=math.sqrt(variance / n) / dz))
    return curve


def peak(curve):
    return max(curve, key=lambda row: row["edep_MeV_mm_history"])


def check_stopping(key, cfg, ref, stopping):
    particle, material, energy = key
    total = stopping[-1]["electronic_MeV_cm2_g"] + stopping[-1]["nuclear_MeV_cm2_g"]
    range_ = csda(stopping)
    range_diff, stopping_diff = pct(range_, ref["csda_g_cm2"]), pct(total, ref["total_MeV_cm2_g"])
    return dict(
        particle=particle, material=material, energy_MeV=energy, csda_g_cm2=range_,
        stopping_MeV_cm2_g=total, csda_diff_pct=range_diff, stopping_diff_pct=stopping_diff,
        electronic_diff_pct=pct(stopping[-1]["electronic_MeV_cm2_g"], ref["electronic_MeV_cm2_g"]),
        nuclear_diff_pct=pct(stopping[-1]["nuclear_MeV_cm2_g"], ref["nuclear_MeV_cm2_g"]),
        cutoff_1keV_effect_pct=pct(csda(stopping, lower=.001), range_),
        half_grid_effect_pct=pct(csda(stopping, stride=2), range_),
        csda_ok=abs(range_diff) <= cfg["csda_tolerance_pct"][particle],
        stopping_ok=abs(stopping_diff) <= cfg["stopping_tolerance_pct"][particle],
    )


def check_profiles(key, cfg, profiles, event_totals):
    _, _, energy = key
    peak_base, peak_fine = (peak(profiles[mode]) for mode in ("base", "fine"))
    peak_se_pct = 100 * peak_base["se_MeV_mm_history"] / peak_base["edep_MeV_mm_history"]
    peak_diff_bins = abs(peak_base["depth_mm"] - peak_fine["depth_mm"]) / peak_base["bin_width_mm"]
    base, wide = profiles["base"], profiles["wide"][:len(profiles["base"])]
    integral = lambda rows: sum(r["edep_MeV_mm_history"] * r["bin_width_mm"] for r in rows)
    wide_diff = pct(integral(wide), integral(base))
    n = sum(r["events"] for r in event_totals["base"])
    edep = sum(r["deposited_MeV"] for r in event_totals["base"])
    escaped = sum(r[direction] for r in event_totals["base"] for direction in
                  ("escaped_front_MeV", "escaped_rear_MeV", "escaped_side_MeV"))
    stops = sum(r["stops"] for r in event_totals["base"])
    return dict(
        peak_depth_mm=peak_base["depth_mm"],
        stop_depth_mm=sum(r["stop_depth_sum_mm"] for r in event_totals["base"]) / stops,
        peak_se_pct=peak_se_pct, peak_diff_bins=peak_diff_bins, geometry_diff_pct=wide_diff,
        escaped_kinetic_pct=100 * escaped / (n * energy),
        energy_balance_residual_pct=pct(edep + escaped, n * energy),
        peak_ok=peak_se_pct <= cfg["peak_se_tolerance_pct"] and peak_diff_bins <= 1,
        geometry_ok=abs(wide_diff) <= cfg["geometry_edep_tolerance_pct"],
    )


def measure(work, binary, jobs, cfg, stopping_only):
    refs, digests, summaries = {}, {}, []
    root = work / ("benchmark" if stopping_only else "runs")
    root.mkdir()
    for (particle, energies), (material, data) in itertools.product(
            cfg["energies_MeV"].items(), cfg["materials"].items()):
        refs[particle, material], digests[f"{particle}/{material}"] = reference(
            work, particle, material, data["nist"], energies)
    (work / "nist-input-sha256.json").write_text(json.dumps(digests, indent=2) + "\n")

    for (particle, material), reference_rows in refs.items():
        for energy, ref in reference_rows.items():
            key = particle, material, energy
            directory = root / f"{particle}-{material}-{energy}"
            directory.mkdir()
            data = cfg["materials"][material]
            unrounded = ref["csda_g_cm2"] / data["nist_g_cm3"] * 10
            decade = 10 ** (math.floor(math.log10(unrounded)) - 1)
            scale = round(unrounded / decade) * decade
            case = dict(particle=particle, material=material, incident_MeV=energy, scale_mm=scale)
            run_transport(binary, directory / "stopping.cmd", cfg, key, scale, "base",
                          cfg["seeds"][0], 0, directory / "stopping")
            stoppings = stopping_rows(directory / "stopping.csv", case)
            result = check_stopping(key, cfg, ref, stoppings)
            print(json.dumps(result), flush=True)
            if stopping_only:
                summaries.append(result)
                continue

            def batch(mode, seed):
                prefix = directory / f"{mode}-{seed}"
                run_transport(binary, prefix.with_suffix(".cmd"), cfg, key, scale, mode, seed,
                              cfg["histories_per_batch"], prefix)
                rows = [dict(case, mode=mode, seed=seed, **{k: float(v) for k, v in r.items()})
                        for r in read_csv(prefix.with_suffix(".csv"))]
                events = read_csv(directory / f"{mode}-{seed}-events.csv")[0]
                return mode, rows, dict(case, mode=mode, seed=seed,
                                        **{k: float(v) for k, v in events.items()})

            rows = {mode: [] for mode in RUNS}
            events = {mode: [] for mode in RUNS}
            with ThreadPoolExecutor(max_workers=jobs) as pool:
                seeds = cfg["seeds"]
                while True:
                    for mode, chunk, totals in pool.map(lambda x: batch(*x), itertools.product(RUNS, seeds)):
                        rows[mode].extend(chunk)
                        events[mode].append(totals)
                    profiles = {mode: aggregate(rows[mode]) for mode in RUNS}
                    counts = sum(r["events"] for r in events["base"])
                    tallies = peak(profiles["base"])
                    if (100 * tallies["se_MeV_mm_history"] <=
                            cfg["peak_se_tolerance_pct"] * tallies["edep_MeV_mm_history"]):
                        break
                    if counts + len(seeds) * cfg["histories_per_batch"] > cfg["maximum_histories_per_case"]:
                        break
                    seeds = [seed + 1_000_003 for seed in seeds]
            result.update(check_profiles(key, cfg, profiles, events))
            summaries.append(result)
            write_csv(directory / "bins.csv", list(itertools.chain.from_iterable(rows.values())))
            write_csv(directory / "events.csv", list(itertools.chain.from_iterable(events.values())))
            print(json.dumps(result), flush=True)
    write_csv(work / ("benchmark-local.csv" if stopping_only else "comparison-local.csv"), summaries)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path, help="既存の実験用ディレクトリ（リポジトリ外）")
    parser.add_argument("--binary", type=Path)
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--stopping-only", action="store_true")
    args = parser.parse_args()
    cfg = json.loads((ROOT / "conditions.json").read_text())
    if args.binary:
        measure(args.work.resolve(), args.binary.resolve(), args.jobs, cfg, args.stopping_only)
    else:
        for (particle, energies), (material, data) in itertools.product(
                cfg["energies_MeV"].items(), cfg["materials"].items()):
            _, digest = reference(args.work, particle, material, data["nist"], energies)
            print(f"{particle}/{material} sha256={digest}")


if __name__ == "__main__":
    main()
