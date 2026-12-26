import {
  RECIPE_MAP,
  RESOURCES,
  TRADES,
  TRADE_MAP,
  xpForNextLevel,
  type CraftRecipe,
  type ResourceId,
  type TradeId,
} from '../core/craftingData';

const SAVE_KEY = 'le-voyage-douta-craft-v1';

export interface TradeProgress {
  level: number;
  xp: number;
}

export interface PlacedBuildingRecord {
  uid: string;
  recipeId: string;
  x: number;
  z: number;
  rotY: number;
}

export interface HarvestEventResult {
  resource: ResourceId;
  qty: number;
  trade: TradeId;
  leveledUp: boolean;
  newLevel: number;
}

interface SavedCraftState {
  inventory: Partial<Record<ResourceId, number>>;
  trades: Record<TradeId, TradeProgress>;
  activeSpecialty: TradeId;
  buildings: PlacedBuildingRecord[];
}

export class CraftingSystem {
  public inventory: Record<ResourceId, number> = {
    wood: 6,
    stone: 4,
    plant: 4,
    berry: 2,
    mushroom: 1,
    crystal: 1,
    plank: 2,
    cut_stone: 0,
    rope: 0,
  };

  public trades: Record<TradeId, TradeProgress> = {
    lumberjack: { level: 1, xp: 0 },
    stonemason: { level: 1, xp: 0 },
    herbalist: { level: 1, xp: 0 },
    carpenter: { level: 1, xp: 0 },
    architect: { level: 1, xp: 0 },
  };

  public activeSpecialty: TradeId = 'lumberjack';
  public buildings: PlacedBuildingRecord[] = [];
  public speedBoostTimer = 0; // seconds remaining from Elixir du Voyageur

  constructor() {
    this.load();
  }

  public addResource(id: ResourceId, qty: number): void {
    this.inventory[id] = (this.inventory[id] || 0) + qty;
    this.save();
  }

  public getResourceCount(id: ResourceId): number {
    return this.inventory[id] || 0;
  }

  public setActiveSpecialty(t: TradeId): void {
    this.activeSpecialty = t;
    this.save();
  }

  public hasWorkbench(): boolean {
    return this.buildings.some((b) => b.recipeId === 'build_workbench');
  }

  public gainXp(trade: TradeId, baseXp: number): { leveledUp: boolean; newLevel: number } {
    const mult = (trade === this.activeSpecialty ? 2.0 : 1.0) * (this.hasWorkbench() && (trade === 'carpenter' || trade === 'architect') ? 1.25 : 1.0);
    const prog = this.trades[trade];
    prog.xp += Math.round(baseXp * mult);
    let leveledUp = false;
    while (prog.xp >= xpForNextLevel(prog.level)) {
      prog.xp -= xpForNextLevel(prog.level);
      prog.level += 1;
      leveledUp = true;
    }
    this.save();
    return { leveledUp, newLevel: prog.level };
  }

  public registerHarvest(resource: ResourceId, baseQty: number): HarvestEventResult {
    const trade: TradeId =
      resource === 'wood'
        ? 'lumberjack'
        : resource === 'stone' || resource === 'crystal'
          ? 'stonemason'
          : 'herbalist';
    const isSpec = this.activeSpecialty === trade;
    const bonus = isSpec && TRADE_MAP[trade].primaryResources.includes(resource) ? 1 : 0;
    const levelBonus = this.trades[trade].level >= 3 ? 1 : 0;
    const qty = baseQty + bonus + levelBonus;
    this.inventory[resource] = (this.inventory[resource] || 0) + qty;
    const baseXp = resource === 'crystal' ? 32 : 16;
    const { leveledUp, newLevel } = this.gainXp(trade, baseXp);
    return { resource, qty, trade, leveledUp, newLevel };
  }

  public canCraft(recipe: CraftRecipe): { ok: boolean; reason?: string } {
    const lvl = this.trades[recipe.trade].level;
    if (lvl < recipe.minLevel) {
      return { ok: false, reason: `${TRADE_MAP[recipe.trade].name} Nv.${recipe.minLevel}` };
    }
    for (const [k, need] of Object.entries(recipe.cost)) {
      const id = k as ResourceId;
      if ((this.inventory[id] || 0) < (need || 0)) {
        return { ok: false, reason: `Manque ${RESOURCES[id].shortName}` };
      }
    }
    return { ok: true };
  }

  public spendAndAward(recipe: CraftRecipe): { leveledUp: boolean; newLevel: number } {
    for (const [k, need] of Object.entries(recipe.cost)) {
      const id = k as ResourceId;
      this.inventory[id] = Math.max(0, (this.inventory[id] || 0) - (need || 0));
    }
    if (recipe.kind === 'material' && recipe.outputItem && recipe.outputQty) {
      const extra = recipe.trade === this.activeSpecialty ? 1 : 0;
      this.inventory[recipe.outputItem] = (this.inventory[recipe.outputItem] || 0) + recipe.outputQty + extra;
    } else if (recipe.kind === 'elixir') {
      this.speedBoostTimer = Math.max(this.speedBoostTimer, 60);
    }
    return this.gainXp(recipe.trade, recipe.xpGain);
  }

  public addPlacedBuilding(recipeId: string, x: number, z: number, rotY: number): PlacedBuildingRecord {
    const rec: PlacedBuildingRecord = {
      uid: `b_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      recipeId,
      x,
      z,
      rotY,
    };
    this.buildings.push(rec);
    this.save();
    return rec;
  }

  public removeBuilding(uid: string): PlacedBuildingRecord | null {
    const idx = this.buildings.findIndex((b) => b.uid === uid);
    if (idx < 0) return null;
    const [removed] = this.buildings.splice(idx, 1);
    const recipe = RECIPE_MAP[removed.recipeId];
    if (recipe) {
      // 100% friendly material refund when redesigning your village!
      for (const [k, amt] of Object.entries(recipe.cost)) {
        const id = k as ResourceId;
        this.inventory[id] = (this.inventory[id] || 0) + (amt || 0);
      }
    }
    this.save();
    return removed;
  }

  public update(dt: number): void {
    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }
  }

  private save(): void {
    try {
      const data: SavedCraftState = {
        inventory: this.inventory,
        trades: this.trades,
        activeSpecialty: this.activeSpecialty,
        buildings: this.buildings,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedCraftState>;
      if (parsed.inventory) {
        for (const k of Object.keys(this.inventory) as ResourceId[]) {
          if (typeof parsed.inventory[k] === 'number') this.inventory[k] = parsed.inventory[k]!;
        }
      }
      if (parsed.trades) {
        for (const t of TRADES) {
          const p = parsed.trades[t.id];
          if (p && typeof p.level === 'number' && typeof p.xp === 'number') {
            this.trades[t.id] = { level: Math.max(1, p.level), xp: Math.max(0, p.xp) };
          }
        }
      }
      if (parsed.activeSpecialty && TRADE_MAP[parsed.activeSpecialty]) {
        this.activeSpecialty = parsed.activeSpecialty;
      }
      if (Array.isArray(parsed.buildings)) {
        this.buildings = parsed.buildings.filter((b) => RECIPE_MAP[b.recipeId]);
      }
    } catch {
      // Ignore corrupt save
    }
  }
}
