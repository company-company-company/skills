# CompanyCompanyCompany Skills

Practical, evidence-tested agent skills extracted from real shipping work by Shokunin and CompanyCompanyCompany. MIT-licensed.

## Included skills (14)

| Skill | What it does | Bundled assets |
|---|---|---|
| [`sidebar`](skills/sidebar/SKILL.md) | Audit, repair, or build web and desktop sidebars without trapping hover peeks, breaking 1280px tiling, shifting on scrollbar overflow, or leaking hidden focus. | `SKILL.md` + 3 reference guides + runnable Playwright fixtures in [`examples/sidebar/`](examples/sidebar/) |
| [`audio-qa`](skills/audio-qa/SKILL.md) | Inspect PCM audio outputs (LUFS, true peak, clipping runs, DC offset, dropouts, stereo phase/mono fold-down, drone lock) and run drift-tolerant, phase-tolerant A/B comparisons against a reference recording. | `SKILL.md` + metric guide + zero-dependency Node CLI (`scripts/audio-qa.mjs`) + test suite + runnable fixtures in [`examples/audio-qa/`](examples/audio-qa/) |
| [`webkit-audio`](skills/webkit-audio/SKILL.md) | Diagnose and repair Safari, iOS Safari, and `WKWebView` audio that plays silently, drops on screen lock, stalls on playback-rate nudges, loses user activation, or races across source switches and AirPlay. | `SKILL.md` + 4 reference guides (output routing, ownership and lifecycle, HLS and live sync, verification matrix) |
| [`launch-ready`](skills/launch-ready/SKILL.md) | Evidence-first go/no-go gate before a release: what could this build lose, expose, overspend, or break, and what evidence proves it won't. Ends in one verdict: `STOP`, `HOLD`, or `SHIP`. | `SKILL.md` + conditional gates per surface + evidence contract and report format |
| [`legends`](skills/legends/SKILL.md) | Product invention and structural cutting through a 12-seat roster of designers and engineers, each tied to one mechanism and one test. Picks one seat, two at most. | `SKILL.md` + `roster.md` |
| [`craft`](skills/craft/SKILL.md) | Finishing passes on an existing product: interaction feel, timing, optical precision, neglected secondary paths, and quiet delight, through a 12-seat roster of craftsmen. | `SKILL.md` + `roster.md` |
| [`disrupt`](skills/disrupt/SKILL.md) | Zero-cash distribution plays that change who controls the next use: a 12-seat roster of growth mechanisms, an incumbent counter-test, and a 30-day sequence. Bans announcement tactics. | `SKILL.md` + `roster.md` |
| [`extended-mind`](skills/extended-mind/SKILL.md) | Ask "have we tried this?" across Claude, Codex, Gemini, and ChatGPT before repeating a dead end, using shared project notes in [TextText](https://texttext.app) over MCP. Read-only by default. | `SKILL.md` |
| [`launchops`](skills/launchops/SKILL.md) | Operate a LaunchOps-managed beta: admit testers, diagnose stalled invites, handle untrusted bug reports, and manage access inventory without duplicate issuance or unauthorized sends. Only useful with a LaunchOps deployment, which is not public yet. | `SKILL.md` |
| [`motion-references`](skills/motion-references/SKILL.md) | Choose motion for text and interface transitions, including reversal, interruption, keyboard access and reduced motion. | Four reference sources and a review checklist |
| [motion](skills/motion/SKILL.md) | Render matching video intros, end cards and stills in four aspect ratios. | Python renderer and [example brief](skills/motion/example.json) |
| [voice](skills/voice/SKILL.md) | Test writing preferences against an unseen edit. | [Blank profile](skills/voice/profile.md) and worked example |
| [community](skills/community/SKILL.md) | Preview Discord announcements and flag mentions, invites and ambiguous event times. | Offline Python checker |
| [shared-skills](skills/shared-skills/SKILL.md) | Link a single library across four agents without overwriting local copies. | Standalone Python helper with optional folder watching |

## Install

### Share one checkout across four agents

Clone into a permanent location. Review the skills and run the Python 3 helper to preview the links.

```sh
git clone https://github.com/company-company-company/skills.git ~/company-skills
cd ~/company-skills
python3 scripts/share-skills.py skills
python3 scripts/share-skills.py skills --apply
```

The first check exits with status 1 if links are missing or in conflict. The second command creates the missing links. Existing files stay in place. The helper reports conflicts and dangling links for manual review. It never deletes or uploads anything. These commands require filesystem symlinks.

Edits to linked skills affect every agent. Review updates before pulling. Run the helper again to discover newly added folders. Restart older sessions if the skill list is cached.

For your own skills, keep a separate private folder outside this checkout. Only use `--discover` with a trusted personal library. It also links new, uniquely named skill folders from the four personal agent directories back into that library, making them available to all four agents. The original folders must stay in place. Add an empty `.agent-local` file before creating a local-only skill, or pass `--config settings.json` with e.g. `{"exclude":["local-only"],"overrides":["claude/manual-only"]}`. An override retains an existing agent-specific copy. Exclusions prevent new links and leave previous installations intact.

Use one folder per skill, named to match the simple lowercase `name` in its SKILL.md front matter. The helper ignores hidden and synced directories. Test with `python3 -B -m unittest discover -s tests`.

Use Python 3.9 or later. To pick up new folders while the helper runs, append `--watch 60` to the apply command. Stop with Ctrl+C.

### Copy individual skills

To install independent copies, use the commands below with an empty destination for each skill. Substitute any folder from the table.

```sh
git clone https://github.com/company-company-company/skills.git /tmp/ccc-skills
```

### Codex

```bash
mkdir -p ~/.codex/skills
cp -R /tmp/ccc-skills/skills/sidebar ~/.codex/skills/
cp -R /tmp/ccc-skills/skills/audio-qa ~/.codex/skills/
```

### Claude Code

```bash
mkdir -p ~/.claude/skills
cp -R /tmp/ccc-skills/skills/sidebar ~/.claude/skills/
cp -R /tmp/ccc-skills/skills/audio-qa ~/.claude/skills/
```

### Gemini CLI

```sh
mkdir -p ~/.gemini/skills
cp -R /tmp/ccc-skills/skills/sidebar ~/.gemini/skills/
cp -R /tmp/ccc-skills/skills/audio-qa ~/.gemini/skills/
```

### Antigravity

```bash
mkdir -p ~/.gemini/config/skills
cp -R /tmp/ccc-skills/skills/sidebar ~/.gemini/config/skills/
cp -R /tmp/ccc-skills/skills/audio-qa ~/.gemini/config/skills/
```

*(Note: Skills installed via plugins, such as TextText's `extended-mind` plugin skill, live under `~/.gemini/config/plugins/<plugin>/skills/` rather than `~/.gemini/config/skills/`.)*

Start a fresh agent session after copying so skill discovery picks up the new folder.

---

## 1. `sidebar`

### Example prompt

```text
Use the sidebar skill. Audit our navigation sidebar for desktop (1280px+) and narrow-window use. Fix concrete interaction or geometry defects with minimal changes, preserve our visual design, and leave files unchanged if no meaningful defect is found.
```

### Expected result

- Reports concrete defects with exact file/line evidence before editing (or leaves an already clean implementation untouched).
- Fixes pointer-intent dwell/cancel gaps, scoped overlay holds (never generic `[aria-expanded="true"]`), one-Escape-per-layer dismissal, `inert` on hidden drawers, layout-stable collapse/peek, and path-keyed tree expansion.
- Separates automated browser checks from manual native checks (for example, macOS "Show scroll bars: Always" or Safari touch behavior).

### Limitations

- Headless Chromium on Linux defaults to overlay scrollbars, so automated tests must pair computed `scrollbar-gutter: stable` checks with a manual classic-scrollbar check.
- Native desktop edge helpers (Electron traffic lights, macOS `CGWindowListCopyWindowInfo` overlay detection) still require real OS verification.

Reproducible fixtures and Playwright scoring harness: [`examples/sidebar/README.md`](examples/sidebar/README.md).

---

## 2. `audio-qa`

### Example prompt

```text
Use the audio-qa skill. Run the bundled CLI to inspect candidate.wav and compare it against ref.wav before editing our synth renderer. Fix only defects supported by PCM measurements and re-run inspect and compare to confirm.
```

### Expected result

- Runs zero-dependency `scripts/audio-qa.mjs inspect` and `compare` before touching DSP code.
- Reads JSON `null` and explicit `status` fields accurately (never reading `null` as `0`, and checking `drift.status !== "insufficient-evidence"`).
- Pairs `compare` (mono spectral/drift/onset alignment) with `inspect` (stereo polarity, mono fold-down loss, clipping runs, DC offset, dropouts) so phase-inverted stereo or flat-top clipping cannot slip past a spectral match.
- Leaves intentional quiet mono drones or ambient pads untouched when no defect exists.

### Limitations

- `audio-qa.mjs` reads uncompressed WAV files directly (16-bit/24-bit/32-bit PCM and 32-bit IEEE float). Decode MP3, M4A, OGG, FLAC, or Opus to float32 WAV with `ffmpeg` first so peaks above `0 dBFS` are preserved.
- High `logBandCorrelation` never proves perceptual equivalence on its own; always read duration ratio, onset alignment, drift status, and single-file stereo metrics together.

Reproducible synth and restraint fixtures: [`examples/audio-qa/README.md`](examples/audio-qa/README.md).

---

## Keep the next agent from repeating the same mistake

A skill fixes today's bug. Shared project memory keeps tomorrow's coding session from reintroducing it.

- Standalone reusable template (works in any repo): [`templates/failed-attempt.md`](templates/failed-attempt.md)
- Cross-agent shared memory (Codex, Claude, Gemini, ChatGPT): [TextText](https://texttext.app)

## License

[MIT](LICENSE)
