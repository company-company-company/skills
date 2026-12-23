#!/usr/bin/env python3
"""Run the standalone shared-skills helper from the repository root."""
import runpy
from pathlib import Path

script = Path(__file__).resolve().parents[1] / "skills/shared-skills/scripts/share.py"
if __name__ == "__main__":
    runpy.run_path(str(script), run_name="__main__")
else:
    tool = runpy.run_path(str(script))
    sync, AGENTS = tool["sync"], tool["AGENTS"]
