# Functional Report

## Summary
RepoGlow now has a concrete local CLI bridge for Codex plus expanded deterministic data modeling for the redesigned cockpit. The frontend still uses preview data, but the local CLI can verify Codex, generate a static RepoGlow JSON scaffold, and dry-run the exact Codex prompt/command before execution.

## Implemented Changes
- Added `scripts/repoglow-cli.mjs`:
  - `doctor`: checks local Codex CLI availability/version.
  - `analyze`: performs lightweight local repo inspection and emits RepoGlow-shaped JSON.
  - `present` / `codex`: builds a dry-run Codex command and prompt.
  - `--execute`: explicit opt-in gate to actually spawn `codex exec`.
  - `--run` / `--no-run`: runtime safety mode.
- Updated `src/repoglow.js`:
  - Added Codex bridge contract, guardrails, prompt builder, confidence stats, risk list, and next actions.
  - Expanded architecture, launch kit, scenes, and honesty messages.
- Updated `src/main.jsx`:
  - Added command deck, trust rail, guided pipeline, output nav, and Codex panel.
- Updated `scripts/test-repoglow-smoke.mjs`:
  - Tests Codex prompt generation, argument parsing, static analysis, confidence stats, and core data shape.
- Updated `package.json`:
  - Added `repoglow:doctor`, `repoglow:analyze`, and `repoglow:codex:dry` scripts.
  - Added `bin.repoglow` pointing at `scripts/repoglow-cli.mjs`.
- Updated `README.md` with run/build/test/Codex bridge instructions.

## Commands Run

### Smoke test
Command:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run test:smoke
```
Result: Passed.
Output summary: `RepoGlow smoke test passed`.

### Production build
Command:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run build
```
Result: Passed.
Output summary:
- Vite transformed 2206 modules.
- Built `dist/index.html`, CSS, and JS bundle successfully.

### Codex doctor
Command:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:doctor
```
Result: Passed.
Output summary:
- `ok: true`
- Codex version: `codex-cli 0.130.0`
- Node version: `v23.11.0`

### Codex dry-run
Command:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:codex:dry -- --repo /Users/ozansozuoz/programming-files/repoglow --package overview
```
Result: Passed.
Output summary:
- `dryRun: true`
- Codex available.
- Produced `node scripts/repoglow-cli.mjs present ... --agent codex --package overview --no-run`.
- Produced prompt requiring evidence-grounded JSON and local proposed assets.

### Real Codex connectivity smoke
Command:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH codex exec 'Reply exactly REPOGLOW_CODEX_OK and do not edit files.'
```
Result: Passed.
Output summary:
- Codex CLI launched with model `gpt-5.5`, provider `openai`, sandbox `read-only`.
- Returned exactly `REPOGLOW_CODEX_OK`.

### Static analysis scaffold
Command:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs analyze /Users/ozansozuoz/programming-files/repoglow --json
```
Result: Passed.
Output summary:
- Parsed JSON successfully.
- Repo name: `repoglow`.
- Static-first status.
- 13 file/source-signal records in output.

## Product Honesty
- Browser app does not claim it can spawn Codex directly.
- Codex execution remains dry-run by default and requires `--execute`.
- Runtime capture remains off by default and requires `--run`.
- Full analyzer, artifact writers, and HyperFrames rendering are listed as next-stage work.

## Remaining Functional Risks
- The analyzer is a scaffold, not an AST/import graph implementation.
- The CLI does not yet write `.repoglow/analysis.json`, `README.proposed.md`, diagrams, or storyboard files by default.
- No local server/Desktop bridge exists yet for browser-triggered CLI execution.
