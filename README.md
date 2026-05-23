# RepoGlow

RepoGlow is a local-first presentation studio for codebases. It turns a local project or GitHub repo into an evidence-backed launch kit: README draft, architecture diagram, source-confidence ledger, storyboard JSON, optional Codex prompt, and a deterministic Remotion video preview.

The product direction is intentionally simple: pick a repo, review the proof, export proposed assets. The browser UI is no longer a dense dashboard; it is a guided three-step flow designed so a first-time user knows where to start.

## What this prototype implements

- Simple Vite/React frontend flow: choose source → review proof → export kit
- skills.sh `frontend-design`-driven visual direction with sketches in `sketches/`
- Local CLI bridge for doctor/analyze/export/Codex dry-runs
- Dry-run-first Codex integration; `--execute` is required before spawning Codex
- Proposed asset export under `.repoglow/`
- Remotion composition that renders `RepoGlowLaunch` from storyboard data
- Smoke tests covering data contracts, CLI parsing, export writers, and Remotion command contract

## Run the preview UI

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm install
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run dev -- --host 127.0.0.1 --port 5181 --strictPort
```

## Build and test

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run test:smoke
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run build
```

## CLI

Check local Codex availability:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:doctor
```

Analyze the current repo as JSON:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:analyze
```

Export proposed assets locally:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:export
```

This writes proposed files under `.repoglow/`, including:

- `analysis.json`
- `evidence.json`
- `README.proposed.md`
- `diagram.mmd`
- `storyboard.json`
- `codex-brief.txt`
- `remotion-render-command.txt`

Dry-run Codex without sending code:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:codex:dry
```

Actually spawning Codex requires explicit execution:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs codex . --package overview --no-run --execute
```

## Remotion

Render a still preview from the storyboard-backed composition:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run remotion:still
```

Render the full MP4:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run remotion:render
```

Remotion is an output lane, not the whole app. RepoGlow remains the planning/editor cockpit; Remotion turns the exported storyboard into real video assets.

## Current prototype boundary

The browser UI uses deterministic preview data. Real filesystem access and artifact writing happen through the local CLI. The current analyzer is useful but shallow: it inspects top-level metadata and writes proposed assets, while deeper AST-level evidence extraction remains future work. Runtime capture is off by default, and AI execution is never automatic.
