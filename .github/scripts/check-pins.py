#!/usr/bin/env python3
"""Check fixed versions that Dependabot cannot monitor."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
USER_AGENT = "radiation-pins-check"


def fetch(url: str) -> str:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token and urlsplit(url).hostname == "api.github.com":
        headers["Authorization"] = f"Bearer {token}"
    request = Request(url, headers=headers)
    with urlopen(request, timeout=20) as response:
        return response.read().decode("utf-8")


def read_workflows(root: Path) -> dict[Path, str]:
    return {
        path: path.read_text(encoding="utf-8")
        for path in sorted((root / ".github/workflows").glob("*.yml"))
    }


def workflow_values(root: Path, pattern: str) -> list[str]:
    values: list[str] = []
    for text in read_workflows(root).values():
        values.extend(re.findall(pattern, text, re.M))
    return values


def actionlint_pin(root: Path) -> str:
    return next(
        iter(workflow_values(root, r"^\s*ACTIONLINT_VERSION:\s*([0-9]+\.[0-9]+\.[0-9]+)\s*$")),
        "未設定",
    )


def zizmor_versions(root: Path) -> list[str]:
    versions: list[str] = []
    for text in read_workflows(root).values():
        lines = text.splitlines()
        for index, line in enumerate(lines):
            if "zizmorcore/zizmor-action@" not in line:
                continue
            uses_indent = len(line) - len(line.lstrip())
            for following in lines[index + 1:]:
                stripped = following.strip()
                if not stripped:
                    continue
                indent = len(following) - len(following.lstrip())
                if indent <= uses_indent:
                    break
                match = re.fullmatch(r"version:\s*([0-9]+\.[0-9]+\.[0-9]+)\s*", stripped)
                if match:
                    versions.append(match.group(1))
    return versions


def zizmor_pin(root: Path) -> str:
    return next(iter(zizmor_versions(root)), "未設定")


def runner_labels(root: Path) -> list[str]:
    labels: list[str] = []
    for path, text in read_workflows(root).items():
        if path.name == "pins-check.yml":
            continue
        for raw in re.findall(r"^\s*runs-on:\s*([^\s#]+)", text, re.M):
            labels.append(raw.strip('"\''))
    return sorted(set(labels))


def version_key(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", version))


def latest_github_release(repository: str) -> str:
    data = json.loads(fetch(f"https://api.github.com/repos/{repository}/releases/latest"))
    tag = data.get("tag_name")
    if not isinstance(tag, str) or not tag:
        raise ValueError(f"invalid latest release for {repository}")
    return tag.lstrip("v")


def latest_pypi_version(package: str) -> str:
    data = json.loads(fetch(f"https://pypi.org/pypi/{package}/json"))
    version = data.get("info", {}).get("version")
    if not isinstance(version, str) or not version:
        raise ValueError(f"invalid PyPI version for {package}")
    return version


def runner_table_labels(text: str) -> str:
    labels: list[str] = []
    in_table = False
    for line in text.splitlines():
        if line.startswith("| Image |"):
            in_table = True
            continue
        if not in_table or line.startswith("| ---"):
            continue
        if not line.startswith("|"):
            break
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) >= 3:
            labels.append(cells[2])
    return "\n".join(labels)


def latest_runner_label() -> tuple[str, list[str], str, bool]:
    text = fetch("https://raw.githubusercontent.com/actions/runner-images/main/README.md")
    table_labels = runner_table_labels(text)
    labels = sorted(set(re.findall(r"`(ubuntu-\d+\.04)`", table_labels)), key=version_key)
    if not labels:
        raise ValueError("no Ubuntu runner labels found")
    latest_listed = "`ubuntu-latest`" in table_labels
    slim_listed = "`ubuntu-slim`" in table_labels
    slim_os = ""
    if slim_listed:
        slim_text = fetch("https://raw.githubusercontent.com/actions/runner-images/main/images/ubuntu-slim/ubuntu-slim-Readme.md")
        match = re.search(r"^- OS Version: (.+)$", slim_text, re.M)
        slim_os = match.group(1) if match else "確認できず"
    return labels[-1], labels, slim_os if slim_listed else "", latest_listed


def latest_node_lts() -> str:
    releases = json.loads(fetch("https://nodejs.org/dist/index.json"))
    versions = [
        release["version"].lstrip("v")
        for release in releases
        if isinstance(release, dict) and release.get("lts")
    ]
    if not versions:
        raise ValueError("no Node.js LTS release found")
    return max(versions, key=version_key)


def local_node_pin(root: Path) -> str:
    for name in (".node-version", ".nvmrc"):
        path = root / name
        if path.exists():
            return path.read_text(encoding="utf-8").strip().lstrip("v") or "未設定"
    return "未使用"


def release_row(name: str, pin: str, latest: str, source: str) -> tuple[str, str, str, str, str]:
    if not pin or pin == "未設定":
        status = "確認できず"
    else:
        status = "最新" if pin.lstrip("v") == latest.lstrip("v") else "更新あり"
    return name, pin, latest, status, source


def consistency(root: Path) -> list[str]:
    errors: list[str] = []
    values = workflow_values(root, r"^\s*ACTIONLINT_VERSION:\s*([0-9]+\.[0-9]+\.[0-9]+)\s*$")
    if len(values) != 1:
        errors.append(f"ACTIONLINT_VERSION は1か所に必要ですが {len(values)} か所にあります")
    values = zizmor_versions(root)
    if len(values) != 1:
        errors.append(f"zizmor version は1か所に必要ですが {len(values)} か所にあります")
    return errors


def upstream(report_path: Path, root: Path) -> int:
    rows: list[tuple[str, str, str, str, str]] = []

    pin = actionlint_pin(root)
    source = "https://github.com/rhysd/actionlint/releases"
    try:
        rows.append(release_row("actionlint", pin, latest_github_release("rhysd/actionlint"), source))
    except (OSError, URLError, ValueError) as exc:
        print(f"actionlint: upstream check unavailable: {exc}", file=sys.stderr)
        rows.append(("actionlint", pin, "確認できず", "確認できず", source))

    pin = zizmor_pin(root)
    source = "https://pypi.org/project/zizmor/"
    try:
        rows.append(release_row("zizmor", pin, latest_pypi_version("zizmor"), source))
    except (OSError, URLError, ValueError) as exc:
        print(f"zizmor: upstream check unavailable: {exc}", file=sys.stderr)
        rows.append(("zizmor", pin, "確認できず", "確認できず", source))

    labels = runner_labels(root)
    source = "https://github.com/actions/runner-images"
    try:
        newest, published, slim_os, latest_listed = latest_runner_label()
        published_text = ", ".join(published)
        versioned = [label for label in labels if re.fullmatch(r"ubuntu-\d+\.04", label)]
        rolling = [label for label in labels if label in {"ubuntu-latest", "ubuntu-slim"}]
        unsupported_rolling = [label for label in labels if label not in versioned and label not in rolling]
        slim_missing = "ubuntu-slim" in labels and not slim_os
        latest_missing = "ubuntu-latest" in labels and not latest_listed
        if not labels or unsupported_rolling:
            status = "確認できず"
        elif any(label != newest for label in versioned) or slim_missing or latest_missing:
            status = "更新あり"
        else:
            status = "最新"
        latest_text = f"最新: {newest}; 公開label: {published_text}"
        if slim_os:
            latest_text += f"; ubuntu-slim OS: {slim_os}"
        rows.append((
            "GitHub-hosted runner",
            ", ".join(labels) or "未設定",
            latest_text,
            status,
            source,
        ))
    except (OSError, URLError, ValueError) as exc:
        print(f"GitHub-hosted runner: upstream check unavailable: {exc}", file=sys.stderr)
        rows.append(("GitHub-hosted runner", ", ".join(labels) or "未設定", "確認できず", "確認できず", source))

    pin = local_node_pin(root)
    source = "https://nodejs.org/en/about/previous-releases"
    try:
        latest = latest_node_lts()
        status = "参考" if pin == "未使用" else "最新" if pin == latest else "更新あり"
        rows.append(("Node.js LTS", pin, latest, status, source))
    except (OSError, URLError, ValueError) as exc:
        print(f"Node.js: upstream check unavailable: {exc}", file=sys.stderr)
        rows.append(("Node.js LTS", pin, "確認できず", "参考", source))

    informational = {"最新", "参考"}
    if any(row[3] == "確認できず" for row in rows):
        summary = "監視失敗（未確認）"
    elif any(row[3] not in informational for row in rows):
        summary = "更新あり"
    else:
        summary = "全て最新"

    lines = [
        "| 依存 | 固定値 | 最新 | 状態 | 参照URL |",
        "|---|---|---|---|---|",
    ]
    lines.extend(
        f"| {name} | `{pin}` | `{latest}` | {status} | {url} |"
        for name, pin, latest, status, url in rows
    )
    node_pin = local_node_pin(root)
    node_note = (
        "Node.js LTS は現在使用していないため参考情報です。workflow で Node script を使う場合は `.node-version` などで固定し、この表の監視対象になります。"
        if node_pin == "未使用"
        else "Node.js LTS は `.node-version` に固定し、この表で最新 LTS との差分を監視します。"
    )
    lines.extend([
        "",
        node_note,
    ])
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(summary)
    return 2 if summary == "監視失敗（未確認）" else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser("consistency")
    upstream_parser = subparsers.add_parser("upstream")
    upstream_parser.add_argument("--report", required=True, type=Path)
    args = parser.parse_args()
    if args.command == "consistency":
        errors = consistency(ROOT)
        for error in errors:
            print(f"error: {error}", file=sys.stderr)
        return 1 if errors else 0
    return upstream(args.report, ROOT)


if __name__ == "__main__":
    raise SystemExit(main())
