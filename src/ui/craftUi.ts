import {
  RAW_RESOURCE_ORDER,
  RECIPE_MAP,
  RECIPES,
  REFINED_RESOURCE_ORDER,
  RESOURCES,
  TRADES,
  xpForNextLevel,
  type CraftRecipe,
  type ResourceId,
  type TradeId,
} from '../core/craftingData';
import type { CraftingSystem, PlacedBuildingRecord } from '../gameplay/craftingSystem';

export interface CraftUiCallbacks {
  onSelectSpecialty: (t: TradeId) => void;
  onCraftImmediate: (recipe: CraftRecipe) => void;
  onStartPlace: (recipe: CraftRecipe) => void;
  onRotatePlace: (deltaRad: number) => void;
  onConfirmPlace: () => void;
  onCancelPlace: () => void;
  onTeleportBuilding: (b: PlacedBuildingRecord) => void;
  onDemolishBuilding: (b: PlacedBuildingRecord) => void;
}

/**
 * Self-contained mobile & tablet friendly Atelier panel (Materials, 5 Trade Specialties, Recipes, Village list)
 * plus bottom-center floating 3D placement bar.
 */
export class CraftUI {
  private drawerEl: HTMLElement;
  private placementBar: HTMLElement;
  private confirmBtn: HTMLButtonElement;
  private placeNameEl: HTMLElement;
  private invStripEl: HTMLElement;
  private bodyEl: HTMLElement;
  private buffPillEl: HTMLElement;
  private tab: 'recipes' | 'trades' | 'village' = 'recipes';
  private tradeFilter: TradeId | 'all' = 'all';

  constructor(
    container: HTMLElement,
    private crafting: CraftingSystem,
    private cb: CraftUiCallbacks
  ) {
    // 1. Slide-out Atelier drawer (left side so Settings drawer stays clean on the right)
    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'craft-drawer';
    this.drawerEl.id = 'craft-drawer';
    this.drawerEl.innerHTML = `
      <div class="craft-head">
        <span>Atelier & Métiers</span>
        <button class="craft-close" id="craft-close" aria-label="Fermer">✕</button>
      </div>
      <div class="inv-strip" id="inv-strip"></div>
      <div class="chip-grid three" style="margin:8px 0 10px">
        <button class="chip active" data-ctab="recipes">Fabriquer</button>
        <button class="chip" data-ctab="trades">Métiers (5)</button>
        <button class="chip" data-ctab="village" id="ctab-village">Village (0)</button>
      </div>
      <div id="craft-body"></div>
    `;
    container.appendChild(this.drawerEl);

    this.invStripEl = this.drawerEl.querySelector('#inv-strip')!;
    this.bodyEl = this.drawerEl.querySelector('#craft-body')!;

    this.drawerEl.querySelector('#craft-close')!.addEventListener('click', () => this.close());
    this.drawerEl.querySelectorAll('[data-ctab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tab = (btn as HTMLElement).dataset.ctab as 'recipes' | 'trades' | 'village';
        this.drawerEl.querySelectorAll('[data-ctab]').forEach((b) => b.classList.toggle('active', b === btn));
        this.render();
      });
    });

    // 2. Floating bottom-center 3D placement bar
    this.placementBar = document.createElement('div');
    this.placementBar.className = 'placement-bar';
    this.placementBar.id = 'placement-bar';
    this.placementBar.innerHTML = `
      <div class="place-title" id="place-name">Cabane de la Forêt</div>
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

    // 3. Compact elixir speed boost badge under camera bar when active
    this.buffPillEl = document.createElement('div');
    this.buffPillEl.className = 'buff-pill';
    this.buffPillEl.style.display = 'none';
    container.appendChild(this.buffPillEl);

    this.render();
  }

  public toggle(): void {
    const open = this.drawerEl.classList.toggle('open');
    if (open) {
      this.cb.onCancelPlace();
      document.getElementById('drawer')?.classList.remove('open');
      this.render();
    }
  }

  public open(tab?: 'recipes' | 'trades' | 'village'): void {
    if (tab) {
      this.tab = tab;
      this.drawerEl.querySelectorAll('[data-ctab]').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.ctab === tab);
      });
    }
    this.cb.onCancelPlace();
    document.getElementById('drawer')?.classList.remove('open');
    this.drawerEl.classList.add('open');
    this.render();
  }

  public close(): void {
    this.drawerEl.classList.remove('open');
  }

  public isOpen(): boolean {
    return this.drawerEl.classList.contains('open');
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

  public updateBuffPill(secondsLeft: number): void {
    if (secondsLeft > 0.2) {
      this.buffPillEl.style.display = 'flex';
      this.buffPillEl.textContent = `⚡ Vitesse +45 % · ${Math.ceil(secondsLeft)} s`;
    } else {
      this.buffPillEl.style.display = 'none';
    }
  }

  public render(): void {
    const villageTab = this.drawerEl.querySelector('#ctab-village');
    if (villageTab) villageTab.textContent = `Village (${this.crafting.buildings.length})`;

    // Inventory strip (compact pills for all raw + refined materials)
    this.invStripEl.innerHTML = [...RAW_RESOURCE_ORDER, ...REFINED_RESOURCE_ORDER]
      .map((id) => {
        const def = RESOURCES[id];
        const qty = this.crafting.getResourceCount(id);
        return `<span class="inv-pill" title="${def.name}"><i style="background:${def.color}"></i>${def.shortName} <b>${qty}</b></span>`;
      })
      .join('');

    this.bodyEl.innerHTML = '';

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
      if (this.crafting.buildings.length === 0) {
        this.bodyEl.innerHTML =
          '<p class="craft-empty">Aucune construction posée pour l’instant. Choisissez un objet ou une maison dans l’onglet Fabriquer !</p>';
        return;
      }
      const list = document.createElement('div');
      list.className = 'craft-list';
      for (const b of this.crafting.buildings) {
        const recipe = RECIPE_MAP[b.recipeId];
        if (!recipe) continue;
        const row = document.createElement('div');
        row.className = 'poi-item';
        row.innerHTML = `
          <div>
            <strong>${recipe.name}</strong>
            <small>x: ${Math.round(b.x)} · z: ${Math.round(b.z)}</small>
          </div>
          <div style="display:flex;gap:6px">
            <button class="poi-tp" data-act="go">Y aller</button>
            <button class="poi-tp danger" data-act="del" title="Rembourse 100 % des matériaux">Retirer</button>
          </div>
        `;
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

    // Recipes tab with trade filter chips
    const filterRow = document.createElement('div');
    filterRow.className = 'filter-row';
    const filters: { id: TradeId | 'all'; label: string }[] = [
      { id: 'all', label: 'Tout' },
      ...TRADES.map((t) => ({ id: t.id, label: t.name })),
    ];
    for (const f of filters) {
      const btn = document.createElement('button');
      btn.className = `filter-chip${this.tradeFilter === f.id ? ' active' : ''}`;
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        this.tradeFilter = f.id;
        this.render();
      });
      filterRow.appendChild(btn);
    }
    this.bodyEl.appendChild(filterRow);

    const list = document.createElement('div');
    list.className = 'craft-list';
    const shown = RECIPES.filter((r) => this.tradeFilter === 'all' || r.trade === this.tradeFilter);
    for (const r of shown) {
      const check = this.crafting.canCraft(r);
      const tDef = TRADES.find((t) => t.id === r.trade)!;
      const costHtml = Object.entries(r.cost)
        .map(([k, amt]) => {
          const rid = k as ResourceId;
          const have = this.crafting.getResourceCount(rid);
          const enough = have >= (amt || 0);
          return `<span class="cost-tag${enough ? ' ok' : ''}">${RESOURCES[rid].shortName} ${have}/${amt}</span>`;
        })
        .join('');
      const card = document.createElement('div');
      card.className = 'recipe-card';
      card.innerHTML = `
        <div class="trade-row">
          <div>
            <strong>${r.name}</strong>
            <small>${r.subtitle}</small>
            <div class="cost-row">
              <span class="trade-badge" style="border-color:${tDef.color};color:${tDef.color}">${tDef.name} Nv.${r.minLevel}</span>
              ${costHtml}
            </div>
          </div>
          <button class="craft-action${check.ok ? '' : ' disabled'}" ${check.ok ? '' : 'disabled'}>
            ${r.kind === 'placeable' ? 'Placer' : 'Fabriquer'}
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
