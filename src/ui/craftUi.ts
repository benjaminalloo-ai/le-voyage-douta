import {
  RAW_RESOURCE_ORDER,
  RECIPE_MAP,
  RECIPES,
  REFINED_RESOURCE_ORDER,
  RESOURCES,
  TOOL_MAP,
  TOOLS,
  TRADES,
  xpForNextLevel,
  type CraftRecipe,
  type ResourceId,
  type ToolDef,
  type TradeId,
  type VillagerRole,
} from '../core/craftingData';
import { iconSvg } from '../core/icons';
import type { CraftingSystem, PlacedBuildingRecord } from '../gameplay/craftingSystem';
import { BLOCK_DEFS } from '../world/voxelBlocks';

export type CraftTab = 'tools' | 'recipes' | 'trades' | 'village';
export type CraftCatFilter = 'all' | 'material' | 'furniture' | 'workshop' | 'building' | 'defense' | 'maritime';

const ROLE_LABELS: Record<VillagerRole, string> = {
  lumberjack: 'Bûcheron',
  stonemason: 'Tailleur',
  herbalist: 'Herboriste',
  fisher: 'Pêcheur',
  guard: 'Garde',
};

export interface CraftUiCallbacks {
  onSelectSpecialty: (t: TradeId) => void;
  onCraftImmediate: (recipe: CraftRecipe) => void;
  onCraftTool: (tool: ToolDef) => void;
  onEquipTool: (uid: string) => void;
  onEatFood: (res: ResourceId) => void;
  onStartPlace: (recipe: CraftRecipe) => void;
  onRotatePlace: (deltaRad: number) => void;
  onConfirmPlace: () => void;
  onCancelPlace: () => void;
  onTeleportBuilding: (b: PlacedBuildingRecord) => void;
  onDemolishBuilding: (b: PlacedBuildingRecord) => void;
  onUpgradeBuilding?: (b: PlacedBuildingRecord) => void;
  getFriendlyVillagerCount: () => number;
  onSelectBlock?: (blockId: string) => void;
  onPlaceBlock?: () => void;
  onBreakBlock?: () => void;
  onRotateBlock?: () => void;
  onStepBlockHeight?: (delta: number) => void;
  onCloseBlockMode?: () => void;
}

/**
 * V5 Visual Inventory, Tools (with durability), Artisan Recipes, 5 Trades,
 * Autonomous Village list, Storage Crate modal & floating 3D placement bar.
 */
export class CraftUI {
  private drawerEl: HTMLElement;
  private placementBar: HTMLElement;
  private confirmBtn: HTMLButtonElement;
  private placeNameEl: HTMLElement;
  private invGridEl: HTMLElement;
  private bodyEl: HTMLElement;
  private buffPillEl: HTMLElement;
  private crateModalEl: HTMLElement;
  private crateTitleEl: HTMLElement;
  private crateBodyEl: HTMLElement;
  private voxelBarEl: HTMLElement;
  private voxelBreakBtn: HTMLButtonElement;
  private voxelHeightLbl: HTMLElement;
  private voxelPlaceBtn: HTMLButtonElement;
  private activeCrateUid: string | null = null;
  private tab: CraftTab = 'recipes';
  private catFilter: 'all' | 'material' | 'furniture' | 'workshop' | 'building' | 'defense' | 'maritime' = 'all';

  constructor(
    container: HTMLElement,
    private crafting: CraftingSystem,
    private cb: CraftUiCallbacks
  ) {
    // 1. Slide-out Atelier, Sac & Métiers drawer (icon+quantity streamlined!)
    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'craft-drawer';
    this.drawerEl.id = 'craft-drawer';
    this.drawerEl.innerHTML = `
      <div class="craft-head">
        <span>${iconSvg('crate', 24)} Atelier & Construction</span>
        <button class="craft-close" id="craft-close" aria-label="Fermer">✕</button>
      </div>
      <div class="inv-grid inv-icons-only" id="inv-grid"></div>
      <div class="chip-grid four" style="margin:10px 0 10px">
        <button class="chip" data-ctab="tools">Outils</button>
        <button class="chip active" data-ctab="recipes">Construire</button>
        <button class="chip" data-ctab="trades">Métiers</button>
        <button class="chip" data-ctab="village" id="ctab-village">Village (0)</button>
      </div>
      <div id="craft-body"></div>
    `;
    container.appendChild(this.drawerEl);

    this.invGridEl = this.drawerEl.querySelector('#inv-grid')!;
    this.bodyEl = this.drawerEl.querySelector('#craft-body')!;

    this.drawerEl.querySelector('#craft-close')!.addEventListener('click', () => this.close());
    this.drawerEl.querySelectorAll('[data-ctab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tab = (btn as HTMLElement).dataset.ctab as CraftTab;
        this.drawerEl.querySelectorAll('[data-ctab]').forEach((b) => b.classList.toggle('active', b === btn));
        this.render();
      });
    });

    // 2. Storage Crate modal (deposit / withdraw items)
    this.crateModalEl = document.createElement('div');
    this.crateModalEl.className = 'crate-modal';
    this.crateModalEl.id = 'crate-modal';
    this.crateModalEl.innerHTML = `
      <div class="crate-card">
        <div class="craft-head">
          <span id="crate-title">${iconSvg('crate', 24)} Caisse de stockage</span>
          <button class="craft-close" id="crate-close" aria-label="Fermer">✕</button>
        </div>
        <div class="crate-body" id="crate-body"></div>
      </div>
    `;
    container.appendChild(this.crateModalEl);
    this.crateTitleEl = this.crateModalEl.querySelector('#crate-title')!;
    this.crateBodyEl = this.crateModalEl.querySelector('#crate-body')!;
    this.crateModalEl.querySelector('#crate-close')!.addEventListener('click', () => this.closeCrate());
    this.crateModalEl.addEventListener('click', (e) => {
      if (e.target === this.crateModalEl) this.closeCrate();
    });

    // 3. Floating bottom-center 3D placement bar
    this.placementBar = document.createElement('div');
    this.placementBar.className = 'placement-bar';
    this.placementBar.id = 'placement-bar';
    this.placementBar.innerHTML = `
      <div class="place-title" id="place-name">Cabane du Bûcheron</div>
      <div class="place-btns">
        <button class="place-btn" id="place-rot-l" title="Pivoter gauche">⟲</button>
        <button class="place-btn" id="place-rot-r" title="Pivoter droite">⟳</button>
        <button class="place-btn confirm" id="place-confirm">✓ Construire</button>
        <button class="place-btn cancel" id="place-cancel">✕</button>
      </div>
    `;
    container.appendChild(this.placementBar);

    this.placeNameEl = this.placementBar.querySelector('#place-name')!;
    this.confirmBtn = this.placementBar.querySelector('#place-confirm')!;

    this.placementBar.querySelector('#place-rot-l')!.addEventListener('click', () => this.cb.onRotatePlace(-Math.PI / 4));
    this.placementBar.querySelector('#place-rot-r')!.addEventListener('click', () => this.cb.onRotatePlace(Math.PI / 4));
    this.confirmBtn.addEventListener('click', () => this.cb.onConfirmPlace());
    this.placementBar.querySelector('#place-cancel')!.addEventListener('click', () => this.cb.onCancelPlace());

    // 4. Floating Minecraft-style Voxel Block Builder Hotbar
    this.voxelBarEl = document.createElement('div');
    this.voxelBarEl.className = 'voxel-bar';
    this.voxelBarEl.id = 'voxel-bar';
    const swatchHtml = BLOCK_DEFS.map((b) => {
      const costStr = Object.entries(b.cost)
        .map(([k, amt]) => `${amt} ${RESOURCES[k as ResourceId].shortName}`)
        .join(', ');
      return `<button type="button" class="vx-chip" data-vx="${b.id}" title="${b.name} (${costStr})">
        <span class="vx-swatch" style="background:${b.color}"></span>
        <span class="vx-name">${b.shortName}</span>
      </button>`;
    }).join('');
    this.voxelBarEl.innerHTML = `
      <div class="vx-swatches">${swatchHtml}</div>
      <div class="vx-actions">
        <button type="button" class="vx-btn" id="vx-h-down" title="Descendre niveau ([)">−</button>
        <span class="vx-height" id="vx-height">Auto</span>
        <button type="button" class="vx-btn" id="vx-h-up" title="Monter niveau (])">+</button>
        <button type="button" class="vx-btn" id="vx-rot" title="Pivoter bloc (R)">⟳</button>
        <button type="button" class="vx-btn place" id="vx-place" title="Poser bloc (E)">Poser</button>
        <button type="button" class="vx-btn break" id="vx-break" title="Casser bloc (X)">Casser</button>
        <button type="button" class="vx-btn close" id="vx-close" title="Fermer (V)">✕</button>
      </div>
    `;
    container.appendChild(this.voxelBarEl);
    this.voxelBreakBtn = this.voxelBarEl.querySelector('#vx-break')!;
    this.voxelPlaceBtn = this.voxelBarEl.querySelector('#vx-place')!;
    this.voxelHeightLbl = this.voxelBarEl.querySelector('#vx-height')!;
    this.voxelBarEl.querySelectorAll('[data-vx]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onSelectBlock?.((btn as HTMLElement).dataset.vx!));
    });
    this.voxelBarEl.querySelector('#vx-h-down')!.addEventListener('click', () => this.cb.onStepBlockHeight?.(-1));
    this.voxelBarEl.querySelector('#vx-h-up')!.addEventListener('click', () => this.cb.onStepBlockHeight?.(1));
    this.voxelBarEl.querySelector('#vx-rot')!.addEventListener('click', () => this.cb.onRotateBlock?.());
    this.voxelPlaceBtn.addEventListener('click', () => this.cb.onPlaceBlock?.());
    this.voxelBreakBtn.addEventListener('click', () => this.cb.onBreakBlock?.());
    this.voxelBarEl.querySelector('#vx-close')!.addEventListener('click', () => this.cb.onCloseBlockMode?.());

    // 5. Compact elixir speed boost badge under camera bar when active
    this.buffPillEl = document.createElement('div');
    this.buffPillEl.className = 'buff-pill';
    this.buffPillEl.style.display = 'none';
    container.appendChild(this.buffPillEl);

    this.render();
  }

  public toggle(): void {
    const open = this.drawerEl.classList.toggle('open');
    if (open) {
      this.closeCrate();
      this.cb.onCancelPlace();
      document.getElementById('drawer')?.classList.remove('open');
      this.render();
    }
  }

  public open(tab?: CraftTab): void {
    if (tab) {
      this.tab = tab;
      this.drawerEl.querySelectorAll('[data-ctab]').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.ctab === tab);
      });
    }
    this.closeCrate();
    this.cb.onCancelPlace();
    document.getElementById('drawer')?.classList.remove('open');
    this.drawerEl.classList.add('open');
    this.render();
  }

  public openWorkshop(kind: 'sawmill' | 'workshop' | 'quarry' | 'herbalist' | 'fisher' | 'lumber'): void {
    this.catFilter = kind === 'workshop' ? 'furniture' : 'material';
    this.open('recipes');
  }

  public close(): void {
    this.drawerEl.classList.remove('open');
  }

  public isOpen(): boolean {
    return this.drawerEl.classList.contains('open');
  }

  public openCrate(uid: string, title = 'Caisse de stockage'): void {
    this.close();
    this.cb.onCancelPlace();
    document.getElementById('drawer')?.classList.remove('open');
    this.activeCrateUid = uid;
    this.crateTitleEl.innerHTML = `${iconSvg('crate', 24)} ${title}`;
    this.crateModalEl.classList.add('open');
    this.renderCrate();
  }

  public closeCrate(): void {
    this.activeCrateUid = null;
    this.crateModalEl.classList.remove('open');
  }

  public isCrateOpen(): boolean {
    return this.crateModalEl.classList.contains('open');
  }

  public updatePlacementBar(activeName: string | null, canPlace: boolean): void {
    if (!activeName) {
      this.placementBar.classList.remove('show');
      return;
    }
    this.placementBar.classList.add('show');
    this.placeNameEl.textContent = canPlace ? activeName : `${activeName} — terrain bloqué`;
    this.confirmBtn.disabled = !canPlace;
    this.confirmBtn.classList.toggle('blocked', !canPlace);
  }

  public updateBlockBar(
    active: boolean,
    selectedId: string,
    heightOffset: number,
    canBreak: boolean,
    canAfford: boolean
  ): void {
    this.voxelBarEl.classList.toggle('show', active);
    if (!active) return;
    this.voxelHeightLbl.textContent = heightOffset === 0 ? 'Auto' : `${heightOffset > 0 ? '+' : ''}${heightOffset}`;
    this.voxelBreakBtn.disabled = !canBreak;
    this.voxelPlaceBtn.disabled = !canAfford;
    this.voxelBarEl.querySelectorAll('[data-vx]').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.vx === selectedId);
    });
  }

  public updateBuffPill(secondsLeft: number): void {
    if (secondsLeft > 0.2) {
      this.buffPillEl.style.display = 'flex';
      this.buffPillEl.textContent = `⚡ Vitesse +45 % · ${Math.ceil(secondsLeft)} s`;
    } else {
      this.buffPillEl.style.display = 'none';
    }
  }

  private renderCrate(): void {
    if (!this.activeCrateUid) return;
    const uid = this.activeCrateUid;
    const stock = this.crafting.getCrateStock(uid);
    const allRes = [...RAW_RESOURCE_ORDER, ...REFINED_RESOURCE_ORDER];
    this.crateBodyEl.innerHTML = '';

    for (const id of allRes) {
      const def = RESOURCES[id];
      const invQty = this.crafting.getResourceCount(id);
      const boxQty = stock[id] || 0;
      const row = document.createElement('div');
      row.className = 'crate-row';
      row.innerHTML = `
        <div class="crate-res">
          ${iconSvg(id, 28)}
          <div>
            <strong>${def.shortName}</strong>
            <small>Sac : <b>${invQty}</b> · Caisse : <b>${boxQty}</b></small>
          </div>
        </div>
        <div class="crate-btns">
          <button class="crate-btn dep" data-act="dep1" ${invQty < 1 ? 'disabled' : ''}>+1</button>
          <button class="crate-btn dep" data-act="dep5" ${invQty < 1 ? 'disabled' : ''}>+5</button>
          <button class="crate-btn wdr" data-act="wdr1" ${boxQty < 1 ? 'disabled' : ''}>−1</button>
          <button class="crate-btn wdr" data-act="wdrAll" ${boxQty < 1 ? 'disabled' : ''}>Tout</button>
        </div>
      `;
      row.querySelector('[data-act="dep1"]')?.addEventListener('click', () => {
        this.crafting.depositToCrate(uid, id, 1);
        this.renderCrate();
        this.render();
      });
      row.querySelector('[data-act="dep5"]')?.addEventListener('click', () => {
        this.crafting.depositToCrate(uid, id, 5);
        this.renderCrate();
        this.render();
      });
      row.querySelector('[data-act="wdr1"]')?.addEventListener('click', () => {
        this.crafting.withdrawFromCrate(uid, id, 1);
        this.renderCrate();
        this.render();
      });
      row.querySelector('[data-act="wdrAll"]')?.addEventListener('click', () => {
        this.crafting.withdrawFromCrate(uid, id, boxQty);
        this.renderCrate();
        this.render();
      });
      this.crateBodyEl.appendChild(row);
    }
  }

  private recipeIconId(r: CraftRecipe): string {
    if (r.outputItem) return r.outputItem;
    if (r.isStorageCrate) return 'crate';
    if (r.isUsable === 'table') return 'table';
    if (r.isUsable === 'bench') return 'bench';
    if (r.isHarbor) return 'harbor';
    if (r.isBoat) return 'boat';
    if (r.isArcherTower) return 'tower';
    if (r.id === 'build_rampart_gate') return 'gate';
    if (r.id.startsWith('build_rampart')) return 'rampart';
    if (r.id === 'build_sawmill') return 'sawmill';
    if (r.id === 'build_workshop') return 'workshop';
    if (r.spawnsRole === 'guard') return 'tool_spear';
    if (r.spawnsRole === 'fisher') return 'tool_rod';
    if (r.spawnsRole) return 'villager';
    if (r.kind === 'elixir') return 'berry';
    return 'plank';
  }

  private renderCostTags(cost: Partial<Record<ResourceId, number>>, iconSize = 18): string {
    return Object.entries(cost)
      .map(([k, amt]) => {
        const rid = k as ResourceId;
        const have = this.crafting.getResourceCount(rid);
        const ok = have >= (amt || 0);
        return `<span class="cost-tag${ok ? ' ok' : ' miss'}" title="${RESOURCES[rid].name} (${have}/${amt})">${iconSvg(rid, iconSize)}<b>${amt}</b></span>`;
      })
      .join('');
  }

  public render(): void {
    const villageTab = this.drawerEl.querySelector('#ctab-village');
    if (villageTab) villageTab.textContent = `Village (${this.crafting.buildings.length})`;

    // Pure Icon + Quantity Visual Inventory Grid (no verbose text labels!)
    this.invGridEl.innerHTML = '';
    const allRes = [...RAW_RESOURCE_ORDER, ...REFINED_RESOURCE_ORDER];
    for (const id of allRes) {
      const def = RESOURCES[id];
      const qty = this.crafting.getResourceCount(id);
      const isEdible = Boolean(def.healAmount);
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = `inv-slot${qty > 0 ? '' : ' empty'}${isEdible && qty > 0 ? ' edible' : ''}`;
      slot.title = isEdible
        ? `${def.name} (+${def.healAmount} PV — toucher pour manger)`
        : `${def.name} : ${qty}`;
      slot.innerHTML = `
        <span class="inv-ico">${iconSvg(id, 30)}</span>
        <span class="inv-qty">${qty}</span>
        ${isEdible && qty > 0 ? `<span class="inv-heal">+${def.healAmount}</span>` : ''}
      `;
      if (isEdible && qty > 0) {
        slot.addEventListener('click', () => {
          this.cb.onEatFood(id);
          this.render();
        });
      }
      this.invGridEl.appendChild(slot);
    }

    this.bodyEl.innerHTML = '';

    if (this.tab === 'tools') {
      const ownedHead = document.createElement('div');
      ownedHead.className = 'drawer-subhead';
      ownedHead.textContent = `Mes outils (${this.crafting.tools.length})`;
      this.bodyEl.appendChild(ownedHead);

      if (this.crafting.tools.length === 0) {
        const emp = document.createElement('p');
        emp.className = 'craft-empty';
        emp.textContent = 'Aucun outil — forgez-en un ci-dessous !';
        this.bodyEl.appendChild(emp);
      } else {
        const ownedList = document.createElement('div');
        ownedList.className = 'craft-list';
        for (const inst of this.crafting.tools) {
          const def = TOOL_MAP[inst.toolId];
          const pct = Math.max(0, Math.min(100, Math.round((inst.durability / inst.maxDurability) * 100)));
          const barCol = pct > 50 ? '#4ce3a8' : pct > 25 ? '#f4b942' : '#f06277';
          const isEq = this.crafting.equippedToolUid === inst.uid;
          const isPassive = Boolean(def.damageReduction);
          const card = document.createElement('div');
          card.className = `recipe-card tool-owned${isEq ? ' equipped' : ''}`;
          card.innerHTML = `
            <div class="trade-row">
              <div class="recipe-ico-box">${iconSvg(def.id, 32)}</div>
              <div style="flex:1;min-width:0">
                <strong>${def.name}</strong>
                <small>${isPassive ? 'Bouclier (-45 % dég.)' : `${def.damage} dég. · ${inst.durability}/${inst.maxDurability}`}</small>
                <div class="xp-bar"><div class="xp-fill" style="width:${pct}%;background:${barCol}"></div></div>
              </div>
              ${
                isPassive
                  ? `<span class="trade-badge" style="border-color:#4cc29c;color:#a9f5d0">Actif</span>`
                  : `<button class="craft-action${isEq ? ' eq-active' : ''}">${isEq ? 'Équipé' : 'Équiper'}</button>`
              }
            </div>
          `;
          if (!isPassive) {
            card.querySelector('button')?.addEventListener('click', () => {
              this.cb.onEquipTool(inst.uid);
              this.render();
            });
          }
          ownedList.appendChild(card);
        }
        this.bodyEl.appendChild(ownedList);
      }

      const forgeHead = document.createElement('div');
      forgeHead.className = 'drawer-subhead';
      forgeHead.style.marginTop = '12px';
      forgeHead.textContent = 'Forger';
      this.bodyEl.appendChild(forgeHead);

      const forgeList = document.createElement('div');
      forgeList.className = 'craft-list';
      for (const t of TOOLS) {
        const can = this.crafting.canCraftTool(t);
        const card = document.createElement('div');
        card.className = 'recipe-card';
        card.innerHTML = `
          <div class="trade-row">
            <div class="recipe-ico-box">${iconSvg(t.id, 32)}</div>
            <div style="flex:1;min-width:0">
              <strong>${t.name}</strong>
              <div class="cost-row">${this.renderCostTags(t.cost, 17)}</div>
            </div>
            <button class="craft-action${can ? '' : ' disabled'}" ${can ? '' : 'disabled'}>Forger</button>
          </div>
        `;
        card.querySelector('button')!.addEventListener('click', () => {
          if (!can) return;
          this.cb.onCraftTool(t);
          this.render();
        });
        forgeList.appendChild(card);
      }
      this.bodyEl.appendChild(forgeList);
      return;
    }

    if (this.tab === 'trades') {
      const list = document.createElement('div');
      list.className = 'craft-list';
      for (const t of TRADES) {
        const prog = this.crafting.trades[t.id];
        const need = xpForNextLevel(prog.level);
        const pct = Math.min(100, Math.round((prog.xp / need) * 100));
        const active = this.crafting.activeSpecialty === t.id;
        const card = document.createElement('div');
        card.className = `trade-card${active ? ' active' : ''}`;
        card.innerHTML = `
          <div class="trade-row">
            <div>
              <strong style="color:${t.color}">${t.name} · Nv. ${prog.level}</strong>
              <small>${t.bonusDesc}</small>
            </div>
            <button class="poi-tp${active ? ' is-active' : ''}">${active ? 'Actif' : 'Choisir'}</button>
          </div>
          <div class="xp-bar"><div class="xp-fill" style="width:${pct}%;background:${t.color}"></div></div>
          <div class="xp-meta">${prog.xp} / ${need} XP</div>
        `;
        card.querySelector('button')!.addEventListener('click', () => {
          this.cb.onSelectSpecialty(t.id);
          this.render();
        });
        list.appendChild(card);
      }
      this.bodyEl.appendChild(list);
      return;
    }

    if (this.tab === 'village') {
      const vHead = document.createElement('div');
      vHead.className = 'drawer-subhead';
      vHead.innerHTML = `${iconSvg('villager', 22)} Villageois : <b>${this.cb.getFriendlyVillagerCount()}</b>`;
      this.bodyEl.appendChild(vHead);

      if (this.crafting.buildings.length === 0) {
        const emp = document.createElement('p');
        emp.className = 'craft-empty';
        emp.textContent = 'Construisez vos ateliers, maisons, tours de garde et port !';
        this.bodyEl.appendChild(emp);
        return;
      }
      const list = document.createElement('div');
      list.className = 'craft-list';
      for (const b of this.crafting.buildings) {
        const recipe = RECIPE_MAP[b.recipeId];
        if (!recipe) continue;
        const lvl = b.level ?? 1;
        const prog = b.buildProgress ?? 1;
        const isDone = prog >= 1;
        const maxHp = b.maxHp ?? this.crafting.getBuildingMaxHp(b);
        const hp = Math.round(b.hp ?? maxHp);
        const upg = isDone && lvl < 3 ? this.crafting.canUpgradeBuilding(b.uid) : null;
        const nextMinLvl = lvl < 3 ? recipe.upgradeMinLevel?.[(lvl + 1) as 2 | 3] : undefined;
        const lvlLocked = Boolean(nextMinLvl && this.crafting.playerLevel < nextMinLvl);
        const row = document.createElement('div');
        row.className = 'poi-item';
        const roleBadge = recipe.isTownCenter
          ? `<span class="role-badge tc">♛ QG</span>`
          : recipe.isArcherTower
            ? `<span class="role-badge tc">🏹 Archers</span>`
            : recipe.spawnsRole
              ? `<span class="role-badge">+${recipe.spawnsCount ?? 1} ${ROLE_LABELS[recipe.spawnsRole]}</span>`
              : recipe.isStorageCrate
                ? `<span class="role-badge crate">Coffre</span>`
                : '';
        const statusTxt = !isDone
          ? `🚧 ${Math.round(prog * 100)}%`
          : `Nv.${lvl}/3 · ${hp}/${maxHp} PV`;
        const upgBtnHtml = upg
          ? `<button class="poi-tp upg${upg.ok ? '' : ' disabled'}" data-act="upg" ${upg.ok ? '' : 'disabled'} title="Améliorer vers Nv.${lvl + 1}">${lvlLocked ? `🔒 Nv.${nextMinLvl}` : `▲ Nv.${lvl + 1}`}</button>`
          : '';
        row.innerHTML = `
          <div style="flex:1;min-width:0">
            <strong>${recipe.name} ${roleBadge}</strong>
            <small>${statusTxt}</small>
            ${upg?.cost ? `<div class="cost-row" style="margin-top:4px">${this.renderCostTags(upg.cost, 16)}</div>` : ''}
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
            ${upgBtnHtml}
            ${recipe.isStorageCrate ? '<button class="poi-tp" data-act="open">Ouvrir</button>' : ''}
            <button class="poi-tp" data-act="go">Aller</button>
            <button class="poi-tp danger" data-act="del" title="Rembourse 100 %">✕</button>
          </div>
        `;
        row.querySelector('[data-act="upg"]')?.addEventListener('click', () => {
          this.cb.onUpgradeBuilding?.(b);
          this.render();
        });
        row.querySelector('[data-act="open"]')?.addEventListener('click', () => {
          this.openCrate(b.uid, recipe.name);
        });
        row.querySelector('[data-act="go"]')!.addEventListener('click', () => {
          this.cb.onTeleportBuilding(b);
          this.close();
        });
        row.querySelector('[data-act="del"]')!.addEventListener('click', () => {
          this.cb.onDemolishBuilding(b);
          this.render();
        });
        list.appendChild(row);
      }
      this.bodyEl.appendChild(list);
      return;
    }

    // Streamlined Construction tab with Category Tabs + Icon+Qty costs!
    const filterRow = document.createElement('div');
    filterRow.className = 'filter-row';
    const filters: { id: CraftCatFilter; label: string }[] = [
      { id: 'all', label: 'Tout' },
      { id: 'material', label: 'Matériaux' },
      { id: 'furniture', label: 'Mobilier' },
      { id: 'workshop', label: 'Ateliers' },
      { id: 'building', label: 'Maisons' },
      { id: 'defense', label: 'Défense' },
      { id: 'maritime', label: 'Port & Bateau' },
    ];
    for (const f of filters) {
      const btn = document.createElement('button');
      btn.className = `filter-chip${this.catFilter === f.id ? ' active' : ''}`;
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        this.catFilter = f.id;
        this.render();
      });
      filterRow.appendChild(btn);
    }
    this.bodyEl.appendChild(filterRow);

    const list = document.createElement('div');
    list.className = 'craft-list';
    const shown = RECIPES.filter((r) => this.catFilter === 'all' || r.category === this.catFilter);
    for (const r of shown) {
      const check = this.crafting.canCraft(r);
      const roleTag = r.spawnsRole
        ? `<span class="role-badge">+${r.spawnsCount ?? 1} ${ROLE_LABELS[r.spawnsRole]}</span>`
        : '';
      const outBadge = r.outputItem
        ? `<span class="cost-tag out-tag">→ ${iconSvg(r.outputItem, 16)}<b>${r.outputQty ?? 1}</b></span>`
        : '';
      const card = document.createElement('div');
      card.className = 'recipe-card';
      card.innerHTML = `
        <div class="trade-row">
          <div class="recipe-ico-box">${iconSvg(this.recipeIconId(r), 32)}</div>
          <div style="flex:1;min-width:0">
            <strong>${r.name} ${roleTag}</strong>
            <div class="cost-row">
              ${this.renderCostTags(r.cost, 17)}
              ${outBadge}
            </div>
          </div>
          <button class="craft-action${check.ok ? '' : ' disabled'}" ${check.ok ? '' : 'disabled'}>
            ${r.kind === 'placeable' ? 'Placer' : 'Créer'}
          </button>
        </div>
      `;
      card.querySelector('button')!.addEventListener('click', () => {
        if (!check.ok) return;
        if (r.kind === 'placeable') {
          this.close();
          this.cb.onStartPlace(r);
        } else {
          this.cb.onCraftImmediate(r);
          this.render();
        }
      });
      list.appendChild(card);
    }
    this.bodyEl.appendChild(list);
  }
}
