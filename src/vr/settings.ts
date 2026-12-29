import { storage } from '../core/storage';
import { qualityProfile, type QualityProfile } from '../core/settings';

export type SteerMode = 'stick' | 'grab';
export type VrPerf = 'quest' | 'balanced';
export type VignetteLevel = 0 | 1 | 2;

export type VrSettings = {
  steerMode: SteerMode;
  /** Half lock-to-lock rotation of the grabbed wheel, in degrees. */
  wheelLockDeg: number;
  vignette: VignetteLevel;
  /** Keep the view level: ignore body pitch and roll. */
  horizonLock: boolean;
  haptics: boolean;
  perf: VrPerf;
  /** Head-check sensitivity: 1 = normal, higher = smaller head turns count. */
  headSensitivity: number;
  hud: boolean;
};

export const DEFAULT_VR_SETTINGS: VrSettings = {
  steerMode: 'stick',
  wheelLockDeg: 150,
  vignette: 1,
  horizonLock: true,
  haptics: true,
  perf: 'quest',
  headSensitivity: 1,
  hud: true,
};

const KEY = 'ssc-vr-settings-v1';

export function loadVrSettings(): VrSettings {
  return { ...DEFAULT_VR_SETTINGS, ...storage.get<Partial<VrSettings>>(KEY, {}) };
}

export function saveVrSettings(s: VrSettings) {
  storage.set(KEY, s);
}

export type VrPerfProfile = {
  quality: QualityProfile;
  /** XR framebuffer scale (applied when the session starts). */
  framebufferScale: number;
  foveation: number;
  /** At most one mirror is rendered every N frames. */
  mirrorGap: number;
  mirrorFar: number;
  cockpitDrawMs: number;
  fogFar: number;
  /** Distance beyond which small details (trees, props) are hidden. */
  detailFar: number;
  singleHeadlight: boolean;
};

/** Performance profiles for standalone headsets (Quest 2) and stronger devices. */
export function vrPerfProfile(p: VrPerf): VrPerfProfile {
  const low = qualityProfile('low');
  if (p === 'balanced') {
    return {
      quality: { ...low, drawDistance: 320, trafficCount: 18, pedestrianCount: 10, mirrorResolution: 256, mirrorEveryNthFrame: 1, anisotropy: 4, rainDrops: 900 },
      framebufferScale: 1,
      foveation: 0.6,
      mirrorGap: 1,
      mirrorFar: 200,
      cockpitDrawMs: 100,
      fogFar: 600,
      detailFar: 220,
      singleHeadlight: false,
    };
  }
  return {
    quality: { ...low, drawDistance: 200, trafficCount: 12, pedestrianCount: 6, mirrorResolution: 160, mirrorEveryNthFrame: 3, anisotropy: 2, rainDrops: 400 },
    framebufferScale: 0.85,
    foveation: 1,
    mirrorGap: 3,
    mirrorFar: 140,
    cockpitDrawMs: 200,
    fogFar: 380,
    detailFar: 130,
    singleHeadlight: true,
  };
}
