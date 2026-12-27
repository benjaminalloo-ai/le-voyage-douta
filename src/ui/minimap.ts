import { getPathFactor, getTerrainHeight, getWaterSurfaceHeight, WORLD_HALF, WORLD_SIZE } from '../world/terrainMath';
import type { PlacedBuildingRecord } from '../gameplay/craftingSystem';
import type { AnimalEntity, EnemyTribe, VillagerEntity } from '../gameplay/tribeAndWildlife';
import { RECIPE_MAP } from '../core/craftingData';

/**
 * V6 Antique Parchment Compass Rose Minimap (matching target adventure aesthetic!):
 * Pre-renders the 1 km² terrain in weathered sepia-parchment cartography tones,
 * masks it seamlessly under the carved wood/stone compass_frame.png bezel (N/E/S/O),
 * and overlays live player chevron, buildings, gold crates, wildlife, villagers & rival tribe diamonds.
 * Includes a dynamic quest objective strip directly underneath.
 */
export class GtaMinimap {
  public readonly container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private terrainCanvas: HTMLCanvasElement;
  private objectiveEl: HTMLElement;
  private expanded = false;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'gta-minimap parchment-compass';
    this.container.id = 'gta-minimap';
    this.container.title = 'Carte tactique (M)';

    this.canvas = document.createElement('canvas');
    this.canvas.width = 240;
    this.canvas.height = 240;
    const dialWrap = document.createElement('div');
    dialWrap.className = 'mm-dial-wrap';
    dialWrap.appendChild(this.canvas);
    this.container.appendChild(dialWrap);
    this.ctx = this.canvas.getContext('2d')!;

    // Antique hand-painted compass bezel image with transparent window!
    const bezel = document.createElement('img');
    bezel.className = 'mm-bezel';
    bezel.src = './icons/compass_frame.png';
    bezel.alt = '';
    bezel.draggable = false;
    this.container.appendChild(bezel);

    // Quest objective strip docked directly below the compass rose (just like reference image!)
    this.objectiveEl = document.createElement('div');
    this.objectiveEl.className = 'quest-strip';
    this.objectiveEl.id = 'quest-strip';
    this.objectiveEl.innerHTML = `<span class="q-diamond">◆</span> <span id="quest-text">Explorer la Forêt Ancienne</span>`;
    parent.appendChild(this.container);
    parent.appendChild(this.objectiveEl);

    this.terrainCanvas = this.bakeParchmentTerrain(256);

    this.container.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleExpand();
    });
  }

  public setObjective(text: string): void {
    const span = this.objectiveEl.querySelector('#quest-text');
    if (span && span.textContent !== text) span.textContent = text;
  }

  public toggleExpand(): void {
    this.expanded = !this.expanded;
    this.container.classList.toggle('expanded', this.expanded);
  }

  private bakeParchmentTerrain(res: number): HTMLCanvasElement {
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
        let r = 166;
        let g = 136;
        let b = 98;
        if (wy !== null && h < wy) {
          // Muted antique teal-sepia water
          const depth = Math.min(1, (wy - h) / 3.5);
          r = Math.round(112 - depth * 28);
          g = Math.round(126 - depth * 22);
          b = Math.round(114 - depth * 12);
        } else {
          // Hand-drawn sepia elevation shading + warm parchment trail lines
          const elev = Math.min(1, Math.max(0, (h - 2) / 34));
          const contour = Math.sin(h * 1.45) > 0.88 ? -16 : 0;
          r = Math.round(176 - elev * 38 + p * 34 + contour);
          g = Math.round(145 - elev * 34 + p * 26 + contour);
          b = Math.round(104 - elev * 26 + p * 12 + contour);
        }
        const idx = (j * res + i) * 4;
        img.data[idx] = Math.max(0, Math.min(255, r));
        img.data[idx + 1] = Math.max(0, Math.min(255, g));
        img.data[idx + 2] = Math.max(0, Math.min(255, b));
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
    enemyTribes: EnemyTribe[],
    remotePeers?: { x: number; z: number; name: string }[]
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const spanMeters = this.expanded ? 420 : 185;
    const half = spanMeters * 0.5;
    const toMap = (wx: number, wz: number): [number, number] => [
      ((wx - (px - half)) / spanMeters) * w,
      ((wz - (pz - half)) / spanMeters) * h,
    ];

    const sx = ((px - half + WORLD_HALF) / WORLD_SIZE) * this.terrainCanvas.width;
    const sy = ((pz - half + WORLD_HALF) / WORLD_SIZE) * this.terrainCanvas.height;
    const sw = (spanMeters / WORLD_SIZE) * this.terrainCanvas.width;
    ctx.fillStyle = '#9c7f5a';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(this.terrainCanvas, sx, sy, sw, sw, 0, 0, w, h);

    // Friendly buildings & crates (inked wood & gold)
    for (const b of buildings) {
      const [bx, bz] = toMap(b.x, b.z);
      const isCrate = RECIPE_MAP[b.recipeId]?.isStorageCrate;
      ctx.fillStyle = isCrate ? '#f5c758' : '#32966d';
      ctx.strokeStyle = '#382516';
      ctx.lineWidth = 1.8;
      const sz = isCrate ? 7 : 9;
      ctx.fillRect(bx - sz / 2, bz - sz / 2, sz, sz);
      ctx.strokeRect(bx - sz / 2, bz - sz / 2, sz, sz);
    }

    // Wildlife inked sepia dots
    ctx.fillStyle = 'rgba(84, 52, 24, 0.72)';
    for (const a of animals) {
      const [ax, az] = toMap(a.x, a.z);
      if (ax < 0 || ax > w || az < 0 || az > h) continue;
      ctx.beginPath();
      ctx.arc(ax, az, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Friendly (azure-emerald) & enemy (crimson) villagers
    for (const v of villagers) {
      const [vx, vz] = toMap(v.x, v.z);
      if (vx < 0 || vx > w || vz < 0 || vz > h) continue;
      ctx.fillStyle = v.tribeId === 0 ? '#2eb8e6' : '#d63344';
      ctx.strokeStyle = '#2d1c10';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(vx, vz, v.tribeId === 0 ? 4.4 : 5.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Enemy Tribe HQs pinned inside circular dial bezel!
    const pulse = 1.0 + Math.sin(elapsed * 5.0) * 0.22;
    const maxR = w * 0.41;
    for (const t of enemyTribes) {
      if (!t.alive) continue;
      let [ex, ez] = toMap(t.hqX, t.hqZ);
      const dx = ex - w / 2;
      const dy = ez - h / 2;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        ex = w / 2 + (dx / dist) * maxR;
        ez = h / 2 + (dy / dist) * maxR;
      }
      ctx.fillStyle = t.color;
      ctx.strokeStyle = '#fff3d4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const r = 7.2 * pulse;
      ctx.moveTo(ex, ez - r);
      ctx.lineTo(ex + r, ez);
      ctx.lineTo(ex, ez + r);
      ctx.lineTo(ex - r, ez);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Remote multiplayer friends (glowing cyan markers)
    if (remotePeers && remotePeers.length > 0) {
      for (const rp of remotePeers) {
        let [rx, rz] = toMap(rp.x, rp.z);
        const dx = rx - w / 2;
        const dy = rz - h / 2;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          rx = w / 2 + (dx / dist) * maxR;
          rz = h / 2 + (dy / dist) * maxR;
        }
        ctx.fillStyle = '#42e8ff';
        ctx.strokeStyle = '#0f2d38';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rx, rz, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Crisp sky-blue player arrow centered facing yaw (exact match to target image!)
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#99ccff';
    ctx.strokeStyle = '#241a10';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(9, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
