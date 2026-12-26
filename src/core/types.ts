export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type WeatherId = 'clear' | 'breeze' | 'fog' | 'rain';
export type QualityId = 'eco' | 'balanced' | 'ultra';
export type BiomeId = 'highland' | 'forest' | 'meadow' | 'bank';

export interface WorldState {
  timeOfDay: number; // 0..24 hours
  autoTime: boolean;
  timeSpeed: number; // hours per real second (e.g. 24/720 = 12 min/day)
  season: SeasonId;
  seasonBlend: number; // 0..4 continuous (0=spring,1=summer,2=autumn,3=winter)
  autoSeason: boolean;
  weather: WeatherId;
  quality: QualityId;
  windStrength: number; // 0.15..1.5
  windAngle: number; // radians
  snowAmount: number; // 0..1 smooth winter snow cover
  wetness: number; // 0..1 from rain
  rainbowStrength: number; // 0..1 after rain
  photoMode: boolean;
  showFps: boolean;
  muted: boolean;
}

export interface PointOfInterest {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  category: 'cascade' | 'forest' | 'water' | 'meadow' | 'vista';
}

export interface QualityPreset {
  label: string;
  dprCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  grassCount: number;
  flowerCount: number;
  particleScale: number;
  fogDensityMult: number;
  lodDistance: number;
  viewDistance: number;
}

export const QUALITY_PRESETS: Record<QualityId, QualityPreset> = {
  eco: {
    label: 'Éco',
    dprCap: 1.25,
    shadowMapSize: 512,
    shadowsEnabled: false,
    grassCount: 2200,
    flowerCount: 550,
    particleScale: 0.55,
    fogDensityMult: 1.22,
    lodDistance: 72,
    viewDistance: 320,
  },
  balanced: {
    label: 'Équilibré',
    dprCap: 1.5,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    grassCount: 5200,
    flowerCount: 1200,
    particleScale: 1.0,
    fogDensityMult: 1.0,
    lodDistance: 105,
    viewDistance: 460,
  },
  ultra: {
    label: 'Ultra',
    dprCap: 2.0,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    grassCount: 9200,
    flowerCount: 2100,
    particleScale: 1.35,
    fogDensityMult: 0.85,
    lodDistance: 145,
    viewDistance: 560,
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
