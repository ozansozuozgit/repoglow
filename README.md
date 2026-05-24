# RepoGlow

RepoGlow is a local-first presentation studio for codebases. It turns a local project or GitHub repo into an evidence-backed launch kit: README draft, architecture diagram, source-confidence ledger, storyboard JSON, optional Codex prompt, and a deterministic Remotion video preview.

The product direction is intentionally simple: pick a repo, optionally add a few important files, review the proof, export proposed assets. The browser UI is no longer a dense dashboard; it is a guided three-step flow designed so a first-time user knows where to start.

## How it works

1. Choose a source repo. This is usually a local path like `~/programming-files/my-app`, but the model also accepts a GitHub URL for future remote import.
2. Optionally choose extra files. Use this when the interesting demo path is not obvious from top-level metadata, for example `src/App.jsx`, a README, or a route file. In the browser these files are scope hints; in the CLI they are passed with repeated `--include` flags.
3. Review evidence. RepoGlow shows the claims it thinks it can make, the source paths behind those claims, and confidence labels.
4. Export drafts. The CLI writes proposed files under `.repoglow/` only. Nothing is applied to the target repo unless a later explicit command does that.
5. Optionally run Codex or Remotion. Codex is dry-run-first and requires `--execute`; Remotion renders from exported storyboard data.

## Package shape

RepoGlow should be an npm package/CLI first, with a friendly web preview/editor on top. The intended install/use path is:

```bash
npx repoglow doctor
npx repoglow export ./my-repo --package launch --include src/App.jsx --no-run
npx repoglow codex ./my-repo --package launch --include src/App.jsx --no-run
```

This prototype is package-ready in shape (`bin.repoglow` exists), but it is not published yet. Local development still uses `node scripts/repoglow-cli.mjs ...` or the npm scripts below.

## What this prototype implements

- Simple Vite/React frontend flow: choose source → optionally add files → review proof → export kit
- skills.sh `frontend-design`-driven visual direction with sketches in `sketches/`
- Local CLI bridge for doctor/analyze/export/Codex dry-runs
- Repeated `--include` flags for prioritizing specific files or folders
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
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs export . --package overview --include src/main.jsx --include README.md --no-run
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

The browser UI can accept extra files from the OS file picker, but it treats them as scope hints because normal browsers cannot freely scan arbitrary local folders. Real filesystem access, `--include` paths, and artifact writing happen through the local CLI. The current analyzer is useful but shallow: it inspects top-level metadata and selected file paths, while deeper AST-level evidence extraction remains future work. Runtime capture is off by default, and AI execution is never automatic.
