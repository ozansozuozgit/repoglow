# QA Report

## Verdict
APPROVE for current prototype baseline, with known next-stage work documented.

## Scope Reviewed
- React cockpit redesign.
- RepoGlow data model updates.
- Local CLI/Codex bridge scaffold.
- README and sprint docs.
- Desktop and mobile screenshots.
- Browser interactions and console state.
- Build/test/doctor/dry-run/static-analysis commands.

## Functional Checks
Passed:
- `npm run test:smoke`
- `npm run build`
- `npm run repoglow:doctor`
- `npm run repoglow:codex:dry -- --repo /Users/ozansozuoz/programming-files/repoglow --package overview`
- `node scripts/repoglow-cli.mjs analyze /Users/ozansozuoz/programming-files/repoglow --json`
- `codex exec 'Reply exactly REPOGLOW_CODEX_OK and do not edit files.'`

## Browser Checks
Passed:
- Loaded `http://127.0.0.1:5181/`.
- Confirmed title: `RepoGlow — Local-First Repo Presentation Studio`.
- No console errors found.
- No horizontal overflow found at 1280px-ish browser width.
- Active output panel can switch to Codex and render the command/prompt.

## Screenshots Reviewed
- `docs/agent-runs/current/screenshots/desktop-after.png`
- `docs/agent-runs/current/screenshots/mobile-after.png`

## Issues Found and Fixed
1. Evidence cards were visually dense.
   - Fixed with smaller headings and 3-line detail clamp.
2. Output nav narrowed the main output column at medium desktop width.
   - Fixed by switching output nav to a horizontal full-width row below 1320px.
3. Codex backend was previously only a dropdown label.
   - Fixed by adding a local CLI bridge, doctor/dry-run commands, UI panel, and tests.

## Known Non-Blocking Issues
- Static analyzer is shallow and should become an import/config/docs/route analyzer with line-level evidence.
- No `.repoglow/` artifact writers yet.
- Browser cannot directly execute Codex; this is correctly represented as a CLI bridge unless a local server/Desktop wrapper is added.
- HyperFrames rendering is still a storyboard preview.

## Recommendation
Keep the current sprint output as the new prototype baseline. Next sprint should implement `.repoglow` export writers and deeper static analysis before adding direct browser-triggered execution.
