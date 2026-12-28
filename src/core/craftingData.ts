export type ResourceId =
  | 'wood'
  | 'stone'
  | 'flint'
  | 'plant'
  | 'berry'
  | 'mushroom'
  | 'crystal'
  | 'meat'
  | 'fish'
  | 'leather'
  | 'wool'
  | 'plank'
  | 'cut_stone'
  | 'rope';

export type ToolId = 'tool_stick' | 'tool_spear' | 'tool_axe' | 'tool_pickaxe' | 'tool_rod' | 'tool_shield';
export type TradeId = 'lumberjack' | 'stonemason' | 'herbalist' | 'carpenter' | 'architect' | 'builder' | 'engineer';
export type VillagerRole = 'lumberjack' | 'stonemason' | 'herbalist' | 'fisher' | 'guard';

export interface ResourceDef {
  id: ResourceId;
  name: string;
  shortName: string;
  color: string;
  isRaw: boolean;
  healAmount?: number;
}

export const RESOURCES: Record<ResourceId, ResourceDef> = {
  wood: { id: 'wood', name: 'Bois', shortName: 'Bois', color: '#c98e53', isRaw: true },
  stone: { id: 'stone', name: 'Pierre', shortName: 'Pierre', color: '#aeb8be', isRaw: true },
  flint: { id: 'flint', name: 'Silex taillé', shortName: 'Silex', color: '#8394a1', isRaw: true },
  plant: { id: 'plant', name: 'Végétaux', shortName: 'Plantes', color: '#69c97a', isRaw: true },
  berry: { id: 'berry', name: 'Baies sauvages', shortName: 'Baies', color: '#f06277', isRaw: true, healAmount: 16 },
  mushroom: { id: 'mushroom', name: 'Chanterelles', shortName: 'Champi.', color: '#f4b942', isRaw: true, healAmount: 18 },
  crystal: { id: 'crystal', name: 'Cristal d’azur', shortName: 'Cristal', color: '#29c3ff', isRaw: true },
  meat: { id: 'meat', name: 'Viande fraîche', shortName: 'Viande', color: '#d85b4f', isRaw: true, healAmount: 38 },
  fish: { id: 'fish', name: 'Truite de rivière', shortName: 'Poisson', color: '#5bb8d9', isRaw: true, healAmount: 32 },
  leather: { id: 'leather', name: 'Cuir sauvage', shortName: 'Cuir', color: '#b37a4e', isRaw: true },
  wool: { id: 'wool', name: 'Laine douce', shortName: 'Laine', color: '#f0ece1', isRaw: true },
  plank: { id: 'plank', name: 'Planches taillées', shortName: 'Planches', color: '#dfb074', isRaw: false },
  cut_stone: { id: 'cut_stone', name: 'Pierre polie', shortName: 'P. polie', color: '#cbd6dc', isRaw: false },
  rope: { id: 'rope', name: 'Cordage végétal', shortName: 'Cordage', color: '#a8cf74', isRaw: false },
};

export const RAW_RESOURCE_ORDER: ResourceId[] = [
  'wood', 'stone', 'flint', 'plant', 'berry', 'mushroom', 'crystal', 'meat', 'fish', 'leather', 'wool',
];
export const REFINED_RESOURCE_ORDER: ResourceId[] = ['plank', 'cut_stone', 'rope'];

export interface ToolDef {
  id: ToolId;
  name: string;
  shortName: string;
  subtitle: string;
  maxDurability: number;
  damage: number;
  gatherBonusWood?: number;
  gatherBonusStone?: number;
  canFish?: boolean;
  damageReduction?: number; // e.g. 0.45 for shield
  modelKey?: string;
  cost: Partial<Record<ResourceId, number>>;
  trade: TradeId;
  minLevel: number;
}

export const TOOLS: ToolDef[] = [
  {
    id: 'tool_stick',
    name: 'Bâton en bois',
    shortName: 'Bâton',
    subtitle: 'Arme simple (12 dég. · durabilité 30)',
    maxDurability: 30,
    damage: 12,
    gatherBonusWood: 1,
    modelKey: 'tool_stick',
    cost: { wood: 2 },
    trade: 'lumberjack',
    minLevel: 1,
  },
  {
    id: 'tool_spear',
    name: 'Lance en silex',
    shortName: 'Lance',
    subtitle: 'Arme d’Outa (26 dég. · chasse & combat · dur. 45)',
    maxDurability: 45,
    damage: 26,
    modelKey: 'tool_spear',
    cost: { wood: 2, flint: 2, rope: 1 },
    trade: 'carpenter',
    minLevel: 1,
  },
  {
    id: 'tool_axe',
    name: 'Hache en pierre',
    shortName: 'Hache',
    subtitle: '+2 Bois par récolte (18 dég. · dur. 50)',
    maxDurability: 50,
    damage: 18,
    gatherBonusWood: 2,
    modelKey: 'tool_axe',
    cost: { wood: 2, stone: 2, rope: 1 },
    trade: 'lumberjack',
    minLevel: 1,
  },
  {
    id: 'tool_pickaxe',
    name: 'Pioche en silex',
    shortName: 'Pioche',
    subtitle: '+2 Pierre/Silex/Émeraude (16 dég. · dur. 50)',
    maxDurability: 50,
    damage: 16,
    gatherBonusStone: 2,
    modelKey: 'tool_pickaxe',
    cost: { wood: 2, flint: 2, stone: 1, rope: 1 },
    trade: 'stonemason',
    minLevel: 1,
  },
  {
    id: 'tool_rod',
    name: 'Canne à pêche',
    shortName: 'Canne',
    subtitle: 'Permet de pêcher dans les rivières & lac (dur. 35)',
    maxDurability: 35,
    damage: 6,
    canFish: true,
    modelKey: 'tool_rod',
    cost: { wood: 3, rope: 2 },
    trade: 'herbalist',
    minLevel: 1,
  },
  {
    id: 'tool_shield',
    name: 'Bouclier tribal',
    shortName: 'Bouclier',
    subtitle: 'Réduit de 45 % les dégâts reçus (dur. 40)',
    maxDurability: 40,
    damage: 4,
    damageReduction: 0.45,
    cost: { plank: 3, leather: 1, rope: 1 },
    trade: 'carpenter',
    minLevel: 1,
  },
];

export const TOOL_MAP: Record<ToolId, ToolDef> = TOOLS.reduce((acc, t) => {
  acc[t.id] = t;
  return acc;
}, {} as Record<ToolId, ToolDef>);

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
    bonusDesc: '+1 Pierre, Silex ou Émeraude récolté',
    primaryResources: ['stone', 'flint', 'crystal'],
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
    bonusDesc: '2× XP sur outils, caisses & cabanes',
    primaryResources: [],
  },
  {
    id: 'architect',
    name: 'Architecte',
    color: '#6ecfb9',
    bonusDesc: '2× XP sur maisons, gardes & édifices',
    primaryResources: [],
  },
  {
    id: 'builder',
    name: 'Bâtisseur',
    color: '#d99e57',
    bonusDesc: '2× XP sur blocs bois, pierre, brique & escaliers',
    primaryResources: [],
  },
  {
    id: 'engineer',
    name: 'Ingénieur',
    color: '#64c5eb',
    bonusDesc: '2× XP sur remparts, verre & torches lumineuses',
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
  spawnsRole?: VillagerRole;
  spawnsCount?: number;
  isStorageCrate?: boolean;
  buildDuration?: number;
  maxHp?: number;
  isTownCenter?: boolean;
  upgradeCost?: Partial<Record<ResourceId, number>>;
}

export const RECIPES: CraftRecipe[] = [
  // Refined materials & consumables
  {
    id: 'refine_plank',
    name: 'Planches taillées',
    subtitle: 'Transforme 2 bois en 2 planches',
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
    subtitle: 'Taille 2 pierres en blocs maçonnés',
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
    subtitle: 'Tresse 2 fibres en corde solide',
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
    subtitle: 'Vitesse +45 % pendant 60 s + soin léger',
    trade: 'herbalist',
    minLevel: 1,
    xpGain: 28,
    kind: 'elixir',
    cost: { berry: 2, mushroom: 1, plant: 1 },
  },
  // Storage & Utility
  {
    id: 'build_crate',
    name: 'Caisse de stockage',
    subtitle: 'Coffre interactif pour déposer & retirer vos objets',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 24,
    kind: 'placeable',
    cost: { plank: 3, rope: 1 },
    modelKey: 'craft_crate',
    colliderRadius: 0.65,
    scale: 1.0,
    yOffset: -0.04,
    isStorageCrate: true,
    buildDuration: 5,
    maxHp: 120,
  },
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
    buildDuration: 4,
    maxHp: 80,
  },
  {
    id: 'build_fence',
    name: 'Clôture en bois',
    subtitle: 'Délimite votre village ou fortifie l’entrée',
    trade: 'lumberjack',
    minLevel: 1,
    xpGain: 22,
    kind: 'placeable',
    cost: { wood: 2, plank: 2 },
    modelKey: 'craft_fence',
    colliderRadius: 1.15,
    scale: 1.0,
    yOffset: -0.06,
    buildDuration: 4,
    maxHp: 140,
  },
  {
    id: 'build_campfire',
    name: 'Feu de camp',
    subtitle: 'Cercle de pierre lumineux (+régénération PV proche)',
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
    buildDuration: 4,
    maxHp: 110,
  },
  {
    id: 'build_lantern',
    name: 'Lanterne sur pied',
    subtitle: 'Éclaire votre village et éloigne la pénombre',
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
    buildDuration: 5,
    maxHp: 90,
  },
  {
    id: 'build_workbench',
    name: 'Établi d’artisan',
    subtitle: '+25 % XP sur les constructions de la tribu',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 44,
    kind: 'placeable',
    cost: { plank: 4, wood: 2, stone: 2 },
    modelKey: 'craft_workbench',
    colliderRadius: 1.1,
    scale: 1.05,
    yOffset: -0.05,
    buildDuration: 6,
    maxHp: 160,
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
    buildDuration: 3,
    maxHp: 40,
  },
  // === V11 VILLAGE HQ (protect to survive, destroy enemies' Town Centers to win!) ===
  {
    id: 'build_town_center',
    name: 'Centre du Village',
    subtitle: 'Cœur à protéger contre les raids ! Débloque la victoire (Améliorable Nv.3)',
    trade: 'architect',
    minLevel: 1,
    xpGain: 150,
    kind: 'placeable',
    cost: { wood: 6, stone: 4, plank: 2 },
    modelKey: 'house_town_center',
    colliderRadius: 3.35,
    hasNightLight: true,
    lightY: 3.2,
    lightColor: 0xffd078,
    lightIntensity: 5.8,
    scale: 1.0,
    yOffset: -0.18,
    spawnsRole: 'guard',
    spawnsCount: 1,
    buildDuration: 18,
    maxHp: 600,
    isTownCenter: true,
    upgradeCost: { cut_stone: 5, plank: 5, wood: 4 },
  },
  // Artisan Village Buildings (V11 PBR Blender models — each faithful to its trade & upgradeable Nv.1→3!)
  {
    id: 'build_cabin',
    name: 'Cabane du Bûcheron',
    subtitle: 'Bûches, hache & scie · Recrute 1 Bûcheron (Améliorable Nv.3)',
    trade: 'carpenter',
    minLevel: 1,
    xpGain: 90,
    kind: 'placeable',
    cost: { wood: 5, plank: 4, stone: 3, rope: 1 },
    modelKey: 'house_lumber',
    colliderRadius: 2.75,
    hasNightLight: true,
    lightY: 2.4,
    lightColor: 0xffbe66,
    lightIntensity: 4.5,
    scale: 1.02,
    yOffset: -0.16,
    spawnsRole: 'lumberjack',
    spawnsCount: 1,
    buildDuration: 9,
    maxHp: 280,
    upgradeCost: { plank: 4, stone: 3, wood: 4 },
  },
  {
    id: 'build_stone_house',
    name: 'Atelier du Tailleur',
    subtitle: 'Grue, blocs & meule · Recrute 1 Tailleur (Améliorable Nv.3)',
    trade: 'architect',
    minLevel: 1,
    xpGain: 120,
    kind: 'placeable',
    cost: { cut_stone: 4, stone: 4, plank: 3 },
    modelKey: 'house_quarry',
    colliderRadius: 2.95,
    hasNightLight: true,
    lightY: 2.6,
    lightColor: 0xffc66e,
    lightIntensity: 4.8,
    scale: 1.02,
    yOffset: -0.18,
    spawnsRole: 'stonemason',
    spawnsCount: 1,
    buildDuration: 11,
    maxHp: 380,
    upgradeCost: { cut_stone: 4, plank: 3, flint: 2 },
  },
  {
    id: 'build_herb_hut',
    name: 'Herboristerie',
    subtitle: 'Séchoir, baies & fioles · Recrute 1 Herboriste (Améliorable Nv.3)',
    trade: 'herbalist',
    minLevel: 1,
    xpGain: 85,
    kind: 'placeable',
    cost: { plank: 4, plant: 4, berry: 2, rope: 2 },
    modelKey: 'house_herbalist',
    colliderRadius: 2.35,
    hasNightLight: true,
    lightY: 2.2,
    lightColor: 0xffcc70,
    lightIntensity: 3.8,
    scale: 1.02,
    yOffset: -0.12,
    spawnsRole: 'herbalist',
    spawnsCount: 1,
    buildDuration: 9,
    maxHp: 240,
    upgradeCost: { plank: 3, plant: 4, rope: 2 },
  },
  {
    id: 'build_fisher_hut',
    name: 'Cabane du Pêcheur',
    subtitle: 'Pilotis, filet & cannes · Recrute 1 Pêcheur (Améliorable Nv.3)',
    trade: 'herbalist',
    minLevel: 1,
    xpGain: 88,
    kind: 'placeable',
    cost: { plank: 5, wood: 3, rope: 3 },
    modelKey: 'house_fisher',
    colliderRadius: 2.55,
    hasNightLight: true,
    lightY: 2.2,
    lightColor: 0x8ae0ff,
    lightIntensity: 3.8,
    scale: 1.0,
    yOffset: -0.18,
    spawnsRole: 'fisher',
    spawnsCount: 1,
    buildDuration: 10,
    maxHp: 260,
    upgradeCost: { plank: 4, rope: 3, wood: 3 },
  },
  {
    id: 'build_guard_post',
    name: 'Tour de Garde',
    subtitle: 'Remparts, lances & brasier · Recrute 1 Guerrier (Améliorable Nv.3)',
    trade: 'architect',
    minLevel: 1,
    xpGain: 95,
    kind: 'placeable',
    cost: { wood: 4, stone: 4, flint: 2, rope: 2 },
    modelKey: 'house_guard',
    colliderRadius: 2.15,
    hasNightLight: true,
    lightY: 5.2,
    lightColor: 0xffb85c,
    lightIntensity: 4.6,
    scale: 0.96,
    yOffset: -0.14,
    spawnsRole: 'guard',
    spawnsCount: 1,
    buildDuration: 12,
    maxHp: 460,
    upgradeCost: { cut_stone: 4, wood: 4, flint: 2 },
  },
  {
    id: 'build_arch',
    name: 'Arche en Pierre',
    subtitle: 'Monument roman majestueux marquant votre tribu',
    trade: 'architect',
    minLevel: 2,
    xpGain: 110,
    kind: 'placeable',
    cost: { cut_stone: 6, plant: 4, crystal: 1 },
    modelKey: 'ancient_arch',
    colliderRadius: 0,
    scale: 0.95,
    yOffset: -0.2,
    buildDuration: 11,
    maxHp: 420,
    upgradeCost: { cut_stone: 4, crystal: 1 },
  },
  {
    id: 'build_villa',
    name: 'Villa d’Outa',
    subtitle: 'Grande maison-fort + 2 Gardes d’élite (Améliorable Nv.3)',
    trade: 'architect',
    minLevel: 2,
    xpGain: 210,
    kind: 'placeable',
    cost: { plank: 10, cut_stone: 8, rope: 4, leather: 2, crystal: 2 },
    modelKey: 'house_villa',
    colliderRadius: 3.7,
    hasNightLight: true,
    lightY: 3.4,
    lightColor: 0xffca72,
    lightIntensity: 6.2,
    scale: 1.0,
    yOffset: -0.26,
    spawnsRole: 'guard',
    spawnsCount: 2,
    buildDuration: 15,
    maxHp: 580,
    upgradeCost: { cut_stone: 6, plank: 6, crystal: 2 },
  },
];

export const RECIPE_MAP: Record<string, CraftRecipe> = RECIPES.reduce((acc, r) => {
  acc[r.id] = r;
  return acc;
}, {} as Record<string, CraftRecipe>);

export function xpForNextLevel(level: number): number {
  return 60 + (level - 1) * 55;
}
