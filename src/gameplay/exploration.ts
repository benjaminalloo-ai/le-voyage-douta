import { POINTS_OF_INTEREST } from '../world/terrainMath';
import type { PointOfInterest } from '../core/types';

const STORAGE_KEY = 'le-voyage-douta-discovered-v1';

export class ExplorationSystem {
  public readonly discovered = new Set<string>();
  public activePoi: PointOfInterest | null = null;

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const list = JSON.parse(raw) as string[];
        for (const id of list) this.discovered.add(id);
      }
    } catch {
      // Ignore storage errors
    }
    this.discovered.add('spawn_clearing');
  }

  public update(x: number, z: number): { nearby: PointOfInterest | null; newlyDiscovered: PointOfInterest | null } {
    let closest: PointOfInterest | null = null;
    let minDist = 1e9;
    let newlyDiscovered: PointOfInterest | null = null;

    for (const poi of POINTS_OF_INTEREST) {
      const d = Math.hypot(x - poi.x, z - poi.z);
      if (d < poi.radius && d < minDist) {
        minDist = d;
        closest = poi;
      }
      if (d < poi.radius * 0.78 && !this.discovered.has(poi.id)) {
        this.discovered.add(poi.id);
        newlyDiscovered = poi;
        this.save();
      }
    }
    this.activePoi = closest;
    return { nearby: closest, newlyDiscovered };
  }

  public discover(poi: PointOfInterest): boolean {
    if (this.discovered.has(poi.id)) return false;
    this.discovered.add(poi.id);
    this.save();
    return true;
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(this.discovered)));
    } catch {
      // Ignore storage errors
    }
  }
}
