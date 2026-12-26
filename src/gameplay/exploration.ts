import { POINTS_OF_INTEREST } from '../world/terrainMath';
import type { PointOfInterest, SpeciesEntry, WorldState } from '../core/types';

const STORAGE_KEY = 'le-voyage-douta-discovered-v2';

export const SPECIES_CATALOG: SpeciesEntry[] = [
  { id: 'oak', name: 'Chêne Millénaire', icon: '🌳', subtitle: 'Feuillage dense sculpté et écorce profonde' },
  { id: 'willow', name: 'Saule Pleureur', icon: '🌿', subtitle: 'Longs rideaux verts frôlant l’eau calme' },
  { id: 'maple', name: 'Érable d’Automne', icon: '🍁', subtitle: 'Cime cuivrée illuminant les clairières' },
  { id: 'water_lily', name: 'Nénuphar Lotus', icon: '🪷', subtitle: 'Fleur rose posée sur les ondes du lac' },
  { id: 'chanterelle', name: 'Chanterelle Dorée', icon: '🍄', subtitle: 'Champignon d’or niché dans l’humus humide' },
  { id: 'lavender', name: 'Prairie de Lavandes', icon: '🪻', subtitle: 'Nappe violette où dansent les papillons' },
  { id: 'rainbow', name: 'Arc-en-ciel', icon: '🌈', subtitle: 'Arche de lumière après une averse' },
  { id: 'fireflies', name: 'Lucioles d’Été', icon: '✨', subtitle: 'Lueurs dorées à la tombée de la nuit' },
];

export class ExplorationSystem {
  public readonly discovered = new Set<string>();
  public readonly speciesFound = new Set<string>();
  public activePoi: PointOfInterest | null = null;

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('le-voyage-douta-discovered-v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const id of parsed) this.discovered.add(id);
        } else if (parsed && typeof parsed === 'object') {
          for (const id of parsed.pois || []) this.discovered.add(id);
          for (const id of parsed.species || []) this.speciesFound.add(id);
        }
      }
    } catch {
      // Ignore storage errors
    }
    this.discovered.add('spawn_clearing');
    this.speciesFound.add('oak');
  }

  public update(
    x: number,
    z: number,
    state?: WorldState,
    dayFactor = 1
  ): { nearby: PointOfInterest | null; newlyDiscovered: PointOfInterest | null; newlySpecies: SpeciesEntry | null } {
    let closest: PointOfInterest | null = null;
    let minDist = 1e9;
    let newlyDiscovered: PointOfInterest | null = null;
    let newlySpecies: SpeciesEntry | null = null;

    for (const poi of POINTS_OF_INTEREST) {
      const d = Math.hypot(x - poi.x, z - poi.z);
      if (d < poi.radius && d < minDist) {
        minDist = d;
        closest = poi;
      }
      if (d < poi.radius * 0.8 && !this.discovered.has(poi.id)) {
        this.discovered.add(poi.id);
        newlyDiscovered = poi;
        this.save();
      }
    }

    // Auto-log nature herbarium entries when visiting matching biomes/moments
    const tryLog = (id: string, cond: boolean) => {
      if (!newlySpecies && cond && !this.speciesFound.has(id)) {
        this.speciesFound.add(id);
        newlySpecies = SPECIES_CATALOG.find((s) => s.id === id) || null;
        this.save();
      }
    };
    tryLog('willow', Math.hypot(x - 16, z - 108) < 28);
    tryLog('maple', Math.hypot(x + 92, z - 116) < 28 || Math.hypot(x + 18, z - 24) < 12);
    tryLog('water_lily', Math.hypot(x - 52, z - 82) < 42);
    tryLog('chanterelle', Math.hypot(x + 42, z + 48) < 22);
    tryLog('lavender', Math.hypot(x + 102, z - 128) < 28);
    if (state) {
      tryLog('rainbow', state.rainbowStrength > 0.25);
      tryLog('fireflies', dayFactor < 0.22 && state.snowAmount < 0.2);
    }

    this.activePoi = closest;
    return { nearby: closest, newlyDiscovered, newlySpecies };
  }

  public discover(poi: PointOfInterest): boolean {
    if (this.discovered.has(poi.id)) return false;
    this.discovered.add(poi.id);
    this.save();
    return true;
  }

  private save(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ pois: Array.from(this.discovered), species: Array.from(this.speciesFound) })
      );
    } catch {
      // Ignore storage errors
    }
  }
}
