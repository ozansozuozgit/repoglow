import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { motion } from 'framer-motion';
import { Toaster, toast } from 'sonner';
import * as Select from '@radix-ui/react-select';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardCopy,
  Code2,
  FileText,
  Files,
  Film,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  LockKeyhole,
  Play,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  WandSparkles,
} from 'lucide-react';
import './styles.css';
import {
  AI_BACKENDS,
  OUTPUT_PACKAGES,
  analyzeRepoGlowProject,
  confidenceClass,
  confidenceLabel,
} from './repoglow.js';

function FieldSelect({ value, onValueChange, options, ariaLabel }) {
  return (
    <Select.Root value={value} onValueChange={onValueChange}>
      <Select.Trigger className="selectTrigger" aria-label={ariaLabel}>
        <Select.Value />
        <Select.Icon asChild><ChevronDown size={16} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="selectContent" position="popper" sideOffset={8}>
          <Select.Viewport>
            {options.map((option) => (
              <Select.Item key={option.value} value={option.value} className="selectItem">
                <Select.ItemText>{option.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

function CopyButton({ text, children, className = 'ghostButton' }) {
  async function copy() {
    try {
      await navigator.clipboard?.writeText(text);
      toast.success('Copied');
    } catch {
      toast.error('Copy failed', { description: 'Select the command text and copy it manually.' });
    }
  }
  return <button type="button" className={className} onClick={copy}><ClipboardCopy size={17} />{children}</button>;
}

function StepCard({ step, active, onClick }) {
  return (
    <button className={`stepCard ${active ? 'active' : ''}`} type="button" onClick={onClick} aria-current={active ? 'step' : undefined}>
      <span className="stepNumber">{step.number}</span>
      <span>
        <strong>{step.title}</strong>
        <small>{step.short}</small>
      </span>
    </button>
  );
}

function EvidenceList({ evidence }) {
  return (
    <div className="evidenceList">
      {evidence.map((item) => (
        <article className={`proofRow ${confidenceClass(item.confidence)}`} key={item.id}>
          <div>
            <span className="confidence">{confidenceLabel(item.confidence)} · {Math.round(item.confidence * 100)}%</span>
            <h3>{item.claim}</h3>
            <p>{item.detail}</p>
          </div>
          <code>{item.source}</code>
        </article>
      ))}
    </div>
  );
}

function ArtifactCard({ item }) {
  const icons = { readme: FileText, hero: ImageIcon, diagram: GitBranch };
  const Icon = icons[item.id] ?? FileText;
  return (
    <article className={`artifactCard ${item.id}`}>
      <div className="artifactIcon"><Icon size={22} /></div>
      <span>{item.state}</span>
      <h3>{item.title}</h3>
      <p>{item.plain}</p>
    </article>
  );
}

function formatBytes(size) {
  if (!Number.isFinite(size)) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function SourceStep({ analysis, repoPath, setRepoPath, outputPackage, setOutputPackage, selectedFiles, setSelectedFiles, onAnalyze }) {
  function addFiles(event) {
    const repoName = analysis.repo.name;
    const files = Array.from(event.target.files ?? []).map((file) => {
      const capturedPath = file.webkitRelativePath || file.name;
      const repoRelativePath = capturedPath.startsWith(`${repoName}/`) ? capturedPath.slice(repoName.length + 1) : capturedPath;
      return {
        path: repoRelativePath,
        kind: file.webkitRelativePath ? 'selected repo file' : 'selected file',
        signal: file.webkitRelativePath
          ? `User-selected repo-relative file, ${formatBytes(file.size)}`
          : `User-selected file, ${formatBytes(file.size)}. Verify this path is repo-relative before export.`,
        confidence: file.webkitRelativePath ? 0.82 : 0.58,
        size: file.size,
      };
    });
    setSelectedFiles((current) => {
      const seen = new Set(current.map((file) => file.path));
      return [...current, ...files.filter((file) => !seen.has(file.path))].slice(0, 24);
    });
    event.target.value = '';
  }
  return (
    <div className="panelGrid">
      <section className="startCard cardLift">
        <span className="eyebrow">Start here</span>
        <h2>What repo should RepoGlow make easier to scan?</h2>
        <label className="repoField">
          <FolderOpen size={20} />
          <input value={repoPath} onChange={(event) => setRepoPath(event.target.value)} aria-label="Repository folder path" />
        </label>
        <div className="controlGrid">
          <label>README mode<FieldSelect value={outputPackage} onValueChange={setOutputPackage} options={OUTPUT_PACKAGES} ariaLabel="README mode" /></label>
        </div>
        <div className="fileScopeCard">
          <div>
            <strong><Files size={17} /> Advanced focus files</strong>
            <p>Usually skip this. RepoGlow uses the whole folder above. Add files only when you want to emphasize a route, README, or demo entrypoint.</p>
          </div>
          <label className="filePickButton">
            Choose repo folder files
            <input type="file" multiple webkitdirectory="" directory="" onChange={addFiles} aria-label="Choose a repo folder or files to prioritize" />
          </label>
          {selectedFiles.length > 0 && (
            <div className="selectedFiles" aria-label="Selected extra files">
              {selectedFiles.map((file) => <code key={file.path}>{file.path}</code>)}
              <button type="button" onClick={() => setSelectedFiles([])}>Clear selected files</button>
            </div>
          )}
        </div>
        <div className="safetyToggle" role="status">
          <LockKeyhole size={17} />
          Static-first: do not run the project
        </div>
        <button className="primaryButton" type="button" onClick={onAnalyze}><WandSparkles size={19} />Step 2: confirm fit</button>
      </section>
      <section className="plainCard">
        <span className="eyebrow">What happens next, in order</span>
        <div className="promiseList">
          {analysis.steps.map((step) => (
            <div className="promise" key={step.id}>
              <span>{step.number}</span>
              <div><strong>{step.title}</strong><p>{step.body}</p></div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DemoStep({ analysis }) {
  const readiness = analysis.repo.readiness ?? { band: 'preview', warnings: [] };
  return (
    <div className="proofLayout">
      <section className="plainCard proofIntro">
        <div>
          <span className="eyebrow">Step 2 · README fit</span>
          <h2>Check the framing before export.</h2>
          <p>{analysis.repo.summary}</p>
          {readiness.warnings.length > 0 && (
            <div className="readinessWarnings">
              {readiness.warnings.slice(0, 3).map((warning) => <p key={warning}>{warning}</p>)}
            </div>
          )}
        </div>
        <div className="proofStats">
          <div><strong>{analysis.repo.score}%</strong><span>readiness</span></div>
          <div><strong>{readiness.band}</strong><span>band</span></div>
          <div><strong>{analysis.confidence.high}H / {analysis.confidence.medium}M</strong><span>confidence mix</span></div>
        </div>
      </section>
      <EvidenceList evidence={analysis.evidence} />
    </div>
  );
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function CommandLine({ icon: Icon = Terminal, label, command }) {
  return (
    <div className="commandLine">
      <div><Icon size={17} /><strong>{label}</strong></div>
      <code>{command}</code>
      <CopyButton text={command} className="miniCopy">Copy</CopyButton>
    </div>
  );
}

function ExportStep({ analysis }) {
  const repo = analysis.repo.path;
  const cacheDir = `${repo}/.repoglow/cache`;
  const includeFlags = analysis.exportManifest.includedFiles.map((file) => ` --include ${JSON.stringify(file)}`).join('');
  const exportCommand = `node scripts/repoglow-cli.mjs export ${JSON.stringify(repo)} --mode ${analysis.repo.package.value} --no-run${includeFlags}`;
  const [readmeFile, productDemoFile, screenTourFile] = analysis.exportManifest.visibleFiles;
  const reviewReadme = `open ${shellQuote(`${repo}/${readmeFile}`)}`;
  const reviewDemo = `open ${shellQuote(`${repo}/${productDemoFile}`)}`;
  const reviewTour = `open ${shellQuote(`${repo}/${screenTourFile}`)}`;
  const reviewChecklist = `open ${shellQuote(`${cacheDir}/REVIEW_CHECKLIST.md`)}`;
  const reviewQuality = `open ${shellQuote(`${cacheDir}/README_QUALITY.md`)}`;
  const reviewCache = `open ${shellQuote(cacheDir)}`;

  return (
    <div className="exportLayout">
      <section className="plainCard exportHero">
        <span className="eyebrow">Step 3 · README preview</span>
        <h2>Run one command. Review one result.</h2>
        <p>The CLI writes <code>README.proposed.md</code>, a product intro, a ranked screen tour, and a quality report. Evidence, prompts, and debug files stay tucked away in <code>.repoglow/cache/</code>.</p>
        <div className="howToGrid">
          <article><span>1</span><strong>Export preview</strong><p>Creates the proposed README and its GitHub-safe SVG assets.</p></article>
          <article><span>2</span><strong>Review visually</strong><p>Open the README, product intro, screen tour, and quality report before replacing anything.</p></article>
          <article><span>3</span><strong>Apply manually</strong><p>Apply only after the selected screens and quality gate look right.</p></article>
        </div>
      </section>

      <section className="plainCard commandGuide">
        <span className="eyebrow">Copy/paste flow</span>
        <CommandLine label="1 · export" command={exportCommand} />
        <CommandLine icon={FileText} label="2 · open README" command={reviewReadme} />
        <CommandLine icon={ImageIcon} label="3 · open demo" command={reviewDemo} />
        <CommandLine icon={ImageIcon} label="4 · open tour" command={reviewTour} />
        <CommandLine icon={Check} label="5 · quality" command={reviewQuality} />
        <CommandLine icon={Check} label="6 · checklist" command={reviewChecklist} />
        <CommandLine icon={FolderOpen} label="advanced · cache" command={reviewCache} />
      </section>

      <section className="artifactGrid">{analysis.artifacts.map((item) => <ArtifactCard item={item} key={item.id} />)}</section>
    </div>
  );
}

function App() {
  const [repoPath, setRepoPath] = useState('./your-local-repo');
  const [outputPackage, setOutputPackage] = useState('standard');
  const [aiBackend, setAiBackend] = useState('codex');
  const [allowRuntime, setAllowRuntime] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [activeStep, setActiveStep] = useState('source');

  const analysis = useMemo(() => analyzeRepoGlowProject({ repoPath, outputPackage, aiBackend, allowRuntime, includedFiles: selectedFiles }), [repoPath, outputPackage, aiBackend, allowRuntime, selectedFiles]);

  function previewKit() {
    setActiveStep('proof');
    toast.success('Preview ready', { description: 'Next: confirm the framing, then export the README preview.' });
  }

  const stepIndex = analysis.steps.findIndex((step) => step.id === activeStep) + 1;

  return (
    <main className="appShell">
      <nav className="topNav">
        <div className="brandMark"><Sparkles size={19} />RepoGlow</div>
        <div className="navActions"><span><BadgeCheck size={15} />Local-first</span><span><ImageIcon size={15} />GitHub-safe</span></div>
      </nav>
      <header className="hero">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
          <span className="eyebrow">README glow-ups for OSS repos</span>
          <h1>Point RepoGlow at a folder. Get a better README.</h1>
          <p>RepoGlow statically scans a local repo and creates one GitHub-safe README preview with an animated product demo grounded in the codebase. Cache files stay hidden.</p>
          <div className="heroButtons">
            <button className="primaryButton" type="button" onClick={() => setActiveStep('source')}><Search size={19} />Start at step 1</button>
            <button className="secondaryButton" type="button" onClick={previewKit}><Rocket size={19} />Preview fit</button>
          </div>
        </motion.div>
        <motion.aside className="miniMachine" initial={{ opacity: 0, rotate: 1, y: 18 }} animate={{ opacity: 1, rotate: 0, y: 0 }}>
          <span>Selected source</span>
          <strong>{analysis.repo.name}</strong>
          <p>{analysis.repo.package.label} · {analysis.repo.status}</p>
          <div className="tinyProgress"><i style={{ width: `${Math.max(28, stepIndex * 33)}%` }} /></div>
        </motion.aside>
      </header>
      <section className="stepSwitcher" aria-label="RepoGlow workflow steps">
        {analysis.steps.map((step) => <StepCard key={step.id} step={step} active={activeStep === step.id} onClick={() => setActiveStep(step.id)} />)}
      </section>
      {activeStep === 'source' && <SourceStep analysis={analysis} repoPath={repoPath} setRepoPath={setRepoPath} outputPackage={outputPackage} setOutputPackage={setOutputPackage} selectedFiles={selectedFiles} setSelectedFiles={setSelectedFiles} onAnalyze={previewKit} />}
      {activeStep === 'proof' && <DemoStep analysis={analysis} />}
      {activeStep === 'export' && <ExportStep analysis={analysis} />}
      <section className="honestyBar">
        {analysis.honesty.map((item) => <p key={item}><Check size={16} />{item}</p>)}
      </section>
      <Toaster richColors position="top-right" />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
