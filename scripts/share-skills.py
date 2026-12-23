#!/usr/bin/env python3
"""Link personal agent skills without merging, deleting, or publishing files."""
import argparse
import json
import re
import sys
from pathlib import Path

AGENTS = {"codex": ".codex/skills", "claude": ".claude/skills",
          "gemini": ".gemini/skills", "antigravity": ".gemini/config/skills"}


def sync(home, library, apply, discover, config):
    roots = {name: home / path for name, path in AGENTS.items()}
    excluded = set(config.get("exclude", []))
    overrides = set(config.get("overrides", []))
    problems = []
    sources = {}
    additions = 0

    def link(dest, src):
        nonlocal additions
        if dest.is_symlink() or dest.exists():
            if not dest.exists() or dest.resolve() != src.resolve():
                problems.append(f"Conflict or broken link: {dest}")
            return
        if apply:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.symlink_to(src, target_is_directory=True)
            additions += 1
        else:
            problems.append(f"Missing: {dest}")

    def scan(root):
        if not root.is_dir():
            return
        for folder in sorted(root.iterdir()):
            key = folder.name
            if key.startswith(".") or key in excluded or key == "synced":
                continue
            if folder.is_symlink() and not folder.exists():
                problems.append(f"Broken: {folder}")
                continue
            if (folder / ".agent-local").exists():
                continue
            doc = folder / "SKILL.md"
            if not doc.is_file():
                if root == library and folder.is_dir():
                    problems.append(f"No SKILL.md: {folder}")
                continue
            text = doc.read_text(encoding="utf-8")
            match = re.search(r"^name:\s*['\"]?([a-z0-9_-]+)['\"]?\s*$", text, re.M)
            if not match or match[1] != key or not text.startswith("---\n") or "\n---" not in text:
                problems.append(f"Check front matter and folder name: {doc}")
                continue
            yield folder

    for folder in scan(library):
        sources[folder.name] = folder
    if discover:
        candidates = {}
        for agent, root in roots.items():
            for folder in scan(root):
                if folder.name in sources or f"{agent}/{folder.name}" in overrides:
                    continue
                if folder.is_symlink():
                    problems.append(f"Unregistered link: {folder}")
                    continue
                candidates.setdefault(folder.name, []).append(folder)
        for name, choices in candidates.items():
            if len(choices) != 1:
                problems.append(f"Multiple originals for {name}. Choose a source manually.")
                continue
            target = library / name
            link(target, choices[0])
            if target.exists() and target.resolve() == choices[0].resolve():
                sources[name] = target
    for name, folder in sources.items():
        for agent, root in roots.items():
            dest = root / name
            if f"{agent}/{name}" in overrides:
                if not (dest / "SKILL.md").is_file():
                    problems.append(f"Missing override: {dest}")
                continue
            link(dest, folder)
    print(f"{len(sources)} shared skills, {additions} links created, {len(problems)} issues")
    for problem in problems:
        print(problem)
    return bool(problems)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("library", type=Path)
    parser.add_argument("--apply", action="store_true", help="Create missing links")
    parser.add_argument("--discover", action="store_true", help="Include new personal agent folders")
    parser.add_argument("--config", type=Path, help="JSON with exclude and overrides lists")
    args = parser.parse_args()
    if not args.library.is_dir():
        parser.error("Library directory missing")
    config = json.loads(args.config.read_text()) if args.config else {}
    sys.exit(sync(Path.home(), args.library.resolve(), args.apply, args.discover, config))
