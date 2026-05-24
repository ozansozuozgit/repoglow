import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { DEFAULT_STORYBOARD } from '../repoglow.js';

const palette = {
  ink: '#171a15',
  paper: '#fffdf7',
  warm: '#f8efe0',
  wash: '#efe7d7',
  green: '#bddf9b',
  olive: '#4f6b43',
  amber: '#f1c36d',
  clay: '#d78562',
  blue: '#a7c7d9',
  muted: '#62675f',
};

function ease(frame, input, output) {
  return interpolate(frame, input, output, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
}

function splitText(text, max = 108) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function Badge({ children, color = palette.paper }) {
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      border: `3px solid ${palette.ink}`,
      borderRadius: 999,
      padding: '12px 20px',
      background: color,
      fontSize: 24,
      fontWeight: 800,
      color: palette.ink,
      boxShadow: `0 8px 0 rgba(23, 26, 21, 0.13)`,
    }}>
      {children}
    </div>
  );
}

function Header({ storyboard }) {
  const tag = storyboard?.subtitle?.includes('morning briefing') ? 'calm morning brief · 3 actions' : 'human story first · evidence behind it';
  return (
    <div style={{ position: 'absolute', top: 54, left: 64, right: 64, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <Badge color={palette.paper}>{storyboard?.title ?? 'RepoGlow'}</Badge>
      <Badge color="#e9f3db">{tag}</Badge>
    </div>
  );
}

function ProblemScene({ storyboard }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const scene = storyboard.scenes?.[0] ?? {};
  const titleY = ease(frame, [0, 28], [50, 0]);
  const opacity = ease(frame, [0, 24], [0, 1]);
  const chips = ['review waiting', 'thread blocked', 'calendar squeezed', 'ticket stale', 'status unclear'];

  return (
    <div style={{ opacity, transform: `translateY(${titleY}px)`, position: 'absolute', left: 112, top: 156, width: 1120 }}>
      <div style={{ fontSize: 31, fontWeight: 850, color: palette.olive, marginBottom: 24 }}>The real opening scene</div>
      <h1 style={{ margin: 0, fontSize: 126, lineHeight: 0.9, letterSpacing: '-0.07em', maxWidth: 1060 }}>{storyboard.title}</h1>
      <p style={{ margin: '32px 0 0', fontSize: 42, lineHeight: 1.18, maxWidth: 1000, color: palette.muted }}>{splitText(scene.visual || storyboard.subtitle, 145)}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 48 }}>
        {chips.map((chip, index) => {
          const chipY = ease(frame - index * 5, [18, 42], [30, 0]);
          const chipOpacity = ease(frame - index * 5, [18, 38], [0, 1]);
          return <div key={chip} style={{ opacity: chipOpacity, transform: `translateY(${chipY}px)` }}><Badge color={[palette.warm, '#eef4dd', '#f7dfc9', '#e6edf1', '#f8ead5'][index]}>{chip}</Badge></div>;
        })}
      </div>
      <div style={{ marginTop: 54, fontSize: 28, color: palette.muted }}>Not a tech-stack tour. Not a wall of evidence. A product moment someone can feel.</div>
    </div>
  );
}

function MorningBrief({ storyboard }) {
  const frame = useCurrentFrame();
  const local = frame - 165;
  const opacity = ease(local, [0, 24], [0, 1]);
  const scale = spring({ frame: local, fps: 30, from: 0.94, to: 1, config: { damping: 20, stiffness: 85 } });
  const actions = storyboard.demoActions?.length ? storyboard.demoActions : [
    'Review the longest-waiting PR',
    'Answer the blocker thread',
    'Protect the next focus block',
  ];

  return (
    <div style={{ opacity, transform: `scale(${scale})`, position: 'absolute', left: 610, top: 148, width: 930 }}>
      <div style={{
        background: palette.paper,
        border: `4px solid ${palette.ink}`,
        borderRadius: 44,
        padding: 36,
        boxShadow: `0 28px 90px rgba(23, 26, 21, 0.16)`,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 26 }}>
          <div>
            <div style={{ fontSize: 24, color: palette.muted, fontWeight: 800 }}>Good morning</div>
            <div style={{ fontSize: 56, fontWeight: 950, letterSpacing: '-0.055em' }}>3 things need you</div>
          </div>
          <Badge color="#edf5de">30 sec</Badge>
        </div>
        <div style={{ display: 'grid', gap: 16 }}>
          {actions.slice(0, 3).map((action, index) => {
            const row = ease(local - index * 9, [20, 45], [40, 0]);
            const rowOpacity = ease(local - index * 9, [20, 42], [0, 1]);
            return (
              <div key={action} style={{
                opacity: rowOpacity,
                transform: `translateX(${row}px)`,
                display: 'grid',
                gridTemplateColumns: '62px 1fr auto',
                gap: 18,
                alignItems: 'center',
                background: [palette.warm, '#eef3df', '#edf2f4'][index],
                border: `3px solid ${palette.ink}`,
                borderRadius: 28,
                padding: 20,
              }}>
                <div style={{ width: 54, height: 54, borderRadius: 18, background: [palette.clay, palette.amber, palette.green][index], display: 'grid', placeItems: 'center', fontSize: 27, fontWeight: 950 }}>{index + 1}</div>
                <div style={{ fontSize: 30, fontWeight: 850, lineHeight: 1.12 }}>{splitText(action, 58)}</div>
                <div style={{ color: palette.olive, fontSize: 21, fontWeight: 850 }}>do first</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LoopScene({ storyboard }) {
  const frame = useCurrentFrame();
  const local = frame - 390;
  const opacity = ease(local, [0, 24], [0, 1]);
  const scene = storyboard.scenes?.[2] ?? {};
  const labels = String(scene.visual || 'Brief → Actions → Focus → Status').split('→').map((item) => item.trim()).filter(Boolean).slice(0, 4);
  const fallback = ['Brief', 'Actions', 'Focus', 'Status'];
  const items = labels.length >= 3 ? labels : fallback;

  return (
    <div style={{ opacity, position: 'absolute', left: 100, right: 100, top: 190 }}>
      <h2 style={{ margin: 0, fontSize: 92, letterSpacing: '-0.07em', lineHeight: 0.95 }}>One loop, not another dashboard</h2>
      <p style={{ margin: '22px 0 50px', fontSize: 34, color: palette.muted, maxWidth: 1120 }}>{splitText(storyboard.subtitle, 150)}</p>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length}, 1fr)`, gap: 18 }}>
        {items.map((item, index) => {
          const lift = ease(local - index * 8, [20, 52], [50, 0]);
          const itemOpacity = ease(local - index * 8, [20, 48], [0, 1]);
          return (
            <div key={item} style={{
              opacity: itemOpacity,
              transform: `translateY(${lift}px)`,
              minHeight: 220,
              background: [palette.green, palette.warm, '#e8eff1', '#f5dfcc'][index % 4],
              border: `3px solid ${palette.ink}`,
              borderRadius: 34,
              padding: 28,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}>
              <div style={{ fontSize: 23, fontWeight: 900, color: palette.olive }}>0{index + 1}</div>
              <div style={{ fontSize: 33, fontWeight: 950, lineHeight: 1.08, letterSpacing: '-0.045em' }}>{splitText(item, 78)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CtaScene({ storyboard }) {
  const frame = useCurrentFrame();
  const local = frame - 660;
  const opacity = ease(local, [0, 28], [0, 1]);
  const y = ease(local, [0, 32], [42, 0]);
  const cta = storyboard.cta || storyboard.scenes?.[3]?.title || 'Open the project with a clear next step.';

  return (
    <div style={{ opacity, transform: `translateY(${y}px)`, position: 'absolute', left: 130, top: 215, width: 1250 }}>
      <div style={{ fontSize: 32, color: palette.olive, fontWeight: 850, marginBottom: 24 }}>Better generated output should end with a next step</div>
      <h2 style={{ margin: 0, fontSize: 118, lineHeight: 0.9, letterSpacing: '-0.075em' }}>{cta}</h2>
      <p style={{ margin: '34px 0 0', fontSize: 38, color: palette.muted, maxWidth: 1040 }}>Open the morning brief. Do the three things that unblock the team. Walk into standup with the answer.</p>
    </div>
  );
}

export function RepoGlowLaunch({ storyboard = DEFAULT_STORYBOARD }) {
  const frame = useCurrentFrame();
  const progress = ease(frame, [0, 890], [4, 100]);

  return (
    <AbsoluteFill style={{
      background: `radial-gradient(circle at 82% 18%, rgba(189, 223, 155, 0.7), transparent 310px), linear-gradient(135deg, ${palette.paper}, ${palette.wash})`,
      color: palette.ink,
      fontFamily: 'Avenir Next, ui-rounded, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', inset: 34, border: `3px solid rgba(23, 26, 21, 0.2)`, borderRadius: 46 }} />
      <Header storyboard={storyboard} />
      {frame < 180 && <ProblemScene storyboard={storyboard} />}
      {frame >= 150 && frame < 430 && <MorningBrief storyboard={storyboard} />}
      {frame >= 375 && frame < 700 && <LoopScene storyboard={storyboard} />}
      {frame >= 650 && <CtaScene storyboard={storyboard} />}
      <div style={{ position: 'absolute', left: 64, right: 64, bottom: 54, height: 18, borderRadius: 999, background: 'rgba(23, 26, 21, 0.1)', overflow: 'hidden' }}>
        <div style={{ width: `${progress}%`, height: '100%', borderRadius: 999, background: palette.olive }} />
      </div>
    </AbsoluteFill>
  );
}
