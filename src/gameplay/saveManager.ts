import type { MiiConfig } from '../player/miiSystem';
import { DEFAULT_OUTA_CONFIG } from '../player/miiSystem';
import type { ResourceId, TradeId } from '../core/craftingData';
import type { PlacedBuildingRecord, ToolInstance, TradeProgress } from './craftingSystem';
import type { SeasonId, WeatherId } from '../core/types';
import type { WorldId } from '../world/terrainMath';

export interface VoxelBlockRecord {
  id: string;
  blockId: string;
  gx: number;
  gy: number;
  gz: number;
  rotY: number;
}

export interface SaveSlotSummary {
  id: string;
  slotName: string;
  worldId?: WorldId;
  heroName: string;
  heroMode: 'outa' | 'mii';
  level: number;
  buildingsCount: number;
  blocksCount: number;
  discoveredCount: number;
  enemyTribes: number;
  updatedAt: number;
}

export interface FullGameSave {
  id: string;
  slotName: string;
  worldId?: WorldId;
  updatedAt: number;
  miiConfig: MiiConfig;
  playerPos: { x: number; z: number; yaw: number };
  world: {
    timeOfDay: number;
    season: SeasonId;
    weather: WeatherId;
    enemyTribes: number;
    teamColor?: string;
  };
  craft: {
    inventory: Partial<Record<ResourceId, number>>;
    trades: Partial<Record<TradeId, TradeProgress>>;
    activeSpecialty: TradeId;
    buildings: PlacedBuildingRecord[];
    blocks: VoxelBlockRecord[];
    tools: ToolInstance[];
    equippedToolUid: string | null;
    crates: Record<string, Partial<Record<ResourceId, number>>>;
    playerLevel: number;
    playerXp: number;
    hp: number;
  };
  exploration: {
    pois: string[];
    species: string[];
    fog?: string;
  };
}

const INDEX_KEY = 'le-voyage-douta-slots-index-v1';
const SLOT_PREFIX = 'le-voyage-douta-slot-';
const LEGACY_CRAFT_KEY = 'le-voyage-douta-craft-v2';
const LEGACY_EXPLORE_KEY = 'le-voyage-douta-discovered-v2';

export function listSaveSlots(): SaveSlotSummary[] {
  ensureLegacyMigrated();
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as SaveSlotSummary[];
    if (!Array.isArray(arr)) return [];
    return arr.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function loadSaveSlot(slotId: string): FullGameSave | null {
  try {
    const raw = localStorage.getItem(SLOT_PREFIX + slotId);
    if (!raw) return null;
    return JSON.parse(raw) as FullGameSave;
  } catch {
    return null;
  }
}

export function writeSaveSlot(save: FullGameSave): void {
  try {
    save.updatedAt = Date.now();
    localStorage.setItem(SLOT_PREFIX + save.id, JSON.stringify(save));
    const idx = listSaveSlotsRaw().filter((s) => s.id !== save.id);
    idx.push({
      id: save.id,
      slotName: save.slotName,
      worldId: save.worldId ?? 'outa',
      heroName: save.miiConfig?.name || 'Outa',
      heroMode: save.miiConfig?.mode || 'outa',
      level: save.craft.playerLevel || 1,
      buildingsCount: save.craft.buildings.length,
      blocksCount: save.craft.blocks?.length || 0,
      discoveredCount: save.exploration.pois.length,
      enemyTribes: save.world.enemyTribes,
      updatedAt: save.updatedAt,
    });
    localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    // Storage quota or disabled
  }
}

export function deleteSaveSlot(slotId: string): void {
  try {
    localStorage.removeItem(SLOT_PREFIX + slotId);
    const idx = listSaveSlotsRaw().filter((s) => s.id !== slotId);
    localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    // Ignore
  }
}

export function createSlotId(): string {
  return `slot_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999).toString(36)}`;
}

function listSaveSlotsRaw(): SaveSlotSummary[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    return raw ? (JSON.parse(raw) as SaveSlotSummary[]) : [];
  } catch {
    return [];
  }
}

function ensureLegacyMigrated(): void {
  try {
    if (localStorage.getItem(INDEX_KEY)) return;
    const oldCraftRaw = localStorage.getItem(LEGACY_CRAFT_KEY);
    const oldExpRaw = localStorage.getItem(LEGACY_EXPLORE_KEY);
    if (!oldCraftRaw) return;
    const craft = JSON.parse(oldCraftRaw);
    const exp = oldExpRaw ? JSON.parse(oldExpRaw) : { pois: ['spawn_clearing'], species: ['oak'] };
    const migrated: FullGameSave = {
      id: 'slot_main',
      slotName: 'Partie principale',
      updatedAt: Date.now(),
      miiConfig: { ...DEFAULT_OUTA_CONFIG },
      playerPos: { x: 0, z: 32, yaw: Math.PI },
      world: { timeOfDay: 9.6, season: 'spring', weather: 'clear', enemyTribes: 1 },
      craft: {
        inventory: craft.inventory || {},
        trades: craft.trades || {},
        activeSpecialty: craft.activeSpecialty || 'lumberjack',
        buildings: craft.buildings || [],
        blocks: [],
        tools: craft.tools || [],
        equippedToolUid: craft.equippedToolUid || null,
        crates: craft.crates || {},
        playerLevel: craft.playerLevel || 1,
        playerXp: craft.playerXp || 0,
        hp: craft.hp || 100,
      },
      exploration: {
        pois: Array.isArray(exp.pois) ? exp.pois : ['spawn_clearing'],
        species: Array.isArray(exp.species) ? exp.species : ['oak'],
      },
    };
    writeSaveSlot(migrated);
  } catch {
    // Ignore corrupt legacy data
  }
}

export function formatSaveDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
