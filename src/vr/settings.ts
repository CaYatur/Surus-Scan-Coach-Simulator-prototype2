import { storage } from '../core/storage';
import { currentVrDevice, isPhoneViewer } from './device';
import { qualityProfile, type QualityProfile } from '../core/settings';

export type SteerMode = 'stick' | 'grab';
export type VrPerf = 'phone' | 'quest' | 'balanced';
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
  /** Gaze-dwell menu selection when there are no XR controllers. */
  gaze: boolean;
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
  gaze: true,
};

const KEY = 'ssc-vr-settings-v1';

export function loadVrSettings(): VrSettings {
  const perf: VrPerf = isPhoneViewer(currentVrDevice()) ? 'phone' : DEFAULT_VR_SETTINGS.perf;
  return { ...DEFAULT_VR_SETTINGS, perf, ...storage.get<Partial<VrSettings>>(KEY, {}) };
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
  if (p === 'phone') {
    return {
      quality: { ...low, drawDistance: 150, trafficCount: 6, pedestrianCount: 3, mirrorResolution: 128, mirrorEveryNthFrame: 4, anisotropy: 1, rainDrops: 200 },
      framebufferScale: 0.7,
      foveation: 1,
      mirrorGap: 5,
      mirrorFar: 100,
      cockpitDrawMs: 300,
      fogFar: 280,
      detailFar: 90,
      singleHeadlight: true,
    };
  }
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

export const VR_PERF_LABEL: Record<VrPerf, string> = { phone: 'Telefon', quest: 'Quest 2', balanced: 'Dengeli' };

type Opt<K extends keyof VrSettings> = { [P in K]: { key: P; label: string; desc: string; options: [VrSettings[P], string][] } }[K];
const onOff: [boolean, string][] = [[false, 'Kapalı'], [true, 'Açık']];

/** The VR settings as offered outside the headset. Same values as the in-VR menu. */
export const VR_OPTIONS: Opt<keyof VrSettings>[] = [
  { key: 'perf', label: 'Performans profili', desc: 'Telefon en hafif profildir. Dengeli, güçlü cihazlar içindir.', options: [['phone', VR_PERF_LABEL.phone], ['quest', VR_PERF_LABEL.quest], ['balanced', VR_PERF_LABEL.balanced]] },
  { key: 'steerMode', label: 'Direksiyon kontrolü', desc: 'Direksiyonu tutma yalnızca VR kumandalarıyla çalışır; oyun kumandasında sol çubuk kullanılır.', options: [['stick', 'Sol çubuk'], ['grab', 'Direksiyonu tut']] },
  { key: 'wheelLockDeg', label: 'Tutulan direksiyon açısı', desc: '', options: [[90, '180°'], [150, '300°'], [270, '540°']] },
  { key: 'vignette', label: 'Konfor karartması', desc: 'Dönerken ve hızlanırken görüş kenarlarını karartır.', options: [[0, 'Kapalı'], [1, 'Hafif'], [2, 'Güçlü']] },
  { key: 'horizonLock', label: 'Ufuk kilidi', desc: 'Araç gövdesinin sallanmasını görüşe yansıtmaz.', options: onOff },
  { key: 'haptics', label: 'Titreşim', desc: '', options: onOff },
  { key: 'headSensitivity', label: 'Baş kontrolü hassasiyeti', desc: 'Ayna ve omuz kontrolü için gereken baş açısı.', options: [[0.85, 'Düşük'], [1, 'Normal'], [1.2, 'Yüksek']] },
  { key: 'hud', label: 'Kokpit göstergesi', desc: 'Hız, navigasyon ve görev panelleri.', options: onOff },
  { key: 'gaze', label: 'Bakarak seçme', desc: 'VR kumandası yokken menü öğesine bir süre bakınca seçilir.', options: onOff },
];
