# Functional Report

## Implemented

- Added a dry-run-first Codex command path as `repoglow:codex:dry` and `scripts/repoglow-cli.mjs codex`.
- Added `export` CLI command that writes proposed local assets under `.repoglow/`.
- Added export manifest, README draft, Mermaid diagram, evidence JSON, storyboard JSON, Codex brief, and Remotion render command writers.
- Added Remotion dependencies and scripts.
- Added storyboard-backed Remotion composition `RepoGlowLaunch`.
- Updated smoke tests for data contracts, CLI parsing, export writers, and Remotion command shape.

## Safety

- Runtime capture remains off by default.
- Codex never executes unless `--execute` is passed.
- Export writes proposed artifacts under `.repoglow/` by default.
- `.repoglow/` is ignored by git as generated output.
