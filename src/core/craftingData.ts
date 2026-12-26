export type ResourceId =
  | 'wood'
  | 'stone'
  | 'plant'
  | 'berry'
  | 'mushroom'
  | 'crystal'
  | 'plank'
  | 'cut_stone'
  | 'rope';

export type TradeId = 'lumberjack' | 'stonemason' | 'herbalist' | 'carpenter' | 'architect';

export interface ResourceDef {
  id: ResourceId;
  name: string;
  shortName: string;
  color: string;
  isRaw: boolean;
}

export const RESOURCES: Record<ResourceId, ResourceDef> = {
  wood: { id: 'wood', name: 'Bois', shortName: 'Bois', color: '#c98e53', isRaw: true },
  stone: { id: 'stone', name: 'Pierre', shortName: 'Pierre', color: '#aeb8be', isRaw: true },
  plant: { id: 'plant', name: 'Végétaux', shortName: 'Plantes', color: '#69c97a', isRaw: true },
  berry: { id: 'berry', name: 'Baies sauvages', shortName: 'Baies', color: '#f06277', isRaw: true },
  mushroom: { id: 'mushroom', name: 'Chanterelles', shortName: 'Champi.', color: '#f4b942', isRaw: true },
  crystal: { id: 'crystal', name: 'Éclat d’émeraude', shortName: 'Émeraude', color: '#39e3b8', isRaw: true },
  plank: { id: 'plank', name: 'Planches taillées', shortName: 'Planches', color: '#dfb074', isRaw: false },
  cut_stone: { id: 'cut_stone', name: 'Pierre polie', shortName: 'P. polie', color: '#cbd6dc', isRaw: false },
  rope: { id: 'rope', name: 'Cordage végétal', shortName: 'Cordage', color: '#a8cf74', isRaw: false },
};

export const RAW_RESOURCE_ORDER: ResourceId[] = ['wood', 'stone', 'plant', 'berry', 'mushroom', 'crystal'];
export const REFINED_RESOURCE_ORDER: ResourceId[] = ['plank', 'cut_stone', 'rope'];

export interface TradeDef {
  id: TradeId;
  name: string;
  color: string;
  bonusDesc: string;
  primaryResources: ResourceId[];
}

export const TRADES: TradeDef[] = [
  {
    id: 'lumberjack',
    name: 'Bûcheron',
    color: '#d49555',
    bonusDesc: '+1 Bois récolté et planches raffinées',
    primaryResources: ['wood'],
  },
  {
    id: 'stonemason',
    name: 'Tailleur',
    color: '#9db3be',
    bonusDesc: '+1 Pierre ou Émeraude récoltée',
    primaryResources: ['stone', 'crystal'],
  },
  {
    id: 'herbalist',
    name: 'Herboriste',
    color: '#5ec985',
    bonusDesc: '+1 Végétaux, Baies ou Chanterelles',
    primaryResources: ['plant', 'berry', 'mushroom'],
  },
  {
    id: 'carpenter',
    name: 'Charpentier',
    color: '#e5a858',
    bonusDesc: '2× XP sur le mobilier & cabanes en bois',
    primaryResources: [],
  },
  {
    id: 'architect',
    name: 'Architecte',
    color: '#6ecfb9',
    bonusDesc: '2× XP sur les maisons & édifices d’art',
    primaryResources: [],
  },
];

export const TRADE_MAP: Record<TradeId, TradeDef> = TRADES.reduce((acc, t) => {
  acc[t.id] = t;
  return acc;
}, {} as Record<TradeId, TradeDef>);

export interface CraftRecipe {
  id: string;
  name: string;
  subtitle: string;
  trade: TradeId;
  minLevel: number;
  xpGain: number;
  kind: 'material' | 'elixir' | 'placeable';
  cost: Partial<Record<ResourceId, number>>;
  outputItem?: ResourceId;
  outputQty?: number;
  modelKey?: string;
  colliderRadius?: number;
  hasNightLight?: boolean;
  lightY?: number;
  lightColor?: number;
  lightIntensity?: number;
  scale?: number;
  yOffset?: number;
}

export const RECIPES: CraftRecipe[] = [
  // Refined materials & consumables
  {
    id: 'refine_plank',
    name: 'Planches taillées',
    subtitle: 'Transforme 2 bois en 2 planches prêtes à bâtir',
    trade: 'lumberjack',
    minLevel: 1,
    xpGain: 18,
    kind: 'material',
    cost: { wood: 2 },
    outputItem: 'plank',
    outputQty: 2,
  },
  {
    id: 'refine_stone',
    name: 'Pierre polie',
    subtitle: 'Taille 2 pierres brutes en blocs maçonnés',
    trade: 'stonemason',
    minLevel: 1,
    xpGain: 20,
    kind: 'material',
    cost: { stone: 2 },
    outputItem: 'cut_stone',
    outputQty: 2,
  },
  {
    id: 'refine_rope',
    name: 'Cordage végétal',
    subtitle: 'Tresse 2 fibres végétales en corde solide',
    trade: 'herbalist',
    minLevel: 1,
    xpGain: 18,
    kind: 'material',
    cost: { plant: 2 },
    outputItem: 'rope',
    outputQty: 2,
  },
  {
    id: 'elixir_swift',
    name: 'Élixir du Voyageur',
    subtitle: 'Vitesse +45 % pendant 60 s grâce aux baies et chanterelles',
    trade: 'herbalist',
    minLevel: 1,
    xpGain: 28,
    kind: 'elixir',
    cost: { berry: 2, mushroom: 1, plant: 1 },
  },
  // Placeable Furniture & Village Props
  {
    id: 'build_bench',
    name: 'Banc en rondin',
    subtitle: 'Halte paisible face aux rivières et cascades',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 26,
    kind: 'placeable',
    cost: { wood: 3, plant: 1 },
    modelKey: 'bench_log',
    colliderRadius: 0.9,
    scale: 1.08,
    yOffset: -0.05,
  },
  {
    id: 'build_fence',
    name: 'Clôture en bois',
    subtitle: 'Délimite votre jardin ou sentier forestier',
    trade: 'lumberjack',
    minLevel: 1,
    xpGain: 22,
    kind: 'placeable',
    cost: { wood: 2, plank: 2 },
    modelKey: 'craft_fence',
    colliderRadius: 1.15,
    scale: 1.0,
    yOffset: -0.06,
  },
  {
    id: 'build_crate',
    name: 'Caisse de réserve',
    subtitle: 'Rangement en planches assemblées',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 24,
    kind: 'placeable',
    cost: { plank: 3, rope: 1 },
    modelKey: 'craft_crate',
    colliderRadius: 0.65,
    scale: 1.0,
    yOffset: -0.04,
  },
  {
    id: 'build_campfire',
    name: 'Feu de camp',
    subtitle: 'Cercle de pierre chaleureux illuminant la nuit',
    trade: 'stonemason',
    minLevel: 1,
    xpGain: 34,
    kind: 'placeable',
    cost: { stone: 4, wood: 3 },
    modelKey: 'campfire_ring',
    colliderRadius: 0.95,
    hasNightLight: true,
    lightY: 0.95,
    lightColor: 0xff9b40,
    lightIntensity: 3.4,
    scale: 1.1,
    yOffset: -0.06,
  },
  {
    id: 'build_lantern',
    name: 'Lanterne sur pied',
    subtitle: 'Éclaire vos chemins et maisons au crépuscule',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 36,
    kind: 'placeable',
    cost: { plank: 2, crystal: 1, rope: 1 },
    modelKey: 'craft_lantern_post',
    colliderRadius: 0.35,
    hasNightLight: true,
    lightY: 2.35,
    lightColor: 0xffcf70,
    lightIntensity: 4.0,
    scale: 1.0,
    yOffset: -0.05,
  },
  {
    id: 'build_workbench',
    name: 'Établi d’artisan',
    subtitle: 'Cœur de votre village (+25 % XP sur les constructions)',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 44,
    kind: 'placeable',
    cost: { plank: 4, wood: 2, stone: 2 },
    modelKey: 'craft_workbench',
    colliderRadius: 1.1,
    scale: 1.05,
    yOffset: -0.05,
  },
  {
    id: 'build_flowers',
    name: 'Parterre de lavandes',
    subtitle: 'Embellit votre jardin d’une nappe mauve parfumée',
    trade: 'herbalist',
    minLevel: 1,
    xpGain: 24,
    kind: 'placeable',
    cost: { plant: 3, berry: 1 },
    modelKey: 'flower_patch_2',
    colliderRadius: 0,
    scale: 1.45,
    yOffset: -0.04,
  },
  {
    id: 'build_well',
    name: 'Puits en pierre',
    subtitle: 'Puits moussu couvert de tuiles rouges',
    trade: 'stonemason',
    minLevel: 2,
    xpGain: 58,
    kind: 'placeable',
    cost: { cut_stone: 5, plank: 2, rope: 2 },
    modelKey: 'craft_well',
    colliderRadius: 1.25,
    scale: 1.05,
    yOffset: -0.06,
  },
  // Cozy Houses & Landmarks!
  {
    id: 'build_cabin',
    name: 'Cabane de la Forêt',
    subtitle: 'Refuge en rondins avec porche, cheminée et fenêtres chaudes',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 90,
    kind: 'placeable',
    cost: { wood: 5, plank: 6, stone: 4, rope: 2 },
    modelKey: 'house_cabin',
    colliderRadius: 2.65,
    hasNightLight: true,
    lightY: 2.4,
    lightColor: 0xffbe66,
    lightIntensity: 4.5,
    scale: 1.05,
    yOffset: -0.22,
  },
  {
    id: 'build_stone_house',
    name: 'Maison en Pierre',
    subtitle: 'Demeure moussue à toit d’ardoise et fenêtres lumineuses',
    trade: 'architect',
    minLevel: 1,
    xpGain: 120,
    kind: 'placeable',
    cost: { cut_stone: 6, stone: 4, plank: 4, crystal: 1 },
    modelKey: 'house_stone',
    colliderRadius: 2.95,
    hasNightLight: true,
    lightY: 2.6,
    lightColor: 0xffc66e,
    lightIntensity: 4.8,
    scale: 1.05,
    yOffset: -0.24,
  },
  {
    id: 'build_arch',
    name: 'Arche en Pierre',
    subtitle: 'Monument roman majestueux pour marquer votre village',
    trade: 'architect',
    minLevel: 2,
    xpGain: 110,
    kind: 'placeable',
    cost: { cut_stone: 6, plant: 4, crystal: 1 },
    modelKey: 'ancient_arch',
    colliderRadius: 0,
    scale: 0.95,
    yOffset: -0.2,
  },
  {
    id: 'build_villa',
    name: 'Villa d’Outa',
    subtitle: 'Grande maison à étage avec porche, jardinières et vue vallée',
    trade: 'architect',
    minLevel: 2,
    xpGain: 210,
    kind: 'placeable',
    cost: { plank: 10, cut_stone: 8, rope: 4, plant: 4, crystal: 2 },
    modelKey: 'house_villa',
    colliderRadius: 3.7,
    hasNightLight: true,
    lightY: 3.4,
    lightColor: 0xffca72,
    lightIntensity: 6.2,
    scale: 1.0,
    yOffset: -0.26,
  },
];

export const RECIPE_MAP: Record<string, CraftRecipe> = RECIPES.reduce((acc, r) => {
  acc[r.id] = r;
  return acc;
}, {} as Record<string, CraftRecipe>);

export function xpForNextLevel(level: number): number {
  return 60 + (level - 1) * 55;
}
