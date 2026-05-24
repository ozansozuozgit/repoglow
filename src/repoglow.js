export const OUTPUT_PACKAGES = [
  { value: 'overview', label: 'Repo overview kit', description: 'README hero, architecture summary, and launch-ready one-liner.' },
  { value: 'architecture', label: 'Architecture explainer', description: 'Evidence-linked system map and narrated technical walkthrough.' },
  { value: 'video', label: 'Remotion video kit', description: 'Storyboard JSON plus a deterministic React video template.' },
  { value: 'launch', label: 'Launch kit', description: 'README assets, social copy, OG-card direction, and demo storyboard.' },
  { value: 'full', label: 'Full presentation pack', description: 'README draft, evidence ledger, diagram, storyboard, Codex brief, and Remotion command.' },
];

export const AI_BACKENDS = [
  { value: 'codex', label: 'Codex CLI', note: 'Local dry-run bridge using the user\'s Codex subscription/session.' },
  { value: 'claude', label: 'Claude Code', note: 'Optional repo reasoning through Claude Code CLI.' },
  { value: 'openrouter', label: 'OpenRouter', note: 'Hosted model routing when API keys are preferred.' },
  { value: 'local', label: 'Local/Ollama', note: 'Offline-friendly mode for private or low-risk drafting.' },
];

export const DESIGN_STANCE = {
  name: 'Simple wizard, playful editorial',
  why: 'The user should know where to start in five seconds: pick repo, review proof, export kit.',
  avoids: ['dense dark dashboard', 'metric wall', 'fake video magic', 'hidden AI execution'],
};

export function normalizeIncludedFiles(includedFiles = []) {
  return includedFiles
    .map((item) => {
      if (typeof item === 'string') return { path: item, kind: 'selected file', signal: 'Explicitly selected by the user', confidence: 0.82 };
      return {
        path: item?.path || item?.name || '',
        kind: item?.kind || item?.type || 'selected file',
        signal: item?.signal || 'Explicitly selected by the user',
        confidence: typeof item?.confidence === 'number' ? item.confidence : 0.82,
        size: item?.size,
      };
    })
    .filter((item) => item.path)
    .slice(0, 24);
}

export const CODEX_BRIDGE = {
  status: 'Dry-run bridge ready',
  npmDoctor: 'npm run repoglow:doctor',
  npmDryRun: 'npm run repoglow:codex:dry -- --repo ./project --package overview',
  contract: [
    'Runs locally and never requires GitHub OAuth for the baseline.',
    'Prints the exact Codex prompt before execution.',
    'Requires --execute before spawning Codex.',
    'Keeps runtime capture off unless --run is explicitly provided.',
  ],
  guardrails: [
    'Dry-run is default so project context is not sent accidentally.',
    'Every meaningful claim must cite a source path or carry uncertainty.',
    'Generated files go under .repoglow/ before touching the user project.',
  ],
};

export const DEFAULT_STORYBOARD = {
  title: 'RepoGlow launch kit',
  subtitle: 'Turn a repo into a human product story, with evidence kept behind the scenes.',
  durationSeconds: 30,
  cta: 'Show the moment, then show the proof.',
  demoActions: ['Name the user moment', 'Show the first useful outcome', 'Give one clear next step'],
  scenes: [
    {
      id: 'problem',
      title: 'The moment it solves',
      seconds: 7,
      visual: 'Someone opens a repo and wants to know what it is, why it matters, and what to try first.',
      proof: 'Source files and docs stay in the evidence layer.',
      confidence: 'High',
    },
    {
      id: 'product',
      title: 'The simple promise',
      seconds: 8,
      visual: 'RepoGlow turns scattered repo evidence into a clean README, launch copy, diagram, and video brief.',
      proof: 'Generated assets are proposed under .repoglow/.',
      confidence: 'High',
    },
    {
      id: 'loop',
      title: 'The useful loop',
      seconds: 9,
      visual: 'Understand the promise → see the workflow → check the proof → take the next step',
      proof: 'Public copy stays human; evidence files carry citations.',
      confidence: 'Medium',
    },
    {
      id: 'cta',
      title: 'Show the moment, then show the proof.',
      seconds: 6,
      visual: 'Not a tech-stack tour. Not a pile of source terms. A product story people can follow.',
      proof: 'No source repo is modified by default.',
      confidence: 'High',
    },
  ],
};

const SAMPLE_FILES = [
  { path: 'package.json', kind: 'manifest', signal: 'Vite, React, CLI scripts, local-first prototype', confidence: 0.95 },
  { path: 'src/main.jsx', kind: 'app shell', signal: 'Guided three-step RepoGlow experience', confidence: 0.92 },
  { path: 'src/repoglow.js', kind: 'data model', signal: 'Deterministic app, CLI, Codex, and Remotion contracts', confidence: 0.9 },
  { path: 'scripts/repoglow-cli.mjs', kind: 'CLI bridge', signal: 'Doctor, analyze, export, and Codex dry-run commands', confidence: 0.82 },
  { path: 'src/remotion/RepoGlowLaunch.jsx', kind: 'video renderer', signal: 'Storyboard JSON rendered through deterministic Remotion composition', confidence: 0.78 },
];

const STEPS = [
  {
    id: 'source',
    number: '1',
    title: 'Choose source',
    short: 'Paste a local path or GitHub URL.',
    body: 'RepoGlow starts with the whole repo folder. It scans files and metadata without running the project.',
  },
  {
    id: 'proof',
    number: '2',
    title: 'Review evidence',
    short: 'Check claims, sources, and confidence.',
    body: 'Claims are source-linked, confidence-labeled, and explicit about missing evidence before export.',
  },
  {
    id: 'export',
    number: '3',
    title: 'Export kit',
    short: 'Write proposed assets under .repoglow/.',
    body: 'README draft, architecture diagram, storyboard JSON, Codex brief, and Remotion render command stay local.',
  },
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

export function buildCodexRun({ repoPath, outputPackage = 'overview', allowRuntime = false, style = 'simple friendly launch kit, source-grounded, no dashboard slop', includedFiles = [] }) {
  const target = repoPath?.trim() || './project';
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const modeFlag = allowRuntime ? '--run' : '--no-run';
  const includeFlags = selectedFiles.map((file) => ` --include ${JSON.stringify(file.path)}`).join('');
  const cliCommand = `node scripts/repoglow-cli.mjs codex ${JSON.stringify(target)} --agent codex --package ${outputPackage} ${modeFlag}${includeFlags}`;
  const fileScope = selectedFiles.length
    ? [`Advanced focus files to prioritize inside the repo:`, ...selectedFiles.map((file) => `- ${file.path}`)]
    : ['No advanced focus files were selected. Use the whole repo folder as the source and infer the important files.'];
  const prompt = [
    `Analyze ${target} as a local RepoGlow presentation job.`,
    `Package: ${outputPackage}.`,
    `Mode: ${allowRuntime ? 'runtime capture is allowed if safe' : 'do not execute the target project'}.`,
    `Design stance: ${style}.`,
    ...fileScope,
    'Return evidence-grounded JSON plus proposed README, diagram, storyboard, and launch copy.',
    'Public-facing README and launch copy must read like polished product copy: no inline [source: ...] brackets, no citation clutter, no generic AI brochure tone.',
    'Put citations, confidence, and uncertainty in evidence.json / analysis.json. The public copy can have a short "What this is based on" section, but it should not cite every sentence.',
    'Storyboard JSON must match the Remotion schema: { title, subtitle, durationSeconds, scenes: [{ id, title, seconds, visual, proof, confidence }] }. Do not use headline/claimSources-only scene objects.',
    'Every meaningful claim must be backed in the evidence files by a source path or carry an uncertainty label.',
    'Write only proposed assets under .repoglow/ unless explicitly told otherwise.',
  ].join('\n');

  return {
    target,
    mode: allowRuntime ? 'Runtime capture allowed' : 'Static-first / no runtime',
    command: `codex exec --full-auto ${JSON.stringify(prompt)}`,
    cliCommand,
    prompt,
  };
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

export function buildRemotionRenderCommand({ rendererRoot = '.', outputDir = '.repoglow', outputFile, propsFile, composition = 'RepoGlowLaunch', frame = 45 } = {}) {
  const out = outputFile ?? `${outputDir}/remotion-preview.png`;
  const prefix = rendererRoot && rendererRoot !== '.' ? `cd ${shellQuote(rendererRoot)} && ` : '';
  const props = propsFile ? ` --props=${shellQuote(propsFile)}` : '';
  return `${prefix}PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx remotion still src/remotion/index.jsx ${composition} ${shellQuote(out)} --frame=${frame} --overwrite${props}`;
}

export function buildExportManifest({ repoPath, outputPackage, aiBackend, allowRuntime, includedFiles = [] }) {
  const target = repoPath?.trim() || './project';
  const pkg = OUTPUT_PACKAGES.find((item) => item.value === outputPackage) ?? OUTPUT_PACKAGES[0];
  const backend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS[0];
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  return {
    version: 1,
    generatedBy: 'RepoGlow prototype',
    target,
    package: pkg.value,
    backend: backend.value,
    runtimeAllowed: Boolean(allowRuntime),
    includedFiles: selectedFiles.map((file) => file.path),
    files: [
      '.repoglow/analysis.json',
      '.repoglow/evidence.json',
      '.repoglow/understand-evidence.json',
      '.repoglow/README.proposed.md',
      '.repoglow/launch-copy.md',
      '.repoglow/diagram.mmd',
      '.repoglow/storyboard.json',
      '.repoglow/remotion-props.json',
      '.repoglow/remotion-render-command.txt',
      '.repoglow/remotion-render-frames-command.txt',
      '.repoglow/remotion-render-video-command.txt',
      '.repoglow/VIEW_RESULTS.md',
      '.repoglow/open-results.sh',
    ],
  };
}

export function analyzeRepoGlowProject({ repoPath, outputPackage, aiBackend, allowRuntime, includedFiles = [] }) {
  const normalizedPath = repoPath?.trim() || '/Users/ozansozuoz/programming-files/repoglow';
  const selectedPackage = OUTPUT_PACKAGES.find((item) => item.value === outputPackage) ?? OUTPUT_PACKAGES[0];
  const selectedBackend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS[0];
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const codexRun = buildCodexRun({ repoPath: normalizedPath, outputPackage: selectedPackage.value, allowRuntime, includedFiles: selectedFiles });
  const evidence = [
    {
      id: 'ev-001',
      claim: 'RepoGlow should start as a three-step local workflow, not a dense dashboard.',
      confidence: 0.96,
      source: 'sketches/README.md, src/main.jsx',
      detail: 'The current direction is choose source, review proof, export kit.',
    },
    {
      id: 'ev-002',
      claim: 'Codex CLI is an optional local backend with dry-run-first safety.',
      confidence: 0.9,
      source: 'scripts/repoglow-cli.mjs, src/repoglow.js',
      detail: 'The bridge prints commands and requires --execute before spawning Codex.',
    },
    {
      id: 'ev-003',
      claim: 'Remotion is a concrete renderer for storyboard output, not a fake video promise.',
      confidence: 0.86,
      source: 'src/remotion/Root.jsx, src/remotion/RepoGlowLaunch.jsx',
      detail: 'Storyboard data is rendered by a deterministic React composition.',
    },
    {
      id: 'ev-004',
      claim: 'The browser preview remains deterministic and does not scan arbitrary local folders by itself.',
      confidence: 0.78,
      source: 'src/main.jsx, README.md',
      detail: 'Real filesystem access belongs in the CLI/local bridge, not the browser sandbox.',
    },
    {
      id: 'ev-005',
      claim: 'Full AST-level repo scanning is still a next-stage feature.',
      confidence: 0.7,
      source: 'scripts/repoglow-cli.mjs, README.md',
      detail: 'The CLI inspects top-level files and writes proposed artifacts, but deeper evidence extraction remains future work.',
    },
    ...(selectedFiles.length ? [{
      id: 'ev-006',
      claim: `${selectedFiles.length} advanced focus file${selectedFiles.length === 1 ? '' : 's'} will be prioritized in the kit.` ,
      confidence: 0.82,
      source: selectedFiles.slice(0, 3).map((file) => file.path).join(', '),
      detail: 'Focus files are optional hints. The selected folder remains the main repo source.',
    }] : []),
  ];

  return {
    design: DESIGN_STANCE,
    repo: {
      name: normalizedPath.split('/').filter(Boolean).at(-1) || 'local-repo',
      path: normalizedPath,
      mode: normalizedPath.startsWith('http') ? 'GitHub URL' : 'Local path',
      status: allowRuntime ? 'Runtime optional' : 'Static-first',
      package: selectedPackage,
      backend: selectedBackend,
      score: 86,
      summary: `RepoGlow turns the selected repo folder into an honest launch kit: proof, architecture, README draft, storyboard JSON, optional Codex prompt, and Remotion preview.${selectedFiles.length ? ` ${selectedFiles.length} advanced focus file${selectedFiles.length === 1 ? '' : 's'} selected for priority evidence.` : ''}`,
    },
    steps: STEPS,
    files: [...selectedFiles, ...SAMPLE_FILES],
    evidence,
    confidence: confidenceStats(evidence),
    codex: {
      ...CODEX_BRIDGE,
      run: codexRun,
    },
    remotion: {
      status: 'Template ready',
      compositionId: 'RepoGlowLaunch',
      width: 1920,
      height: 1080,
      fps: 30,
      durationInFrames: DEFAULT_STORYBOARD.durationSeconds * 30,
      renderCommand: buildRemotionRenderCommand(),
      storyboard: DEFAULT_STORYBOARD,
    },
    artifacts: [
      { id: 'readme', title: 'README.proposed.md', plain: 'A source-backed opening section and demo guide.', state: 'Draft export' },
      { id: 'diagram', title: 'diagram.mmd', plain: 'Simple architecture map grounded in files and scripts.', state: 'Draft export' },
      { id: 'storyboard', title: 'storyboard.json', plain: 'Scene list that can feed Remotion templates.', state: 'Ready for renderer' },
      { id: 'remotion', title: 'remotion-preview.png', plain: 'One-frame preview or full MP4 via Remotion.', state: 'Template added' },
      { id: 'codex', title: 'codex-brief.txt', plain: 'Dry-run local prompt for richer evidence writing.', state: 'Optional' },
    ],
    architecture: [
      { label: 'Intake', value: 'Local path, GitHub URL, or archive', evidence: 'UI + CLI args' },
      { label: 'Analyzer', value: 'Static file metadata, manifests, docs, scripts', evidence: 'No runtime by default' },
      { label: 'Evidence ledger', value: 'Claims with source paths and confidence', evidence: 'Trust layer' },
      { label: 'Export writers', value: 'Proposed assets under .repoglow/', evidence: 'Local-first' },
      { label: 'Render lane', value: 'Storyboard JSON becomes Remotion composition', evidence: 'React video template' },
    ],
    exportManifest: buildExportManifest({ repoPath: normalizedPath, outputPackage, aiBackend, allowRuntime, includedFiles: selectedFiles }),
    honesty: [
      'The repo folder is the main input; advanced focus files are optional.',
      'Codex is dry-run-first and requires explicit --execute.',
      'Remotion renders from storyboard data; RepoGlow does not claim AI-generated video magic.',
      'Runtime capture is optional and off by default.',
    ],
    nextActions: [
      'Expand CLI scanning from top-level metadata to file-by-file evidence extraction.',
      'Add an asset editor screen for generated README, diagram, and storyboard drafts.',
      'Render a full MP4 from the Remotion template after the storyboard contract stabilizes.',
    ],
  };
}
