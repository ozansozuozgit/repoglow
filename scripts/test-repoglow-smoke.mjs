import assert from 'node:assert/strict';
import {
  AI_BACKENDS,
  OUTPUT_PACKAGES,
  analyzeRepoGlowProject,
  buildCodexRun,
  confidenceClass,
  confidenceStats,
} from '../src/repoglow.js';
import { buildStaticAnalysis, findCodex, parseArgs } from './repoglow-cli.mjs';

const result = analyzeRepoGlowProject({
  repoPath: '/tmp/example-repo',
  outputPackage: 'overview',
  aiBackend: 'codex',
  allowRuntime: false,
});

assert.equal(result.repo.name, 'example-repo');
assert.equal(result.repo.status, 'Static-first');
assert.ok(result.evidence.length >= 5, 'expected evidence items');
assert.ok(result.architecture.length >= 6, 'expected architecture flow');
assert.ok(result.scenes.length >= 5, 'expected video storyboard scenes');
assert.ok(result.launchKit.some((item) => item.title.includes('Codex')), 'expected Codex run brief launch asset');
assert.ok(result.honesty.some((item) => item.includes('local CLI bridge')), 'expected CLI bridge honesty note');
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
assert.ok(OUTPUT_PACKAGES.some((item) => item.value === 'architecture'));
assert.ok(AI_BACKENDS.some((item) => item.value === 'local'));

const codexRun = buildCodexRun({ repoPath: '/tmp/example-repo', outputPackage: 'launch', allowRuntime: false });
assert.match(codexRun.command, /codex exec --full-auto/);
assert.match(codexRun.prompt, /Every meaningful claim/);
assert.match(codexRun.cliCommand, /--no-run/);

const parsed = parseArgs(['present', '/tmp/example-repo', '--agent', 'codex', '--package', 'launch', '--run']);
assert.equal(parsed.command, 'present');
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

console.log('RepoGlow smoke test passed');
