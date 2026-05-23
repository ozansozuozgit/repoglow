# Tasks

## Completed

### Task 1: Inspect repo and identify high-value sprint targets
Status: Done
- Confirmed repo path: `/Users/ozansozuoz/programming-files/repoglow`.
- Confirmed Vite + React app with no initial git commit.
- Used project-agent-sprint and RepoGlow sprint reference.
- Ran two scout agents for functional/Codex and visual/product critique.

### Task 2: Make the Codex CLI bridge concrete
Status: Done
Files:
- Added `scripts/repoglow-cli.mjs`
- Updated `src/repoglow.js`
- Updated `scripts/test-repoglow-smoke.mjs`
- Updated `package.json`
Implemented:
- `doctor` command for Codex availability/version.
- `analyze` command for local static JSON scaffold.
- `present` / `codex` command generation.
- Dry-run by default, explicit `--execute` to spawn Codex.
- `--run` / `--no-run` safety flag handling.
- Prompt contract requiring evidence-grounded claims and local proposed artifacts.
Verification:
- `npm run repoglow:doctor` passed.
- `npm run repoglow:codex:dry -- --repo . --package overview` passed.
- Real `codex exec` smoke returned `REPOGLOW_CODEX_OK`.

### Task 3: Redesign RepoGlow cockpit
Status: Done
Files:
- Rewrote `src/main.jsx`
- Rewrote `src/styles.css`
Implemented:
- Trust-first hero and status badges.
- Command deck with repo path, package, backend, runtime toggle, and generated CLI command.
- Trust rail for evidence score, confidence mix, backend, and package.
- Guided generation pipeline.
- Source signal list.
- Output panels: Evidence, Architecture, Video, Launch, Codex.
- Codex bridge panel with copyable command/prompt, connector contract, and guardrails.
- Honesty and useful-next-additions sections.

### Task 4: Visual preview and repair pass
Status: Done
Screenshots:
- `docs/agent-runs/current/screenshots/desktop-after.png`
- `docs/agent-runs/current/screenshots/mobile-after.png`
Findings addressed:
- Desktop output cards were visually dense; evidence cards were compacted and line-clamped.
- Output nav changed to horizontal at narrower desktop widths to give the output panel more room.
- No horizontal overflow found.
Remaining non-blocking visual suggestions:
- If this becomes public-facing, tune contrast/button states further for accessibility.
- Add richer empty/loading/error screenshots once real analyzer/export work exists.

### Task 5: Verification
Status: Done
Commands passed:
- `PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run test:smoke`
- `PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run build`
- `PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:doctor`
- `PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs analyze /Users/ozansozuoz/programming-files/repoglow --json`
- `PATH=/opt/homebrew/bin:/usr/local/bin:$PATH codex exec 'Reply exactly REPOGLOW_CODEX_OK and do not edit files.'`

## Recommended next tasks

1. Create an initial baseline commit if the current sprint output looks right.
2. Implement `.repoglow/` export writers for `analysis.json`, `README.proposed.md`, `diagram.mmd`, `storyboard.json`, and launch copy.
3. Expand static analyzer to detect frameworks/routes/import graph/package scripts with line-level evidence.
4. Add fixture repos and tests for confidence scoring, missing-readme behavior, and no-runtime safety.
5. Decide whether the cockpit remains browser-only with copyable CLI commands or becomes a local desktop/server app that can launch Codex directly.
