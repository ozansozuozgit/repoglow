# RepoGlow Product Specification

## North Star

RepoGlow produces one GitHub-safe README result. Anything extra must either make that README better or stay hidden.

The core promise:

> Give RepoGlow a local repo and it creates a beautiful, easy-to-scan README preview with lightweight visual assets.

RepoGlow is not a presentation studio, launch-kit generator, docs platform, or agent cockpit. Those capabilities can exist internally only when they improve the README result.

## Primary User

Open-source builders, indie hackers, hackathon teams, and portfolio developers who have a useful repo but a weak README.

They want the repo to look alive, understandable, and worth trying without spending hours designing a README.

## MVP Output

Visible files:

```text
README.proposed.md
repoglow-assets/
  product-demo.svg
  screen-tour.svg
```

Internal cache:

```text
.repoglow/cache/
  analysis.json
  evidence.json
  visual-evidence.json
  understand-evidence.json
  export-manifest.json
  export-receipt.json
  README_PLAN.md
  REVIEW_CHECKLIST.md
  README_QUALITY.md
  codex-brief.txt
  agent-brief.txt
  storyboard.json
  runtime-capture-plan.json
  runtime-capture-plan.md
  remotion-props.json
```

Users should not need to understand cache files during the normal flow.

## User Flow

1. Choose a local repo folder.
2. RepoGlow scans it without running the project by default.
3. RepoGlow shows what it thinks the project is: name, type, one-liner, primary action, useful files, uncertainty.
4. User reviews the framing and readiness warnings.
5. RepoGlow detects the README archetype, then exports the README preview, ranked product tour, and assets.
6. User follows the generated review checklist, product storyboard, and README quality report.
7. User manually applies the proposed README only if accurate.

## Modes

### Standard

Best default. Generates a full README preview with:

- animated product intro
- animated screen tour with safe mock data
- selected-screen evidence trace kept in the internal cache
- product storyboard derived from selected repo surfaces
- repo style fingerprint for visual grounding
- README quality gate
- README archetype plan
- support-file links for docs, license, contributing, security, Docker, and env examples
- short promise
- core product workflows
- configuration and troubleshooting when setup evidence exists
- quick start
- first useful path
- repo-derived product/API/demo visual
- checks
- useful docs and community links

### Visual

For repos that already have a decent README. Adds visual polish and light structural edits without trying to rewrite the whole document.

### Minimal

For empty or weak repos. Creates a conservative starter README and labels uncertainty clearly.

## Design Principles

- One visible result, no artifact sprawl.
- GitHub-safe only: Markdown, relative image links, SVG/GIF/PNG assets, Mermaid when useful.
- No custom JavaScript inside README output.
- Never overwrite `README.md` by default.
- Provide an explicit `--apply` path for users who want the command to replace `README.md`.
- Back up the previous README to `.repoglow/cache/original-README.md` when applying.
- Hide evidence and prompts in `.repoglow/cache/`.
- Do not expose RepoGlow audit language in public README copy or public visuals.
- Prefer specific repo framing over generic marketing copy.
- Visuals must prove something from the repo: actual UI routes, API areas, package examples, screenshots, charts, or command output. Do not animate generic instructions.
- Screen tours must choose the most important surfaces from repo evidence, not from a fixed template.
- README sections must match the repo archetype: app, CLI, library, agent skill, course, resource list, or general project.
- Preserve useful existing README sections instead of flattening every repo into the same template.
- Resource lists and courses can skip decorative visuals when their content taxonomy is the product.
- Existing screenshots/assets should be detected before generating mock visuals.
- Visual style should use repo evidence when available: CSS variables, Tailwind config colors, brand SVG colors, and existing visual assets.
- If the repo purpose is unclear, generate a conservative skeleton instead of confident claims.
- Animated assets should explain or improve scanning, not decorate randomly.
- Environment templates such as `.env.local.example` should be surfaced as setup guidance without reading private `.env.local` files.

## What Not To Build Yet

- Microsite generation.
- Social launch kits.
- Multiple presentation packages.
- A visible Remotion/video studio.
- GitHub URL cloning.
- Runtime capture.
- Auto-apply.
- Hosted accounts, cloud storage, or required OAuth.

These may become later features only after the README workflow feels simple and valuable.

## Technical Boundary

The current prototype uses static analysis tuned for README generation:

- file tree
- package metadata
- README text
- scripts/dependencies
- package manager and command style
- README archetype and section plan
- support files: docs, license, contributing, security, changelog, roadmap, Docker, and env examples
- framework/tooling config
- optional Understand-Anything artifacts
- source, route, UI, CLI, and test signals with line references
- visible UI labels from component source where available
- readiness score, band, reasons, and warnings

Next technical improvements should keep strengthening the README-focused evidence indexer:

- AST-level entrypoint detection
- route/API inventory
- screenshots/assets if present
- product storyboard extraction
- style fingerprinting from repo assets and CSS
- UI text extraction for safer mock screen reconstruction
- deeper README section preservation and diffing
- better confidence penalties for unclear repos
- renderer-specific polish for more repo types

Still out of scope:

- running arbitrary target apps by default
- claiming runtime behavior without verification
- replacing `README.md` automatically
- creating extra public packages outside the README result

The evidence indexer is infrastructure. The product surface remains the README preview.
