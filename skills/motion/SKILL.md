---
name: motion
description: Create reusable branded video intros, end cards and social covers using the user's own artwork, typography and colours. Use for trailer packaging and cross-format edits, not UI animation.
---

# Motion

## Build a repeatable identity

Start with the footage, the audience and one claim the footage can prove. Locate the approved mark, colours and type. Use a text lockup if no logo is supplied. Keep the logo proportions, clear space and colour variants intact. Reuse the same entrance, sound cue and end position across a series. Vary the thought that opens it and the shot that closes it.

Write a short setup and payoff. Start the payoff early, then let it sit. Cut to proof while the question is still fresh. If the action is a better hook, skip the title card. During dense action, show captions in full on a solid field. Let a sentence span several cuts. Leave time for a first-time viewer to read it aloud after the last word appears.

## Render

Run from this skill folder with Python 3.10+, Pillow 10.1+ and FFmpeg with libx264. Install Pillow in a virtual environment or run `uv run --with 'pillow>=10.1' python` instead of `python3`.

```sh
python3 scripts/render.py example.json ./preview --format vertical
```

Copy [example.json](example.json) outside the skill. Replace the five strings and palette. Optional keys `logo`, `font` and `last_frame` are image or font paths relative to the JSON. Use a transparent PNG for the mark, a TrueType font with the needed glyphs and a clean final frame from the edit. A last frame of matching proportions gives a continuous wipe. Other proportions are center cropped. Provide separate configurations for different crops.

Choose wide, feed, vertical, square or all. The renderer creates silent H.264 openers and closers at 30 fps and PNG previews. The closer starts on the supplied still and wipes to the live mark and address. Use `--still` for motion-free clips. Use a fresh output directory each time.

## Finish the edit

- Reframe source material separately for each ratio. Track a moving subject. For a desktop UI, cut between an overview and a detail rather than cropping away the action.
- Match the last clean frame to the beginning of the closer. Carry a continuous licensed audio bed across the cut. Preserve speech. Let the music resolve under the held address.
- Review at thumbnail size, on mute, and with sound. Check the platform controls, first and last glyphs, contrast, recognizability of the mark and any discontinuity at the join. Choose a cover that still identifies the subject under a centered square crop.
- Supply the requested exports, cover and editable configuration. Keep publication a separate action.
