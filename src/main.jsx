import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion } from 'framer-motion';
import { Toaster, toast } from 'sonner';
import * as Select from '@radix-ui/react-select';
import {
  ArrowRight,
  BadgeCheck,
  Boxes,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  Code2,
  FileCode2,
  Film,
  Gauge,
  GitBranch,
  Globe2,
  Layers3,
  LockKeyhole,
  MonitorCheck,
  Play,
  Rocket,
  Route,
  SearchCode,
  ShieldCheck,
  Sparkles,
  Terminal,
  TriangleAlert,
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

const outputTabs = [
  { id: 'evidence', label: 'Evidence', icon: ShieldCheck, helper: 'claim ledger' },
  { id: 'architecture', label: 'Architecture', icon: Layers3, helper: 'system map' },
  { id: 'video', label: 'Video', icon: Film, helper: 'storyboard' },
  { id: 'launch', label: 'Launch', icon: Rocket, helper: 'asset kit' },
  { id: 'codex', label: 'Codex', icon: Terminal, helper: 'local bridge' },
];

function FieldSelect({ value, onValueChange, options, ariaLabel }) {
  return (
    <Select.Root value={value} onValueChange={onValueChange}>
      <Select.Trigger className="selectTrigger" aria-label={ariaLabel}>
        <Select.Value />
        <Select.Icon asChild>
          <ChevronDown size={16} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="selectContent" position="popper" sideOffset={8} align="start">
          <Select.Viewport className="selectViewport">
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

function StatusPill({ children, tone = 'neutral' }) {
  return <span className={`statusPill ${tone}`}>{children}</span>;
}

function CopyButton({ text, children, className = 'copyButton' }) {
  function copy() {
    navigator.clipboard?.writeText(text);
    toast.success('Copied to clipboard');
  }

  return (
    <button className={className} type="button" onClick={copy}>
      <ClipboardCopy size={16} /> {children}
    </button>
  );
}

function TrustMetric({ icon: Icon, label, value, detail, tone = 'neutral' }) {
  return (
    <motion.article className={`trustMetric ${tone}`} whileHover={{ y: -2 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
      <div className="trustIcon"><Icon size={18} /></div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <p>{detail}</p>
      </div>
    </motion.article>
  );
}

function EvidenceCard({ item }) {
  const level = confidenceClass(item.confidence);
  return (
    <motion.article className={`evidenceCard ${level}`} layout>
      <div className="evidenceTopline">
        <StatusPill tone={level}>{confidenceLabel(item.confidence)} confidence</StatusPill>
        <span>{Math.round(item.confidence * 100)}%</span>
      </div>
      <h3>{item.claim}</h3>
      <p>{item.detail}</p>
      <div className="sourceChip"><FileCode2 size={14} />{item.source}</div>
    </motion.article>
  );
}

function PipelineRail({ analysis, activeStage, onStageChange }) {
  return (
    <aside className="studioRail card">
      <div className="sectionTitle compact">
        <span><Route size={16} /> Generation path</span>
        <StatusPill tone="high">Guided</StatusPill>
      </div>
      <div className="pipelineSteps">
        {analysis.pipeline.map((step, index) => (
          <button
            className={`pipelineStep ${step.status} ${activeStage === step.id ? 'selected' : ''}`}
            key={step.id}
            type="button"
            onClick={() => onStageChange(step.id)}
          >
            <span>{String(index + 1).padStart(2, '0')}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.detail}</p>
              <small>{step.output}</small>
            </div>
          </button>
        ))}
      </div>
      <div className="fileDrawer">
        <div className="sectionTitle compact">
          <span><GitBranch size={16} /> Source signals</span>
        </div>
        {analysis.files.map((file) => (
          <div className="fileRow" key={file.path}>
            <Code2 size={16} />
            <div>
              <strong>{file.path}</strong>
              <span>{file.kind} · {file.signal}</span>
            </div>
            <StatusPill tone={confidenceClass(file.confidence)}>{Math.round(file.confidence * 100)}%</StatusPill>
          </div>
        ))}
      </div>
    </aside>
  );
}

function ArchitectureFlow({ items }) {
  return (
    <div className="architectureFlow">
      {items.map((item, index) => (
        <motion.article className="architectureNode" key={item.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
          <div className="nodeNumber">{String(index + 1).padStart(2, '0')}</div>
          <h3>{item.label}</h3>
          <p>{item.value}</p>
          <small>{item.evidence}</small>
        </motion.article>
      ))}
    </div>
  );
}

function VideoStoryboard({ scenes }) {
  return (
    <div className="storyboard">
      {scenes.map((scene, index) => (
        <motion.article className="sceneCard" key={scene.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.04 }}>
          <div className="sceneFrame">
            <Film size={20} />
            <span>{scene.duration}</span>
          </div>
          <div>
            <h3>{scene.title}</h3>
            <p>{scene.visual}</p>
            <small>Proof: {scene.proof}</small>
          </div>
        </motion.article>
      ))}
    </div>
  );
}

function CodexBridge({ codex }) {
  return (
    <div className="codexBridge">
      <div className="terminalCard">
        <div className="terminalChrome"><span /> <span /> <span /> <strong>Codex local bridge</strong></div>
        <code>{codex.run.cliCommand}</code>
        <CopyButton text={codex.run.cliCommand}>Copy CLI command</CopyButton>
      </div>
      <div className="bridgeGrid">
        <article>
          <h3>Connector contract</h3>
          {codex.contract.map((item) => <p key={item}><CheckCircle2 size={15} />{item}</p>)}
        </article>
        <article>
          <h3>Guardrails</h3>
          {codex.guardrails.map((item) => <p key={item}><ShieldCheck size={15} />{item}</p>)}
        </article>
      </div>
      <div className="promptBox">
        <div className="sectionTitle compact">
          <span><BrainCircuit size={16} /> Prompt sent to Codex</span>
          <CopyButton text={codex.run.prompt}>Copy prompt</CopyButton>
        </div>
        <pre>{codex.run.prompt}</pre>
      </div>
    </div>
  );
}

function OutputPanel({ activeTab, analysis }) {
  return (
    <section className="outputStage card">
      <div className="outputHeader">
        <div>
          <span className="eyebrow">Presentation outputs</span>
          <h2>Source-grounded assets, not generic AI gloss.</h2>
        </div>
        <StatusPill tone="medium">Preview data + CLI bridge</StatusPill>
      </div>
      <AnimatePresence mode="wait">
        {activeTab === 'evidence' && (
          <motion.div className="evidenceGrid" key="evidence" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            {analysis.evidence.map((item) => <EvidenceCard item={item} key={item.id} />)}
          </motion.div>
        )}
        {activeTab === 'architecture' && (
          <motion.div key="architecture" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <ArchitectureFlow items={analysis.architecture} />
          </motion.div>
        )}
        {activeTab === 'video' && (
          <motion.div key="video" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <VideoStoryboard scenes={analysis.scenes} />
          </motion.div>
        )}
        {activeTab === 'launch' && (
          <motion.div className="launchGrid" key="launch" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            {analysis.launchKit.map((item) => (
              <article className="launchCard" key={item.title}>
                <StatusPill tone={item.state.includes('Connected') ? 'high' : 'medium'}>{item.state}</StatusPill>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </motion.div>
        )}
        {activeTab === 'codex' && (
          <motion.div key="codex" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <CodexBridge codex={analysis.codex} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function OutputNav({ activeTab, onTabChange }) {
  return (
    <aside className="outputNav card" aria-label="RepoGlow output navigation">
      {outputTabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <button key={tab.id} className={activeTab === tab.id ? 'active' : ''} type="button" onClick={() => onTabChange(tab.id)}>
            <Icon size={18} />
            <span>{tab.label}</span>
            <small>{tab.helper}</small>
          </button>
        );
      })}
    </aside>
  );
}

function App() {
  const [repoPath, setRepoPath] = useState('/Users/ozansozuoz/programming-files/repoglow');
  const [outputPackage, setOutputPackage] = useState('overview');
  const [aiBackend, setAiBackend] = useState('codex');
  const [allowRuntime, setAllowRuntime] = useState(false);
  const [activeTab, setActiveTab] = useState('evidence');
  const [activeStage, setActiveStage] = useState('intake');
  const [isGenerating, setIsGenerating] = useState(false);

  const analysis = useMemo(
    () => analyzeRepoGlowProject({ repoPath, outputPackage, aiBackend, allowRuntime }),
    [repoPath, outputPackage, aiBackend, allowRuntime],
  );

  const activePackage = OUTPUT_PACKAGES.find((item) => item.value === outputPackage) ?? OUTPUT_PACKAGES[0];
  const activeBackend = AI_BACKENDS.find((item) => item.value === aiBackend) ?? AI_BACKENDS[0];

  function startGeneration() {
    setIsGenerating(true);
    setActiveTab(aiBackend === 'codex' ? 'codex' : 'evidence');
    toast.success('RepoGlow preview kit prepared', {
      description: aiBackend === 'codex' ? 'Codex bridge command is ready to copy/run locally.' : 'Evidence map and output surfaces are ready as deterministic prototype data.',
    });
    window.setTimeout(() => setIsGenerating(false), 850);
  }

  function copyBrief() {
    const brief = `RepoGlow brief\nRepo: ${analysis.repo.path}\nPackage: ${activePackage.label}\nBackend: ${activeBackend.label}\nMode: ${allowRuntime ? 'Try runtime capture' : 'Static-first'}\nCLI: ${analysis.codex.run.cliCommand}\nHonesty: browser preview is deterministic; local CLI bridge handles Codex dry-runs.`;
    navigator.clipboard?.writeText(brief);
    toast.success('Run brief copied');
  }

  return (
    <main className="appShell">
      <nav className="topNav" aria-label="RepoGlow navigation">
        <div className="brandMark"><Sparkles size={18} /> RepoGlow</div>
        <div className="navBadges">
          <StatusPill tone="high"><BadgeCheck size={14} /> Local-first</StatusPill>
          <StatusPill tone="medium"><Terminal size={14} /> Codex bridge</StatusPill>
          <StatusPill><MonitorCheck size={14} /> Previewable</StatusPill>
        </div>
      </nav>

      <section className="heroStage">
        <motion.div className="heroCopy card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
          <span className="eyebrow">Evidence-backed presentation studio</span>
          <h1>Turn a messy repo into a beautiful, honest launch kit.</h1>
          <p>
            RepoGlow maps source evidence, drafts architecture diagrams, prepares HyperFrames storyboards, and hands Codex a safe local prompt — without pretending the prototype already renders magic videos.
          </p>
          <div className="heroActions">
            <button className="primaryButton" type="button" onClick={startGeneration}>
              <WandSparkles size={18} /> {isGenerating ? 'Preparing kit…' : 'Prepare preview kit'}
            </button>
            <button className="secondaryButton" type="button" onClick={copyBrief}>
              <ClipboardCopy size={18} /> Copy run brief
            </button>
          </div>
        </motion.div>

        <motion.aside className="commandDeck card" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
          <div className="sectionTitle">
            <span><SearchCode size={16} /> Target repo</span>
            <StatusPill tone="high">{analysis.repo.status}</StatusPill>
          </div>
          <label className="repoInputRow">
            <SearchCode size={18} aria-hidden="true" />
            <input value={repoPath} onChange={(event) => setRepoPath(event.target.value)} aria-label="Repository path or GitHub URL" />
          </label>
          <div className="controlGrid">
            <label>
              Output package
              <FieldSelect value={outputPackage} onValueChange={setOutputPackage} options={OUTPUT_PACKAGES} ariaLabel="Output package" />
            </label>
            <label>
              AI backend
              <FieldSelect value={aiBackend} onValueChange={setAiBackend} options={AI_BACKENDS} ariaLabel="AI backend" />
            </label>
          </div>
          <button className={`runtimeToggle ${allowRuntime ? 'enabled' : ''}`} type="button" onClick={() => setAllowRuntime((value) => !value)}>
            {allowRuntime ? <Play size={16} /> : <LockKeyhole size={16} />}
            {allowRuntime ? 'Runtime capture allowed' : 'Static-first: do not run project'}
          </button>
          <div className="miniTerminal">
            <Terminal size={16} />
            <code>{analysis.codex.run.cliCommand}</code>
          </div>
        </motion.aside>
      </section>

      <section className="trustRail" aria-label="RepoGlow trust summary">
        <TrustMetric icon={Gauge} label="Evidence score" value={`${analysis.repo.score}%`} detail={`${analysis.confidence.grounded}/${analysis.confidence.total} claims source-linked`} tone="high" />
        <TrustMetric icon={ShieldCheck} label="Confidence mix" value={`${analysis.confidence.high}H / ${analysis.confidence.medium}M / ${analysis.confidence.low}U`} detail="Uncertainty stays visible" tone="medium" />
        <TrustMetric icon={BrainCircuit} label="Backend" value={activeBackend.label} detail={activeBackend.note} />
        <TrustMetric icon={Boxes} label="Package" value={activePackage.label} detail={activePackage.description} />
      </section>

      <section className="studioGrid">
        <PipelineRail analysis={analysis} activeStage={activeStage} onStageChange={setActiveStage} />
        <OutputPanel activeTab={activeTab} analysis={analysis} />
        <OutputNav activeTab={activeTab} onTabChange={setActiveTab} />
      </section>

      <section className="honestyGrid">
        <article className="card honestyCard">
          <div className="sectionTitle">
            <span><CheckCircle2 size={16} /> Honesty checks</span>
            <StatusPill tone="high">No fake magic</StatusPill>
          </div>
          <div className="honestyList">
            {analysis.honesty.map((item) => <p key={item}>{item}</p>)}
          </div>
        </article>
        <article className="card risksCard">
          <div className="sectionTitle">
            <span><TriangleAlert size={16} /> Useful next additions</span>
            <StatusPill tone="medium">Known gaps</StatusPill>
          </div>
          <div className="honestyList">
            {analysis.nextActions.map((item) => <p key={item}><ArrowRight size={15} />{item}</p>)}
          </div>
        </article>
      </section>
      <Toaster richColors position="top-right" />
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
