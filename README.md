# RepoGlow

RepoGlow is an open-source, local-first presentation studio for codebases. It turns a local project or GitHub repo into an evidence-backed presentation kit: architecture diagrams, HyperFrames-style video storyboards, README assets, Codex run briefs, and launch copy.

This repository currently contains a polished Vite/React cockpit plus a small local CLI bridge. The browser UI still uses deterministic preview data, but the CLI can now verify Codex availability, produce a static RepoGlow JSON analysis, and dry-run the exact Codex prompt/command before any project context is sent to an AI backend.

## What the prototype shows

- Local path / GitHub URL intake
- Output package selection
- BYO AI backend selection, with Codex CLI as the default local bridge
- Evidence map with confidence labels
- Static-first architecture pipeline
- HyperFrames-style storyboard
- README / diagram / launch kit surfaces
- Honesty checks for what is demo data vs. implemented behavior
- Copyable Codex CLI prompt contract and guardrails

## Run the preview UI

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm install
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run dev -- --host 127.0.0.1 --port 5181 --strictPort
```

## Build

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run build
```

## Smoke test

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run test:smoke
```

## Codex bridge

Check that local Codex CLI is available:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:doctor
```

Generate static JSON analysis from the local scaffold:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs analyze . --json
```

Dry-run a Codex presentation job without sending code to Codex:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:codex:dry -- --repo . --package overview
```

Actually spawning Codex requires an explicit `--execute` flag:

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs codex . --package overview --no-run --execute
```

## Current prototype boundary

The frontend is working and polished, and the local CLI bridge now verifies Codex and emits the expected data shape. Full repo scanning, AST-level evidence extraction, AI-generated artifacts, and HyperFrames MP4/GIF rendering are still next-stage implementation work. The product should keep writing proposed assets locally under `.repoglow/` or another selected output directory before applying anything to a target repo.
