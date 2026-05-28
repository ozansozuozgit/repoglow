export const OUTPUT_PACKAGES = [
  { value: 'standard', label: 'Standard README glow-up', description: 'A polished README preview with intro and screen-tour assets.' },
  { value: 'visual', label: 'Visual polish only', description: 'Keep the README mostly intact and add GitHub-safe product visuals.' },
  { value: 'minimal', label: 'Minimal README starter', description: 'A clean starter README for empty, weak, or unclear projects.' },
];

const PACKAGE_ALIASES = {
  overview: 'standard',
  launch: 'standard',
  full: 'standard',
  architecture: 'visual',
  video: 'visual',
};

export function resolveOutputPackage(value = 'standard') {
  const normalized = PACKAGE_ALIASES[value] ?? value;
  return OUTPUT_PACKAGES.find((item) => item.value === normalized) ?? OUTPUT_PACKAGES[0];
}

export const AI_BACKENDS = [
  { value: 'codex', label: 'Codex CLI', implemented: true, note: 'Optional local rewrite pass after the README preview exists.' },
  { value: 'cursor', label: 'Cursor CLI', implemented: true, note: 'Optional local rewrite pass after the README preview exists.' },
  { value: 'claude', label: 'Claude Code', implemented: false, note: 'Roadmap adapter. README export still works without it.' },
  { value: 'openrouter', label: 'OpenRouter', implemented: false, note: 'Roadmap adapter for hosted model routing.' },
  { value: 'local', label: 'Local/Ollama', implemented: false, note: 'Roadmap adapter for offline-friendly drafting.' },
];

export const DESIGN_STANCE = {
  name: 'README glow-up, GitHub-safe, low hassle',
  why: 'The user should get one obvious result: a README preview that makes the repo easier to scan and want to try.',
  avoids: ['presentation package sprawl', 'visible evidence cockpit', 'render-engine choices', 'hidden AI execution'],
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

function assetSlug(value) {
  return String(value ?? '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 56) || 'project';
}

export const CODEX_BRIDGE = {
  status: 'Optional rewrite bridge ready',
  npmDoctor: 'npm run repoglow:doctor',
  npmDryRun: 'npm run repoglow:codex:dry -- --repo ./project --mode standard --no-run',
  contract: [
    'Export works without any AI agent.',
    'The visible result is README.proposed.md plus repoglow-assets/.',
    'Agent execution is dry-run-first and requires --execute --yes.',
    'Cache/evidence/debug files stay under .repoglow/cache/.',
  ],
  guardrails: [
    'Dry-run is default so project context is not sent accidentally.',
    'Public README copy should stay human and citation-light.',
    'Evidence and uncertainty stay in cache files unless the user asks to inspect them.',
  ],
};

export const DEFAULT_STORYBOARD = {
  title: 'RepoGlow README preview',
  subtitle: 'A GitHub-safe README glow-up with evidence kept behind the scenes.',
  durationSeconds: 18,
  cta: 'Preview the README, then apply only if it looks right.',
  demoActions: ['Confirm what the repo is', 'Preview the README', 'Apply when ready'],
  scenes: [
    {
      id: 'identity',
      title: 'Confirm the project',
      seconds: 5,
      visual: 'RepoGlow starts by identifying the repo type, purpose, and first useful path.',
      proof: 'Evidence stays in .repoglow/cache/.',
      confidence: 'High',
    },
    {
      id: 'readme',
      title: 'Generate one README result',
      seconds: 7,
      visual: 'The output is a readable README preview with an intro demo and screen tour generated from repo signals.',
      proof: 'Visible files are README.proposed.md and repoglow-assets/.',
      confidence: 'High',
    },
    {
      id: 'apply',
      title: 'Keep control',
      seconds: 6,
      visual: 'Nothing overwrites the real README until the user chooses to apply it.',
      proof: 'Generated files are proposed by default.',
      confidence: 'High',
    },
  ],
};

const SAMPLE_FILES = [
  { path: 'package.json', kind: 'manifest', signal: 'Project metadata and scripts', confidence: 0.9 },
  { path: 'README.md', kind: 'documentation', signal: 'Existing README copy to improve or preserve', confidence: 0.86 },
  { path: 'src/main.jsx', kind: 'source', signal: 'App entrypoint signal for README framing', confidence: 0.82 },
  { path: 'scripts/repoglow-cli.mjs', kind: 'source', signal: 'CLI/export behavior', confidence: 0.78 },
];

const STEPS = [
  {
    id: 'source',
    number: '1',
    title: 'Choose repo',
    short: 'Paste a local folder path.',
    body: 'RepoGlow scans the repo without running it by default.',
  },
  {
    id: 'proof',
    number: '2',
    title: 'Confirm fit',
    short: 'Check what RepoGlow thinks this is.',
    body: 'Review the detected project identity, useful files, and any uncertainty before generating copy.',
  },
  {
    id: 'export',
    number: '3',
    title: 'Preview README',
    short: 'Write one proposed README result.',
    body: 'The visible result is README.proposed.md plus repoglow-assets/. Internals stay hidden in .repoglow/cache/.',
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

export function buildCodexRun({ repoPath, outputPackage = 'standard', allowRuntime = false, style = 'GitHub-safe README glow-up, one visible result, no asset sprawl', includedFiles = [], visibleFiles = [] }) {
  const target = repoPath?.trim() || './project';
  const selectedPackage = resolveOutputPackage(outputPackage);
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const assetList = visibleFiles.length
    ? visibleFiles.join(', ')
    : 'README.proposed.md and project-specific SVGs under repoglow-assets/';
  const modeFlag = allowRuntime ? '--run' : '--no-run';
  const includeFlags = selectedFiles.map((file) => ` --include ${JSON.stringify(file.path)}`).join('');
  const cliCommand = `node scripts/repoglow-cli.mjs codex ${JSON.stringify(target)} --agent codex --mode ${selectedPackage.value} ${modeFlag}${includeFlags}`;
  const fileScope = selectedFiles.length
    ? [`Advanced focus files to prioritize inside the repo:`, ...selectedFiles.map((file) => `- ${file.path}`)]
    : ['No advanced focus files were selected. Use the whole repo folder as the source and infer the important files.'];
  const prompt = [
    `Analyze ${target} as a local RepoGlow README glow-up job.`,
    `Mode: ${selectedPackage.value}.`,
    `Runtime: ${allowRuntime ? 'runtime capture is allowed if safe' : 'do not execute the target project'}.`,
    `Design stance: ${style}.`,
    ...fileScope,
    'Return a polished, GitHub-safe README preview and supporting assets only.',
    `Visible outputs should be ${assetList} when the repo has enough concrete product/API signal.`,
    'Put citations, confidence, uncertainty, prompts, and debug details under .repoglow/cache/.',
    'Do not create launch kits, social copy, decks, microsites, or multiple package folders unless explicitly requested.',
    'Public README copy must be useful, specific to the repo, and citation-light.',
    'Every meaningful claim must be backed in cache evidence by a source path or carry an uncertainty label.',
  ].join('\n');

  return {
    backend: 'codex',
    target,
    mode: allowRuntime ? 'Runtime capture allowed' : 'Static-first / no runtime',
    command: `codex exec --full-auto ${JSON.stringify(prompt)}`,
    cliCommand,
    prompt,
    executeHint: `${cliCommand} --execute --yes`,
  };
}

export function buildCursorRun({ repoPath, outputPackage = 'standard', allowRuntime = false, style = 'GitHub-safe README glow-up, one visible result, no asset sprawl', includedFiles = [] }) {
  const target = repoPath?.trim() || './project';
  const selectedPackage = resolveOutputPackage(outputPackage);
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const includeFlags = selectedFiles.map((file) => ` --include ${JSON.stringify(file.path)}`).join('');
  const fileScope = selectedFiles.length
    ? [`Advanced focus files to prioritize inside the repo:`, ...selectedFiles.map((file) => `- ${file.path}`)]
    : ['No advanced focus files were selected. Use the whole repo folder as the source and infer the important files.'];
  const prompt = [
    `You are Cursor CLI working on a RepoGlow README glow-up for ${target}.`,
    `Mode: ${selectedPackage.value}.`,
    `Runtime: ${allowRuntime ? 'runtime behavior may be described only after separate verification' : 'do not execute or claim runtime capture'}.`,
    `Design stance: ${style}.`,
    ...fileScope,
    'Edit only README.proposed.md, repoglow-assets/, and .repoglow/cache/ unless the human explicitly asks for source changes.',
    'Keep the README human, specific, and easy to scan. Hide evidence/debug detail in cache files.',
    'Return changed files and verification notes. Never hide uncertainty.',
  ].join('\n');
  const cliCommand = `node scripts/repoglow-cli.mjs agent ${JSON.stringify(target)} --agent cursor --mode ${selectedPackage.value} ${allowRuntime ? '--run' : '--no-run'}${includeFlags}`;
  const directCommand = `cursor-agent --print --mode plan --trust --workspace ${JSON.stringify(target)} ${JSON.stringify(prompt)}`;
  return {
    backend: 'cursor',
    target,
    mode: allowRuntime ? 'Runtime capture allowed' : 'Static-first / no runtime',
    command: directCommand,
    cliCommand,
    prompt,
    executeHint: `${cliCommand} --execute --yes`,
  };
}

export function buildRoadmapAgentRun({ aiBackend = 'local', repoPath, outputPackage = 'standard', allowRuntime = false, includedFiles = [] }) {
  const target = repoPath?.trim() || './project';
  const selectedPackage = resolveOutputPackage(outputPackage);
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const backend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS.find((item) => item.value === 'local');
  const cliCommand = `node scripts/repoglow-cli.mjs agent ${JSON.stringify(target)} --agent ${backend.value} --mode ${selectedPackage.value} ${allowRuntime ? '--run' : '--no-run'}${selectedFiles.map((file) => ` --include ${JSON.stringify(file.path)}`).join('')}`;
  const prompt = [
    `${backend.label} is not executable in this RepoGlow prototype yet.`,
    `Export the README preview for ${target} first, then use this backend only as a roadmap placeholder.`,
    'Use Codex CLI or Cursor CLI for executable local rewrite runs today.',
  ].join('\n');
  return {
    backend: backend.value,
    target,
    mode: 'Export-only roadmap backend',
    command: '',
    cliCommand,
    prompt,
    executeHint: 'Not implemented. Re-run with --agent codex or --agent cursor for local execution.',
    implemented: false,
  };
}

export function buildAgentRun({ aiBackend = 'codex', ...options }) {
  if (aiBackend === 'cursor') return buildCursorRun(options);
  if (aiBackend === 'codex') return buildCodexRun(options);
  return buildRoadmapAgentRun({ aiBackend, ...options });
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

export function buildRemotionRenderCommand({ rendererRoot = '.', outputDir = '.repoglow/cache', outputFile, propsFile, composition = 'RepoGlowLaunch', frame = 45 } = {}) {
  const out = outputFile ?? `${outputDir}/remotion-preview.png`;
  const prefix = rendererRoot && rendererRoot !== '.' ? `cd ${shellQuote(rendererRoot)} && ` : '';
  const props = propsFile ? ` --props=${shellQuote(propsFile)}` : '';
  return `${prefix}PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx remotion still src/remotion/index.jsx ${composition} ${shellQuote(out)} --frame=${frame} --overwrite${props}`;
}

export function buildExportManifest({ repoPath, outputPackage, aiBackend, allowRuntime, includedFiles = [], visibleFiles = [] }) {
  const target = repoPath?.trim() || './project';
  const pkg = resolveOutputPackage(outputPackage);
  const backend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS[0];
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const slug = assetSlug(target.split('/').filter(Boolean).at(-1) || target);
  return {
    version: 2,
    generatedBy: 'RepoGlow prototype',
    target,
    mode: pkg.value,
    backend: backend.value,
    runtimeAllowed: Boolean(allowRuntime),
    includedFiles: selectedFiles.map((file) => file.path),
    visibleFiles: visibleFiles.length ? visibleFiles : [
      'README.proposed.md',
      `repoglow-assets/${slug}-product-demo.svg`,
      `repoglow-assets/${slug}-screen-tour.svg`,
    ],
    cacheFiles: [
      '.repoglow/cache/analysis.json',
      '.repoglow/cache/evidence.json',
      '.repoglow/cache/visual-evidence.json',
      '.repoglow/cache/runtime-capture-plan.json',
      '.repoglow/cache/runtime-capture-plan.md',
      '.repoglow/cache/understand-evidence.json',
      '.repoglow/cache/export-manifest.json',
      '.repoglow/cache/export-receipt.json',
      '.repoglow/cache/REVIEW_CHECKLIST.md',
      '.repoglow/cache/README_QUALITY.md',
      '.repoglow/cache/README_PLAN.md',
      '.repoglow/cache/storyboard.json',
      '.repoglow/cache/remotion-props.json',
      '.repoglow/cache/codex-brief.txt',
      '.repoglow/cache/agent-brief.txt',
      '.repoglow/cache/repoglow-skill.md',
    ],
  };
}

export function analyzeRepoGlowProject({ repoPath, outputPackage, aiBackend, allowRuntime, includedFiles = [] }) {
  const normalizedPath = repoPath?.trim() || './project';
  const selectedPackage = resolveOutputPackage(outputPackage);
  const selectedBackend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS[0];
  const selectedFiles = normalizeIncludedFiles(includedFiles);
  const agentRun = buildAgentRun({ aiBackend: selectedBackend.value, repoPath: normalizedPath, outputPackage: selectedPackage.value, allowRuntime, includedFiles: selectedFiles });
  const evidence = [
    {
      id: 'ev-001',
      claim: 'RepoGlow is scoped to one GitHub-safe README result.',
      confidence: 0.94,
      source: 'README.md, src/main.jsx',
      detail: 'The product surface is README.proposed.md plus repoglow-assets/.',
    },
    {
      id: 'ev-002',
      claim: `${selectedBackend.label} is optional and hidden behind dry-run-first safety.`,
      confidence: selectedBackend.implemented ? 0.82 : 0.48,
      source: 'scripts/repoglow-cli.mjs',
      detail: 'The bridge prints prompts and requires --execute --yes before spawning an agent.',
    },
    {
      id: 'ev-003',
      claim: 'The browser preview remains deterministic and does not scan arbitrary local folders by itself.',
      confidence: 0.78,
      source: 'src/main.jsx, README.md',
      detail: 'Real filesystem access belongs in the CLI/local bridge.',
    },
    {
      id: 'ev-004',
      claim: 'Full AST-level repo scanning is still a next-stage feature.',
      confidence: 0.66,
      source: 'scripts/repoglow-cli.mjs, README.md',
      detail: 'The current analyzer uses metadata, docs, and shallow source signals.',
    },
    ...(selectedFiles.length ? [{
      id: 'ev-005',
      claim: `${selectedFiles.length} advanced focus file${selectedFiles.length === 1 ? '' : 's'} will be prioritized in the README preview.`,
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
      mode: normalizedPath.startsWith('http') ? 'Unsupported remote URL' : 'Local path',
      status: allowRuntime ? 'Runtime optional' : 'Static-first',
      package: selectedPackage,
      backend: selectedBackend,
      score: Math.round(Math.min(96, Math.max(45, confidenceStats(evidence).grounded / Math.max(1, evidence.length) * 52 + confidenceStats(evidence).high * 7 + confidenceStats(evidence).medium * 4))),
      readiness: {
        band: selectedFiles.length ? 'usable' : 'preview',
        reasons: selectedFiles.length ? ['focus files selected for prioritization'] : ['browser preview uses static sample signals'],
        warnings: ['Run the CLI export for real repo evidence before applying a README.'],
      },
      summary: `RepoGlow turns the selected repo folder into a GitHub-safe README preview: README.proposed.md plus repoglow-assets/.${selectedFiles.length ? ` ${selectedFiles.length} focus file${selectedFiles.length === 1 ? '' : 's'} selected for priority context.` : ''}`,
    },
    steps: STEPS,
    files: [...selectedFiles, ...SAMPLE_FILES],
    evidence,
    confidence: confidenceStats(evidence),
    codex: {
      ...CODEX_BRIDGE,
      run: buildCodexRun({ repoPath: normalizedPath, outputPackage: selectedPackage.value, allowRuntime, includedFiles: selectedFiles }),
    },
    agent: agentRun,
    remotion: {
      status: 'Internal renderer utility',
      compositionId: 'RepoGlowLaunch',
      width: 1920,
      height: 1080,
      fps: 30,
      durationInFrames: DEFAULT_STORYBOARD.durationSeconds * 30,
      renderCommand: buildRemotionRenderCommand(),
      storyboard: DEFAULT_STORYBOARD,
    },
    artifacts: [
      { id: 'readme', title: 'README.proposed.md', plain: 'The one README preview users are meant to review.', state: 'Visible result' },
      { id: 'demo', title: 'repoglow-assets/<project>-product-demo.svg', plain: 'An animated, repo-derived product introduction for the top of the README.', state: 'Visible asset' },
      { id: 'tour', title: 'repoglow-assets/<project>-screen-tour.svg', plain: 'A cycling tour of reconstructed important screens with safe mock data.', state: 'Visible asset' },
    ],
    architecture: [
      { label: 'Input', value: 'Local repo folder plus optional focus hints', evidence: 'UI + CLI args' },
      { label: 'Analyzer', value: 'Static metadata, README, scripts, and shallow source signals', evidence: 'No runtime by default' },
      { label: 'Identity', value: 'Project type, one-liner, first useful path', evidence: 'User can review before applying' },
      { label: 'README result', value: 'README.proposed.md plus repoglow-assets/', evidence: 'Single visible output lane' },
      { label: 'Cache', value: '.repoglow/cache/ stores evidence and prompts', evidence: 'Hidden by default' },
    ],
    exportManifest: buildExportManifest({ repoPath: normalizedPath, outputPackage: selectedPackage.value, aiBackend, allowRuntime, includedFiles: selectedFiles }),
    honesty: [
      'The repo folder is the main input; focus files are optional.',
      'The visible output is one README preview plus assets.',
      'Evidence and agent prompts are cache files, not product outputs.',
      'Runtime capture is optional and off by default.',
    ],
    nextActions: [
      'Run the local CLI export to build repo-specific evidence.',
      'Add a preview/apply flow so users can accept the proposed README without file confusion.',
      'Make the hero SVG more repo-specific as the evidence indexer improves.',
    ],
  };
}
