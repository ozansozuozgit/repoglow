import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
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
} from '../src/repoglow.js';
import { buildExportKit, buildStaticAnalysis, findCodex, parseArgs } from './repoglow-cli.mjs';

const result = analyzeRepoGlowProject({
  repoPath: '/tmp/example-repo',
  outputPackage: 'overview',
  aiBackend: 'codex',
  allowRuntime: false,
});

assert.equal(result.repo.name, 'example-repo');
assert.equal(result.repo.status, 'Static-first');
assert.equal(result.design.name, 'Simple wizard, playful editorial');
assert.equal(result.steps.length, 3, 'expected three-step workflow');
assert.ok(result.evidence.length >= 5, 'expected evidence items');
assert.ok(result.architecture.length >= 5, 'expected architecture flow');
assert.ok(result.artifacts.some((item) => item.id === 'remotion'), 'expected Remotion artifact');
assert.ok(result.honesty.some((item) => item.includes('Codex is dry-run-first')), 'expected Codex safety honesty note');
assert.equal(result.remotion.compositionId, 'RepoGlowLaunch');
assert.equal(DEFAULT_STORYBOARD.scenes.length, 4);
assert.match(buildRemotionRenderCommand(), /remotion:still/);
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

const codexRun = buildCodexRun({ repoPath: '/tmp/example-repo', outputPackage: 'launch', allowRuntime: false });
assert.match(codexRun.command, /codex exec --full-auto/);
assert.match(codexRun.prompt, /Every meaningful claim/);
assert.match(codexRun.cliCommand, /--no-run/);
assert.match(codexRun.cliCommand, /codex/);

const manifest = buildExportManifest({ repoPath: '/tmp/example-repo', outputPackage: 'full', aiBackend: 'codex', allowRuntime: false });
assert.ok(manifest.files.some((file) => file.includes('storyboard.json')));
assert.equal(manifest.runtimeAllowed, false);

const parsed = parseArgs(['export', '/tmp/example-repo', '--agent', 'codex', '--package', 'launch', '--run']);
assert.equal(parsed.command, 'export');
assert.equal(parsed.repo, '/tmp/example-repo');
assert.equal(parsed.package, 'launch');
assert.equal(parsed.run, true);
assert.equal(parsed.execute, false);

const doctor = findCodex();
assert.equal(typeof doctor.ok, 'boolean');
assert.equal(typeof doctor.version, 'string');

const staticAnalysis = await buildStaticAnalysis({ repo: process.cwd(), package: 'overview', agent: 'codex', run: false });
assert.equal(staticAnalysis.repo.name, 'repoglow');
assert.ok(staticAnalysis.staticInspection.visibleEntries.length > 0, 'expected visible entries');

const tempDir = await mkdtemp(path.join(tmpdir(), 'repoglow-export-'));
try {
  const exportResult = await buildExportKit({ repo: process.cwd(), package: 'overview', agent: 'codex', run: false, output: tempDir, style: 'test' });
  assert.equal(exportResult.ok, true);
  assert.ok(exportResult.files.some((file) => file.endsWith('storyboard.json')));
  assert.ok(exportResult.files.some((file) => file.endsWith('remotion-render-command.txt')));
  await stat(path.join(tempDir, 'README.proposed.md'));
  await stat(path.join(tempDir, 'diagram.mmd'));
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

console.log('RepoGlow smoke test passed');
