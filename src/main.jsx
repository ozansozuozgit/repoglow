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
  function copy() {
    navigator.clipboard?.writeText(text);
    toast.success('Copied');
  }
  return <button type="button" className={className} onClick={copy}><ClipboardCopy size={17} />{children}</button>;
}

function StepCard({ step, active, onClick }) {
  return (
    <button className={`stepCard ${active ? 'active' : ''}`} type="button" onClick={onClick}>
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
  const icons = { readme: FileText, diagram: GitBranch, storyboard: BookOpen, remotion: Film, codex: Terminal };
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

function SourceStep({ analysis, repoPath, setRepoPath, outputPackage, setOutputPackage, aiBackend, setAiBackend, allowRuntime, setAllowRuntime, selectedFiles, setSelectedFiles, onAnalyze }) {
  function addFiles(event) {
    const files = Array.from(event.target.files ?? []).map((file) => ({
      path: file.webkitRelativePath || file.name,
      kind: 'selected file',
      signal: `User-selected file, ${formatBytes(file.size)}`,
      confidence: 0.82,
      size: file.size,
    }));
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
        <h2>What repo should RepoGlow turn into a launch kit?</h2>
        <label className="repoField">
          <FolderOpen size={20} />
          <input value={repoPath} onChange={(event) => setRepoPath(event.target.value)} aria-label="Repository path or GitHub URL" />
        </label>
        <div className="controlGrid">
          <label>Output kit<FieldSelect value={outputPackage} onValueChange={setOutputPackage} options={OUTPUT_PACKAGES} ariaLabel="Output package" /></label>
          <label>AI helper<FieldSelect value={aiBackend} onValueChange={setAiBackend} options={AI_BACKENDS} ariaLabel="AI backend" /></label>
        </div>
        <div className="fileScopeCard">
          <div>
            <strong><Files size={17} /> Advanced focus files</strong>
            <p>Usually skip this. RepoGlow uses the whole folder above. Add files only when you want to emphasize a route, README, or demo entrypoint.</p>
          </div>
          <label className="filePickButton">
            Choose files
            <input type="file" multiple onChange={addFiles} aria-label="Choose additional files to prioritize" />
          </label>
          {selectedFiles.length > 0 && (
            <div className="selectedFiles" aria-label="Selected extra files">
              {selectedFiles.map((file) => <code key={file.path}>{file.path}</code>)}
              <button type="button" onClick={() => setSelectedFiles([])}>Clear selected files</button>
            </div>
          )}
        </div>
        <button className={`safetyToggle ${allowRuntime ? 'enabled' : ''}`} type="button" onClick={() => setAllowRuntime((value) => !value)}>
          {allowRuntime ? <Play size={17} /> : <LockKeyhole size={17} />}
          {allowRuntime ? 'Runtime capture allowed' : 'Static-first: do not run the project'}
        </button>
        <button className="primaryButton" type="button" onClick={onAnalyze}><WandSparkles size={19} />Step 2: review evidence</button>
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

function ProofStep({ analysis }) {
  return (
    <div className="proofLayout">
      <section className="plainCard proofIntro">
        <span className="eyebrow">Step 2 · evidence preview</span>
        <h2>Check the claims before export.</h2>
        <p>{analysis.repo.summary}</p>
        <div className="proofStats">
          <div><strong>{analysis.repo.score}%</strong><span>evidence score</span></div>
          <div><strong>{analysis.confidence.high}H / {analysis.confidence.medium}M</strong><span>confidence mix</span></div>
          <div><strong>{analysis.confidence.grounded}/{analysis.confidence.total}</strong><span>claims source-linked</span></div>
        </div>
      </section>
      <EvidenceList evidence={analysis.evidence} />
    </div>
  );
}

function ExportStep({ analysis }) {
  return (
    <div className="exportLayout">
      <section className="plainCard exportHero">
        <span className="eyebrow">Export kit</span>
        <h2>Write proposed assets locally first.</h2>
        <p>No overwrite, no surprise AI calls. RepoGlow writes drafts under <code>.repoglow/</code>, then you decide what to keep. The product shape is an npm CLI first, with this browser UI as the friendly preview/editor.</p>
        <div className="commandStack">
          <div className="commandBlock"><Terminal size={18} /><code>node scripts/repoglow-cli.mjs export {JSON.stringify(analysis.repo.path)} --package {analysis.repo.package.value} --no-run</code></div>
          <div className="commandBlock"><Film size={18} /><code>{analysis.remotion.renderCommand}</code></div>
        </div>
      </section>
      <section className="artifactGrid">{analysis.artifacts.map((item) => <ArtifactCard item={item} key={item.id} />)}</section>
      <section className="bridgeCard">
        <div>
          <span className="eyebrow">Codex bridge</span>
          <h3>Optional local agent pass</h3>
          <p>Dry-run only unless you add <code>--execute</code>.</p>
        </div>
        <CopyButton text={analysis.codex.run.cliCommand}>Copy Codex command</CopyButton>
      </section>
      <section className="bridgeCard remotionCard">
        <div>
          <span className="eyebrow">Remotion renderer</span>
          <h3>{analysis.remotion.compositionId}</h3>
          <p>{analysis.remotion.width}×{analysis.remotion.height}, {analysis.remotion.fps}fps, storyboard-driven.</p>
        </div>
        <CopyButton text={analysis.remotion.renderCommand}>Copy render command</CopyButton>
      </section>
    </div>
  );
}

function App() {
  const [repoPath, setRepoPath] = useState('/Users/ozansozuoz/programming-files/repoglow');
  const [outputPackage, setOutputPackage] = useState('overview');
  const [aiBackend, setAiBackend] = useState('codex');
  const [allowRuntime, setAllowRuntime] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [activeStep, setActiveStep] = useState('source');

  const analysis = useMemo(() => analyzeRepoGlowProject({ repoPath, outputPackage, aiBackend, allowRuntime, includedFiles: selectedFiles }), [repoPath, outputPackage, aiBackend, allowRuntime, selectedFiles]);

  function previewKit() {
    setActiveStep('proof');
    toast.success('Preview ready', { description: 'Next: review proof, then export proposed assets.' });
  }

  const stepIndex = analysis.steps.findIndex((step) => step.id === activeStep) + 1;

  return (
    <main className="appShell">
      <nav className="topNav">
        <div className="brandMark"><Sparkles size={19} />RepoGlow</div>
        <div className="navActions"><span><BadgeCheck size={15} />Local-first</span><span><Film size={15} />Remotion-ready</span></div>
      </nav>
      <header className="hero">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
          <span className="eyebrow">Whole-folder repo kits</span>
          <h1>Point RepoGlow at a folder. Get draft assets.</h1>
          <p>The repo folder is the product input. RepoGlow statically scans that folder, writes draft assets into .repoglow/, and only runs Codex if you explicitly add --execute.</p>
          <div className="heroButtons">
            <button className="primaryButton" type="button" onClick={() => setActiveStep('source')}><Search size={19} />Start at step 1</button>
            <button className="secondaryButton" type="button" onClick={previewKit}><Rocket size={19} />Go to evidence preview</button>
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
      {activeStep === 'source' && <SourceStep analysis={analysis} repoPath={repoPath} setRepoPath={setRepoPath} outputPackage={outputPackage} setOutputPackage={setOutputPackage} aiBackend={aiBackend} setAiBackend={setAiBackend} allowRuntime={allowRuntime} setAllowRuntime={setAllowRuntime} selectedFiles={selectedFiles} setSelectedFiles={setSelectedFiles} onAnalyze={previewKit} />}
      {activeStep === 'proof' && <ProofStep analysis={analysis} />}
      {activeStep === 'export' && <ExportStep analysis={analysis} />}
      <section className="honestyBar">
        {analysis.honesty.map((item) => <p key={item}><Check size={16} />{item}</p>)}
      </section>
      <Toaster richColors position="top-right" />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
