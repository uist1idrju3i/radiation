import argparse
import base64
from pathlib import Path
import re


def check(path, svg_namespace=False):
    bundle = path.read_bytes()
    wasm_source = re.findall(rb"""['"](AGFzbQ[A-Za-z0-9+/]+={0,2})['"]""", bundle)
    if len(wasm_source) != 1:
        raise SystemExit("expected one inline base64 WASM module")
    wasm = base64.b64decode(wasm_source[0], validate=True)
    if not wasm.startswith(b"\0asm\x01\0\0\0"):
        raise SystemExit("invalid inline WebAssembly header")

    expressions = {
        "eval": rb"\beval\s*\(",
        "Function constructor": rb"\bnew\s+Function\b",
        "fetch": rb"\bfetch\s*\(",
        "other network API": rb"\b(?:XMLHttpRequest|WebSocket|EventSource|importScripts|sendBeacon)\b",
        "external URL": rb"[a-z][a-z0-9+.-]*://|//(?:(?:[a-z0-9-]+\.)+[a-z0-9-]+|localhost|\[[a-f0-9:]+\])(?=[/:?\x00\s'\"]|$)",
    }
    for label, data in [("JS", bundle.replace(wasm_source[0], b"")), ("WASM", wasm)]:
        if label == "WASM" and svg_namespace:
            data = data.replace(b'<svg xmlns="http://www.w3.org/2000/svg"', b'<svg')
        for name, pattern in expressions.items():
            match = re.search(pattern, data, re.I)
            if match:
                raise SystemExit(f"{label}: forbidden {name}: {match[0]!r}")
    print(f"mruby bundle: {len(bundle)} bytes; embedded WASM: {len(wasm)} bytes")
    note = " (SVG namespace declaration only)" if svg_namespace else ""
    print(f"{path.name} security scan: no eval, new Function, fetch, network APIs, or external URLs{note}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("bundle", type=Path)
    parser.add_argument("--svg-namespace", action="store_true")
    args = parser.parse_args()
    check(args.bundle, svg_namespace=args.svg_namespace)
