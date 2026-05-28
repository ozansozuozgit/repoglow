import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  AI_BACKENDS,
  DEFAULT_STORYBOARD,
  OUTPUT_PACKAGES,
  analyzeRepoGlowProject,
  buildAgentRun,
  buildCodexRun,
  buildCursorRun,
  buildExportManifest,
  buildRemotionRenderCommand,
  confidenceClass,
  confidenceStats,
  normalizeIncludedFiles,
} from '../src/repoglow.js';
import { buildExportKit, buildStaticAnalysis, buildUnderstandEvidence, findCodex, parseArgs } from './repoglow-cli.mjs';

const result = analyzeRepoGlowProject({
  repoPath: '/tmp/example-repo',
  outputPackage: 'standard',
  aiBackend: 'codex',
  allowRuntime: false,
  includedFiles: ['src/App.jsx'],
});

assert.equal(result.repo.name, 'example-repo');
assert.equal(result.repo.status, 'Static-first');
assert.equal(result.design.name, 'README glow-up, GitHub-safe, low hassle');
assert.equal(result.steps.length, 3, 'expected three-step workflow');
assert.ok(result.evidence.length >= 4, 'expected evidence items');
assert.ok(result.architecture.length >= 5, 'expected architecture flow');
assert.ok(result.artifacts.some((item) => item.id === 'demo'), 'expected README product demo artifact');
assert.ok(result.artifacts.some((item) => item.id === 'tour'), 'expected README screen tour artifact');
assert.ok(result.files.some((item) => item.path === 'src/App.jsx'), 'expected selected file in analysis');
assert.ok(result.exportManifest.includedFiles.includes('src/App.jsx'), 'expected selected file in manifest');
assert.ok(result.honesty.some((item) => item.includes('one README preview')), 'expected README output honesty note');
assert.equal(result.remotion.compositionId, 'RepoGlowLaunch');
assert.equal(DEFAULT_STORYBOARD.scenes.length, 3);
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
assert.ok(OUTPUT_PACKAGES.some((item) => item.value === 'standard'));
assert.ok(AI_BACKENDS.some((item) => item.value === 'local'));
assert.deepEqual(normalizeIncludedFiles(['README.md'])[0].path, 'README.md');

const codexRun = buildCodexRun({ repoPath: '/tmp/example-repo', outputPackage: 'standard', allowRuntime: false, includedFiles: ['src/App.jsx'] });
assert.match(codexRun.command, /codex exec --full-auto/);
assert.match(codexRun.prompt, /Every meaningful claim/);
assert.match(codexRun.cliCommand, /--no-run/);
assert.match(codexRun.cliCommand, /--include/);
assert.match(codexRun.prompt, /src\/App.jsx/);
assert.match(codexRun.cliCommand, /codex/);
assert.match(codexRun.cliCommand, /--mode standard/);
assert.match(codexRun.executeHint, /--execute --yes/);

const cursorRun = buildCursorRun({ repoPath: '/tmp/example-repo', outputPackage: 'standard', allowRuntime: false, includedFiles: ['src/App.jsx'] });
assert.match(cursorRun.command, /cursor-agent --print/);
assert.match(cursorRun.cliCommand, /repoglow-cli\.mjs agent/);
assert.match(cursorRun.cliCommand, /--agent cursor/);
assert.match(cursorRun.cliCommand, /--include/);
assert.match(cursorRun.executeHint, /--execute --yes/);
const selectedAgentRun = buildAgentRun({ aiBackend: 'cursor', repoPath: '/tmp/example-repo', outputPackage: 'standard', allowRuntime: false });
assert.equal(selectedAgentRun.backend, 'cursor');

const manifest = buildExportManifest({ repoPath: '/tmp/example-repo', outputPackage: 'standard', aiBackend: 'codex', allowRuntime: false });
assert.ok(manifest.visibleFiles.includes('README.proposed.md'));
assert.ok(manifest.cacheFiles.some((file) => file.includes('storyboard.json')));
assert.ok(manifest.cacheFiles.includes('.repoglow/cache/export-receipt.json'));
assert.ok(manifest.cacheFiles.includes('.repoglow/cache/REVIEW_CHECKLIST.md'));
assert.equal(manifest.runtimeAllowed, false);

const parsed = parseArgs(['export', '/tmp/example-repo', '--agent', 'codex', '--mode', 'visual', '--include', 'src/App.jsx', '--run']);
assert.equal(parsed.command, 'export');
assert.equal(parsed.repo, '/tmp/example-repo');
assert.equal(parsed.package, 'visual');
assert.deepEqual(parsed.includeFiles, ['src/App.jsx']);
assert.equal(parsed.run, true);
assert.equal(parsed.execute, false);
const parsedSimple = parseArgs(['/tmp/example-repo']);
assert.equal(parsedSimple.command, 'export');
assert.equal(parsedSimple.repo, '/tmp/example-repo');
assert.equal(parsedSimple.package, 'standard');
assert.equal(parsedSimple.run, false);
const parsedDot = parseArgs(['.']);
assert.equal(parsedDot.command, 'export');
assert.equal(parsedDot.repo, '.');
const parsedHere = parseArgs([]);
assert.equal(parsedHere.command, 'export');
assert.equal(parsedHere.repo, process.cwd());
const parsedApply = parseArgs(['export', '/tmp/example-repo', '--mode', 'standard', '--apply']);
assert.equal(parsedApply.apply, true);
const parsedSimpleApply = parseArgs(['/tmp/example-repo', '--apply']);
assert.equal(parsedSimpleApply.command, 'export');
assert.equal(parsedSimpleApply.apply, true);
const parsedGithub = parseArgs(['https://github.com/example/project']);
assert.equal(parsedGithub.command, 'export');
assert.equal(parsedGithub.repo, 'https://github.com/example/project');
const parsedGithubShorthand = parseArgs(['gh:example/project']);
assert.equal(parsedGithubShorthand.command, 'export');
assert.equal(parsedGithubShorthand.repo, 'gh:example/project');
const parsedFileUrl = parseArgs(['file:///tmp/example-repo']);
assert.equal(parsedFileUrl.command, 'export');
assert.equal(parsedFileUrl.repo, 'file:///tmp/example-repo');
const parsedCapture = parseArgs(['/tmp/example-repo', '--screenshot', '/tmp/safe-demo.png', '--capture-url', 'http://localhost:3000']);
assert.deepEqual(parsedCapture.screenshots, ['/tmp/safe-demo.png']);
assert.deepEqual(parsedCapture.captureUrls, ['http://localhost:3000']);
assert.throws(() => parseArgs(['wat']), /Unknown command/);
assert.throws(() => parseArgs(['export', '/tmp/example-repo', '--include']), /Missing value/);
assert.throws(() => parseArgs(['export', '/tmp/example-repo', '--agent', 'fake']), /Invalid --agent/);
assert.throws(() => parseArgs(['export', '/tmp/example-repo', '--mode', 'fake']), /Invalid --mode/);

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

  const analyzedWithUnderstand = await buildStaticAnalysis({ repo: understandRepo, package: 'standard', agent: 'codex', run: false });
  assert.equal(analyzedWithUnderstand.understand.available, true);
  assert.ok(analyzedWithUnderstand.evidence.some((item) => item.id === 'understand-anything-context'));
  assert.ok(analyzedWithUnderstand.files.some((file) => file.path === 'src/app/api/actions/pipeline/route.ts' && file.kind === 'understand focus'));

  const exportWithUnderstand = await buildExportKit({ repo: understandRepo, package: 'standard', agent: 'codex', run: false });
  assert.ok(exportWithUnderstand.cacheFiles.some((file) => file.endsWith('understand-evidence.json')));
  const exportedUnderstand = JSON.parse(await readFile(path.join(understandRepo, '.repoglow/cache/understand-evidence.json'), 'utf8'));
  assert.equal(exportedUnderstand.available, true);
  const exportedManifest = JSON.parse(await readFile(path.join(understandRepo, '.repoglow/cache/export-manifest.json'), 'utf8'));
  assert.ok(exportedManifest.cacheFiles.includes('.repoglow/cache/understand-evidence.json'));
  assert.ok(exportedManifest.cacheFiles.includes('.repoglow/cache/export-receipt.json'));
} finally {
  await rm(understandRepo, { recursive: true, force: true });
}

const staticAnalysis = await buildStaticAnalysis({ repo: process.cwd(), package: 'standard', agent: 'codex', run: false, includeFiles: ['src/main.jsx'] });
assert.equal(staticAnalysis.repo.name, 'repoglow');
assert.equal(staticAnalysis.repo.packageManager, 'npm');
assert.ok(staticAnalysis.repo.readiness.score <= 92, 'readiness should not pretend to be perfect');
assert.ok(staticAnalysis.repo.readiness.reasons.length > 0, 'expected readiness reasons');
assert.ok(staticAnalysis.staticInspection.meaningfulScripts.some((script) => script.name === 'build'));
assert.ok(staticAnalysis.staticInspection.visibleEntries.length > 0, 'expected visible entries');
assert.ok(staticAnalysis.staticInspection.selectedFiles.some((file) => file.path === 'src/main.jsx'), 'expected selected file inspection');
assert.ok(staticAnalysis.evidence.some((item) => item.lineStart || item.sourceType === 'source'), 'expected source-level line evidence');
await assert.rejects(
  () => buildStaticAnalysis({ repo: process.cwd(), package: 'standard', agent: 'codex', run: false, includeFiles: ['../package.json'] }),
  /Unsafe include path/,
);
await assert.rejects(
  () => buildStaticAnalysis({ repo: process.cwd(), package: 'standard', agent: 'codex', run: false, includeFiles: ['/etc/passwd'] }),
  /Unsafe include path/,
);

const tempDir = await mkdtemp(path.join(tmpdir(), 'repoglow-export-'));
try {
  await assert.rejects(
    () => buildExportKit({ repo: process.cwd(), package: 'standard', agent: 'codex', run: false, output: tempDir, style: 'test', includeFiles: ['src/main.jsx'] }),
    /Cache output path must stay under/,
  );
  const exportResult = await buildExportKit({ repo: process.cwd(), package: 'standard', agent: 'cursor', run: false, style: 'test', includeFiles: ['src/main.jsx'] });
  assert.equal(exportResult.ok, true);
  assert.equal(exportResult.agent.backend, 'cursor');
  assert.ok(exportResult.files.some((file) => file.endsWith('README.proposed.md')));
  assert.ok(exportResult.files.some((file) => file.endsWith('product-demo.svg')));
  assert.ok(exportResult.files.some((file) => file.endsWith('screen-tour.svg')));
  assert.ok(exportResult.files.some((file) => file.endsWith('repoglow-product-demo.svg')));
  assert.ok(exportResult.files.some((file) => file.endsWith('repoglow-screen-tour.svg')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('storyboard.json')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('export-receipt.json')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('REVIEW_CHECKLIST.md')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('README_QUALITY.md')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('README_PLAN.md')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('visual-evidence.json')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('runtime-capture-plan.json')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('remotion-render-command.txt')));
  assert.ok(exportResult.cacheFiles.some((file) => file.endsWith('remotion-props.json')));
  assert.match(exportResult.next.agentDryRun, /--agent cursor/);
  assert.match(exportResult.next.agentExecute, /--execute --yes/);
  const agentBrief = await readFile(path.join(process.cwd(), '.repoglow/cache/agent-brief.txt'), 'utf8');
  assert.match(agentBrief, /cursor-agent|--agent cursor/);
  const generatedReadme = await readFile(path.join(process.cwd(), 'README.proposed.md'), 'utf8');
  const generatedProductDemo = await readFile(exportResult.next.reviewProductDemo, 'utf8');
  const generatedScreenTour = await readFile(exportResult.next.reviewScreenTour, 'utf8');
  const productDemoRef = path.relative(process.cwd(), exportResult.next.reviewProductDemo).replaceAll(path.sep, '/');
  const screenTourRef = path.relative(process.cwd(), exportResult.next.reviewScreenTour).replaceAll(path.sep, '/');
  assert.doesNotMatch(generatedReadme, /Good morning|3 things need you|morning in/i, 'generic export should not contain Upright morning-brief copy');
  assert.doesNotMatch(generatedReadme, /Most repos lose visitors/i, 'README should not use generic urgency claims');
  assert.match(generatedReadme, new RegExp(productDemoRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(generatedReadme, new RegExp(screenTourRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(generatedReadme, /repoglow-assets\/product-demo\.svg/);
  assert.doesNotMatch(generatedReadme, /repoglow-assets\/screen-tour\.svg/);
  assert.match(generatedReadme, /Product tour/);
  assert.match(generatedReadme, /Project structure/);
  assert.doesNotMatch(generatedReadme, /Source signals/);
  assert.doesNotMatch(generatedReadme, /README type/);
  assert.doesNotMatch(generatedReadme, /Primary action/);
  assert.doesNotMatch(generatedReadme, /Selected from repo signals/);
  assert.doesNotMatch(generatedScreenTour, /\b(?:Demo Owner|Demo Team|All contributors|Add task|Filters 1|Updated just now|Week view|schedule signal|Unblock|Approve|Changes|Merge|Activity Alerts)\b/i);
  assert.doesNotMatch(generatedProductDemo + generatedScreenTour, /UI component proof|Backed by|repo-backed|repo evidence|repo signals|Generated from repo evidence/i);
  const checklist = await readFile(path.join(process.cwd(), '.repoglow/cache/REVIEW_CHECKLIST.md'), 'utf8');
  assert.match(checklist, /Review checklist/);
  const receipt = JSON.parse(await readFile(path.join(process.cwd(), '.repoglow/cache/export-receipt.json'), 'utf8'));
  assert.equal(receipt.contract, 'README.proposed.md plus repoglow-assets/ are visible; .repoglow/cache/ is internal.');
  assert.equal(receipt.reviewRequired, true);
  assert.equal(receipt.inferred.readmeArchetype.id, 'app');
  assert.ok(receipt.inferred.sectionPlan.includes('product-tour'));
  assert.ok(Array.isArray(receipt.inferred.productSurfaces), 'expected ranked product surfaces in export receipt');
  assert.ok(receipt.inferred.productSurfaces.length > 0, 'expected at least one selected product surface');
  assert.ok(receipt.quality.score >= 70, 'expected usable README quality score');
  const qualityReport = await readFile(path.join(process.cwd(), '.repoglow/cache/README_QUALITY.md'), 'utf8');
  assert.match(qualityReport, /README quality report/);
  assert.match(qualityReport, /README uses an archetype-aware public structure/);
  assert.match(qualityReport, /README matches the scan pattern common in strong trending repos/);
  assert.match(qualityReport, /README local image references point to generated or existing files/);
  assert.doesNotMatch(qualityReport, /\(fail\)/);
  const readmePlan = await readFile(path.join(process.cwd(), '.repoglow/cache/README_PLAN.md'), 'utf8');
  assert.match(readmePlan, /Archetype: \*\*App or platform\*\*/);
  const visualEvidence = JSON.parse(await readFile(path.join(process.cwd(), '.repoglow/cache/visual-evidence.json'), 'utf8'));
  assert.ok(typeof visualEvidence.policy === 'string');
  assert.ok(visualEvidence.styleFingerprint, 'expected style fingerprint summary');
  const storyboard = JSON.parse(await readFile(path.join(process.cwd(), '.repoglow/cache/storyboard.json'), 'utf8'));
  assert.ok(Array.isArray(storyboard.scenes) && storyboard.scenes.length >= 3, 'expected product storyboard scenes');
  assert.deepEqual(storyboard.scenes.slice(0, 3).map((scene) => scene.title), receipt.inferred.productSurfaces.slice(0, 3).map((surface) => surface.title));
  const runtimePlan = JSON.parse(await readFile(path.join(process.cwd(), '.repoglow/cache/runtime-capture-plan.json'), 'utf8'));
  assert.equal(runtimePlan.status, 'static-only');
  const exportedAnalysis = JSON.parse(await readFile(path.join(process.cwd(), '.repoglow/cache/analysis.json'), 'utf8'));
  assert.ok(exportedAnalysis.exportManifest.includedFiles.includes('src/main.jsx'), 'expected export manifest include');
  assert.ok(exportedAnalysis.repo.score >= 0 && exportedAnalysis.repo.score <= 100, 'expected derived readiness score');
  assert.ok(Array.isArray(exportedAnalysis.staticInspection.uiTextSignals), 'expected UI text signal extraction result');
  const exportedManifest = JSON.parse(await readFile(path.join(process.cwd(), '.repoglow/cache/export-manifest.json'), 'utf8'));
  for (const manifestFile of exportedManifest.visibleFiles) {
    await stat(path.join(process.cwd(), manifestFile));
  }
  for (const manifestFile of exportedManifest.cacheFiles) {
    await stat(path.join(process.cwd(), manifestFile));
  }
  await stat(path.join(process.cwd(), 'README.proposed.md'));
  await stat(exportResult.next.reviewProductDemo);
  await stat(exportResult.next.reviewScreenTour);
} finally {
  await rm(tempDir, { recursive: true, force: true });
  await rm(path.join(process.cwd(), '.repoglow'), { recursive: true, force: true });
  await rm(path.join(process.cwd(), 'README.proposed.md'), { force: true });
  await rm(path.join(process.cwd(), 'repoglow-assets'), { recursive: true, force: true });
}

const applyRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-apply-'));
try {
  await writeFile(path.join(applyRepo, 'package.json'), JSON.stringify({ name: 'apply-app', description: 'A small app used to verify README apply behavior.', scripts: { dev: 'vite --host 0.0.0.0' }, dependencies: { vite: '^5.0.0' } }, null, 2));
  await writeFile(path.join(applyRepo, 'README.md'), '# Apply App\n\nOld README body.\n');
  const applyResult = await buildExportKit({ repo: applyRepo, package: 'minimal', agent: 'codex', run: false, apply: true });
  assert.equal(applyResult.applied.applied, true);
  const appliedReadme = await readFile(path.join(applyRepo, 'README.md'), 'utf8');
  assert.match(appliedReadme, /A small app used to verify README apply behavior/);
  const backupReadme = await readFile(path.join(applyRepo, '.repoglow/cache/original-README.md'), 'utf8');
  assert.match(backupReadme, /Old README body/);
} finally {
  await rm(applyRepo, { recursive: true, force: true });
}

const screenshotRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-screenshot-'));
try {
  await mkdir(path.join(screenshotRepo, 'src'), { recursive: true });
  const safeScreenshot = path.join(screenshotRepo, 'safe-demo.png');
  await writeFile(path.join(screenshotRepo, 'package.json'), JSON.stringify({
    name: 'screenshot-app',
    description: 'A small app with a safe logged-in demo screen.',
    scripts: { dev: 'vite --host 0.0.0.0' },
    dependencies: { react: '^19.0.0', vite: '^6.0.0' },
  }, null, 2));
  await writeFile(path.join(screenshotRepo, 'src/main.jsx'), 'export default function App(){ return <main><h1>Demo dashboard</h1><button>Review queue</button></main>; }\n');
  await writeFile(safeScreenshot, 'not a real png, but a local file with a safe screenshot extension for import tests\n');
  const screenshotResult = await buildExportKit({ repo: screenshotRepo, package: 'standard', agent: 'codex', run: false, screenshots: [safeScreenshot] });
  const screenshotReadme = await readFile(path.join(screenshotRepo, 'README.proposed.md'), 'utf8');
  assert.match(screenshotReadme, /Captured demo screen/);
  assert.match(screenshotReadme, /repoglow-assets\/captured-screen-1\.png/);
  await stat(path.join(screenshotRepo, 'repoglow-assets/captured-screen-1.png'));
  assert.equal(screenshotResult.runtimeCapture.status, 'captured');
} finally {
  await rm(screenshotRepo, { recursive: true, force: true });
}

const cliRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-cli-repo-'));
try {
  await mkdir(path.join(cliRepo, 'bin'), { recursive: true });
  await writeFile(path.join(cliRepo, 'package.json'), JSON.stringify({
    name: 'demo-cli',
    description: 'A command line tool that converts task files into review summaries.',
    bin: { 'demo-cli': 'bin/demo-cli.js' },
    scripts: { test: 'node bin/demo-cli.js --help' },
  }, null, 2));
  await writeFile(path.join(cliRepo, 'README.md'), '# Demo CLI\n\nA command line tool that converts task files into review summaries.\n');
  await writeFile(path.join(cliRepo, 'bin/demo-cli.js'), '#!/usr/bin/env node\nconst args = process.argv.slice(2);\nconsole.log(args.includes("--help") ? "Usage: demo-cli <file>" : "Summary ready");\n');
  const cliResult = await buildExportKit({ repo: cliRepo, package: 'standard', agent: 'codex', run: false });
  const cliTour = await readFile(cliResult.next.reviewScreenTour, 'utf8');
  assert.ok(cliResult.next.reviewScreenTour.endsWith('demo-cli-screen-tour.svg'));
  assert.match(cliTour, /technical tour|cli preview/i, 'expected CLI repo to use technical tour renderer');
  const cliReceipt = JSON.parse(await readFile(path.join(cliRepo, '.repoglow/cache/export-receipt.json'), 'utf8'));
  assert.equal(cliReceipt.quality.status, 'pass');
  assert.ok(cliResult.productSurfaces.length > 0);
} finally {
  await rm(cliRepo, { recursive: true, force: true });
}

const supportedAppRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-supported-app-'));
try {
  await mkdir(path.join(supportedAppRepo, 'src'), { recursive: true });
  await writeFile(path.join(supportedAppRepo, 'package.json'), JSON.stringify({
    name: 'supported-app',
    description: 'A dashboard for tracking customer support response quality.',
    version: '1.2.3',
    license: 'Apache-2.0',
    homepage: 'https://example.com/support',
    repository: { type: 'git', url: 'https://github.com/example/supported-app.git' },
    scripts: { dev: 'vite --host 0.0.0.0', build: 'vite build', test: 'vitest run' },
    dependencies: { react: '^19.0.0', vite: '^6.0.0' },
  }, null, 2));
  await writeFile(path.join(supportedAppRepo, 'README.md'), '# Supported App\n\nA dashboard for support leaders.\n\n## FAQ\n\nUse demo data for public screenshots.\n');
  await writeFile(path.join(supportedAppRepo, '.env.local.example'), 'NEXT_PUBLIC_APP_URL=http://localhost:5173\nSUPPORT_API_TOKEN=\n');
  await writeFile(path.join(supportedAppRepo, 'LICENSE'), 'Apache-2.0\n');
  await writeFile(path.join(supportedAppRepo, 'CONTRIBUTING.md'), '# Contributing\n');
  await writeFile(path.join(supportedAppRepo, 'src/main.jsx'), 'import React from "react";\nimport { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")).render(<main>Support quality dashboard</main>);\n');
  const supportedResult = await buildExportKit({ repo: supportedAppRepo, package: 'standard', agent: 'codex', run: false });
  const supportedReadme = await readFile(path.join(supportedAppRepo, 'README.proposed.md'), 'utf8');
  assert.match(supportedReadme, /## Configuration/);
  assert.match(supportedReadme, /cp \.env\.local\.example \.env\.local/);
  assert.match(supportedReadme, /NEXT_PUBLIC_APP_URL/);
  assert.match(supportedReadme, /SUPPORT_API_TOKEN/);
  assert.doesNotMatch(supportedReadme, /Repo gets a cleaner|repoglow\/cache/i);
  assert.match(supportedReadme, /Contributing/);
  assert.match(supportedReadme, /License/);
  assert.match(supportedReadme, /## From the existing README/);
  assert.doesNotMatch(supportedReadme, /Source signals|README type|Primary action|Selected from repo signals/);
  const supportedReceipt = JSON.parse(await readFile(path.join(supportedAppRepo, '.repoglow/cache/export-receipt.json'), 'utf8'));
  assert.equal(supportedReceipt.inferred.readmeArchetype.id, 'app');
  assert.equal(supportedResult.quality.status, 'pass');
} finally {
  await rm(supportedAppRepo, { recursive: true, force: true });
}

const scoringWorkbenchRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-scoring-workbench-'));
try {
  await mkdir(path.join(scoringWorkbenchRepo, 'src'), { recursive: true });
  await mkdir(path.join(scoringWorkbenchRepo, 'scripts'), { recursive: true });
  await writeFile(path.join(scoringWorkbenchRepo, 'package.json'), JSON.stringify({
    name: 'x-edge-lab',
    description: 'A transparent draft-readiness simulator for understanding post ranking mechanics.',
    version: '0.1.0',
    scripts: { dev: 'vite --host 0.0.0.0', build: 'vite build', 'test:prompt': 'node scripts/test-ranking-prompt.mjs' },
    dependencies: { react: '^19.0.0', vite: '^6.0.0' },
  }, null, 2));
  await writeFile(path.join(scoringWorkbenchRepo, 'README.md'), `# X Edge Lab

X Edge Lab is a Vite + React workbench for understanding post ranking mechanics inspired by the public x-algorithm repository.

The app is a transparent draft-readiness simulator, not a virality predictor. It turns a draft into a readable ranking pass and is useful for comparing variants, spotting distribution risk, and understanding why a rewrite may have a limited ceiling without real proof.
`);
  await writeFile(path.join(scoringWorkbenchRepo, 'src/main.jsx'), 'export default function App(){ return <main><h1>Draft Edge</h1><button>Analyze draft</button><section>Rewrite comparison</section><section>Target 74+</section></main>; }\n');
  await writeFile(path.join(scoringWorkbenchRepo, 'scripts/test-ranking-prompt.mjs'), 'console.log("prompt test passed");\n');
  const scoringResult = await buildExportKit({ repo: scoringWorkbenchRepo, package: 'standard', agent: 'codex', run: false });
  const scoringReadme = await readFile(path.join(scoringWorkbenchRepo, 'README.proposed.md'), 'utf8');
  const scoringTour = await readFile(scoringResult.next.reviewScreenTour, 'utf8');
  assert.ok(scoringResult.next.reviewScreenTour.endsWith('x-edge-lab-screen-tour.svg'));
  assert.match(scoringReadme, /Draft scoring|Rewrite comparison|draft-readiness|ranking mechanics/i);
  assert.doesNotMatch(scoringReadme, /developer workflow signals|authenticated integrations|Supabase-backed|connected tool stops syncing|detected as a primary/i);
  assert.match(scoringTour, /Post scorer|Best next move|Generate rewrite prompt|Assumptions/i);
  assert.doesNotMatch(scoringTour, /Safe product tour|What README shows|Output review activity/i);
  assert.doesNotMatch(scoringTour, /\b(?:Upright|Demo Owner|Demo Team|All contributors|Add task|Filters 1|Updated just now|Week view|schedule signal|Unblock|Approve|Changes|Merge|Activity Alerts)\b/i);
  assert.equal(scoringResult.quality.status, 'pass');
} finally {
  await rm(scoringWorkbenchRepo, { recursive: true, force: true });
}

const cheatsheetRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-cheatsheet-app-'));
try {
  await mkdir(path.join(cheatsheetRepo, 'src/components'), { recursive: true });
  await mkdir(path.join(cheatsheetRepo, 'scripts/catalog'), { recursive: true });
  await mkdir(path.join(cheatsheetRepo, '.repoglow/cache'), { recursive: true });
  await writeFile(path.join(cheatsheetRepo, 'package.json'), JSON.stringify({
    name: 'ai-cheatsheet',
    description: 'A developer cheatsheet for AI product names, model IDs, and the stacks people actually mean.',
    scripts: {
      dev: 'next dev',
      build: 'next build',
      typecheck: 'tsc --noEmit',
      'catalog:update': 'node scripts/catalog/update-catalog.mjs',
      'catalog:validate': 'node scripts/catalog/validate-catalog.mjs',
    },
    dependencies: { next: '^15.0.0', react: '^19.0.0' },
    devDependencies: { typescript: '^5.8.0' },
  }, null, 2));
  await writeFile(path.join(cheatsheetRepo, 'README.md'), '# Generated README\n\n## Product tour\n\nThe tour uses safe sample data and highlights `Rewrite comparison`, `Command flow`.\n');
  await writeFile(path.join(cheatsheetRepo, '.repoglow/cache/original-README.md'), '# AI Cheatsheet\n\nA developer cheatsheet for AI product names, model IDs, and the stacks people actually mean.\n\n## Catalog automation\n\n```bash\nnpm run catalog:update\nnpm run catalog:validate\n```\n');
  await writeFile(path.join(cheatsheetRepo, 'src/components/CheatsheetApp.tsx'), `
export function CheatsheetApp() {
  return <main>
    <header aria-label="AI Cheatsheet home">AI Cheatsheet</header>
    <nav><a>Models</a><a>Lookup</a><a>Stack</a></nav>
    <section><p>Model cheat sheet</p><h2>Current model names</h2><table><caption>Current API-ready model names</caption></table></section>
    <section><p>Product lookup</p><h2>Search names</h2><input aria-label="Search AI products" /></section>
    <section><p>Stack builder</p><h2>Stack shortlist</h2><table><caption>Recommended model shortlist</caption></table></section>
    <section><p>Learn</p><h2>Common mixups</h2><aside><h3>Words docs assume you know</h3></aside></section>
  </main>;
}
`);
  await writeFile(path.join(cheatsheetRepo, 'scripts/catalog/update-catalog.mjs'), 'console.log("update catalog");\n');
  await writeFile(path.join(cheatsheetRepo, 'scripts/catalog/validate-catalog.mjs'), 'console.log("validate catalog");\n');
  const cheatsheetResult = await buildExportKit({ repo: cheatsheetRepo, package: 'standard', agent: 'codex', run: false });
  const titles = cheatsheetResult.productSurfaces.map((surface) => surface.title);
  assert.deepEqual(titles, ['Current model names', 'Product lookup', 'Stack shortlist']);
  const cheatsheetReadme = await readFile(path.join(cheatsheetRepo, 'README.proposed.md'), 'utf8');
  assert.match(cheatsheetReadme, /Current model names|Product lookup|Stack shortlist/);
  assert.doesNotMatch(cheatsheetReadme, /Rewrite comparison|Command flow/);
} finally {
  await rm(cheatsheetRepo, { recursive: true, force: true });
}

const listRepo = await mkdtemp(path.join(tmpdir(), 'repoglow-list-repo-'));
try {
  await writeFile(path.join(listRepo, 'README.md'), `# Awesome Support Tools

A curated list of free support tooling.

## Contents

- [Ticketing](#ticketing)
- [Analytics](#analytics)

## Ticketing

- [Tool One](https://example.com/one)
- [Tool Two](https://example.com/two)

## Analytics

- [Tool Three](https://example.com/three)
`);
  const listResult = await buildExportKit({ repo: listRepo, package: 'standard', agent: 'codex', run: false });
  const listReadme = await readFile(path.join(listRepo, 'README.proposed.md'), 'utf8');
  assert.doesNotMatch(listReadme, /repoglow-assets\/product-demo\.svg/);
  assert.match(listReadme, /## Curation focus/);
  assert.match(listReadme, /## From the existing README/);
  const listReceipt = JSON.parse(await readFile(path.join(listRepo, '.repoglow/cache/export-receipt.json'), 'utf8'));
  assert.equal(listReceipt.inferred.readmeArchetype.id, 'awesome-list');
  assert.equal(listResult.quality.status, 'pass');
} finally {
  await rm(listRepo, { recursive: true, force: true });
}

console.log('RepoGlow smoke test passed');
