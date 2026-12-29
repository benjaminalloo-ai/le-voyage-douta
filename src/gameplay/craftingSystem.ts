import {
  RECIPE_MAP,
  RESOURCES,
  TOOL_MAP,
  TRADES,
  TRADE_MAP,
  xpForNextLevel,
  type CraftRecipe,
  type ResourceId,
  type ToolDef,
  type ToolId,
  type TradeId,
} from '../core/craftingData';

const SAVE_KEY = 'le-voyage-douta-craft-v2';

export interface TradeProgress {
  level: number;
  xp: number;
}

export interface ToolInstance {
  uid: string;
  toolId: ToolId;
  durability: number;
  maxDurability: number;
}

export interface PlacedBuildingRecord {
  uid: string;
  recipeId: string;
  x: number;
  z: number;
  rotY: number;
  level?: number;
  buildProgress?: number;
  hp?: number;
  maxHp?: number;
}

export interface HarvestEventResult {
  resource: ResourceId;
  qty: number;
  trade: TradeId;
  leveledUp: boolean;
  newLevel: number;
  playerLeveledUp: boolean;
  toolBroke?: string;
}

interface SavedCraftState {
  inventory: Partial<Record<ResourceId, number>>;
  trades: Partial<Record<TradeId, TradeProgress>>;
  activeSpecialty: TradeId;
  buildings: PlacedBuildingRecord[];
  tools: ToolInstance[];
  equippedToolUid: string | null;
  crates: Record<string, Partial<Record<ResourceId, number>>>;
  playerLevel: number;
  playerXp: number;
  hp: number;
}

export class CraftingSystem {
  public inventory: Record<ResourceId, number> = {
    wood: 10,
    stone: 8,
    flint: 4,
    plant: 6,
    berry: 4,
    mushroom: 2,
    crystal: 1,
    meat: 1,
    fish: 0,
    leather: 1,
    wool: 0,
    plank: 4,
    beam: 2,
    cut_stone: 2,
    rope: 2,
  };

  public trades: Record<TradeId, TradeProgress> = {
    lumberjack: { level: 1, xp: 0 },
    stonemason: { level: 1, xp: 0 },
    herbalist: { level: 1, xp: 0 },
    carpenter: { level: 1, xp: 0 },
    architect: { level: 1, xp: 0 },
    builder: { level: 1, xp: 0 },
    engineer: { level: 1, xp: 0 },
  };

  public tools: ToolInstance[] = [];
  public equippedToolUid: string | null = null;
  public crates: Record<string, Partial<Record<ResourceId, number>>> = {};

  public playerLevel = 1;
  public playerXp = 0;
  public hp = 100;

  public activeSpecialty: TradeId = 'lumberjack';
  public buildings: PlacedBuildingRecord[] = [];
  public speedBoostTimer = 0;
  public onAutoSave: (() => void) | null = null;

  constructor() {
    this.load();
    // Ensure hero always starts with Flint Spear & Wooden Stick if brand new save!
    if (this.tools.length === 0) {
      const spear = this.createToolInstance('tool_spear');
      this.tools.push(spear);
      this.tools.push(this.createToolInstance('tool_stick'));
      this.equippedToolUid = spear.uid;
      this.save();
    }
  }

  public get maxHp(): number {
    return 100 + (this.playerLevel - 1) * 20;
  }

  public playerXpNeeded(): number {
    return 80 + (this.playerLevel - 1) * 45;
  }

  private createToolInstance(toolId: ToolId): ToolInstance {
    const def = TOOL_MAP[toolId];
    return {
      uid: `t_${Date.now()}_${Math.floor(Math.random() * 99999)}`,
      toolId,
      durability: def.maxDurability,
      maxDurability: def.maxDurability,
    };
  }

  public getEquippedTool(): { inst: ToolInstance; def: ToolDef } | null {
    if (!this.equippedToolUid) return null;
    const inst = this.tools.find((t) => t.uid === this.equippedToolUid);
    if (!inst) return null;
    return { inst, def: TOOL_MAP[inst.toolId] };
  }

  public equipTool(uid: string | null): void {
    this.equippedToolUid = uid;
    this.save();
  }

  public cycleTool(): ToolInstance | null {
    if (this.tools.length === 0) {
      this.equippedToolUid = null;
      return null;
    }
    const idx = this.tools.findIndex((t) => t.uid === this.equippedToolUid);
    const next = this.tools[(idx + 1) % this.tools.length];
    this.equippedToolUid = next.uid;
    this.save();
    return next;
  }

  public useEquippedTool(wear = 1): { brokeName?: string } {
    const eq = this.getEquippedTool();
    if (!eq) return {};
    eq.inst.durability = Math.max(0, eq.inst.durability - wear);
    if (eq.inst.durability <= 0) {
      const name = eq.def.name;
      this.tools = this.tools.filter((t) => t.uid !== eq.inst.uid);
      this.equippedToolUid = this.tools[0]?.uid ?? null;
      this.save();
      return { brokeName: name };
    }
    this.save();
    return {};
  }

  public getDamageReduction(): number {
    const shield = this.tools.find((t) => t.toolId === 'tool_shield');
    if (!shield) return 0;
    return TOOL_MAP.tool_shield.damageReduction ?? 0.45;
  }

  public wearShield(): void {
    const idx = this.tools.findIndex((t) => t.toolId === 'tool_shield');
    if (idx < 0) return;
    this.tools[idx].durability = Math.max(0, this.tools[idx].durability - 1);
    if (this.tools[idx].durability <= 0) {
      this.tools.splice(idx, 1);
    }
    this.save();
  }

  public getMeleeDamage(): number {
    const eq = this.getEquippedTool();
    return eq ? eq.def.damage : 8;
  }

  public canCraftTool(tool: ToolDef): boolean {
    if (this.trades[tool.trade].level < tool.minLevel) return false;
    for (const [k, amt] of Object.entries(tool.cost)) {
      if ((this.inventory[k as ResourceId] || 0) < (amt || 0)) return false;
    }
    return true;
  }

  public craftTool(tool: ToolDef): { inst: ToolInstance; leveledUp: boolean; newLevel: number; playerLeveledUp: boolean } | null {
    if (!this.canCraftTool(tool)) return null;
    for (const [k, amt] of Object.entries(tool.cost)) {
      const id = k as ResourceId;
      this.inventory[id] = Math.max(0, (this.inventory[id] || 0) - (amt || 0));
    }
    const inst = this.createToolInstance(tool.id);
    this.tools.push(inst);
    this.equippedToolUid = inst.uid;
    const tLvl = this.gainXp(tool.trade, 24);
    const pLvl = this.gainPlayerXp(26);
    this.save();
    return { inst, leveledUp: tLvl.leveledUp, newLevel: tLvl.newLevel, playerLeveledUp: pLvl };
  }

  public gainPlayerXp(amount: number): boolean {
    this.playerXp += Math.round(amount);
    let leveled = false;
    while (this.playerXp >= this.playerXpNeeded()) {
      this.playerXp -= this.playerXpNeeded();
      this.playerLevel += 1;
      this.hp = this.maxHp; // Full heal on level up!
      leveled = true;
    }
    this.save();
    return leveled;
  }

  public heal(amount: number): number {
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.save();
    return this.hp - before;
  }

  public damage(rawAmount: number): { actual: number; dead: boolean } {
    const red = this.getDamageReduction();
    if (red > 0) this.wearShield();
    const actual = Math.max(1, Math.round(rawAmount * (1 - red)));
    this.hp = Math.max(0, this.hp - actual);
    this.save();
    return { actual, dead: this.hp <= 0 };
  }

  public eatFood(id: ResourceId): number {
    const def = RESOURCES[id];
    if (!def?.healAmount || (this.inventory[id] || 0) <= 0 || this.hp >= this.maxHp) return 0;
    this.inventory[id] -= 1;
    return this.heal(def.healAmount);
  }

  public getBestFood(): ResourceId | null {
    const order: ResourceId[] = ['meat', 'fish', 'mushroom', 'berry'];
    for (const f of order) {
      if ((this.inventory[f] || 0) > 0) return f;
    }
    return null;
  }

  // Storage Crate deposit / withdraw
  public getCrateStock(uid: string): Partial<Record<ResourceId, number>> {
    if (!this.crates[uid]) this.crates[uid] = {};
    return this.crates[uid];
  }

  public depositToCrate(uid: string, id: ResourceId, qty = 1): boolean {
    const have = this.inventory[id] || 0;
    const take = Math.min(have, qty);
    if (take <= 0) return false;
    this.inventory[id] -= take;
    const st = this.getCrateStock(uid);
    st[id] = (st[id] || 0) + take;
    this.save();
    return true;
  }

  public withdrawFromCrate(uid: string, id: ResourceId, qty = 1): boolean {
    const st = this.getCrateStock(uid);
    const have = st[id] || 0;
    const take = Math.min(have, qty);
    if (take <= 0) return false;
    st[id] = have - take;
    this.inventory[id] = (this.inventory[id] || 0) + take;
    this.save();
    return true;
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
    const mult =
      (trade === this.activeSpecialty ? 2.0 : 1.0) *
      (this.hasWorkbench() && (trade === 'carpenter' || trade === 'architect') ? 1.25 : 1.0);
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
        : resource === 'stone' || resource === 'flint' || resource === 'crystal'
          ? 'stonemason'
          : 'herbalist';
    const isSpec = this.activeSpecialty === trade;
    const specBonus = isSpec && TRADE_MAP[trade].primaryResources.includes(resource) ? 1 : 0;
    const lvlBonus = this.trades[trade].level >= 3 ? 1 : 0;
    const eq = this.getEquippedTool();
    let toolBonus = 0;
    let toolBroke: string | undefined;
    if (eq) {
      if (resource === 'wood' && eq.def.gatherBonusWood) {
        toolBonus = eq.def.gatherBonusWood;
        toolBroke = this.useEquippedTool(1).brokeName;
      } else if ((resource === 'stone' || resource === 'flint' || resource === 'crystal') && eq.def.gatherBonusStone) {
        toolBonus = eq.def.gatherBonusStone;
        toolBroke = this.useEquippedTool(1).brokeName;
      }
    }
    const qty = baseQty + specBonus + lvlBonus + toolBonus;
    this.inventory[resource] = (this.inventory[resource] || 0) + qty;
    const baseXp = resource === 'crystal' ? 32 : 16;
    const { leveledUp, newLevel } = this.gainXp(trade, baseXp);
    const playerLeveledUp = this.gainPlayerXp(resource === 'crystal' ? 28 : 12);
    return { resource, qty, trade, leveledUp, newLevel, playerLeveledUp, toolBroke };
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

  public spendAndAward(recipe: CraftRecipe): { leveledUp: boolean; newLevel: number; playerLeveledUp: boolean } {
    for (const [k, need] of Object.entries(recipe.cost)) {
      const id = k as ResourceId;
      this.inventory[id] = Math.max(0, (this.inventory[id] || 0) - (need || 0));
    }
    if (recipe.kind === 'material' && recipe.outputItem && recipe.outputQty) {
      const extra = recipe.trade === this.activeSpecialty ? 1 : 0;
      this.inventory[recipe.outputItem] = (this.inventory[recipe.outputItem] || 0) + recipe.outputQty + extra;
    } else if (recipe.kind === 'elixir') {
      this.speedBoostTimer = Math.max(this.speedBoostTimer, 60);
      this.heal(25);
    }
    const tLvl = this.gainXp(recipe.trade, recipe.xpGain);
    const pLvl = this.gainPlayerXp(recipe.kind === 'placeable' ? 36 : 14);
    return { leveledUp: tLvl.leveledUp, newLevel: tLvl.newLevel, playerLeveledUp: pLvl };
  }

  public getBuildingMaxHp(rec: PlacedBuildingRecord): number {
    const base = RECIPE_MAP[rec.recipeId]?.maxHp ?? 200;
    const lvl = rec.level ?? 1;
    return Math.round(base * (1 + (lvl - 1) * 0.55));
  }

  public getTownCenter(): PlacedBuildingRecord | undefined {
    return this.buildings.find((b) => RECIPE_MAP[b.recipeId]?.isTownCenter);
  }

  public getUpgradeCost(rec: PlacedBuildingRecord): Partial<Record<ResourceId, number>> | null {
    const recipe = RECIPE_MAP[rec.recipeId];
    const lvl = rec.level ?? 1;
    if (!recipe?.upgradeCost || lvl >= 3) return null;
    const mult = lvl === 1 ? 1 : 2;
    const out: Partial<Record<ResourceId, number>> = {};
    for (const [k, v] of Object.entries(recipe.upgradeCost)) {
      out[k as ResourceId] = Math.round((v || 0) * mult);
    }
    return out;
  }

  public canUpgradeBuilding(uid: string): { ok: boolean; reason?: string; cost?: Partial<Record<ResourceId, number>>; minLevel?: number } {
    const rec = this.buildings.find((b) => b.uid === uid);
    if (!rec) return { ok: false, reason: 'Introuvable' };
    if ((rec.buildProgress ?? 1) < 1) return { ok: false, reason: 'En construction' };
    const lvl = rec.level ?? 1;
    if (lvl >= 3) return { ok: false, reason: 'Niveau max (3)' };
    const recipe = RECIPE_MAP[rec.recipeId];
    const cost = this.getUpgradeCost(rec);
    if (!cost) return { ok: false, reason: 'Non améliorable' };
    const nextLvl = (lvl + 1) as 2 | 3;
    const minLevel = recipe?.upgradeMinLevel?.[nextLvl] ?? (nextLvl === 2 ? 1 : 2);
    if (this.playerLevel < minLevel) {
      return { ok: false, reason: `Requiert Nv.${minLevel}`, cost, minLevel };
    }
    if (!this.canSpendCost(cost)) return { ok: false, reason: 'Ressources insuffisantes', cost, minLevel };
    return { ok: true, cost, minLevel };
  }

  public barter(give: ResourceId, giveQty: number, get: ResourceId, getQty: number): boolean {
    if ((this.inventory[give] || 0) < giveQty) return false;
    this.inventory[give] = Math.max(0, (this.inventory[give] || 0) - giveQty);
    this.inventory[get] = (this.inventory[get] || 0) + getQty;
    this.gainPlayerXp(12);
    this.save();
    return true;
  }

  public upgradeBuilding(uid: string): PlacedBuildingRecord | null {
    const check = this.canUpgradeBuilding(uid);
    if (!check.ok || !check.cost) return null;
    const rec = this.buildings.find((b) => b.uid === uid)!;
    this.spendCost(check.cost);
    rec.level = (rec.level ?? 1) + 1;
    rec.buildProgress = 0; // triggers upgrade scaffolding animation!
    rec.maxHp = this.getBuildingMaxHp(rec);
    rec.hp = rec.maxHp;
    const recipe = RECIPE_MAP[rec.recipeId];
    if (recipe) this.gainXp(recipe.trade, 65 * rec.level);
    this.gainPlayerXp(45 * rec.level);
    this.save();
    return rec;
  }

  public damageBuilding(uid: string, rawDmg: number): { destroyed: boolean; rec: PlacedBuildingRecord | null; isTownCenter: boolean } {
    const rec = this.buildings.find((b) => b.uid === uid);
    if (!rec) return { destroyed: false, rec: null, isTownCenter: false };
    const maxHp = rec.maxHp ?? this.getBuildingMaxHp(rec);
    rec.maxHp = maxHp;
    rec.hp = Math.max(0, (rec.hp ?? maxHp) - rawDmg);
    const isTC = Boolean(RECIPE_MAP[rec.recipeId]?.isTownCenter);
    if (rec.hp <= 0) {
      this.buildings = this.buildings.filter((b) => b.uid !== uid);
      this.save();
      return { destroyed: true, rec, isTownCenter: isTC };
    }
    return { destroyed: false, rec, isTownCenter: isTC };
  }

  public addPlacedBuilding(recipeId: string, x: number, z: number, rotY: number): PlacedBuildingRecord {
    const baseHp = RECIPE_MAP[recipeId]?.maxHp ?? 200;
    const rec: PlacedBuildingRecord = {
      uid: `b_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      recipeId,
      x,
      z,
      rotY,
      level: 1,
      buildProgress: 0,
      hp: baseHp,
      maxHp: baseHp,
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
      for (const [k, amt] of Object.entries(recipe.cost)) {
        const id = k as ResourceId;
        this.inventory[id] = (this.inventory[id] || 0) + (amt || 0);
      }
    }
    // Dump crate contents back into pouch if demolishing a storage crate
    const crate = this.crates[uid];
    if (crate) {
      for (const [k, amt] of Object.entries(crate)) {
        this.inventory[k as ResourceId] = (this.inventory[k as ResourceId] || 0) + (amt || 0);
      }
      delete this.crates[uid];
    }
    this.save();
    return removed;
  }

  public update(dt: number): void {
    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }
  }

  public canSpendCost(cost: Partial<Record<ResourceId, number>>): boolean {
    for (const [k, amt] of Object.entries(cost)) {
      if ((this.inventory[k as ResourceId] || 0) < (amt || 0)) return false;
    }
    return true;
  }

  public spendCost(cost: Partial<Record<ResourceId, number>>): void {
    for (const [k, amt] of Object.entries(cost)) {
      const id = k as ResourceId;
      this.inventory[id] = Math.max(0, (this.inventory[id] || 0) - (amt || 0));
    }
    this.save();
  }

  public refundCost(cost: Partial<Record<ResourceId, number>>): void {
    for (const [k, amt] of Object.entries(cost)) {
      const id = k as ResourceId;
      this.inventory[id] = (this.inventory[id] || 0) + (amt || 0);
    }
    this.save();
  }

  public exportSnapshot() {
    return {
      inventory: { ...this.inventory },
      trades: JSON.parse(JSON.stringify(this.trades)) as Record<TradeId, TradeProgress>,
      activeSpecialty: this.activeSpecialty,
      buildings: [...this.buildings],
      tools: JSON.parse(JSON.stringify(this.tools)) as ToolInstance[],
      equippedToolUid: this.equippedToolUid,
      crates: JSON.parse(JSON.stringify(this.crates)) as Record<string, Partial<Record<ResourceId, number>>>,
      playerLevel: this.playerLevel,
      playerXp: this.playerXp,
      hp: this.hp,
    };
  }

  public importSnapshot(parsed: Partial<SavedCraftState>): void {
    this.resetForNewGame();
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
    if (parsed.activeSpecialty && TRADE_MAP[parsed.activeSpecialty]) this.activeSpecialty = parsed.activeSpecialty;
    if (Array.isArray(parsed.buildings)) this.buildings = parsed.buildings.filter((b) => RECIPE_MAP[b.recipeId]);
    if (Array.isArray(parsed.tools) && parsed.tools.length > 0) {
      this.tools = parsed.tools.filter((t) => TOOL_MAP[t.toolId]);
    }
    if (typeof parsed.equippedToolUid === 'string') this.equippedToolUid = parsed.equippedToolUid;
    if (parsed.crates && typeof parsed.crates === 'object') this.crates = parsed.crates;
    if (typeof parsed.playerLevel === 'number') this.playerLevel = Math.max(1, parsed.playerLevel);
    if (typeof parsed.playerXp === 'number') this.playerXp = Math.max(0, parsed.playerXp);
    if (typeof parsed.hp === 'number') this.hp = Math.max(10, Math.min(this.maxHp, parsed.hp));
    this.save();
  }

  public resetForNewGame(): void {
    this.inventory = {
      wood: 10, stone: 8, flint: 4, plant: 6, berry: 4, mushroom: 2,
      crystal: 1, meat: 1, fish: 0, leather: 1, wool: 0, plank: 4, beam: 2, cut_stone: 2, rope: 2,
    };
    this.trades = {
      lumberjack: { level: 1, xp: 0 }, stonemason: { level: 1, xp: 0 },
      herbalist: { level: 1, xp: 0 }, carpenter: { level: 1, xp: 0 }, architect: { level: 1, xp: 0 },
      builder: { level: 1, xp: 0 }, engineer: { level: 1, xp: 0 },
    };
    this.buildings = [];
    this.crates = {};
    this.playerLevel = 1;
    this.playerXp = 0;
    this.hp = 100;
    const spear = this.createToolInstance('tool_spear');
    this.tools = [spear, this.createToolInstance('tool_stick')];
    this.equippedToolUid = spear.uid;
    this.speedBoostTimer = 0;
    this.save();
  }

  private save(): void {
    try {
      const data: SavedCraftState = {
        inventory: this.inventory,
        trades: this.trades,
        activeSpecialty: this.activeSpecialty,
        buildings: this.buildings,
        tools: this.tools,
        equippedToolUid: this.equippedToolUid,
        crates: this.crates,
        playerLevel: this.playerLevel,
        playerXp: this.playerXp,
        hp: this.hp,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      this.onAutoSave?.();
    } catch {
      // Ignore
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
      if (parsed.activeSpecialty && TRADE_MAP[parsed.activeSpecialty]) this.activeSpecialty = parsed.activeSpecialty;
      if (Array.isArray(parsed.buildings)) this.buildings = parsed.buildings.filter((b) => RECIPE_MAP[b.recipeId]);
      if (Array.isArray(parsed.tools)) this.tools = parsed.tools.filter((t) => TOOL_MAP[t.toolId]);
      if (typeof parsed.equippedToolUid === 'string') this.equippedToolUid = parsed.equippedToolUid;
      if (parsed.crates && typeof parsed.crates === 'object') this.crates = parsed.crates;
      if (typeof parsed.playerLevel === 'number') this.playerLevel = Math.max(1, parsed.playerLevel);
      if (typeof parsed.playerXp === 'number') this.playerXp = Math.max(0, parsed.playerXp);
      if (typeof parsed.hp === 'number') this.hp = Math.max(10, Math.min(this.maxHp, parsed.hp));
    } catch {
      // Ignore
    }
  }
}
