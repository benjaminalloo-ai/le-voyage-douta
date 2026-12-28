import { fbm2D, ridged2D, smoothstep, clamp, lerp } from '../core/noise';
import type { BiomeId, BridgeZone, PointOfInterest } from '../core/types';

export type WorldId = 'outa' | 'namaqualand';

export const ACTIVE_WORLD_ID: WorldId =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('world') === 'namaqualand'
    ? 'namaqualand'
    : 'outa';
export const IS_NAMAQUALAND = ACTIVE_WORLD_ID === 'namaqualand';

export const WORLD_SIZE = 1600;
export const WORLD_HALF = WORLD_SIZE / 2;
export const CHUNK_SIZE = 160;
export const CHUNKS_PER_SIDE = WORLD_SIZE / CHUNK_SIZE; // 10x10 = 100 chunks

// Water tiers across the valley, oasis & ocean
export const WATER_Y_UPPER = 26.0;
export const WATER_Y_MID = 11.5;
export const WATER_Y_LOW = 2.5;
export const WATER_Y_OASIS = IS_NAMAQUALAND ? 9.0 : 6.2;
export const WATER_Y_OCEAN = 0.0;

export interface IslandSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  height: number;
}

const OUTA_ISLANDS: IslandSpec[] = [
  { id: 'palm_island', name: 'Île aux Palmiers', x: 155, z: 520, radius: 72, height: 9.8 },
  { id: 'coral_island', name: 'Île du Corail', x: -525, z: 195, radius: 66, height: 8.4 },
  { id: 'treasure_island', name: 'Île du Trésor', x: -245, z: 555, radius: 82, height: 12.6 },
];

export const ISLANDS: IslandSpec[] = IS_NAMAQUALAND ? [] : OUTA_ISLANDS;

export const OASIS_CENTER = IS_NAMAQUALAND ? { x: 185, z: 42, radius: 38 } : { x: 445, z: 25, radius: 34 };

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

const OUTA_WATERFALLS: WaterfallSpec[] = [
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

export const WATERFALLS: WaterfallSpec[] = IS_NAMAQUALAND ? [] : OUTA_WATERFALLS;

// Two charming arched timber bridges crossing the mid & low rivers!
const OUTA_BRIDGES: BridgeZone[] = [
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

export const BRIDGES: BridgeZone[] = IS_NAMAQUALAND ? [] : OUTA_BRIDGES;

const NAMAQUALAND_POIS: PointOfInterest[] = [
  {
    id: 'spawn_clearing',
    name: 'Le Plateau de Namaqualand',
    subtitle: 'Koppies granitiques et tapis de fleurs printanières',
    x: 0,
    z: 32,
    radius: 18,
    category: 'desert',
  },
  {
    id: 'namaqua_monoliths',
    name: 'Les Monolithes du Drive',
    subtitle: 'Blocs granitiques issus de votre dossier Google Drive',
    x: -22,
    z: -16,
    radius: 20,
    category: 'ruin',
  },
  {
    id: 'gazania_valley',
    name: 'La Vallée des Gazanias',
    subtitle: 'Mer de fleurs orangées et jaunes balayées par la brise',
    x: -118,
    z: 62,
    radius: 28,
    category: 'meadow',
  },
  {
    id: 'quiver_ridge',
    name: 'La Crête des Kokerbooms',
    subtitle: 'Forêt d’arbres carquois sculptés par le soleil',
    x: 116,
    z: -54,
    radius: 26,
    category: 'vista',
  },
  {
    id: 'namaqua_oasis',
    name: 'Le Point d’Eau des Koppies',
    subtitle: 'Bassin minéral cristallin au pied des falaises rouges',
    x: 185,
    z: 42,
    radius: 30,
    category: 'water',
  },
  {
    id: 'red_canyon',
    name: 'Les Gorges Ocre',
    subtitle: 'Parois stratifiées et falaises de granite doré',
    x: -148,
    z: -136,
    radius: 26,
    category: 'desert',
  },
  {
    id: 'wildflower_meadow',
    name: 'Les Jardins d’Éternelles',
    subtitle: 'Prairies florales s’étendant vers l’horizon',
    x: 62,
    z: 145,
    radius: 28,
    category: 'meadow',
  },
  {
    id: 'koppie_belvedere',
    name: 'Le Belvédère du Plateau',
    subtitle: 'Vue panoramique sur toute la réserve de Namaqualand',
    x: 24,
    z: -218,
    radius: 26,
    category: 'vista',
  },
];

const OUTA_POIS: PointOfInterest[] = [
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
  {
    id: 'golden_dunes',
    name: 'Les Dunes Dorées',
    subtitle: 'Vaste désert de sable chaud parsemé de cactus et roches ocrées',
    x: 345,
    z: -45,
    radius: 36,
    category: 'desert',
  },
  {
    id: 'desert_oasis',
    name: 'L’Oasis du Mirage',
    subtitle: 'Écrin de palmiers-dattiers et d’eau fraîche au cœur des dunes',
    x: 445,
    z: 25,
    radius: 28,
    category: 'desert',
  },
  {
    id: 'snow_summit',
    name: 'Les Cimes Éternelles',
    subtitle: 'Hauts sommets enneigés peuplés de bouquetins et sapins blancs',
    x: -25,
    z: -435,
    radius: 42,
    category: 'snow',
  },
  {
    id: 'sunset_beach',
    name: 'La Plage de Corail',
    subtitle: 'Sable doré, coquillages et eaux turquoises face à l’océan',
    x: -95,
    z: 305,
    radius: 34,
    category: 'beach',
  },
  {
    id: 'palm_island',
    name: 'L’Île aux Palmiers',
    subtitle: 'Îlot tropical accessible par les hauts-fonds turquoise',
    x: 155,
    z: 520,
    radius: 38,
    category: 'island',
  },
  {
    id: 'coral_island',
    name: 'L’Île du Corail',
    subtitle: 'Rivage sauvage où rôdent les crabes corail',
    x: -525,
    z: 195,
    radius: 38,
    category: 'island',
  },
  {
    id: 'treasure_island',
    name: 'L’Île du Trésor',
    subtitle: 'Terre mystérieuse et surélevée au sud de l’océan',
    x: -245,
    z: 555,
    radius: 40,
    category: 'island',
  },
];

export const POINTS_OF_INTEREST: PointOfInterest[] = IS_NAMAQUALAND ? NAMAQUALAND_POIS : OUTA_POIS;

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
  if (IS_NAMAQUALAND) {
    const far = { dist: 9999, width: 10, depth: 0, waterY: WATER_Y_OASIS };
    return { upper: far, mid: far, low: far, lakeDist: 9999, closest: far, isInWater: () => false };
  }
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

/** Smooth biome blend weights (desertW, beachW, snowW, oceanW) so terrain shader needs ZERO extra texture taps on Eco+! */
export function getBiomeWeights(x: number, z: number): {
  desertW: number;
  beachW: number;
  snowW: number;
  oceanW: number;
} {
  if (IS_NAMAQUALAND) {
    const bloomA = 1.0 - smoothstep(32, 118, Math.hypot(x + 118, z - 62));
    const bloomB = 1.0 - smoothstep(28, 108, Math.hypot(x - 62, z - 145));
    const bloomC = (1.0 - smoothstep(18, 65, Math.hypot(x, z - 18))) * 0.48;
    const bloomPatch = clamp(Math.max(bloomA, bloomB, bloomC), 0, 0.72);
    const oasisD = Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z);
    const oasisShore = 1.0 - smoothstep(OASIS_CENTER.radius * 0.78, OASIS_CENTER.radius * 1.48, oasisD);
    const desertW = clamp(0.92 - bloomPatch * 0.72 - oasisShore * 0.35, 0.14, 0.96);
    return { desertW, beachW: oasisShore * 0.65, snowW: 0, oceanW: 0 };
  }
  // East: Desert dunes & oasis
  const desertEast = smoothstep(195, 295, x) * (1.0 - smoothstep(185, 285, z)) * smoothstep(-275, -175, z);
  // North: Snow Mountains
  const snowNorth = smoothstep(-215, -345, z);
  // South & West Ocean + Beaches
  const southOcean = smoothstep(235, 345, z);
  const westOcean = smoothstep(-255, -385, x) * smoothstep(-285, -180, z);
  const coastRaw = Math.max(southOcean, westOcean);

  // Island land mask lifts ocean back to golden beach & tropical hills
  let islandMask = 0;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.radius;
    islandMask = Math.max(islandMask, 1.0 - smoothstep(0.55, 1.08, d));
  }

  const h = getTerrainHeight(x, z);
  const oceanW = clamp(coastRaw * (1.0 - islandMask * 0.95) * (1.0 - smoothstep(-0.6, 1.4, h)), 0, 1);
  // Sandy beach rim on south/west coast AND island shorelines
  const onCoastBand = Math.max(coastRaw * (1.0 - smoothstep(2.2, 6.2, h)) * smoothstep(-2.8, 0.2, h), islandMask * (1.0 - smoothstep(2.6, 5.8, h)));
  const desertW = clamp(desertEast * (1.0 - snowNorth * 0.8), 0, 1);
  const snowElev = smoothstep(32.0, 56.0, h);
  const snowW = clamp(Math.max(snowNorth * smoothstep(18.0, 34.0, h), snowElev), 0, 1);
  const beachW = clamp(onCoastBand * (1.0 - desertW * 0.4) * (1.0 - snowW), 0, 1);

  return { desertW, beachW, snowW, oceanW };
}

/**
 * Pure deterministic world height (meters, Y-up).
 * Central 1024m valley core stays intact; surrounded by:
 *  - North (z < -265): Snow Mountains (peaks 50-92m)
 *  - East (x > 225): Golden Desert + Oasis pond at (445, 25)
 *  - South (z > 250) & West (x < -275): Beaches + Turquoise Ocean + 3 Tropical Islands!
 */
export function getTerrainHeight(x: number, z: number): number {
  if (IS_NAMAQUALAND) {
    const macro = fbm2D(x * 0.0038 + 21.3, z * 0.0038 - 9.1, 4, 811);
    const rolling = fbm2D(x * 0.011 + 4.4, z * 0.011 + 13.7, 3, 822);
    const koppieRidge = ridged2D(x * 0.0062 - 2.1, z * 0.0062 + 1.5, 4, 833);

    let h = 12.6 + (macro - 0.46) * 8.2 + (rolling - 0.5) * 3.4;
    const koppieDist = Math.hypot(x * 0.9, z - 25);
    const koppieMask = smoothstep(62, 240, koppieDist);
    h += koppieMask * Math.pow(Math.max(0, koppieRidge - 0.25), 1.45) * 24.0;

    // Flat scenic spawn clearing at (0, 32)
    const spawnFlat = 1.0 - smoothstep(18, 52, Math.hypot(x, z - 32));
    h = lerp(h, 12.2, spawnFlat * 0.88);

    // Wildflower bowls
    const v1 = 1.0 - smoothstep(26, 95, Math.hypot(x + 118, z - 62));
    h = lerp(h, 11.4 + (rolling - 0.5) * 2.2, v1 * 0.7);
    const v2 = 1.0 - smoothstep(24, 88, Math.hypot(x - 62, z - 145));
    h = lerp(h, 11.8 + (rolling - 0.5) * 2.4, v2 * 0.65);

    // Belvedere & Quiver ridge
    const belv = 1.0 - smoothstep(28, 120, Math.hypot(x - 24, z + 218));
    h = lerp(h, 24.5 + koppieRidge * 8.0, belv * 0.72);
    const qRidge = 1.0 - smoothstep(24, 98, Math.hypot(x - 116, z + 54));
    h = lerp(h, 17.5 + koppieRidge * 4.2, qRidge * 0.65);

    // Rock-pool oasis basin at (185, 42)
    const od = Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z);
    if (od < OASIS_CENTER.radius * 2.2) {
      const basin = smoothstep(OASIS_CENTER.radius * 0.58, OASIS_CENTER.radius * 1.95, od);
      const floor = WATER_Y_OASIS - 2.2 * (1.0 - smoothstep(0.0, OASIS_CENTER.radius * 0.92, od));
      h = lerp(floor, Math.max(WATER_Y_OASIS + 1.4, h), basin);
    }

    // Outer terracotta reserve rim
    const rim = smoothstep(560, 790, Math.max(Math.abs(x), Math.abs(z)));
    h += rim * (26.0 + koppieRidge * 34.0 + macro * 10.0);

    // Micro-undulation
    h += (fbm2D(x * 0.042, z * 0.042, 2, 844) - 0.5) * 0.36 * (1.0 - spawnFlat * 0.8);
    return h;
  }

  const macro = fbm2D(x * 0.0042 + 12.1, z * 0.0042 - 4.7, 4, 101);
  const hills = fbm2D(x * 0.011 - 3.2, z * 0.011 + 8.5, 4, 202);
  const ridge = ridged2D(x * 0.0065, z * 0.0065, 3, 303);

  const upperTier = 1.0 - smoothstep(-152, -133, z);
  const lowerTier = smoothstep(45, 165, -z * 0.55 + x * 0.85) * smoothstep(-35, 12, z);

  // Core central valley baseline
  let h = 13.8 + (macro - 0.45) * 8.5 + (hills - 0.5) * 4.2;
  h = lerp(h, 29.0 + (macro - 0.4) * 9.0 + ridge * 6.5, upperTier);

  const plainBlend = clamp(smoothstep(-32, 35, z) * 0.9 + lowerTier * 0.35, 0, 1);
  h = lerp(h, 5.2 + (macro - 0.45) * 5.0 + (hills - 0.5) * 2.2, plainBlend * (1.0 - upperTier));

  const flowerPlain = 1.0 - smoothstep(45, 130, Math.hypot(x + 135, z - 92));
  h = lerp(h, 7.6 + (hills - 0.5) * 3.8, flowerPlain * 0.72);

  const spawnFlat = 1.0 - smoothstep(14, 42, Math.hypot(x, z - 32));
  h = lerp(h, 13.4, spawnFlat * 0.85);

  const oakMound = 1.0 - smoothstep(12, 36, Math.hypot(x + 78, z + 28));
  h = lerp(h, 15.8, oakMound * 0.85);

  // Carve Upper Stream, Mid River, Low River & Meadow Lake (interior valley untouched!)
  const u = distToPolyline(x, z, UPPER_STREAM);
  const uBank = smoothstep(u.width * 0.58, u.width * 1.48, u.dist);
  const uBed = WATER_Y_UPPER - u.depth * (1.0 - smoothstep(0.0, u.width * 0.85, u.dist));
  if (u.dist < u.width * 1.7 && z < -140 && z > -278) {
    h = lerp(uBed, Math.max(h, WATER_Y_UPPER + 1.1), uBank);
  }

  const m = distToPolyline(x, z, MID_RIVER);
  const mBank = smoothstep(m.width * 0.55, m.width * 1.45, m.dist);
  const mBed = WATER_Y_MID - m.depth * (1.0 - smoothstep(0.0, m.width * 0.88, m.dist));
  if (m.dist < m.width * 1.65 && z > -136 && z < 8) {
    h = lerp(mBed, Math.max(h, WATER_Y_MID + 1.2), mBank);
  }

  const l = distToPolyline(x, z, LOW_RIVER);
  const lBank = smoothstep(l.width * 0.56, l.width * 1.42, l.dist);
  const lBed = WATER_Y_LOW - l.depth * (1.0 - smoothstep(0.0, l.width * 0.88, l.dist));
  if (l.dist < l.width * 1.6 && z > -14 && z < 285) {
    h = lerp(lBed, Math.max(h, WATER_Y_LOW + 1.0), lBank);
  }
  const lakeD = Math.hypot((x - 78) / 84, (z - 82) / 64);
  if (lakeD < 1.38) {
    const lb = smoothstep(0.72, 1.32, lakeD);
    const lakeBed = WATER_Y_LOW - 4.4 * (1.0 - smoothstep(0.0, 0.96, lakeD));
    h = lerp(lakeBed, Math.max(h, WATER_Y_LOW + 0.8), lb);
  }

  // Dramatic rocky lips behind waterfalls
  const wf1d = Math.hypot(x + 44, z + 141);
  if (wf1d < 22 && z < -134 && z > -149) {
    const lipFade = 1.0 - smoothstep(8, 22, wf1d);
    const t = smoothstep(-144, -135, z);
    h = lerp(h, lerp(WATER_Y_UPPER - 1.2, WATER_Y_MID - 2.6, t), lipFade * 0.92);
  }
  const wf2d = Math.hypot(x - 115, z + 11);
  if (wf2d < 20 && z > -20 && z < -2) {
    const lipFade = 1.0 - smoothstep(8, 20, wf2d);
    const t = smoothstep(-16, -5, z);
    h = lerp(h, lerp(WATER_Y_MID - 1.2, WATER_Y_LOW - 2.2, t), lipFade * 0.9);
  }

  // === V11 OUTER BIOMES (blended smoothly beyond the central valley!) ===
  // 1. East: Golden Desert Dunes + Oasis basin at (445, 25)
  const desertBlend = smoothstep(200, 300, x) * (1.0 - smoothstep(180, 290, z)) * smoothstep(-275, -180, z);
  if (desertBlend > 0.001) {
    const duneWave = Math.sin(x * 0.032 + Math.sin(z * 0.021) * 1.9) * 3.8 + Math.cos(z * 0.024 - x * 0.012) * 2.1;
    const desertH = 11.2 + duneWave + (macro - 0.45) * 7.5 + ridge * 4.5;
    h = lerp(h, desertH, desertBlend);
    const oasisD = Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z);
    if (oasisD < OASIS_CENTER.radius * 2.1) {
      const basin = smoothstep(OASIS_CENTER.radius * 0.55, OASIS_CENTER.radius * 1.95, oasisD);
      const oasisFloor = WATER_Y_OASIS - 2.4 * (1.0 - smoothstep(0.0, OASIS_CENTER.radius * 0.95, oasisD));
      h = lerp(oasisFloor, Math.max(WATER_Y_OASIS + 1.1, h), basin);
    }
  }

  // 2. North: Towering Snow-Capped Alpine Mountains (z < -250)
  const northBlend = smoothstep(-245, -420, z);
  if (northBlend > 0.001) {
    const mtnNoise = ridged2D(x * 0.0048 + 3.1, z * 0.0048 - 1.7, 4, 707);
    const mtnPeak = 36.0 + mtnNoise * 56.0 + (macro - 0.4) * 16.0;
    h = lerp(h, mtnPeak, northBlend);
  }

  // 3. South & West: Smooth Golden Beaches plunging into the Turquoise Ocean (y = 0)
  const southCoast = smoothstep(235, 360, z);
  const westCoast = smoothstep(-265, -405, x) * smoothstep(-285, -170, z);
  const coastBlend = Math.max(southCoast, westCoast);
  if (coastBlend > 0.001) {
    const seaBed = -4.8 + (hills - 0.5) * 2.8;
    h = lerp(h, seaBed, coastBlend);
    // Raise 3 walkable tropical islands out of the ocean!
    for (const isl of ISLANDS) {
      const d = Math.hypot(x - isl.x, z - isl.z);
      if (d < isl.radius * 1.45) {
        const dome = 1.0 - smoothstep(isl.radius * 0.20, isl.radius * 1.18, d);
        const islH = -3.6 + dome * (isl.height + 3.6) + (hills - 0.5) * 1.8 * dome;
        h = Math.max(h, islH);
      }
    }
  }

  // Natural boundary mountains on far North & East edges only (South & West remain open ocean horizon!)
  const rimEast = smoothstep(690, 795, x);
  const rimNorth = smoothstep(-690, -795, z);
  const edgeRim = Math.max(rimEast, rimNorth);
  h += edgeRim * (24 + ridge * 32 + macro * 12);

  // Fine terrain micro-undulation
  h += (fbm2D(x * 0.045, z * 0.045, 2, 404) - 0.5) * 0.45 * (1.0 - spawnFlat * 0.8);

  return h;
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
  if (IS_NAMAQUALAND) {
    if (Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z) < OASIS_CENTER.radius * 1.06) {
      return WATER_Y_OASIS;
    }
    return null;
  }
  const info = getRiverInfo(x, z);
  if (z < -140 && z > -278 && info.upper.dist < info.upper.width * 1.15) {
    return WATER_Y_UPPER;
  }
  if (z > -136 && z < 0 && info.mid.dist < info.mid.width * 1.15) {
    return WATER_Y_MID;
  }
  if ((z > -14 && z < 285 && info.low.dist < info.low.width * 1.15) || info.lakeDist < 62) {
    return WATER_Y_LOW;
  }
  // Desert Oasis pond
  if (Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z) < OASIS_CENTER.radius * 1.05) {
    return WATER_Y_OASIS;
  }
  // Open Ocean in South & West zones
  if (z > 272 || (x < -312 && z > -260)) {
    return WATER_Y_OCEAN;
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
  const { desertW, beachW, snowW } = getBiomeWeights(x, z);

  if (IS_NAMAQUALAND) {
    if (wY !== null && h < wY + 1.0) return 'bank';
    if (h > 24.0) return 'highland';
    if (desertW < 0.48) return 'meadow';
    return 'desert';
  }

  // Ocean & sandy coastal beaches
  if (wY === WATER_Y_OCEAN && h < WATER_Y_OCEAN - 0.15) return 'ocean';
  if (beachW > 0.35) return 'beach';
  if (snowW > 0.40 || h > 42.0) return 'snow_mountain';
  if (desertW > 0.42) return 'desert';

  if (wY !== null && h < wY + 1.15) return 'bank';
  if (h > 22.0) return 'highland';
  const flowerDist = Math.hypot(x + 135, z - 92);
  if (flowerDist < 125) return 'meadow';
  if (z > 40 && x < 20 && fbm2D(x * 0.008, z * 0.008, 2, 505) > 0.42) return 'meadow';
  return 'forest';
}

/** Generate a soft sandy path factor [0..1] winding between key POIs */
export function getPathFactor(x: number, z: number): number {
  if (IS_NAMAQUALAND) {
    const p1 = distToPolyline(x, z, [
      { x: 0, z: 32, width: 2.8, depth: 0, waterY: 0 },
      { x: -10, z: 8, width: 2.6, depth: 0, waterY: 0 },
      { x: -22, z: -16, width: 2.6, depth: 0, waterY: 0 },
      { x: -4, z: -85, width: 2.4, depth: 0, waterY: 0 },
      { x: 24, z: -218, width: 2.5, depth: 0, waterY: 0 },
    ]);
    const p2 = distToPolyline(x, z, [
      { x: 0, z: 32, width: 2.6, depth: 0, waterY: 0 },
      { x: -55, z: 42, width: 2.5, depth: 0, waterY: 0 },
      { x: -118, z: 62, width: 2.8, depth: 0, waterY: 0 },
    ]);
    const p3 = distToPolyline(x, z, [
      { x: 0, z: 32, width: 2.6, depth: 0, waterY: 0 },
      { x: 75, z: 30, width: 2.5, depth: 0, waterY: 0 },
      { x: 145, z: 42, width: 2.6, depth: 0, waterY: 0 },
    ]);
    const p4 = distToPolyline(x, z, [
      { x: 12, z: 12, width: 2.4, depth: 0, waterY: 0 },
      { x: 64, z: -18, width: 2.4, depth: 0, waterY: 0 },
      { x: 116, z: -54, width: 2.5, depth: 0, waterY: 0 },
    ]);
    return Math.max(
      1.0 - smoothstep(1.3, 3.6, p1.dist),
      1.0 - smoothstep(1.3, 3.4, p2.dist),
      1.0 - smoothstep(1.3, 3.4, p3.dist),
      1.0 - smoothstep(1.2, 3.2, p4.dist)
    );
  }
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
