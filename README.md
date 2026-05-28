# RepoGlow

RepoGlow is a local-first CLI for turning a repo with a weak README into a cleaner, GitHub-safe README preview.

Give it a local folder or public GitHub repo. It scans the project, keeps evidence and debug files private under `.repoglow/cache/`, and writes one reviewable result:

```text
README.proposed.md
repoglow-assets/
  <project>-product-demo.svg
  <project>-screen-tour.svg
```

It does not replace `README.md` unless you explicitly run with `--apply`.

## What It Does

- Scans package metadata, scripts, README text, support files, source files, UI labels, routes, CLI entrypoints, tests, and style signals.
- Chooses a README shape for the repo: app/platform, CLI, library/toolkit, agent skill pack, course, resource list, or general project.
- Generates a proposed README with a first-use path, product tour, useful support sections, and project-specific SVG assets.
- Writes review artifacts, quality checks, evidence, prompts, runtime notes, and renderer files to `.repoglow/cache/`.
- Keeps agent execution optional and dry-run-first.

## Install From Source

This repo is package-shaped, but the safest public flow right now is to run it from a local checkout:

```bash
git clone https://github.com/ozansozuozgit/repoglow.git
cd repoglow
npm install
npm link
```

After linking, the `repoglow` command points at `scripts/repoglow-cli.mjs`.

## Basic Flow

Preview another repo:

```bash
repoglow "/path/to/repo"
```

Preview the current folder:

```bash
repoglow
```

Preview a public GitHub repo:

```bash
repoglow https://github.com/owner/repo
repoglow gh:owner/repo
```

GitHub inputs are cloned into `.repoglow/cache/clones/` before analysis. RepoGlow still does not run cloned code unless you opt into runtime capture.

The normal command prints the files to review and the exact apply command:

```text
RepoGlow finished: README preview created.

Real README changed: no
Quality: PASS (100/100)

Open the preview:
  open '/path/to/repo/README.proposed.md'

Open the generated visuals:
  open '/path/to/repo/repoglow-assets'

If it looks right, apply it with:
  repoglow '/path/to/repo' --apply
```

Apply only after reviewing the result:

```bash
repoglow "/path/to/repo" --apply
```

`--apply` replaces `README.md` from `README.proposed.md` and backs up the previous README to `.repoglow/cache/original-README.md`.

## Output Layout

Visible files:

```text
README.proposed.md
repoglow-assets/<project>-product-demo.svg
repoglow-assets/<project>-screen-tour.svg
```

Review and debug files:

```text
.repoglow/cache/README_PLAN.md
.repoglow/cache/README_QUALITY.md
.repoglow/cache/REVIEW_CHECKLIST.md
.repoglow/cache/export-receipt.json
.repoglow/cache/evidence.json
.repoglow/cache/visual-evidence.json
.repoglow/cache/runtime-capture-plan.md
.repoglow/cache/runtime-capture-result.md
.repoglow/cache/codex-brief.txt
.repoglow/cache/agent-brief.txt
.repoglow/cache/remotion-props.json
```

The cache is there for inspection, troubleshooting, and agent handoff. The product surface is still the README preview plus assets.

## Modes

```bash
repoglow "/path/to/repo" --mode standard
repoglow "/path/to/repo" --mode visual
repoglow "/path/to/repo" --mode minimal
```

- `standard`: default full README glow-up with a product intro and screen tour.
- `visual`: lighter README polish centered on product visuals.
- `minimal`: conservative starter README for weak, empty, or unclear repos.

`--package` still works as a deprecated alias for `--mode`.

## Focus Hints

RepoGlow scans the whole folder by default. Use `--include` only when you want to push the README toward a specific route, CLI entrypoint, README section, or demo file:

```bash
repoglow "/path/to/repo" --include src/App.jsx
```

Unsafe include paths that escape the repo are rejected.

## Screenshots And Runtime Capture

RepoGlow is static-first. That means the default run does not install dependencies, start servers, sign into accounts, or capture private app state.

If you already have a safe screenshot, import it:

```bash
repoglow "/path/to/repo" --screenshot ~/Desktop/safe-demo.png
```

If the app is already running on localhost, capture that page:

```bash
repoglow "/path/to/repo" --capture-url http://localhost:3000
```

If the repo has a detectable start command and can run safely with demo data, allow RepoGlow to try a short local runtime capture:

```bash
repoglow "/path/to/repo" --run
```

Runtime capture only reads localhost URLs. Captured HTML stays in `.repoglow/cache/`, while safe screenshots are copied into `repoglow-assets/` and referenced from `README.proposed.md`.

## Optional Agent Pass

The export works without an AI agent. When you want Codex or Cursor to polish the generated README assets from the actual target repo source, run an agent pass after the first preview:

```bash
repoglow "/path/to/repo" --agent codex --execute --yes
repoglow "/path/to/repo" --agent cursor --execute --yes
```

Agent execution is intentionally separate from `--apply`. Review the agent-polished `README.proposed.md` and assets first, then run `--apply` in a separate command if the result is accurate.

For a dry-run prompt without executing an agent:

```bash
repoglow codex "/path/to/repo" --mode standard --no-run
repoglow agent "/path/to/repo" --agent cursor --mode standard --no-run
```

## Agent Skill Brief

Create a repo-specific instruction file for another coding agent:

```bash
repoglow skill "/path/to/repo"
```

This writes `.repoglow/cache/REPOGLOW_AGENT_SKILL.md`.

## Preview App

RepoGlow also includes a Vite preview UI for inspecting the workflow model:

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5181 --strictPort
```

The browser UI is a deterministic preview. Real filesystem access and writes happen through the CLI.

## Build And Test

```bash
npm run test:smoke
npm run build
```

Useful local commands:

```bash
npm run repoglow:doctor
npm run repoglow:analyze
npm run repoglow:export
npm run repoglow:codex:dry
```

## Current Boundaries

RepoGlow is useful as a local README preview pipeline, but it is still early:

- Static analysis is improving, but it is not a full AST or runtime understanding system.
- Runtime capture is opt-in and local-only.
- Generated screenshots and SVGs use safe mock data unless you provide safe screenshots.
- Agent adapters beyond Codex and Cursor are roadmap placeholders.
- Remotion files are internal renderer support, not the main product surface.
- The generated README should still be reviewed by the repo owner before publishing.

## Product Rule

RepoGlow produces one README result. Anything extra must either make that README better or stay hidden.
