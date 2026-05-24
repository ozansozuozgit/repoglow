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
  const outputDir = `${repo}/.repoglow`;
  const exportCommand = `node scripts/repoglow-cli.mjs export ${JSON.stringify(repo)} --package ${analysis.repo.package.value} --no-run`;
  const reviewReadme = `open ${shellQuote(`${outputDir}/README.proposed.md`)}`;
  const reviewLaunch = `open ${shellQuote(`${outputDir}/launch-copy.md`)}`;
  const codexDryRun = analysis.codex.run.cliCommand;
  const codexExecute = `${analysis.codex.run.cliCommand} --execute`;
  const renderStill = `bash ${shellQuote(`${outputDir}/remotion-render-command.txt`)}`;
  const openPoster = `open ${shellQuote(`${outputDir}/remotion-preview.png`)}`;
  const openSceneFrame = `open ${shellQuote(`${outputDir}/remotion-preview-scenes.png`)}`;
  const renderVideo = `cd /Users/ozansozuoz/programming-files/repoglow && PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx remotion render src/remotion/index.jsx RepoGlowLaunch ${shellQuote(`${outputDir}/repoglow-launch.mp4`)} --props=${shellQuote(`${outputDir}/remotion-props.json`)}`;
  const studio = `cd /Users/ozansozuoz/programming-files/repoglow && PATH=/opt/homebrew/bin:/usr/local/bin:$PATH npx remotion studio src/remotion/index.jsx --props=${shellQuote(`${outputDir}/remotion-props.json`)}`;

  return (
    <div className="exportLayout">
      <section className="plainCard exportHero">
        <span className="eyebrow">Step 3 · exact commands</span>
        <h2>Run it from terminal. Then open the files.</h2>
        <p>The browser explains the flow; the CLI writes the actual kit. Remotion lives in the RepoGlow repo, but it reads <code>remotion-props.json</code> from your target repo and writes previews back into <code>.repoglow/</code>.</p>
        <div className="howToGrid">
          <article><span>1</span><strong>Export local drafts</strong><p>Creates README, launch copy, evidence, storyboard, props, and the render command.</p></article>
          <article><span>2</span><strong>Review the copy</strong><p>Open the README and launch copy before running any agent rewrite.</p></article>
          <article><span>3</span><strong>Optional Codex</strong><p>Dry-run first. Only add <code>--execute</code> if the prompt looks right.</p></article>
          <article><span>4</span><strong>Render Remotion</strong><p>Run the generated shell command, then open the PNG previews.</p></article>
        </div>
      </section>

      <section className="plainCard commandGuide">
        <span className="eyebrow">Copy/paste flow</span>
        <CommandLine label="1 · export" command={exportCommand} />
        <CommandLine icon={FileText} label="2 · open README" command={reviewReadme} />
        <CommandLine icon={Rocket} label="3 · open launch copy" command={reviewLaunch} />
        <CommandLine label="4a · Codex dry-run" command={codexDryRun} />
        <CommandLine label="4b · Execute Codex after review" command={codexExecute} />
        <CommandLine icon={Film} label="5 · render Remotion still" command={renderStill} />
        <CommandLine icon={Film} label="6 · open poster frame" command={openPoster} />
        <CommandLine icon={Film} label="7 · open scene-card frame" command={openSceneFrame} />
      </section>

      <section className="plainCard remotionExplainer">
        <span className="eyebrow">Where is Remotion?</span>
        <h3>Renderer here, generated assets there.</h3>
        <p><strong>Renderer code:</strong> <code>/Users/ozansozuoz/programming-files/repoglow/src/remotion/</code></p>
        <p><strong>Your generated props:</strong> <code>{outputDir}/remotion-props.json</code></p>
        <p><strong>Your preview images:</strong> <code>{outputDir}/remotion-preview.png</code> and <code>{outputDir}/remotion-preview-scenes.png</code></p>
        <div className="commandStack">
          <CommandLine icon={Play} label="interactive studio" command={studio} />
          <CommandLine icon={Film} label="full MP4 render" command={renderVideo} />
        </div>
      </section>

      <section className="artifactGrid">{analysis.artifacts.map((item) => <ArtifactCard item={item} key={item.id} />)}</section>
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
