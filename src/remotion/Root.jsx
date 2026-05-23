import React from 'react';
import { Composition } from 'remotion';
import { DEFAULT_STORYBOARD } from '../repoglow.js';
import { RepoGlowLaunch } from './RepoGlowLaunch.jsx';

export function RemotionRoot() {
  return (
    <Composition
      id="RepoGlowLaunch"
      component={RepoGlowLaunch}
      durationInFrames={DEFAULT_STORYBOARD.durationSeconds * 30}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ storyboard: DEFAULT_STORYBOARD }}
    />
  );
}
