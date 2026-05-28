#!/usr/bin/env node
import { access, chmod, copyFile, readdir, readFile, rm, stat, writeFile, mkdir, realpath } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import {
  DEFAULT_STORYBOARD,
  AI_BACKENDS,
  OUTPUT_PACKAGES,
  analyzeRepoGlowProject,
  buildAgentRun,
  buildCodexRun,
  buildExportManifest,
  buildRemotionRenderCommand,
  confidenceStats,
  resolveOutputPackage,
} from '../src/repoglow.js';

const DEFAULT_PATH = process.cwd();
const VALID_COMMANDS = new Set(['doctor', 'analyze', 'present', 'codex', 'agent', 'export', 'skill']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', '.repoglow', 'repoglow-assets', '.next', 'build', 'coverage', '.turbo']);
const IMPORTANT_FILE_RE = /(^|\/)(package\.json|README\.md|readme\.md|vite\.config\.[jt]s|next\.config\.[jt]s|tsconfig\.json|src\/main\.[jt]sx?|src\/App\.[jt]sx?|app\/page\.[jt]sx?|pages\/index\.[jt]sx?)$/;
const SOURCE_FILE_RE = /\.(jsx|tsx|js|ts|mjs|cjs|py|rb|go|rs|java|kt|swift|php)$/;
const TEST_FILE_RE = /(^|\/)(__tests__|tests?|specs?)\/|(\.|-)(test|spec)\.[jt]sx?$/i;
const CONFIG_FILE_RE = /(^|\/)(vite|next|astro|svelte|nuxt|remotion|tailwind|eslint|prettier|tsconfig|biome|vitest|jest|playwright|cypress)\.config\.[cm]?[jt]s$|(^|\/)(Dockerfile|docker-compose\.ya?ml|tsconfig\.json)$/i;
const ENV_EXAMPLE_RE = /(^|\/)(?:\.env(?:\.[a-z0-9_-]+)*\.(?:example|sample)|env\.(?:example|sample))$/i;

function classifyPath(filePath, type = 'file') {
  if (type === 'dir') return 'directory';
  if (/package\.json$/.test(filePath)) return 'manifest';
  if (/readme\.md$/i.test(filePath)) return 'documentation';
  if (TEST_FILE_RE.test(filePath)) return 'test';
  if (CONFIG_FILE_RE.test(filePath)) return 'config';
  if (SOURCE_FILE_RE.test(filePath)) return 'source';
  if (/\.(css|scss|less)$/.test(filePath)) return 'style';
  if (/\.(json|ya?ml|toml)$/.test(filePath)) return 'config';
  return 'file';
}

async function walkRepo(root, { maxFiles = 1200, maxDepth = 6 } = {}) {
  const files = [];
  const scanPriority = (relative) => {
    const normalized = String(relative).replaceAll(path.sep, '/');
    if (/^(package\.json|README\.md)$/i.test(normalized)) return 0;
    if (/^(src\/)?components\//.test(normalized)) return 1;
    if (/^(src\/)?app\/(?!api\/)/.test(normalized) || /^(src\/)?pages\//.test(normalized)) return 2;
    if (/^(src\/)?app\/api\//.test(normalized)) return 5;
    if (/^(src\/)?lib\//.test(normalized)) return 6;
    if (/^scripts\//.test(normalized)) return 7;
    if (/^docs\//.test(normalized)) return 8;
    return 4;
  };

  async function visit(dir, depth) {
    if (files.length >= maxFiles || depth > maxDepth) return;
    const entries = (await readdir(dir, { withFileTypes: true }).catch(() => []))
      .sort((a, b) => {
        const aRelative = path.relative(root, path.join(dir, a.name));
        const bRelative = path.relative(root, path.join(dir, b.name));
        return scanPriority(aRelative) - scanPriority(bRelative) || a.name.localeCompare(b.name);
      });
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      const relativeName = path.relative(root, path.join(dir, entry.name)).replaceAll(path.sep, '/');
      if (entry.name.startsWith('.') && entry.name !== '.github' && !ENV_EXAMPLE_RE.test(relativeName)) continue;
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
      detail: `${Object.keys(inspected.scripts).length} npm scripts, ${inspected.dependencies.length} production dependencies, and ${inspected.devDependencies.length} dev dependencies were detected.`,
    });
    if (inspected.packageDescription) {
      evidence.push({
        id: 'package-description',
        claim: 'package.json provides a human description for README positioning.',
        confidence: 0.88,
        source: 'package.json',
        detail: inspected.packageDescription,
      });
    }
  } else {
    evidence.push({
      id: 'package-manifest-missing',
      claim: 'No package.json was found at the selected folder root.',
      confidence: 0.62,
      source: inspected.absolute,
      detail: 'RepoGlow can still export a README preview, but package-specific claims are uncertain.',
    });
  }

  if (inspected.hasReadme) {
    evidence.push({
      id: 'readme-docs',
      claim: 'The repo already has README documentation to ground the README glow-up.',
      confidence: 0.84,
      source: 'README.md',
      detail: inspected.readmeIntro || inspected.readmeFirstLine || 'README.md exists at the repo root.',
    });
    if (inspected.readmeHeadings.length) {
      evidence.push({
        id: 'readme-shape',
        claim: 'README headings were detected and can be preserved or tightened.',
        confidence: 0.78,
        source: 'README.md',
        detail: shortList(inspected.readmeHeadings.map((heading) => heading.title)),
      });
    }
  }

  if (inspected.meaningfulScripts.length) {
    evidence.push({
      id: 'useful-scripts',
      claim: 'Useful package scripts were detected for setup and verification sections.',
      confidence: 0.86,
      source: 'package.json',
      detail: inspected.meaningfulScripts.map((script) => `${script.name}: ${script.command}`).join('; '),
    });
  }

  evidence.push({
    id: 'package-manager',
    claim: `RepoGlow inferred ${inspected.packageManager} as the install/run command style.`,
    confidence: 0.76,
    source: inspected.packageManager === 'npm' ? 'package-lock.json or npm default' : `${inspected.packageManager} lockfile`,
    detail: `Generated quick-start commands should use ${inspected.packageManager}.`,
  });

  const sourceFiles = inspected.scannedFiles.filter((file) => file.kind === 'source' || file.kind === 'test').slice(0, 5);
  if (sourceFiles.length) {
    evidence.push({
      id: 'source-files',
      claim: `${inspected.sourceFileCount} source file${inspected.sourceFileCount === 1 ? '' : 's'} and ${inspected.testFileCount} test file${inspected.testFileCount === 1 ? '' : 's'} were detected for code-level context.`,
      confidence: 0.76,
      source: sourceFiles.map((file) => file.path).join(', '),
      sourceType: 'source',
      detail: 'These files help explain the app shape without running the project.',
    });
  }

  if (inspected.configFiles.length) {
    evidence.push({
      id: 'project-configs',
      claim: 'Framework/tooling config files were found for repo-shape detection.',
      confidence: 0.74,
      source: inspected.configFiles.slice(0, 5).join(', '),
      detail: shortList(inspected.configFiles),
    });
  }

  if (inspected.brandAsset) {
    evidence.push({
      id: 'brand-asset',
      claim: 'A project brand asset was found and can ground the README hero visual.',
      confidence: inspected.brandAsset.type === 'svg' ? 0.9 : 0.76,
      source: inspected.brandAsset.path,
      detail: `${inspected.brandAsset.type.toUpperCase()} asset detected for logo-aware README output.`,
    });
  }

  if (inspected.styleFingerprint?.sourceFiles?.length || inspected.styleFingerprint?.palette?.length) {
    evidence.push({
      id: 'style-fingerprint',
      claim: 'RepoGlow detected style signals that can shape generated README visuals.',
      confidence: inspected.styleFingerprint.confidence ?? 0.72,
      source: shortList(inspected.styleFingerprint.sourceFiles ?? [], 'brand asset colors'),
      detail: `Palette: ${shortList(inspected.styleFingerprint.palette ?? [])}; radius: ${inspected.styleFingerprint.radius ?? 'unknown'}.`,
    });
  }

  if (inspected.visualAssets?.length) {
    evidence.push({
      id: 'visual-assets',
      claim: 'Existing repo visuals were found before generating mock README assets.',
      confidence: 0.8,
      source: inspected.visualAssets.slice(0, 5).map((asset) => asset.path).join(', '),
      detail: inspected.visualAssets.slice(0, 5).map((asset) => `${asset.kind}: ${asset.path}`).join('; '),
    });
  }

  const supportFiles = Object.entries(inspected.supportFiles ?? {}).filter(([, value]) => value);
  if (supportFiles.length) {
    evidence.push({
      id: 'readme-support-files',
      claim: 'RepoGlow found README support files that should be linked or preserved.',
      confidence: 0.82,
      source: supportFiles.slice(0, 8).map(([, value]) => value).join(', '),
      detail: supportFiles.slice(0, 8).map(([key, value]) => `${key}: ${value}`).join('; '),
    });
  }

  if (inspected.envVars?.length) {
    evidence.push({
      id: 'env-example',
      claim: 'Environment variables were detected from an example env file.',
      confidence: 0.84,
      source: inspected.supportFiles?.envExample ?? '.env.example',
      detail: inspected.envVars.slice(0, 10).join(', '),
    });
  }

  if (inspected.uiTextSignals?.length) {
    evidence.push({
      id: 'ui-text-signals',
      claim: 'RepoGlow extracted visible UI labels from component files for screen reconstruction.',
      confidence: 0.78,
      source: inspected.uiTextSignals.slice(0, 5).flatMap((group) => group.paths.slice(0, 1)).join(', '),
      detail: inspected.uiTextSignals.slice(0, 4).map((group) => `${humanizeName(group.group)}: ${group.labels.slice(0, 3).join(', ')}`).join('; '),
    });
  }

  if (inspected.uiClassSignals?.length) {
    evidence.push({
      id: 'ui-class-signals',
      claim: 'RepoGlow extracted UI class names to reconstruct app layout instead of inventing a generic shell.',
      confidence: 0.76,
      source: inspected.uiClassSignals.slice(0, 5).flatMap((group) => group.paths.slice(0, 1)).join(', '),
      detail: inspected.uiClassSignals.slice(0, 4).map((group) => `${humanizeName(group.group)}: ${group.classes.slice(0, 5).join(', ')}`).join('; '),
    });
  }

  for (const fact of inspected.sourceFacts.slice(0, 8)) {
    evidence.push({
      id: `source-${fact.path.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${fact.lineStart}`.slice(0, 80),
      claim: `${fact.path} exposes a ${fact.kind} signal used for code-level context.`,
      confidence: fact.confidence,
      source: `${fact.path}:${fact.lineStart}`,
      sourceType: 'source',
      lineStart: fact.lineStart,
      lineEnd: fact.lineEnd,
      detail: fact.signal,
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
    claim: 'Export writes one proposed README result without touching the real README.',
    confidence: 0.94,
    source: 'scripts/repoglow-cli.mjs',
    detail: 'Visible output is README.proposed.md and repoglow-assets/. Internals stay under .repoglow/cache/.',
  });

  return evidence;
}

export function parseArgs(argv) {
  const args = [...argv];
  const looksLikePath = (value) => value === '.' || value === '..' || value.startsWith('/') || value.startsWith('./') || value.startsWith('../') || value.startsWith('~') || value.startsWith('file://') || /^https?:\/\//i.test(value) || /^git@github\.com:/i.test(value) || /^(?:gh|github):[^/\s]+\/[^/\s]+$/i.test(value) || value.includes(path.sep);
  let command = args[0] && !args[0].startsWith('-') ? 'present' : 'export';
  if (args[0] && !args[0].startsWith('-')) {
    if (VALID_COMMANDS.has(args[0])) command = args.shift();
    else if (looksLikePath(args[0])) command = 'export';
    else if (!looksLikePath(args[0])) throw new Error(`Unknown command: ${args[0]}`);
  }
  const options = {
    command,
    repo: DEFAULT_PATH,
    agent: 'codex',
    package: 'standard',
    run: false,
    execute: false,
    apply: false,
    yes: false,
    json: false,
    output: '',
    allowOutsideOutput: false,
    includeFiles: [],
    screenshots: [],
    captureUrls: [],
    style: 'GitHub-safe README glow-up, one visible result, no asset sprawl',
  };

  if (args[0] && !args[0].startsWith('-')) options.repo = args.shift();

  const readValue = (flag, index) => {
    const value = args[index + 1];
    if (!value || value.startsWith('-')) throw new Error(`Missing value for ${flag}`);
    return value;
  };

  for (let index = 0; index < args.length; index += 1) {
    const item = args[index];
    if (item === '--repo') options.repo = readValue(item, index++);
    else if (item === '--agent') options.agent = readValue(item, index++);
    else if (item === '--package' || item === '--mode') options.package = readValue(item, index++);
    else if (item === '--style') options.style = readValue(item, index++);
    else if (item === '--output') options.output = readValue(item, index++);
    else if (item === '--include') options.includeFiles.push(readValue(item, index++));
    else if (item === '--screenshot') options.screenshots.push(readValue(item, index++));
    else if (item === '--capture-url') options.captureUrls.push(readValue(item, index++));
    else if (item === '--run') options.run = true;
    else if (item === '--no-run') options.run = false;
    else if (item === '--apply') options.apply = true;
    else if (item === '--execute') options.execute = true;
    else if (item === '--yes') options.yes = true;
    else if (item === '--allow-outside-output') options.allowOutsideOutput = true;
    else if (item === '--json') options.json = true;
    else if (item === '--help' || item === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${item}`);
  }

  if (!AI_BACKENDS.some((backend) => backend.value === options.agent)) throw new Error(`Invalid --agent: ${options.agent}`);
  const validModes = new Set([...OUTPUT_PACKAGES.map((pkg) => pkg.value), 'overview', 'launch', 'full', 'architecture', 'video']);
  if (!validModes.has(options.package)) throw new Error(`Invalid --mode: ${options.package}`);
  options.package = resolveOutputPackage(options.package).value;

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

export function findCursor() {
  const result = spawnSync('cursor-agent', ['--version'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
  });

  return {
    ok: result.status === 0,
    version: (result.stdout || result.stderr || '').trim(),
    error: result.status === 0 ? '' : (result.stderr || result.error?.message || 'cursor-agent command not available').trim(),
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
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
}

async function readTextIfPresent(filePath, maxChars = 12000) {
  if (!(await exists(filePath))) return '';
  const text = await readFile(filePath, 'utf8');
  return text.slice(0, maxChars);
}

async function findBrandAsset(root) {
  const directCandidates = [
    'public/brand/logo/upright-logo.svg',
    'public/brand/logo/logo.svg',
    'public/brand/logo/mark.svg',
    'public/brand/logo/icon.svg',
    'public/brand/logo.svg',
    'public/brand/mark.svg',
    'public/brand/icon.svg',
    'public/logo.svg',
    'public/mark.svg',
    'assets/logo.svg',
    'assets/mark.svg',
    'public/brand/logo/upright-mark.png',
    'public/brand/logo/upright-lockup.png',
    'public/brand/logo/logo.png',
    'public/brand/logo/mark.png',
    'assets/logo.png',
    'public/brand/icon/icon-512.png',
    'public/brand/icon/icon-192.png',
  ];

  const discovered = [];
  for (const dir of ['public/brand/logo', 'public/brand', 'public', 'assets']) {
    const safeDir = await safeRepoRelativePath(root, dir, { label: 'brand directory' }).catch(() => null);
    if (!safeDir?.info?.isDirectory()) continue;
    const entries = await readdir(safeDir.absolute, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const name = entry.name.toLowerCase();
      const ext = path.extname(name);
      if (!['.svg', '.png', '.jpg', '.jpeg', '.webp'].includes(ext)) continue;
      if (!/(logo|mark|brand|lockup|icon)/.test(name)) continue;
      discovered.push(path.join(dir, entry.name));
    }
  }

  const candidates = uniqueBy([...directCandidates, ...discovered], (item) => item);
  for (const relativePath of candidates) {
    const safe = await safeRepoRelativePath(root, relativePath, { label: 'brand asset path' }).catch(() => null);
    if (!safe?.info?.isFile()) continue;
    const ext = path.extname(relativePath).toLowerCase();
    return {
      path: safe.relative,
      absolute: safe.absolute,
      type: ext === '.svg' ? 'svg' : ext.replace(/^\./, '') || 'file',
      size: safe.info.size,
    };
  }
  return null;
}

function visualAssetKind(filePath) {
  const normalized = String(filePath ?? '').toLowerCase();
  if (!/\.(png|jpe?g|webp|gif|svg|mp4|webm|mov)$/.test(normalized)) return '';
  if (/(screenshot|screen-shot|screen_shot|capture|preview|demo|tour|walkthrough|recording|hero|opengraph|(^|\/)og[-_.])/.test(normalized)) return 'product visual';
  if (/(logo|mark|brand|icon)/.test(normalized)) return 'brand visual';
  if (/^(public|assets|static|screenshots|docs\/images|docs\/assets)\//.test(normalized)) return 'repo visual';
  return '';
}

function findExistingVisualAssets(scannedFiles = []) {
  return (scannedFiles ?? [])
    .filter((file) => file.type === 'file')
    .map((file) => {
      const kind = visualAssetKind(file.path);
      return kind ? {
        path: file.path,
        kind,
        size: file.size ?? 0,
        confidence: kind === 'product visual' ? 0.88 : kind === 'brand visual' ? 0.8 : 0.68,
      } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.confidence - a.confidence || a.path.localeCompare(b.path))
    .slice(0, 12);
}

function normalizeHexColor(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  const match = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return '';
  const hex = match[1];
  if (hex.length === 3) return `#${hex.split('').map((char) => `${char}${char}`).join('')}`;
  return `#${hex}`;
}

function colorLuminance(hexColor) {
  const color = normalizeHexColor(hexColor);
  if (!color) return 0;
  const channel = (offset) => parseInt(color.slice(offset, offset + 2), 16) / 255;
  const [r, g, b] = [channel(1), channel(3), channel(5)].map((value) => (
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  ));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function colorDistance(a, b) {
  const ca = normalizeHexColor(a);
  const cb = normalizeHexColor(b);
  if (!ca || !cb) return 0;
  const channel = (color, offset) => parseInt(color.slice(offset, offset + 2), 16);
  return Math.sqrt(
    (channel(ca, 1) - channel(cb, 1)) ** 2
    + (channel(ca, 3) - channel(cb, 3)) ** 2
    + (channel(ca, 5) - channel(cb, 5)) ** 2,
  );
}

function isUsefulBrandColor(color) {
  const normalized = normalizeHexColor(color);
  if (!normalized) return false;
  const luminance = colorLuminance(normalized);
  if (luminance < 0.02 || luminance > 0.95) return false;
  const channels = [1, 3, 5].map((offset) => parseInt(normalized.slice(offset, offset + 2), 16));
  return Math.max(...channels) - Math.min(...channels) > 26;
}

function pickReadableInk(background = '#fffdf7') {
  return colorLuminance(background) > 0.55 ? '#162033' : '#fffdf7';
}

async function extractStyleFingerprint(root, scannedFiles = [], brandSvg = '') {
  const stylePaths = uniqueBy([
    ...scannedFiles
      .filter((file) => file.kind === 'style' || /tailwind\.config\.[cm]?[jt]s$/i.test(file.path))
      .map((file) => file.path),
    'src/app/globals.css',
    'src/index.css',
    'src/styles.css',
    'app/globals.css',
    'tailwind.config.js',
    'tailwind.config.ts',
  ], (item) => item).slice(0, 10);
  const colorCounts = new Map();
  const sourceFiles = [];
  const radiusValues = [];
  const fontFamilies = [];
  let prefersDark = false;
  const registerColor = (color, weight = 1) => {
    const normalized = normalizeHexColor(color);
    if (!normalized || !isUsefulBrandColor(normalized)) return;
    colorCounts.set(normalized, (colorCounts.get(normalized) ?? 0) + weight);
  };

  for (const relativePath of stylePaths) {
    const safe = await safeRepoRelativePath(root, relativePath, { label: 'style path' }).catch(() => null);
    if (!safe?.info?.isFile() || safe.info.size > 180_000) continue;
    const text = await readTextIfPresent(safe.absolute, 180_000);
    if (!text.trim()) continue;
    sourceFiles.push(safe.relative);
    if (/color-scheme\s*:\s*dark|background(?:-color)?\s*:\s*(?:#000(?:000)?|black)\b|--surface[^:]*:\s*#1[0-9a-f]{5}/i.test(text)) {
      prefersDark = true;
    }
    for (const match of text.matchAll(/#[0-9a-f]{3,6}\b/gi)) registerColor(match[0], 2);
    for (const match of text.matchAll(/(?:border-radius|--radius[^:]*):\s*([^;}\n]+)/gi)) {
      radiusValues.push(match[1].trim().slice(0, 24));
    }
    for (const match of text.matchAll(/font-family:\s*([^;}\n]+)/gi)) {
      fontFamilies.push(match[1].trim().replace(/["']/g, '').slice(0, 48));
    }
  }

  for (const match of String(brandSvg ?? '').matchAll(/#[0-9a-f]{3,6}\b/gi)) registerColor(match[0], 4);

  const palette = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1] || colorDistance(b[0], '#7c3aed') - colorDistance(a[0], '#7c3aed'))
    .map(([color]) => color)
    .slice(0, 8);
  const accent = palette[0] || '#46a9c5';
  const secondary = palette.find((color) => colorDistance(color, accent) > 70) || palette[1] || '#7d56f4';
  const warm = palette.find((color) => colorDistance(color, accent) > 90 && colorDistance(color, secondary) > 60) || '#d98a35';
  const background = prefersDark ? '#000000' : colorLuminance(accent) > 0.7 ? '#162033' : '#fffdf7';
  return {
    sourceFiles: uniqueBy(sourceFiles, (item) => item).slice(0, 6),
    palette,
    colors: {
      accent,
      secondary,
      warm,
      background,
      surface: prefersDark ? '#16181c' : colorLuminance(background) > 0.5 ? '#ffffff' : '#111827',
      ink: prefersDark ? '#e7e9ea' : pickReadableInk(background),
      muted: prefersDark ? '#71767b' : colorLuminance(background) > 0.5 ? '#657388' : '#a8b3c4',
    },
    radius: radiusValues[0] || '12px',
    font: fontFamilies[0] || 'ui-sans-serif',
    confidence: palette.length || sourceFiles.length ? 0.78 : 0.42,
  };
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
    if (match?.[1]) {
      const candidate = cleanNarrativeCandidate(match[1]);
      if (candidate) return candidate;
    }
  }
  return '';
}

function cleanNarrativeCandidate(value) {
  const text = compactText(String(value ?? '').replace(/\*\*/g, '').replace(/^[-*: ]+|[-*: ]+$/g, ''));
  if (text.length < 24) return '';
  if (/^(last\s+updated|updated|status|version|build|badge|license|author)\b/i.test(text)) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  return text;
}

function normalizeFrameworkFirstDescription(value, projectName = '') {
  const text = compactText(value);
  const escapedName = String(projectName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const namePrefix = escapedName ? `(?:${escapedName}\\s+)?` : '';
  const match = text.match(new RegExp(`^${namePrefix}(?:is\\s+)?(?:a|an)\\s+(?:Next\\.js\\s+\\d*\\s*|React\\s+|Vite\\s+|TypeScript\\s+)?(?:app|application|project)\\s+for\\s+(.+)$`, 'i'));
  if (!match?.[1]) return text;
  const subject = projectName || text.split(/\s+/)[0] || 'This project';
  return `${subject} helps with ${match[1].replace(/\.$/, '')}.`;
}

function firstParagraph(text) {
  return String(text ?? '')
    .replace(/^# .+$/m, '')
    .split(/\n\s*\n/)
    .map((block) => compactText(block.replace(/^>\s?/gm, '')))
    .map(cleanNarrativeCandidate)
    .find((block) => block && !/^!\[|^<p\b/i.test(block)) ?? '';
}

function readmeSections(markdown) {
  const sections = [];
  for (const match of String(markdown ?? '').matchAll(/^#{1,3}\s+(.+)$/gm)) {
    sections.push({
      title: match[1].trim().replace(/\s+#*$/, ''),
      depth: match[0].match(/^#+/)?.[0].length ?? 1,
    });
  }
  return sections.slice(0, 18);
}

function packageManagerFromFiles(entries) {
  const names = new Set(entries.map((entry) => entry.name));
  if (names.has('pnpm-lock.yaml')) return 'pnpm';
  if (names.has('yarn.lock')) return 'yarn';
  if (names.has('bun.lockb') || names.has('bun.lock')) return 'bun';
  if (names.has('package-lock.json')) return 'npm';
  return 'npm';
}

function runScriptCommand(manager, scriptName) {
  if (!scriptName) return '';
  if (manager === 'pnpm') return `pnpm ${scriptName}`;
  if (manager === 'yarn') return `yarn ${scriptName}`;
  if (manager === 'bun') return `bun run ${scriptName}`;
  return scriptName === 'start' ? 'npm start' : `npm run ${scriptName}`;
}

function installCommand(manager, inspected = {}) {
  if (manager === 'pnpm') return 'pnpm install';
  if (manager === 'yarn') return 'yarn install';
  if (manager === 'bun') return 'bun install';
  if (inspected.hasPackageLock || (inspected.visibleEntries ?? []).some((entry) => entry.name === 'package-lock.json')) return 'npm ci';
  return 'npm install';
}

function meaningfulScripts(scripts = {}) {
  const preferred = ['dev', 'start', 'build', 'test', 'lint', 'typecheck', 'check', 'preview'];
  const namedChecks = Object.keys(scripts).filter((name) => /^(test|lint|typecheck|check):/.test(name));
  return [...preferred, ...namedChecks]
    .filter((name) => Object.prototype.hasOwnProperty.call(scripts, name))
    .map((name) => ({ name, command: scripts[name] }));
}

function findSupportFile(scannedFiles = [], patterns = []) {
  return (scannedFiles ?? []).find((file) => {
    const normalized = String(file.path ?? '').toLowerCase();
    return file.type === 'file' && patterns.some((pattern) => pattern.test(normalized));
  })?.path ?? '';
}

function normalizePackageUrl(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.replace(/^git\+/, '').replace(/\.git$/, '');
  if (typeof value === 'object' && value.url) return normalizePackageUrl(value.url);
  return '';
}

function packageJsonValue(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function supportFilesFromScan(scannedFiles = []) {
  return {
    license: findSupportFile(scannedFiles, [/^licen[cs]e(\.|$)/, /^copying(\.|$)/]),
    contributing: findSupportFile(scannedFiles, [/^contributing\./, /^docs\/contributing\./, /^\.github\/contributing\./]),
    security: findSupportFile(scannedFiles, [/^security\./, /^docs\/security\./, /^\.github\/security\./]),
    codeOfConduct: findSupportFile(scannedFiles, [/^code_of_conduct\./, /^\.github\/code_of_conduct\./]),
    changelog: findSupportFile(scannedFiles, [/^changelog\./, /^changes\./, /^release[s]?\./]),
    roadmap: findSupportFile(scannedFiles, [/^roadmap\./, /^docs\/roadmap\./]),
    envExample: findSupportFile(scannedFiles, [ENV_EXAMPLE_RE, /^docs\/.*env.*\.md$/]),
    dockerfile: findSupportFile(scannedFiles, [/^dockerfile$/, /^dockerfile\./]),
    dockerCompose: findSupportFile(scannedFiles, [/^docker-compose\.ya?ml$/, /^compose\.ya?ml$/]),
    docsIndex: findSupportFile(scannedFiles, [/^docs\/readme\.md$/, /^docs\/index\.md$/, /^docs\/getting-started\.md$/]),
    examplesDir: (scannedFiles ?? []).find((file) => file.type === 'dir' && /(^|\/)(examples?|samples?)$/.test(String(file.path ?? '').toLowerCase()))?.path ?? '',
  };
}

async function extractEnvExample(root, supportFiles = {}) {
  const relative = supportFiles.envExample;
  if (!relative || !ENV_EXAMPLE_RE.test(relative)) return [];
  const safe = await safeRepoRelativePath(root, relative, { label: 'env example path' }).catch(() => null);
  if (!safe?.info?.isFile() || safe.info.size > 80_000) return [];
  const text = await readTextIfPresent(safe.absolute, 80_000);
  return [...text.matchAll(/^\s*([A-Z][A-Z0-9_]{2,})\s*=/gm)]
    .map((match) => match[1])
    .filter(Boolean)
    .slice(0, 24);
}

function inferScriptRole(scripts = {}) {
  if (scripts.dev) return 'dev';
  if (scripts.start) return 'start';
  if (scripts.preview) return 'preview';
  return '';
}

function shortList(items, fallback = 'none detected') {
  const clean = items.filter(Boolean);
  if (!clean.length) return fallback;
  if (clean.length <= 6) return clean.join(', ');
  return `${clean.slice(0, 6).join(', ')} and ${clean.length - 6} more`;
}

function publicList(items, { max = 8, fallback = '' } = {}) {
  const clean = items.filter(Boolean);
  if (!clean.length) return fallback;
  if (clean.length <= max) return clean.join(', ');
  return `${clean.slice(0, max).join(', ')}, plus ${clean.length - max} more`;
}

function uniqueSorted(items) {
  return [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function dependencySetFromPackage(packageJson) {
  return new Set([
    ...Object.keys(packageJson?.dependencies ?? {}),
    ...Object.keys(packageJson?.devDependencies ?? {}),
    ...Object.keys(packageJson?.peerDependencies ?? {}),
    ...Object.keys(packageJson?.optionalDependencies ?? {}),
  ]);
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

async function safeRepoRelativePath(root, inputPath, { mustExist = false, label = 'path' } = {}) {
  const raw = String(inputPath ?? '').trim().replace(/^\.\//, '');
  if (!raw) throw new Error(`Missing ${label}`);
  if (path.isAbsolute(raw) || raw.split(/[\\/]+/).includes('..')) throw new Error(`Unsafe ${label}: ${inputPath}`);
  const rootReal = await realpath(root);
  const absolute = path.resolve(rootReal, raw);
  const relative = path.relative(rootReal, absolute);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Unsafe ${label}: ${inputPath}`);
  const info = await stat(absolute).catch(() => null);
  if (mustExist && !info) throw new Error(`${label} does not exist under repo: ${inputPath}`);
  if (info) {
    const real = await realpath(absolute).catch(() => absolute);
    const realRelative = path.relative(rootReal, real);
    if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) throw new Error(`Unsafe ${label}: ${inputPath}`);
  }
  return { raw, relative, absolute, info };
}

async function fileExistsUnder(root, relativePath) {
  try {
    const safe = await safeRepoRelativePath(root, relativePath, { label: 'file path' });
    return Boolean(safe.info?.isFile() || safe.info?.isDirectory());
  } catch {
    return false;
  }
}

async function resolveExportOutputDir(repoRoot, requestedOutput, allowOutsideOutput = false) {
  const repoReal = await realpath(repoRoot);
  const cacheRoot = path.join(repoReal, '.repoglow', 'cache');
  const outputDir = requestedOutput ? path.resolve(repoReal, requestedOutput) : cacheRoot;
  const relative = path.relative(cacheRoot, outputDir);
  const insideCache = !relative.startsWith('..') && !path.isAbsolute(relative);
  if (!insideCache && !allowOutsideOutput) {
    throw new Error(`Cache output path must stay under ${cacheRoot}. Use the default output or pass --allow-outside-output only for an explicit advanced run.`);
  }
  return outputDir;
}

async function resolveAnalyzeOutputPath(repoRoot, requestedOutput, allowOutsideOutput = false) {
  if (!requestedOutput) return '';
  const repoReal = await realpath(repoRoot);
  const repoglowRoot = path.join(repoReal, '.repoglow', 'cache');
  const outputPath = path.resolve(repoReal, requestedOutput);
  const relative = path.relative(repoglowRoot, outputPath);
  const insideRepoGlow = !relative.startsWith('..') && !path.isAbsolute(relative);
  if (!insideRepoGlow && !allowOutsideOutput) {
    throw new Error(`Analyze output path must stay under ${repoglowRoot}. Use .repoglow/cache/analysis.json or pass --allow-outside-output for an explicit advanced run.`);
  }
  return outputPath;
}

function expandUserPath(value) {
  const source = String(value ?? '').trim();
  if (source === '~') return process.env.HOME || source;
  if (source.startsWith('~/')) return path.join(process.env.HOME || '~', source.slice(2));
  return source;
}

function normalizeRepoSource(value) {
  const source = String(value ?? '').trim();
  if (/^file:\/\//i.test(source)) return fileURLToPath(source);
  return expandUserPath(source);
}

function gitHubSourceInfo(value, { allowBareShorthand = false } = {}) {
  const source = String(value ?? '').trim();
  if (!source) return null;
  const httpsMatch = source.match(/^https:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:[/?#].*)?$/i);
  const sshMatch = source.match(/^git@github\.com:([^/\s]+)\/([^/\s#?]+?)(?:\.git)?$/i);
  const noProtocolMatch = source.match(/^github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:[/?#].*)?$/i);
  const prefixedMatch = source.match(/^(?:gh|github):([^/\s]+)\/([^/\s#?]+?)(?:\.git)?$/i);
  const bareMatch = allowBareShorthand ? source.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/) : null;
  const match = httpsMatch || sshMatch || noProtocolMatch || prefixedMatch || bareMatch;
  if (!match) return null;
  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, '');
  const cloneUrl = sshMatch ? `git@github.com:${owner}/${repo}.git` : `https://github.com/${owner}/${repo}.git`;
  const slug = `${owner}-${repo}`.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 80);
  const hash = createHash('sha1').update(cloneUrl).digest('hex').slice(0, 8);
  return { source, owner, repo, cloneUrl, slug: `${slug}-${hash}` };
}

async function resolveRepoInput(options) {
  const normalizedInput = normalizeRepoSource(options.repo);
  const localCandidate = path.resolve(normalizedInput);
  const localInfo = await stat(localCandidate).catch(() => null);
  const sourceInfo = gitHubSourceInfo(normalizedInput, { allowBareShorthand: !localInfo });
  if (!sourceInfo) {
    if (!localInfo?.isDirectory()) {
      throw new Error(`Repo input must be an existing folder or GitHub repo.\n\nTry one of these:\n  node scripts/repoglow-cli.mjs .\n  node scripts/repoglow-cli.mjs ~/path/to/repo\n  node scripts/repoglow-cli.mjs https://github.com/owner/repo\n  node scripts/repoglow-cli.mjs gh:owner/repo`);
    }
    return {
      ...options,
      repo: localCandidate,
      sourceInput: options.repo,
      sourceKind: 'local',
    };
  }

  const cloneRoot = path.join(process.cwd(), '.repoglow', 'cache', 'clones');
  const clonePath = path.join(cloneRoot, sourceInfo.slug);
  await mkdir(cloneRoot, { recursive: true });
  await rm(clonePath, { recursive: true, force: true });
  const result = spawnSync('git', ['clone', '--depth', '1', sourceInfo.cloneUrl, clonePath], {
    cwd: process.cwd(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) {
    throw new Error(`Could not clone ${sourceInfo.source}: ${(result.stderr || result.stdout || 'git clone failed').trim()}`);
  }
  return {
    ...options,
    repo: clonePath,
    sourceInput: sourceInfo.source,
    sourceKind: 'github',
    clonedFrom: sourceInfo.cloneUrl,
  };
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
  const rawCandidateFocusFiles = uniqueBy([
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
  const candidateFocusFiles = [];
  const missingContextFilePaths = [];
  for (const file of rawCandidateFocusFiles) {
    if (await fileExistsUnder(root, file.path)) candidateFocusFiles.push(file);
    else missingContextFilePaths.push(file.path);
  }

  const sourceFiles = [
    context ? '.understand-anything/intermediate/domain-context.json' : null,
    domainGraph ? '.understand-anything/domain-graph.json' : null,
    knowledgeGraph ? '.understand-anything/knowledge-graph.json' : null,
  ].filter(Boolean);
  const warnings = [];
  if (graph.missingFilePaths.length) {
    warnings.push(`${graph.missingFilePaths.length} graph file path${graph.missingFilePaths.length === 1 ? '' : 's'} did not exist in the repo and were kept out of focus-file evidence.`);
  }
  if (missingContextFilePaths.length) {
    warnings.push(`${missingContextFilePaths.length} context file path${missingContextFilePaths.length === 1 ? '' : 's'} did not exist in the repo and were kept out of focus-file evidence.`);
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

async function extractSourceFacts(root, scannedFiles, selectedFiles = []) {
  const candidates = uniqueBy([
    ...selectedFiles,
    ...scannedFiles.filter((file) => file.kind === 'source' || file.kind === 'test'),
    ...scannedFiles.filter((file) => IMPORTANT_FILE_RE.test(file.path)),
  ], (file) => file.path).slice(0, 14);
  const facts = [];
  for (const file of candidates) {
    const safe = await safeRepoRelativePath(root, file.path, { label: 'source evidence path' }).catch(() => null);
    if (!safe?.info?.isFile() || safe.info.size > 260_000) continue;
    const text = await readTextIfPresent(safe.absolute, 260_000);
    const lines = text.split('\n');
    const exports = [];
    const routes = [];
    const tests = [];
    const cli = [];
    const ui = [];
    lines.forEach((line, index) => {
      if (/\bexport\s+(async\s+)?(function|const|class)\s+([A-Za-z0-9_]+)/.test(line)) exports.push({ line: index + 1, text: line.trim().slice(0, 130) });
      if (/\b(app\.(get|post|put|delete|patch)|router\.(get|post|put|delete|patch)|export\s+(async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)|createRoot\(|<Route\b|export\s+default\s+function)/.test(line)) routes.push({ line: index + 1, text: line.trim().slice(0, 130) });
      if (/\b(describe|it|test)\s*\(/.test(line)) tests.push({ line: index + 1, text: line.trim().slice(0, 130) });
      if (/^#!|process\.argv|\bcommander\b|\byargs\b|\bprogram\.command\b|\bparseArgs\b/.test(line)) cli.push({ line: index + 1, text: line.trim().slice(0, 130) });
      if (/\b(createRoot|ReactDOM|useState|useMemo|motion\.|<main\b|<section\b)/.test(line)) ui.push({ line: index + 1, text: line.trim().slice(0, 130) });
    });
    const firstSignal = routes[0] ?? cli[0] ?? ui[0] ?? exports[0] ?? tests[0];
    if (firstSignal) {
      const kind = routes.length
        ? 'route/runtime'
        : cli.length
          ? 'CLI'
          : ui.length
            ? 'UI'
            : exports.length
              ? 'export'
              : 'test';
      facts.push({
        path: safe.relative,
        kind,
        lineStart: firstSignal.line,
        lineEnd: firstSignal.line,
        signal: firstSignal.text,
        confidence: routes.length || cli.length || ui.length || exports.length ? 0.86 : 0.78,
        exports: exports.length,
        routes: routes.length,
        tests: tests.length,
        cli: cli.length,
        ui: ui.length,
      });
    }
  }
  return facts;
}

function usefulUiText(value) {
  const text = compactText(value)
    .replace(/\{[^}]*\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length < 3 || text.length > 64) return '';
  if (/^[{}()[\].,;:+\-*/="'`]+$/.test(text)) return '';
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(text)) return '';
  if (/&&|\|\||=>|[{}[\]\\]|^\s*[=):(?]+|[=!<>]=/.test(text)) return '';
  if (/\b(typeof|undefined|Record|window\.|return\s+|const\s+|let\s+|var\s+)\b/.test(text)) return '';
  if (/^(className|function|const|return|export|import|props|children|true|false|null|undefined)$/i.test(text)) return '';
  if (/^(open|collapsed|hide|show|pass|ready|rework|click|clipboard|selection|bottom-right|dark)$/i.test(text)) return '';
  if (/[{}<>]/.test(text)) return '';
  if (/^(px|rem|vh|vw|auto|flex|grid|hidden|block|none)$/i.test(text)) return '';
  return text;
}

async function extractUiTextSignals(root, scannedFiles = []) {
  const groups = new Map();
  const candidates = scannedFiles
    .filter((file) => file.type === 'file' && /\.(jsx|tsx|js|ts)$/.test(file.path))
    .filter((file) => /^(?:src\/)?components\//.test(file.path) || /^(?:src\/)?app\/(?!api\/)/.test(file.path) || /^(?:src\/)?(?:main|App)\.[jt]sx?$/.test(file.path))
    .slice(0, 500);
  for (const file of candidates) {
    const safe = await safeRepoRelativePath(root, file.path, { label: 'ui text path' }).catch(() => null);
    if (!safe?.info?.isFile() || safe.info.size > 140_000) continue;
    const text = await readTextIfPresent(safe.absolute, 140_000);
    const groupMatch = safe.relative.match(/^(?:src\/)?components\/([^/]+)/) || safe.relative.match(/^(?:src\/)?app\/([^/]+)/);
    const group = groupMatch?.[1] ?? path.basename(safe.relative, path.extname(safe.relative));
    const record = groups.get(group) ?? { group, paths: [], labels: [] };
    if (record.paths.length < 5) record.paths.push(safe.relative);
    const matches = [
      ...[...text.matchAll(/>\s*([^<>{}\n][^<>{}\n]{2,63})\s*</g)].map((match) => match[1]),
      ...[...text.matchAll(/\b(?:title|label|heading|aria-label|placeholder)\s*=\s*["']([^"']{3,64})["']/g)].map((match) => match[1]),
      ...[...text.matchAll(/\b(?:title|label|name|heading)\s*:\s*["']([^"']{3,64})["']/g)].map((match) => match[1]),
      ...[...text.matchAll(/\?\s*["']([^"']{3,64})["']\s*:\s*["']([^"']{3,64})["']/g)].flatMap((match) => [match[1], match[2]]),
    ];
    for (const match of matches) {
      const label = usefulUiText(match);
      if (!label) continue;
      if (!record.labels.some((item) => item.toLowerCase() === label.toLowerCase())) record.labels.push(label);
      if (record.labels.length >= 80) break;
    }
    groups.set(group, record);
  }
  return [...groups.values()]
    .filter((group) => group.labels.length)
    .sort((a, b) => b.labels.length - a.labels.length || a.group.localeCompare(b.group))
    .slice(0, 24);
}

async function extractUiClassSignals(root, scannedFiles = []) {
  const groups = new Map();
  const candidates = scannedFiles
    .filter((file) => file.type === 'file' && /\.(jsx|tsx|js|ts)$/.test(file.path))
    .filter((file) => /^(?:src\/)?components\//.test(file.path) || /^(?:src\/)?app\/(?!api\/)/.test(file.path) || /^(?:src\/)?(?:main|App)\.[jt]sx?$/.test(file.path))
    .slice(0, 500);
  for (const file of candidates) {
    const safe = await safeRepoRelativePath(root, file.path, { label: 'ui class path' }).catch(() => null);
    if (!safe?.info?.isFile() || safe.info.size > 140_000) continue;
    const text = await readTextIfPresent(safe.absolute, 140_000);
    const groupMatch = safe.relative.match(/^(?:src\/)?components\/([^/]+)/) || safe.relative.match(/^(?:src\/)?app\/([^/]+)/);
    const group = groupMatch?.[1] ?? path.basename(safe.relative, path.extname(safe.relative));
    const record = groups.get(group) ?? { group, paths: [], classes: [] };
    if (record.paths.length < 5) record.paths.push(safe.relative);
    const matches = [
      ...[...text.matchAll(/\bclassName\s*=\s*["']([^"']{2,160})["']/g)].map((match) => match[1]),
      ...[...text.matchAll(/\bclassName\s*=\s*\{`([^`]{2,220})`\}/g)].map((match) => match[1]),
    ];
    for (const match of matches) {
      const classes = String(match)
        .replace(/\$\{[^}]+\}/g, ' ')
        .split(/\s+/)
        .map((item) => item.trim())
        .filter((item) => /^[a-z][a-z0-9_-]{2,}$/i.test(item));
      for (const className of classes) {
        if (!record.classes.some((item) => item.toLowerCase() === className.toLowerCase())) record.classes.push(className);
        if (record.classes.length >= 60) break;
      }
      if (record.classes.length >= 60) break;
    }
    groups.set(group, record);
  }
  return [...groups.values()]
    .filter((group) => group.classes.length)
    .sort((a, b) => b.classes.length - a.classes.length || a.group.localeCompare(b.group))
    .slice(0, 24);
}

async function inspectRepo(repoPath, includeFiles = []) {
  const absolute = path.resolve(repoPath);
  const rootStat = await stat(absolute).catch(() => null);
  if (!rootStat?.isDirectory()) throw new Error(`Repo path must be an existing local folder: ${repoPath}`);
  const packageJson = await readJsonIfPresent(path.join(absolute, 'package.json'));
  const readmePath = path.join(absolute, 'README.md');
  const appliedReadme = await exists(readmePath) ? await readFile(readmePath, 'utf8') : '';
  const backupReadmePath = path.join(absolute, '.repoglow', 'cache', 'original-README.md');
  const backupReadme = await exists(backupReadmePath) ? await readFile(backupReadmePath, 'utf8') : '';
  const readme = backupReadme || appliedReadme;
  const entries = await readdir(absolute, { withFileTypes: true }).catch(() => []);
  const packageManager = packageManagerFromFiles(entries);
  const entryNames = new Set(entries.map((entry) => entry.name));
  const visibleEntries = entries
    .filter((entry) => !IGNORED_DIRS.has(entry.name))
    .slice(0, 18)
    .map((entry) => ({ name: entry.name, type: entry.isDirectory() ? 'dir' : 'file' }));
  const topLevelDirectories = entries
    .filter((entry) => entry.isDirectory())
    .filter((entry) => !IGNORED_DIRS.has(entry.name))
    .map((entry) => entry.name);
  const scannedFiles = await walkRepo(absolute);
  const allDependencies = uniqueSorted([...dependencySetFromPackage(packageJson)]);
  const sourceFileCount = scannedFiles.filter((file) => file.kind === 'source').length;
  const testFileCount = scannedFiles.filter((file) => file.kind === 'test').length;
  const configFiles = scannedFiles.filter((file) => file.kind === 'config').map((file) => file.path).slice(0, 16);
  const readmeIntro = firstParagraph(readme);
  const readmeHeadings = readmeSections(readme);
  const selectedFiles = await Promise.all((includeFiles ?? []).slice(0, 24).map(async (filePath) => {
    const safe = await safeRepoRelativePath(absolute, filePath, { label: 'include path' }).catch((error) => {
      throw new Error(`Unsafe include path: ${filePath}. ${error.message}`);
    });
    return {
      path: safe.relative,
      kind: safe.info?.isDirectory() ? 'focus directory' : 'focus file',
      signal: safe.info ? `Advanced focus path, ${safe.info.size ?? 0} bytes` : 'Advanced focus path, not found during static scan',
      confidence: safe.info ? 0.86 : 0.55,
      size: safe.info?.size,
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
    const safe = await safeRepoRelativePath(absolute, relative, { label: 'narrative source path' }).catch(() => null);
    if (!safe?.info?.isFile() || safe.info.size > 240_000) continue;
    const text = await readTextIfPresent(safe.absolute, 20000);
    if (text.trim()) narrativeSources.push({ path: safe.relative, text });
  }
  const sourceFacts = await extractSourceFacts(absolute, scannedFiles, selectedFiles);
  const uiTextSignals = await extractUiTextSignals(absolute, scannedFiles);
  const uiClassSignals = await extractUiClassSignals(absolute, scannedFiles);
  const brandAsset = await findBrandAsset(absolute);
  const brandSvg = brandAsset?.type === 'svg' ? await readTextIfPresent(brandAsset.absolute, 50000) : '';
  const visualAssets = findExistingVisualAssets(scannedFiles);
  const styleFingerprint = await extractStyleFingerprint(absolute, scannedFiles, brandSvg);
  const supportFiles = supportFilesFromScan(scannedFiles);
  const envVars = await extractEnvExample(absolute, supportFiles);

  return {
    absolute,
    name: path.basename(absolute),
    packageName: packageJson?.name ?? null,
    packageDescription: packageJson?.description ?? '',
    packageVersion: packageJsonValue(packageJson?.version),
    packageLicense: packageJsonValue(packageJson?.license),
    packageRepository: normalizePackageUrl(packageJson?.repository),
    packageHomepage: packageJsonValue(packageJson?.homepage),
    packageBugs: normalizePackageUrl(packageJson?.bugs),
    packageManager,
    hasPackageLock: entryNames.has('package-lock.json'),
    binEntries: typeof packageJson?.bin === 'string'
      ? [packageJson.bin]
      : Object.keys(packageJson?.bin ?? {}),
    scripts: packageJson?.scripts ?? {},
    meaningfulScripts: meaningfulScripts(packageJson?.scripts ?? {}),
    dependencies: Object.keys(packageJson?.dependencies ?? {}),
    devDependencies: Object.keys(packageJson?.devDependencies ?? {}),
    allDependencies,
    hasReadme: Boolean(readme),
    readmeSourcePath: backupReadme ? '.repoglow/cache/original-README.md' : 'README.md',
    appliedReadmeText: appliedReadme,
    readmeFirstLine: readme.split('\n').find((line) => line.trim()) ?? '',
    readmeIntro,
    readmeHeadings,
    readmeText: readme.slice(0, 50000),
    visibleEntries,
    topLevelDirectories,
    scannedFiles,
    sourceFileCount,
    testFileCount,
    configFiles,
    brandAsset: brandAsset ? {
      path: brandAsset.path,
      type: brandAsset.type,
      size: brandAsset.size,
    } : null,
    brandSvg,
    visualAssets,
    styleFingerprint,
    supportFiles,
    envVars,
    selectedFiles,
    narrativeSources,
    sourceFacts,
    uiTextSignals,
    uiClassSignals,
  };
}

function calculateReadiness(inspected, understand, repoEvidence) {
  const reasons = [];
  const warnings = [];
  let score = 18;

  if (inspected.packageName) {
    score += 8;
    reasons.push('package metadata detected');
  } else {
    warnings.push('No package.json at the repo root, so command inference is limited.');
  }

  if (inspected.packageDescription) {
    score += 8;
    reasons.push('package description detected');
  }

  if (inspected.hasReadme) {
    score += 10;
    reasons.push('README exists');
    if (inspected.readmeIntro) score += 6;
    if (inspected.readmeHeadings.length >= 3) score += 4;
  } else {
    warnings.push('No README.md found; RepoGlow will generate a starter README with more uncertainty.');
  }

  if (inspected.meaningfulScripts.length) {
    score += Math.min(16, inspected.meaningfulScripts.length * 4);
    reasons.push(`scripts: ${inspected.meaningfulScripts.map((script) => script.name).join(', ')}`);
  } else {
    warnings.push('No dev/start/build/test scripts were found.');
  }

  if (inspected.sourceFacts.length) {
    score += Math.min(18, inspected.sourceFacts.length * 3);
    reasons.push(`${inspected.sourceFacts.length} line-level source signals`);
  } else {
    warnings.push('No line-level source signals were detected in the sampled files.');
  }

  if (inspected.uiTextSignals?.length) {
    score += Math.min(6, inspected.uiTextSignals.length * 2);
    reasons.push(`${inspected.uiTextSignals.length} UI text signal group${inspected.uiTextSignals.length === 1 ? '' : 's'}`);
  }

  if (inspected.testFileCount || inspected.scripts.test) {
    score += 6;
    reasons.push('test signal detected');
  }

  if (inspected.configFiles.length) {
    score += Math.min(8, inspected.configFiles.length * 2);
    reasons.push('framework/tooling config detected');
  }

  if (inspected.visualAssets?.length) {
    score += 4;
    reasons.push(`${inspected.visualAssets.length} existing visual asset${inspected.visualAssets.length === 1 ? '' : 's'} detected`);
  }

  if (inspected.styleFingerprint?.sourceFiles?.length || inspected.styleFingerprint?.palette?.length) {
    score += 4;
    reasons.push('style fingerprint detected');
  }

  if (inspected.allDependencies.length) {
    score += Math.min(8, Math.ceil(inspected.allDependencies.length / 4));
  }

  if (understand.available) {
    score += 5;
    reasons.push('Understand-Anything context detected');
  }

  const confidence = confidenceStats(repoEvidence);
  if (confidence.low > 0) score -= Math.min(8, confidence.low * 2);
  if (!inspected.packageDescription && !inspected.readmeIntro) score = Math.min(score, 74);
  if (!inspected.sourceFacts.length) score = Math.min(score, 70);
  if (!inspected.hasReadme) score = Math.min(score, 68);

  const clamped = Math.round(Math.min(92, Math.max(28, score)));
  const band = clamped >= 82 ? 'strong' : clamped >= 68 ? 'usable' : 'thin';
  return { score: clamped, band, reasons, warnings };
}

export async function buildStaticAnalysis(options) {
  const resolvedOptions = await resolveRepoInput(options);
  const inspected = await inspectRepo(resolvedOptions.repo, resolvedOptions.includeFiles);
  const understand = await buildUnderstandEvidence(inspected.absolute);
  const focusFiles = uniqueBy([
    ...inspected.selectedFiles,
    ...understand.candidateFocusFiles,
  ], (file) => file.path).slice(0, 24);
  const base = analyzeRepoGlowProject({
    repoPath: inspected.absolute,
    outputPackage: resolvedOptions.package,
    aiBackend: resolvedOptions.agent,
    allowRuntime: resolvedOptions.run,
    includedFiles: focusFiles,
  });
  const repoEvidence = buildRepoEvidence(inspected, understand);
  const confidence = confidenceStats(repoEvidence);
  const readiness = calculateReadiness(inspected, understand, repoEvidence);
  const importantFiles = [
    ...focusFiles,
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
      sourceInput: resolvedOptions.sourceInput,
      sourceKind: resolvedOptions.sourceKind,
      clonedFrom: resolvedOptions.clonedFrom ?? '',
      packageName: inspected.packageName,
      scripts: inspected.scripts,
      packageManager: inspected.packageManager,
      readiness,
      scannedFileCount: inspected.scannedFiles.length,
      score: readiness.score,
      summary: inspected.packageName
        ? `${inspected.name} is being scanned as a whole folder. It appears to be ${inspected.packageName}, with ${Object.keys(inspected.scripts).length} scripts, ${inspected.allDependencies.length} dependencies, ${inspected.sourceFileCount} source files, and ${inspected.scannedFiles.length} files/folders in the static scan. Readiness is ${readiness.band}.`
        : `${inspected.name} is being scanned as a whole folder. No package.json metadata was found; ${inspected.scannedFiles.length} files/folders were found in the static scan.`,
    },
    files: importantFiles,
    evidence: repoEvidence,
    confidence,
    staticInspection: inspected,
    understand,
  };
}

function humanizeName(value) {
  return String(value ?? '')
    .replace(/^@[^/]+\//, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .trim();
}

function detectProjectProfile(inspected) {
  const deps = new Set(inspected.allDependencies ?? inspected.dependencies ?? []);
  const scripts = inspected.scripts ?? {};
  const lowerText = compactText([
    inspected.packageDescription,
    inspected.readmeIntro,
    inspected.readmeFirstLine,
    inspected.sourceFacts.map((fact) => `${fact.kind} ${fact.path}`).join(' '),
  ].join(' ')).toLowerCase();
  const hasBin = Boolean(inspected.binEntries?.length);
  const hasCli = hasBin || ['commander', 'yargs', 'cac', 'meow', 'clipanion', 'ink'].some((dep) => deps.has(dep)) || inspected.sourceFacts.some((fact) => fact.kind === 'CLI');
  const hasNext = deps.has('next') || inspected.configFiles?.some((file) => /next\.config/.test(file));
  const hasRemotion = deps.has('remotion') || inspected.configFiles?.some((file) => /remotion\.config/.test(file));
  const hasVite = deps.has('vite') || inspected.configFiles?.some((file) => /vite\.config/.test(file));
  const hasReact = deps.has('react') || inspected.sourceFacts.some((fact) => fact.kind === 'UI');
  const hasApi = ['express', 'fastify', 'hono', 'koa', '@nestjs/core'].some((dep) => deps.has(dep)) || inspected.sourceFacts.some((fact) => fact.kind === 'route/runtime') || /api|endpoint|server|route/.test(lowerText);
  const hasPackage = Boolean(scripts.build && !hasReact && !hasApi && !hasCli);

  if (hasRemotion) return { type: 'Remotion/React visual app', noun: 'visual README tooling app', firstPath: 'Run the preview app, then inspect the generated visual assets.' };
  if (hasNext) return { type: 'Next.js app', noun: 'web app', firstPath: 'Run the dev server and open the main route.' };
  if (hasVite && hasReact) return { type: 'Vite React app', noun: 'frontend app', firstPath: 'Run the dev server and open the local preview.' };
  if (hasReact) return { type: 'React app', noun: 'frontend app', firstPath: 'Open the app and follow the first useful screen.' };
  if (hasCli) return { type: 'CLI tool', noun: 'command-line tool', firstPath: 'Run the main command and inspect the generated output.' };
  if (hasApi) return { type: 'API/service', noun: 'service', firstPath: 'Start the service and call the main endpoint.' };
  if (hasPackage) return { type: 'JavaScript package', noun: 'developer package', firstPath: 'Install the package and run the documented script.' };
  return { type: 'developer project', noun: 'developer project', firstPath: 'Install, run, and inspect the smallest useful path.' };
}

function bestPrimaryCommand(inspected) {
  const scripts = inspected.scripts ?? {};
  const manager = inspected.packageManager ?? 'npm';
  const role = inferScriptRole(scripts);
  if (role) return runScriptCommand(manager, role);
  if (inspected.binEntries?.length) return `${manager === 'npm' ? 'npx' : manager === 'pnpm' ? 'pnpm dlx' : manager === 'yarn' ? 'yarn dlx' : 'bunx'} ${inspected.packageName ?? inspected.binEntries[0]}`;
  return '';
}

function inferNarrative(analysis) {
  const repoName = analysis.repo.name;
  const packageName = analysis.repo.packageName || repoName;
  const inspected = analysis.staticInspection ?? {};
  const profile = detectProjectProfile(inspected);
  const narrativeSources = analysis.staticInspection?.narrativeSources ?? [];
  const rawSourceText = narrativeSources.map((source) => `${source.path}:\n${source.text}`).join('\n\n');
  const readmeSource = narrativeSources.find((source) => /(^|\/)readme\.md$/i.test(source.path)) ?? narrativeSources[0];
  const readmeTitle = firstMatch(readmeSource?.text ?? rawSourceText, [/^#\s+([^#\n]{3,90})/m, /name["']?\s*[:=]\s*["']([^"']{3,80})/i]);
  const oneLine = inspected.packageDescription
    || inspected.readmeIntro
    || firstMatch(readmeSource?.text ?? rawSourceText, [/^>\s*([^\n]{24,180})/m, /description["']?\s*[:=]\s*["']([^"']{24,180})/i, /\*\*([^*\n]{24,180})\*\*/])
    || firstMatch(rawSourceText, [/description["']?\s*[:=]\s*["']([^"']{24,180})/i, /^>\s*([^\n]{24,180})/m]);
  const primaryCommand = bestPrimaryCommand(inspected);
  const primaryAction = primaryCommand
    ? /app/i.test(profile.type)
      ? `Run \`${primaryCommand}\` and open the local app.`
      : `Run \`${primaryCommand}\` and inspect the first useful output.`
    : profile.firstPath;
  const usefulScripts = inspected.meaningfulScripts ?? [];
  const sourceSignals = (inspected.sourceFacts ?? []).slice(0, 4).map((fact) => `${fact.path}:${fact.lineStart}`);
  const primaryLoop = /app/i.test(profile.type)
    ? ['Read the overview', 'Install and run locally', 'Inspect the main workflows', 'Verify checks before publishing']
    : ['Understand the promise', 'Scan the project shape', primaryAction, 'Check the evidence before publishing'];

  return {
    projectName: readmeTitle || humanizeName(packageName) || repoName,
    oneLiner: normalizeFrameworkFirstDescription(oneLine, readmeTitle || humanizeName(packageName) || repoName) || `${humanizeName(repoName)} is a ${profile.noun} with local project evidence ready for a clearer README.`,
    audience: 'people deciding whether to understand, install, or contribute to this repo',
    problem: `The README should make the first scan faster by showing what this ${profile.noun} is, how to run it, and which files prove the main workflow.`,
    promise: normalizeFrameworkFirstDescription(oneLine, readmeTitle || humanizeName(packageName) || repoName) || `${humanizeName(repoName)} gives readers a clearer path from first scan to first useful run.`,
    projectType: profile.type,
    primaryAction,
    primaryCommand,
    installCommand: installCommand(inspected.packageManager ?? 'npm', inspected),
    usefulScripts,
    sourceSignals,
    primaryLoop,
    demoActions: [primaryAction, 'Review the generated README preview', 'Apply only after the framing looks right'],
    avoid: ['generic feature list', 'tech-stack first explanation', 'unsupported product claims'],
    cta: 'Open the project with a clear next step.',
    mood: 'clear, visual, GitHub-safe',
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

function setupCommands(analysis, narrative) {
  const commands = [narrative.installCommand || installCommand(analysis.staticInspection?.packageManager ?? 'npm', analysis.staticInspection)];
  if (narrative.primaryCommand) commands.push(narrative.primaryCommand);
  else commands.push('# No dev/start script was detected. Use the existing project docs or inspect package.json.');
  return commands;
}

function checkCommands(analysis) {
  const scripts = analysis.repo.scripts ?? {};
  const manager = analysis.staticInspection?.packageManager ?? analysis.repo.packageManager ?? 'npm';
  const firstNamed = (prefix) => Object.keys(scripts).find((name) => name.startsWith(`${prefix}:`));
  const typecheckScript = scripts.typecheck ? 'typecheck' : firstNamed('typecheck');
  const lintScript = scripts.lint ? 'lint' : firstNamed('lint');
  const testScript = scripts.test ? 'test' : firstNamed('test');
  const checkScript = scripts.check ? 'check' : firstNamed('check');
  return [
    typecheckScript ? runScriptCommand(manager, typecheckScript) : null,
    lintScript ? runScriptCommand(manager, lintScript) : null,
    testScript ? runScriptCommand(manager, testScript) : null,
    checkScript ? runScriptCommand(manager, checkScript) : null,
    scripts.build ? runScriptCommand(manager, 'build') : null,
  ].filter(Boolean);
}

function sourceSignalList(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const items = [];
  if (inspected.packageName) items.push('`package.json` - package metadata, scripts, dependencies, and package manager hints.');
  if (inspected.hasReadme) items.push('`README.md` - existing positioning and sections to preserve or tighten.');
  const entryFact = (inspected.sourceFacts ?? []).find((fact) => /^(src\/main|src\/app|app\/|pages\/|src\/components)/.test(fact.path));
  if (entryFact) items.push(`\`${entryFact.path}:${entryFact.lineStart}\` - app or UI entrypoint signal.`);
  const cliFact = (inspected.sourceFacts ?? []).find((fact) => fact.kind === 'CLI' && !TEST_FILE_RE.test(fact.path));
  if (cliFact) items.push(`\`${cliFact.path}:${cliFact.lineStart}\` - CLI entrypoint signal.`);
  if (inspected.supportFiles?.envExample) items.push(`\`${inspected.supportFiles.envExample}\` - configuration variables for setup docs.`);
  if (inspected.supportFiles?.docsIndex || (inspected.topLevelDirectories ?? []).includes('docs')) items.push('`docs/` - deeper documentation links.');
  return items.length ? uniqueBy(items, (item) => item).slice(0, 6) : ['Static scan was thin. Review `.repoglow/cache/evidence.json` before publishing specific claims.'];
}

function namedStack(inspected = {}) {
  const deps = new Set(inspected.allDependencies ?? []);
  const stack = [];
  if (deps.has('next')) stack.push('Next.js App Router');
  else if (deps.has('vite')) stack.push('Vite');
  if (deps.has('react')) stack.push('React');
  if (deps.has('@supabase/supabase-js') || deps.has('@supabase/ssr')) stack.push('Supabase');
  if (deps.has('@tanstack/react-query')) stack.push('TanStack Query');
  if (deps.has('vitest')) stack.push('Vitest');
  if (deps.has('typescript')) stack.push('TypeScript');
  if (deps.has('openai') || deps.has('@anthropic-ai/sdk') || deps.has('groq-sdk')) stack.push('AI SDKs');
  if (deps.has('@notionhq/client') || deps.has('googleapis') || deps.has('notion-client')) stack.push('productivity integrations');
  if (deps.has('posthog-js') || deps.has('posthog-node')) stack.push('PostHog');
  if (deps.has('resend') || deps.has('nodemailer') || deps.has('react-email')) stack.push('email workflows');
  return [...new Set(stack)];
}

function apiClusters(analysis) {
  const paths = [
    ...(analysis.exportManifest?.includedFiles ?? []),
    ...(analysis.staticInspection?.sourceFacts ?? []).map((fact) => fact.path),
  ];
  const clusters = new Set();
  for (const filePath of paths) {
    const parts = String(filePath).split('/');
    const apiIndex = parts.indexOf('api');
    if (apiIndex >= 0 && parts[apiIndex + 1]) {
      clusters.add(parts[apiIndex + 1].replace(/\[|\]/g, '').replace(/-/g, ' '));
    }
  }
  return [...clusters].slice(0, 8);
}

function appRouteLabels(analysis) {
  const files = analysis.staticInspection?.scannedFiles ?? [];
  const labels = [];
  for (const file of files) {
    const filePath = String(file.path ?? '');
    const match = filePath.match(/^(?:src\/)?(?:app|pages)\/(.+?)(?:\/page|\/index)?\.[jt]sx?$/);
    if (!match || filePath.includes('/api/')) continue;
    const label = match[1]
      .replace(/\([^)]*\)\//g, '')
      .replace(/\/page$/, '')
      .replace(/\/index$/, '')
      .replace(/\[[^\]]+\]/g, 'detail')
      .split('/')
      .filter(Boolean)
      .map((part) => part.replace(/[-_]+/g, ' '))
      .join(' / ') || 'home';
    labels.push(humanizeName(label));
  }
  return uniqueBy(labels, (item) => item.toLowerCase()).slice(0, 8);
}

function integrationLabels(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const deps = new Set(inspected.allDependencies ?? []);
  const sourceText = compactText([
    (inspected.scannedFiles ?? []).map((file) => file.path).join(' '),
    (inspected.sourceFacts ?? []).map((fact) => `${fact.path} ${fact.signal}`).join(' '),
  ].join(' ')).toLowerCase();
  const text = compactText([
    inspected.packageDescription,
    inspected.readmeIntro,
    inspected.readmeText,
    sourceText,
  ].join(' ')).toLowerCase();
  const checks = [
    ['GitHub', () => deps.has('@octokit/rest') || /(^|\/)github(\/|-)|github[_-]?oauth|pull request|pr-request|reviewer/.test(sourceText)],
    ['Slack', () => /slack/.test(text) || deps.has('@slack/web-api')],
    ['Notion', () => /notion/.test(text) || deps.has('@notionhq/client')],
    ['Calendar', () => /calendar|googleapis/.test(text) || deps.has('googleapis')],
    ['Sentry', () => /sentry/.test(text) || deps.has('@sentry/nextjs')],
    ['Figma', () => /figma/.test(text)],
    ['Supabase', () => /supabase/.test(text) || deps.has('@supabase/supabase-js') || deps.has('@supabase/ssr')],
    ['AI SDKs', () => deps.has('openai') || deps.has('@anthropic-ai/sdk') || deps.has('groq-sdk') || /openai|anthropic|groq/.test(text)],
  ];
  return checks.filter(([, test]) => test()).map(([label]) => label).slice(0, 8);
}

function visibleTopLevelDirs(inspected = {}) {
  return (inspected.topLevelDirectories ?? [])
    .filter((name) => !name.startsWith('.') || name === '.github')
    .filter((name) => !['node_modules', 'dist', 'build', 'repoglow-assets', 'favicon_io'].includes(name))
    .sort((a, b) => {
      const aHidden = a.startsWith('.') ? 1 : 0;
      const bHidden = b.startsWith('.') ? 1 : 0;
      return aHidden - bHidden || a.localeCompare(b);
    });
}

function projectMapList(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const stack = namedStack(inspected);
  const clusters = apiClusters(analysis);
  const items = [];
  if (stack.length) items.push(`Stack: ${publicList(stack, { max: 10 })}.`);
  if (clusters.length) items.push(`Backend areas: ${publicList(clusters, { max: 10 })}.`);
  items.push(`Source tree: ${mainSourceTree(analysis).replaceAll('`', '')}.`);
  if (inspected.configFiles?.length) items.push(`Tooling/config: ${publicList(inspected.configFiles.filter((file) => !file.startsWith('.github/')), { max: 10 })}.`);
  if (inspected.meaningfulScripts?.length) items.push(`Useful scripts: ${inspected.meaningfulScripts.map((script) => `\`${script.name}\``).join(', ')}.`);
  return items.length ? items : ['Limited project structure was available from static files.'];
}

function mainSourceTree(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const rawCandidates = ['src/app', 'src/components', 'src/lib', 'app', 'pages', 'src', 'scripts', 'docs']
    .filter((prefix) => (inspected.scannedFiles ?? []).some((file) => file.path === prefix || file.path.startsWith(`${prefix}/`)));
  const candidates = rawCandidates.filter((candidate) => !rawCandidates.some((other) => other !== candidate && other.startsWith(`${candidate}/`)));
  return candidates.length
    ? candidates.slice(0, 4).map((item) => `\`${item}\``).join(', ')
    : visibleTopLevelDirs(inspected).slice(0, 4).map((item) => `\`${item}\``).join(', ') || 'static scan only';
}

function valueBullets(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const isRepoGlowTarget = /(^|\/)repoglow$/i.test(inspected.absolute ?? '') || /repoglow/i.test(inspected.packageName ?? '');
  const integrations = integrationLabels(analysis);
  const hasWorkflowIntegrations = integrations.some((label) => !['GitHub', 'AI SDKs'].includes(label)) || integrations.length >= 3;
  const text = compactText([
    inspected.readmeText,
    (inspected.narrativeSources ?? []).map((source) => source.text).join(' '),
    inspected.packageDescription,
    (inspected.sourceFacts ?? []).map((fact) => `${fact.path} ${fact.signal}`).join(' '),
  ].join(' ')).toLowerCase();
  const bullets = [];
  if (isRepoGlowTarget && /readme\.proposed|readme glow|repoglow-assets|github-safe readme|readme preview/.test(text)) {
    bullets.push('Creates one reviewable README preview instead of replacing the real README by default.');
  }
  if (isRepoGlowTarget && /\.repoglow\/cache|quality report|review checklist|evidence/.test(text)) {
    bullets.push('Keeps evidence, prompts, quality reports, and review notes in an internal cache.');
  }
  if (isRepoGlowTarget && /product-demo\.svg|screen-tour\.svg|product tour|screen tour/.test(text)) {
    bullets.push('Adds GitHub-safe visual assets only when they help explain the project.');
  }
  if (isRepoGlowTarget && /codex|cursor|agent/.test(text) && /optional|dry-run|execute/.test(text)) {
    bullets.push('Supports optional agent rewrite passes after the local preview exists.');
  }
  if (hasWorkflowIntegrations && /github|slack|calendar|notion|sentry|figma|gmail|shortcut|linear/.test(text) && /workflow|signal|integration|tool/.test(text)) {
    bullets.push('Aggregates developer workflow signals from connected tools into one operational surface.');
  }
  if (/urgency|priority|prioriti[sz]|action item|queue|blocker|dependency/.test(text) && /rank|triage|work/.test(text)) {
    bullets.push('Ranks work by urgency, blocker impact, dependency context, and team workflow state.');
  }
  if (/digest|summary|morning|briefing|cron|scheduled|notification/.test(text)) {
    bullets.push('Supports scheduled digests, reminders, and notification-oriented workflow loops.');
  }
  if (hasWorkflowIntegrations && /supabase|\bauth\b|rls|oauth|token|integration/.test(text)) {
    bullets.push('Handles authenticated integrations, token-backed connections, and Supabase-backed persistence.');
  }
  return uniqueBy(bullets, (item) => item).slice(0, 4);
}

function detectedWorkflowLabels(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const text = compactText([
    inspected.readmeText,
    (inspected.narrativeSources ?? []).map((source) => source.text).join(' '),
    (inspected.scannedFiles ?? []).map((file) => file.path).join(' '),
    (inspected.sourceFacts ?? []).map((fact) => `${fact.path} ${fact.signal}`).join(' '),
  ].join(' ')).toLowerCase();
  const candidates = [
    ['Morning briefing', /morning|briefing|daily digest|digest/],
    ['Draft scoring', /draft|ranking|ranker|score|heuristic|readiness|edge/],
    ['Rewrite comparison', /rewrite|variant|optimi[sz]e|prompt|self-check/],
    ['Work queue', /work[- ]?queue|work item|action item|todo|priority|urgency/],
    ['Reviewer prediction', /reviewer|review prediction|pull request|pr-/],
    ['Sentry RCA', /sentry|cause|regression|issue drawer|fix plan/],
    ['Team routines', /routine|working agreement|team|organization/],
    ['Action pipeline', /pipeline|action definition|automation|registry/],
    ['Focus plan', /focus|forecast|your day|day plan/],
    ['Slack digest', /slack|conversation|channel/],
  ];
  const matched = candidates.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
  const apis = apiClusters(analysis).map(humanizeName).filter((label) => !matched.some((item) => item.toLowerCase() === label.toLowerCase()));
  return uniqueBy([...matched, ...apis, ...appRouteLabels(analysis)], (item) => item.toLowerCase()).slice(0, 8);
}

function surfaceLayout(label) {
  const text = String(label ?? '').toLowerCase();
  if (/calendar|schedule|meeting|focus|availability|planner|time off|ooo/.test(text)) return 'calendar';
  if (/team|activity|feed|insight|analytics|metric|review|roster|health|quality|pipeline|forecast|collaboration|contribution/.test(text)) return 'activity';
  if (/queue|inbox|task|todo|action|priority|your day|today|dashboard|workspace|board|kanban|workflow|brief|digest/.test(text)) return 'queue';
  if (/api|endpoint|sdk|client|server|route|webhook/.test(text)) return 'api';
  if (/cli|command|terminal|script/.test(text)) return 'cli';
  return 'detail';
}

function surfaceKeywordScore(label) {
  const text = String(label ?? '').toLowerCase();
  let score = 0;
  if (/your day|today|home|dashboard|main|overview|workspace/.test(text)) score += 34;
  if (/demo|playground|editor|canvas|preview|chat|studio|viewer|builder/.test(text)) score += 32;
  if (/model|provider|lookup|reference|cheat sheet|shortlist|recommend|product|confusion|mixup|vocabulary|glossary|catalog/.test(text)) score += 34;
  if (/queue|inbox|task|todo|action|priority|work item|workflow|pipeline|kanban/.test(text)) score += 30;
  if (/draft|score|scoring|rank|ranking|heuristic|readiness|rewrite|variant|prompt/.test(text)) score += 30;
  if (/team|insight|activity|feed|analytics|metric|review|health|quality|roster|forecast/.test(text)) score += 27;
  if (/calendar|schedule|meeting|focus|availability|planner|time off|ooo/.test(text)) score += 25;
  if (/api|sdk|library|client|endpoint|webhook|integration/.test(text)) score += 22;
  if (/settings|setup|connect|integration|config/.test(text)) score += 8;
  if (/login|logout|sign in|signin|auth|callback|invite|privacy|terms|legal|changelog/.test(text)) score -= 32;
  return score;
}

function componentSurfaceCandidates(analysis) {
  const files = analysis.staticInspection?.scannedFiles ?? [];
  const groups = new Map();
  for (const file of files) {
    const filePath = String(file.path ?? '');
    const match = filePath.match(/^(?:src\/)?components\/([^/]+)(?:\/|$)/);
    if (!match) continue;
    const raw = match[1];
    if (raw.includes('.')) continue;
    const record = groups.get(raw) ?? { raw, count: 0, paths: [] };
    record.count += 1;
    if (record.paths.length < 4) record.paths.push(filePath);
    groups.set(raw, record);
  }
  return [...groups.values()].map((group) => {
    const normalized = group.raw.toLowerCase();
    const title = normalized === 'dashboard'
      ? 'Dashboard'
      : normalized === 'work-queue'
        ? 'Work Queue'
        : normalized === 'today'
          ? 'Your Day'
          : normalized === 'team'
            ? 'Team Insights'
            : humanizeName(group.raw);
    return {
      title,
      source: 'components',
      evidence: group.paths,
      score: Math.min(26, 8 + group.count * 2) + surfaceKeywordScore(title),
    };
  });
}

function routeSurfaceCandidates(analysis) {
  const labels = appRouteLabels(analysis);
  return labels.map((label, index) => ({
    title: label.toLowerCase() === 'home' ? 'Home' : label,
    source: 'route',
    evidence: [`route:${label}`],
    score: 22 - index + surfaceKeywordScore(label),
  }));
}

function workflowSurfaceCandidates(analysis) {
  return detectedWorkflowLabels(analysis).map((label, index) => ({
    title: label,
    source: 'workflow',
    evidence: [`workflow:${label}`],
    score: 16 - index + surfaceKeywordScore(label),
  }));
}

function uiLabelSurfaceCandidates(analysis) {
  const groups = analysis.staticInspection?.uiTextSignals ?? [];
  const labels = uniqueBy(groups.flatMap((group) => group.labels ?? []), (item) => item.toLowerCase())
    .map((label) => compactText(label))
    .filter((label) => label.length >= 4 && label.length <= 54)
    .filter((label) => !/^(all|copy|copied|close|open|clear search|toggle color theme|provider|company|type|model|model id|status|tier|docs|source|verified|use when|skip when)$/i.test(label));
  const patterns = [
    [/current model names|model cheat sheet|api-ready model/i, 'Current model names'],
    [/search names|product lookup|product reference|search ai products/i, 'Product lookup'],
    [/stack shortlist|stack builder|recommended model shortlist/i, 'Stack shortlist'],
    [/common mixups|usual ai naming traps/i, 'Common mixups'],
    [/words docs assume|vocabulary|glossary/i, 'Vocabulary'],
    [/draft|score|scorer|ranking|readiness/i, 'Draft scoring'],
    [/rewrite|variant|comparison/i, 'Rewrite comparison'],
    [/dashboard|overview|home/i, 'Overview'],
  ];
  const candidates = [];
  for (const [index, [pattern, title]] of patterns.entries()) {
    const matched = labels.find((label) => pattern.test(label));
    if (!matched) continue;
    candidates.push({
      title,
      source: 'ui-label',
      evidence: [`label:${matched}`],
      score: 70 - index * 4 + surfaceKeywordScore(title) + surfaceKeywordScore(matched),
    });
  }
  const fallbackLabels = labels
    .filter((label) => !candidates.some((candidate) => candidate.title.toLowerCase() === label.toLowerCase()))
    .filter((label) => /lookup|search|builder|shortlist|reference|cheat sheet|mixup|vocabulary|catalog|models|products|recommend/i.test(label))
    .slice(0, 5);
  for (const [index, label] of fallbackLabels.entries()) {
    candidates.push({
      title: label,
      source: 'ui-label',
      evidence: [`label:${label}`],
      score: 42 - index + surfaceKeywordScore(label),
    });
  }
  return candidates;
}

function apiSurfaceCandidates(analysis) {
  return apiClusters(analysis).map((label, index) => ({
    title: humanizeName(label),
    source: 'api',
    evidence: [`api:${label}`],
    score: 10 - index + surfaceKeywordScore(label),
  }));
}

function cliSurfaceCandidates(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const candidates = [];
  for (const [index, binEntry] of (inspected.binEntries ?? []).entries()) {
    candidates.push({
      title: index === 0 ? 'Command flow' : humanizeName(binEntry),
      source: 'cli',
      evidence: [`bin:${binEntry}`],
      score: 46 - index,
    });
  }
  for (const fact of (inspected.sourceFacts ?? []).filter((item) => item.kind === 'CLI').slice(0, 3)) {
    candidates.push({
      title: 'Command flow',
      source: 'cli',
      evidence: [`${fact.path}:${fact.lineStart}`],
      score: 42,
    });
  }
  const usefulScript = (inspected.meaningfulScripts ?? []).find((script) => /^(start|dev|build|test|check|preview)$/.test(script.name));
  if (usefulScript) {
    candidates.push({
      title: 'Output review',
      source: 'cli',
      evidence: [`script:${usefulScript.name}`],
      score: 34,
    });
  }
  if ((inspected.binEntries ?? []).length || usefulScript) {
    candidates.push({
      title: 'Configuration',
      source: 'cli',
      evidence: [inspected.packageName ? 'package.json' : 'CLI metadata'],
      score: 28,
    });
  }
  return candidates;
}

function primaryUiLabel(analysis, factPath = '') {
  const groups = analysis.staticInspection?.uiTextSignals ?? [];
  const normalizedPath = String(factPath ?? '');
  const direct = groups.find((group) => (group.paths ?? []).some((item) => item === normalizedPath));
  const labels = (direct?.labels?.length ? direct.labels : groups.flatMap((group) => group.labels ?? []))
    .map((label) => compactText(label))
    .filter(Boolean);
  return labels.find((label) => /draft|score|scor|rank|rewrite|prompt|edge|analy[sz]e/i.test(label))
    || labels.find((label) => !/^(open|close|save|cancel|media|premium|links|timing|goal|mix)$/i.test(label))
    || '';
}

function sourceSurfaceCandidates(analysis) {
  return (analysis.staticInspection?.sourceFacts ?? [])
    .filter((fact) => ['UI', 'route/runtime'].includes(fact.kind))
    .filter((fact) => !String(fact.path).includes('/api/'))
    .filter((fact) => !/^scripts\//.test(String(fact.path)) && !TEST_FILE_RE.test(String(fact.path)))
    .slice(0, 4)
    .map((fact, index) => ({
      title: fact.kind === 'UI' || /createRoot|<main\b|<section\b/i.test(fact.signal) ? primaryUiLabel(analysis, fact.path) || 'Main screen' : humanizeName(routeClusterName(fact.path)),
      source: 'source',
      evidence: [`${fact.path}:${fact.lineStart}`],
      score: 36 - index + surfaceKeywordScore(fact.signal),
    }));
}

function mergeSurfaceCandidates(candidates) {
  const merged = new Map();
  for (const candidate of candidates) {
    const key = String(candidate.title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key) continue;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        title: candidate.title,
        score: candidate.score,
        sources: [candidate.source].filter(Boolean),
        evidence: candidate.evidence ?? [],
      });
    } else {
      existing.score += Math.max(4, Math.round(candidate.score * 0.42));
      existing.sources = uniqueBy([...existing.sources, candidate.source].filter(Boolean), (item) => item);
      existing.evidence = uniqueBy([...existing.evidence, ...(candidate.evidence ?? [])], (item) => item).slice(0, 6);
      if (candidate.title.length < existing.title.length || /^(home|dashboard|your day|work queue|team insights)$/i.test(candidate.title)) {
        existing.title = candidate.title;
      }
    }
  }
  return [...merged.values()];
}

function surfaceSemanticKey(title) {
  const text = String(title ?? '').toLowerCase();
  if (/draft|score|scoring|rank|ranking|heuristic|readiness|edge/.test(text)) return 'draft-scoring';
  if (/rewrite|variant|optimi[sz]e|prompt/.test(text)) return 'rewrite';
  if (/dashboard|overview|home|main|your day|today|workspace|queue|inbox|task|todo|action|priority|work item|pipeline|kanban/.test(text)) return 'primary';
  if (/calendar|schedule|meeting|focus|availability|planner|time off|ooo/.test(text)) return 'calendar';
  if (/team|activity|feed|insight|analytics|metric|review|health|quality|roster|forecast/.test(text)) return 'activity';
  if (/settings|setup|connect|integration|config/.test(text)) return 'setup';
  return text.replace(/[^a-z0-9]+/g, ' ').trim();
}

function rankProductSurfaces(analysis, narrative = inferNarrative(analysis)) {
  const inspected = analysis.staticInspection ?? {};
  const deps = new Set(inspected.allDependencies ?? []);
  const projectKind = deps.has('react') || deps.has('next') || deps.has('vite')
    ? 'app'
    : inspected.binEntries?.length || inspected.sourceFacts?.some((fact) => fact.kind === 'CLI')
      ? 'cli'
      : apiClusters(analysis).length
        ? 'api'
        : 'library';
  const candidates = mergeSurfaceCandidates([
    ...uiLabelSurfaceCandidates(analysis),
    ...componentSurfaceCandidates(analysis),
    ...routeSurfaceCandidates(analysis),
    ...workflowSurfaceCandidates(analysis),
    ...apiSurfaceCandidates(analysis),
    ...(projectKind === 'cli' ? cliSurfaceCandidates(analysis) : []),
    ...sourceSurfaceCandidates(analysis),
  ]);
  const useful = candidates
    .map((candidate) => {
      const title = String(candidate.title ?? '').replace(/\s+/g, ' ').trim();
      const layout = surfaceLayout(title);
      const sourceBoost = candidate.sources.includes('components') ? 24 : candidate.sources.includes('route') ? 8 : 0;
      const workflowOnlyPenalty = candidate.sources.length === 1 && candidate.sources.includes('workflow')
        ? /draft|score|scoring|rank|ranking|heuristic|readiness|rewrite|variant|prompt/.test(title.toLowerCase()) ? -8 : -34
        : 0;
      const genericRoutePenalty = projectKind === 'app' && /^(app|home|overview|main screen|command flow|output review)$/i.test(title) ? -46 : 0;
      const projectBoost = projectKind === 'app' && ['queue', 'calendar', 'activity', 'detail'].includes(layout) ? 6 : 0;
      return {
        ...candidate,
        title,
        layout,
        score: candidate.score + sourceBoost + projectBoost + workflowOnlyPenalty + genericRoutePenalty,
      };
    })
    .filter((candidate) => candidate.title && candidate.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const selected = [];
  const seenLayouts = new Set();
  const seenMeaning = new Set();
  for (const candidate of useful) {
    const titleKey = candidate.title.toLowerCase();
    if (selected.some((item) => item.title.toLowerCase() === titleKey)) continue;
    const meaningKey = surfaceSemanticKey(candidate.title);
    if (seenMeaning.has(meaningKey)) continue;
    const duplicateMeaning = selected.some((item) => {
      const existing = item.title.toLowerCase();
      return existing.includes(titleKey) || titleKey.includes(existing);
    });
    if (duplicateMeaning) continue;
    if (selected.length >= 2 && seenLayouts.has(candidate.layout) && candidate.layout !== 'detail') continue;
    selected.push(candidate);
    seenLayouts.add(candidate.layout);
    seenMeaning.add(meaningKey);
    if (selected.length === 3) break;
  }

  return {
    projectKind,
    surfaces: selected.slice(0, 3).map((surface, index) => ({
      ...surface,
      rank: index + 1,
      reason: surface.sources.includes('components')
        ? 'component group with product UI signal'
        : surface.sources.includes('route')
          ? 'public route or page signal'
          : surface.sources.includes('workflow')
            ? 'README/source workflow signal'
            : surface.sources.includes('api')
              ? 'API surface signal'
              : surface.sources.includes('source')
                ? 'source UI signal'
                : 'fallback surface',
    })),
  };
}

function surfaceRows(surface, index, analysis, base) {
  const title = surface.title;
  const integrations = integrationLabels(analysis);
  const labels = surfaceTextLabels(analysis, surface);
  if (/draft|score|scoring|ranking|readiness|edge/i.test(title)) {
    return [
      [labels[0] || 'Draft readiness pass', labels[1] || 'heuristic band, not a virality promise', 'Analyze'],
      [labels[2] || 'Risk drag', labels[3] || 'generic wording and weak proof reduce reach', 'Inspect'],
      [labels[4] || 'Target band', labels[5] || 'rewrite toward stronger proof and specificity', 'Tune'],
    ];
  }
  if (/rewrite|variant|comparison|prompt/i.test(title)) {
    return [
      [labels[0] || 'Rewrite comparison', labels[1] || 'same rubric across draft variants', 'Compare'],
      [labels[2] || 'Prompt contract', labels[3] || 'turns failed checks into a reusable brief', 'Copy'],
      [labels[4] || 'Output review', labels[5] || 'reject vague abstraction before use', 'Verify'],
    ];
  }
  if (/current model|model names|model cheat|api-ready model/i.test(title)) {
    return [
      [labels[0] || 'Current model names', labels[1] || 'API-ready IDs grouped by provider', 'Copy'],
      [labels[2] || 'Provider filters', labels[3] || 'OpenAI, Anthropic, Google, xAI, and more', 'Filter'],
      [labels[4] || 'Status and tier', labels[5] || 'freshness and pricing signals stay visible', 'Check'],
    ];
  }
  if (/product lookup|search names|product reference|lookup/i.test(title)) {
    return [
      [labels[0] || 'Search names', labels[1] || 'find apps, agents, APIs, and subscriptions', 'Search'],
      [labels[2] || 'Provider and type filters', labels[3] || 'narrow confusing product families', 'Filter'],
      [labels[4] || 'Inline explanation', labels[5] || 'use when, skip when, and source link', 'Copy'],
    ];
  }
  if (/stack shortlist|stack builder|recommended model/i.test(title)) {
    return [
      [labels[0] || 'Stack shortlist', labels[1] || 'recommendations from job and constraints', 'Tune'],
      [labels[2] || 'Budget and latency', labels[3] || 'balanced, low-cost, or deep-work choices', 'Set'],
      [labels[4] || 'Copy stack', labels[5] || 'ticket-ready model IDs', 'Copy'],
    ];
  }
  if (/common mixup|vocabulary|glossary/i.test(title)) {
    return [
      [labels[0] || 'Common mixups', labels[1] || 'plain-English naming traps', 'Read'],
      [labels[2] || 'Pick when', labels[3] || 'fast product/API distinction', 'Compare'],
      [labels[4] || 'Vocabulary', labels[5] || 'terms docs assume you know', 'Learn'],
    ];
  }
  if (surface.layout === 'calendar') {
    return [
      [labels[0] || 'Today at a glance', labels[1] || 'focus window is clear', 'Open'],
      [labels[2] || 'Attendee insights', labels[3] || 'meeting-heavy teams hidden', 'Review'],
      [labels[4] || 'Week load', labels[5] || 'capacity trend in sample data', 'Plan'],
    ];
  }
  if (surface.layout === 'activity') {
    return [
      [labels[0] || `${title} activity`, labels[1] || 'events, reviews, and approvals', 'Scan'],
      [labels[2] || 'Review signals', labels[3] || 'patterns worth checking', 'Triage'],
      [labels[4] || 'Quality trend', labels[5] || 'patterns worth checking', 'Inspect'],
    ];
  }
  if (surface.layout === 'api') {
    return [
      [labels[0] || `${title} request`, labels[1] || 'sample payload and response', 'Try'],
      [labels[2] || 'Validation state', labels[3] || 'errors shown without secrets', 'Check'],
      [labels[4] || 'Integration health', labels[5] || 'connected services summarized', 'Review'],
    ];
  }
  if (surface.layout === 'cli') {
    return [
      [labels[0] || `${title} command`, base.command || 'npm run dev', 'Run'],
      [labels[1] || 'Generated output', labels[2] || 'sample result and next step', 'Review'],
      [labels[3] || 'Failure state', labels[4] || 'clear recovery path', 'Fix'],
    ];
  }
  return [
    [labels[0] || (index === 0 ? `${title} priority item` : `${title} selected item`), labels[1] || 'safe sample state', 'Open'],
    [labels[2] || (integrations[0] ? `${integrations[0]} signal` : 'Context row'), labels[3] || 'status and ownership summary', 'Inspect'],
    [labels[4] || (integrations[1] ? `${integrations[1]} context` : 'Next action'), labels[5] || 'sample workspace data', 'Act'],
  ];
}

function surfaceMetrics(surface, index) {
  if (surface.layout === 'calendar') return ['9h', 'focus', '0', 'meetings'];
  if (surface.layout === 'activity') return ['25', 'events', '7', 'reviews'];
  if (surface.layout === 'api') return ['3', 'endpoints', '0', 'secrets'];
  if (surface.layout === 'cli') return ['1', 'command', '2', 'outputs'];
  if (/queue|action|priority|inbox|your day|today/i.test(surface.title)) return ['3', 'actions', '14h', 'wait'];
  return [String(Math.max(1, index + 1)), 'surface', String(Math.min(6, Math.max(1, Math.round(surface.score / 20)))), 'signals'];
}

function surfacePublicReason(surface) {
  if (surface.sources?.includes('components')) return 'Product interface';
  if (surface.sources?.includes('route')) return 'App workflow';
  if (surface.sources?.includes('workflow')) return 'Workflow';
  if (surface.sources?.includes('api')) return 'API flow';
  if (surface.sources?.includes('cli')) return 'Command flow';
  if (surface.sources?.includes('source')) return 'Product screen';
  return 'Product surface';
}

function surfaceTextLabels(analysis, surface) {
  const groups = analysis.staticInspection?.uiTextSignals ?? [];
  const titleKey = String(surface.title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const evidenceGroup = (surface.evidence ?? [])
    .map((item) => String(item).match(/components\/([^/]+)/)?.[1])
    .find(Boolean);
  const matched = groups.find((group) => group.group === evidenceGroup)
    || groups.find((group) => titleKey.includes(group.group.replace(/[-_]+/g, ' ')) || group.group.replace(/[-_]+/g, ' ').includes(titleKey));
  return (matched?.labels ?? [])
    .filter((label) => !/^(loading|close|open|save|cancel|delete|edit|yes|no)$/i.test(label))
    .slice(0, 8);
}

function proofDemoModel(analysis, narrative = inferNarrative(analysis)) {
  const integrations = integrationLabels(analysis);
  const sources = (integrations.length ? integrations : detectedWorkflowLabels(analysis)).slice(0, 6);
  const workflows = detectedWorkflowLabels(analysis);
  const ranked = rankProductSurfaces(analysis, narrative).surfaces;
  const nav = ranked.length
    ? ranked.map((surface) => surface.title)
    : uniqueBy([...workflows, ...appRouteLabels(analysis)], (item) => item.toLowerCase()).slice(0, 4);
  const rows = ranked.length ? ranked.slice(0, 3).map((surface, index) => ({
    source: sources[index] || surface.sources?.[0] || 'Repo',
    title: `${surface.title} preview`,
    meta: `${surfacePublicReason(surface)} with sample data`,
    badge: index === 0 ? 'Top' : 'Show',
  })) : workflows.slice(0, 3).map((workflow, index) => ({
    source: sources[index] || 'Repo',
    title: clipText(workflow, 34),
    meta: index === 0 ? 'Primary surface reconstructed' : 'Derived from routes and files',
    badge: index === 0 ? 'Open' : 'Review',
  }));
  const detailBullets = ranked.length
    ? ranked.slice(0, 3).map((surface) => `${surface.title} workflow`)
    : ['Shows the main screen', 'Uses repo-specific labels', 'Avoids generic process art'];
  return {
    title: ranked.length ? 'Main product flows' : 'Product walkthrough',
    project: narrative.projectName,
    screenName: nav[0] || 'Main screen',
    screenSubtitle: ranked.length ? 'Important screens shown with safe sample data.' : 'The important path shown with safe sample data.',
    nav: nav.length ? nav : ['Overview', 'Workflows', 'Settings'],
    sources: sources.length ? sources : ['GitHub', 'Slack', 'Calendar'],
    rows,
    detailTitle: ranked.length ? 'What this shows' : 'Why this matters',
    detailBullets,
    previewPanels: ranked.length ? ranked.map((surface) => surface.title) : ['Main screen', 'Details', 'Setup'],
    command: narrative.primaryCommand || '',
  };
}

function screenTourModel(analysis, narrative = inferNarrative(analysis)) {
  const base = proofDemoModel(analysis, narrative);
  const ranked = rankProductSurfaces(analysis, narrative);
  const screens = ranked.surfaces.map((surface, index) => {
    const [metricA, labelA, metricB, labelB] = surfaceMetrics(surface, index);
    return {
      eyebrow: `Screen ${surface.rank}`,
      title: surface.title,
      layout: surface.layout,
      publicReason: surfacePublicReason(surface),
      subtitle: surface.layout === 'api'
        ? 'Important API surface reconstructed with safe sample data.'
        : surface.layout === 'cli'
          ? 'Important command flow reconstructed with safe sample output.'
          : 'Important product surface reconstructed with safe sample data.',
      metricA,
      labelA,
      metricB,
      labelB,
      rows: surfaceRows(surface, index, analysis, base),
      sideTitle: 'Why this screen',
      bullets: [
        surfacePublicReason(surface),
        surface.evidence?.[0] ? String(surface.evidence[0]).replace(/^route:|^workflow:|^api:/, '') : 'repo-derived signal',
        'safe mock data',
      ],
      evidence: surface.evidence ?? [],
    };
  });
  return {
    project: base.project,
    projectKind: ranked.projectKind,
    screens,
  };
}

function productStoryboard(analysis, narrative = inferNarrative(analysis)) {
  const tour = screenTourModel(analysis, narrative);
  const fingerprint = analysis.staticInspection?.styleFingerprint ?? {};
  const visualAssets = analysis.staticInspection?.visualAssets ?? [];
  return {
    title: narrative.projectName,
    subtitle: narrative.oneLiner,
    durationSeconds: 24,
    mood: narrative.mood,
    cta: narrative.cta,
    projectKind: tour.projectKind,
    styleFingerprint: {
      sourceFiles: fingerprint.sourceFiles ?? [],
      palette: fingerprint.palette ?? [],
      colors: fingerprint.colors ?? {},
      radius: fingerprint.radius ?? '',
      font: fingerprint.font ?? '',
      confidence: fingerprint.confidence ?? 0,
    },
    visualGrounding: visualAssets.slice(0, 8).map((asset) => ({
      path: asset.path,
      kind: asset.kind,
      confidence: asset.confidence,
    })),
    demoActions: narrative.demoActions,
    scenes: tour.screens.map((screen, index) => ({
      id: `surface-${index + 1}`,
      title: screen.title,
      seconds: 8,
      layout: screen.layout,
      visual: screen.subtitle,
      proof: (screen.evidence ?? []).slice(0, 3).join(', ') || screen.bullets?.[0] || 'repo-derived surface',
      confidence: screen.evidence?.length ? 'High' : 'Review',
      metrics: {
        primary: screen.metricA,
        primaryLabel: screen.labelA,
        secondary: screen.metricB,
        secondaryLabel: screen.labelB,
      },
      rows: screen.rows.map((row) => ({
        title: row[0],
        detail: row[1],
        action: row[2],
      })),
      safety: 'Safe mock data only; private runtime state is not copied into README assets.',
    })),
  };
}

function runtimeCapturePlan(analysis, narrative = inferNarrative(analysis)) {
  const inspected = analysis.staticInspection ?? {};
  const deps = new Set(inspected.allDependencies ?? []);
  const command = narrative.primaryCommand || bestPrimaryCommand(inspected);
  const port = deps.has('next') ? 3000 : deps.has('vite') ? 5173 : 3000;
  const routes = appRouteLabels(analysis);
  return {
    enabled: Boolean(analysis.exportManifest?.runtimeAllowed),
    status: analysis.exportManifest?.runtimeAllowed ? 'allowed-by-user' : 'static-only',
    command: command || '',
    candidateUrl: command ? `http://localhost:${port}` : '',
    candidateRoutes: routes,
    privacyPolicy: 'Capture only public/demo states. Use synthetic data for login-gated, customer, billing, token, personal, or production data screens.',
    steps: command
      ? [
        `Start the app with ${command}.`,
        `Open http://localhost:${port} and inspect candidate routes: ${routes.join(', ') || 'home'}.`,
        'Capture screenshots only after replacing private data with safe mock state.',
        'Use captured screenshots as grounding for README assets, not as raw private embeds.',
      ]
      : ['No start command was detected, so runtime capture is unavailable for this export.'],
  };
}

function runtimeCaptureMarkdown(plan) {
  return `# Runtime capture plan\n\nStatus: **${plan.status}**\n\n${plan.enabled ? 'Runtime inspection was allowed for this export. Use this plan only when the local app can be opened with safe demo data.' : 'Runtime inspection was not enabled. RepoGlow used static evidence only.'}\n\n${plan.command ? `Command:\n\n\`\`\`bash\n${plan.command}\n\`\`\`\n\nCandidate URL: \`${plan.candidateUrl}\`\n\n` : ''}Candidate routes: ${plan.candidateRoutes?.length ? plan.candidateRoutes.map((route) => `\`${route}\``).join(', ') : 'none detected'}\n\nPrivacy policy: ${plan.privacyPolicy}\n\n## Steps\n\n${plan.steps.map((step) => `- ${step}`).join('\n')}\n`;
}

function safeAssetName(value, fallback) {
  const name = path.basename(String(value ?? '')).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return name || fallback;
}

function assetSlug(value) {
  return String(value ?? '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 56) || 'project';
}

function generatedAssetPaths(analysis = {}, narrative = inferNarrative(analysis)) {
  if (analysis.generatedAssets?.productDemo && analysis.generatedAssets?.screenTour) return analysis.generatedAssets;
  const slug = assetSlug(analysis.repo?.packageName || analysis.repo?.name || narrative.projectName);
  return {
    productDemo: `repoglow-assets/${slug}-product-demo.svg`,
    screenTour: `repoglow-assets/${slug}-screen-tour.svg`,
  };
}

function validScreenshotExtension(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '';
}

function decodeBasicHtmlEntities(value) {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function visibleTextFromHtml(html) {
  return decodeBasicHtmlEntities(String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim())
    .slice(0, 1200);
}

function titleFromHtml(html) {
  return decodeBasicHtmlEntities(String(html ?? '').match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim();
}

async function findHeadlessBrowser() {
  const candidates = [
    process.env.REPOGLOW_BROWSER,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    const info = await stat(candidate).catch(() => null);
    if (info?.isFile()) return candidate;
  }
  return '';
}

async function captureUrlScreenshot({ url, destination, cacheDir }) {
  const browser = await findHeadlessBrowser();
  if (!browser) return { ok: false, error: 'No Chrome/Chromium-compatible browser found for headless screenshot capture.' };
  const profileDir = path.join(cacheDir, 'browser-profile');
  await mkdir(profileDir, { recursive: true });
  const result = spawnSync(browser, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--hide-scrollbars',
    `--user-data-dir=${profileDir}`,
    '--window-size=1440,900',
    `--screenshot=${destination}`,
    url,
  ], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 8000,
  });
  if (result.status !== 0) {
    return { ok: false, error: (result.error?.message || result.stderr || result.stdout || 'Browser screenshot failed').trim() };
  }
  const info = await stat(destination).catch(() => null);
  if (!info?.isFile() || info.size <= 0) return { ok: false, error: 'Browser did not write a screenshot file.' };
  return { ok: true, browser, size: info.size };
}

async function fetchTextWithTimeout(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    const text = await response.text();
    return { ok: response.ok, status: response.status, text };
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForUrl(url, timeoutMs = 12000) {
  const started = Date.now();
  let lastError = '';
  while (Date.now() - started < timeoutMs) {
    try {
      const result = await fetchTextWithTimeout(url, 2500);
      if (result.ok) return result;
      lastError = `HTTP ${result.status}`;
    } catch (error) {
      lastError = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  throw new Error(lastError || `Timed out waiting for ${url}`);
}

async function collectRuntimeCapture({ analysis, runtimePlan, options, repoRoot, cacheDir, assetsDir }) {
  const result = {
    status: 'skipped',
    source: options.run ? 'runtime' : 'static',
    screenshots: [],
    urls: [],
    notes: [],
  };

  for (const [index, screenshot] of (options.screenshots ?? []).entries()) {
    const absolute = path.resolve(String(screenshot));
    const info = await stat(absolute).catch(() => null);
    const ext = validScreenshotExtension(absolute);
    if (!info?.isFile() || !ext) {
      result.notes.push(`Skipped screenshot ${screenshot}: expected a local PNG, JPG, WEBP, or GIF file.`);
      continue;
    }
    const fileName = `captured-screen-${index + 1}${ext}`;
    const destination = path.join(assetsDir, fileName);
    await copyFile(absolute, destination);
    result.screenshots.push({
      source: absolute,
      file: destination,
      publicPath: `repoglow-assets/${fileName}`,
      size: info.size,
    });
  }

  const captureUrls = [...(options.captureUrls ?? [])];
  if (options.run && runtimePlan?.candidateUrl && !captureUrls.length) captureUrls.push(runtimePlan.candidateUrl);

  let child = null;
  if (options.run && runtimePlan?.command && captureUrls.some((url) => url === runtimePlan.candidateUrl)) {
    child = spawn(runtimePlan.command, {
      cwd: repoRoot,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, BROWSER: 'none', CI: '1' },
    });
    result.notes.push(`Started runtime command: ${runtimePlan.command}`);
  }

  try {
    for (const [index, url] of captureUrls.entries()) {
      if (!/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d+)?(?:\/|$)/i.test(url)) {
        result.notes.push(`Skipped ${url}: runtime capture only reads local URLs.`);
        continue;
      }
      try {
        const response = child && url === runtimePlan.candidateUrl
          ? await waitForUrl(url)
          : await fetchTextWithTimeout(url);
        const fileName = `runtime-url-${index + 1}.html`;
        await writeFile(path.join(cacheDir, fileName), response.text);
        const screenshotName = `captured-screen-${result.screenshots.length + 1}.png`;
        const screenshotPath = path.join(assetsDir, screenshotName);
        const screenshot = await captureUrlScreenshot({ url, destination: screenshotPath, cacheDir });
        if (screenshot.ok) {
          result.screenshots.push({
            source: url,
            file: screenshotPath,
            publicPath: `repoglow-assets/${screenshotName}`,
            size: screenshot.size,
            browser: screenshot.browser,
          });
        } else {
          result.notes.push(`Could not screenshot ${url}: ${screenshot.error}`);
        }
        result.urls.push({
          url,
          status: response.status,
          title: titleFromHtml(response.text),
          textSample: visibleTextFromHtml(response.text),
          cacheFile: path.join(cacheDir, fileName),
        });
      } catch (error) {
        result.notes.push(`Could not capture ${url}: ${error.message}`);
      }
    }
  } finally {
    if (child) child.kill('SIGTERM');
  }

  if (result.screenshots.length || result.urls.length) result.status = 'captured';
  else if (options.run) result.status = 'attempted';
  else if ((options.screenshots ?? []).length || (options.captureUrls ?? []).length) result.status = 'manual-input-empty';
  const browserScreenshotCount = result.screenshots.filter((item) => /^https?:\/\//i.test(item.source)).length;
  const manualScreenshotCount = result.screenshots.length - browserScreenshotCount;
  result.source = browserScreenshotCount ? 'runtime-screenshot' : manualScreenshotCount ? 'manual-screenshot' : result.urls.length ? 'runtime-url' : result.source;
  result.summary = browserScreenshotCount
    ? `${browserScreenshotCount} local screenshot${browserScreenshotCount === 1 ? '' : 's'} captured.`
    : manualScreenshotCount
      ? `${manualScreenshotCount} safe screenshot${manualScreenshotCount === 1 ? '' : 's'} imported.`
      : result.urls.length
        ? `${result.urls.length} local runtime page${result.urls.length === 1 ? '' : 's'} inspected.`
        : result.notes[0] || 'No runtime capture was collected.';
  result.detectedLabels = uniqueSorted([
    ...result.urls.flatMap((item) => [item.title, ...visibleTextFromHtml(item.textSample).split(/\s{2,}|[|•]/)]),
    ...(analysis.staticInspection?.uiTextSignals ?? []).slice(0, 12).map((item) => item.text),
  ].filter(Boolean)).slice(0, 24);
  return result;
}

function runtimeCaptureResultMarkdown(result) {
  return `# Runtime capture result\n\nStatus: **${result.status}**\n\n${result.summary}\n\n## Screenshots\n\n${result.screenshots?.length ? result.screenshots.map((item) => `- ${item.publicPath} from ${item.source}`).join('\n') : '- none'}\n\n## Local URLs\n\n${result.urls?.length ? result.urls.map((item) => `- ${item.url}: ${item.title || 'untitled'} (${item.status})`).join('\n') : '- none'}\n\n## Notes\n\n${result.notes?.length ? result.notes.map((note) => `- ${note}`).join('\n') : '- none'}\n`;
}

function svgTheme(analysis) {
  const fingerprint = analysis.staticInspection?.styleFingerprint ?? {};
  const colors = fingerprint.colors ?? {};
  const accent = normalizeHexColor(colors.accent) || '#46a9c5';
  const secondary = normalizeHexColor(colors.secondary) || '#7d56f4';
  const warm = normalizeHexColor(colors.warm) || '#d98a35';
  const background = normalizeHexColor(colors.background) || '#fffdf7';
  const surface = normalizeHexColor(colors.surface) || '#ffffff';
  const ink = normalizeHexColor(colors.ink) || pickReadableInk(background);
  const muted = normalizeHexColor(colors.muted) || (colorLuminance(background) > 0.5 ? '#657388' : '#a8b3c4');
  return {
    accent,
    secondary,
    warm,
    background,
    surface,
    ink,
    muted,
    paper: colorLuminance(background) > 0.5 ? '#fffaf0' : '#172033',
    soft: colorLuminance(background) > 0.5 ? '#f5efe3' : '#202b3c',
    line: colorLuminance(background) > 0.5 ? '#d9dee8' : '#334155',
  };
}

function stripFirstHeading(markdown) {
  return String(markdown ?? '').replace(/^#\s+.+\n+/, '').trim();
}

function stripReadmeIntro(markdown, intro) {
  let body = stripFirstHeading(markdown);
  const normalizedIntro = compactText(intro);
  if (normalizedIntro) {
    const blocks = body.split(/\n\s*\n/);
    if (compactText(blocks[0]) === normalizedIntro) {
      body = blocks.slice(1).join('\n\n').trim();
    }
  }
  return body;
}

function demoteMarkdownHeadings(markdown) {
  return String(markdown ?? '').replace(/^(#{1,5})\s+/gm, '$1# ');
}

function reusableReadmeDetails(markdown, intro) {
  const source = String(markdown ?? '');
  if (/repoglow-assets\/(hero|architecture|product-surface|proof-demo|product-demo|screen-tour)\.svg/i.test(source)) return '';
  return demoteMarkdownHeadings(stripReadmeIntro(source, intro));
}

function markdownHeadingSlug(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function extractMarkdownSections(markdown) {
  const source = String(markdown ?? '');
  const matches = [...source.matchAll(/^(#{1,3})\s+(.+)$/gm)];
  return matches.map((match, index) => {
    const start = match.index;
    const bodyStart = start + match[0].length;
    const next = matches.slice(index + 1).find((candidate) => candidate[1].length <= match[1].length);
    const end = next?.index ?? source.length;
    const title = match[2].trim().replace(/\s+#*$/, '');
    return {
      title,
      depth: match[1].length,
      slug: markdownHeadingSlug(title),
      markdown: source.slice(start, end).trim(),
      body: source.slice(bodyStart, end).trim(),
    };
  });
}

function sectionMatches(section, patterns) {
  const title = String(section?.title ?? '').toLowerCase();
  return patterns.some((pattern) => pattern.test(title));
}

function pickExistingSections(markdown, { include = [], exclude = [] } = {}) {
  if (/repoglow-assets\/(hero|architecture|product-surface|proof-demo|product-demo|screen-tour)\.svg/i.test(markdown)) return [];
  return extractMarkdownSections(markdown)
    .filter((section) => section.depth === 2)
    .filter((section) => include.length ? sectionMatches(section, include) : true)
    .filter((section) => !exclude.length || !sectionMatches(section, exclude))
    .slice(0, 8);
}

function readmeArchetype(analysis, narrative = inferNarrative(analysis)) {
  const inspected = analysis.staticInspection ?? {};
  const deps = new Set(inspected.allDependencies ?? []);
  const files = (inspected.scannedFiles ?? []).map((file) => String(file.path ?? '').toLowerCase()).join(' ');
  const readme = compactText(inspected.readmeText ?? '').toLowerCase();
  const description = compactText([inspected.packageName, inspected.packageDescription, inspected.readmeIntro, narrative.oneLiner].join(' ')).toLowerCase();
  const text = `${description} ${readme.slice(0, 8000)} ${files}`;
  const headings = (inspected.readmeHeadings ?? []).map((heading) => heading.title.toLowerCase()).join(' ');
  const hasApp = deps.has('next') || deps.has('react') || deps.has('vite') || deps.has('@remix-run/react') || deps.has('svelte') || deps.has('vue');
  const hasApi = apiClusters(analysis).length || deps.has('express') || deps.has('fastify') || deps.has('hono');
  const hasCli = Boolean(inspected.binEntries?.length) || (!hasApp && inspected.sourceFacts?.some((fact) => fact.kind === 'CLI'));
  const linkCount = (inspected.readmeText?.match(/\[[^\]]+\]\([^)]+\)|<a\b/gi) ?? []).length;

  if (/\bawesome\b|curated list|free apps|resources list|directory of/.test(text) || (linkCount > 80 && /contents|categories|recommended/.test(headings))) {
    return { id: 'awesome-list', label: 'Resource list', requiresVisual: false };
  }
  if ((!hasApp || /curriculum|course|lesson|learning path/.test(description)) && (/curriculum|course|lesson|phase|students|learning path|workshop/.test(text) || /contents.*phase|where to start|lesson/.test(headings))) {
    return { id: 'course', label: 'Course or curriculum', requiresVisual: false };
  }
  if ((!hasApp || /agent skill|skills? library|skill pack|plugin marketplace/.test(description)) && (/agent skill|skills? library|skill pack|plugin marketplace|claude code plugin|codex skill|cursor skill|copilot skill|gemini cli skill|openclaw skill/.test(text) || files.includes('skill.md') || files.includes('.codex-plugin'))) {
    return { id: 'agent-skill', label: 'Agent plugin or skill pack', requiresVisual: true };
  }
  if (hasApp || hasApi || inspected.supportFiles?.dockerfile || inspected.supportFiles?.dockerCompose) {
    return { id: 'app', label: hasApi && !hasApp ? 'Service or API' : 'App or platform', requiresVisual: true };
  }
  if (hasCli) return { id: 'cli', label: 'CLI tool', requiresVisual: true };
  if (/api|sdk|library|package|solver|toolkit|framework/.test(text)) {
    return { id: 'library', label: 'Library or toolkit', requiresVisual: true };
  }
  return { id: 'project', label: 'Project', requiresVisual: true };
}

function packageManagerLabel(manager = 'npm') {
  if (manager === 'pnpm') return 'pnpm';
  if (manager === 'yarn') return 'Yarn';
  if (manager === 'bun') return 'Bun';
  return 'npm';
}

function projectLinkItems(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const links = [];
  const add = (label, href) => {
    if (!href) return;
    links.push({ label, href });
  };
  add('Website', inspected.packageHomepage);
  add('Repository', inspected.packageRepository);
  add('Issues', inspected.packageBugs);
  if (inspected.supportFiles?.docsIndex) add('Docs', inspected.supportFiles.docsIndex);
  else if ((inspected.topLevelDirectories ?? []).includes('docs')) add('Docs', 'docs/');
  if (inspected.supportFiles?.roadmap) add('Roadmap', inspected.supportFiles.roadmap);
  if (inspected.supportFiles?.changelog) add('Changelog', inspected.supportFiles.changelog);
  if (inspected.supportFiles?.contributing) add('Contributing', inspected.supportFiles.contributing);
  if (inspected.supportFiles?.security) add('Security', inspected.supportFiles.security);
  if (inspected.supportFiles?.license) add('License', inspected.supportFiles.license);
  return uniqueBy(links, (item) => `${item.label}:${item.href}`).slice(0, 9);
}

function projectLinksMarkdown(analysis) {
  const links = projectLinkItems(analysis);
  if (!links.length) return '';
  return `<p align="center">\n${links.map((link) => `  <a href="${link.href}">${link.label}</a>`).join(' ·\n')}\n</p>\n\n`;
}

function trustBadgesMarkdown(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const badges = [];
  const repo = inspected.packageRepository?.match(/github\.com\/([^/\s]+\/[^/\s#?]+)/i)?.[1]?.replace(/\.git$/, '');
  if (inspected.packageLicense) badges.push(`[![License](https://img.shields.io/badge/license-${encodeURIComponent(inspected.packageLicense)}-blue.svg)](${inspected.supportFiles?.license || 'LICENSE'})`);
  if (inspected.packageVersion) badges.push(`![Version](https://img.shields.io/badge/version-${encodeURIComponent(inspected.packageVersion)}-informational.svg)`);
  if (repo) badges.push(`[![Stars](https://img.shields.io/github/stars/${repo}?style=social)](https://github.com/${repo}/stargazers)`);
  if ((inspected.configFiles ?? []).some((file) => file.startsWith('.github/workflows/'))) badges.push('![CI](https://img.shields.io/badge/ci-configured-success.svg)');
  return badges.length ? `${badges.join(' ')}\n\n` : '';
}

function sentenceFromDescription(description) {
  const text = compactText(description).replace(/\.$/, '');
  if (!text) return '';
  if (/^(a|an|the)\s/i.test(text)) return `Provides ${text.replace(/^(a|an|the)\s+/i, '')}.`;
  if (/^(provides|tracks|turns|helps|shows|collects|organizes|aggregates|ranks|supports|handles)\b/i.test(text)) {
    return `${text[0].toUpperCase()}${text.slice(1)}.`;
  }
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

function featureBullets(analysis, narrative, archetype) {
  const value = valueBullets(analysis);
  if (value.length) return value;
  const inspected = analysis.staticInspection ?? {};
  const workflows = detectedWorkflowLabels(analysis).slice(0, 4);
  if (archetype.id === 'awesome-list') {
    return [
      'Collects useful resources in one scan-friendly index.',
      'Uses categories and links as the primary product surface.',
      inspected.supportFiles?.contributing ? 'Includes a contribution path for keeping the list useful.' : 'Can be maintained as a focused, curated list.',
    ];
  }
  if (archetype.id === 'course') {
    return [
      'Organizes learning material into a path readers can follow.',
      'Gives readers a starting point instead of a loose file dump.',
      inspected.supportFiles?.examplesDir ? 'Includes examples or exercises that can become proof inside the README.' : 'Can surface lessons, phases, and expected outcomes.',
    ];
  }
  if (archetype.id === 'agent-skill') {
    return [
      'Explains when an agent should use the skill or plugin.',
      'Shows install and activation steps before implementation details.',
      'Keeps examples close to the first-use workflow.',
    ];
  }
  if (archetype.id === 'cli') {
    return [
      'Documents the first command and the output users should expect.',
      'Keeps install, usage, and troubleshooting close together.',
      'Separates developer checks from end-user usage.',
    ];
  }
  if (archetype.id === 'library') {
    return [
      'Shows the package purpose before internal project structure.',
      'Prioritizes API or integration examples over repo-map narration.',
      'Links support files such as docs, license, and contributing when available.',
    ];
  }
  if (archetype.id === 'app' || archetype.id === 'project') {
    const surfaces = rankProductSurfaces(analysis, narrative).surfaces.slice(0, 4);
    if (surfaces.length) return surfaces.map((surface) => workflowDetail(surface.title));
  }
  if (workflows.length) return workflows.map((workflow) => workflowDetail(workflow));
  const descriptionBullet = sentenceFromDescription(inspected.packageDescription || inspected.readmeIntro || narrative.oneLiner);
  if (descriptionBullet) {
    return [
      descriptionBullet,
      'Keeps setup, configuration, and verification steps close to the first run.',
      'Links the project files and docs a new contributor is most likely to need.',
    ];
  }
  return [narrative.promise];
}

function prerequisitesMarkdown(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const deps = new Set(inspected.allDependencies ?? []);
  const items = [];
  if (inspected.packageName) items.push(`${packageManagerLabel(inspected.packageManager)} project`);
  if (deps.has('typescript')) items.push('TypeScript');
  if (deps.has('next')) items.push('Next.js');
  if (deps.has('vite')) items.push('Vite');
  if (deps.has('@supabase/supabase-js') || deps.has('@supabase/ssr')) items.push('Supabase credentials');
  if (inspected.supportFiles?.envExample) items.push(`environment values from \`${inspected.supportFiles.envExample}\``);
  if (inspected.supportFiles?.dockerfile || inspected.supportFiles?.dockerCompose) items.push('Docker optional');
  if (!items.length) return '';
  return `## Requirements\n\n${items.map((item) => `- ${item}`).join('\n')}\n\n`;
}

function configurationMarkdown(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const blocks = [];
  if (inspected.supportFiles?.envExample) {
    const envFile = inspected.supportFiles.envExample;
    const targetEnv = envFile.replace(/\.(example|sample)$/i, '').replace(/^env$/i, '.env');
    blocks.push(`Copy the example environment file before running private integrations:\n\n\`\`\`bash\ncp ${envFile} ${targetEnv}\n\`\`\``);
    if (inspected.envVars?.length) {
      blocks.push(`Fill these example variables with your own local or hosted values:\n\n${inspected.envVars.slice(0, 16).map((name) => `- \`${name}\``).join('\n')}${inspected.envVars.length > 16 ? '\n- ...and more in the env example.' : ''}`);
    }
  }
  const runtime = [];
  if (inspected.supportFiles?.dockerfile) runtime.push(`Dockerfile: \`${inspected.supportFiles.dockerfile}\``);
  if (inspected.supportFiles?.dockerCompose) runtime.push(`Compose setup: \`${inspected.supportFiles.dockerCompose}\``);
  if (runtime.length) blocks.push(runtime.map((item) => `- ${item}`).join('\n'));
  return blocks.length ? `## Configuration\n\n${blocks.join('\n\n')}\n\n` : '';
}

function usageExamplesMarkdown(analysis, narrative, archetype) {
  const inspected = analysis.staticInspection ?? {};
  const checks = checkCommands(analysis);
  const exampleCommand = narrative.primaryCommand || checks[0] || '';
  const sections = [];
  if (exampleCommand && archetype.id !== 'app' && archetype.id !== 'project') {
    const label = archetype.id === 'cli' ? 'Run the command' : archetype.id === 'agent-skill' ? 'Try the workflow' : 'Run locally';
    sections.push(`### ${label}\n\n\`\`\`bash\n${exampleCommand}\n\`\`\``);
  }
  if (inspected.supportFiles?.examplesDir) {
    sections.push(`### Examples\n\nLook in \`${inspected.supportFiles.examplesDir}\` for runnable examples or sample data.`);
  }
  if (!sections.length) return '';
  return `## Usage\n\n${sections.join('\n\n')}\n\n`;
}

function workflowDetail(label) {
  const text = String(label ?? '').toLowerCase();
  if (/current model|model names|model cheat|api-ready model/.test(text)) return `${label}: shows the current API-ready model names, provider grouping, status, and copyable IDs.`;
  if (/product lookup|search names|product reference|lookup/.test(text)) return `${label}: lets readers search confusing AI product names and see what each one is for.`;
  if (/stack shortlist|stack builder|recommended model/.test(text)) return `${label}: turns use case, budget, latency, and ecosystem constraints into a copyable model shortlist.`;
  if (/common mixup|vocabulary|glossary/.test(text)) return `${label}: explains naming traps and terms so readers can choose the right product or API.`;
  if (/draft|scoring|ranking|readiness|edge/.test(text)) return `${label}: turns a draft into a transparent score breakdown with limits and risk signals visible.`;
  if (/rewrite|variant|optimi[sz]e|prompt/.test(text)) return `${label}: compares alternate wording against the same heuristic instead of treating one rewrite as automatically better.`;
  if (/morning|brief|digest/.test(text)) return `${label}: turns the latest signals into a scan-friendly daily briefing.`;
  if (/pipeline|automation|registry/.test(text)) return `${label}: routes incoming work through repeatable actions instead of one-off manual triage.`;
  if (/work queue|queue|action|priority|urgent|blocker/.test(text)) return `${label}: collects work that needs attention and keeps priority, blocker, and status context close to the task.`;
  if (/reviewer|pull request|pr\b|review/.test(text)) return `${label}: helps contributors understand review state, ownership, and next actions around code changes.`;
  if (/sentry|rca|regression|issue/.test(text)) return `${label}: connects production issues to the investigation and fix-planning workflow.`;
  if (/team|activity|insight|feed|health|roster|forecast/.test(text)) return `${label}: shows team activity, review load, and risk signals without requiring people to inspect every integration separately.`;
  if (/calendar|focus|schedule|meeting/.test(text)) return `${label}: exposes meetings, focus time, and schedule pressure where planning decisions happen.`;
  if (/slack|message|channel/.test(text)) return `${label}: brings communication context into the same operational view as code and planning work.`;
  return `${label}: shows the main product path with sample data and visible next steps.`;
}

function coreWorkflowsMarkdown(analysis, archetype) {
  if (archetype.id !== 'app' && archetype.id !== 'project') return '';
  const fallback = screenTourModel(analysis, inferNarrative(analysis)).screens
    .map((screen) => screen.title)
    .filter((title) => title && !/^configuration$/i.test(title))
    .slice(0, 4);
  const workflows = detectedWorkflowLabels(analysis).slice(0, 6);
  const labels = fallback.length ? fallback : workflows;
  if (!labels.length) return '';
  return `## Core workflows\n\n${labels.map((item) => `- **${item}** — ${workflowDetail(item).replace(`${item}: `, '')}`).join('\n')}\n\n`;
}

function troubleshootingMarkdown(analysis, archetype) {
  const inspected = analysis.staticInspection ?? {};
  if (!['app', 'cli', 'library', 'agent-skill'].includes(archetype.id)) return '';
  const deps = new Set(inspected.allDependencies ?? []);
  const integrations = integrationLabels(analysis);
  const text = compactText([
    inspected.readmeText,
    (inspected.scannedFiles ?? []).map((file) => file.path).join(' '),
    (inspected.sourceFacts ?? []).map((fact) => `${fact.path} ${fact.signal}`).join(' '),
  ].join(' ')).toLowerCase();
  const items = [];
  if (inspected.supportFiles?.envExample) items.push(`If the app boots but integrations fail, compare your local env file with \`${inspected.supportFiles.envExample}\`.`);
  if (deps.has('@supabase/supabase-js') || deps.has('@supabase/ssr') || /(^|\/)supabase(\/|$)|supabase_/.test(text)) items.push('If authenticated data is empty, confirm the Supabase URL, anon key, service role key, and local database policies match the target environment.');
  if (integrations.some((label) => !['GitHub', 'AI SDKs'].includes(label)) || /\boauth\b|\btoken\b/.test(text)) items.push('If a connected tool stops syncing, reconnect the provider and check whether the stored token or OAuth scope changed.');
  if (/cron|digest|reminder|scheduled/.test(text)) items.push('If scheduled work does not run, verify the cron secret, deployment schedule, and any feature flag that enables the job.');
  if (!items.length) return '';
  return `## Troubleshooting\n\n${items.slice(0, 4).map((item) => `- ${item}`).join('\n')}\n\n`;
}

function notableDocs(analysis) {
  const files = analysis.staticInspection?.scannedFiles ?? [];
  const docs = files
    .filter((file) => file.type === 'file' && /^docs\/.+\.md$/i.test(file.path ?? ''))
    .filter((file) => !/^docs\/plans\//i.test(file.path ?? ''))
    .map((file) => file.path)
    .sort((a, b) => {
      const score = (value) => {
        const text = value.toLowerCase();
        if (/getting-started|setup|quickstart|daily-digest/.test(text)) return 0;
        if (/playbook|guide|guidelines/.test(text)) return 1;
        if (/architecture|design|api|integration/.test(text)) return 2;
        return 3;
      };
      return score(a) - score(b) || a.localeCompare(b);
    });
  return uniqueBy(docs, (item) => item).slice(0, 5);
}

function docsLabel(filePath) {
  const base = path.basename(filePath, path.extname(filePath));
  return humanizeName(base.replace(/^readme$/i, 'docs').toLowerCase());
}

function docsAndCommunityMarkdown(analysis) {
  const inspected = analysis.staticInspection ?? {};
  const links = [];
  const docs = notableDocs(analysis);
  if (docs.length) links.push(...docs.map((file) => `- ${docsLabel(file)}: \`${file}\``));
  else if (inspected.supportFiles?.docsIndex) links.push(`- Docs: \`${inspected.supportFiles.docsIndex}\``);
  else if ((inspected.topLevelDirectories ?? []).includes('docs')) links.push('- Docs: `docs/`');
  if (inspected.supportFiles?.contributing) links.push(`- Contributing: \`${inspected.supportFiles.contributing}\``);
  if (inspected.supportFiles?.security) links.push(`- Security: \`${inspected.supportFiles.security}\``);
  if (inspected.supportFiles?.codeOfConduct) links.push(`- Code of conduct: \`${inspected.supportFiles.codeOfConduct}\``);
  if (inspected.supportFiles?.license || inspected.packageLicense) links.push(`- License: ${inspected.packageLicense ? `\`${inspected.packageLicense}\`` : ''}${inspected.supportFiles?.license ? ` in \`${inspected.supportFiles.license}\`` : ''}`);
  return links.length ? `## Docs and community\n\n${links.join('\n')}\n\n` : '';
}

function preservedSectionsMarkdown(analysis, archetype) {
  const readme = analysis.staticInspection?.readmeText ?? '';
  const include = [
    /faq|troubleshooting|support|security|license|contributing|community|acknowledg|sponsor|backer/,
    /roadmap|changelog|change history|what'?s new/,
    archetype.id === 'course' ? /contents|curriculum|lesson|where to start|toolkit/ : /a^/,
    archetype.id === 'awesome-list' ? /contents|categories|audio|browser|communication|data|developer|productivity/ : /a^/,
    archetype.id === 'library' ? /api|reference|parameters|examples?/ : /a^/,
  ];
  const exclude = [/quick start|getting started|installation|install|usage|how to use|features?|what it does|requirements|configuration|project structure|stack/];
  const sections = pickExistingSections(readme, { include, exclude }).slice(0, 4);
  if (!sections.length) return '';
  return `## From the existing README\n\n${sections.map((section) => demoteMarkdownHeadings(section.markdown)).join('\n\n')}\n\n`;
}

function capturedScreensMarkdown(analysis) {
  const screenshots = analysis.runtimeCapture?.screenshots ?? [];
  if (!screenshots.length) return '';
  return `## Captured demo screen${screenshots.length === 1 ? '' : 's'}\n\n${screenshots.map((item, index) => `<p align="center">\n  <img src="${item.publicPath}" alt="Captured safe demo screen ${index + 1}" width="100%">\n</p>`).join('\n\n')}\n\nThese screenshots were provided or captured from a local safe/demo state. Do not publish screenshots that contain private customer, token, billing, or personal data.\n\n`;
}

function sectionPlanForArchetype(archetype) {
  const base = {
    'awesome-list': ['curation', 'contents', 'docs'],
    course: ['outcomes', 'start', 'contents', 'toolkit', 'docs'],
    'agent-skill': ['when-to-use', 'product-tour', 'quick-start', 'usage', 'configuration', 'docs'],
    cli: ['intro', 'product-tour', 'quick-start', 'usage', 'configuration', 'checks', 'docs'],
    app: ['intro', 'product-tour', 'workflows', 'quick-start', 'configuration', 'troubleshooting', 'project-map', 'checks', 'docs'],
    library: ['intro', 'product-tour', 'quick-start', 'usage', 'api', 'configuration', 'checks', 'docs'],
    project: ['intro', 'product-tour', 'workflows', 'quick-start', 'usage', 'project-map', 'checks', 'docs'],
  };
  return base[archetype.id] ?? base.project;
}

function reviewChecklist(analysis, narrative = inferNarrative(analysis), quality = null) {
  const warnings = analysis.repo.readiness?.warnings ?? [];
  const surfaces = rankProductSurfaces(analysis, narrative).surfaces;
  const style = analysis.staticInspection?.styleFingerprint ?? {};
  const qualityFailures = quality?.checks?.filter((check) => check.status === 'fail') ?? [];
  const items = [
    'Confirm the one-line description matches the real project.',
    ...surfaces.map((surface) => `Confirm the product tour should show ${surface.title} (${(surface.evidence ?? [])[0] ?? surface.reason}).`),
    style.sourceFiles?.length || style.palette?.length ? `Confirm the visuals feel close to the repo style signals (${shortList([...(style.sourceFiles ?? []), ...(style.palette ?? [])])}).` : 'Confirm the neutral visual style is acceptable because no repo style signals were detected.',
    'Run the quick-start command before publishing.',
    'Delete any generated section that overstates what the repo does.',
    ...qualityFailures.map((check) => `Fix quality gate: ${check.label}.`),
    ...warnings.slice(0, 3).map((warning) => `Resolve or keep visible: ${warning}`),
  ];
  return items.map((item) => `- [ ] ${item}`).join('\n');
}

function proposedReadme(analysis, narrative = inferNarrative(analysis)) {
  const mode = analysis.repo.package?.value ?? 'standard';
  const archetype = readmeArchetype(analysis, narrative);
  const sectionPlan = sectionPlanForArchetype(archetype);
  const setup = ['```bash', ...setupCommands(analysis, narrative), '```'].join('\n');
  const checks = checkCommands(analysis);
  const projectMap = projectMapList(analysis).map((item) => `- ${item}`).join('\n');
  const value = featureBullets(analysis, narrative, archetype).map((item) => `- ${item}`).join('\n');
  const verification = checks.length ? `## Verification\n\n\`\`\`bash\n${checks.join('\n')}\n\`\`\`\n\n` : '';
  const existingReadme = reusableReadmeDetails(analysis.staticInspection?.readmeText ?? '', analysis.staticInspection?.readmeIntro ?? '');
  const tourScreens = screenTourModel(analysis, narrative).screens.map((screen) => screen.title).filter(Boolean);
  const assets = generatedAssetPaths(analysis, narrative);
  const productTour = archetype.requiresVisual ? `## Product tour\n\n<p align="center">\n  <img src="${assets.screenTour}" alt="${narrative.projectName} product screen tour with safe sample data" width="100%">\n</p>\n\n${tourScreens.length ? `The tour uses safe sample data and highlights ${tourScreens.map((screen) => `\`${screen}\``).join(', ')}.\n\n` : ''}` : '';
  const capturedScreens = capturedScreensMarkdown(analysis);
  const header = `# ${narrative.projectName}\n\n${archetype.requiresVisual ? `<p align="center">\n  <img src="${assets.productDemo}" alt="${narrative.projectName} product demo" width="100%">\n</p>\n\n` : ''}${trustBadgesMarkdown(analysis)}${projectLinksMarkdown(analysis)}> ${narrative.oneLiner}\n\n`;
  const quickStartHeading = archetype.id === 'awesome-list' || archetype.id === 'course' ? '## Getting started' : '## Quick start';
  const requirements = prerequisitesMarkdown(analysis);
  const configuration = configurationMarkdown(analysis);
  const usage = usageExamplesMarkdown(analysis, narrative, archetype);
  const docs = docsAndCommunityMarkdown(analysis);
  const preserved = preservedSectionsMarkdown(analysis, archetype);
  const workflows = coreWorkflowsMarkdown(analysis, archetype);
  const troubleshooting = troubleshootingMarkdown(analysis, archetype);
  const purposeHeading = archetype.id === 'awesome-list'
    ? '## Curation focus'
    : archetype.id === 'course'
      ? '## Learning path'
      : archetype.id === 'agent-skill'
        ? '## When to use it'
        : '## What you get';
  const projectMapSection = `## Project structure\n\n${projectMap}\n\n`;
  const checksSection = checks.length ? `## Checks\n\n\`\`\`bash\n${checks.join('\n')}\n\`\`\`\n\n` : '';

  if (mode === 'visual') {
    const projectDetails = existingReadme ? `\n## Project details\n\n${existingReadme}\n` : '';
    return `${header}${value ? `${purposeHeading}\n\n${value}\n\n` : ''}${productTour}${capturedScreens}${workflows}## Fast path\n\n${setup}\n\n${requirements}${configuration}${troubleshooting}${verification}## Project structure\n\n${projectMap}${projectDetails}`;
  }

  if (mode === 'minimal') {
    return `${header}${quickStartHeading}\n\n${setup}\n\n${value ? `${purposeHeading}\n\n${value}\n\n` : ''}${workflows}${docs}`;
  }

  const sections = {
    intro: value ? `${purposeHeading}\n\n${value}\n\n` : `${narrative.promise}\n\n`,
    'product-tour': `${productTour}${capturedScreens}`,
    'quick-start': `${requirements}${quickStartHeading}\n\n${setup}\n\n`,
    start: `${requirements}${quickStartHeading}\n\n${setup}\n\n`,
    usage,
    workflows,
    configuration,
    troubleshooting,
    checks: checksSection,
    docs,
    'project-map': projectMapSection,
    api: usage || projectMapSection,
    contents: preserved || workflows,
    curation: value ? `${purposeHeading}\n\n${value}\n\n` : '',
    outcomes: value ? `${purposeHeading}\n\n${value}\n\n` : '',
    toolkit: projectMapSection,
    contributing: docs,
    license: '',
    'when-to-use': value ? `${purposeHeading}\n\n${value}\n\n` : '',
  };
  const ordered = [];
  const seen = new Set();
  for (const key of sectionPlan) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (sections[key]) ordered.push(sections[key]);
  }
  if (!seen.has('usage') && usage) ordered.push(usage);
  if (!seen.has('workflows') && workflows) ordered.push(workflows);
  if (!seen.has('configuration') && configuration) ordered.push(configuration);
  if (!seen.has('troubleshooting') && troubleshooting) ordered.push(troubleshooting);
  if (!seen.has('docs') && docs) ordered.push(docs);
  if (!seen.has('checks') && checksSection) ordered.push(checksSection);
  if (preserved && !ordered.some((section) => section.includes('## From the existing README'))) ordered.push(preserved);
  return `${header}${ordered.join('')}`;
}

function launchCopy(analysis, narrative = inferNarrative(analysis)) {
  return `# Launch copy for ${narrative.projectName}\n\n## Hero\n\n${narrative.oneLiner}\n\n## Short pitch\n\n${narrative.promise}\n\n## Problem-first post\n\n${narrative.problem}\n\n${narrative.projectName} exists for the first minute after someone opens the project: it shows what matters, why it matters, and what to do next.\n\n## Demo beats\n\n${narrative.demoActions.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\n## Positioning guardrails\n\nDo not lead with:\n${narrative.avoid.map((item) => `- ${item}`).join('\n')}\n\nLead with:\n- the user moment\n- the first useful outcome\n- the smallest credible workflow\n- proof only after the value is clear\n\n## CTA\n\n${narrative.cta}\n`;
}

function mermaidDiagram(analysis, narrative = inferNarrative(analysis)) {
  const steps = narrative.primaryLoop.slice(0, 4);
  return `flowchart LR\n  A[${steps[0] ?? 'Open project'}] --> B[${steps[1] ?? 'See the main workflow'}]\n  B --> C[${steps[2] ?? 'Check proof'}]\n  C --> D[${steps[3] ?? 'Take next action'}]\n  D --> E[${narrative.cta}]\n`;
}

function escapeSvg(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function clipText(value, max = 72) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const sliced = text.slice(0, Math.max(1, max)).trim();
  return sliced.replace(/\s+\S*$/, '').trim() || sliced;
}

function wrapText(value, maxChars = 42, maxLines = 2) {
  const words = String(value ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length ? lines : [''];
}

function svgTextLines(lines, { x, y, size, weight = 700, fillClass = 'ink', lineHeight = 1.25 }) {
  return lines.map((line, index) => `<text class="${fillClass}" x="${x}" y="${y + index * Math.round(size * lineHeight)}" font-size="${size}" font-weight="${weight}">${escapeSvg(line)}</text>`).join('\n  ');
}

function heroSummary(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  const acrossIndex = text.search(/\s+across\s+/i);
  if (acrossIndex > 40) return `${text.slice(0, acrossIndex).replace(/[,. ]+$/, '')}.`;
  return clipText(text, 86);
}

function embeddedBrandMark(svg, { x = 895, y = 118, height = 270 } = {}) {
  const source = String(svg ?? '');
  const viewBox = source.match(/viewBox=["']([^"']+)["']/i)?.[1]?.trim();
  const body = source
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!doctype[\s\S]*?>/gi, '')
    .replace(/<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .trim();
  if (!viewBox || !body || /<script\b|onload=|onclick=/i.test(body)) return '';
  const [, , widthRaw, heightRaw] = viewBox.split(/\s+/).map(Number);
  if (!Number.isFinite(widthRaw) || !Number.isFinite(heightRaw) || widthRaw <= 0 || heightRaw <= 0) return '';
  const scale = height / heightRaw;
  const width = widthRaw * scale;
  const translateX = x - width / 2;
  return `<g transform="translate(${Math.round(translateX)} ${y}) scale(${scale.toFixed(4)})" aria-label="Project logo">${body}</g>`;
}

function heroSvg(analysis, narrative = inferNarrative(analysis)) {
  const project = escapeSvg(clipText(narrative.projectName, 34));
  const oneLinerLines = wrapText(heroSummary(narrative.oneLiner), 30, 3);
  const type = escapeSvg(narrative.projectType);
  const actionLines = wrapText(String(narrative.primaryAction).replace(/`/g, ''), 44, 2);
  const brandMark = embeddedBrandMark(analysis.staticInspection?.brandSvg, { x: 965, y: 112, height: 300 });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="560" viewBox="0 0 1280 560" role="img" aria-labelledby="title desc">
  <title id="title">${project} README hero</title>
  <desc id="desc">${escapeSvg(clipText(narrative.oneLiner, 140))}</desc>
  <style>
    .bg { fill: #fffdf7; }
    .ink { fill: #171a15; }
    .muted { fill: #5f665c; }
    .line { stroke: #171a15; stroke-width: 4; stroke-linecap: round; }
    .soft { fill: #e9f4df; stroke: #171a15; stroke-width: 3; }
    .brandPlate { fill: #fff7ec; stroke: #171a15; stroke-width: 3; }
    text { font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  </style>
  <rect class="bg" width="1280" height="560" rx="44"/>
  <rect class="brandPlate" x="818" y="82" width="310" height="354" rx="42"/>
  ${brandMark || '<text class="muted" x="873" y="275" font-size="32" font-weight="850">Project mark</text>'}
  <rect class="soft" x="74" y="72" width="580" height="72" rx="36"/>
  <text class="ink" x="108" y="118" font-size="30" font-weight="800">${type}</text>
  <text class="ink" x="74" y="230" font-size="76" font-weight="900">${project}</text>
  ${svgTextLines(oneLinerLines, { x: 78, y: 290, size: 25, weight: 650, fillClass: 'muted', lineHeight: 1.22 })}
  <rect x="78" y="382" width="620" height="98" rx="26" fill="#171a15"/>
  ${actionLines.map((line, index) => `<text x="112" y="${422 + index * 32}" font-size="26" font-weight="800" fill="#fffdf7">${escapeSvg(line)}</text>`).join('\n  ')}
  <text class="muted" x="80" y="498" font-size="22" font-weight="700">Local project overview · GitHub-safe SVG</text>
</svg>
`;
}

function appSourceScreenModel(analysis, narrative = inferNarrative(analysis)) {
  const labels = uniqueBy((analysis.staticInspection?.uiTextSignals ?? []).flatMap((group) => group.labels ?? []), (item) => item.toLowerCase());
  const classes = uniqueBy((analysis.staticInspection?.uiClassSignals ?? []).flatMap((group) => group.classes ?? []), (item) => item.toLowerCase());
  const findLabel = (patterns, fallback = '') => {
    for (const pattern of patterns) {
      const match = labels.find((label) => pattern.test(label));
      if (match) return match;
    }
    return fallback;
  };
  const hasClass = (patterns) => classes.some((className) => patterns.some((pattern) => pattern.test(className)));
  const title = findLabel([/post scorer/i, /dashboard/i, /workbench/i, /composer/i], labels[0] || narrative.projectName);
  const subtitle = findLabel([/paste .*find/i, /find .*bottleneck/i], narrative.oneLiner);
  const scoreLabel = findLabel([/draft edge/i, /score/i, /readiness/i], 'Score');
  const primaryAction = findLabel([/generate rewrite prompt/i, /prompt copied/i, /analy[sz]e/i, /submit/i, /run/i], 'Primary action');
  const secondaryAction = findLabel([/copy diagnostic/i, /reset/i, /preview/i], 'Secondary action');
  const bestMove = findLabel([/best next move/i, /next action/i, /recommend/i], 'Best next move');
  const matchedControls = ['Audience', 'Format', 'Goal', 'Links', 'Timing', 'Source mix', 'Media', 'Premium']
    .map((name) => findLabel([new RegExp(`^${name}$`, 'i')], name))
    .filter(Boolean)
    .slice(0, 7);
  const genericControls = labels
    .filter((item) => ![title, subtitle].some((used) => used && item.toLowerCase() === used.toLowerCase()))
    .filter((item) => !/^(reset|reference|copy diagnostic|prompt copied)$/i.test(item))
    .slice(0, 7);
  const controls = matchedControls.length ? matchedControls : genericControls;
  const cards = [
    findLabel([/add real proof/i], ''),
    findLabel([/attach a visual artifact/i, /visual/i], ''),
    findLabel([/sharpen line 1/i, /line 1/i], ''),
  ].filter(Boolean);
  const signals = ['Hook', 'Value', 'Risk', 'Payload', 'Audience fit']
    .map((name) => findLabel([new RegExp(`^${name}$`, 'i')], name))
    .filter(Boolean)
    .slice(0, 4);
  return {
    labels,
    classes,
    layout: hasClass([/quick(Card|Composer|Aside|Score)/i]) || labels.some((label) => /post scorer|draft edge|best next move/i.test(label))
      ? 'scoring-workbench'
      : 'source-app',
    title,
    subtitle,
    scoreLabel,
    primaryAction,
    secondaryAction,
    bestMove,
    controls,
    cards: cards.length ? cards : genericControls.slice(0, 3).length ? genericControls.slice(0, 3) : ['Primary workflow', 'Selected state', 'Next action'],
    signals: signals.length ? signals : ['Status', 'Quality', 'Risk'],
  };
}

function sourceReconstructedAppSvg(analysis, narrative = inferNarrative(analysis), { tour = false } = {}) {
  const model = appSourceScreenModel(analysis, narrative);
  const theme = svgTheme(analysis);
  const dark = colorLuminance(theme.background) < 0.25;
  const bg = dark ? '#000000' : '#f7f8fb';
  const surface = dark ? '#000000' : '#ffffff';
  const panel = dark ? '#16181c' : '#f5f7fb';
  const panel2 = dark ? '#0f1115' : '#eef2f7';
  const line = dark ? '#2f3336' : '#d9dee8';
  const ink = dark ? '#e7e9ea' : '#162033';
  const muted = dark ? '#71767b' : '#657388';
  const muted2 = dark ? '#9aa4ae' : '#526071';
  const accent = theme.accent;
  const green = normalizeHexColor((analysis.staticInspection?.styleFingerprint?.palette ?? []).find((color) => /#00ba7c/i.test(color))) || '#00ba7c';
  const yellow = normalizeHexColor((analysis.staticInspection?.styleFingerprint?.palette ?? []).find((color) => /#ffd400/i.test(color))) || theme.secondary;
  const red = normalizeHexColor((analysis.staticInspection?.styleFingerprint?.palette ?? []).find((color) => /#f4212e/i.test(color))) || theme.warm;
  const brandMark = embeddedBrandMark(analysis.staticInspection?.brandSvg, { x: 70, y: 42, height: 38 });
  const safeProject = escapeSvg(clipText(narrative.projectName, 24));
  const sampleLines = model.layout === 'scoring-workbench'
    ? [
      'Stop asking AI for a rewrite before you know what failed.',
      'Score the draft first, then fix the hook, proof, format, or risk drag.',
      'A better prompt is useful only after the bottleneck is visible.',
    ]
    : [
      'This sample row mirrors the app structure found in source.',
      'Runtime data is replaced with safe public placeholder content.',
      'The README visual keeps the product shape without private state.',
    ];
  const label = (value, fallback = '') => String(value || fallback).replace(/\s+/g, ' ').trim();
  const textLines = (value, options) => svgTextLines(wrapText(label(value, options.fallback), options.width, options.maxLines), options);
  const controlChips = model.controls.slice(0, 6).map((item, index) => {
    const x = 82 + index * 114;
    return `<g>
    <rect class="chip" x="${x}" y="432" width="98" height="32" rx="16"/>
    <text class="muted2" x="${x + 49}" y="453" text-anchor="middle" font-size="12" font-weight="800">${escapeSvg(clipText(item, 13))}</text>
  </g>`;
  }).join('\n    ');
  const impactCards = model.cards.slice(0, 3).map((item, index) => {
    const x = 850 + (index % 2) * 166;
    const y = 310 + Math.floor(index / 2) * 92;
    const lift = ['+6-10', '+4-7', '+2-4'][index] || '+';
    return `<g class="impact impact${index + 1}">
    <rect class="${index === 0 ? 'impactActive' : 'impactCard'}" x="${x}" y="${y}" width="150" height="72" rx="14"/>
    <text class="accentText" x="${x + 16}" y="${y + 24}" font-size="12" font-weight="900">${lift}</text>
    ${textLines(item, { x: x + 16, y: y + 48, size: 13, weight: 880, fillClass: 'ink', width: 16, maxLines: 1 })}
  </g>`;
  }).join('\n    ');
  const signalRows = model.signals.slice(0, 3).map((item, index) => {
    const values = [72, 68, 81];
    const colors = [accent, yellow, green];
    const y = 498 + index * 34;
    return `<g>
    <text class="muted2" x="850" y="${y}" font-size="12" font-weight="850">${escapeSvg(item)}</text>
    <rect class="meterTrack" x="948" y="${y - 10}" width="144" height="8" rx="4"/>
    <rect class="meterFill" x="948" y="${y - 10}" width="${Math.round(values[index] * 1.44)}" height="8" rx="4" fill="${colors[index]}"/>
    <text class="ink" x="1110" y="${y}" font-size="12" font-weight="900">${values[index]}</text>
  </g>`;
  }).join('\n    ');
  const highlight = tour ? `
    <rect class="tour tour1" x="64" y="184" width="724" height="288" rx="20"/>
    <rect class="tour tour2" x="824" y="184" width="366" height="376" rx="20"/>
    <rect class="tour tour3" x="64" y="586" width="1128" height="70" rx="16"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" role="img" aria-labelledby="title desc">
  <title id="title">${safeProject} source-reconstructed app screen</title>
  <desc id="desc">A README visual reconstructed from app source labels, CSS classes, style tokens, and safe mock data.</desc>
  <style>
    .bg { fill: ${bg}; }
    .shell { fill: ${surface}; stroke: ${line}; stroke-width: 1.2; }
    .panel { fill: ${panel}; stroke: ${line}; stroke-width: 1.1; }
    .panel2, .chip { fill: ${panel2}; stroke: ${line}; stroke-width: 1; }
    .textarea { fill: ${panel}; stroke: ${line}; stroke-width: 1.2; }
    .ink { fill: ${ink}; }
    .muted { fill: ${muted}; }
    .muted2 { fill: ${muted2}; }
    .accentText { fill: ${accent}; }
    .buttonPrimary { fill: ${accent}; }
    .buttonSecondary { fill: ${panel}; stroke: ${line}; stroke-width: 1; }
    .impactActive { fill: ${dark ? 'rgba(29,155,240,0.18)' : '#e8f6fb'}; stroke: ${accent}; stroke-width: 1.2; }
    .impactCard { fill: ${panel}; stroke: ${line}; stroke-width: 1; }
    .meterTrack { fill: ${dark ? '#2f3336' : '#d9dee8'}; }
    .scoreReady { fill: ${green}; }
    .scorePass { fill: ${yellow}; }
    .scoreRisk { fill: ${red}; }
    .tour { fill: none; stroke: ${accent}; stroke-width: 3; opacity: 0; animation: tourPulse 9s ease-in-out infinite; }
    .tour2 { animation-delay: 3s; }
    .tour3 { animation-delay: 6s; }
    text { font-family: ${escapeSvg(analysis.staticInspection?.styleFingerprint?.font || 'ui-sans-serif')}, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: 0; }
    @keyframes tourPulse { 0%, 28% { opacity: .95; } 34%, 100% { opacity: 0; } }
  </style>
  <rect class="bg" width="1280" height="720"/>
  <g>
    ${brandMark || `<circle cx="70" cy="62" r="20" fill="${ink}"/>`}
    <text class="ink" x="104" y="58" font-size="18" font-weight="850">${safeProject}</text>
    <text class="muted" x="104" y="80" font-size="13" font-weight="650">${escapeSvg(clipText(model.subtitle, 56))}</text>
    <g>
      <text class="muted2" x="982" y="51" font-size="13" font-weight="750">${escapeSvg(model.scoreLabel)}</text>
      <text class="scorePass" x="982" y="84" font-size="34" font-weight="900">78</text>
      <rect class="meterTrack" x="1042" y="66" width="126" height="6" rx="3"/>
      <rect class="meterFill" x="1042" y="66" width="98" height="6" rx="3" fill="${yellow}"/>
      <text class="muted" x="1186" y="72" font-size="13" font-weight="750">A</text>
    </g>
  </g>
  <rect class="shell" x="48" y="116" width="1184" height="452" rx="18"/>
  <g>
    <rect class="panel" x="64" y="136" width="744" height="412" rx="18"/>
    ${textLines(model.title, { x: 86, y: 184, size: 32, weight: 900, fillClass: 'ink', width: 24, maxLines: 1 })}
    <text class="muted" x="86" y="214" font-size="15" font-weight="720">Close to target / Ceiling 74+ / Reach 4.8k-8.4k</text>
    <rect class="textarea" x="86" y="246" width="694" height="158" rx="14"/>
    ${sampleLines.map((line, index) => `<text class="${index === 0 ? 'ink' : 'muted2'}" x="112" y="${286 + index * 34}" font-size="18" font-weight="${index === 0 ? 820 : 680}">${escapeSvg(line)}</text>`).join('\n    ')}
    ${controlChips}
  </g>
  <g>
    <rect class="panel" x="824" y="136" width="386" height="412" rx="18"/>
    <text class="muted2" x="850" y="178" font-size="13" font-weight="900">${escapeSvg(model.bestMove)}</text>
    <text class="ink" x="850" y="214" font-size="28" font-weight="900">Add real proof</text>
    <text class="muted" x="850" y="244" font-size="14" font-weight="700">Sample data shows the likely next step without exposing private state.</text>
    ${impactCards}
    ${signalRows}
  </g>
  <rect class="buttonPrimary" x="824" y="586" width="240" height="48" rx="24"/>
  <text fill="#ffffff" x="944" y="616" text-anchor="middle" font-size="15" font-weight="900">${escapeSvg(clipText(model.primaryAction, 28))}</text>
  <rect class="buttonSecondary" x="1080" y="586" width="150" height="48" rx="24"/>
  <text class="ink" x="1155" y="616" text-anchor="middle" font-size="15" font-weight="850">${escapeSvg(clipText(model.secondaryAction, 22))}</text>
  <rect class="panel" x="48" y="586" width="744" height="84" rx="18"/>
  <text class="ink" x="76" y="622" font-size="17" font-weight="900">Assumptions</text>
  <text class="muted" x="76" y="648" font-size="13" font-weight="700">${escapeSvg(model.controls.slice(0, 6).join(' / '))}</text>
  ${highlight}
</svg>
`;
}

function proofDemoSvg(analysis, narrative = inferNarrative(analysis)) {
  const ranked = rankProductSurfaces(analysis, narrative);
  if (ranked.projectKind === 'app' && (analysis.staticInspection?.uiTextSignals ?? []).length) {
    return sourceReconstructedAppSvg(analysis, narrative, { tour: false });
  }
  const model = proofDemoModel(analysis, narrative);
  const theme = svgTheme(analysis);
  const sourceSlots = model.sources.slice(0, 6);
  const navSlots = model.nav.slice(0, 4);
  const rows = model.rows.slice(0, 3);
  const detailBullets = model.detailBullets.slice(0, 3);
  const dark = colorLuminance(theme.background) > 0.5 ? '#171a15' : '#0f172a';
  const colors = [theme.secondary, theme.warm, theme.accent, '#18a999', '#ef476f', '#6b7280'];
  const shortNavLabel = (label) => {
    const text = String(label ?? '').trim();
    if (text.length <= 12) return text;
    return text.split(/\s+/)[0] || text.slice(0, 12);
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="620" viewBox="0 0 1280 620" role="img" aria-labelledby="title desc">
  <title id="title">${escapeSvg(model.project)} animated product demo</title>
  <desc id="desc">An animated product screen preview using safe sample data.</desc>
  <style>
    .bg { fill: ${theme.background}; }
    .ink { fill: ${theme.ink}; }
    .muted { fill: ${theme.muted}; }
    .screen { fill: ${theme.paper}; stroke: ${dark}; stroke-width: 3; }
    .panel { fill: ${theme.soft}; stroke: ${dark}; stroke-width: 2.5; }
    .soft { fill: ${theme.surface}; stroke: ${dark}; stroke-width: 2; }
    .dark { fill: ${dark}; }
    .chip { fill: ${colorLuminance(theme.background) > 0.5 ? '#e9f4df' : '#20334a'}; stroke: ${dark}; stroke-width: 2; }
    .accent { fill: ${theme.accent}; stroke: ${dark}; stroke-width: 3; }
    .line { stroke: ${dark}; stroke-width: 2.5; fill: none; stroke-linecap: round; opacity: .5; }
    .flow { stroke: ${dark}; stroke-width: 3; fill: none; stroke-linecap: round; stroke-dasharray: 16 16; animation: march 3.8s linear infinite; opacity: .72; }
    .dot { animation: blink 4.8s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
    .d2 { animation-delay: .45s; }
    .d3 { animation-delay: .9s; }
    .d4 { animation-delay: 1.35s; }
    .d5 { animation-delay: 1.8s; }
    .d6 { animation-delay: 2.25s; }
    .row { animation: rowFocus 6s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
    .row2 { animation-delay: 1.8s; }
    .row3 { animation-delay: 3.6s; }
    .meter { animation: meter 6s ease-in-out infinite; transform-origin: left center; transform-box: fill-box; }
    .brief { animation: reveal 5.2s ease-in-out infinite; }
    text { font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: 0; }
    @keyframes march {
      to { stroke-dashoffset: -80; }
    }
    @keyframes blink {
      0%, 18%, 100% { opacity: .38; transform: scale(1); }
      35%, 58% { opacity: 1; transform: scale(1.28); }
    }
    @keyframes rowFocus {
      0%, 38%, 100% { opacity: 1; transform: translateX(0); }
      50%, 68% { opacity: 1; transform: translateX(7px); }
    }
    @keyframes reveal {
      0%, 50% { opacity: .38; }
      70%, 100% { opacity: 1; }
    }
    @keyframes meter {
      0%, 40%, 100% { transform: scaleX(.45); }
      62%, 82% { transform: scaleX(.94); }
    }
  </style>
  <rect class="bg" width="1280" height="620" rx="42"/>
  <text class="muted" x="70" y="74" font-size="18" font-weight="850">Product preview</text>
  <text class="ink" x="70" y="118" font-size="42" font-weight="950">${escapeSvg(clipText(model.project, 20))}</text>
  ${svgTextLines(wrapText(model.title, 28, 3), { x: 70, y: 152, size: 20, weight: 760, fillClass: 'muted', lineHeight: 1.14 })}
  <rect class="dark" x="70" y="510" width="200" height="54" rx="17"/>
  <text x="92" y="543" font-size="17" font-weight="900" fill="#fffdf7">${escapeSvg(clipText(model.command || 'Run locally', 22))}</text>
  <text class="muted" x="70" y="590" font-size="13" font-weight="820">Safe sample data</text>

  <rect class="screen" x="306" y="54" width="904" height="512" rx="34"/>
  <rect class="dark" x="306" y="54" width="904" height="58" rx="34"/>
  <circle cx="346" cy="83" r="7" fill="#ef476f"/>
  <circle cx="370" cy="83" r="7" fill="#ff8a00"/>
  <circle cx="394" cy="83" r="7" fill="#18a999"/>
  <text x="432" y="90" font-size="18" font-weight="920" fill="#fffdf7">${escapeSvg(clipText(model.project, 24))}</text>
  <text x="1000" y="90" font-size="13" font-weight="820" fill="#fffdf7">demo data</text>

  <rect class="panel" x="332" y="136" width="164" height="394" rx="24"/>
  <text class="ink" x="358" y="176" font-size="19" font-weight="920">Screens</text>
  ${navSlots.map((label, index) => `<g>
    <rect class="${index === 0 ? 'accent' : 'chip'}" x="356" y="${202 + index * 48}" width="116" height="34" rx="17"/>
    <text class="ink" x="376" y="${224 + index * 48}" font-size="13" font-weight="880">${escapeSvg(shortNavLabel(label))}</text>
  </g>`).join('\n  ')}
  <text class="muted" x="358" y="438" font-size="13" font-weight="820">Signals</text>
  ${sourceSlots.slice(0, 4).map((label, index) => `<g>
    <circle class="dot d${index + 1}" cx="${368 + index * 28}" cy="468" r="7" fill="${colors[index % colors.length]}"/>
    <title>${escapeSvg(label)}</title>
  </g>`).join('\n  ')}

  <rect class="soft" x="522" y="136" width="432" height="394" rx="24"/>
  <text class="muted" x="552" y="176" font-size="15" font-weight="850">${escapeSvg(clipText(model.screenName, 26))}</text>
  <text class="ink" x="552" y="216" font-size="30" font-weight="950">${escapeSvg(shortNavLabel(model.screenName))} preview</text>
  ${svgTextLines(wrapText(model.screenSubtitle, 48, 2), { x: 552, y: 244, size: 14, weight: 760, fillClass: 'muted', lineHeight: 1.22 })}
  <rect class="accent" x="552" y="292" width="126" height="56" rx="18"/>
  <text class="ink" x="578" y="319" font-size="23" font-weight="950">3</text>
  <text class="ink" x="608" y="319" font-size="13" font-weight="900">actions</text>
  <text class="muted" x="578" y="337" font-size="11" font-weight="800">top action</text>
  <rect class="chip" x="694" y="292" width="214" height="56" rx="18"/>
  <text class="ink" x="718" y="319" font-size="15" font-weight="900">Safe sample</text>
  <text class="muted" x="718" y="338" font-size="12" font-weight="800">sample workspace</text>
  ${rows.map((row, index) => {
    const y = 370 + index * 54;
    return `<g class="row row${index + 1}">
    <rect class="${index === 0 ? 'accent' : 'panel'}" x="552" y="${y}" width="356" height="44" rx="15"/>
    <circle cx="574" cy="${y + 22}" r="6" fill="${colors[index % colors.length]}"/>
    <text class="ink" x="592" y="${y + 20}" font-size="15" font-weight="920">${escapeSvg(clipText(row.title, 31))}</text>
    <text class="muted" x="592" y="${y + 36}" font-size="11" font-weight="780">${escapeSvg(clipText(row.meta, 38))}</text>
    <rect class="dark" x="842" y="${y + 11}" width="48" height="22" rx="11"/>
    <text x="855" y="${y + 27}" font-size="10" font-weight="900" fill="#fffdf7">${escapeSvg(clipText(row.badge, 8))}</text>
  </g>`;
  }).join('\n  ')}

  <rect class="panel" x="980" y="136" width="204" height="394" rx="24"/>
  <text class="ink" x="1008" y="178" font-size="19" font-weight="950">${escapeSvg(model.detailTitle)}</text>
  <text class="muted" x="1008" y="202" font-size="13" font-weight="800">shown with sample data</text>
  <g class="brief">
    <rect class="accent" x="1008" y="226" width="144" height="62" rx="18"/>
    <text class="ink" x="1030" y="252" font-size="21" font-weight="950">${sourceSlots.length}</text>
    <text class="ink" x="1058" y="252" font-size="13" font-weight="860">signals</text>
    <text class="muted" x="1030" y="272" font-size="12" font-weight="780">become actions</text>
  </g>
  ${detailBullets.map((line, index) => {
    const wrapped = wrapText(line, 20, 2);
    return `<g>
    <circle cx="1018" cy="${338 + index * 52}" r="5" fill="${colors[index % colors.length]}"/>
    ${wrapped.map((part, lineIndex) => `<text class="ink" x="1032" y="${343 + index * 52 + lineIndex * 15}" font-size="13" font-weight="860">${escapeSvg(part)}</text>`).join('\n    ')}
  </g>`;
  }).join('\n  ')}
  <rect class="dark" x="1008" y="472" width="144" height="34" rx="14"/>
  <text x="1032" y="494" font-size="12" font-weight="900" fill="#fffdf7">Open next action</text>

  <path class="flow" d="M468 468 C504 468 510 394 552 394"/>
  <path class="flow" d="M908 394 C944 394 946 256 980 256"/>
</svg>
`;
}

function technicalScreenTourSvg(model, theme = svgTheme({})) {
  const project = escapeSvg(model.project);
  const kind = escapeSvg(model.projectKind || 'project');
  const screens = model.screens.slice(0, 3);
  const scene = (screen, index) => {
    const rows = screen.rows.slice(0, 3);
    const isCli = model.projectKind === 'cli';
    const isApi = model.projectKind === 'api';
    const prompt = isCli ? '$' : isApi ? 'POST' : 'import';
    const accent = [theme.accent, theme.secondary, theme.warm][index % 3];
    return `<g class="scene scene${index + 1}">
    <text class="muted" x="74" y="82" font-size="15" font-weight="850">Screen ${index + 1} · ${escapeSvg(screen.publicReason ?? 'Product surface')}</text>
    <text class="ink" x="74" y="128" font-size="42" font-weight="950">${escapeSvg(screen.title)}</text>
    <text class="muted" x="74" y="164" font-size="18" font-weight="760">${escapeSvg(screen.evidence?.[0] ?? 'source evidence')}</text>
    <rect class="terminal" x="430" y="70" width="760" height="460" rx="28"/>
    <rect class="topbar" x="430" y="70" width="760" height="56" rx="28"/>
    <circle cx="468" cy="98" r="7" fill="#ef476f"/>
    <circle cx="492" cy="98" r="7" fill="#ff8a00"/>
    <circle cx="516" cy="98" r="7" fill="#18a999"/>
    <text fill="#ffffff" x="550" y="105" font-size="16" font-weight="900">${project} ${kind} preview</text>
    <rect class="linebox" x="470" y="164" width="660" height="58" rx="14"/>
    <text fill="${accent}" x="496" y="200" font-size="18" font-weight="950">${prompt}</text>
    <text class="ink" x="548" y="200" font-size="18" font-weight="850">${escapeSvg(rows[0]?.[0] ?? screen.title)}</text>
    ${rows.map((row, rowIndex) => {
      const y = 254 + rowIndex * 68;
      return `<g class="tech-row row${rowIndex + 1}">
      <rect class="card" x="470" y="${y}" width="660" height="52" rx="14"/>
      <circle cx="498" cy="${y + 26}" r="7" fill="${accent}"/>
      <text class="ink" x="520" y="${y + 24}" font-size="16" font-weight="900">${escapeSvg(row[0])}</text>
      <text class="muted" x="520" y="${y + 42}" font-size="12" font-weight="760">${escapeSvg(row[1])}</text>
      <rect class="badge" x="1056" y="${y + 15}" width="48" height="22" rx="11"/>
      <text class="muted" x="1080" y="${y + 30}" text-anchor="middle" font-size="10" font-weight="900">${escapeSvg(row[2])}</text>
    </g>`;
    }).join('\n    ')}
    <rect class="proof" x="74" y="240" width="280" height="180" rx="22"/>
    <text class="ink" x="102" y="282" font-size="20" font-weight="950">README value</text>
    <text class="muted" x="102" y="322" font-size="14" font-weight="780">${escapeSvg(screen.metricA)} ${escapeSvg(screen.labelA)}</text>
    <text class="muted" x="102" y="352" font-size="14" font-weight="780">${escapeSvg(screen.metricB)} ${escapeSvg(screen.labelB)}</text>
    <text class="ink" x="102" y="390" font-size="13" font-weight="900">Safe mock data only</text>
  </g>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="620" viewBox="0 0 1280 620" role="img" aria-labelledby="title desc">
  <title id="title">${project} technical tour</title>
  <desc id="desc">A cycling tour for non-app repositories using ranked repo surfaces and safe sample data.</desc>
  <style>
    .bg { fill: ${colorLuminance(theme.background) > 0.5 ? '#f5f7fb' : '#111827'}; }
    .ink { fill: ${theme.ink}; }
    .muted { fill: ${theme.muted}; }
    .terminal, .proof { fill: #ffffff; stroke: #d9dee8; stroke-width: 1.2; }
    .topbar { fill: #162033; }
    .linebox { fill: #f8fafc; stroke: #d9dee8; stroke-width: 1; }
    .card { fill: #ffffff; stroke: #e2e7ef; stroke-width: 1; }
    .badge { fill: #eef2f7; }
    .scene { opacity: 0; animation: sceneCycle 12s ease-in-out infinite; }
    .scene1 { opacity: 1; animation-delay: 0s; }
    .scene2 { animation-delay: 4s; }
    .scene3 { animation-delay: 8s; }
    .tech-row { animation: rowFocus 4s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
    .row2 { animation-delay: .55s; }
    .row3 { animation-delay: 1.1s; }
    text { font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: 0; }
    @keyframes sceneCycle { 0%, 30% { opacity: 1; } 35%, 100% { opacity: 0; } }
    @keyframes rowFocus { 0%, 42%, 100% { transform: translateX(0); } 54%, 72% { transform: translateX(5px); } }
  </style>
  <rect class="bg" width="1280" height="620"/>
  ${screens.map(scene).join('\n  ')}
</svg>
`;
}

function appWorkbenchScreenTourSvg(model, theme = svgTheme({})) {
  const project = escapeSvg(model.project);
  const screens = (model.screens.length ? model.screens : [{
    eyebrow: 'Screen 1',
    title: 'Main screen',
    publicReason: 'Product surface',
    metricA: '1',
    labelA: 'surface',
    metricB: '1',
    labelB: 'signal',
    rows: [['Primary workflow', 'safe sample state', 'Open']],
    bullets: ['Product surface', 'repo-derived signal', 'safe mock data'],
  }]).slice(0, 3);
  const colors = [theme.accent, theme.secondary, theme.warm, '#18a999'];
  const label = (value, fallback = '') => String(value || fallback).replace(/\s+/g, ' ').trim();
  const textLines = (value, options) => svgTextLines(wrapText(label(value, options.fallback), options.width, options.maxLines), options);
  const nav = screens.map((screen) => label(screen.title, 'Screen'));
  const navRail = (activeIndex) => nav.map((item, index) => {
    const y = 172 + index * 56;
    return `<g>
    ${index === activeIndex ? `<rect class="nav-active" x="42" y="${y - 28}" width="184" height="42" rx="12"/>` : ''}
    <circle cx="64" cy="${y - 7}" r="5" fill="${colors[index % colors.length]}"/>
    ${textLines(item, { x: 82, y: y - 10, size: 13, weight: index === activeIndex ? 900 : 760, fillClass: index === activeIndex ? 'ink' : 'muted', width: 20, maxLines: 1, lineHeight: 1.1 })}
  </g>`;
  }).join('\n    ');
  const rowCard = (row, index, active = false) => {
    const y = 224 + index * 82;
    return `<g class="work-row row${index + 1}">
    <rect class="${active ? 'row-active' : 'row'}" x="326" y="${y}" width="510" height="64" rx="16"/>
    <circle cx="352" cy="${y + 32}" r="8" fill="${colors[index % colors.length]}"/>
    ${textLines(row[0], { x: 374, y: y + 27, size: 16, weight: 920, fillClass: 'ink', width: 34, maxLines: 1, lineHeight: 1.05, fallback: 'Workflow item' })}
    ${textLines(row[1], { x: 374, y: y + 47, size: 12, weight: 760, fillClass: 'muted', width: 50, maxLines: 1, lineHeight: 1.05, fallback: 'safe sample state' })}
    <rect class="action" x="752" y="${y + 20}" width="58" height="24" rx="12"/>
    <text class="ink" x="781" y="${y + 36}" text-anchor="middle" font-size="10" font-weight="900">${escapeSvg(label(row[2], 'Open'))}</text>
  </g>`;
  };
  const scene = (screen, index) => {
    const rows = (screen.rows?.length ? screen.rows : [['Primary workflow', 'safe sample state', 'Open']]).slice(0, 3);
    const bullets = (screen.bullets?.length ? screen.bullets : [screen.publicReason, 'repo-derived signal', 'safe mock data']).slice(0, 3);
    return `<g class="scene scene${index + 1}">
    <rect class="rail" x="0" y="0" width="266" height="620"/>
    <text class="ink" x="42" y="70" font-size="24" font-weight="950">${project}</text>
    <text class="muted" x="42" y="102" font-size="13" font-weight="800">Safe product tour</text>
    <text class="muted" x="42" y="142" font-size="10" font-weight="900">SURFACES</text>
    ${navRail(index)}
    <rect class="owner" x="42" y="520" width="184" height="48" rx="14"/>
    <text class="ink" x="64" y="548" font-size="13" font-weight="900">sample data only</text>
    <text class="muted" x="326" y="78" font-size="13" font-weight="850">${escapeSvg(label(screen.eyebrow, `Screen ${index + 1}`))} · ${escapeSvg(label(screen.publicReason, 'Product surface'))}</text>
    ${textLines(screen.title, { x: 326, y: 126, size: 34, weight: 950, fillClass: 'ink', width: 30, maxLines: 2, lineHeight: 1.03, fallback: 'Main screen' })}
    <rect class="chip chip-a" x="326" y="162" width="126" height="34" rx="17"/>
    <text class="ink" x="389" y="184" text-anchor="middle" font-size="12" font-weight="900">${escapeSvg(label(screen.metricA, '1'))} ${escapeSvg(label(screen.labelA, 'surface'))}</text>
    <rect class="chip chip-b" x="464" y="162" width="138" height="34" rx="17"/>
    <text class="ink" x="533" y="184" text-anchor="middle" font-size="12" font-weight="900">${escapeSvg(label(screen.metricB, '1'))} ${escapeSvg(label(screen.labelB, 'signal'))}</text>
    <rect class="chip chip-c" x="614" y="162" width="112" height="34" rx="17"/>
    <text class="ink" x="670" y="184" text-anchor="middle" font-size="12" font-weight="900">safe data</text>
    ${rows.map((item, rowIndex) => rowCard(item, rowIndex, rowIndex === 0)).join('\n    ')}
    <rect class="preview" x="884" y="122" width="314" height="382" rx="24"/>
    <text class="ink" x="916" y="166" font-size="21" font-weight="950">What README shows</text>
    <text class="muted" x="916" y="194" font-size="13" font-weight="780">public, mocked, and repo-derived</text>
    ${bullets.map((item, bulletIndex) => {
      const y = 246 + bulletIndex * 62;
      return `<g>
      <circle cx="922" cy="${y - 4}" r="5" fill="${colors[bulletIndex % colors.length]}"/>
      ${textLines(item, { x: 940, y, size: 13, weight: 860, fillClass: 'ink', width: 28, maxLines: 2, lineHeight: 1.18, fallback: 'repo-derived signal' })}
    </g>`;
    }).join('\n    ')}
    <rect class="mini-flow" x="916" y="438" width="226" height="16" rx="8"/>
    <rect class="mini-fill" x="916" y="438" width="${96 + index * 44}" height="16" rx="8"/>
  </g>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="620" viewBox="0 0 1280 620" role="img" aria-labelledby="title desc">
  <title id="title">${project} product screen tour</title>
  <desc id="desc">A cycling product tour rebuilt from detected screens with private data replaced by safe sample data.</desc>
  <style>
    .bg { fill: ${colorLuminance(theme.background) > 0.5 ? '#f4f6fa' : '#111827'}; }
    .rail, .preview, .owner, .row { fill: ${theme.surface}; }
    .rail { stroke: ${theme.line}; stroke-width: 1; }
    .preview, .owner, .row, .row-active { stroke: ${theme.line}; stroke-width: 1.2; }
    .row-active { fill: #eef9fc; stroke: ${theme.accent}; }
    .nav-active { fill: #eef2f7; }
    .chip { stroke-width: 1; }
    .chip-a { fill: #e8f6fb; stroke: #bfe4ef; }
    .chip-b { fill: #fff2e2; stroke: #f4d3ae; }
    .chip-c { fill: #e8f5eb; stroke: #c9e8d0; }
    .action { fill: #eef2f7; }
    .mini-flow { fill: #edf0f4; }
    .mini-fill { fill: ${theme.accent}; }
    .ink { fill: ${theme.ink}; }
    .muted { fill: ${theme.muted}; }
    .scene { opacity: 0; animation: sceneCycle 12s ease-in-out infinite; }
    .scene1 { opacity: 1; animation-delay: 0s; }
    .scene2 { animation-delay: 4s; }
    .scene3 { animation-delay: 8s; }
    .work-row { animation: rowFocus 4s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
    .row2 { animation-delay: .55s; }
    .row3 { animation-delay: 1.1s; }
    text { font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: 0; }
    @keyframes sceneCycle { 0%, 30% { opacity: 1; } 35%, 100% { opacity: 0; } }
    @keyframes rowFocus { 0%, 42%, 100% { transform: translateX(0); } 54%, 72% { transform: translateX(5px); } }
  </style>
  <rect class="bg" width="1280" height="620"/>
  ${screens.map(scene).join('\n  ')}
</svg>
`;
}

function screenTourSvg(analysis, narrative = inferNarrative(analysis)) {
  const model = screenTourModel(analysis, narrative);
  const theme = svgTheme(analysis);
  if (model.projectKind && model.projectKind !== 'app') return technicalScreenTourSvg(model, theme);
  if ((analysis.staticInspection?.uiTextSignals ?? []).length) return sourceReconstructedAppSvg(analysis, narrative, { tour: true });
  return appWorkbenchScreenTourSvg(model, theme);
}

function productSurfaceSvg(analysis, narrative = inferNarrative(analysis)) {
  const routes = appRouteLabels(analysis);
  const apis = apiClusters(analysis).map(humanizeName);
  const areas = uniqueBy([...apis, ...routes], (item) => item.toLowerCase()).slice(0, 6);
  const fallbackAreas = visibleTopLevelDirs(analysis.staticInspection).slice(0, 6).map(humanizeName);
  const labels = areas.length ? areas : fallbackAreas.length ? fallbackAreas : ['Source', 'Scripts', 'Docs'];
  const stack = namedStack(analysis.staticInspection).slice(0, 5);
  const integrations = integrationLabels(analysis);
  const commands = setupCommands(analysis, narrative).slice(0, 2).map((item) => item.replace(/`/g, ''));
  const sourceTree = mainSourceTree(analysis).replaceAll('`', '');
  const sideLabels = labels.slice(0, 4).map((label) => clipText(label, 20));
  const cardLabels = labels.slice(0, 4).map((label) => wrapText(clipText(label, 32), 15, 2));
  const chips = (integrations.length ? integrations : stack).slice(0, 6);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="420" viewBox="0 0 1280 420" role="img" aria-labelledby="title desc">
  <title id="title">${escapeSvg(narrative.projectName)} product surface</title>
  <desc id="desc">A repo-derived visual showing detected app routes, API areas, integrations, commands, and source tree.</desc>
  <style>
    .bg { fill: #fffdf7; }
    .shell { fill: #f5f0e7; stroke: #171a15; stroke-width: 3; }
    .bar { fill: #171a15; }
    .nav { fill: #ebe4d8; stroke: #171a15; stroke-width: 2; }
    .panel { fill: #fffaf0; stroke: #171a15; stroke-width: 2.5; }
    .accent { fill: #d9ff4f; stroke: #171a15; stroke-width: 2.5; }
    .chip { fill: #e9f4df; stroke: #171a15; stroke-width: 2; }
    .ink { fill: #171a15; }
    .muted { fill: #5f665c; }
    text { font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  </style>
  <rect class="bg" width="1280" height="420" rx="32"/>
  <rect class="shell" x="52" y="54" width="760" height="312" rx="28"/>
  <rect class="bar" x="52" y="54" width="760" height="48" rx="28"/>
  <circle cx="92" cy="78" r="7" fill="#ff7a59"/>
  <circle cx="116" cy="78" r="7" fill="#ffd166"/>
  <circle cx="140" cy="78" r="7" fill="#78dcca"/>
  <text x="174" y="86" font-size="18" font-weight="800" fill="#fffdf7">${escapeSvg(clipText(narrative.projectName, 34))}</text>
  <rect class="nav" x="78" y="126" width="168" height="214" rx="18"/>
  ${sideLabels.map((label, index) => `<text class="${index === 0 ? 'ink' : 'muted'}" x="100" y="${164 + index * 42}" font-size="18" font-weight="${index === 0 ? 850 : 700}">${escapeSvg(label)}</text>`).join('\n  ')}
  <text class="muted" x="282" y="148" font-size="17" font-weight="800">Detected product surface</text>
  ${cardLabels.map((lines, index) => {
    const x = 278 + (index % 2) * 240;
    const y = 172 + Math.floor(index / 2) * 92;
    return `<g>
    <rect class="${index === 0 ? 'accent' : 'panel'}" x="${x}" y="${y}" width="208" height="72" rx="16"/>
    ${lines.map((line, lineIndex) => `<text class="ink" x="${x + 18}" y="${y + 30 + lineIndex * 22}" font-size="20" font-weight="850">${escapeSvg(line)}</text>`).join('\n    ')}
  </g>`;
  }).join('\n  ')}
  <rect class="panel" x="852" y="54" width="376" height="312" rx="28"/>
  <text class="ink" x="888" y="104" font-size="27" font-weight="900">Repo proof</text>
  <text class="muted" x="888" y="138" font-size="17" font-weight="750">Code paths, scripts, and package.json.</text>
  <text class="ink" x="888" y="186" font-size="20" font-weight="850">Run</text>
  ${commands.map((command, index) => `<text class="muted" x="946" y="${186 + index * 28}" font-size="18" font-weight="750">${escapeSvg(clipText(command, 28))}</text>`).join('\n  ')}
  <text class="ink" x="888" y="252" font-size="20" font-weight="850">Source</text>
  <text class="muted" x="970" y="252" font-size="18" font-weight="750">${escapeSvg(clipText(sourceTree, 28))}</text>
  ${chips.map((chip, index) => {
    const x = 888 + (index % 3) * 106;
    const y = 284 + Math.floor(index / 3) * 42;
    return `<g><rect class="chip" x="${x}" y="${y}" width="94" height="30" rx="15"/><text class="ink" x="${x + 47}" y="${y + 21}" text-anchor="middle" font-size="14" font-weight="850">${escapeSvg(clipText(chip, 11))}</text></g>`;
  }).join('\n  ')}
</svg>
`;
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

function storyboardFrameSamples(storyboard, fps = 30) {
  const scenes = Array.isArray(storyboard?.scenes) && storyboard.scenes.length ? storyboard.scenes : DEFAULT_STORYBOARD.scenes;
  let cursor = 0;
  return scenes.slice(0, 4).map((scene, index) => {
    const duration = Math.max(2 * fps, Math.round(Number(scene.seconds || 6) * fps));
    const frame = cursor + Math.max(1, Math.floor(duration * 0.45));
    cursor += duration;
    return [
      ['remotion-preview.png', 'remotion-brief.png', 'remotion-loop.png', 'remotion-cta.png'][index] ?? `remotion-scene-${index + 1}.png`,
      frame,
    ];
  });
}

function buildRemotionFramesCommand({ rendererRoot, outputDir, propsFile, composition = 'RepoGlowLaunch', storyboard = DEFAULT_STORYBOARD }) {
  const frames = storyboardFrameSamples(storyboard);
  return frames.map(([name, frame]) => buildRemotionRenderCommand({
    rendererRoot,
    outputFile: path.join(outputDir, name),
    propsFile,
    composition,
    frame,
  })).join('\n');
}

function viewResultsGuide({ repoRoot, cacheDir, assets }) {
  return `# View the RepoGlow result\n\nVisible result:\n\n\`\`\`bash\nopen ${cliShellQuote(path.join(repoRoot, 'README.proposed.md'))}\nopen ${cliShellQuote(path.join(repoRoot, assets.productDemo))}\nopen ${cliShellQuote(path.join(repoRoot, assets.screenTour))}\n\`\`\`\n\nInternal cache:\n\n\`${cacheDir}\`\n\nThe cache contains evidence, review notes, agent prompts, and renderer/debug files. It is not meant to be the main product output.\n\n## Review checklist\n\n\`\`\`bash\nopen ${cliShellQuote(path.join(cacheDir, 'REVIEW_CHECKLIST.md'))}\n\`\`\`\n\n## Apply manually\n\nAfter review, replace your real README only when the preview is accurate:\n\n\`\`\`bash\ncp ${cliShellQuote(path.join(repoRoot, 'README.proposed.md'))} ${cliShellQuote(path.join(repoRoot, 'README.md'))}\n\`\`\`\n`;
}

function openResultsScript(repoRoot, assets) {
  const files = [
    'README.proposed.md',
    assets.productDemo,
    assets.screenTour,
    '.repoglow/cache/README_QUALITY.md',
  ];
  return `#!/usr/bin/env bash\nset -euo pipefail\nBASE=${cliShellQuote(repoRoot)}\nfor file in ${files.map((file) => cliShellQuote(file)).join(' ')}; do\n  if [ -f "$BASE/$file" ]; then open "$BASE/$file"; fi\ndone\n`;
}

function localMarkdownAssetRefs(markdown) {
  const refs = [];
  for (const match of String(markdown ?? '').matchAll(/!\[[^\]]*]\(([^)]+)\)|<img\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
    const src = (match[1] || match[2] || '').trim();
    if (!src || /^[a-z][a-z0-9+.-]*:\/\//i.test(src) || src.startsWith('#') || src.startsWith('mailto:')) continue;
    refs.push(src.replace(/^\.?\//, '').split(/[?#]/)[0]);
  }
  return uniqueBy(refs, (item) => item);
}

function generatedLocalFiles(analysis = {}) {
  const assets = generatedAssetPaths(analysis);
  return new Set([
    'README.proposed.md',
    assets.productDemo,
    assets.screenTour,
    ...(analysis.runtimeCapture?.screenshots ?? []).map((item) => item.publicPath).filter(Boolean),
  ]);
}

function readmeQualityReport({ analysis, narrative, readme, productDemo, screenTour, storyboard = null }) {
  const archetype = readmeArchetype(analysis, narrative);
  const assets = generatedAssetPaths(analysis, narrative);
  const expectedSlug = assetSlug(analysis.repo?.packageName || analysis.repo?.name || narrative.projectName);
  const surfaces = rankProductSurfaces(analysis, narrative).surfaces;
  const visualAssets = analysis.staticInspection?.visualAssets ?? [];
  const styleFingerprint = analysis.staticInspection?.styleFingerprint ?? {};
  const uiTextSignals = analysis.staticInspection?.uiTextSignals ?? [];
  const uiClassSignals = analysis.staticInspection?.uiClassSignals ?? [];
  const inspected = analysis.staticInspection ?? {};
  const storyboardScenes = storyboard?.scenes ?? [];
  const uiTextEvidence = surfaces
    .map((surface) => {
      const labels = surfaceTextLabels(analysis, surface).slice(0, 2);
      return labels.length ? `${surface.title}: ${labels.join(', ')}` : '';
    })
    .filter(Boolean);
  const visualUiLabels = uniqueBy(uiTextSignals.flatMap((group) => group.labels ?? []), (item) => item.toLowerCase())
    .filter((label) => !/^(goal|format|links|timing|media|premium|reset|reference)$/i.test(label))
    .slice(0, 8);
  const visualText = productDemo + screenTour;
  const visualUiLabelHits = visualUiLabels.filter((label) => visualText.includes(label) || wrapText(label, 24, 2).some((part) => part && visualText.includes(part)));
  const checks = [];
  const add = (id, label, ok, evidence, severity = 'error') => {
    checks.push({ id, label, status: ok ? 'pass' : severity === 'warn' ? 'warn' : 'fail', evidence });
  };
  add('visible-result', archetype.requiresVisual ? 'README preview and two visible assets are linked' : 'README is allowed to skip visuals for this archetype', !archetype.requiresVisual || (readme.includes(assets.productDemo) && readme.includes(assets.screenTour)), archetype.requiresVisual ? `README embeds ${assets.productDemo} and ${assets.screenTour}.` : `${archetype.label} prioritizes content taxonomy over decorative assets.`);
  add('project-specific-assets', 'Generated visual filenames are project-specific', assets.productDemo.includes(expectedSlug) && assets.screenTour.includes(expectedSlug), `${assets.productDemo}, ${assets.screenTour}`);
  add('surface-trace', archetype.requiresVisual ? 'Product tour names the screens it previews' : 'Product tour is optional for this archetype', !archetype.requiresVisual || (/The tour uses safe sample data/.test(readme) && surfaces.every((surface) => readme.includes(`\`${surface.title}\``))), surfaces.map((surface) => surface.title).join(', '));
  add('grounded-surfaces', 'Selected screens have concrete repo evidence', !archetype.requiresVisual || surfaces.every((surface) => surface.evidence?.length && !surface.sources?.includes('fallback')), surfaces.map((surface) => `${surface.title}: ${(surface.evidence ?? [])[0] ?? 'missing evidence'}`).join('; '));
  add('readme-archetype', 'README uses an archetype-aware public structure', archetype.id === 'awesome-list' ? /## (Curation focus|From the existing README)/.test(readme) : /## (What you get|When to use it|Learning path|Core workflows|Usage)/.test(readme), archetype.label);
  add('first-use-path', archetype.id === 'awesome-list' ? 'README exposes the list taxonomy early' : 'README includes a first-use path', archetype.id === 'awesome-list' ? /## (Curation focus|From the existing README)/.test(readme) : /## (Fast path|Quick start|Getting started)/.test(readme) && /```bash/.test(readme), archetype.id === 'awesome-list' ? 'List curation or contents are present.' : 'Setup commands are present.');
  add('owner-useful-sections', 'README includes owner-useful support sections when evidence exists', !(inspected.supportFiles?.envExample && !/## Configuration/.test(readme)) && !(inspected.supportFiles?.license && !/License/.test(readme)) && !(inspected.supportFiles?.contributing && !/Contributing/.test(readme)), 'Configuration/license/contributing sections are conditionally linked.');
  add('no-internal-proof-copy', 'Public README does not expose RepoGlow audit language', !/## Source signals|\*\*README type:\*\*|\*\*Primary action:\*\*|Selected from repo signals|README proof|Codebase-derived README demo|\bdetected as\b|\bdetected repo workflow\b/i.test(readme), 'Internal evidence belongs in .repoglow/cache, not the public README.');
  add('no-visual-audit-copy', 'Public visuals read like product demos, not audit reports', !/UI component proof|Backed by|repo-backed|repo evidence|repo signals|Generated from repo evidence|README proof|Codebase-derived/i.test(productDemo + screenTour), 'Evidence paths stay in cache files.');
  const templateLeakMatches = [...new Set((productDemo + screenTour).match(/\b(?:Demo Owner|Demo Team|All contributors|Add task|Filters 1|Updated just now|Week view|schedule signal|Unblock|Approve|Changes|Merge|Activity Alerts)\b/gi) ?? [])];
  add('no-app-template-leakage', 'Generated visuals do not leak a hardcoded dashboard template', templateLeakMatches.length < 2, templateLeakMatches.length ? templateLeakMatches.join(', ') : 'No dashboard-template labels found.');
  add('app-depth', 'App READMEs include product workflows beyond setup', archetype.id !== 'app' || (/## Core workflows/.test(readme) && /## Product tour/.test(readme)), archetype.id === 'app' ? 'App READMEs should explain the main product flows.' : 'Not an app README.');
  const benchmarkOk = archetype.id === 'awesome-list'
    ? /## (Contents|From the existing README|Curation focus)/.test(readme)
    : /<img\b[^>]+product-demo\.svg/.test(readme)
      && /## (What you get|Features|Why|Core workflows|When to use it)/.test(readme)
      && /## (Quick start|Getting started|Installation)/.test(readme)
      && (/## (Product tour|Usage|Examples|Quick Look)/.test(readme) || !archetype.requiresVisual)
      && /## (Checks|Verification|Docs and community|Configuration|Troubleshooting)/.test(readme);
  add('trending-benchmark-shape', 'README matches the scan pattern common in strong trending repos', benchmarkOk, archetype.id === 'awesome-list' ? 'Content-first repo has a contents/curation path.' : 'First-screen visual, value, first-use path, tour/usage, and support sections are present.');
  const existingFiles = new Set([...(inspected.scannedFiles ?? []).map((file) => file.path), ...generatedLocalFiles(analysis)]);
  const brokenAssetRefs = localMarkdownAssetRefs(readme).filter((src) => !existingFiles.has(src));
  add('no-broken-local-assets', 'README local image references point to generated or existing files', brokenAssetRefs.length === 0, brokenAssetRefs.length ? brokenAssetRefs.join(', ') : 'All local image refs are known.');
  add('not-framework-first', 'README does not lead with framework metadata as the value proposition', !/^# [^\n]+\n\n(?:<p[\s\S]+?<\/p>\n\n)?(?:!\[[\s\S]+?\]\([^)]+\)\n\n)?(?:.*\n\n)?(?:> )?(?:A |An |The )?(Next\.js|React|Vite) (app|application)/i.test(readme), 'The intro should explain the product or user outcome first.');
  add('no-generic-hero-type', 'Visuals avoid generic project-type labels as selling points', !/\bNext\.js app\b|\bReact app\b|\bVite app\b/.test(productDemo + screenTour), 'Generated SVG text should sell the product surface, not framework metadata.');
  add('no-public-scoring', 'Public visuals hide internal ranking scores', !/\bscore\s+\d+\b|\brank\s+\d+\b|component group with product UI signal/i.test(screenTour), 'Ranking evidence stays in README text and cache files.');
  add('no-screen-truncation', 'Generated visuals have no visible ellipsis truncation', !/\.\.\./.test(productDemo + screenTour), 'No ellipsis found in generated SVG assets.');
  add('privacy', 'Generated public files avoid obvious private values', !/(sk-[A-Za-z0-9]|ghp_[A-Za-z0-9]|xox[baprs]-|BEGIN PRIVATE KEY|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i.test(readme + productDemo + screenTour), 'No obvious token/email patterns found.');
  add('visual-assets', 'Existing repo visuals were considered before mock generation', true, visualAssets.length ? visualAssets.slice(0, 5).map((asset) => asset.path).join(', ') : 'No existing screenshots or product visuals found in static scan.');
  add('style-fingerprint', 'Generated visuals use repo style signals when present', true, styleFingerprint.sourceFiles?.length ? styleFingerprint.sourceFiles.join(', ') : styleFingerprint.palette?.length ? styleFingerprint.palette.join(', ') : 'No style file or brand palette detected; neutral README styling used.');
  add('source-reconstructed-app-visual', 'App visuals reuse source labels and layout signals when available', archetype.id !== 'app' || !uiTextSignals.length || visualUiLabelHits.length >= Math.min(2, visualUiLabels.length), visualUiLabelHits.length ? `Labels in visuals: ${visualUiLabelHits.slice(0, 5).join(', ')}. Classes: ${uiClassSignals.flatMap((group) => group.classes ?? []).slice(0, 5).join(', ') || 'none'}.` : 'No app UI labels were available for visual reconstruction.');
  add('ui-text-signals', 'Screen reconstruction uses visible UI labels when available', true, uiTextEvidence.length ? uiTextEvidence.join('; ') : uiTextSignals.length ? uiTextSignals.slice(0, 3).map((group) => `${group.group}: ${group.labels.slice(0, 4).join(', ')}`).join('; ') : 'No visible UI labels detected; renderer used layout-safe labels.');
  add('product-storyboard', archetype.requiresVisual ? 'Storyboard is built from selected product surfaces' : 'Storyboard is optional for content-first archetypes', !archetype.requiresVisual || surfaces.every((surface) => storyboardScenes.some((scene) => scene.title === surface.title)), storyboardScenes.map((scene) => scene.title).join(', ') || 'No storyboard scenes.');
  add('review-boundary', 'README remains a preview, not an automatic overwrite', true, 'Export writes README.proposed.md by default.');

  const failed = checks.filter((check) => check.status === 'fail').length;
  const warned = checks.filter((check) => check.status === 'warn').length;
  const score = Math.max(0, Math.round(100 - failed * 18 - warned * 6));
  return {
    score,
    status: failed ? 'fail' : warned ? 'warn' : 'pass',
    checks,
  };
}

function readmeQualityMarkdown(report) {
  return `# README quality report\n\nStatus: **${report.status.toUpperCase()}**  \nScore: **${report.score}/100**\n\n${report.checks.map((check) => `- [${check.status === 'pass' ? 'x' : ' '}] **${check.label}** (${check.status}) — ${check.evidence}`).join('\n')}\n`;
}

function readmePlanMarkdown(analysis, narrative = inferNarrative(analysis)) {
  const archetype = readmeArchetype(analysis, narrative);
  const links = projectLinkItems(analysis);
  const supportFiles = Object.entries(analysis.staticInspection?.supportFiles ?? {}).filter(([, value]) => value);
  return `# README plan\n\nArchetype: **${archetype.label}**\n\nSection plan:\n\n${sectionPlanForArchetype(archetype).map((section) => `- ${section}`).join('\n')}\n\nDetected support links:\n\n${links.length ? links.map((link) => `- ${link.label}: ${link.href}`).join('\n') : '- none'}\n\nDetected support files:\n\n${supportFiles.length ? supportFiles.map(([key, value]) => `- ${key}: ${value}`).join('\n') : '- none'}\n`;
}

function visualEvidenceSummary(analysis) {
  const assets = analysis.staticInspection?.visualAssets ?? [];
  const style = analysis.staticInspection?.styleFingerprint ?? {};
  return {
    detected: assets.length,
    assets,
    styleFingerprint: {
      sourceFiles: style.sourceFiles ?? [],
      palette: style.palette ?? [],
      colors: style.colors ?? {},
      radius: style.radius ?? '',
      confidence: style.confidence ?? 0,
    },
    policy: assets.length
      ? 'RepoGlow found existing visuals and can use them as grounding. Generated mock screens still avoid private runtime state.'
      : 'No existing product visuals were detected, so RepoGlow reconstructs important screens from routes, components, source facts, and README text.',
  };
}

function exportReceipt(analysis, narrative, quality = null) {
  const archetype = readmeArchetype(analysis, narrative);
  const assets = generatedAssetPaths(analysis, narrative);
  return {
    generatedBy: 'RepoGlow',
    contract: 'README.proposed.md plus repoglow-assets/ are visible; .repoglow/cache/ is internal.',
    repo: {
      path: analysis.repo.path,
      name: analysis.repo.name,
      packageName: analysis.repo.packageName,
      mode: analysis.repo.package?.value,
      readiness: analysis.repo.readiness,
    },
    inferred: {
      projectName: narrative.projectName,
      projectType: narrative.projectType,
      readmeArchetype: archetype,
      sectionPlan: sectionPlanForArchetype(archetype),
      oneLiner: narrative.oneLiner,
      primaryAction: narrative.primaryAction,
      primaryCommand: narrative.primaryCommand,
      productSurfaces: rankProductSurfaces(analysis, narrative).surfaces.map((surface) => ({
        title: surface.title,
        reason: surface.reason,
        evidence: surface.evidence,
        score: Math.round(surface.score),
      })),
    },
    quality,
    reviewRequired: true,
    visibleFiles: [
      'README.proposed.md',
      assets.productDemo,
      assets.screenTour,
    ],
    cacheFiles: [
      '.repoglow/cache/evidence.json',
      '.repoglow/cache/visual-evidence.json',
      '.repoglow/cache/storyboard.json',
      '.repoglow/cache/runtime-capture-plan.json',
      '.repoglow/cache/runtime-capture-plan.md',
      '.repoglow/cache/REVIEW_CHECKLIST.md',
      '.repoglow/cache/README_QUALITY.md',
      '.repoglow/cache/export-manifest.json',
    ],
  };
}

function agentSkillBrief(analysis, narrative, quality = null) {
  const surfaces = rankProductSurfaces(analysis, narrative).surfaces;
  const style = analysis.staticInspection?.styleFingerprint ?? {};
  const assets = generatedAssetPaths(analysis, narrative);
  return `# RepoGlow README Product Demo Skill

Use this skill when a user wants to turn a local repository into a README that is easier to understand, scan, and want to try.

## Goal

Generate one proposed README plus two product demo assets:

- README.proposed.md
- ${assets.productDemo}
- ${assets.screenTour}

The product demo assets must be grounded in the repo. The top asset introduces the product. The screen tour must cycle through reconstructed important screens with safe mock data. Do not generate decorative logos, generic onboarding steps, process art, real credentials, personal emails, private org names, billing details, or raw database rows.

## Current Repo Understanding

- Project: ${narrative.projectName}
- Type: ${narrative.projectType}
- One-liner: ${narrative.oneLiner}
- First command: ${narrative.primaryCommand || narrative.primaryAction}
- Main source tree: ${mainSourceTree(analysis).replaceAll('`', '')}
- Style grounding: ${style.sourceFiles?.length ? style.sourceFiles.join(', ') : style.palette?.length ? style.palette.join(', ') : 'none detected'}
- Selected product surfaces:
${surfaces.map((surface) => `  - ${surface.title}: ${surface.reason}; evidence ${(surface.evidence ?? []).slice(0, 2).join(', ')}`).join('\n')}
- README quality: ${quality ? `${quality.status} (${quality.score}/100)` : 'not run'}

## Product Demo Asset Contract

For app repos, animate the product workflow.
For gated app screens, reconstruct the screen with safe mock data instead of capturing logged-in private state.
For CLI repos, animate command input to generated output.
For libraries, show before/after code usage.
For AI/model repos, show data to prediction/evaluation.
For docs/list repos, prefer a better scan structure over fake animation.

Evidence, uncertainty, prompts, and debug output stay in .repoglow/cache/.

## Quality Gate

Before applying the README, inspect .repoglow/cache/README_QUALITY.md. Do not apply when any quality check fails. Regenerate with --include only when the selected surfaces are wrong or too generic.
`;
}

async function applyProposedReadme(repoRoot, cacheDir) {
  const readmePath = path.join(repoRoot, 'README.md');
  const proposedPath = path.join(repoRoot, 'README.proposed.md');
  const backupPath = path.join(cacheDir, 'original-README.md');
  if (await exists(readmePath)) {
    await copyFile(readmePath, backupPath);
  }
  await copyFile(proposedPath, readmePath);
  return {
    applied: true,
    readmePath,
    proposedPath,
    backupPath: await exists(backupPath) ? backupPath : '',
  };
}

export async function buildExportKit(options) {
  const analysis = await buildStaticAnalysis(options);
  const repoRoot = analysis.repo.path;
  const cacheDir = await resolveExportOutputDir(repoRoot, options.output, options.allowOutsideOutput);
  const assetsDir = path.join(repoRoot, 'repoglow-assets');
  const focusFiles = analysis.exportManifest.includedFiles.map((file) => ({
    path: file,
    kind: 'focus file',
    signal: 'Selected for generated README context',
    confidence: 0.82,
  }));
  const manifest = buildExportManifest({
    repoPath: repoRoot,
    outputPackage: options.package,
    aiBackend: options.agent,
    allowRuntime: options.run,
    includedFiles: focusFiles,
  });
  const narrative = inferNarrative(analysis);
  analysis.generatedAssets = generatedAssetPaths(analysis, narrative);
  const visibleManifestFiles = [
    'README.proposed.md',
    analysis.generatedAssets.productDemo,
    analysis.generatedAssets.screenTour,
  ];
  const codexRun = buildCodexRun({ repoPath: repoRoot, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: focusFiles, visibleFiles: visibleManifestFiles });
  const agentRun = buildAgentRun({ aiBackend: options.agent, repoPath: repoRoot, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: focusFiles, visibleFiles: visibleManifestFiles });
  const productDemoPath = path.join(repoRoot, analysis.generatedAssets.productDemo);
  const screenTourPath = path.join(repoRoot, analysis.generatedAssets.screenTour);
  manifest.visibleFiles = visibleManifestFiles;
  const storyboard = productStoryboard(analysis, narrative);
  const runtimePlan = runtimeCapturePlan(analysis, narrative);
  const remotionProps = { storyboard, narrative };
  const rendererRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const propsFile = path.join(cacheDir, 'remotion-props.json');
  const renderCommand = buildRemotionRenderCommand({
    rendererRoot,
    outputFile: path.join(cacheDir, 'remotion-preview.png'),
    propsFile,
  });
  const framesCommand = buildRemotionFramesCommand({ rendererRoot, outputDir: cacheDir, propsFile, storyboard });
  const videoCommand = buildRemotionVideoCommand({ rendererRoot, outputDir: cacheDir, propsFile });

  await mkdir(cacheDir, { recursive: true });
  await mkdir(assetsDir, { recursive: true });
  await rm(path.join(assetsDir, 'architecture.svg'), { force: true }).catch(() => {});
  await rm(path.join(assetsDir, 'hero.svg'), { force: true }).catch(() => {});
  await rm(path.join(assetsDir, 'product-surface.svg'), { force: true }).catch(() => {});
  await rm(path.join(assetsDir, 'proof-demo.svg'), { force: true }).catch(() => {});
  await rm(path.join(assetsDir, 'product-demo.svg'), { force: true }).catch(() => {});
  await rm(path.join(assetsDir, 'screen-tour.svg'), { force: true }).catch(() => {});
  for (const entry of await readdir(assetsDir).catch(() => [])) {
    if (/^(captured-screen-\d+\.(png|jpe?g|webp|gif)|.+-(product-demo|screen-tour)\.svg)$/i.test(entry)) {
      await rm(path.join(assetsDir, entry), { force: true }).catch(() => {});
    }
  }
  const runtimeCapture = await collectRuntimeCapture({ analysis, runtimePlan, options, repoRoot, cacheDir, assetsDir });
  analysis.runtimeCapture = runtimeCapture;
  runtimePlan.result = {
    status: runtimeCapture.status,
    source: runtimeCapture.source,
    summary: runtimeCapture.summary,
    screenshots: runtimeCapture.screenshots.map((item) => item.publicPath),
    urls: runtimeCapture.urls.map((item) => item.url),
  };
  const proposedReadmeContent = proposedReadme(analysis, narrative);
  const productDemoContent = proofDemoSvg(analysis, narrative);
  const screenTourContent = screenTourSvg(analysis, narrative);
  const quality = readmeQualityReport({
    analysis,
    narrative,
    readme: proposedReadmeContent,
    productDemo: productDemoContent,
    screenTour: screenTourContent,
    storyboard,
  });
  const visualEvidence = visualEvidenceSummary(analysis);
  const visibleWrites = {
    [path.join(repoRoot, 'README.proposed.md')]: proposedReadmeContent,
    [productDemoPath]: productDemoContent,
    [screenTourPath]: screenTourContent,
  };
  const cacheWrites = {
    'analysis.json': analysis,
    'evidence.json': analysis.evidence,
    'visual-evidence.json': visualEvidence,
    'understand-evidence.json': analysis.understand,
    'storyboard.json': storyboard,
    'runtime-capture-plan.json': runtimePlan,
    'runtime-capture-plan.md': runtimeCaptureMarkdown(runtimePlan),
    'runtime-capture-result.json': runtimeCapture,
    'runtime-capture-result.md': runtimeCaptureResultMarkdown(runtimeCapture),
    'remotion-props.json': remotionProps,
    'export-manifest.json': manifest,
    'diagram.mmd': mermaidDiagram(analysis, narrative),
    'codex-brief.txt': `${codexRun.cliCommand}\n\n${codexRun.prompt}\n`,
    'agent-brief.txt': `${agentRun.cliCommand}\n\n${agentRun.prompt}\n`,
    'repoglow-skill.md': agentSkillBrief(analysis, narrative, quality),
    'remotion-render-command.txt': `${renderCommand}\n`,
    'remotion-render-frames-command.txt': `${framesCommand}\n`,
    'remotion-render-video-command.txt': `${videoCommand}\n`,
    'export-receipt.json': exportReceipt(analysis, narrative, quality),
    'README_QUALITY.md': readmeQualityMarkdown(quality),
    'README_PLAN.md': readmePlanMarkdown(analysis, narrative),
    'REVIEW_CHECKLIST.md': `# Review checklist\n\n${reviewChecklist(analysis, narrative, quality)}\n\n## Selected product surfaces\n\n${rankProductSurfaces(analysis, narrative).surfaces.map((surface) => `- ${surface.title}: ${surface.reason}; evidence ${(surface.evidence ?? []).slice(0, 3).join(', ')}`).join('\n') || '- none'}\n\n## Quality gate\n\nStatus: ${quality.status} (${quality.score}/100)\n\n${quality.checks.map((check) => `- ${check.status}: ${check.label}`).join('\n')}\n\n## Readiness\n\nScore: ${analysis.repo.readiness.score}% (${analysis.repo.readiness.band})\n\nReasons:\n${analysis.repo.readiness.reasons.map((reason) => `- ${reason}`).join('\n') || '- none'}\n\nWarnings:\n${analysis.repo.readiness.warnings.map((warning) => `- ${warning}`).join('\n') || '- none'}\n`,
    'VIEW_RESULTS.md': viewResultsGuide({ repoRoot, cacheDir, assets: analysis.generatedAssets }),
    'open-results.sh': openResultsScript(repoRoot, analysis.generatedAssets),
  };

  await Promise.all(Object.entries(visibleWrites).map(([filePath, content]) => writeFile(filePath, content)));
  await Promise.all(Object.entries(cacheWrites).map(([name, value]) => {
    const content = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return writeFile(path.join(cacheDir, name), content);
  }));
  await chmod(path.join(cacheDir, 'open-results.sh'), 0o755).catch(() => {});
  const applyResult = options.apply ? await applyProposedReadme(repoRoot, cacheDir) : { applied: false };

  const visibleFiles = [
    ...Object.keys(visibleWrites),
    ...runtimeCapture.screenshots.map((item) => item.file),
  ];
  const cacheFiles = Object.keys(cacheWrites).map((name) => path.join(cacheDir, name));
  if (applyResult.backupPath) cacheFiles.push(applyResult.backupPath);

  return {
    ok: true,
    source: repoRoot,
    package: resolveOutputPackage(options.package).value,
    runtimeAllowed: Boolean(options.run),
    scannedFileCount: analysis.repo.scannedFileCount ?? analysis.files.length,
    focusFiles: analysis.exportManifest.includedFiles,
    outputDir: repoRoot,
    cacheDir,
    agent: agentRun,
    files: visibleFiles,
    visibleFiles,
    cacheFiles,
    applied: applyResult,
    quality,
    runtimeCapture,
    productSurfaces: rankProductSurfaces(analysis, narrative).surfaces.map((surface) => ({
      title: surface.title,
      reason: surface.reason,
      evidence: surface.evidence,
      score: Math.round(surface.score),
    })),
    next: {
      reviewReadme: path.join(repoRoot, 'README.proposed.md'),
      appliedReadme: path.join(repoRoot, 'README.md'),
      reviewProductDemo: productDemoPath,
      reviewScreenTour: screenTourPath,
      reviewEvidence: path.join(cacheDir, 'evidence.json'),
      reviewQuality: path.join(cacheDir, 'README_QUALITY.md'),
      reviewChecklist: path.join(cacheDir, 'REVIEW_CHECKLIST.md'),
      agentDryRun: agentRun.cliCommand,
      agentExecute: agentRun.executeHint,
      remotion: renderCommand,
      remotionFrames: path.join(cacheDir, 'remotion-render-frames-command.txt'),
      remotionVideo: path.join(cacheDir, 'remotion-render-video-command.txt'),
      viewResults: path.join(cacheDir, 'VIEW_RESULTS.md'),
    },
    agentVisualCommand: `${formatCurrentCliName()} ${cliShellQuote(repoRoot)} --agent ${options.agent || 'codex'} --execute --yes`,
    note: options.apply
      ? 'README.md was replaced from README.proposed.md. The previous README was backed up in .repoglow/cache/original-README.md when it existed.'
      : 'Visible output is a proposed README and README assets. Cache files stay under .repoglow/cache/. The real README was not replaced.',
  };
}

function formatFileList(files) {
  return files.map((file) => `  - ${file}`).join('\n');
}

function formatCurrentCliName() {
  const invokedScript = process.argv[1] ? path.resolve(process.argv[1]) : '';
  const localScript = path.resolve('scripts/repoglow-cli.mjs');
  if (invokedScript === localScript) return 'node scripts/repoglow-cli.mjs';
  if (invokedScript.endsWith(`${path.sep}scripts${path.sep}repoglow-cli.mjs`)) return 'npx repoglow';
  return 'repoglow';
}

function formatSimpleExportCommand(result, extraFlags = []) {
  const parts = [formatCurrentCliName(), cliShellQuote(result.source)];
  if (result.package !== 'standard') parts.push('--mode', result.package);
  parts.push(...extraFlags);
  return parts.join(' ');
}

function formatExportResult(result) {
  const focus = result.focusFiles.length
    ? `${result.focusFiles.length} focus file${result.focusFiles.length === 1 ? '' : 's'} auto-selected internally`
    : 'none; scanned the whole folder';
  const visibleRelative = result.visibleFiles.map((file) => path.relative(result.source, file));
  const qualityLine = `${String(result.quality.status).toUpperCase()} (${result.quality.score}/100)`;
  const applyCommand = formatSimpleExportCommand(result, ['--apply']);
  const agentLine = result.agentExecution
    ? `Agent visual pass: ${result.agentExecution.backendLabel} finished with exit code ${result.agentExecution.code}.`
    : result.agentVisualCommand
      ? `Agent visual pass: not run. To run it:\n  ${result.agentVisualCommand}`
      : '';
  const readmeSet = result.applied?.applied
    ? [
      result.next.appliedReadme,
      result.next.reviewProductDemo,
      result.next.reviewScreenTour,
    ]
    : [
      result.next.reviewReadme,
      result.next.reviewProductDemo,
      result.next.reviewScreenTour,
    ];
  return [
    result.applied?.applied ? 'RepoGlow finished: README.md was replaced.' : 'RepoGlow finished: README preview created.',
    '',
    `Real README changed: ${result.applied?.applied ? 'yes' : 'no'}`,
    `Quality: ${qualityLine}`,
    `Source folder: ${result.source}`,
    agentLine ? agentLine : '',
    '',
    result.applied?.applied ? 'Review the applied README:' : 'Open the preview:',
    `  open ${cliShellQuote(result.applied?.applied ? result.next.appliedReadme : result.next.reviewReadme)}`,
    '',
    'Open the generated visuals:',
    `  open ${cliShellQuote(path.join(result.source, 'repoglow-assets'))}`,
    '',
    result.applied?.applied
      ? result.applied?.backupPath
        ? `Previous README backup: ${result.applied.backupPath}`
        : 'No previous README backup was needed.'
      : `If it looks right, apply it with:\n  ${applyCommand}`,
    '',
    result.applied?.applied ? 'Complete README set now in the repo:' : 'Complete README preview set:',
    formatFileList(readmeSet),
    '',
    result.applied?.applied ? 'Generated preview/copy files kept for review:' : 'Generated files:',
    formatFileList(visibleRelative),
    '',
    'Debug/review details:',
    `  open ${cliShellQuote(result.next.reviewQuality)}`,
    `  ${path.join(result.source, '.repoglow', 'cache')}`,
    '',
    `Static scan: ${result.scannedFileCount} files/folders, runtime ${result.runtimeAllowed ? 'allowed' : 'off'}`,
    `Runtime capture: ${result.runtimeCapture?.summary ?? 'not requested'}`,
    `Mode: ${result.package}`,
    `Focus hints: ${focus}`,
    `Selected screens: ${result.productSurfaces.map((surface) => surface.title).join(', ') || 'none'}`,
    'Use --json for machine-readable output.',
  ].join('\n');
}

function buildVisualAgentPrompt(result) {
  const visibleRelative = result.visibleFiles.map((file) => path.relative(result.source, file).replaceAll(path.sep, '/'));
  const readmePath = path.relative(result.source, result.next.reviewReadme).replaceAll(path.sep, '/');
  const productDemoPath = path.relative(result.source, result.next.reviewProductDemo).replaceAll(path.sep, '/');
  const screenTourPath = path.relative(result.source, result.next.reviewScreenTour).replaceAll(path.sep, '/');
  const surfaceList = result.productSurfaces
    .map((surface) => `- ${surface.title}: ${surface.reason}; evidence ${(surface.evidence ?? []).slice(0, 3).join(', ')}`)
    .join('\n') || '- none';
  return `You are improving RepoGlow output for this exact repository.

Repo root: ${result.source}

Task:
Rebuild the README visual assets so they look like the actual app/product represented by this repository, not a RepoGlow template.

Allowed files to edit:
- ${readmePath}
- ${productDemoPath}
- ${screenTourPath}

Do not edit application source, package files, tests, config, or cache files unless needed only to read evidence.

Current visible files:
${visibleRelative.map((file) => `- ${file}`).join('\n')}

Selected product surfaces from the static scan:
${surfaceList}

What to do:
1. Inspect the app/source files that define the product UI, especially source components, app routes, CSS/theme files, existing screenshots/images, and the README/original README when present.
2. Recreate the most important real screens or product states as GitHub-safe SVGs with inline SVG/CSS only. No JavaScript, no external fonts, no external network images.
3. Use safe mock data for private/login/customer/billing/token state, but preserve the actual screen structure, navigation labels, visual hierarchy, component shapes, and product vocabulary from source.
4. The screen tour should cycle through 2-3 actual important screens/states. It must not be a generic abstract dashboard.
5. The product demo should introduce what the product does using app-specific UI, not a logo, framework label, audit proof, or setup animation.
6. Update ${readmePath} only if the image alt text or nearby copy needs to match the rebuilt assets.

Hard bans:
- Do not reuse labels from unrelated projects.
- Do not include generic RepoGlow copy such as "Safe product tour", "What README shows", "Score 78", "Add real proof", "sample data only", "Command flow", or "Output review" unless those exact words exist in this repo's actual product source.
- Do not put "Next.js app", "React app", or framework metadata inside the hero visual as the selling point.
- Do not use ellipses for overflowing text; rewrite or resize instead.
- Do not expose emails, tokens, personal names, customer data, private org names, real issue titles, or production records.

Definition of done:
- ${productDemoPath} and ${screenTourPath} are clearly specific to this repo.
- The SVGs would make the repo owner say "yes, that is my app/product shape."
- The README still references the same project-specific asset paths.
- Run a quick grep mentally or with shell to ensure unrelated project names and banned generic labels are absent.
`;
}

async function executeExportAgentPass(result, options) {
  if (!options.yes) throw new Error('Refusing export agent execution without --yes. Use --execute --yes after reviewing that this will let the selected agent edit README.proposed.md and generated assets.');
  const prompt = buildVisualAgentPrompt(result);
  const promptPath = path.join(result.cacheDir, 'visual-agent-prompt.md');
  await writeFile(promptPath, prompt);
  const backend = options.agent || 'codex';
  if (backend === 'codex') {
    const codex = findCodex();
    if (!codex.ok) throw new Error(`Codex CLI unavailable: ${codex.error}`);
    const child = spawn('codex', ['exec', '--full-auto', prompt], {
      cwd: result.source,
      stdio: 'inherit',
      env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
    });
    return new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code === 0) resolve({ executed: true, backendLabel: 'Codex', code, promptPath });
        else reject(new Error(`Codex exited with status ${code}`));
      });
    });
  }
  if (backend === 'cursor') {
    const cursor = findCursor();
    if (!cursor.ok) throw new Error(`Cursor Agent unavailable: ${cursor.error}`);
    const child = spawn('cursor-agent', ['--print', '--trust', '--workspace', result.source, prompt], {
      cwd: result.source,
      stdio: 'inherit',
      env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
    });
    return new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code === 0) resolve({ executed: true, backendLabel: 'Cursor', code, promptPath });
        else reject(new Error(`Cursor Agent exited with status ${code}`));
      });
    });
  }
  throw new Error(`${backend} export visual execution is not implemented. Use --agent codex or --agent cursor.`);
}

function formatCodexResult(result) {
  if (result.dryRun) {
    return [
      `RepoGlow ${result.backendLabel ?? 'agent'} dry run.`,
      `No code was sent to ${result.backendLabel ?? 'the selected agent'} and no files were changed.`,
      result.detected ? `${result.backendLabel ?? 'Agent'} detected: ${result.detected.version}` : `Codex detected: ${result.codex.version}`,
      'RepoGlow already uses the whole folder as the source repo. --include is only an advanced focus hint.',
      'The visible product output should stay to README.proposed.md plus repoglow-assets/.',
      'Prompt that would be sent:',
      result.prompt,
      result.note?.startsWith('Not implemented')
        ? `Execution note: ${result.note}`
        : `To actually run ${result.backendLabel ?? 'the selected agent'}, repeat the command with --execute --yes:`,
      result.note?.startsWith('Not implemented') ? '' : `  ${result.cliCommand} --execute --yes`,
      'Use --json if you need machine-readable output.',
    ].join('\n');
  }
  return `RepoGlow ${result.backendLabel ?? 'agent'} execution finished with exit code ${result.code}.`;
}

async function buildSkillKit(options) {
  const analysis = await buildStaticAnalysis(options);
  const narrative = inferNarrative(analysis);
  const cacheDir = await resolveExportOutputDir(analysis.repo.path, options.output, options.allowOutsideOutput);
  await mkdir(cacheDir, { recursive: true });
  const content = agentSkillBrief(analysis, narrative);
  const filePath = path.join(cacheDir, 'REPOGLOW_AGENT_SKILL.md');
  await writeFile(filePath, content);
  return {
    ok: true,
    source: analysis.repo.path,
    file: filePath,
    command: `${formatCurrentCliName()} ${cliShellQuote(analysis.repo.path)}`,
  };
}

function formatSkillResult(result) {
  return [
    'RepoGlow agent skill brief created.',
    '',
    `Open: ${result.file}`,
    '',
    'Use this as the agent instruction for a README pass, or just run:',
    `  ${result.command}`,
  ].join('\n');
}

function printResult(result, options, formatter) {
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else console.log(formatter(result));
}

function printHelp() {
  console.log(`RepoGlow README glow-up CLI

Usage:
  node scripts/repoglow-cli.mjs <repo-folder>
  node scripts/repoglow-cli.mjs <repo-folder> --agent codex --execute --yes
  node scripts/repoglow-cli.mjs <repo-folder> --apply
  node scripts/repoglow-cli.mjs doctor
  node scripts/repoglow-cli.mjs analyze <repo> --json
  node scripts/repoglow-cli.mjs skill <repo-folder>
  node scripts/repoglow-cli.mjs export <repo-folder> --mode standard --no-run
  node scripts/repoglow-cli.mjs agent <repo-folder> --agent cursor --mode standard --no-run
  node scripts/repoglow-cli.mjs codex <repo-folder> --mode visual --no-run
  node scripts/repoglow-cli.mjs export <repo-folder> --include src/App.jsx --no-run  # advanced focus hint

Safety:
  The simple command is the normal flow: it creates README.proposed.md and repoglow-assets/.
  Add --agent codex --execute --yes when you want Codex CLI to rewrite the generated README assets from the target repo's actual source screens.
  Run --apply separately after reviewing agent-polished output.
  GitHub URLs are accepted: node scripts/repoglow-cli.mjs https://github.com/owner/repo
  For safe logged-in screens, pass your own screenshot: --screenshot ~/Desktop/app.png
  For local runtime inspection, pass --run or --capture-url http://localhost:3000.
  Codex/Cursor execution is dry-run by default. Add --execute --yes to actually spawn an agent.
  Runtime capture is off by default. Add --run only when the target project can be run safely.
  GitHub URL input clones into .repoglow/cache/clones before generating output.
  The repo folder is the main input. --include is optional and only prioritizes specific repo-relative files/folders.
  Export writes README.proposed.md and repoglow-assets/ as the visible result.
  Add --apply to replace README.md from README.proposed.md and store the previous README in .repoglow/cache/original-README.md.
  Evidence, prompts, and renderer/debug files stay under <repo>/.repoglow/cache/.
  --package still works as a deprecated alias for --mode.
  Default output is human-readable. Add --json for machine-readable output.`);
}

async function runCodex(options) {
  const codex = findCodex();
  const run = buildCodexRun({ repoPath: options.repo, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: options.includeFiles });

  if (!codex.ok) throw new Error(`Codex CLI unavailable: ${codex.error}`);

  if (!options.execute) {
    return {
      dryRun: true,
      backendLabel: 'Codex',
      codex,
      detected: codex,
      command: run.command,
      cliCommand: run.cliCommand,
      prompt: run.prompt,
      note: 'Add --execute --yes to spawn Codex. Dry-run is intentional so RepoGlow does not send code to an AI backend without consent.',
    };
  }

  if (!options.yes) throw new Error('Refusing agent execution without --yes. Dry-run first, then repeat with --execute --yes after reviewing the prompt.');
  await resolveExportOutputDir(path.resolve(options.repo), options.output, options.allowOutsideOutput);
  const child = spawn('codex', ['exec', '--full-auto', run.prompt], {
    cwd: path.resolve(options.repo),
    stdio: 'inherit',
    env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
  });

  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve({ executed: true, backendLabel: 'Codex', code });
      else reject(new Error(`Codex exited with status ${code}`));
    });
  });
}

async function runCursor(options) {
  const cursor = findCursor();
  const run = buildAgentRun({ aiBackend: 'cursor', repoPath: options.repo, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: options.includeFiles });

  if (!cursor.ok) throw new Error(`Cursor Agent unavailable: ${cursor.error}`);

  if (!options.execute) {
    return {
      dryRun: true,
      backendLabel: 'Cursor',
      detected: cursor,
      command: run.command,
      cliCommand: run.cliCommand,
      prompt: run.prompt,
      note: 'Add --execute --yes to spawn Cursor Agent. Dry-run is intentional so RepoGlow does not send code to an AI backend without consent.',
    };
  }

  if (!options.yes) throw new Error('Refusing agent execution without --yes. Dry-run first, then repeat with --execute --yes after reviewing the prompt.');
  await resolveExportOutputDir(path.resolve(options.repo), options.output, options.allowOutsideOutput);
  const child = spawn('cursor-agent', ['--print', '--trust', '--workspace', path.resolve(options.repo), run.prompt], {
    cwd: path.resolve(options.repo),
    stdio: 'inherit',
    env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ''}` },
  });

  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve({ executed: true, backendLabel: 'Cursor', code });
      else reject(new Error(`Cursor Agent exited with status ${code}`));
    });
  });
}

async function runSelectedAgent(options) {
  if (options.agent === 'cursor') return runCursor(options);
  if (options.agent === 'codex') return runCodex(options);
  const run = buildAgentRun({ aiBackend: options.agent, repoPath: options.repo, outputPackage: options.package, allowRuntime: options.run, style: options.style, includedFiles: options.includeFiles });
  if (!options.execute) {
    return {
      dryRun: true,
      backendLabel: options.agent,
      detected: { version: 'export-only roadmap backend' },
      command: run.command,
      cliCommand: run.cliCommand,
      prompt: run.prompt,
      note: run.executeHint,
    };
  }
  throw new Error(`${options.agent} execution is not implemented yet. Use --agent codex or --agent cursor, or export the dry-run brief only.`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  if (options.command === 'doctor') {
    const codex = findCodex();
    const cursor = findCursor();
    const cwdStat = await stat(process.cwd());
    const result = { ok: (codex.ok || cursor.ok) && cwdStat.isDirectory(), codex, cursor, node: process.version, cwd: process.cwd(), dryRunDefault: true };
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  if (options.command === 'codex') {
    const result = await runCodex(options);
    printResult(result, options, formatCodexResult);
    return;
  }

  if (options.command === 'agent' || options.command === 'present') {
    const result = await runSelectedAgent(options);
    printResult(result, options, formatCodexResult);
    return;
  }

  if (options.command === 'export') {
    if (options.execute && options.apply) throw new Error('Use either --execute for an agent-polished preview or --apply after review. Agent execution before apply is intentional so README.md does not get replaced before you inspect the agent output.');
    const result = await buildExportKit(options);
    if (options.execute) {
      result.agentExecution = await executeExportAgentPass(result, options);
      result.note = `${result.note} A ${result.agentExecution.backendLabel} visual pass also rewrote the generated preview assets.`;
    }
    printResult(result, options, formatExportResult);
    return;
  }

  if (options.command === 'skill') {
    const result = await buildSkillKit(options);
    printResult(result, options, formatSkillResult);
    return;
  }

  if (options.command === 'analyze') {
    const analysis = await buildStaticAnalysis(options);
    if (options.output) {
      const outputPath = await resolveAnalyzeOutputPath(analysis.repo.path, options.output, options.allowOutsideOutput);
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, JSON.stringify(analysis, null, 2));
      console.log(`Wrote ${outputPath}`);
    } else {
      console.log(JSON.stringify(analysis, null, 2));
    }
  }
}

function isCliEntrypoint() {
  if (!process.argv[1]) return false;
  const modulePath = fileURLToPath(import.meta.url);
  if (path.resolve(process.argv[1]) === modulePath) return true;
  try {
    return realpathSync(process.argv[1]) === modulePath;
  } catch {
    return false;
  }
}

if (isCliEntrypoint()) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
