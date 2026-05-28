# Cursor Scout Synthesis — RepoGlow

Date: 2026-05-24
Repo: `/Users/ozansozuoz/programming-files/repoglow`
Mode: analysis only; no product-code edits.
Cursor CLI usage: 16 requested scout lanes, 15 completed logs plus 1 failed Cursor config-race attempt and 1 successful static-analysis rerun.
Raw logs: `/tmp/repoglow-cursor-scouts/`
Model: `gpt-5.5-medium-fast`

## Verification already run

- `npm run test:smoke` passed.
- `npm run build` passed.
- `npm pack --dry-run` passed and showed 10 package files, 29.1 kB tarball.
- `npm run repoglow:doctor` passed; Codex CLI `0.130.0` detected.
- `node scripts/repoglow-cli.mjs analyze . --json` produced analysis JSON.
- Browser QA loaded `http://127.0.0.1:5181/`; title was `RepoGlow — Local-First Repo Presentation Studio`; no console JS errors.
- Desktop DOM: no horizontal overflow at 1280px viewport.
- Mobile iframe probe at 390px: no horizontal overflow, but page is very tall and first-run flow is verbose.

## Highest-priority improvement inventory before building

### P0 / must fix before adding big new features

1. Remove unrelated Upright / morning-brief copy from generated output.
   - Files: `scripts/repoglow-cli.mjs` `inferNarrative()`, `proposedReadme()`, `launchCopy()`, `narrativeStoryboard()`; `src/remotion/RepoGlowLaunch.jsx`.
   - Why: generated README/video artifacts can say “Good morning”, “3 things need you”, or morning-brief language for arbitrary repos. That violates RepoGlow’s repo-presentation promise.
   - First build task: make generic templates repo-neutral; keep product-specific copy only behind explicit fixtures or detected app identity.

2. Stop advertising GitHub URL/runtime support as if implemented.
   - Files: `src/main.jsx`, `src/repoglow.js`, `README.md`, `repoglow-product-spec.md`, `scripts/repoglow-cli.mjs` help.
   - Why: CLI treats repo input as a local filesystem path. A GitHub URL becomes a nonsensical local path. `--run` is metadata only; it does not install/build/capture runtime.
   - First build task: either mark these as roadmap in UI/docs/help or implement source normalization with temp clone + explicit run safety gates.

3. Fix path traversal and output-boundary safety.
   - Files: `scripts/repoglow-cli.mjs` `inspectRepo()`, `buildExportKit()`, `runCodex()`.
   - Why: `--include ../../...` or absolute include paths can read non-repo files into narrative sources. `--output` can write anywhere despite the “only under .repoglow” safety story.
   - First build task: one shared repo-relative path resolver; reject absolute/`..`/symlink escapes; constrain output to `<repo>/.repoglow` unless a very explicit advanced flag is passed.

### P1 / next core product quality pass

4. Make static analysis evidence real, not metadata-level.
   - Files: `scripts/repoglow-cli.mjs` `walkRepo()`, `buildRepoEvidence()`, `buildStaticAnalysis()`; `src/repoglow.js` confidence helpers.
   - Why: current evidence is folder counts, package metadata, README presence, and a few file names. Product spec promises evidence-backed claims with file paths, line numbers, exports/APIs/scripts/tests/routes, and uncertainty.
   - Build task: add an evidence indexer with stable claim IDs, source paths, optional line ranges, source type, confidence reason, uncertainty reason, and truncation status.

5. Replace hard-coded scores/confidence with derived confidence.
   - Files: `src/repoglow.js`, `scripts/repoglow-cli.mjs`.
   - Why: `score: 86` and confidence numbers are mostly fixed. “Grounded” only checks for a non-empty source string.
   - Build task: derive score from evidence depth, line coverage, missing files, runtime status, stale paths, and uncertainty.

6. Align artifact registry, manifest, UI commands, and actual exported files.
   - Files: `scripts/repoglow-cli.mjs` `buildExportManifest()`, `buildExportKit()`; `src/main.jsx` `ExportStep`; README.
   - Why: UI references `remotion-preview-scenes.png` and machine-specific renderer paths; CLI writes different files such as `remotion-brief.png`, `remotion-loop.png`, `remotion-cta.png`, and video command files. Manifest omits or misstates some artifacts.
   - Build task: single shared artifact registry used by CLI writer, manifest, VIEW_RESULTS, open-results helper, README, and UI command deck.

7. Add provider-neutral AI adapter registry, including Cursor CLI.
   - Files: `src/repoglow.js`, `scripts/repoglow-cli.mjs`.
   - Why: UI lists Codex, Claude, OpenRouter, local, but implementation is Codex-specific. Cursor CLI should be a first-class local adapter if you want to spend Cursor usage.
   - Build task: adapter records for `codex`, `cursor`, `claude`, `openrouter`, `local` with availability check, prompt builder, dry-run command, execution command, implemented status, and safety mode. Fail clearly for unimplemented adapters.

8. Make Codex/Cursor execution safer than one `--execute` flag.
   - Files: `scripts/repoglow-cli.mjs` `runCodex()` and future `runAgent()`.
   - Why: `codex exec --full-auto` gets broad authority after one flag and relies on prompt text to stay inside `.repoglow/`.
   - Build task: dry-run always works without provider installed; execution needs `--execute --yes`; default agent output directory validation before and after; optional no-full-auto mode.

9. Make Understand-Anything integration actually drive downstream output.
   - Files: `scripts/repoglow-cli.mjs` `buildUnderstandEvidence()`, `buildStaticAnalysis()`, `buildExportKit()`.
   - Why: UA candidate focus files are shown in analysis but not carried into export manifest/Codex brief; entry/signature paths are not validated like graph file paths; malformed UA JSON can abort export.
   - Build task: validate all UA paths, recover from malformed JSON with warnings, and feed valid UA focus files into agent prompts/manifest with source attribution.

10. Fix Remotion storyboard contract.
   - Files: `src/remotion/Root.jsx`, `src/remotion/RepoGlowLaunch.jsx`, `src/repoglow.js`, `scripts/repoglow-cli.mjs`.
   - Why: storyboard `durationSeconds` and scene `seconds` do not drive composition duration or scene windows. Renderer ignores proof/confidence/source fields, so videos can look polished without showing evidence.
   - Build task: shared storyboard schema, schema validation in CLI/export/Remotion tests, scene timing from storyboard data, evidence/confidence footer per scene.

11. Decide “Remotion now vs HyperFrames later” positioning.
   - Files: `repoglow-product-spec.md`, README, UI, `src/remotion/*`.
   - Why: product spec centers HyperFrames, current repo implements Remotion. This is a product identity decision.
   - Build task: either rename current lane as Remotion and mark HyperFrames roadmap, or add a real HyperFrames export/schema target.

12. Calm the UI and reduce command/evidence density.
   - Files: `src/main.jsx`, `src/styles.css`.
   - Why: current visual system is playful neo-brutalist: bright accents, black borders, hard shadows, repeated rainbow cards. It is clearer than a dense dashboard, but still louder than the preferred calm/scannable/simple/beautiful direction.
   - Build task: warm neutral palette, one quiet accent, subtle borders/elevation, calmer proof summary, progressive export commands, less oversized hero on mobile.

13. Fix accessibility basics.
   - Files: `src/main.jsx`, `src/styles.css`.
   - Why: focus indicators are weak/removed, file input focus is invisible, CopyButton reports success without awaiting clipboard, stepper has visual-only active state, no reduced-motion handling.
   - Build task: `:focus-visible`, `:focus-within` for file picker, async clipboard error handling, `aria-current`/`aria-pressed` step state, reduced-motion CSS/Framer handling.

14. Split the 881-line CLI into modules before deeper analyzer work.
   - Files: `scripts/repoglow-cli.mjs`.
   - Why: scanner, UA import, analysis assembly, templates, artifact writing, agent execution, and CLI dispatch are all coupled.
   - Build task: modules such as `cli/args.mjs`, `cli/scanner.mjs`, `cli/understand.mjs`, `cli/evidence.mjs`, `cli/artifacts.mjs`, `cli/agents.mjs`, `cli/templates.mjs`.

15. Add CI, package metadata, and regression tests.
   - Files: `package.json`, `.github/workflows/*`, `scripts/test-repoglow-smoke.mjs`, new tests.
   - Why: only one smoke script exists. No CI, no `test`/`ci`/`pack:dry`, no `LICENSE` file despite MIT license, many deps use `latest`.
   - Build task: `ci` script, GitHub Actions, `LICENSE`, `repository`/`engines`, explicit semver ranges, negative tests for CLI args/path traversal/malformed UA/manifest schema.

### P2 / valuable after the core contract is trustworthy

16. Implement real GitHub URL source normalization.
   - Clone/fetch public GitHub URLs into a temp/cache directory; preserve original URL in metadata; never run remote code by default.

17. Add optional runtime capture as a separate artifact lane.
   - Install/build/dev command inference, blocker report, screenshot capture, terminal logs, runtime-report.json, and honest fallback when the app cannot run.

18. Improve output copy quality beyond “evidence dump”.
   - Public README/launch copy should be polished and citation-light; citations/confidence belong in evidence files unless requested.

19. Add repo-type strategy modes.
   - CLI/library/frontend/backend/docs-heavy/broken-old-repo should each get different evidence priorities and output packages.

20. Create first-class review UX for generated artifacts.
   - Instead of just command rows, show “export → inspect README/launch/diagram/storyboard → optional agent rewrite → render” with one primary next action at a time.

## Recommended build order

1. Safety and truthfulness: path/output guardrails, strict CLI args, remove/label unsupported GitHub/runtime claims.
2. Template detox: remove Upright/morning copy; make generated README/launch/storyboard repo-neutral.
3. Artifact contract: shared registry for actual written files, manifest, VIEW_RESULTS, UI command deck, docs.
4. Evidence indexer v1: line-numbered source facts, derived confidence, UA validation/recovery.
5. Agent adapter registry: Codex + Cursor first, with dry-run-first execution and post-run validation.
6. Remotion contract: schema, timing from storyboard, evidence fields visible, command portability.
7. UX/accessibility polish: calmer visual system, progressive export flow, focus states, reduced motion.
8. CI/package readiness: test/ci scripts, workflow, LICENSE, pack gate, negative regression tests.
9. Only then: GitHub URL clones and optional runtime capture.

## Agent prompts for build phase

Cursor implementation prompt should be scoped to one lane at a time. Suggested first Cursor build prompt:

```text
You are working in /Users/ozansozuoz/programming-files/repoglow.
Make one coherent, high-leverage change only: strict CLI safety/truthfulness pass.
Scope:
- Add safe repo-relative path resolution for --include and UA-derived paths.
- Reject unknown commands/invalid enum values/missing option values.
- Constrain --output to <repo>/.repoglow unless an explicit advanced flag is added.
- Update help/README/UI copy only where needed to stop implying GitHub URL/runtime support is implemented.
Do not redesign the UI. Do not implement GitHub clone/runtime capture yet. Do not commit.
Verification:
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run test:smoke
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run build
Add or extend regression tests for traversal and invalid args.
Return changed files and verification result.
```
