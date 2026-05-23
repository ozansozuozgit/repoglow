import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { DEFAULT_STORYBOARD } from '../repoglow.js';

const palette = {
  ink: '#182019',
  paper: '#fffdf8',
  cream: '#fff7e8',
  lime: '#dfff61',
  mint: '#c9ffe1',
  lavender: '#eee8ff',
  peach: '#ffe0d2',
  sky: '#dff5ff',
};

function clampInterpolate(frame, input, output) {
  return interpolate(frame, input, output, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
}

function SourceChip({ children, color = palette.paper }) {
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      border: `5px solid ${palette.ink}`,
      borderRadius: 999,
      padding: '14px 22px',
      background: color,
      boxShadow: `8px 8px 0 ${palette.ink}`,
      fontSize: 28,
      fontWeight: 950,
      color: palette.ink,
    }}>
      {children}
    </div>
  );
}

function SceneCard({ scene, index, active }) {
  const frame = useCurrentFrame();
  const local = frame - index * 18;
  const y = clampInterpolate(local, [0, 24], [70, 0]);
  const opacity = clampInterpolate(local, [0, 18], [0, active ? 1 : 0.35]);
  const colors = [palette.lime, palette.mint, palette.lavender, palette.peach];

  return (
    <div style={{
      opacity,
      transform: `translateY(${y}px) rotate(${active ? '-1deg' : '0deg'})`,
      border: `6px solid ${palette.ink}`,
      borderRadius: 34,
      background: colors[index % colors.length],
      padding: 30,
      boxShadow: active ? `14px 14px 0 ${palette.ink}` : `6px 6px 0 ${palette.ink}`,
      minHeight: 265,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, alignItems: 'center' }}>
        <span style={{
          width: 68,
          height: 68,
          border: `5px solid ${palette.ink}`,
          borderRadius: 22,
          background: palette.paper,
          display: 'grid',
          placeItems: 'center',
          fontSize: 31,
          fontWeight: 950,
        }}>{index + 1}</span>
        <strong style={{ fontSize: 25 }}>{scene.confidence}</strong>
      </div>
      <h2 style={{ margin: '24px 0 12px', fontSize: 46, lineHeight: 0.95, letterSpacing: '-0.055em' }}>{scene.title}</h2>
      <p style={{ margin: 0, fontSize: 27, lineHeight: 1.26 }}>{scene.visual}</p>
      <p style={{ margin: '18px 0 0', fontSize: 22, lineHeight: 1.3, opacity: 0.75 }}>Proof: {scene.proof}</p>
    </div>
  );
}

export function RepoGlowLaunch({ storyboard = DEFAULT_STORYBOARD }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const titleScale = spring({ frame, fps, from: 0.88, to: 1, config: { damping: 18, stiffness: 90 } });
  const titleOpacity = clampInterpolate(frame, [0, 18], [0, 1]);
  const sceneCursor = Math.min(storyboard.scenes.length - 1, Math.floor(Math.max(0, frame - 70) / 50));
  const progress = clampInterpolate(frame, [20, storyboard.durationSeconds * fps - 20], [8, 100]);

  return (
    <AbsoluteFill style={{
      background: `radial-gradient(circle at 12% 8%, ${palette.lime} 0, transparent 390px), linear-gradient(180deg, ${palette.cream}, #fff0cf)`,
      color: palette.ink,
      fontFamily: 'Avenir Next, Nunito, Arial Rounded MT Bold, system-ui, sans-serif',
      padding: 72,
      overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', inset: 36, border: `6px solid ${palette.ink}`, borderRadius: 46, pointerEvents: 'none' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <SourceChip color={palette.paper}>✦ RepoGlow</SourceChip>
        <SourceChip color={palette.sky}>local-first · no fake magic</SourceChip>
      </div>
      <Sequence from={0} durationInFrames={100} layout="none">
        <div style={{
          opacity: titleOpacity,
          transform: `scale(${titleScale})`,
          marginTop: 86,
          maxWidth: 1160,
        }}>
          <h1 style={{ margin: 0, fontSize: 150, lineHeight: 0.84, letterSpacing: '-0.08em' }}>{storyboard.title}</h1>
          <p style={{ margin: '34px 0 0', fontSize: 46, lineHeight: 1.18, maxWidth: 980 }}>{storyboard.subtitle}</p>
        </div>
      </Sequence>
      <Sequence from={78} durationInFrames={storyboard.durationSeconds * fps - 78} layout="none">
        <div style={{
          position: 'absolute',
          left: 72,
          right: 72,
          bottom: 118,
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 24,
        }}>
          {storyboard.scenes.map((scene, index) => <SceneCard scene={scene} index={index} active={sceneCursor === index} key={scene.id} />)}
        </div>
      </Sequence>
      <div style={{
        position: 'absolute',
        left: 72,
        right: 72,
        bottom: 58,
        height: 24,
        border: `5px solid ${palette.ink}`,
        borderRadius: 999,
        background: palette.paper,
        overflow: 'hidden',
      }}>
        <div style={{ width: `${progress}%`, height: '100%', background: `repeating-linear-gradient(45deg, ${palette.ink}, ${palette.ink} 10px, ${palette.lime} 10px, ${palette.lime} 20px)` }} />
      </div>
    </AbsoluteFill>
  );
}
