import {
  getBiome,
  getPathFactor,
  getTerrainHeight,
  getWaterSurfaceHeight,
  IS_NAMAQUALAND,
  ISLANDS,
  POINTS_OF_INTEREST,
  WATER_Y_OCEAN,
  WORLD_HALF,
  WORLD_SIZE,
} from '../world/terrainMath';
import type { PlacedBuildingRecord } from '../gameplay/craftingSystem';
import type { AnimalEntity, EnemyTribe, VillagerEntity } from '../gameplay/tribeAndWildlife';
import type { FogOfWarSystem } from '../gameplay/fogOfWar';
import { RECIPE_MAP } from '../core/craftingData';

/**
 * V11 Detailed Multi-Biome Minimap + Full-World Modal with Black Fog of War:
 * - Pre-renders crisp 320px biome-colored topographic terrain with NW hillshade relief & contour lines
 * - Composites FogOfWarSystem canvas so unexplored areas render pitch black (#050709)
 * - Displays crown icons for Town Centers (team-colored), upgraded building stars, crates,
 *   wildlife (in explored fog), villagers, MP friends, "% exploré" badge & clickable full-map modal (`M`)!
 */
export class GtaMinimap {
  public readonly container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private terrainCanvas: HTMLCanvasElement;
  private objectiveEl: HTMLElement;
  private pctBadge: HTMLElement;
  private fullModal: HTMLElement;
  private fullCanvas: HTMLCanvasElement;
  private fullCtx: CanvasRenderingContext2D;
  private expanded = false;
  private readonly zoomSpans = [120, 190, 280, 420, 620];
  private zoomIdx = 2; // 280m default
  public waypoint: { x: number; z: number } | null = null;
  private clearWpBtn: HTMLButtonElement;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'gta-minimap parchment-compass';
    this.container.id = 'gta-minimap';
    this.container.title = 'Carte détaillée du monde (M)';

    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 256;
    const dialWrap = document.createElement('div');
    dialWrap.className = 'mm-dial-wrap';
    dialWrap.appendChild(this.canvas);
    this.container.appendChild(dialWrap);
    this.ctx = this.canvas.getContext('2d')!;

    const bezel = document.createElement('img');
    bezel.className = 'mm-bezel';
    bezel.src = './icons/compass_frame.png';
    bezel.alt = '';
    bezel.draggable = false;
    this.container.appendChild(bezel);

    // Compact % explored badge on compass corner
    this.pctBadge = document.createElement('div');
    this.pctBadge.className = 'mm-pct-badge';
    this.pctBadge.id = 'mm-pct-badge';
    this.pctBadge.textContent = '0%';
    this.container.appendChild(this.pctBadge);

    // Minimap Zoom +/- bar
    const zoomBar = document.createElement('div');
    zoomBar.className = 'mm-zoom-bar';
    zoomBar.innerHTML = `
      <button type="button" class="mm-zoom-btn" id="mm-zoom-in" title="Zoomer la carte" aria-label="Zoomer la carte">+</button>
      <button type="button" class="mm-zoom-btn" id="mm-zoom-out" title="Dézoomer la carte" aria-label="Dézoomer la carte">−</button>
    `;
    zoomBar.querySelector('#mm-zoom-in')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.zoomIn();
    });
    zoomBar.querySelector('#mm-zoom-out')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.zoomOut();
    });
    this.container.appendChild(zoomBar);

    this.objectiveEl = document.createElement('div');
    this.objectiveEl.className = 'quest-strip';
    this.objectiveEl.id = 'quest-strip';
    this.objectiveEl.innerHTML = `<span class="q-diamond">◆</span> <span id="quest-text">Bâtir le Centre du Village</span>`;
    parent.appendChild(this.container);
    parent.appendChild(this.objectiveEl);

    // Full-world detailed map modal (1600x1600m)
    this.fullModal = document.createElement('div');
    this.fullModal.className = 'fullmap-modal hidden';
    this.fullModal.id = 'fullmap-modal';
    this.fullModal.innerHTML = `
      <div class="fullmap-card">
        <div class="fullmap-head">
          <div>
            <strong>${IS_NAMAQUALAND ? 'Réserve de Namaqualand · 1600 × 1600 m' : 'Carte d\'Exploration · 1600 × 1600 m'}</strong>
            <span class="fullmap-sub" id="fullmap-pct">0 % découvert · Touchez un lieu pour placer un repère</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="fullmap-clear-wp" id="fullmap-clear-wp" style="display:none">Effacer repère</button>
            <button type="button" class="fullmap-close" id="fullmap-close" aria-label="Fermer">✕</button>
          </div>
        </div>
        <div class="fullmap-canvas-wrap">
          <canvas id="fullmap-canvas" width="560" height="560" style="cursor:crosshair"></canvas>
        </div>
        <div class="fullmap-legend">
          ${
            IS_NAMAQUALAND
              ? `<span><i style="background:#c47a4c"></i>Plateau ocre</span>
                 <span><i style="background:#e29a3b"></i>Fleurs & Gazanias</span>
                 <span><i style="background:#8e5038"></i>Koppies granitiques</span>
                 <span><i style="background:#38a8a8"></i>Oasis</span>`
              : `<span><i style="background:#3e8442"></i>Forêt & Plaines</span>
                 <span><i style="background:#dfc068"></i>Désert & Oasis</span>
                 <span><i style="background:#26a6c7"></i>Océan & Îles</span>
                 <span><i style="background:#e6eff6"></i>Montagnes</span>`
          }
          <span><i style="background:#050709"></i>Inexploré</span>
          <span><i style="background:#ffcf40"></i>Repère</span>
          <span>♛ Centre du Village</span>
        </div>
      </div>
    `;
    parent.appendChild(this.fullModal);
    this.fullCanvas = this.fullModal.querySelector('#fullmap-canvas')!;
    this.fullCtx = this.fullCanvas.getContext('2d')!;
    this.clearWpBtn = this.fullModal.querySelector('#fullmap-clear-wp')!;
    this.clearWpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearWaypoint();
    });
    this.fullCanvas.addEventListener('click', (e) => {
      e.stopPropagation();
      const rect = this.fullCanvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const u = (e.clientX - rect.left) / rect.width;
      const v = (e.clientY - rect.top) / rect.height;
      const wx = -WORLD_HALF + u * WORLD_SIZE;
      const wz = -WORLD_HALF + v * WORLD_SIZE;
      this.setWaypoint(wx, wz);
    });
    this.fullModal.querySelector('#fullmap-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleExpand(false);
    });
    this.fullModal.addEventListener('click', (e) => {
      if (e.target === this.fullModal) this.toggleExpand(false);
    });

    this.terrainCanvas = this.bakeDetailedTerrain(320);

    this.container.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleExpand();
    });
  }

  public zoomIn(): void {
    this.zoomIdx = Math.max(0, this.zoomIdx - 1);
  }

  public zoomOut(): void {
    this.zoomIdx = Math.min(this.zoomSpans.length - 1, this.zoomIdx + 1);
  }

  public getSpanMeters(): number {
    return this.zoomSpans[this.zoomIdx];
  }

  public setWaypoint(x: number, z: number): void {
    this.waypoint = {
      x: Math.max(-WORLD_HALF + 12, Math.min(WORLD_HALF - 12, x)),
      z: Math.max(-WORLD_HALF + 12, Math.min(WORLD_HALF - 12, z)),
    };
    this.clearWpBtn.style.display = 'inline-flex';
  }

  public clearWaypoint(): void {
    this.waypoint = null;
    this.clearWpBtn.style.display = 'none';
  }

  public setObjective(text: string): void {
    const span = this.objectiveEl.querySelector('#quest-text');
    if (span && span.textContent !== text) span.textContent = text;
  }

  public toggleExpand(force?: boolean): void {
    this.expanded = force !== undefined ? force : !this.expanded;
    this.fullModal.classList.toggle('hidden', !this.expanded);
    this.container.classList.toggle('expanded', this.expanded);
  }

  public isExpanded(): boolean {
    return this.expanded;
  }

  private bakeDetailedTerrain(res: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = res;
    c.height = res;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(res, res);
    const stepM = WORLD_SIZE / res;

    for (let j = 0; j < res; j++) {
      const z = -WORLD_HALF + (j / (res - 1)) * WORLD_SIZE;
      for (let i = 0; i < res; i++) {
        const x = -WORLD_HALF + (i / (res - 1)) * WORLD_SIZE;
        const h = getTerrainHeight(x, z);
        const hE = getTerrainHeight(x + stepM, z);
        const hS = getTerrainHeight(x, z + stepM);
        const shade = Math.max(-0.32, Math.min(0.32, ((h - hE) + (h - hS)) * 0.085));
        const wy = getWaterSurfaceHeight(x, z);
        const p = getPathFactor(x, z);
        const biome = getBiome(x, z);

        let r = 82;
        let g = 132;
        let b = 76;

        if (wy !== null && h < wy) {
          const depth = Math.min(1, (wy - h) / 4.2);
          if (wy === WATER_Y_OCEAN) {
            // Tropical turquoise shallows -> deep ocean sapphire!
            r = 46 * (1 - depth) + 16 * depth;
            g = 194 * (1 - depth) + 74 * depth;
            b = 204 * (1 - depth) + 132 * depth;
          } else {
            // Fresh emerald river / oasis / lake
            r = 58 * (1 - depth) + 24 * depth;
            g = 166 * (1 - depth) + 102 * depth;
            b = 162 * (1 - depth) + 124 * depth;
          }
        } else if (IS_NAMAQUALAND) {
          if (biome === 'meadow') {
            r = 216; g = 152; b = 68;
          } else if (biome === 'highland') {
            r = 148; g = 88; b = 62;
          } else if (biome === 'bank') {
            r = 204; g = 176; b = 126;
          } else {
            r = 196; g = 122; b = 76;
          }
          const contour = Math.abs((h % 8) - 4) > 3.68 ? -16 : 0;
          if (p > 0.15) {
            r = r * (1 - p * 0.68) + 234 * p * 0.68;
            g = g * (1 - p * 0.68) + 196 * p * 0.68;
            b = b * (1 - p * 0.68) + 138 * p * 0.68;
          }
          const sMult = 1 + shade;
          r = r * sMult + contour;
          g = g * sMult + contour;
          b = b * sMult + contour;
        } else {
          if (biome === 'desert') {
            r = 228; g = 186; b = 104;
          } else if (biome === 'beach') {
            r = 236; g = 216; b = 162;
          } else if (biome === 'snow_mountain') {
            const rockMix = h > 62 ? 0.25 : 0.0;
            r = 232 * (1 - rockMix) + 136 * rockMix;
            g = 240 * (1 - rockMix) + 144 * rockMix;
            b = 248 * (1 - rockMix) + 158 * rockMix;
          } else if (biome === 'highland') {
            r = 98; g = 126; b = 82;
          } else if (biome === 'meadow') {
            r = 114; g = 168; b = 76;
          } else if (biome === 'bank') {
            r = 170; g = 152; b = 116;
          } else {
            r = 62; g = 116; b = 64;
          }

          // Topographic contour lines every 8m
          const contour = Math.abs((h % 8) - 4) > 3.68 ? -16 : 0;
          // Sunlit trail lines
          if (p > 0.15) {
            r = r * (1 - p * 0.72) + 214 * p * 0.72;
            g = g * (1 - p * 0.72) + 178 * p * 0.72;
            b = b * (1 - p * 0.72) + 122 * p * 0.72;
          }
          // Apply NW directional hillshade
          const sMult = 1 + shade;
          r = r * sMult + contour;
          g = g * sMult + contour;
          b = b * sMult + contour;
        }

        const idx = (j * res + i) * 4;
        img.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
        img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  private drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke = '#101418'): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.65);
    ctx.lineTo(-r * 1.05, -r * 0.45);
    ctx.lineTo(-r * 0.4, r * 0.1);
    ctx.lineTo(0, -r * 0.85);
    ctx.lineTo(r * 0.4, r * 0.1);
    ctx.lineTo(r * 1.05, -r * 0.45);
    ctx.lineTo(r, r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMarkers(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    toMap: (wx: number, wz: number) => [number, number],
    clampR: number | null,
    px: number,
    pz: number,
    playerYaw: number,
    elapsed: number,
    teamColor: string,
    fog: FogOfWarSystem,
    buildings: PlacedBuildingRecord[],
    villagers: VillagerEntity[],
    animals: AnimalEntity[],
    enemyTribes: EnemyTribe[],
    remotePeers?: { x: number; z: number; name: string }[]
  ): void {
    const pulse = 1.0 + Math.sin(elapsed * 5.0) * 0.18;

    const pin = (wx: number, wz: number): [number, number, boolean] => {
      let [mx, my] = toMap(wx, wz);
      let clamped = false;
      if (clampR !== null) {
        const dx = mx - w / 2;
        const dy = my - h / 2;
        const d = Math.hypot(dx, dy);
        if (d > clampR) {
          mx = w / 2 + (dx / d) * clampR;
          my = h / 2 + (dy / d) * clampR;
          clamped = true;
        }
      }
      return [mx, my, clamped];
    };

    // Animals (only visible in explored areas!)
    ctx.fillStyle = 'rgba(255, 224, 152, 0.72)';
    for (const a of animals) {
      if (!fog.isExplored(a.x, a.z)) continue;
      const [ax, az] = toMap(a.x, a.z);
      if (ax < 0 || ax > w || az < 0 || az > h) continue;
      ctx.beginPath();
      ctx.arc(ax, az, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Friendly buildings, upgrades & crates
    for (const b of buildings) {
      const recipe = RECIPE_MAP[b.recipeId];
      const [bx, bz] = toMap(b.x, b.z);
      if (bx < -8 || bx > w + 8 || bz < -8 || bz > h + 8) continue;
      if (recipe?.isTownCenter) {
        this.drawCrown(ctx, bx, bz, clampR ? 8.5 : 10.5, teamColor, '#ffffff');
      } else if (recipe?.isStorageCrate) {
        ctx.fillStyle = '#f5c758';
        ctx.strokeStyle = '#221a10';
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx - 3.5, bz - 3.5, 7, 7);
        ctx.strokeRect(bx - 3.5, bz - 3.5, 7, 7);
      } else {
        ctx.fillStyle = teamColor;
        ctx.strokeStyle = '#12181c';
        ctx.lineWidth = 1.6;
        const sz = (b.level ?? 1) >= 2 ? 9.5 : 8;
        ctx.fillRect(bx - sz / 2, bz - sz / 2, sz, sz);
        ctx.strokeRect(bx - sz / 2, bz - sz / 2, sz, sz);
        if ((b.level ?? 1) >= 2) {
          ctx.fillStyle = '#ffe07a';
          ctx.beginPath();
          ctx.arc(bx, bz, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Villagers (friendly always visible, enemies visible when explored)
    for (const v of villagers) {
      if (v.tribeId > 0 && !fog.isExplored(v.x, v.z)) continue;
      const [vx, vz] = toMap(v.x, v.z);
      if (vx < 0 || vx > w || vz < 0 || vz > h) continue;
      ctx.fillStyle = v.tribeId === 0 ? teamColor : '#eb4454';
      ctx.strokeStyle = '#0e1316';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(vx, vz, v.tribeId === 0 ? 4.0 : 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Enemy Town Centers (edge-pinned crowns so player always has tactical bearing!)
    for (const t of enemyTribes) {
      if (!t.alive) continue;
      const [ex, ez] = pin(t.hqX, t.hqZ);
      this.drawCrown(ctx, ex, ez, 7.6 * pulse, t.color, '#fff5dc');
    }

    // Remote multiplayer friends
    if (remotePeers && remotePeers.length > 0) {
      for (const rp of remotePeers) {
        const [rx, rz] = pin(rp.x, rp.z);
        ctx.fillStyle = '#42e8ff';
        ctx.strokeStyle = '#0f2d38';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rx, rz, 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Golden Waypoint Pin (clickable from full map!)
    if (this.waypoint) {
      const [wx, wy] = pin(this.waypoint.x, this.waypoint.z);
      ctx.save();
      ctx.translate(wx, wy);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#ffcf40';
      ctx.strokeStyle = '#241508';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.bezierCurveTo(-8, -7, -9, -18, 0, -18);
      ctx.bezierCurveTo(9, -18, 8, -7, 0, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -11, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player chevron in chosen team color!
    const [pScreenX, pScreenY] = toMap(px, pz);
    ctx.save();
    ctx.translate(pScreenX, pScreenY);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = teamColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  public render(
    px: number,
    pz: number,
    playerYaw: number,
    elapsed: number,
    teamColor: string,
    fog: FogOfWarSystem,
    buildings: PlacedBuildingRecord[],
    villagers: VillagerEntity[],
    animals: AnimalEntity[],
    enemyTribes: EnemyTribe[],
    remotePeers?: { x: number; z: number; name: string }[]
  ): void {
    fog.updateCanvas();
    const pct = fog.getExploredPercent();
    this.pctBadge.textContent = `${pct}%`;

    // 1. Compact Compass Minimap
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const spanMeters = this.getSpanMeters();
    const half = spanMeters * 0.5;
    const toMini = (wx: number, wz: number): [number, number] => [
      ((wx - (px - half)) / spanMeters) * w,
      ((wz - (pz - half)) / spanMeters) * h,
    ];

    const sx = ((px - half + WORLD_HALF) / WORLD_SIZE) * this.terrainCanvas.width;
    const sy = ((pz - half + WORLD_HALF) / WORLD_SIZE) * this.terrainCanvas.height;
    const sw = (spanMeters / WORLD_SIZE) * this.terrainCanvas.width;
    ctx.fillStyle = '#050709';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(this.terrainCanvas, sx, sy, sw, sw, 0, 0, w, h);

    // Composite Fog of War black shroud!
    const fx = ((px - half + WORLD_HALF) / WORLD_SIZE) * fog.res;
    const fy = ((pz - half + WORLD_HALF) / WORLD_SIZE) * fog.res;
    const fw = (spanMeters / WORLD_SIZE) * fog.res;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fog.canvas, fx, fy, fw, fw, 0, 0, w, h);

    this.drawMarkers(ctx, w, h, toMini, w * 0.41, px, pz, playerYaw, elapsed, teamColor, fog, buildings, villagers, animals, enemyTribes, remotePeers);

    // 2. Full-World Map Modal (`1600×1600 m`)
    if (this.expanded) {
      const pctEl = this.fullModal.querySelector('#fullmap-pct');
      if (pctEl) pctEl.textContent = `${pct} % découvert`;
      const fw2 = this.fullCanvas.width;
      const fh2 = this.fullCanvas.height;
      const fctx = this.fullCtx;
      fctx.clearRect(0, 0, fw2, fh2);
      fctx.fillStyle = '#050709';
      fctx.fillRect(0, 0, fw2, fh2);
      fctx.drawImage(this.terrainCanvas, 0, 0, fw2, fh2);
      fctx.imageSmoothingEnabled = true;
      fctx.drawImage(fog.canvas, 0, 0, fw2, fh2);

      const toFull = (wx: number, wz: number): [number, number] => [
        ((wx + WORLD_HALF) / WORLD_SIZE) * fw2,
        ((wz + WORLD_HALF) / WORLD_SIZE) * fh2,
      ];

      // Non-overlapping explored POI & island labels
      fctx.font = 'bold 10px system-ui, sans-serif';
      fctx.textAlign = 'center';
      const usedBoxes: [number, number, number, number][] = [];
      const tryLabel = (text: string, lx: number, ly: number, color = '#f8f2de') => {
        const tw = fctx.measureText(text).width + 8;
        const th = 14;
        const bx0 = lx - tw / 2;
        const by0 = ly - th;
        const bx1 = lx + tw / 2;
        const by1 = ly + 2;
        for (const [ox0, oy0, ox1, oy1] of usedBoxes) {
          if (bx0 < ox1 && bx1 > ox0 && by0 < oy1 && by1 > oy0) return;
        }
        usedBoxes.push([bx0, by0, bx1, by1]);
        fctx.fillStyle = 'rgba(8, 12, 16, 0.78)';
        fctx.beginPath();
        fctx.roundRect(bx0, by0, tw, th, 4);
        fctx.fill();
        fctx.fillStyle = color;
        fctx.fillText(text, lx, ly - 3);
      };
      // Prioritize outer biome landmarks & spawn first so major regions always read cleanly
      const priority = ['spawn_clearing', 'desert_oasis', 'golden_dunes', 'snow_summit', 'sunset_beach', 'palm_island', 'coral_island', 'treasure_island', 'grand_cascade', 'fern_cascade'];
      const sortedPois = [...POINTS_OF_INTEREST].sort((a, b) => {
        const ia = priority.indexOf(a.id);
        const ib = priority.indexOf(b.id);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      for (const poi of sortedPois) {
        if (!fog.isExplored(poi.x, poi.z)) continue;
        const [lx, ly] = toFull(poi.x, poi.z);
        tryLabel(poi.name.replace(/^L’|^La |^Le |^Les /, ''), lx, ly - 8);
      }
      // Subtle compass hint for undiscovered ocean islands & biomes
      fctx.fillStyle = 'rgba(255,255,255,0.48)';
      fctx.font = 'bold 12px system-ui, sans-serif';
      if (!fog.isExplored(0, -480)) fctx.fillText(IS_NAMAQUALAND ? '▲ Belvédère du Plateau' : '▲ Cimes enneigées', fw2 * 0.5, 42);
      if (!fog.isExplored(450, 0)) fctx.fillText(IS_NAMAQUALAND ? 'Oasis ▶' : 'Désert ▶', fw2 - 58, fh2 * 0.48);
      if (!fog.isExplored(-400, 480)) fctx.fillText(IS_NAMAQUALAND ? '▼ Jardins d’Éternelles' : '▼ Océan & Îles', fw2 * 0.44, fh2 - 22);
      fctx.font = 'bold 10px system-ui, sans-serif';
      for (const isl of ISLANDS) {
        if (!fog.isExplored(isl.x, isl.z)) continue;
        const [ix, iy] = toFull(isl.x, isl.z);
        tryLabel(isl.name, ix, iy + 18, '#b8f5ff');
      }

      this.drawMarkers(fctx, fw2, fh2, toFull, null, px, pz, playerYaw, elapsed, teamColor, fog, buildings, villagers, animals, enemyTribes, remotePeers);
    }
  }
}
