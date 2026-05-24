# RepoGlow
RepoGlow is a local-first presentation studio for codebases. You point it at a repo folder, and it writes proposed launch/presentation assets under `.repoglow/`: README draft, evidence ledger, optional Understand-Anything evidence summary, architecture diagram, storyboard JSON, Codex brief, and Remotion render command.
The main input is the whole repo folder. Advanced focus files are optional hints, not a separate required step.
## How it works
1. Choose a source repo folder, for example `~/programming-files/my-app`.
2. Run export. RepoGlow statically scans that folder without running the project by default.
3. Review the generated drafts in `.repoglow/`.
4. Optionally run Codex with `--execute` if you want an AI pass to enrich/rewrite the drafts.
5. Optionally render the exported storyboard through Remotion.
If the target repo already contains `.understand-anything/intermediate/domain-context.json`, `.understand-anything/domain-graph.json`, or `.understand-anything/knowledge-graph.json`, RepoGlow imports those as backstage evidence. It uses them to improve focus-file selection and writes `understand-evidence.json`; it does not put graph jargon into the public README/video.
## The basic command
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs export "/path/to/another/repo" --package full --no-run
```
That is the normal path. You do not need to choose individual files.
## Advanced focus files
Use `--include` only when you want to nudge RepoGlow toward a specific file or folder inside the repo:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs export "/path/to/another/repo" --package full --include src/App.jsx --include README.md --no-run
```
This still scans the whole repo folder. The included paths are just priority hints for evidence and Codex prompts.
## Codex bridge
Dry run, no code sent, no files changed:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs codex "/path/to/another/repo" --package full --no-run
```
Actually spawn Codex only when you explicitly want that:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs codex "/path/to/another/repo" --package full --no-run --execute
```
Codex is not required for export. Export creates deterministic draft files first; Codex is a later optional enrichment pass.
## Package shape
This should become an npm CLI package after the local workflow is useful and clear:
```bash
npx repoglow export ./my-repo --package full --no-run
npx repoglow codex ./my-repo --package full --no-run
```
The repo is package-shaped now (`bin.repoglow` exists), but do not optimize publishing until the whole-folder export output is actually useful.
## What this prototype implements
- Whole-folder static scan with dependency/build folders ignored
- Human-readable CLI output by default; add `--json` for machine-readable output
- Proposed asset export under `.repoglow/`
- Optional Understand-Anything import for backstage repo understanding and validated focus-file hints
- Advanced `--include` focus hints for specific files/folders
- Dry-run-first Codex integration; `--execute` is required before spawning Codex
- Remotion composition that renders `RepoGlowLaunch` from storyboard data
- Simple Vite/React preview UI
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
## CLI examples
Check local Codex availability:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:doctor
```
Analyze as JSON:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs analyze . --json
```
Export proposed assets locally:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH node scripts/repoglow-cli.mjs export . --package full --no-run
```
This writes proposed files under `.repoglow/`, including:
- `analysis.json`
- `evidence.json`
- `understand-evidence.json`
- `README.proposed.md`
- `diagram.mmd`
- `storyboard.json`
- `remotion-props.json`
- `codex-brief.txt`
- `remotion-render-command.txt`
## Remotion
RepoGlow's Remotion renderer lives in the RepoGlow package, not inside the target repo. Exports now include `remotion-props.json` plus a command that runs the RepoGlow renderer and writes the preview back into the target repo's `.repoglow/` folder.
Render a still preview for the current RepoGlow project:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run remotion:still
```
Render the full MP4 for the current RepoGlow project:
```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run remotion:render
```
For another repo, use that repo's generated `.repoglow/remotion-render-command.txt`. It passes the exported storyboard props into the RepoGlow Remotion composition and writes `remotion-preview.png` next to the other artifacts.
Remotion is an output lane, not the whole app. RepoGlow remains the planning/editor cockpit; Remotion turns exported storyboard data into real video assets.
## Current prototype boundary
The CLI now scans a whole local folder recursively, ignoring obvious dependency/build output directories. It is still a shallow static analyzer: it records file paths, manifests, README presence, scripts, and source-file signals. If Understand-Anything artifacts are present, RepoGlow imports them as optional evidence and validates graph-derived file paths before using them as focus hints. It does not yet run a full AST pipeline, run the app, inspect screenshots, or generate polished final copy. Runtime capture is off by default, and AI execution is never automatic.
