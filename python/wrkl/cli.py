"""Thin Python CLI shim for wrkl that delegates to @useworkloom/wrkl (Node >= 22)."""

from __future__ import annotations

import shutil
import subprocess
import sys


def main() -> int:
    npx = shutil.which("npx")
    if not npx:
        print(
            "wrkl requires Node.js >= 22 (npx not found in PATH). "
            "Install Node.js 22+ from https://nodejs.org and retry.",
            file=sys.stderr,
        )
        return 1
    cmd = [npx, "--yes", "@useworkloom/wrkl", *sys.argv[1:]]
    try:
        return subprocess.call(cmd)
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
