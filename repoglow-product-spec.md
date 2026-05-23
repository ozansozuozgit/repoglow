# RepoGlow Product Specification

> **Working title:** RepoGlow  
> **One-line concept:** Open-source, local-first AI presentation studio that turns GitHub repositories and local codebases into beautiful, source-grounded videos, diagrams, README assets, architecture explainers, and launch kits.

---

## 1. North Star

RepoGlow is **not just an AI README generator**.

It is a local-first repo presentation engine:

```text
Codebase → Understanding → Evidence → Story → Diagrams → HyperFrames video → Presentation kit
```

The core promise:

> Give RepoGlow a local project or GitHub URL, and it generates a beautiful, source-grounded presentation package explaining what the project is, how it works, why it matters, and how to share it.

RepoGlow should work even when the project cannot run. Runtime capture is optional and valuable, but the default product should succeed through static analysis, architecture inference, diagrams, storytelling, and HyperFrames-rendered explainers.

---

## 2. Product Positioning

### Short positioning

> Beautiful repo explainers, generated locally.

### Longer positioning

> RepoGlow is an open-source, local-first AI presentation studio for codebases. It analyzes a repo, builds an evidence map of what the project does, generates architecture diagrams and project narratives, and renders editable HyperFrames videos explaining the repo without requiring the project to run. It supports optional runtime capture when possible, but defaults to static analysis and architecture storytelling so it works on broken, old, private, or vibe-coded projects.

### Developer-facing positioning

> Turn messy side projects, vibe-coded apps, hackathon repos, OSS projects, and old codebases into polished, demoable, shareable GitHub repos — using your own AI backend.

---

## 3. Primary Problem

Developers are creating more projects than ever with AI coding tools, but many repos are hard to understand after the fact:

- READMEs are empty, stale, or generic.
- Architecture is unclear.
- Screenshots are missing or outdated.
- Setup instructions are incomplete.
- There is no visual walkthrough.
- There is no demo video.
- The project may not run cleanly anymore.
- Valuable work looks abandoned, unfinished, or untrustworthy.

Existing tools usually solve only one piece:

- README generation
- Codebase diagrams
- Repo wiki/docs
- AI demo videos

RepoGlow combines these into a local-first presentation workflow.

---

## 4. Target Users

### 4.1 Vibe coder / AI-assisted builder

Built something interesting with Cursor, Codex, Claude Code, Replit, etc. The project works or mostly works, but the repo is messy and hard to explain.

Needs:

- Polished project overview
- Demo/explainer video
- Architecture diagram
- README hero section
- Social launch copy
- Honest explanation of what works and what is missing

### 4.2 Indie hacker / side-project builder

Wants to post a project on X, LinkedIn, Hacker News, Product Hunt, Reddit, or GitHub.

Needs:

- Beautiful video or GIF
- Clear pitch
- Visual explanation
- README polish
- OG image
- Launch kit

### 4.3 Portfolio developer

Has old projects that need to look understandable for recruiters, hiring managers, and technical interviewers.

Needs:

- Clear technical summary
- Architecture overview
- Engineering highlights
- Visual artifacts
- Evidence-based claims without overhyping

### 4.4 OSS maintainer or contributor

Wants to improve onboarding for an open-source project.

Needs:

- Contributor onboarding diagram
- Architecture docs
- Small, conservative README improvements
- Source-linked explanations
- Generated PR-ready assets, but no forced GitHub OAuth

### 4.5 Hackathon team

Needs to package a project quickly for submission.

Needs:

- Demo video
- Architecture diagram
- README
- Devpost-style description
- What we built / how it works / challenges / what is next

### 4.6 Developer reviving old projects

Has an old/broken repo and wants to understand whether it is worth saving.

Needs:

- Project revival brief
- Inferred purpose
- Existing components
- Missing pieces
- Next-step plan
- Optional explainer video showing current state honestly

---

## 5. Core Product Principles

### 5.1 Local-first

RepoGlow should run locally by default.

- No required hosted SaaS.
- No required GitHub OAuth.
- No forced cloud storage.
- Generated files are written locally.
- Users control what gets committed.

### 5.2 Bring your own AI

RepoGlow should support multiple AI backends:

- Codex CLI
- Claude Code
- OpenAI API
- Anthropic API
- Gemini API
- Ollama/local models
- Future adapter interface for other tools

The user should be able to use their own subscription, local model, or API keys.

### 5.3 No overwrites by default

RepoGlow should not overwrite project files without explicit confirmation.

Default output should go to:

```text
.repoglow/
exports/
README.proposed.md
```

The user can later apply selected changes.

### 5.4 Evidence-grounded generation

Every important claim should be backed by repo evidence:

- File path
- Line number when possible
- Config file
- Package dependency
- Script
- Route
- Exported API
- README text
- Test/example
- Runtime output if available

Generated presentations should avoid unsupported claims.

### 5.5 Beautiful by default

The product is not just documentation. It should generate high-quality visual assets:

- Motion graphics
- Architecture diagrams
- Animated flows
- Terminal-style walkthroughs
- Code cards
- Product-style slides
- Social videos
- README hero visuals

### 5.6 Honest fallbacks

If the repo does not run, do not pretend it does.

Fallback to:

- Static architecture explainer
- Conceptual project overview
- Project revival brief
- Setup blocker report
- Confidence-labeled claims

### 5.7 HyperFrames as presentation engine

HyperFrames should be central for video and animated presentations because it enables:

- HTML/CSS/JS authoring
- Agent-friendly editable source
- Local deterministic rendering
- Beautiful motion graphics without running the target project
- Animation of diagrams, code cards, terminal output, file trees, and flow charts

---

## 6. Competitive Landscape and Lessons

### 6.1 RepoClip-style products

RepoClip-like tools generate videos from GitHub repos by:

```text
GitHub URL
→ fetch code
→ filter relevant files
→ AI analyzes code
→ AI creates video script/config
→ generate visuals
→ generate narration
→ render final video
```

They generally avoid requiring the repo to run. This lets them support many repos quickly.

Strengths:

- Fast
- Works on more repos
- Good for promo videos
- Avoids runtime complexity

Weaknesses:

- Can become generic
- May hallucinate
- Visuals might not reflect the actual project
- Often not source-grounded enough

RepoGlow improvement:

- Evidence map
- Architecture diagrams
- Editable HyperFrames source
- Multiple artifact types
- Honest confidence handling

### 6.2 GitDiagram-style products

GitDiagram-like tools turn repos into diagrams by analyzing file trees, README files, and code structure.

Strengths:

- Low friction
- No runtime dependency
- Great for onboarding
- Useful architecture overview

Weaknesses:

- Diagrams can be too high-level
- May reflect folder structure more than true runtime architecture
- Not a presentation/video tool

RepoGlow improvement:

- Use diagrams as part of a richer presentation kit
- Animate diagrams in HyperFrames
- Link diagram nodes to evidence
- Generate multiple diagram types, not just one

### 6.3 DeepWiki-style products

DeepWiki-like products generate interactive repo documentation, architecture diagrams, source-linked pages, and Q&A over a codebase.

Strengths:

- Great for understanding complex repos
- Source-linked explanations
- Structured wiki output
- Handles large codebases better than one-shot summaries

Weaknesses:

- More documentation/onboarding than beautiful presentation
- Not social/video-first

RepoGlow improvement:

- Add visual storytelling and video
- Generate launch/social assets
- Local-first and BYO AI
- Use wiki-like understanding as internal substrate for presentation

### 6.4 ReadmeAI-style products

ReadmeAI-like tools generate README files from repo analysis.

Strengths:

- Open source
- Local-friendly
- Multi-provider support
- Structured README sections

Weaknesses:

- README-centric
- Not visual enough
- Not focused on videos or architecture storytelling

RepoGlow improvement:

- README is one export, not the whole product
- Multi-format output
- Diagrams, videos, decks, launch assets

### 6.5 HyperFrames / Vibe Video-style projects

HyperFrames enables video generation via HTML/CSS/JS. Vibe Video demonstrates multi-agent workflows where one agent explores the repo and another writes/renders HyperFrames compositions.

Strengths:

- Agent-friendly
- Editable source
- Local rendering
- Works without running target project
- Great for motion graphics

Weaknesses:

- Needs strong templates
- AI-generated animation code can fail
- Rendering can be slow

RepoGlow improvement:

- Template-first system
- Lint/render/retry loop
- Specialized video templates by repo type
- Evidence-grounded scene planning

---

## 7. Core User Experience

### 7.1 Basic command

```bash
repoglow ./my-project
```

or:

```bash
repoglow https://github.com/user/repo
```

### 7.2 Interactive flow

RepoGlow should inspect the repo and present an interpretation before generating final assets:

```text
I found this project appears to be:

A Next.js app that uses AI to help users plan calendars.

Evidence:
- package.json includes next, react, openai
- src/app/calendar/page.tsx
- src/lib/openai.ts
- README mentions calendar assistant

Suggested presentation angle:
"AI calendar planning assistant"

Proceed?
[1] Yes
[2] Edit angle
[3] Focus on architecture
[4] Ask me questions first
[5] Generate project revival brief instead
```

### 7.3 One-shot automation

For AI agent workflows and CI-like use:

```bash
repoglow ./project --package full --agent codex --yes
```

### 7.4 Suggested commands

```bash
repoglow analyze ./project
repoglow present ./project
repoglow video ./project
repoglow diagram ./project
repoglow launch-kit ./project
repoglow apply
```

### 7.5 Example advanced command

```bash
repoglow ./project \
  --package architecture \
  --style "Linear dark mode, polished devtool" \
  --audience "technical founders and senior engineers" \
  --agent codex \
  --no-run
```

---

## 8. Presentation Packages

RepoGlow should generate packages. A package is a coordinated set of artifacts based on a repo brief.

### 8.1 Repo Overview Package

Purpose: first impression / social / README hero.

Outputs:

```text
exports/repo-overview.mp4
exports/repo-overview.gif
exports/og-image.png
README.hero.proposed.md
.repoglow/brief.md
.repoglow/evidence-map.json
```

Suggested video scenes:

1. What this project is
2. Problem it solves
3. Core architecture
4. Main user/developer flow
5. Key features/modules
6. How to try it / CTA

### 8.2 Architecture Explainer Package

Purpose: technical explanation.

Outputs:

```text
diagrams/architecture.svg
diagrams/data-flow.svg
diagrams/module-map.svg
docs/architecture.proposed.md
exports/architecture-explainer.mp4
exports/architecture-deck.html
```

Suggested scenes:

1. System boundary
2. Entry points
3. Major modules
4. Data/control flow
5. External dependencies
6. Extension points

### 8.3 Contributor Onboarding Package

Purpose: help new contributors understand a repo.

Outputs:

```text
docs/contributing-overview.proposed.md
exports/contributor-onboarding.html
exports/contributor-onboarding.mp4
diagrams/codebase-map.svg
.repoglow/onboarding-report.md
```

Should include:

- Codebase map
- Key folders
- Setup path
- Testing path
- Common workflows
- Source-linked explanations

### 8.4 Project Revival Package

Purpose: old, broken, or vibe-coded repos.

Outputs:

```text
.repoglow/revival-brief.md
README.revival.proposed.md
exports/project-revival.mp4
diagrams/current-state.svg
.repoglow/blockers.md
```

Should include:

- What the project appears to be
- What exists
- What is missing
- What blocks running it
- Suggested next steps
- Honest confidence labels

### 8.5 Launch Kit Package

Purpose: public launch/share.

Outputs:

```text
exports/x-video.mp4
exports/linkedin-video.mp4
exports/og-image.png
.social/x-thread.md
.social/linkedin-post.md
.social/devpost-description.md
.social/producthunt-description.md
```

Should include:

- Short social-ready video
- Post copy
- Hook/title options
- Project summary
- CTA

### 8.6 Full Package

Purpose: generate everything.

Outputs all major artifacts:

```text
.repoglow/
exports/
diagrams/
docs/*.proposed.md
README.proposed.md
.social/
```

---

## 9. Repo Type Strategies

RepoGlow should select different presentation strategies based on repo type.

### 9.1 Frontend app

Examples: Next.js, Vite, React, Vue, Svelte.

Best artifacts:

- Product explainer video
- UI route map
- Component/architecture diagram
- Screenshots if runnable
- README hero section
- Social launch video

If not runnable:

- Use file/routes/components to generate static storyboard
- Animate route/component relationships
- Show inferred user flow

### 9.2 CLI tool

Best artifacts:

- Terminal walkthrough video
- Command map
- Usage examples
- Animated command → output flow
- README quickstart

If runnable:

- Capture `--help`
- Capture example commands

If not runnable:

- Infer commands from source and package scripts
- Mark unverified commands clearly

### 9.3 Library/package

Best artifacts:

- API explainer video
- Usage card animation
- Input/output examples
- Module dependency diagram
- README usage section

If examples/tests exist:

- Extract examples
- Animate code → result

### 9.4 Backend/API

Best artifacts:

- Request/response lifecycle animation
- API route map
- Service architecture diagram
- Database/external dependency diagram
- curl examples if inferable

### 9.5 AI/agent project

Best artifacts:

- Agent loop animation
- Prompt → tool call → state → result flow
- Model/provider config diagram
- Memory/tooling architecture
- Demo/explainer video

### 9.6 Data/ML project

Best artifacts:

- Pipeline diagram
- Notebook/script map
- Data flow animation
- Train/evaluate/serve explainer
- Metrics visualization if available

### 9.7 Mobile app

Best artifacts:

- Feature storyboard
- Navigation/component map
- State/API flow
- Architecture explainer
- Screenshots if available or runnable

### 9.8 Infrastructure/devops repo

Best artifacts:

- Deployment architecture diagram
- Resource graph
- Environment flow
- CI/CD pipeline animation
- Setup/usage guide

### 9.9 Monorepo

Detect workspaces/packages/apps.

Ask user to choose focus:

```text
Detected monorepo packages:
- apps/web
- apps/api
- packages/ui
- packages/db
- packages/cli

Create presentation for:
[1] Whole repo
[2] apps/web
[3] apps/api
[4] packages/ui
[5] Let AI choose
```

Generate package map and optionally package-specific presentations.

### 9.10 Huge repo

Do not try to summarize everything in one pass.

Approach:

- Build repo map
- Cluster subsystems
- Pick focus
- Generate high-level overview first
- Allow follow-up package-specific artifacts

---

## 10. Presentation Strategy Ladder

RepoGlow should not fail just because it cannot run the project.

### Strategy A: Runtime Demo

Use when project can be safely run.

Assets:

- Screenshots
- Browser recordings
- Terminal output
- Actual command results

Confidence: high.

### Strategy B: Static Architecture Explainer

Use when project cannot run or is not an app.

Assets:

- Architecture diagrams
- File/module cards
- Dependency graph
- Code snippets
- API/CLI examples inferred from source

Confidence: medium-high.

### Strategy C: Conceptual Explainer

Use when repo is incomplete or messy.

Assets:

- What this appears to be
- Feature cards
- Rough architecture
- Setup blockers
- Current state

Confidence: medium/low; use honest wording.

### Strategy D: Project Revival Brief

Use when repo is broken, old, abandoned, or unclear.

Assets:

- Inferred purpose
- Components found
- Missing pieces
- Blockers
- Suggested cleanup path
- Revival video/presentation

Confidence: explicitly labeled.

---

## 11. Evidence Map

Before generating presentation assets, RepoGlow should create an evidence map.

Example:

```json
{
  "claims": [
    {
      "claim": "This is a Next.js app for AI calendar planning.",
      "confidence": 0.86,
      "evidence": [
        "package.json dependencies: next, react",
        "src/app/calendar/page.tsx",
        "src/lib/openai.ts",
        "README line 3"
      ]
    },
    {
      "claim": "It supports Supabase authentication.",
      "confidence": 0.78,
      "evidence": [
        "src/lib/supabase.ts",
        "middleware.ts",
        "NEXT_PUBLIC_SUPABASE_URL in .env.example"
      ]
    }
  ],
  "uncertain_claims": [
    {
      "claim": "Users can share calendars with teammates.",
      "confidence": 0.41,
      "evidence": ["src/components/ShareButton.tsx"],
      "reason": "No route or backend flow confirms sharing behavior."
    }
  ]
}
```

Rules:

- High-confidence claims can be stated directly.
- Medium-confidence claims should be phrased carefully.
- Low-confidence claims should be omitted or marked as uncertain.
- Presentation scenes should link back to evidence.
- Avoid unsupported marketing claims.

---

## 12. AI Backend Requirements

RepoGlow should support an adapter interface.

### 12.1 Codex CLI adapter

Example:

```bash
repoglow ./project --agent codex
```

Use cases:

- User has Codex CLI installed.
- User wants usage billed/handled through their own subscription.
- Good default for agentic local workflows.

### 12.2 Claude Code adapter

```bash
repoglow ./project --agent claude
```

### 12.3 OpenAI API adapter

```bash
repoglow ./project --provider openai --model gpt-5.1
```

### 12.4 Anthropic API adapter

```bash
repoglow ./project --provider anthropic --model claude-sonnet-4.5
```

### 12.5 Gemini API adapter

```bash
repoglow ./project --provider gemini --model gemini-3-pro
```

### 12.6 Ollama/local adapter

```bash
repoglow ./project --provider ollama --model qwen2.5-coder
```

### 12.7 No-AI mode

Optional but useful:

```bash
repoglow analyze ./project --no-ai
```

Should produce baseline analysis:

- Stack detection
- File tree summary
- Missing README sections
- Package scripts
- Dependency badges
- Detected env vars
- Basic diagrams from static heuristics

---

## 13. HyperFrames Requirements

HyperFrames should be the primary video/presentation renderer.

### 13.1 Why HyperFrames

- HTML/CSS/JS source is easy for agents to write and edit.
- It can animate diagrams, cards, code, terminal windows, and flows.
- It works without running the target project.
- It renders locally.
- It produces editable project files.

### 13.2 HyperFrames output structure

```text
.repoglow/hyperframes/repo-overview/
  index.html
  styles.css
  script.js
  assets/
  scene-data.json
  render-config.json
```

### 13.3 Render outputs

```text
exports/repo-overview.mp4
exports/repo-overview.gif
exports/repo-overview.html
```

### 13.4 Video templates

Create templates by repo type:

```text
templates/hyperframes/frontend-product/
templates/hyperframes/cli-terminal/
templates/hyperframes/library-api/
templates/hyperframes/backend-flow/
templates/hyperframes/ai-agent-loop/
templates/hyperframes/ml-pipeline/
templates/hyperframes/mobile-storyboard/
templates/hyperframes/infra-deployment/
templates/hyperframes/project-revival/
templates/hyperframes/oss-onboarding/
```

### 13.5 Scene data contract

Each video should be generated from structured scene data first.

Example:

```json
{
  "title": "AI Calendar Assistant",
  "style": "dark polished devtool",
  "aspect_ratio": "16:9",
  "duration_seconds": 60,
  "scenes": [
    {
      "id": "intro",
      "duration": 8,
      "type": "hero",
      "headline": "AI-powered calendar planning",
      "subheadline": "A Next.js app that turns natural-language scheduling into structured plans.",
      "evidence_ids": ["claim-001", "claim-002"]
    },
    {
      "id": "architecture",
      "duration": 12,
      "type": "architecture-diagram",
      "diagram": "diagrams/architecture.svg",
      "caption": "The app combines a Next.js frontend, Supabase auth, and OpenAI planning logic.",
      "evidence_ids": ["claim-003", "claim-004"]
    }
  ]
}
```

### 13.6 Lint/render/retry loop

Video generation must include:

1. Generate scene JSON.
2. Generate HyperFrames source.
3. Run lint/check.
4. Render preview or MP4.
5. If failure, capture error.
6. Ask agent to repair only the failing part.
7. Retry within budget.

---

## 14. Diagram Requirements

RepoGlow should generate several diagram types.

### 14.1 Architecture diagram

Shows main components and relationships.

### 14.2 Data flow diagram

Shows data movement through app/service.

### 14.3 Control flow / request lifecycle

Useful for backend/API/agent projects.

### 14.4 Module map

Shows packages/folders/modules and dependencies.

### 14.5 User flow

Useful for frontend/mobile apps.

### 14.6 Deployment/infrastructure diagram

Useful for Docker, Terraform, Kubernetes, cloud, CI/CD.

### 14.7 Diagram formats

Support:

- Mermaid source `.mmd`
- SVG export
- PNG export if feasible
- Embeddable HTML
- HyperFrames animation input

Output:

```text
diagrams/architecture.mmd
diagrams/architecture.svg
diagrams/data-flow.mmd
diagrams/data-flow.svg
```

---

## 15. Runtime Capture Requirements

Runtime capture should be optional, not required.

### 15.1 Local folder

For local folder input, user likely trusts the project. Still ask before running install/build/dev unless `--run` or `--yes` is provided.

### 15.2 Remote GitHub URL

For remote URLs, default should be no execution.

Warn clearly:

```text
This will install and run code from a remote repository.
Continue? y/N
```

Support:

```bash
repoglow https://github.com/user/repo --no-run
repoglow https://github.com/user/repo --run
```

### 15.3 Capture types

Frontend:

- Start dev server
- Capture screenshots via Playwright
- Capture route walkthrough if possible

CLI:

- Run `--help`
- Run safe example commands
- Capture terminal output

Backend/API:

- Start server if obvious
- Hit health or root endpoints
- Capture request/response examples

Library:

- Run examples/tests if safe
- Capture output

### 15.4 Failure handling

If runtime fails:

- Do not fail full product.
- Record blocker.
- Switch to static architecture/conceptual presentation.
- Include status in report.

Example:

```text
Runtime capture skipped/f failed:
- pnpm install passed
- pnpm build failed
- Missing env vars: OPENAI_API_KEY, DATABASE_URL

Presentation strategy changed to: static architecture explainer.
```

---

## 16. Output Directory Structure

Suggested default output:

```text
.repoglow/
  brief.md
  project-brief.json
  evidence-map.json
  report.md
  presentation-plan.json
  video-plan.json
  runtime-report.md
  hyperframes/
    repo-overview/
      index.html
      styles.css
      script.js
      assets/
      scene-data.json
      render-config.json
  logs/

exports/
  repo-overview.mp4
  repo-overview.gif
  architecture-explainer.mp4
  presentation.html
  og-image.png

diagrams/
  architecture.mmd
  architecture.svg
  data-flow.mmd
  data-flow.svg
  module-map.mmd
  module-map.svg

docs/
  architecture.proposed.md
  contributing-overview.proposed.md

.social/
  x-thread.md
  linkedin-post.md
  devpost-description.md

README.proposed.md
README.hero.proposed.md
```

---

## 17. CLI Design

### 17.1 Top-level commands

```bash
repoglow analyze <repo>
repoglow present <repo>
repoglow video <repo>
repoglow diagram <repo>
repoglow launch-kit <repo>
repoglow full <repo>
repoglow apply
```

### 17.2 Flags

```bash
--agent codex|claude
--provider openai|anthropic|gemini|ollama
--model <model>
--package overview|architecture|onboarding|revival|launch|full
--style <style prompt>
--audience <audience>
--formats mp4,gif,svg,md,html,png
--run
--no-run
--yes
--interactive
--local-only
--no-ai
--output <dir>
--overwrite
--minimal
--standard
--full
```

### 17.3 Example commands

```bash
repoglow analyze ./project --no-ai
```

```bash
repoglow present ./project --agent codex --package overview
```

```bash
repoglow video ./project --agent codex --style "dark Linear-style devtool"
```

```bash
repoglow full ./project --provider openai --model gpt-5.1 --no-run
```

```bash
repoglow ./project --package full --agent codex --formats mp4,gif,svg,md,html
```

---

## 18. Multi-Agent Architecture

Since this project may be implemented by a team of AI agents, design the system as specialized stages.

```text
Repo Input
  ↓
Repo Cartographer
  ↓
Evidence Indexer
  ↓
Product Storyteller
  ↓
Architecture Diagrammer
  ↓
Presentation Director
  ↓
HyperFrames Animator
  ↓
README/Docs Writer
  ↓
Verifier/Critic
  ↓
Exporter
```

### 18.1 Repo Cartographer

Responsibilities:

- Detect stack
- Detect package manager
- Detect repo type
- Detect monorepo packages
- Find entry points
- Find routes, commands, APIs, examples, tests
- Identify important files
- Create repo map

Outputs:

```text
.repoglow/project-brief.json
.repoglow/repo-map.json
```

### 18.2 Evidence Indexer

Responsibilities:

- Create source-grounded claims
- Assign confidence
- Link claims to files/lines
- Identify uncertain claims
- Flag unsupported marketing claims

Outputs:

```text
.repoglow/evidence-map.json
```

### 18.3 Product Storyteller

Responsibilities:

- Turn evidence into narrative
- Identify audience
- Define problem/solution/aha moment
- Decide framing
- Generate presentation angle options

Outputs:

```text
.repoglow/story-brief.md
```

### 18.4 Architecture Diagrammer

Responsibilities:

- Generate diagrams
- Export Mermaid/SVG
- Create diagrams suitable for animation
- Link diagram nodes to evidence

Outputs:

```text
diagrams/*.mmd
diagrams/*.svg
```

### 18.5 Presentation Director

Responsibilities:

- Choose presentation package
- Choose template
- Create scene plan
- Define timing
- Define captions/narration
- Define visual style
- Select assets

Outputs:

```text
.repoglow/presentation-plan.json
.repoglow/video-plan.json
```

### 18.6 HyperFrames Animator

Responsibilities:

- Generate HyperFrames source
- Implement scenes
- Animate diagrams/cards/code/terminal windows
- Run lint/render/retry loop

Outputs:

```text
.repoglow/hyperframes/<presentation>/
exports/*.mp4
exports/*.gif
exports/*.html
```

### 18.7 README/Docs Writer

Responsibilities:

- Generate README proposed changes
- Generate README hero section
- Generate architecture docs
- Generate contributor onboarding docs
- Generate setup/status docs

Outputs:

```text
README.proposed.md
docs/*.proposed.md
```

### 18.8 Verifier/Critic

Responsibilities:

- Check evidence grounding
- Check claims vs source
- Check diagrams consistency
- Check video scenes vs project
- Check README for fluff
- Check secrets exposure
- Check generated files are safe
- Check output quality

Outputs:

```text
.repoglow/verification-report.md
```

### 18.9 Exporter

Responsibilities:

- Convert diagrams to SVG/PNG
- Render MP4/GIF
- Package HTML deck
- Create ZIP if requested
- Summarize outputs

Outputs:

```text
exports/
```

---

## 19. Safety and Privacy

### 19.1 Privacy messaging

RepoGlow should clearly state:

```text
RepoGlow runs locally. Code is sent only to the AI backend you choose.
Use --provider ollama or --local-only to avoid hosted AI APIs.
```

### 19.2 Secret scanning

Before sending context to an AI backend or generating public assets:

- Scan for `.env` files
- Scan for common secret patterns
- Redact secrets
- Warn user
- Never include secrets in generated assets

### 19.3 Remote repo execution warning

For GitHub URL inputs, do not execute by default.

Warn before running:

```text
This will install and run code from a remote repository. Continue? y/N
```

### 19.4 Generated media safety

Warn if generated assets may expose:

- Internal service names
- Private endpoints
- Secrets
- Proprietary code snippets
- Sensitive architecture details

---

## 20. Handling Edge Cases

### 20.1 Huge repositories

- Build repo map first.
- Cluster subsystems.
- Ask user to select focus.
- Generate one package at a time.

### 20.2 Monorepos

- Detect workspaces.
- Generate workspace map.
- Ask for target package.
- Support whole-repo overview as separate mode.

### 20.3 Broken projects

- Do not fail.
- Generate project revival package.
- Show blockers.
- Use static/conceptual presentation.

### 20.4 Missing README

- Infer from source.
- Ask clarifying questions.
- Generate conservative README/proposal.

### 20.5 Existing good README

- Do not rewrite unnecessarily.
- Generate complementary assets:
  - Diagrams
  - Architecture video
  - Launch kit
  - Contributor onboarding deck

### 20.6 Private repos

- Local folder mode works by default.
- No GitHub OAuth required.
- AI backend choice determines privacy.

### 20.7 Mobile apps

- Do not require simulator.
- Use static storyboard and architecture map.
- Capture screenshots only if easy/safe.

### 20.8 Libraries with no UI

- Animate API usage.
- Show code snippets.
- Show input/output.
- Show module architecture.

### 20.9 Backend-only repos

- Animate request lifecycle.
- Generate route map.
- Show database/external services.

### 20.10 AI/agent repos

- Animate agent loop.
- Show tools, memory, model providers, state, output.

---

## 21. MVP / V1 / V2 / V3 Scope

Although the ambition includes V3, implementation should be layered.

### 21.1 MVP

Goal: prove local repo → beautiful presentation assets without running project.

Must have:

- Local CLI
- Local folder input
- Public GitHub URL input with clone/fetch
- Static repo analysis
- Stack/repo type detection
- Evidence map
- Codex CLI adapter
- OpenAI API adapter
- Architecture Mermaid diagram
- SVG diagram export
- HyperFrames overview video
- README hero snippet
- OG image
- No GitHub OAuth
- No overwrite by default

MVP command:

```bash
repoglow ./my-project --agent codex --package overview
```

MVP outputs:

```text
.repoglow/brief.md
.repoglow/evidence-map.json
.repoglow/presentation-plan.json
diagrams/architecture.svg
exports/repo-overview.mp4
exports/og-image.png
README.hero.proposed.md
```

### 21.2 V1

Goal: robust repo presentation studio.

Add:

- Interactive flow
- More repo type templates
- Claude Code adapter
- Anthropic/Gemini/Ollama adapters
- GIF export
- HTML presentation deck
- Launch kit
- Project revival package
- Contributor onboarding package
- Secret scanning/redaction
- Verifier/critic stage
- Better monorepo handling

### 21.3 V2

Goal: richer media and optional runtime evidence.

Add:

- Optional runtime capture
- Playwright screenshots
- Terminal capture
- API request/response capture
- Better diagram types
- Template customization
- Style presets
- Voiceover/TTS optional
- Captions by default
- Package-specific presentations in monorepos
- Config file `.repoglow.yml`

Example config:

```yaml
project_name: My Tool
audience: developers
presentation_style: dark polished devtool
package: full
video_engine: hyperframes
ai_backend: codex
outputs:
  - mp4
  - gif
  - svg
  - markdown
  - html
runtime:
  mode: no-run
claims:
  minimum_confidence: 0.65
```

### 21.4 V3

Goal: complete repo presentation platform/workflow.

Add:

- Optional GitHub PR integration
- Continuous docs/presentation refresh
- DeepWiki-style repo Q&A
- Interactive source-linked presentation site
- Template marketplace/community templates
- Multi-agent orchestration UI
- Batch mode for many repos
- Before/after repo score
- Repo improvement recommendations
- CI mode
- Shareable local/static site export

V3 command examples:

```bash
repoglow batch ~/Projects --package overview
```

```bash
repoglow pr ./project --include readme,diagrams,video
```

```bash
repoglow site ./project --output public/repoglow
```

---

## 22. Suggested Tech Stack

Implementation language can be decided by the team, but suggested stack:

### CLI/core

- TypeScript/Node.js for ecosystem fit with HyperFrames and web tooling
- Alternative: Python orchestrator with Node subprocess for HyperFrames

### Repo analysis

- Node filesystem APIs
- tree-sitter or language parsers where useful
- package manager detection
- glob filtering
- ignore rules from `.gitignore`

### Diagrams

- Mermaid for source format
- Mermaid CLI or browser rendering to SVG
- Optional custom SVG templates later

### Video

- HyperFrames
- FFmpeg
- GIF conversion from MP4
- Optional TTS later

### Runtime capture

- Playwright for browser screenshots
- Node child processes for commands
- pty/terminal recording for CLI demos

### AI adapters

- Codex CLI subprocess adapter
- Claude Code subprocess adapter
- API adapters for OpenAI/Anthropic/Gemini
- Ollama HTTP adapter

### Config/output

- `.repoglow.yml`
- JSON intermediate artifacts
- Markdown reports

---

## 23. Quality Bar

RepoGlow output should feel like a careful technical editor and motion designer inspected the repo.

It should not feel like generic AI filler.

### 23.1 Content quality

- Clear project explanation
- No unsupported claims
- No meaningless hype
- Audience-aware framing
- Concise but useful
- Source-grounded

### 23.2 Visual quality

- Polished templates
- Good typography
- Clean motion
- Readable diagrams
- Consistent palette
- High contrast
- Captions by default
- No cheesy AI slop

### 23.3 Technical quality

- Reproducible generated artifacts
- Editable source files
- Clear intermediate JSON/Markdown
- Safe default behavior
- Good error messages
- Retriable render pipeline

---

## 24. Acceptance Criteria

### MVP acceptance criteria

Given a local repo with no good README, running:

```bash
repoglow ./repo --agent codex --package overview
```

Should produce:

- `.repoglow/brief.md`
- `.repoglow/evidence-map.json`
- `.repoglow/presentation-plan.json`
- `diagrams/architecture.mmd`
- `diagrams/architecture.svg`
- `exports/repo-overview.mp4`
- `exports/og-image.png`
- `README.hero.proposed.md`

And:

- It should not overwrite existing files.
- It should not require GitHub OAuth.
- It should not require the project to run.
- It should clearly indicate evidence and confidence.
- The video should render successfully via HyperFrames.
- The video should explain the repo using static analysis and diagrams.

### Full V3 acceptance criteria

Given a complex local or public GitHub repo, RepoGlow should be able to generate a full presentation kit:

- Overview video
- Architecture explainer video
- GIF for README
- SVG diagrams
- README proposal
- Architecture docs
- Launch/social copy
- HTML presentation deck
- Evidence map
- Verification report
- Optional runtime screenshots if enabled
- Optional GitHub PR if configured

---

## 25. Non-Goals for Early Versions

Do not prioritize initially:

- Hosted SaaS
- Mandatory GitHub OAuth
- Paid billing
- Cloud storage
- Fully automatic PRs
- Perfect runtime support for every framework
- Photorealistic AI-generated video
- Heavy dependency on running the project

---

## 26. Final Project Description for AI Agents

Build an open-source, local-first CLI called **RepoGlow** that turns a GitHub repository or local codebase into beautiful, source-grounded presentation assets. The tool analyzes repo structure, builds an evidence map of what the project does, generates architecture diagrams and project narratives, and renders editable HyperFrames videos explaining the repo without requiring the project to run. It should support optional runtime capture when possible, but default to static analysis and architecture/storytelling so it works on broken, old, private, or vibe-coded projects.

Outputs should include MP4/GIF videos, SVG diagrams, README hero sections, architecture docs, OG images, social launch copy, and an HTML presentation deck. Users bring their own AI backend via Codex CLI, Claude Code, API keys, or local models. The tool never overwrites files by default and stores generated artifacts in `.repoglow/`, `exports/`, `diagrams/`, `docs/*.proposed.md`, and `.social/`.

The core differentiator is that RepoGlow is not a generic README generator. It is a repo-to-presentation engine:

```text
Repo → Understanding → Evidence → Story → Diagrams → HyperFrames video → Presentation kit
```

HyperFrames should be central to the product because it enables beautiful explanatory videos and animated diagrams even when the target project cannot run.
