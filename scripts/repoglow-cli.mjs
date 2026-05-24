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
} from '../src/repoglow.js';

const DEFAULT_PATH = process.cwd();
const VALID_COMMANDS = new Set(['doctor', 'analyze', 'present', 'codex', 'export']);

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

async function inspectRepo(repoPath, includeFiles = []) {
  const absolute = path.resolve(repoPath);
  const packageJson = await readJsonIfPresent(path.join(absolute, 'package.json'));
  const readmePath = path.join(absolute, 'README.md');
  const readme = await exists(readmePath) ? await readFile(readmePath, 'utf8') : '';
  const entries = await readdir(absolute, { withFileTypes: true }).catch(() => []);
  const visibleEntries = entries
    .filter((entry) => !['node_modules', '.git', 'dist', '.repoglow'].includes(entry.name))
    .slice(0, 18)
    .map((entry) => ({ name: entry.name, type: entry.isDirectory() ? 'dir' : 'file' }));
  const selectedFiles = await Promise.all((includeFiles ?? []).slice(0, 24).map(async (filePath) => {
    const relative = filePath.replace(/^\.\//, '');
    const absoluteFile = path.resolve(absolute, relative);
    const info = await stat(absoluteFile).catch(() => null);
    return {
      path: relative,
      kind: info?.isDirectory() ? 'selected dir' : 'selected file',
      signal: info ? `Explicit user scope, ${info.size} bytes` : 'Explicit user scope, path not found during shallow inspection',
      confidence: info ? 0.86 : 0.55,
      size: info?.size,
    };
  }));

  return {
    absolute,
    name: path.basename(absolute),
    packageName: packageJson?.name ?? null,
    scripts: packageJson?.scripts ?? {},
    dependencies: Object.keys(packageJson?.dependencies ?? {}),
    hasReadme: Boolean(readme),
    readmeFirstLine: readme.split('\n').find((line) => line.trim()) ?? '',
    visibleEntries,
    selectedFiles,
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

  return {
    ...base,
    repo: {
      ...base.repo,
      name: inspected.name,
      path: inspected.absolute,
      packageName: inspected.packageName,
      scripts: inspected.scripts,
      summary: inspected.packageName
        ? `${inspected.name} appears to be a ${inspected.packageName} project with ${Object.keys(inspected.scripts).length} npm scripts and ${inspected.dependencies.length} direct dependencies.`
        : `${inspected.name} was inspected locally; no package.json metadata was found.`,
    },
    files: [
      ...base.files,
      ...inspected.visibleEntries.slice(0, 8).map((entry) => ({
        path: entry.name,
        kind: entry.type,
        signal: entry.type === 'dir' ? 'Top-level source/context directory' : 'Top-level project artifact',
        confidence: 0.66,
      })),
    ],
    staticInspection: inspected,
  };
}

function proposedReadme(analysis) {
  return `# ${analysis.repo.name}\n\n${analysis.repo.summary}\n\n## RepoGlow launch summary\n\n- Package: ${analysis.repo.package.label}\n- Mode: ${analysis.repo.status}\n- Evidence score: ${analysis.repo.score}%\n- Runtime capture: ${analysis.exportManifest.runtimeAllowed ? 'allowed' : 'off by default'}\n\n## Evidence-backed claims\n\n${analysis.evidence.map((item) => `- ${item.claim} (${Math.round(item.confidence * 100)}%, source: ${item.source})`).join('\n')}\n\n## Proposed assets\n\n${analysis.artifacts.map((item) => `- ${item.title}: ${item.plain}`).join('\n')}\n`;
}

function mermaidDiagram(analysis) {
  return `flowchart LR\n  A[Choose source] --> B[Static analyzer]\n  B --> C[Evidence ledger]\n  C --> D[Export kit]\n  C --> E[Codex dry-run brief]\n  D --> F[README + diagram]\n  D --> G[Storyboard JSON]\n  G --> H[Remotion render: ${analysis.remotion.compositionId}]\n`;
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
  const renderCommand = buildRemotionRenderCommand({ outputDir: '.repoglow' });

  await mkdir(outputDir, { recursive: true });
  const writes = {
    'analysis.json': analysis,
    'evidence.json': analysis.evidence,
    'storyboard.json': DEFAULT_STORYBOARD,
    'export-manifest.json': manifest,
    'README.proposed.md': proposedReadme(analysis),
    'diagram.mmd': mermaidDiagram(analysis),
    'codex-brief.txt': `${codexRun.cliCommand}\n\n${codexRun.prompt}\n`,
    'remotion-render-command.txt': `${renderCommand}\n`,
  };

  await Promise.all(Object.entries(writes).map(([name, value]) => {
    const content = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return writeFile(path.join(outputDir, name), content);
  }));

  return {
    ok: true,
    outputDir,
    files: Object.keys(writes).map((name) => path.join(outputDir, name)),
    note: 'All files are proposed artifacts. Nothing was applied to the target project outside .repoglow/.',
  };
}

function printHelp() {
  console.log(`RepoGlow CLI bridge

Usage:
  node scripts/repoglow-cli.mjs doctor
  node scripts/repoglow-cli.mjs analyze <repo> --json
  node scripts/repoglow-cli.mjs export <repo> --package overview --include src/App.jsx --no-run
  node scripts/repoglow-cli.mjs codex <repo> --package launch --include src/App.jsx --execute

Safety:
  Codex execution is dry-run by default. Add --execute to actually spawn codex exec.
  Runtime capture is off by default. Add --run only when the target project can be run safely.
  --include can be repeated to prioritize individual files or folders.
  Export writes proposed assets under .repoglow/ unless --output is provided.`);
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
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (options.command === 'export') {
    const result = await buildExportKit(options);
    console.log(JSON.stringify(result, null, 2));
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
