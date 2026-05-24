#!/usr/bin/env node
import { access, readdir, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_STORYBOARD,
  analyzeRepoGlowProject,
  buildCodexRun,
  buildExportManifest,
  buildRemotionRenderCommand,
  confidenceStats,
} from '../src/repoglow.js';

const DEFAULT_PATH = process.cwd();
const VALID_COMMANDS = new Set(['doctor', 'analyze', 'present', 'codex', 'export']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.repoglow', '.next', 'build', 'coverage', '.turbo']);
const IMPORTANT_FILE_RE = /(^|\/)(package\.json|README\.md|readme\.md|vite\.config\.[jt]s|next\.config\.[jt]s|tsconfig\.json|src\/main\.[jt]sx?|src\/App\.[jt]sx?|app\/page\.[jt]sx?|pages\/index\.[jt]sx?)$/;

function classifyPath(filePath, type = 'file') {
  if (type === 'dir') return 'directory';
  if (/package\.json$/.test(filePath)) return 'manifest';
  if (/readme\.md$/i.test(filePath)) return 'documentation';
  if (/\.(jsx|tsx|js|ts)$/.test(filePath)) return 'source';
  if (/\.(css|scss|less)$/.test(filePath)) return 'style';
  if (/\.(json|ya?ml|toml)$/.test(filePath)) return 'config';
  return 'file';
}

async function walkRepo(root, { maxFiles = 220, maxDepth = 5 } = {}) {
  const files = [];

  async function visit(dir, depth) {
    if (files.length >= maxFiles || depth > maxDepth) return;
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.name.startsWith('.') && !['.github'].includes(entry.name)) continue;
      if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
      const absoluteEntry = path.join(dir, entry.name);
      const relative = path.relative(root, absoluteEntry);
      if (entry.isDirectory()) {
        files.push({ path: relative, kind: 'directory', type: 'dir', confidence: 0.72 });
        await visit(absoluteEntry, depth + 1);
      } else if (entry.isFile()) {
        const info = await stat(absoluteEntry).catch(() => null);
        files.push({
          path: relative,
          kind: classifyPath(relative),
          type: 'file',
          size: info?.size,
          confidence: IMPORTANT_FILE_RE.test(relative) ? 0.86 : 0.68,
        });
      }
    }
  }

  await visit(root, 0);
  return files;
}

function buildRepoEvidence(inspected, understand = { available: false }) {
  const evidence = [
    {
      id: 'repo-source',
      claim: 'RepoGlow scanned the selected folder as the source repo.',
      confidence: 0.92,
      source: inspected.absolute,
      detail: `Static scan found ${inspected.scannedFiles.length} files/folders after ignoring dependency/build output directories.`,
    },
  ];

  if (inspected.packageName) {
    evidence.push({
      id: 'package-manifest',
      claim: `${inspected.name} declares package metadata as ${inspected.packageName}.`,
      confidence: 0.9,
      source: 'package.json',
      detail: `${Object.keys(inspected.scripts).length} npm scripts and ${inspected.dependencies.length} direct dependencies were detected.`,
    });
  } else {
    evidence.push({
      id: 'package-manifest-missing',
      claim: 'No package.json was found at the selected folder root.',
      confidence: 0.62,
      source: inspected.absolute,
      detail: 'RepoGlow can still export a kit, but package-specific claims are uncertain.',
    });
  }

  if (inspected.hasReadme) {
    evidence.push({
      id: 'readme-docs',
      claim: 'The repo already has README documentation to ground the launch kit.',
      confidence: 0.84,
      source: 'README.md',
      detail: inspected.readmeFirstLine || 'README.md exists at the repo root.',
    });
  }

  const sourceFiles = inspected.scannedFiles.filter((file) => file.kind === 'source').slice(0, 5);
  if (sourceFiles.length) {
    evidence.push({
      id: 'source-files',
      claim: `${sourceFiles.length} source file${sourceFiles.length === 1 ? '' : 's'} were detected for code-level context.`,
      confidence: 0.76,
      source: sourceFiles.map((file) => file.path).join(', '),
      detail: 'These files help explain the app shape without running the project.',
    });
  }

  if (inspected.selectedFiles.length) {
    evidence.push({
      id: 'focus-files',
      claim: `${inspected.selectedFiles.length} advanced focus path${inspected.selectedFiles.length === 1 ? '' : 's'} were provided.`,
      confidence: 0.82,
      source: inspected.selectedFiles.map((file) => file.path).join(', '),
      detail: 'Focus paths are optional hints. The selected repo folder is still the main source.',
    });
  }

  if (understand.available) {
    evidence.push({
      id: 'understand-anything-context',
      claim: 'Understand-Anything evidence was detected and used as backstage repo understanding.',
      confidence: 0.84,
      source: understand.sourceFiles.join(', '),
      detail: `Detected ${understand.context.entryPointCount} entry points, ${understand.context.fileCount} source paths, and ${understand.candidateFocusFiles.length} candidate focus files.`,
    });
    if (understand.graph?.missingFilePaths?.length) {
      evidence.push({
        id: 'understand-anything-path-warnings',
        claim: 'Some graph-derived file paths did not exist and were excluded from public/focus evidence.',
        confidence: 0.88,
        source: understand.graph.source || '.understand-anything/',
        detail: understand.graph.missingFilePaths.slice(0, 6).join(', '),
      });
    }
  }

  evidence.push({
    id: 'safe-export',
    claim: 'Export writes proposed assets only under .repoglow/.',
    confidence: 0.94,
    source: 'scripts/repoglow-cli.mjs',
    detail: 'The target project is not overwritten by export.',
  });

  return evidence;
}

export function parseArgs(argv) {
  const args = [...argv];
  const command = VALID_COMMANDS.has(args[0]) ? args.shift() : 'present';
  const options = {
    command,
    repo: DEFAULT_PATH,
    agent: 'codex',
    package: 'overview',
    run: false,
    execute: false,
    json: false,
    output: '',
    includeFiles: [],
    style: 'simple friendly launch kit, source-grounded, no dashboard slop',
  };

  if (args[0] && !args[0].startsWith('-')) options.repo = args.shift();

  for (let index = 0; index < args.length; index += 1) {
    const item = args[index];
    if (item === '--repo') options.repo = args[++index];
    else if (item === '--agent') options.agent = args[++index];
    else if (item === '--package') options.package = args[++index];
    else if (item === '--style') options.style = args[++index];
    else if (item === '--output') options.output = args[++index];
    else if (item === '--include') options.includeFiles.push(args[++index]);
    else if (item === '--run') options.run = true;
    else if (item === '--no-run') options.run = false;
    else if (item === '--execute') options.execute = true;
    else if (item === '--json') options.json = true;
    else if (item === '--help' || item === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${item}`);
  }

  return options;
}

export function findCodex() {
  const result = spawnSync('codex', ['--version'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
  });

  return {
    ok: result.status === 0,
    version: (result.stdout || result.stderr || '').trim(),
    error: result.status === 0 ? '' : (result.stderr || result.error?.message || 'codex command not available').trim(),
  };
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonIfPresent(filePath) {
  if (!(await exists(filePath))) return null;
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function readTextIfPresent(filePath, maxChars = 12000) {
  if (!(await exists(filePath))) return '';
  const text = await readFile(filePath, 'utf8');
  return text.slice(0, maxChars);
}

function compactText(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}


function toArray(value) {
  return Array.isArray(value) ? value : [];
}

function uniqueBy(items, keyFn) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function routeClusterName(filePath) {
  const parts = String(filePath ?? '').split('/').filter(Boolean);
  const apiIndex = parts.indexOf('api');
  if (apiIndex >= 0 && parts[apiIndex + 1]) return parts[apiIndex + 1].replaceAll('-', ' ');
  const srcIndex = parts.indexOf('src');
  if (srcIndex >= 0 && parts[srcIndex + 1]) return parts[srcIndex + 1].replaceAll('-', ' ');
  return parts[0]?.replaceAll('-', ' ') || 'project surface';
}

async function fileExistsUnder(root, relativePath) {
  if (!relativePath || path.isAbsolute(relativePath) || relativePath.includes('..')) return false;
  const info = await stat(path.join(root, relativePath)).catch(() => null);
  return Boolean(info?.isFile() || info?.isDirectory());
}

function summarizeEntryPointClusters(entryPoints = []) {
  const byFile = new Map();
  for (const entry of toArray(entryPoints)) {
    const file = entry?.file;
    if (!file) continue;
    const cluster = byFile.get(file) ?? {
      file,
      name: routeClusterName(file),
      count: 0,
      types: [],
      descriptions: [],
    };
    cluster.count += 1;
    if (entry.type && !cluster.types.includes(entry.type)) cluster.types.push(entry.type);
    if (entry.description && !cluster.descriptions.includes(entry.description)) cluster.descriptions.push(entry.description);
    byFile.set(file, cluster);
  }
  return [...byFile.values()].sort((a, b) => b.count - a.count || a.file.localeCompare(b.file)).slice(0, 18);
}

async function summarizeUnderstandGraph(root, graph, source) {
  if (!graph) {
    return { available: false, source: '', domains: [], flows: [], validFilePaths: [], missingFilePaths: [] };
  }

  const nodes = toArray(graph.nodes);
  const domains = nodes
    .filter((node) => node?.type === 'domain')
    .map((node) => ({ id: node.id, name: node.name, summary: node.summary, tags: toArray(node.tags).slice(0, 6), complexity: node.complexity }))
    .slice(0, 12);
  const flows = nodes
    .filter((node) => node?.type === 'flow')
    .map((node) => ({ id: node.id, name: node.name, summary: node.summary, entryPoint: node.domainMeta?.entryPoint, entryType: node.domainMeta?.entryType }))
    .slice(0, 18);
  const filePaths = [...new Set(nodes.map((node) => node?.filePath).filter(Boolean))];
  const validFilePaths = [];
  const missingFilePaths = [];
  for (const filePath of filePaths) {
    if (await fileExistsUnder(root, filePath)) validFilePaths.push(filePath);
    else missingFilePaths.push(filePath);
  }

  return {
    available: true,
    source,
    nodeCount: nodes.length,
    edgeCount: toArray(graph.edges).length,
    domains,
    flows,
    validFilePaths,
    missingFilePaths,
  };
}

export async function buildUnderstandEvidence(repoRoot) {
  const root = path.resolve(repoRoot);
  const uaRoot = path.join(root, '.understand-anything');
  const contextPath = path.join(uaRoot, 'intermediate', 'domain-context.json');
  const domainGraphPath = path.join(uaRoot, 'domain-graph.json');
  const knowledgeGraphPath = path.join(uaRoot, 'knowledge-graph.json');
  const context = await readJsonIfPresent(contextPath);
  const domainGraph = await readJsonIfPresent(domainGraphPath);
  const knowledgeGraph = await readJsonIfPresent(knowledgeGraphPath);
  const graphSource = domainGraph ? '.understand-anything/domain-graph.json' : knowledgeGraph ? '.understand-anything/knowledge-graph.json' : '';
  const graph = await summarizeUnderstandGraph(root, domainGraph ?? knowledgeGraph, graphSource);

  if (!context && !graph.available) {
    return {
      available: false,
      sourceFiles: [],
      context: { fileCount: 0, entryPointCount: 0, signatureCount: 0, metadataKeys: [] },
      entryPointClusters: [],
      candidateFocusFiles: [],
      graph,
      warnings: ['No Understand-Anything domain context or graph found.'],
    };
  }

  const entryPoints = toArray(context?.entryPoints);
  const fileTree = toArray(context?.fileTree);
  const fileSignatures = toArray(context?.fileSignatures);
  const entryPointClusters = summarizeEntryPointClusters(entryPoints);
  const signatureFiles = fileSignatures.map((item) => item?.file).filter(Boolean);
  const candidateFocusFiles = uniqueBy([
    ...entryPointClusters.map((cluster) => ({
      path: cluster.file,
      kind: 'understand focus',
      signal: `Understand-Anything found ${cluster.count} ${cluster.types.join('/')} entry point${cluster.count === 1 ? '' : 's'} here.`,
      confidence: 0.84,
    })),
    ...graph.validFilePaths.map((filePath) => ({
      path: filePath,
      kind: 'understand focus',
      signal: 'Validated file path referenced by the Understand-Anything graph.',
      confidence: 0.82,
    })),
    ...signatureFiles.slice(0, 12).map((filePath) => ({
      path: filePath,
      kind: 'understand focus',
      signal: 'File signature selected by Understand-Anything preprocessing.',
      confidence: 0.74,
    })),
  ], (file) => file.path).slice(0, 24);

  const sourceFiles = [
    context ? '.understand-anything/intermediate/domain-context.json' : null,
    domainGraph ? '.understand-anything/domain-graph.json' : null,
    knowledgeGraph ? '.understand-anything/knowledge-graph.json' : null,
  ].filter(Boolean);
  const warnings = [];
  if (graph.missingFilePaths.length) {
    warnings.push(`${graph.missingFilePaths.length} graph file path${graph.missingFilePaths.length === 1 ? '' : 's'} did not exist in the repo and were kept out of focus-file evidence.`);
  }
  if (context && entryPoints.length === 0) warnings.push('Domain context exists but no entry points were detected.');

  return {
    available: true,
    sourceFiles,
    context: {
      fileCount: fileTree.length,
      entryPointCount: entryPoints.length,
      signatureCount: fileSignatures.length,
      metadataKeys: Object.keys(context?.metadata ?? {}),
    },
    entryPointClusters,
    candidateFocusFiles,
    graph,
    warnings,
  };
}

async function inspectRepo(repoPath, includeFiles = []) {
  const absolute = path.resolve(repoPath);
  const packageJson = await readJsonIfPresent(path.join(absolute, 'package.json'));
  const readmePath = path.join(absolute, 'README.md');
  const readme = await exists(readmePath) ? await readFile(readmePath, 'utf8') : '';
  const entries = await readdir(absolute, { withFileTypes: true }).catch(() => []);
  const visibleEntries = entries
    .filter((entry) => !IGNORED_DIRS.has(entry.name))
    .slice(0, 18)
    .map((entry) => ({ name: entry.name, type: entry.isDirectory() ? 'dir' : 'file' }));
  const scannedFiles = await walkRepo(absolute);
  const selectedFiles = await Promise.all((includeFiles ?? []).slice(0, 24).map(async (filePath) => {
    const relative = filePath.replace(/^\.\//, '');
    const absoluteFile = path.resolve(absolute, relative);
    const info = await stat(absoluteFile).catch(() => null);
    return {
      path: relative,
      kind: info?.isDirectory() ? 'focus directory' : 'focus file',
      signal: info ? `Advanced focus path, ${info.size} bytes` : 'Advanced focus path, not found during static scan',
      confidence: info ? 0.86 : 0.55,
      size: info?.size,
    };
  }));
  const candidateNarrativePaths = [
    'README.md',
    'docs/BUSINESS_PLAYBOOK.md',
    'docs/PRODUCT.md',
    'docs/STRATEGY.md',
    'src/app/landing/page.tsx',
    ...selectedFiles.map((file) => file.path),
  ];
  const uniqueNarrativePaths = [...new Set(candidateNarrativePaths)];
  const narrativeSources = [];
  for (const relative of uniqueNarrativePaths) {
    const fullPath = path.resolve(absolute, relative);
    const info = await stat(fullPath).catch(() => null);
    if (!info?.isFile() || info.size > 240_000) continue;
    const text = await readTextIfPresent(fullPath, 20000);
    if (text.trim()) narrativeSources.push({ path: relative, text });
  }

  return {
    absolute,
    name: path.basename(absolute),
    packageName: packageJson?.name ?? null,
    scripts: packageJson?.scripts ?? {},
    dependencies: Object.keys(packageJson?.dependencies ?? {}),
    hasReadme: Boolean(readme),
    readmeFirstLine: readme.split('\n').find((line) => line.trim()) ?? '',
    visibleEntries,
    scannedFiles,
    selectedFiles,
    narrativeSources,
  };
}

export async function buildStaticAnalysis(options) {
  const inspected = await inspectRepo(options.repo, options.includeFiles);
  const base = analyzeRepoGlowProject({
    repoPath: inspected.absolute,
    outputPackage: options.package,
    aiBackend: options.agent,
    allowRuntime: options.run,
    includedFiles: inspected.selectedFiles,
  });
  const understand = await buildUnderstandEvidence(inspected.absolute);
  const repoEvidence = buildRepoEvidence(inspected, understand);
  const importantFiles = [
    ...inspected.selectedFiles,
    ...understand.candidateFocusFiles,
    ...inspected.scannedFiles.filter((file) => IMPORTANT_FILE_RE.test(file.path)).slice(0, 24),
    ...inspected.visibleEntries.slice(0, 8).map((entry) => ({
      path: entry.name,
      kind: classifyPath(entry.name, entry.type),
      signal: entry.type === 'dir' ? 'Top-level source/context directory' : 'Top-level project artifact',
      confidence: 0.66,
    })),
  ];

  return {
    ...base,
    repo: {
      ...base.repo,
      name: inspected.name,
      path: inspected.absolute,
      packageName: inspected.packageName,
      scripts: inspected.scripts,
      scannedFileCount: inspected.scannedFiles.length,
      summary: inspected.packageName
        ? `${inspected.name} is being scanned as a whole folder. It appears to be ${inspected.packageName}, with ${Object.keys(inspected.scripts).length} npm scripts, ${inspected.dependencies.length} direct dependencies, and ${inspected.scannedFiles.length} files/folders in the static scan.`
        : `${inspected.name} is being scanned as a whole folder. No package.json metadata was found; ${inspected.scannedFiles.length} files/folders were found in the static scan.`,
    },
    files: importantFiles,
    evidence: repoEvidence,
    confidence: confidenceStats(repoEvidence),
    staticInspection: inspected,
    understand,
  };
}

function inferNarrative(analysis) {
  const repoName = analysis.repo.name;
  const packageName = analysis.repo.packageName || repoName;
  const sourceText = compactText((analysis.staticInspection?.narrativeSources ?? []).map((source) => `${source.path}: ${source.text}`).join('\n'));
  const lower = sourceText.toLowerCase();
  const isUpright = /upright/.test(`${repoName} ${packageName}`.toLowerCase()) || /30-second morning briefing|3-action queue|pr rot/.test(lower);

  if (isUpright) {
    return {
      projectName: 'Upright',
      oneLiner: 'A calm 30-second morning briefing and three-action queue for engineering teams.',
      audience: 'engineers and team leads who start the day with too many tabs, pings, stale PRs, and unclear next moves',
      problem: 'Every morning starts with a quiet tax: checking Slack, GitHub, calendar, tickets, incidents, and email just to decide what matters first.',
      promise: 'Upright turns that scattered context into one short brief, three useful actions, and a realistic focus block.',
      primaryLoop: ['Read the morning brief', 'Handle the three actions that unblock the team', 'Protect the next focus block', 'Send a cleaner status update'],
      demoActions: ['Review the PR that has waited 16 hours', 'Answer the blocker thread before standup', 'Update the stale ticket before it surprises the team'],
      avoid: ['generic dashboard', 'manager analytics first', 'integration hub', 'all-in-one workspace'],
      cta: 'Start the day knowing what needs you.',
      mood: 'quiet, practical, human, non-dashboard',
    };
  }

  const readmeTitle = firstMatch(sourceText, [/#\s+([^#\n]{3,90})/, /name["']?\s*[:=]\s*["']([^"']{3,80})/i]);
  const oneLine = firstMatch(sourceText, [/>\s*([^\n]{24,180})/, /description["']?\s*[:=]\s*["']([^"']{24,180})/i, /\*\*([^*]{24,180})\*\*/]);
  const actionWord = /calendar|slack|github|pull request|ticket|incident|email|notion|sentry/.test(lower)
    ? 'turns scattered work signals into a clearer next step'
    : 'turns the repo into something people can understand quickly';

  return {
    projectName: readmeTitle || repoName,
    oneLiner: oneLine || `${repoName} ${actionWord}.`,
    audience: 'people trying to understand, evaluate, or use this project quickly',
    problem: 'The hard part is not finding files. It is understanding what the project is for, what matters first, and why someone should care.',
    promise: `${repoName} gives that story a cleaner entry point: purpose, flow, proof, and next action.`,
    primaryLoop: ['Understand the promise', 'See the main workflow', 'Check the proof', 'Try the smallest useful path'],
    demoActions: ['Open the main experience', 'Follow the first useful workflow', 'Review the generated proof before adopting the copy'],
    avoid: ['generic feature list', 'tech-stack first explanation', 'uncited product claims'],
    cta: 'Open the project with a clear next step.',
    mood: 'clear, practical, source-grounded',
  };
}

function narrativeStoryboard(narrative) {
  return {
    title: narrative.projectName,
    subtitle: narrative.oneLiner,
    durationSeconds: 30,
    mood: narrative.mood,
    cta: narrative.cta,
    demoActions: narrative.demoActions,
    scenes: [
      {
        id: 'problem',
        title: 'The moment it solves',
        seconds: 7,
        visual: narrative.problem,
        proof: `Audience: ${narrative.audience}`,
        confidence: 'High',
      },
      {
        id: 'product',
        title: 'The simple promise',
        seconds: 8,
        visual: narrative.promise,
        proof: narrative.oneLiner,
        confidence: 'High',
      },
      {
        id: 'loop',
        title: 'The useful loop',
        seconds: 9,
        visual: narrative.primaryLoop.join(' → '),
        proof: narrative.demoActions.join('; '),
        confidence: 'Medium',
      },
      {
        id: 'cta',
        title: narrative.cta,
        seconds: 6,
        visual: `Not ${narrative.avoid.slice(0, 2).join(', ')}. Just the next step made obvious.`,
        proof: 'Public copy stays human; evidence stays in the evidence files.',
        confidence: 'High',
      },
    ],
  };
}

function proposedReadme(analysis, narrative = inferNarrative(analysis)) {
  const hasDev = Object.prototype.hasOwnProperty.call(analysis.repo.scripts ?? {}, 'dev');
  const hasBuild = Object.prototype.hasOwnProperty.call(analysis.repo.scripts ?? {}, 'build');
  const hasTest = Object.prototype.hasOwnProperty.call(analysis.repo.scripts ?? {}, 'test');
  const hasTypecheck = Object.prototype.hasOwnProperty.call(analysis.repo.scripts ?? {}, 'typecheck');
  const setup = [
    '```bash',
    'npm install',
    hasDev ? 'npm run dev' : '# run the project with the repo\'s documented start command',
    '```',
  ].join('\n');
  const checks = [
    hasTypecheck ? 'npm run typecheck' : null,
    hasTest ? 'npm test -- --run' : null,
    hasBuild ? 'npm run build' : null,
  ].filter(Boolean);
  const actions = narrative.demoActions.map((item) => `│ ${item.padEnd(54, ' ').slice(0, 54)} │`).join('\n');
  const loop = narrative.primaryLoop.map((item) => `- ${item}`).join('\n');

  return `# ${narrative.projectName}\n\n> ${narrative.oneLiner}\n\n${narrative.promise}\n\n## The 30-second version\n\n${narrative.problem}\n\n${narrative.projectName} should answer one question before the user starts tab-hopping: **what needs me now?**\n\n## A morning in ${narrative.projectName}\n\n\`\`\`text\n┌────────────────────────────────────────────────────────┐\n│ Good morning                                           │\n│ 3 things need you                                      │\n├────────────────────────────────────────────────────────┤\n${actions}\n├────────────────────────────────────────────────────────┤\n│ Next: protect the first realistic focus block.         │\n└────────────────────────────────────────────────────────┘\n\`\`\`\n\n## The core loop\n\n${loop}\n\n## Why it is different\n\n${narrative.projectName} should not lead with a wall of dashboards, integration badges, or manager analytics. The useful version is smaller and sharper: one brief, a few actions, and enough context to move without re-triaging every tool.\n\n## Local development\n\n${setup}\n\n${checks.length ? `## Useful checks\n\n\`\`\`bash\n${checks.join('\n')}\n\`\`\`\n` : ''}\n## Product direction\n\nLead with:\n\n- the user moment\n- the first useful outcome\n- the smallest credible workflow\n- proof after the value is clear\n\nDo not lead with:\n\n${narrative.avoid.map((item) => `- ${item}`).join('\n')}\n\n## Generated-package note\n\nThis README was generated as a proposed draft under \`.repoglow/\`. Check \`.repoglow/evidence.json\` and \`.repoglow/analysis.json\` before publishing claims. Runtime capture was ${analysis.exportManifest.runtimeAllowed ? 'allowed' : 'off'}, so live UI behavior still needs a manual verification pass.\n\n## CTA\n\n${narrative.cta}\n`;
}

function launchCopy(analysis, narrative = inferNarrative(analysis)) {
  return `# Launch copy for ${narrative.projectName}\n\n## Hero\n\n${narrative.oneLiner}\n\n## Short pitch\n\n${narrative.promise}\n\n## Problem-first post\n\n${narrative.problem}\n\n${narrative.projectName} exists for the next thirty seconds after you open your laptop: it shows what matters, why it matters, and what to do next.\n\n## Demo beats\n\n${narrative.demoActions.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\n## Positioning guardrails\n\nDo not lead with:\n${narrative.avoid.map((item) => `- ${item}`).join('\n')}\n\nLead with:\n- the user moment\n- the first useful outcome\n- the smallest credible workflow\n- proof only after the value is clear\n\n## CTA\n\n${narrative.cta}\n`;
}

function mermaidDiagram(analysis, narrative = inferNarrative(analysis)) {
  const steps = narrative.primaryLoop.slice(0, 4);
  return `flowchart LR\n  A[${steps[0] ?? 'Open project'}] --> B[${steps[1] ?? 'See the main workflow'}]\n  B --> C[${steps[2] ?? 'Check proof'}]\n  C --> D[${steps[3] ?? 'Take next action'}]\n  D --> E[${narrative.cta}]\n`;
}

function cliShellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function buildRemotionVideoCommand({ rendererRoot, outputDir, propsFile, composition = 'RepoGlowLaunch' }) {
  return [
    `cd ${cliShellQuote(rendererRoot)}`,
    `PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx remotion render src/remotion/index.jsx ${composition} ${cliShellQuote(path.join(outputDir, 'launch-video.mp4'))} --overwrite --props=${cliShellQuote(propsFile)}`,
  ].join(' && ');
}

function buildRemotionFramesCommand({ rendererRoot, outputDir, propsFile, composition = 'RepoGlowLaunch' }) {
  const frames = [
    ['remotion-preview.png', 45],
    ['remotion-brief.png', 245],
    ['remotion-loop.png', 510],
    ['remotion-cta.png', 760],
  ];
  return frames.map(([name, frame]) => buildRemotionRenderCommand({
    rendererRoot,
    outputFile: path.join(outputDir, name),
    propsFile,
    composition,
    frame,
  })).join('\n');
}

function viewResultsGuide({ outputDir, videoCommand }) {
  return `# View the RepoGlow result\n\nEverything is in:\n\n\`${outputDir}\`\n\n## Fastest path\n\n\`\`\`bash\ncd ${cliShellQuote(outputDir)}\nbash open-results.sh\n\`\`\`\n\n## Read the actual package\n\n\`\`\`bash\nopen ${cliShellQuote(path.join(outputDir, 'README.proposed.md'))}\nopen ${cliShellQuote(path.join(outputDir, 'launch-copy.md'))}\nopen ${cliShellQuote(path.join(outputDir, 'understand-evidence.json'))}\nopen ${cliShellQuote(path.join(outputDir, 'storyboard.json'))}\n\`\`\`\n\n## Render or re-render previews\n\n\`\`\`bash\nbash ${cliShellQuote(path.join(outputDir, 'remotion-render-frames-command.txt'))}\n\`\`\`\n\n## Render the MP4\n\n\`\`\`bash\n${videoCommand}\n\`\`\`\n\nThen open:\n\n\`\`\`bash\nopen ${cliShellQuote(path.join(outputDir, 'launch-video.mp4'))}\n\`\`\`\n\n## What changed in the newer generator\n\nThe README and video are now product-story first. Public copy should explain the user moment and the simple loop. Source paths, confidence, and uncertainty stay in \`analysis.json\` / \`evidence.json\` instead of cluttering the README or video.\n`;
}

function openResultsScript(outputDir) {
  const files = [
    'README.proposed.md',
    'launch-copy.md',
    'understand-evidence.json',
    'storyboard.json',
    'remotion-preview.png',
    'remotion-brief.png',
    'remotion-loop.png',
    'remotion-cta.png',
    'launch-video.mp4',
  ];
  return `#!/usr/bin/env bash\nset -euo pipefail\nBASE=${cliShellQuote(outputDir)}\nfor file in ${files.map((file) => cliShellQuote(file)).join(' ')}; do\n  if [ -f "$BASE/$file" ]; then open "$BASE/$file"; fi\ndone\n`;
}

export async function buildExportKit(options) {
  const analysis = await buildStaticAnalysis(options);
  const outputDir = path.resolve(options.output || path.join(analysis.repo.path, '.repoglow'));
  const manifest = buildExportManifest({
    repoPath: analysis.repo.path,
    outputPackage: options.package,
    aiBackend: options.agent,
    allowRuntime: options.run,
    includedFiles: analysis.staticInspection.selectedFiles,
  });
  const codexRun = buildCodexRun({ repoPath: analysis.repo.path, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: analysis.staticInspection.selectedFiles });
  const narrative = inferNarrative(analysis);
  const storyboard = narrativeStoryboard(narrative);
  const remotionProps = { storyboard, narrative };
  const rendererRoot = path.resolve(new URL('..', import.meta.url).pathname);
  const propsFile = path.join(outputDir, 'remotion-props.json');
  const renderCommand = buildRemotionRenderCommand({
    rendererRoot,
    outputFile: path.join(outputDir, 'remotion-preview.png'),
    propsFile,
  });
  const framesCommand = buildRemotionFramesCommand({ rendererRoot, outputDir, propsFile });
  const videoCommand = buildRemotionVideoCommand({ rendererRoot, outputDir, propsFile });

  await mkdir(outputDir, { recursive: true });
  const writes = {
    'analysis.json': analysis,
    'evidence.json': analysis.evidence,
    'understand-evidence.json': analysis.understand,
    'storyboard.json': storyboard,
    'remotion-props.json': remotionProps,
    'export-manifest.json': manifest,
    'README.proposed.md': proposedReadme(analysis, narrative),
    'launch-copy.md': launchCopy(analysis, narrative),
    'diagram.mmd': mermaidDiagram(analysis, narrative),
    'codex-brief.txt': `${codexRun.cliCommand}\n\n${codexRun.prompt}\n`,
    'remotion-render-command.txt': `${renderCommand}\n`,
    'remotion-render-frames-command.txt': `${framesCommand}\n`,
    'remotion-render-video-command.txt': `${videoCommand}\n`,
    'VIEW_RESULTS.md': viewResultsGuide({ outputDir, videoCommand }),
    'open-results.sh': openResultsScript(outputDir),
  };

  await Promise.all(Object.entries(writes).map(([name, value]) => {
    const content = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return writeFile(path.join(outputDir, name), content);
  }));

  return {
    ok: true,
    source: analysis.repo.path,
    package: options.package,
    runtimeAllowed: Boolean(options.run),
    scannedFileCount: analysis.repo.scannedFileCount ?? analysis.files.length,
    focusFiles: analysis.exportManifest.includedFiles,
    outputDir,
    files: Object.keys(writes).map((name) => path.join(outputDir, name)),
    next: {
      reviewReadme: path.join(outputDir, 'README.proposed.md'),
      reviewEvidence: path.join(outputDir, 'evidence.json'),
      codexDryRun: codexRun.cliCommand,
      codexExecute: `${codexRun.cliCommand} --execute`,
      remotion: renderCommand,
      remotionFrames: path.join(outputDir, 'remotion-render-frames-command.txt'),
      remotionVideo: path.join(outputDir, 'remotion-render-video-command.txt'),
      viewResults: path.join(outputDir, 'VIEW_RESULTS.md'),
    },
    note: 'All files are proposed artifacts. Nothing was applied to the target project outside .repoglow/.',
  };
}

function formatFileList(files) {
  return files.map((file) => `  - ${file}`).join('\n');
}

function formatExportResult(result) {
  const focus = result.focusFiles.length ? result.focusFiles.join(', ') : 'none; the whole folder was used';
  return [
    'RepoGlow export complete.',
    `Source folder: ${result.source}`,
    `Static scan: ${result.scannedFileCount} files/folders, runtime ${result.runtimeAllowed ? 'allowed' : 'off'}`,
    `Package: ${result.package}`,
    `Advanced focus paths: ${focus}`,
    `Output folder: ${result.outputDir}`,
    'Generated:',
    formatFileList(result.files.map((file) => path.relative(result.outputDir, file))),
    'What to do next:',
    `  1. Review ${result.next.reviewReadme}`,
    `  2. Check evidence at ${result.next.reviewEvidence}`,
    `  3. View/re-render results with ${result.next.viewResults}`,
    '  4. If the drafts look sane, run the Codex command only when you want AI to rewrite/enrich them:',
    `     ${result.next.codexExecute}`,
    'Nothing was applied to the source repo outside .repoglow/.',
    'Use --json if you need machine-readable output.',
  ].join('\n');
}

function formatCodexResult(result) {
  if (result.dryRun) {
    return [
      'RepoGlow Codex dry run.',
      'No code was sent to Codex and no files were changed.',
      `Codex detected: ${result.codex.version}`,
      'RepoGlow already uses the whole folder as the source repo. --include is only an advanced focus hint.',
      'Prompt that would be sent:',
      result.prompt,
      'To actually run Codex, repeat the command with --execute:',
      `  ${result.cliCommand} --execute`,
      'Use --json if you need machine-readable output.',
    ].join('\n');
  }
  return `RepoGlow Codex execution finished with exit code ${result.code}.`;
}

function printResult(result, options, formatter) {
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else console.log(formatter(result));
}

function printHelp() {
  console.log(`RepoGlow CLI bridge

Usage:
  node scripts/repoglow-cli.mjs doctor
  node scripts/repoglow-cli.mjs analyze <repo> --json
  node scripts/repoglow-cli.mjs export <repo-folder> --package full --no-run
  node scripts/repoglow-cli.mjs codex <repo-folder> --package full --no-run
  node scripts/repoglow-cli.mjs export <repo-folder> --include src/App.jsx --no-run  # advanced focus hint

Safety:
  Codex execution is dry-run by default. Add --execute to actually spawn codex exec.
  Runtime capture is off by default. Add --run only when the target project can be run safely.
  The repo folder is the main input. --include is optional and only prioritizes specific files/folders.
  Export writes proposed assets under .repoglow/ unless --output is provided.
  Default output is human-readable. Add --json for machine-readable output.`);
}

async function runCodex(options) {
  const codex = findCodex();
  const run = buildCodexRun({ repoPath: options.repo, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: options.includeFiles });

  if (!codex.ok) throw new Error(`Codex CLI unavailable: ${codex.error}`);

  if (!options.execute) {
    return {
      dryRun: true,
      codex,
      command: run.command,
      cliCommand: run.cliCommand,
      prompt: run.prompt,
      note: 'Add --execute to spawn Codex. Dry-run is intentional so RepoGlow does not send code to an AI backend without consent.',
    };
  }

  await mkdir(path.resolve(options.output || '.repoglow'), { recursive: true });
  const child = spawn('codex', ['exec', '--full-auto', run.prompt], {
    cwd: path.resolve(options.repo),
    stdio: 'inherit',
    env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
  });

  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve({ executed: true, code });
      else reject(new Error(`Codex exited with status ${code}`));
    });
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  if (options.command === 'doctor') {
    const codex = findCodex();
    const cwdStat = await stat(process.cwd());
    const result = { ok: codex.ok && cwdStat.isDirectory(), codex, node: process.version, cwd: process.cwd(), dryRunDefault: true };
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  if (options.command === 'codex' || options.command === 'present') {
    const result = await runCodex(options);
    printResult(result, options, formatCodexResult);
    return;
  }

  if (options.command === 'export') {
    const result = await buildExportKit(options);
    printResult(result, options, formatExportResult);
    return;
  }

  if (options.command === 'analyze') {
    const analysis = await buildStaticAnalysis(options);
    if (options.output) {
      const outputPath = path.resolve(options.output);
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, JSON.stringify(analysis, null, 2));
      console.log(`Wrote ${outputPath}`);
    } else {
      console.log(JSON.stringify(analysis, null, 2));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
