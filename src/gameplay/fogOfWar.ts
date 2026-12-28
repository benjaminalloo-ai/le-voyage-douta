import { WORLD_HALF, WORLD_SIZE } from '../world/terrainMath';

/**
 * Lightweight 80x80 Fog of War grid (only 6.4 KB!).
 * Unexplored zones render pitch black on both the compass minimap and full-world map.
 * Persisted cleanly inside FullGameSave.exploration.fog as compact base64!
 */
export class FogOfWarSystem {
  public readonly res = 80;
  private grid: Uint8Array;
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dirty = true;
  private revealedCount = 0;

  constructor() {
    this.grid = new Uint8Array(this.res * this.res);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.res;
    this.canvas.height = this.res;
    this.ctx = this.canvas.getContext('2d')!;
    this.clear();
  }

  public clear(): void {
    this.grid.fill(0);
    this.revealedCount = 0;
    this.dirty = true;
  }

  public getExploredPercent(): number {
    return Math.min(100, Math.round((this.revealedCount / this.grid.length) * 100));
  }

  public isExplored(wx: number, wz: number): boolean {
    const gx = Math.floor(((wx + WORLD_HALF) / WORLD_SIZE) * this.res);
    const gz = Math.floor(((wz + WORLD_HALF) / WORLD_SIZE) * this.res);
    if (gx < 0 || gz < 0 || gx >= this.res || gz >= this.res) return false;
    return this.grid[gz * this.res + gx] > 0;
  }

  public reveal(wx: number, wz: number, radiusMeters: number): boolean {
    const cellM = WORLD_SIZE / this.res;
    const cx = ((wx + WORLD_HALF) / WORLD_SIZE) * this.res;
    const cz = ((wz + WORLD_HALF) / WORLD_SIZE) * this.res;
    const radCells = Math.max(1, radiusMeters / cellM);
    const rCeil = Math.ceil(radCells);
    const rSq = radCells * radCells;
    const minX = Math.max(0, Math.floor(cx - rCeil));
    const maxX = Math.min(this.res - 1, Math.ceil(cx + rCeil));
    const minZ = Math.max(0, Math.floor(cz - rCeil));
    const maxZ = Math.min(this.res - 1, Math.ceil(cz + rCeil));

    let changed = false;
    for (let gz = minZ; gz <= maxZ; gz++) {
      const dz = gz + 0.5 - cz;
      for (let gx = minX; gx <= maxX; gx++) {
        const dx = gx + 0.5 - cx;
        const dSq = dx * dx + dz * dz;
        if (dSq > rSq) continue;
        const idx = gz * this.res + gx;
        // Soft edge alpha (2 = fully clear, 1 = hazy explored fringe)
        const val = dSq < rSq * 0.68 ? 2 : 1;
        if (this.grid[idx] < val) {
          if (this.grid[idx] === 0) this.revealedCount++;
          this.grid[idx] = val;
          changed = true;
        }
      }
    }
    if (changed) this.dirty = true;
    return changed;
  }

  public updateCanvas(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const img = this.ctx.createImageData(this.res, this.res);
    const d = img.data;
    for (let i = 0; i < this.grid.length; i++) {
      const v = this.grid[i];
      const p = i * 4;
      d[p] = 5;
      d[p + 1] = 7;
      d[p + 2] = 9;
      d[p + 3] = v === 2 ? 0 : v === 1 ? 115 : 255;
    }
    this.ctx.putImageData(img, 0, 0);
  }

  public serialize(): string {
    let bin = '';
    for (let i = 0; i < this.grid.length; i++) {
      bin += this.grid[i] === 2 ? '2' : this.grid[i] === 1 ? '1' : '0';
    }
    return bin;
  }

  public deserialize(raw?: string): void {
    this.clear();
    if (!raw || raw.length !== this.grid.length) return;
    for (let i = 0; i < this.grid.length; i++) {
      const ch = raw.charCodeAt(i) - 48;
      const v = ch >= 2 ? 2 : ch === 1 ? 1 : 0;
      this.grid[i] = v;
      if (v > 0) this.revealedCount++;
    }
    this.dirty = true;
  }
}
