export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type WeatherId = 'clear' | 'breeze' | 'fog' | 'rain';
export type QualityId = 'eco_plus' | 'eco' | 'balanced' | 'ultra';
export type BiomeId = 'highland' | 'forest' | 'meadow' | 'bank' | 'desert' | 'beach' | 'ocean' | 'snow_mountain';
export type CameraPresetId = 'close' | 'balanced' | 'far' | 'cinematic' | 'first_person';

export interface TeamColorDef {
  id: string;
  name: string;
  hex: string;
  hexNum: number;
}

export const TEAM_COLORS: TeamColorDef[] = [
  { id: 'emerald', name: 'Émeraude', hex: '#28b88a', hexNum: 0x28b88a },
  { id: 'azure', name: 'Azur', hex: '#3c8ee8', hexNum: 0x3c8ee8 },
  { id: 'gold', name: 'Or', hex: '#e5a938', hexNum: 0xe5a938 },
  { id: 'coral', name: 'Corail', hex: '#eb5b66', hexNum: 0xeb5b66 },
  { id: 'violet', name: 'Violet', hex: '#945ee8', hexNum: 0x945ee8 },
  { id: 'cyan', name: 'Turquoise', hex: '#22c4c4', hexNum: 0x22c4c4 },
  { id: 'amber', name: 'Ambre', hex: '#eb7b2e', hexNum: 0xeb7b2e },
  { id: 'ruby', name: 'Rubis', hex: '#c93654', hexNum: 0xc93654 },
];

export interface CameraPresetConfig {
  label: string;
  shortLabel: string;
  dist: number;
  pitch: number;
  fov: number;
  lookY: number;
  shoulderX: number;
}

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPresetConfig> = {
  close: { label: 'Proche', shortLabel: 'Proche', dist: 4.2, pitch: 0.16, fov: 50, lookY: 1.56, shoulderX: 0.42 },
  balanced: { label: 'Équilibré', shortLabel: 'Normal', dist: 9.2, pitch: 0.25, fov: 58, lookY: 1.75, shoulderX: 0.0 },
  far: { label: 'Éloigné', shortLabel: 'Loin', dist: 19.5, pitch: 0.36, fov: 62, lookY: 2.05, shoulderX: 0.0 },
  cinematic: { label: 'Cinématique', shortLabel: 'Ciné', dist: 28.0, pitch: 0.21, fov: 46, lookY: 2.45, shoulderX: 0.0 },
  first_person: { label: '1re personne', shortLabel: '1re P.', dist: 0.0, pitch: 0.04, fov: 68, lookY: 1.62, shoulderX: 0.0 },
};

export interface WorldState {
  timeOfDay: number; // 0..24 hours
  autoTime: boolean;
  timeSpeed: number; // hours per real second (e.g. 24/720 = 12 min/day)
  season: SeasonId;
  seasonBlend: number; // 0..4 continuous (0=spring,1=summer,2=autumn,3=winter)
  autoSeason: boolean;
  weather: WeatherId;
  quality: QualityId;
  teamColor: string;
  cameraPreset: CameraPresetId;
  dofEnabled: boolean;
  dofStrength: number; // 0..1.5
  aoEnabled: boolean;
  godRaysEnabled: boolean;
  windStrength: number; // 0.15..1.5
  windAngle: number; // radians
  snowAmount: number; // 0..1 smooth winter snow cover
  wetness: number; // 0..1 from rain
  rainbowStrength: number; // 0..1 after rain
  photoMode: boolean;
  showFps: boolean;
  muted: boolean;
  // Mobile & tablet gameplay preferences
  touchSensitivity: number; // 0.5..2.0
  invertY: boolean;
  autoCameraFollow: boolean;
  leftHanded: boolean;
  hapticsEnabled: boolean;
  autoResolution: boolean;
}

export interface PointOfInterest {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  category: 'cascade' | 'forest' | 'water' | 'meadow' | 'vista' | 'ruin' | 'camp' | 'desert' | 'beach' | 'snow' | 'island';
}

export interface SpeciesEntry {
  id: string;
  name: string;
  icon: string;
  subtitle: string;
}

export interface QualityPreset {
  label: string;
  dprCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  dofEnabled: boolean;
  aoEnabled: boolean;
  bloomEnabled: boolean;
  godRaysEnabled: boolean;
  grassCount: number;
  flowerCount: number;
  particleScale: number;
  fogDensityMult: number;
  lodDistance: number;
  viewDistance: number;
  decorScale: number;
  treeScale: number;
}

export const QUALITY_PRESETS: Record<QualityId, QualityPreset> = {
  eco_plus: {
    label: 'Éco +',
    dprCap: 0.8,
    shadowMapSize: 256,
    shadowsEnabled: false,
    dofEnabled: false,
    aoEnabled: false,
    bloomEnabled: false,
    godRaysEnabled: false,
    grassCount: 650,
    flowerCount: 120,
    particleScale: 0.2,
    fogDensityMult: 1.55,
    lodDistance: 22,
    viewDistance: 155,
    decorScale: 0.04,
    treeScale: 0.25,
  },
  eco: {
    label: 'Éco',
    dprCap: 1.05,
    shadowMapSize: 512,
    shadowsEnabled: false,
    dofEnabled: false,
    aoEnabled: false,
    bloomEnabled: false,
    godRaysEnabled: false,
    grassCount: 2200,
    flowerCount: 420,
    particleScale: 0.45,
    fogDensityMult: 1.25,
    lodDistance: 52,
    viewDistance: 260,
    decorScale: 0.45,
    treeScale: 0.68,
  },
  balanced: {
    label: 'Moyenne',
    dprCap: 1.5,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    dofEnabled: true,
    aoEnabled: false,
    bloomEnabled: true,
    godRaysEnabled: true,
    grassCount: 8200,
    flowerCount: 1600,
    particleScale: 1.0,
    fogDensityMult: 1.0,
    lodDistance: 112,
    viewDistance: 480,
    decorScale: 1.0,
    treeScale: 1.0,
  },
  ultra: {
    label: 'Élevée',
    dprCap: 2.0,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    dofEnabled: true,
    aoEnabled: true,
    bloomEnabled: true,
    godRaysEnabled: true,
    grassCount: 14500,
    flowerCount: 2800,
    particleScale: 1.35,
    fogDensityMult: 0.96,
    lodDistance: 155,
    viewDistance: 600,
    decorScale: 1.0,
    treeScale: 1.0,
  },
};

export interface ColliderCircle {
  x: number;
  z: number;
  r: number;
}

export interface BridgeZone {
  x: number;
  z: number;
  rotY: number;
  halfLength: number; // span / 2
  halfWidth: number;
  baseY: number;
  archHeight: number;
}
