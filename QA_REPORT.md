# QA Report

## Commands run

```bash
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm install
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run test:smoke
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run build
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:doctor
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:codex:dry
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run repoglow:export
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npm run remotion:still
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx playwright screenshot --viewport-size=1440,900 http://127.0.0.1:5181/ QA_desktop.png
PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx playwright screenshot --viewport-size=390,844 http://127.0.0.1:5181/ QA_mobile.png
```

## Results

- npm install: passed, 0 vulnerabilities.
- smoke tests: passed.
- Vite production build: passed.
- Codex doctor: passed, `codex-cli 0.130.0` detected.
- Codex dry-run: passed, command/prompt printed without execution.
- Export command: passed, proposed files written to `.repoglow/`.
- Remotion still: passed, `.repoglow/remotion-preview.png` rendered.
- Browser console: no JS errors.
- Browser clicks: step navigation works; `Preview current repo` opens Review evidence; `Export kit` opens generated assets.
- Desktop screenshot: `docs/agent-runs/current/screenshots/repoglow-desktop.png`.
- Mobile screenshot: `docs/agent-runs/current/screenshots/repoglow-mobile.png`.

## Browser DOM checks

- 1280px viewport, app shell 1180px.
- No horizontal overflow.
- Review evidence state rendered 5 proof rows.
- Export state rendered 5 artifact cards and included `RepoGlowLaunch`.

## Visual verdict

KEEP.

Design stance checked: simple wizard, playful editorial, skills.sh `frontend-design`, simple/easy/beautiful/not chaotic.

Top UX risk: real generated evidence may become dense later, so grouping/filtering will be needed once scanner output grows.

Concrete critique:
1. Native folder picking is not implemented; users still paste a path.
2. Browser does not launch local export/render actions yet; CLI does that safely.
3. Analyzer is shallow; UI honestly presents a deterministic preview until deeper extraction exists.

Required fix before merge: completed for this sprint baseline.
