export const OUTPUT_PACKAGES = [
  { value: 'overview', label: 'Repo overview kit', description: 'README hero, architecture summary, and launch-ready one-liner.' },
  { value: 'architecture', label: 'Architecture explainer', description: 'Evidence-linked system map and narrated technical walkthrough.' },
  { value: 'revival', label: 'Project revival kit', description: 'Honest state report for old, vibe-coded, or partially broken repos.' },
  { value: 'launch', label: 'Launch kit', description: 'README assets, social copy, OG-card direction, and demo storyboard.' },
  { value: 'full', label: 'Full presentation pack', description: 'Everything: docs, diagram, storyboard, launch copy, and verification notes.' },
];

export const AI_BACKENDS = [
  { value: 'codex', label: 'Codex CLI', note: 'Local subprocess bridge using the user\'s Codex subscription/session.' },
  { value: 'claude', label: 'Claude Code', note: 'Repo reasoning and implementation through Claude Code CLI.' },
  { value: 'openrouter', label: 'OpenRouter', note: 'Hosted model routing when API keys are preferred.' },
  { value: 'local', label: 'Local/Ollama', note: 'Offline-friendly mode for private or low-risk drafting.' },
];

export const CODEX_BRIDGE = {
  status: 'Connector scaffold ready',
  npmDoctor: 'npm run repoglow:doctor',
  npmDryRun: 'npm run repoglow:codex:dry -- --repo ./project --package overview',
  directCommand: 'codex exec --full-auto "Create an evidence-grounded RepoGlow presentation JSON for ./project"',
  contract: [
    'Runs locally and never requires GitHub OAuth for the baseline.',
    'Sends only the repo context selected by the local CLI prompt.',
    'Writes generated artifacts under .repoglow/ or the chosen output directory.',
    'Keeps runtime capture off unless --run is explicitly provided.',
  ],
  guardrails: [
    'Dry-run is the default: the connector prints the exact Codex command before executing.',
    'The prompt asks Codex for evidence-backed JSON, not ungrounded marketing copy.',
    'Every claim needs a source path or a confidence label.',
    'Failures report missing codex binary, auth/session issues, and non-zero exit codes separately.',
  ],
};

const SAMPLE_FILES = [
  { path: 'package.json', kind: 'manifest', signal: 'Vite, React, local frontend prototype', confidence: 0.95 },
  { path: 'src/main.jsx', kind: 'entry', signal: 'Interactive single-page product cockpit', confidence: 0.92 },
  { path: 'src/repoglow.js', kind: 'model', signal: 'Deterministic data contract for future CLI output', confidence: 0.9 },
  { path: 'scripts/repoglow-cli.mjs', kind: 'CLI bridge', signal: 'Local Codex connector and static analyzer scaffold', confidence: 0.78 },
  { path: 'repoglow-product-spec.md', kind: 'spec', signal: 'North-star local-first presentation studio', confidence: 0.98 },
];

const PIPELINE = [
  { id: 'intake', title: 'Intake', status: 'ready', detail: 'Accept a local path or GitHub URL without forcing cloud auth.', output: 'Repo target + package intent' },
  { id: 'cartography', title: 'Cartography', status: 'ready', detail: 'Detect manifests, routes, entrypoints, docs, scripts, and likely architecture seams.', output: 'Source map' },
  { id: 'evidence', title: 'Evidence index', status: 'ready', detail: 'Bind every product claim to files, config, scripts, or explicit uncertainty.', output: 'Claim ledger' },
  { id: 'codex', title: 'Codex bridge', status: 'connected', detail: 'Prepare a safe local Codex CLI prompt with dry-run, --no-run, and source-grounding guardrails.', output: 'Agent prompt' },
  { id: 'story', title: 'Story director', status: 'demo', detail: 'Turn the evidence ledger into an architecture narrative, README hero, and storyboard.', output: 'Presentation plan' },
  { id: 'export', title: 'Export kit', status: 'demo', detail: 'Write proposed assets locally before anything touches the user project.', output: '.repoglow artifacts' },
];

export function confidenceLabel(value) {
  if (value >= 0.85) return 'High';
  if (value >= 0.65) return 'Medium';
  return 'Uncertain';
}

export function confidenceClass(value) {
  if (value >= 0.85) return 'high';
  if (value >= 0.65) return 'medium';
  return 'low';
}

export function confidenceStats(evidence) {
  const buckets = { high: 0, medium: 0, low: 0 };
  evidence.forEach((item) => {
    buckets[confidenceClass(item.confidence)] += 1;
  });
  return {
    ...buckets,
    total: evidence.length,
    grounded: evidence.filter((item) => item.source && item.source !== 'inference').length,
  };
}

export function buildCodexRun({ repoPath, outputPackage = 'overview', allowRuntime = false, style = 'dark Linear-style devtool, honest and source-grounded' }) {
  const target = repoPath?.trim() || './project';
  const modeFlag = allowRuntime ? '--run' : '--no-run';
  const command = `codex exec --full-auto "Build a RepoGlow ${outputPackage} presentation package for ${target}. Use ${modeFlag}. Style: ${style}. Return evidence-grounded JSON plus proposed README/diagram/storyboard artifacts. Do not overwrite project files."`;
  const cliCommand = `node scripts/repoglow-cli.mjs present ${JSON.stringify(target)} --agent codex --package ${outputPackage} ${modeFlag}`;
  return {
    target,
    mode: allowRuntime ? 'Runtime capture allowed' : 'Static-first / no runtime',
    command,
    cliCommand,
    prompt: [
      `Analyze ${target} as a local RepoGlow source-grounded presentation job.`,
      `Package: ${outputPackage}.`,
      `Mode: ${allowRuntime ? 'runtime capture is allowed if safe' : 'do not execute the target project'}.`,
      'Return JSON with repo, files, evidence, architecture, scenes, launchKit, honesty, risks, and nextActions.',
      'Every meaningful claim must cite a source path or carry an uncertainty label.',
      'Write only proposed assets under .repoglow/ unless explicitly told otherwise.',
    ].join('\n'),
  };
}

export function analyzeRepoGlowProject({ repoPath, outputPackage, aiBackend, allowRuntime }) {
  const normalizedPath = repoPath?.trim() || '/Users/ozansozuoz/programming-files/repoglow';
  const selectedPackage = OUTPUT_PACKAGES.find((item) => item.value === outputPackage) ?? OUTPUT_PACKAGES[0];
  const selectedBackend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS[0];
  const codexRun = buildCodexRun({ repoPath: normalizedPath, outputPackage: selectedPackage.value, allowRuntime });
  const evidence = [
    {
      id: 'ev-001',
      claim: 'RepoGlow should produce useful presentations even when a target project cannot run.',
      confidence: 0.96,
      source: 'repoglow-product-spec.md',
      detail: 'The spec prioritizes static analysis, architecture inference, diagrams, and storytelling before runtime capture.',
    },
    {
      id: 'ev-002',
      claim: 'Codex CLI is a first-class local AI backend, not a vague dropdown option.',
      confidence: 0.88,
      source: 'repoglow-product-spec.md, scripts/repoglow-cli.mjs',
      detail: 'The product spec calls for a Codex adapter, and the prototype now exposes dry-run/doctor commands and prompt contract details.',
    },
    {
      id: 'ev-003',
      claim: 'The current frontend is a real preview cockpit, but still uses deterministic sample analysis.',
      confidence: 0.91,
      source: 'src/main.jsx, src/repoglow.js',
      detail: 'The UI is interactive and testable while explicitly labeling sample data and future analyzer/rendering work.',
    },
    {
      id: 'ev-004',
      claim: 'HyperFrames-style video should be storyboarded before claiming MP4 rendering is available.',
      confidence: 0.82,
      source: 'repoglow-product-spec.md',
      detail: 'The product spec makes video central, but this prototype honestly shows scene planning rather than fake rendering.',
    },
    {
      id: 'ev-005',
      claim: 'Real repo scanning is partly scaffolded, but full analyzer, renderers, and AI adapters are not production-complete yet.',
      confidence: 0.72,
      source: 'scripts/repoglow-cli.mjs, current codebase',
      detail: 'Doctor/dry-run/static output exist as the bridge layer; deeper AST analysis and actual artifact rendering remain next-stage work.',
    },
  ];

  return {
    repo: {
      name: normalizedPath.split('/').filter(Boolean).at(-1) || 'local-repo',
      path: normalizedPath,
      mode: normalizedPath.startsWith('http') ? 'GitHub URL' : 'Local path',
      status: allowRuntime ? 'Runtime optional' : 'Static-first',
      package: selectedPackage,
      backend: selectedBackend,
      score: 86,
      summary:
        'RepoGlow is a local-first presentation studio that turns messy repositories into source-grounded diagrams, storyboards, README assets, and launch materials without hiding uncertainty.',
    },
    files: SAMPLE_FILES,
    pipeline: PIPELINE,
    evidence,
    confidence: confidenceStats(evidence),
    codex: {
      ...CODEX_BRIDGE,
      run: codexRun,
    },
    architecture: [
      { label: 'Repo intake', value: 'Path, GitHub URL, or archive enters local workspace', evidence: 'CLI flags + frontend input' },
      { label: 'Static analyzer', value: 'Manifests, docs, routes, components, scripts, env hints', evidence: 'No runtime required' },
      { label: 'Evidence index', value: 'Claims with confidence, source paths, and missing-proof warnings', evidence: 'Trust layer' },
      { label: 'Codex adapter', value: 'Optional local agent prompt builds richer narratives from selected context', evidence: 'Dry-run command + guardrails' },
      { label: 'Presentation director', value: 'README hero, diagrams, storyboard, launch copy', evidence: 'Package selection' },
      { label: 'Safe export', value: '.repoglow/ proposed assets before overwrite/apply', evidence: 'Local-first principle' },
    ],
    scenes: [
      { id: 'scene-1', title: 'Cold open: the repo glow-up', duration: '0:00–0:07', visual: 'Dark repo tree blooms into labeled evidence cards', proof: 'README + package manifest' },
      { id: 'scene-2', title: 'What the project actually is', duration: '0:07–0:19', visual: 'One-sentence summary with source chips beneath each claim', proof: 'Docs, entrypoints, user-facing strings' },
      { id: 'scene-3', title: 'How it works', duration: '0:19–0:38', visual: 'Architecture layers connect from intake to export', proof: 'Imports, config files, scripts, service boundaries' },
      { id: 'scene-4', title: 'Confidence and gaps', duration: '0:38–0:49', visual: 'High/medium/uncertain claims stay visible instead of being hidden', proof: 'Evidence ledger' },
      { id: 'scene-5', title: 'Launch package', duration: '0:49–1:05', visual: 'README hero, diagram, storyboard, and social copy cards fan out', proof: 'Export manifest' },
    ],
    launchKit: [
      { title: 'README hero', body: 'A proposed opening section with install, quick demo, and honest limitation notes.', state: 'Draftable now' },
      { title: 'Architecture diagram', body: 'SVG/Mermaid-ready system map grounded in manifests, imports, and detected boundaries.', state: 'Storyboarded' },
      { title: 'Codex run brief', body: 'Copyable local prompt/command that asks Codex for evidence JSON and proposed artifacts.', state: 'Connected scaffold' },
      { title: 'HyperFrames storyboard', body: 'Editable 60-second scene list that can later render to MP4/GIF.', state: 'Mock storyboard' },
      { title: 'Launch copy', body: 'Short X/HN/Product Hunt snippets that avoid unsupported claims.', state: 'Ready as draft' },
    ],
    risks: [
      'Full AST/static analyzer is scaffolded, not production complete.',
      'Codex execution depends on the user\'s local Codex login/session.',
      'HyperFrames rendering is still storyboard-only in this prototype.',
      'Browser UI cannot directly spawn local Codex without an app/CLI bridge process.',
    ],
    nextActions: [
      'Expand scripts/repoglow-cli.mjs into a package bin with real file-tree and evidence extraction.',
      'Add a small local server or desktop shell if the browser cockpit should launch Codex directly.',
      'Implement .repoglow export writers for README.proposed.md, diagram.mmd/svg, and storyboard JSON.',
      'Add fixture repos to test confidence scoring and missing-proof behavior.',
    ],
    honesty: [
      'This preview remains deterministic in-browser: no repository scanning, AI calls, or HyperFrames rendering happen from the React app itself.',
      'The local CLI bridge now has doctor/dry-run/analyze commands so Codex wiring can be tested outside the browser sandbox.',
      'Claims are confidence-labeled and source-linked; uncertain gaps remain visible.',
      'Runtime capture is optional and off by default; static analysis is the baseline path.',
    ],
  };
}
