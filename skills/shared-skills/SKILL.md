---
name: shared-skills
description: Set up or check a shared personal skill library for Codex, Claude Code, Gemini CLI and Antigravity. Use for installation, discovery and conflicting local copies. Never publish a library as part of syncing.
---

# Shared skills

Use one stable source folder per skill. Linking makes future edits visible to each linked agent. Existing sessions may cache discovery, and each agent still decides when a skill applies.

## Choose a scope

From this skill's directory run the Python 3.9+ commands below. Choose a permanent folder outside the four destination trees. The default is a read-only audit. It returns 1 for missing or conflicting entries, and 0 for a clean result.

```sh
mkdir -p "$HOME/agent-library"
python3 scripts/share.py "$HOME/agent-library"
python3 scripts/share.py "$HOME/agent-library" --apply
```

Put each reviewed source in a directory matching its front matter name, e.g. `agent-library/review-notes/SKILL.md`. Review the instructions and scripts before sharing. A symlink gives agents write access to the same files. Keep secrets, examples with personal information and private profiles outside the library.

## Add existing personal skills

Use `--discover` only if the operator wants to expose personal skills from each agent to the others. First run it without `--apply`. A unique installed folder stays in place and becomes the source. The library links back to it. A new library folder is already a source. The helper skips hidden folders, synced buckets, managed TextText skills, and folders marked with an empty `.agent-local` file. Keep other plugin-managed names in the exclude list.

When multiple originals share a name, compare the entire folders including scripts, licenses and agent metadata. Save a verified copy of each tree outside the discovery paths before moving anything. Resolve content differences with the owner. Preserve restrictions such as manual invocation. Leave an agent-specific variant in place with an override. Never pick the newest timestamp as proof of authority.

Pass `--config /path/to/settings.json` to every run for exceptions. Example:

```json
{"exclude":["private-notes"],"overrides":["claude/manual-review"]}
```

An override expects that agent's local version to exist. Exclusions skip future linking. They do not undo existing links. Use a new session and inspect the skill list after linking. If one tool cannot follow symlinks, keep it as a documented manual exception.

## Automatic checks

```sh
python3 scripts/share.py "$HOME/agent-library" --apply --watch 60
```

This runs in the foreground every 60 seconds. Stop with Ctrl+C. Use an approved user scheduler for persistence if asked. Add `--discover` only for a trusted personal setup. On Windows, use a Python environment with symlink support and a local filesystem that permits links.

To disconnect, stop the watcher. Check the destination is a symlink and verify its resolved source. Unlink only that link. Keep the original and restore the appropriate backup if needed. Run a read-only check before resuming.
