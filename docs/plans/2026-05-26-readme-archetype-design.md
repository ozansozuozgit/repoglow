# README Archetype Design

RepoGlow should generate a README that fits the project, not a fixed template.

## Direction

- Detect the README archetype from package metadata, existing README text, source files, support files, and repo shape.
- Preserve useful existing README sections when they carry project-specific value.
- Add only evidence-backed support sections: requirements, configuration, docs, contributing, security, license, examples, Docker, and checks.
- Keep generated visuals as support for app, CLI, library, and agent-tool repos, but do not make visuals the main content for list or curriculum repos.

## Archetypes

- App or platform
- CLI tool
- Library or toolkit
- Agent plugin or skill pack
- Course or curriculum
- Resource list
- General project

## Quality Gates

The README quality report should catch broken local images, framework-first value propositions, missing first-use paths, missing support sections when evidence exists, and ungrounded product surfaces.
