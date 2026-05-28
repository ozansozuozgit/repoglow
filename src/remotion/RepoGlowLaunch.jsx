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

function splitText(text, max = 118) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function normalizedStoryboard(storyboard = DEFAULT_STORYBOARD) {
  const scenes = Array.isArray(storyboard.scenes) && storyboard.scenes.length
    ? storyboard.scenes
    : DEFAULT_STORYBOARD.scenes;
  return {
    ...DEFAULT_STORYBOARD,
    ...storyboard,
    scenes: scenes.map((scene, index) => ({
      id: scene.id || `scene-${index + 1}`,
      title: scene.title || DEFAULT_STORYBOARD.scenes[index]?.title || `Scene ${index + 1}`,
      seconds: Math.max(2, Number(scene.seconds || DEFAULT_STORYBOARD.scenes[index]?.seconds || 6)),
      visual: scene.visual || scene.proof || DEFAULT_STORYBOARD.scenes[index]?.visual || '',
      proof: scene.proof || 'Evidence stays in the generated evidence files.',
      confidence: scene.confidence || 'Medium',
    })),
  };
}

function sceneWindows(storyboard, fps) {
  let cursor = 0;
  return storyboard.scenes.map((scene) => {
    const duration = Math.max(1, Math.round(scene.seconds * fps));
    const window = { scene, from: cursor, to: cursor + duration, duration };
    cursor += duration;
    return window;
  });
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
      boxShadow: '0 8px 0 rgba(23, 26, 21, 0.13)',
    }}>
      {children}
    </div>
  );
}

function Header({ storyboard }) {
  return (
    <div style={{ position: 'absolute', top: 54, left: 64, right: 64, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <Badge color={palette.paper}>{splitText(storyboard.title ?? 'RepoGlow', 42)}</Badge>
      <Badge color="#e9f3db">human story first · evidence visible</Badge>
    </div>
  );
}

function EvidenceFooter({ scene }) {
  return (
    <div style={{
      position: 'absolute',
      left: 112,
      right: 112,
      bottom: 96,
      display: 'grid',
      gridTemplateColumns: '220px 1fr',
      gap: 18,
      alignItems: 'center',
      color: palette.ink,
    }}>
      <Badge color={scene.confidence === 'High' ? '#e9f3db' : '#f8ead5'}>{scene.confidence} confidence</Badge>
      <div style={{
        border: `2px solid rgba(23, 26, 21, 0.25)`,
        borderRadius: 24,
        padding: '18px 22px',
        background: 'rgba(255, 253, 247, 0.82)',
        fontSize: 24,
        color: palette.muted,
        fontWeight: 800,
      }}>
        Proof: {splitText(scene.proof, 150)}
      </div>
    </div>
  );
}

function StoryScene({ scene, storyboard, localFrame, index }) {
  const { fps } = useVideoConfig();
  const durationFrames = Math.max(1, Math.round(scene.seconds * fps));
  const opacity = ease(localFrame, [0, 18, Math.max(24, durationFrames - 16), durationFrames], [0, 1, 1, 0]);
  const y = ease(localFrame, [0, 30], [48, 0]);
  const scale = spring({ frame: localFrame, fps, from: 0.96, to: 1, config: { damping: 21, stiffness: 82 } });
  const isLoop = scene.id === 'loop' || /→/.test(scene.visual);
  const loopItems = String(scene.visual || '').split('→').map((item) => item.trim()).filter(Boolean).slice(0, 4);

  return (
    <div style={{ opacity, transform: `translateY(${y}px) scale(${scale})`, position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 112, top: 170, width: 1240 }}>
        <div style={{ fontSize: 30, fontWeight: 850, color: palette.olive, marginBottom: 24 }}>Scene {index + 1} · {scene.title}</div>
        {index === 0 ? (
          <h1 style={{ margin: 0, fontSize: 122, lineHeight: 0.9, letterSpacing: '-0.07em', maxWidth: 1100 }}>{splitText(storyboard.title, 70)}</h1>
        ) : (
          <h2 style={{ margin: 0, fontSize: 102, lineHeight: 0.92, letterSpacing: '-0.07em', maxWidth: 1180 }}>{splitText(scene.title, 85)}</h2>
        )}
        <p style={{ margin: '32px 0 0', fontSize: 40, lineHeight: 1.18, maxWidth: 1120, color: palette.muted }}>{splitText(scene.visual || storyboard.subtitle, 170)}</p>
      </div>
      {isLoop && loopItems.length >= 3 && (
        <div style={{ position: 'absolute', left: 112, right: 112, top: 600, display: 'grid', gridTemplateColumns: `repeat(${loopItems.length}, 1fr)`, gap: 18 }}>
          {loopItems.map((item, itemIndex) => {
            const lift = ease(localFrame - itemIndex * 8, [12, 42], [38, 0]);
            const itemOpacity = ease(localFrame - itemIndex * 8, [12, 38], [0, 1]);
            return (
              <div key={item} style={{
                opacity: itemOpacity,
                transform: `translateY(${lift}px)`,
                minHeight: 185,
                background: [palette.green, palette.warm, '#e8eff1', '#f5dfcc'][itemIndex % 4],
                border: `3px solid ${palette.ink}`,
                borderRadius: 32,
                padding: 26,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: palette.olive }}>0{itemIndex + 1}</div>
                <div style={{ fontSize: 30, fontWeight: 950, lineHeight: 1.08, letterSpacing: '-0.045em' }}>{splitText(item, 78)}</div>
              </div>
            );
          })}
        </div>
      )}
      {index === 1 && (
        <div style={{ position: 'absolute', right: 150, top: 235, width: 430, display: 'grid', gap: 18 }}>
          {(storyboard.demoActions || []).slice(0, 3).map((action, actionIndex) => {
            const row = ease(localFrame - actionIndex * 8, [20, 44], [36, 0]);
            const rowOpacity = ease(localFrame - actionIndex * 8, [20, 42], [0, 1]);
            return (
              <div key={action} style={{
                opacity: rowOpacity,
                transform: `translateX(${row}px)`,
                background: [palette.warm, '#eef3df', '#edf2f4'][actionIndex],
                border: `3px solid ${palette.ink}`,
                borderRadius: 28,
                padding: 22,
                fontSize: 28,
                fontWeight: 850,
                lineHeight: 1.12,
              }}>
                {actionIndex + 1}. {splitText(action, 58)}
              </div>
            );
          })}
        </div>
      )}
      <EvidenceFooter scene={scene} />
    </div>
  );
}

export function RepoGlowLaunch({ storyboard = DEFAULT_STORYBOARD }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const data = normalizedStoryboard(storyboard);
  const windows = sceneWindows(data, fps);
  const active = windows.find((window) => frame >= window.from && frame < window.to) ?? windows.at(-1);
  const progress = ease(frame, [0, Math.max(1, durationInFrames - 1)], [4, 100]);

  return (
    <AbsoluteFill style={{
      background: `radial-gradient(circle at 82% 18%, rgba(189, 223, 155, 0.62), transparent 310px), linear-gradient(135deg, ${palette.paper}, ${palette.wash})`,
      color: palette.ink,
      fontFamily: 'Avenir Next, ui-rounded, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', inset: 34, border: `3px solid rgba(23, 26, 21, 0.2)`, borderRadius: 46 }} />
      <Header storyboard={data} />
      {active && <StoryScene scene={active.scene} storyboard={data} localFrame={frame - active.from} index={windows.indexOf(active)} />}
      <div style={{ position: 'absolute', left: 64, right: 64, bottom: 54, height: 18, borderRadius: 999, background: 'rgba(23, 26, 21, 0.1)', overflow: 'hidden' }}>
        <div style={{ width: `${progress}%`, height: '100%', borderRadius: 999, background: palette.olive }} />
      </div>
    </AbsoluteFill>
  );
}
