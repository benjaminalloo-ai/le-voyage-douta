import { fbm2D, ridged2D, smoothstep, clamp, lerp } from '../core/noise';
import type { BiomeId, BridgeZone, PointOfInterest } from '../core/types';

export const WORLD_SIZE = 1024;
export const WORLD_HALF = WORLD_SIZE / 2;
export const CHUNK_SIZE = 128;
export const CHUNKS_PER_SIDE = WORLD_SIZE / CHUNK_SIZE; // 8x8 = 64 chunks

// Water tiers across the valley
export const WATER_Y_UPPER = 26.0;
export const WATER_Y_MID = 11.5;
export const WATER_Y_LOW = 2.5;

export interface RiverSegmentPoint {
  x: number;
  z: number;
  width: number;
  depth: number;
  waterY: number;
}

// 1. Upper alpine stream feeding the Grand Cascade
export const UPPER_STREAM: RiverSegmentPoint[] = [
  { x: -115, z: -265, width: 16, depth: 3.4, waterY: WATER_Y_UPPER },
  { x: -95, z: -225, width: 12, depth: 2.6, waterY: WATER_Y_UPPER },
  { x: -68, z: -182, width: 10.5, depth: 2.3, waterY: WATER_Y_UPPER },
  { x: -45, z: -145, width: 12, depth: 2.4, waterY: WATER_Y_UPPER },
];

// 2. Middle forest river + Emerald Plunge Pool -> Twin Cascade
export const MID_RIVER: RiverSegmentPoint[] = [
  { x: -40, z: -120, width: 22, depth: 4.0, waterY: WATER_Y_MID }, // Emerald plunge pool
  { x: -18, z: -96, width: 12.5, depth: 2.8, waterY: WATER_Y_MID },
  { x: 18, z: -84, width: 11.5, depth: 2.6, waterY: WATER_Y_MID },
  { x: 64, z: -64, width: 12.5, depth: 2.7, waterY: WATER_Y_MID },
  { x: 100, z: -36, width: 12.0, depth: 2.5, waterY: WATER_Y_MID },
  { x: 112, z: -16, width: 12.5, depth: 2.5, waterY: WATER_Y_MID },
];

// 3. Lower valley river flowing out of Crystal Meadow Lake
export const LOW_RIVER: RiverSegmentPoint[] = [
  { x: 124, z: 4, width: 22, depth: 3.8, waterY: WATER_Y_LOW }, // Cascade #2 plunge pool
  { x: 112, z: 36, width: 24, depth: 3.6, waterY: WATER_Y_LOW },
  { x: 82, z: 82, width: 58, depth: 4.8, waterY: WATER_Y_LOW }, // Meadow Lake center
  { x: 40, z: 128, width: 28, depth: 3.4, waterY: WATER_Y_LOW },
  { x: -12, z: 162, width: 15, depth: 2.6, waterY: WATER_Y_LOW },
  { x: -85, z: 205, width: 15.5, depth: 2.7, waterY: WATER_Y_LOW },
  { x: -175, z: 262, width: 17, depth: 2.8, waterY: WATER_Y_LOW },
  { x: -285, z: 345, width: 20, depth: 3.0, waterY: WATER_Y_LOW },
];

export interface WaterfallSpec {
  id: string;
  topX: number;
  topZ: number;
  topY: number;
  botX: number;
  botZ: number;
  botY: number;
  width: number;
}

export const WATERFALLS: WaterfallSpec[] = [
  {
    id: 'grand_cascade',
    topX: -45,
    topZ: -145,
    topY: WATER_Y_UPPER,
    botX: -41,
    botZ: -128,
    botY: WATER_Y_MID,
    width: 11.5,
  },
  {
    id: 'fern_cascade',
    topX: 112,
    topZ: -16,
    topY: WATER_Y_MID,
    botX: 122,
    botZ: -1,
    botY: WATER_Y_LOW,
    width: 10.5,
  },
];

// Two charming arched timber bridges crossing the mid & low rivers!
export const BRIDGES: BridgeZone[] = [
  {
    x: 18,
    z: -84,
    rotY: 0.28,
    halfLength: 10.6,
    halfWidth: 1.55,
    baseY: WATER_Y_MID + 1.08,
    archHeight: 1.05,
  },
  {
    x: -12,
    z: 162,
    rotY: -0.52,
    halfLength: 11.2,
    halfWidth: 1.55,
    baseY: WATER_Y_LOW + 1.05,
    archHeight: 1.1,
  },
];

export const POINTS_OF_INTEREST: PointOfInterest[] = [
  {
    id: 'spawn_clearing',
    name: 'La Clairière du Départ',
    subtitle: 'Là où s’éveille le voyage d’Outa',
    x: 0,
    z: 32,
    radius: 16,
    category: 'forest',
  },
  {
    id: 'grand_oak',
    name: 'Le Chêne Millénaire',
    subtitle: 'Le géant protecteur de la forêt ancienne',
    x: -78,
    z: -28,
    radius: 18,
    category: 'forest',
  },
  {
    id: 'moss_bridge',
    name: 'Le Pont de Mousse',
    subtitle: 'Passage suspendu au-dessus des eaux d’émeraude',
    x: 18,
    z: -70,
    radius: 15,
    category: 'water',
  },
  {
    id: 'emerald_pool',
    name: 'Le Bassin d’Émeraude',
    subtitle: 'Les eaux calmes nées de la montagne',
    x: -10,
    z: -98,
    radius: 18,
    category: 'water',
  },
  {
    id: 'grand_cascade',
    name: 'La Grande Cascade',
    subtitle: 'Chute de quatorze mètres dans une brume argentée',
    x: -16,
    z: -122,
    radius: 22,
    category: 'cascade',
  },
  {
    id: 'alpine_source',
    name: 'La Source Haute',
    subtitle: 'Le plateau secret d’où jaillit la rivière',
    x: -115,
    z: -242,
    radius: 20,
    category: 'vista',
  },
  {
    id: 'fern_cascade',
    name: 'La Cascade des Fougères',
    subtitle: 'Un rideau d’écume entre deux terrasses moussues',
    x: 102,
    z: 10,
    radius: 20,
    category: 'cascade',
  },
  {
    id: 'meadow_lake',
    name: 'Le Lac des Nénuphars',
    subtitle: 'Miroir tranquille reflétant le ciel changeant',
    x: -12,
    z: 86,
    radius: 22,
    category: 'water',
  },
  {
    id: 'flower_plain',
    name: 'La Plaine aux Fleurs',
    subtitle: 'Collines ondoyantes baignées de soleil et de vent',
    x: -135,
    z: 92,
    radius: 24,
    category: 'meadow',
  },
  {
    id: 'travelers_camp',
    name: 'Le Campement des Voyageurs',
    subtitle: 'Braise douce et rondins face à la clairière',
    x: 24,
    z: 18,
    radius: 14,
    category: 'camp',
  },
  {
    id: 'mossy_arch',
    name: 'L’Arche Moussue',
    subtitle: 'Vestige de pierre veillant sur le sentier des plaines',
    x: -64,
    z: 36,
    radius: 16,
    category: 'ruin',
  },
  {
    id: 'chanterelle_trail',
    name: 'Le Sentier des Chanterelles',
    subtitle: 'Sous-bois doré entre mousse, souches et chênes centenaires',
    x: -42,
    z: -48,
    radius: 16,
    category: 'forest',
  },
  {
    id: 'cascade_bench',
    name: 'Le Banc de la Cascade',
    subtitle: 'Refuge paisible face aux embruns de la Grande Cascade',
    x: -4,
    z: -124,
    radius: 14,
    category: 'vista',
  },
  {
    id: 'willow_grove',
    name: 'Le Bosquet des Saules',
    subtitle: 'Rideaux de feuilles caressant la rive du grand lac',
    x: 16,
    z: 108,
    radius: 18,
    category: 'water',
  },
  {
    id: 'lavender_meadow',
    name: 'La Prairie aux Lavandes',
    subtitle: 'Nappe mauve parfumée sous les érables dorés',
    x: -102,
    z: 128,
    radius: 22,
    category: 'meadow',
  },
  {
    id: 'cypress_ridge',
    name: 'La Crête des Cyprès',
    subtitle: 'Belvédère alpin dominant toute la vallée d’Outa',
    x: -158,
    z: -162,
    radius: 20,
    category: 'vista',
  },
  {
    id: 'sakura_garden',
    name: 'Le Jardin des Cerisiers',
    subtitle: 'Bosquet de sakuras roses surplombant le lac',
    x: -24,
    z: 96,
    radius: 22,
    category: 'meadow',
  },
  {
    id: 'bamboo_grove',
    name: 'Le Bosquet de Bambous',
    subtitle: 'Chaumes d’émeraude bruissant dans la brise',
    x: 58,
    z: -14,
    radius: 20,
    category: 'forest',
  },
  {
    id: 'anthurium_jungle',
    name: 'La Jungle d’Anthurium',
    subtitle: 'Sanctuaire tropical de Calathea et fougères géantes',
    x: 118,
    z: 22,
    radius: 20,
    category: 'forest',
  },
  {
    id: 'gazania_glade',
    name: 'La Clairière des Gazanias',
    subtitle: 'Tapis doré et orangé baigné de plein soleil',
    x: -146,
    z: 56,
    radius: 20,
    category: 'meadow',
  },
  {
    id: 'moss_sanctuary',
    name: 'Le Sanctuaire des Mousses',
    subtitle: 'Souches centenaires, rochers moussus et bois mort',
    x: -58,
    z: -8,
    radius: 18,
    category: 'ruin',
  },
  {
    id: 'deadwood_ridge',
    name: 'La Crête des Troncs Anciens',
    subtitle: 'Falaises stratifiées et troncs sculptés par le vent',
    x: 64,
    z: -126,
    radius: 22,
    category: 'vista',
  },
];

function distToPolyline(x: number, z: number, pts: RiverSegmentPoint[]) {
  let minD = 1e9;
  let width = 10;
  let depth = 2;
  let waterY = pts[0].waterY;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1) : 0;
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < minD) {
      minD = d;
      width = lerp(a.width, b.width, t);
      depth = lerp(a.depth, b.depth, t);
      waterY = lerp(a.waterY, b.waterY, t);
    }
  }
  return { dist: minD, width, depth, waterY };
}

export function getRiverInfo(x: number, z: number) {
  const u = distToPolyline(x, z, UPPER_STREAM);
  const m = distToPolyline(x, z, MID_RIVER);
  const l = distToPolyline(x, z, LOW_RIVER);
  // Meadow lake rounded basin blend
  const lakeD = Math.hypot((x - 78) / 86, (z - 82) / 68) * 58;
  let best = u;
  if (m.dist / m.width < best.dist / best.width) best = m;
  if (l.dist / l.width < best.dist / l.width) best = l;
  if (lakeD < 72 && lakeD / 58 < best.dist / best.width) {
    best = { dist: lakeD, width: 58, depth: 5.0, waterY: WATER_Y_LOW };
  }
  return {
    upper: u,
    mid: m,
    low: l,
    lakeDist: lakeD,
    closest: best,
    isInWater: (waterOffset = 0) => best.dist < best.width + waterOffset,
  };
}

/**
 * Pure deterministic world height (meters, Y-up).
 * Terraced organically from northern alpine cliffs -> middle forest valley -> southern sunlit meadow lake!
 */
export function getTerrainHeight(x: number, z: number): number {
  const macro = fbm2D(x * 0.0042 + 12.1, z * 0.0042 - 4.7, 4, 101);
  const hills = fbm2D(x * 0.011 - 3.2, z * 0.011 + 8.5, 4, 202);
  const ridge = ridged2D(x * 0.0065, z * 0.0065, 3, 303);

  // Base 3-tier gentle valley topography so both waterfalls drop naturally across cliffs!
  const upperTier = 1.0 - smoothstep(-152, -133, z); // highland north of z = -142
  const lowerTier = smoothstep(45, 165, -z * 0.55 + x * 0.85) * smoothstep(-35, 12, z); // meadow terrace east/south
  const southDrop = smoothstep(-24, 14, z);

  // Smooth baseline elevation before river carving
  let h = 13.8 + (macro - 0.45) * 8.5 + (hills - 0.5) * 4.2;

  // Lift north highland plateau around the upper stream & source pond
  h = lerp(h, 29.0 + (macro - 0.4) * 9.0 + ridge * 6.5, upperTier);

  // Lower south-east plain gently around the Meadow Lake so water rests comfortably at y=2.5
  const plainBlend = clamp(smoothstep(-32, 35, z) * 0.9 + lowerTier * 0.35, 0, 1);
  h = lerp(h, 5.2 + (macro - 0.45) * 5.0 + (hills - 0.5) * 2.2, plainBlend * (1.0 - upperTier));

  // Extra open rolling hills on the western Flower Plain
  const flowerPlain = 1.0 - smoothstep(45, 130, Math.hypot(x + 135, z - 92));
  h = lerp(h, 7.6 + (hills - 0.5) * 3.8, flowerPlain * 0.72);

  // Ensure clear sunlit spawn clearing near (0, 32) elevated gently above mid-river
  const spawnFlat = 1.0 - smoothstep(14, 42, Math.hypot(x, z - 32));
  h = lerp(h, 13.4, spawnFlat * 0.85);

  // Keep Grand Oak plateau slightly elevated and proud at (-78, -28)
  const oakMound = 1.0 - smoothstep(12, 36, Math.hypot(x + 78, z + 28));
  h = lerp(h, 15.8, oakMound * 0.85);

  // Carve Upper Stream & Source Pond (waterY = 26.0)
  const u = distToPolyline(x, z, UPPER_STREAM);
  const uBank = smoothstep(u.width * 0.58, u.width * 1.48, u.dist);
  const uBed = WATER_Y_UPPER - u.depth * (1.0 - smoothstep(0.0, u.width * 0.85, u.dist));
  if (u.dist < u.width * 1.7 && z < -140) {
    h = lerp(uBed, Math.max(h, WATER_Y_UPPER + 1.1), uBank);
  }

  // Carve Middle River & Emerald Plunge Pool (waterY = 11.5)
  const m = distToPolyline(x, z, MID_RIVER);
  const mBank = smoothstep(m.width * 0.55, m.width * 1.45, m.dist);
  const mBed = WATER_Y_MID - m.depth * (1.0 - smoothstep(0.0, m.width * 0.88, m.dist));
  if (m.dist < m.width * 1.65 && z > -136 && z < 8) {
    h = lerp(mBed, Math.max(h, WATER_Y_MID + 1.2), mBank);
  }

  // Carve Lower River & Crystal Meadow Lake (waterY = 2.5)
  const l = distToPolyline(x, z, LOW_RIVER);
  const lBank = smoothstep(l.width * 0.56, l.width * 1.42, l.dist);
  const lBed = WATER_Y_LOW - l.depth * (1.0 - smoothstep(0.0, l.width * 0.88, l.dist));
  if (l.dist < l.width * 1.6 && z > -14) {
    h = lerp(lBed, Math.max(h, WATER_Y_LOW + 1.0), lBank);
  }
  const lakeD = Math.hypot((x - 78) / 84, (z - 82) / 64);
  if (lakeD < 1.38) {
    const lb = smoothstep(0.72, 1.32, lakeD);
    const lakeBed = WATER_Y_LOW - 4.4 * (1.0 - smoothstep(0.0, 0.96, lakeD));
    h = lerp(lakeBed, Math.max(h, WATER_Y_LOW + 0.8), lb);
  }

  // Dramatic rocky lip behind both waterfalls so water plunges vertically
  const wf1d = Math.hypot(x + 44, z + 141);
  if (wf1d < 22 && z < -134 && z > -149) {
    const lipFade = 1.0 - smoothstep(8, 22, wf1d);
    const t = smoothstep(-144, -135, z);
    const target = lerp(WATER_Y_UPPER - 1.2, WATER_Y_MID - 2.6, t);
    h = lerp(h, target, lipFade * 0.92);
  }
  const wf2d = Math.hypot(x - 115, z + 11);
  if (wf2d < 20 && z > -20 && z < -2) {
    const lipFade = 1.0 - smoothstep(8, 20, wf2d);
    const t = smoothstep(-16, -5, z);
    const target = lerp(WATER_Y_MID - 1.2, WATER_Y_LOW - 2.2, t);
    h = lerp(h, target, lipFade * 0.9);
  }

  // Majestic encircling natural valley mountain ridges beyond r=390m
  const radial = Math.hypot(x, z);
  const rim = smoothstep(370, 505, radial);
  h += rim * (32 + ridge * 38 + macro * 14);

  // Subtle fine terrain undulation
  h += (fbm2D(x * 0.045, z * 0.045, 2, 404) - 0.5) * 0.45 * (1.0 - spawnFlat * 0.8);

  return h + southDrop * 0.0;
}

export function getTerrainNormal(x: number, z: number): [number, number, number] {
  const e = 0.75;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function getWaterSurfaceHeight(x: number, z: number): number | null {
  const info = getRiverInfo(x, z);
  if (z < -140 && info.upper.dist < info.upper.width * 1.15) {
    return WATER_Y_UPPER;
  }
  if (z > -136 && z < 0 && info.mid.dist < info.mid.width * 1.15) {
    return WATER_Y_MID;
  }
  if ((z > -14 && info.low.dist < info.low.width * 1.15) || info.lakeDist < 62) {
    return WATER_Y_LOW;
  }
  return null;
}

/** Include bridge decks so Outa walks smoothly over arched timber bridges! */
export function getWalkableHeight(x: number, z: number): { y: number; onBridge: boolean; waterDepth: number } {
  let y = getTerrainHeight(x, z);
  let onBridge = false;

  for (const b of BRIDGES) {
    const dx = x - b.x;
    const dz = z - b.z;
    const cos = Math.cos(-b.rotY);
    const sin = Math.sin(-b.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= b.halfWidth + 0.35 && Math.abs(lz) <= b.halfLength + 0.45) {
      const t = clamp((lz + b.halfLength) / (b.halfLength * 2), 0, 1);
      const bridgeY = b.baseY + Math.sin(t * Math.PI) * b.archHeight + 0.14;
      if (bridgeY > y - 0.5) {
        y = bridgeY;
        onBridge = true;
      }
    }
  }

  const waterY = getWaterSurfaceHeight(x, z);
  const waterDepth = !onBridge && waterY !== null ? Math.max(0, waterY - y) : 0;
  return { y, onBridge, waterDepth };
}

export function getBiome(x: number, z: number): BiomeId {
  const h = getTerrainHeight(x, z);
  const wY = getWaterSurfaceHeight(x, z);
  if (wY !== null && h < wY + 1.15) return 'bank';
  if (h > 22.0) return 'highland';
  // Open sunny plains in south-west and around the lake shore
  const flowerDist = Math.hypot(x + 135, z - 92);
  if (flowerDist < 125) return 'meadow';
  if (z > 40 && x < 20 && fbm2D(x * 0.008, z * 0.008, 2, 505) > 0.42) return 'meadow';
  return 'forest';
}

/** Generate a soft sandy path factor [0..1] winding between key POIs */
export function getPathFactor(x: number, z: number): number {
  const pathPts: RiverSegmentPoint[] = [
    { x: 0, z: 32, width: 2.8, depth: 0, waterY: 0 },
    { x: 8, z: -18, width: 2.6, depth: 0, waterY: 0 },
    { x: 18, z: -72, width: 2.6, depth: 0, waterY: 0 },
    { x: 18, z: -98, width: 2.4, depth: 0, waterY: 0 },
    { x: -16, z: -118, width: 2.5, depth: 0, waterY: 0 },
  ];
  const pathPts2: RiverSegmentPoint[] = [
    { x: 0, z: 32, width: 2.8, depth: 0, waterY: 0 },
    { x: -34, z: 38, width: 2.6, depth: 0, waterY: 0 },
    { x: -64, z: 36, width: 2.8, depth: 0, waterY: 0 },
    { x: -102, z: 68, width: 2.8, depth: 0, waterY: 0 },
    { x: -135, z: 92, width: 3.2, depth: 0, waterY: 0 },
  ];
  const pathPts3: RiverSegmentPoint[] = [
    { x: 0, z: 32, width: 2.4, depth: 0, waterY: 0 },
    { x: 24, z: 18, width: 2.5, depth: 0, waterY: 0 },
  ];
  const pathPts4: RiverSegmentPoint[] = [
    { x: 4, z: -2, width: 2.2, depth: 0, waterY: 0 },
    { x: -42, z: -48, width: 2.3, depth: 0, waterY: 0 },
    { x: -78, z: -28, width: 2.6, depth: 0, waterY: 0 },
  ];
  const pathPts5: RiverSegmentPoint[] = [
    { x: -102, z: 128, width: 2.5, depth: 0, waterY: 0 },
    { x: -135, z: 92, width: 2.6, depth: 0, waterY: 0 },
  ];
  const d1 = distToPolyline(x, z, pathPts);
  const d2 = distToPolyline(x, z, pathPts2);
  const d3 = distToPolyline(x, z, pathPts3);
  const d4 = distToPolyline(x, z, pathPts4);
  const d5 = distToPolyline(x, z, pathPts5);
  const f1 = 1.0 - smoothstep(1.4, 3.6, d1.dist);
  const f2 = 1.0 - smoothstep(1.4, 3.6, d2.dist);
  const f3 = 1.0 - smoothstep(1.2, 3.2, d3.dist);
  const f4 = 1.0 - smoothstep(1.2, 3.2, d4.dist);
  const f5 = 1.0 - smoothstep(1.4, 3.6, d5.dist);
  return Math.max(f1, f2, f3, f4, f5);
}
