import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  AI_BACKENDS,
  DEFAULT_STORYBOARD,
  OUTPUT_PACKAGES,
  analyzeRepoGlowProject,
  buildCodexRun,
  buildExportManifest,
  buildRemotionRenderCommand,
  confidenceClass,
  confidenceStats,
  normalizeIncludedFiles,
} from '../src/repoglow.js';
import { buildExportKit, buildStaticAnalysis, buildUnderstandEvidence, findCodex, parseArgs } from './repoglow-cli.mjs';

const result = analyzeRepoGlowProject({
  repoPath: '/tmp/example-repo',
  outputPackage: 'overview',
  aiBackend: 'codex',
  allowRuntime: false,
  includedFiles: ['src/App.jsx'],
});

assert.equal(result.repo.name, 'example-repo');
assert.equal(result.repo.status, 'Static-first');
assert.equal(result.design.name, 'Simple wizard, playful editorial');
assert.equal(result.steps.length, 3, 'expected three-step workflow');
assert.ok(result.evidence.length >= 5, 'expected evidence items');
assert.ok(result.architecture.length >= 5, 'expected architecture flow');
assert.ok(result.artifacts.some((item) => item.id === 'remotion'), 'expected Remotion artifact');
assert.ok(result.files.some((item) => item.path === 'src/App.jsx'), 'expected selected file in analysis');
assert.ok(result.exportManifest.includedFiles.includes('src/App.jsx'), 'expected selected file in manifest');
assert.ok(result.honesty.some((item) => item.includes('Codex is dry-run-first')), 'expected Codex safety honesty note');
assert.equal(result.remotion.compositionId, 'RepoGlowLaunch');
assert.equal(DEFAULT_STORYBOARD.scenes.length, 4);
assert.match(buildRemotionRenderCommand(), /npx remotion still/);
assert.equal(confidenceClass(0.9), 'high');
assert.equal(confidenceClass(0.7), 'medium');
assert.equal(confidenceClass(0.4), 'low');
assert.deepEqual(confidenceStats([{ confidence: 0.9, source: 'a' }, { confidence: 0.7, source: 'b' }, { confidence: 0.4, source: 'inference' }]), {
  high: 1,
  medium: 1,
  low: 1,
  total: 3,
  grounded: 2,
});
assert.ok(OUTPUT_PACKAGES.some((item) => item.value === 'video'));
assert.ok(AI_BACKENDS.some((item) => item.value === 'local'));
assert.deepEqual(normalizeIncludedFiles(['README.md'])[0].path, 'README.md');

const codexRun = buildCodexRun({ repoPath: '/tmp/example-repo', outputPackage: 'launch', allowRuntime: false, includedFiles: ['src/App.jsx'] });
assert.match(codexRun.command, /codex exec --full-auto/);
assert.match(codexRun.prompt, /Every meaningful claim/);
assert.match(codexRun.cliCommand, /--no-run/);
assert.match(codexRun.cliCommand, /--include/);
assert.match(codexRun.prompt, /src\/App.jsx/);
assert.match(codexRun.cliCommand, /codex/);

const manifest = buildExportManifest({ repoPath: '/tmp/example-repo', outputPackage: 'full', aiBackend: 'codex', allowRuntime: false });
assert.ok(manifest.files.some((file) => file.includes('storyboard.json')));
assert.equal(manifest.runtimeAllowed, false);

const parsed = parseArgs(['export', '/tmp/example-repo', '--agent', 'codex', '--package', 'launch', '--include', 'src/App.jsx', '--run']);
assert.equal(parsed.command, 'export');
assert.equal(parsed.repo, '/tmp/example-repo');
assert.equal(parsed.package, 'launch');
assert.deepEqual(parsed.includeFiles, ['src/App.jsx']);
assert.equal(parsed.run, true);
assert.equal(parsed.execute, false);

const doctor = findCodex();
assert.equal(typeof doctor.ok, 'boolean');
assert.equal(typeof doctor.version, 'string');

const understandRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-understand-'));
try {
  await mkdir(path.join(understandRepo, 'src/app/api/actions/pipeline'), { recursive: true });
  await mkdir(path.join(understandRepo, '.understand-anything/intermediate'), { recursive: true });
  await writeFile(path.join(understandRepo, 'package.json'), JSON.stringify({ name: 'focus-app', scripts: { build: 'vite build' } }, null, 2));
  await writeFile(path.join(understandRepo, 'src/app/api/actions/pipeline/route.ts'), 'export async function POST() { return Response.json({ ok: true }); }\n');
  await writeFile(path.join(understandRepo, '.understand-anything/intermediate/domain-context.json'), JSON.stringify({
    projectRoot: understandRepo,
    fileTree: ['src/app/api/actions/pipeline/route.ts', 'src/components/AppShell.tsx'],
    entryPoints: [
      { type: 'http', description: 'Next.js route handler', file: 'src/app/api/actions/pipeline/route.ts', line: 1, match: 'POST' },
      { type: 'http', description: 'Next.js route handler', file: 'src/app/api/actions/pipeline/route.ts', line: 1, match: 'GET' },
    ],
    fileSignatures: [
      { file: 'src/app/api/actions/pipeline/route.ts', exports: ['POST'], imports: ['next/server'] },
    ],
    metadata: { 'package.json': { name: 'focus-app', dependencies: ['next'] }, 'README.md': '# Focus App' },
  }, null, 2));
  await writeFile(path.join(understandRepo, '.understand-anything/domain-graph.json'), JSON.stringify({
    version: '1.0.0',
    project: { name: 'focus-app' },
    nodes: [
      { id: 'domain:action-execution', type: 'domain', name: 'Action Execution', summary: 'Runs user actions.', tags: ['actions'], complexity: 'moderate' },
      { id: 'step:action-execution:post', type: 'step', name: 'Execute pipeline', summary: 'Runs a pipeline.', tags: ['pipeline'], complexity: 'moderate', filePath: 'src/app/api/actions/pipeline/route.ts' },
      { id: 'step:missing:auth', type: 'step', name: 'Missing auth', summary: 'Generalized provider route.', tags: ['auth'], complexity: 'moderate', filePath: 'src/app/api/auth/[provider]/route.ts' },
    ],
    edges: [],
    layers: [],
    tour: [],
  }, null, 2));

  const understand = await buildUnderstandEvidence(understandRepo);
  assert.equal(understand.available, true, 'expected Understand-Anything evidence to be detected');
  assert.equal(understand.context.entryPointCount, 2);
  assert.equal(understand.context.fileCount, 2);
  assert.ok(understand.entryPointClusters.some((cluster) => cluster.file === 'src/app/api/actions/pipeline/route.ts' && cluster.count === 2));
  assert.ok(understand.candidateFocusFiles.some((file) => file.path === 'src/app/api/actions/pipeline/route.ts'));
  assert.ok(understand.graph.domains.some((domain) => domain.name === 'Action Execution'));
  assert.ok(understand.graph.missingFilePaths.includes('src/app/api/auth/[provider]/route.ts'));

  const analyzedWithUnderstand = await buildStaticAnalysis({ repo: understandRepo, package: 'overview', agent: 'codex', run: false });
  assert.equal(analyzedWithUnderstand.understand.available, true);
  assert.ok(analyzedWithUnderstand.evidence.some((item) => item.id === 'understand-anything-context'));
  assert.ok(analyzedWithUnderstand.files.some((file) => file.path === 'src/app/api/actions/pipeline/route.ts' && file.kind === 'understand focus'));

  const exportWithUnderstand = await buildExportKit({ repo: understandRepo, package: 'overview', agent: 'codex', run: false });
  assert.ok(exportWithUnderstand.files.some((file) => file.endsWith('understand-evidence.json')));
  const exportedUnderstand = JSON.parse(await readFile(path.join(understandRepo, '.repoglow/understand-evidence.json'), 'utf8'));
  assert.equal(exportedUnderstand.available, true);
  const exportedManifest = JSON.parse(await readFile(path.join(understandRepo, '.repoglow/export-manifest.json'), 'utf8'));
  assert.ok(exportedManifest.files.includes('.repoglow/understand-evidence.json'));
} finally {
  await rm(understandRepo, { recursive: true, force: true });
}

const staticAnalysis = await buildStaticAnalysis({ repo: process.cwd(), package: 'overview', agent: 'codex', run: false, includeFiles: ['src/main.jsx'] });
assert.equal(staticAnalysis.repo.name, 'repoglow');
assert.ok(staticAnalysis.staticInspection.visibleEntries.length > 0, 'expected visible entries');
assert.ok(staticAnalysis.staticInspection.selectedFiles.some((file) => file.path === 'src/main.jsx'), 'expected selected file inspection');

const tempDir = await mkdtemp(path.join(tmpdir(), 'repoglow-export-'));
try {
  const exportResult = await buildExportKit({ repo: process.cwd(), package: 'overview', agent: 'codex', run: false, output: tempDir, style: 'test', includeFiles: ['src/main.jsx'] });
  assert.equal(exportResult.ok, true);
  assert.ok(exportResult.files.some((file) => file.endsWith('storyboard.json')));
  assert.ok(exportResult.files.some((file) => file.endsWith('remotion-render-command.txt')));
  assert.ok(exportResult.files.some((file) => file.endsWith('remotion-props.json')));
  const exportedAnalysis = JSON.parse(await readFile(path.join(tempDir, 'analysis.json'), 'utf8'));
  assert.ok(exportedAnalysis.exportManifest.includedFiles.includes('src/main.jsx'), 'expected export manifest include');
  await stat(path.join(tempDir, 'README.proposed.md'));
  await stat(path.join(tempDir, 'diagram.mmd'));
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

console.log('RepoGlow smoke test passed');
