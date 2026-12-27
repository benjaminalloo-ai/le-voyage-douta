import { getPathFactor, getTerrainHeight, getWaterSurfaceHeight, WORLD_HALF, WORLD_SIZE } from '../world/terrainMath';
import type { PlacedBuildingRecord } from '../gameplay/craftingSystem';
import type { AnimalEntity, EnemyTribe, VillagerEntity } from '../gameplay/tribeAndWildlife';
import { RECIPE_MAP } from '../core/craftingData';

/**
 * Crisp GTA-style rotating/north-up radar minimap!
 * Pre-renders the 1 km² valley terrain, rivers, lakes & exploration paths onto an offscreen canvas once,
 * then overlays live player chevron, buildings, crates, villagers, wildlife & enemy tribe HQs/raiders.
 * Click/tap or press M to expand into full tactical view.
 */
export class GtaMinimap {
  public readonly container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private terrainCanvas: HTMLCanvasElement;
  private expanded = false;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'gta-minimap';
    this.container.id = 'gta-minimap';
    this.container.title = 'Carte tactique (M)';

    this.canvas = document.createElement('canvas');
    this.canvas.width = 240;
    this.canvas.height = 240;
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    const label = document.createElement('div');
    label.className = 'mm-n';
    label.textContent = 'N';
    this.container.appendChild(label);

    parent.appendChild(this.container);
    this.terrainCanvas = this.bakeTerrainCanvas(256);

    this.container.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleExpand();
    });
  }

  public toggleExpand(): void {
    this.expanded = !this.expanded;
    this.container.classList.toggle('expanded', this.expanded);
  }

  private bakeTerrainCanvas(res: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = res;
    c.height = res;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(res, res);
    for (let j = 0; j < res; j++) {
      const z = -WORLD_HALF + (j / (res - 1)) * WORLD_SIZE;
      for (let i = 0; i < res; i++) {
        const x = -WORLD_HALF + (i / (res - 1)) * WORLD_SIZE;
        const h = getTerrainHeight(x, z);
        const wy = getWaterSurfaceHeight(x, z);
        const p = getPathFactor(x, z);
        let r = 56;
        let g = 92;
        let b = 52;
        if (wy !== null && h < wy) {
          const depth = Math.min(1, (wy - h) / 3.5);
          r = 40 - depth * 18;
          g = 126 - depth * 36;
          b = 158 - depth * 18;
        } else {
          const elev = Math.min(1, Math.max(0, (h - 2) / 34));
          r = Math.round(58 + elev * 72 + p * 68);
          g = Math.round(98 + elev * 46 + p * 36);
          b = Math.round(52 + elev * 44 + p * 12);
        }
        const idx = (j * res + i) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  public render(
    px: number,
    pz: number,
    playerYaw: number,
    elapsed: number,
    buildings: PlacedBuildingRecord[],
    villagers: VillagerEntity[],
    animals: AnimalEntity[],
    enemyTribes: EnemyTribe[]
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // Zoomed radar around player (small mode) vs wide tactical map (expanded)
    const spanMeters = this.expanded ? 420 : 175;
    const half = spanMeters * 0.5;
    const toMap = (wx: number, wz: number): [number, number] => [
      ((wx - (px - half)) / spanMeters) * w,
      ((wz - (pz - half)) / spanMeters) * h,
    ];

    // Blit pre-baked terrain slice cleanly
    const sx = ((px - half + WORLD_HALF) / WORLD_SIZE) * this.terrainCanvas.width;
    const sy = ((pz - half + WORLD_HALF) / WORLD_SIZE) * this.terrainCanvas.height;
    const sw = (spanMeters / WORLD_SIZE) * this.terrainCanvas.width;
    ctx.fillStyle = '#1b2c2a';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(this.terrainCanvas, sx, sy, sw, sw, 0, 0, w, h);

    // Soft tactical grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Friendly buildings & storage crates
    for (const b of buildings) {
      const [bx, bz] = toMap(b.x, b.z);
      const isCrate = RECIPE_MAP[b.recipeId]?.isStorageCrate;
      ctx.fillStyle = isCrate ? '#f5c758' : '#4ce3a8';
      ctx.strokeStyle = '#0e1e18';
      ctx.lineWidth = 1.6;
      const sz = isCrate ? 6 : 8;
      ctx.fillRect(bx - sz / 2, bz - sz / 2, sz, sz);
      ctx.strokeRect(bx - sz / 2, bz - sz / 2, sz, sz);
    }

    // Wildlife dots
    ctx.fillStyle = 'rgba(255, 206, 128, 0.78)';
    for (const a of animals) {
      const [ax, az] = toMap(a.x, a.z);
      if (ax < 0 || ax > w || az < 0 || az > h) continue;
      ctx.beginPath();
      ctx.arc(ax, az, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Friendly & enemy villagers
    for (const v of villagers) {
      const [vx, vz] = toMap(v.x, v.z);
      if (vx < 0 || vx > w || vz < 0 || vz > h) continue;
      ctx.fillStyle = v.tribeId === 0 ? '#55e0ff' : '#ff4c5e';
      ctx.beginPath();
      ctx.arc(vx, vz, v.tribeId === 0 ? 4.2 : 4.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy Tribe HQs — always pinned to bezel if off-screen so player can track objective!
    const pulse = 1.0 + Math.sin(elapsed * 5.0) * 0.25;
    for (const t of enemyTribes) {
      if (!t.alive) continue;
      let [ex, ez] = toMap(t.hqX, t.hqZ);
      const pad = 12;
      ex = Math.max(pad, Math.min(w - pad, ex));
      ez = Math.max(pad, Math.min(h - pad, ez));
      ctx.fillStyle = t.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const r = 7 * pulse;
      ctx.moveTo(ex, ez - r);
      ctx.lineTo(ex + r, ez);
      ctx.lineTo(ex, ez + r);
      ctx.lineTo(ex - r, ez);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Outa player chevron centered facing yaw
    ctx.save();
    ctx.translate(w / 2, h / 2);
    // +Z is down on map canvas, +X is right -> heading angle = atan2(dx, dz) => rotate by -playerYaw + PI
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#ffe078';
    ctx.strokeStyle = '#18241d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
