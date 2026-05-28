import React from 'react';
import { Composition } from 'remotion';
import { DEFAULT_STORYBOARD } from '../repoglow.js';
import { RepoGlowLaunch } from './RepoGlowLaunch.jsx';

function storyboardDurationFrames(storyboard = DEFAULT_STORYBOARD, fps = 30) {
  const scenes = Array.isArray(storyboard.scenes) && storyboard.scenes.length
    ? storyboard.scenes
    : DEFAULT_STORYBOARD.scenes;
  const frames = scenes.reduce((total, scene, index) => {
    const fallbackSeconds = DEFAULT_STORYBOARD.scenes[index]?.seconds || 6;
    return total + Math.max(2 * fps, Math.round(Number(scene.seconds || fallbackSeconds) * fps));
  }, 0);
  return Math.max(1, frames || Math.round(DEFAULT_STORYBOARD.durationSeconds * fps));
}

export function RemotionRoot() {
  return (
    <Composition
      id="RepoGlowLaunch"
      component={RepoGlowLaunch}
      durationInFrames={storyboardDurationFrames(DEFAULT_STORYBOARD)}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ storyboard: DEFAULT_STORYBOARD }}
      calculateMetadata={({ props }) => ({
        durationInFrames: storyboardDurationFrames(props.storyboard ?? DEFAULT_STORYBOARD),
      })}
    />
  );
}
