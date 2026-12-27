import * as THREE from 'three';
import { RECIPE_MAP, type CraftRecipe } from '../core/craftingData';
import { getTerrainHeight, getTerrainNormal, getWaterSurfaceHeight } from './terrainMath';
import type { ColliderCircle } from '../core/types';
import type { PlacedBuildingRecord } from '../gameplay/craftingSystem';
import type { MeshPart } from './assetsAndProps';

interface PlacedInstance {
  uid: string;
  recipeId: string;
  group: THREE.Group;
  collider?: ColliderCircle;
  light?: THREE.PointLight;
  baseLightIntensity: number;
}

/**
 * Manages player-constructed props & houses:
 * - Translucent emerald/coral 3D hologram ghost aligned to terrain slope/height
 * - Collision checks against water, steep cliffs & existing trees/houses
 * - Dynamic night-glowing PointLights for cabins, villas, campfires & lantern posts
 * - Clean removal/refund support
 */
export class BuildPlacementManager {
  public readonly group = new THREE.Group();
  public activeRecipe: CraftRecipe | null = null;
  public ghostRotY = 0;
  public canPlace = false;
  public ghostPos = new THREE.Vector3();

  private ghostGroup = new THREE.Group();
  private ghostMats: THREE.MeshBasicMaterial[] = [];
  private placed = new Map<string, PlacedInstance>();

  private validColor = new THREE.Color(0x4be8aa);
  private invalidColor = new THREE.Color(0xf06277);

  constructor(
    private getModelParts: (key: string) => MeshPart[] | undefined,
    private worldColliders: ColliderCircle[]
  ) {
    this.group.name = 'Player_Constructions';
    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);
  }

  public startPlacement(recipe: CraftRecipe, playerYaw: number): void {
    this.cancelPlacement();
    if (recipe.kind !== 'placeable' || !recipe.modelKey) return;
    const parts = this.getModelParts(recipe.modelKey);
    if (!parts) return;

    this.activeRecipe = recipe;
    this.ghostRotY = playerYaw; // local -Z door faces toward Outa by default!

    const s = recipe.scale ?? 1.0;
    for (const p of parts) {
      const gm = new THREE.MeshBasicMaterial({
        color: this.validColor,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(p.geometry, gm);
      this.ghostGroup.add(mesh);
      this.ghostMats.push(gm);
    }
    this.ghostGroup.scale.setScalar(s);
    this.ghostGroup.visible = true;
  }

  public rotateGhost(deltaRad: number): void {
    this.ghostRotY += deltaRad;
  }

  public cancelPlacement(): void {
    this.activeRecipe = null;
    this.ghostGroup.visible = false;
    while (this.ghostGroup.children.length > 0) {
      this.ghostGroup.remove(this.ghostGroup.children[0]);
    }
    for (const m of this.ghostMats) m.dispose();
    this.ghostMats = [];
  }

  public spawnSaved(records: PlacedBuildingRecord[]): void {
    for (const rec of records) {
      const recipe = RECIPE_MAP[rec.recipeId];
      if (recipe) this.instantiate(rec, recipe);
    }
  }

  public instantiate(rec: PlacedBuildingRecord, recipe: CraftRecipe): void {
    if (!recipe.modelKey) return;
    const parts = this.getModelParts(recipe.modelKey);
    if (!parts) return;

    const g = new THREE.Group();
    const y = getTerrainHeight(rec.x, rec.z);
    g.position.set(rec.x, y + (recipe.yOffset ?? -0.08), rec.z);
    g.rotation.y = rec.rotY;
    g.scale.setScalar(recipe.scale ?? 1.0);

    for (const p of parts) {
      let mat = p.material;
      if (recipe.id === 'build_guard_post') {
        const mn = (mat.name || '').toLowerCase();
        if (mn.includes('banner') || mn.includes('glow')) {
          mat = mat.clone();
          mat.color.setHex(0x3ce0aa);
          if (mn.includes('glow')) {
            mat.emissive.setHex(0x3ce0aa);
            mat.emissiveIntensity = 1.05;
          }
        }
      }
      const mesh = new THREE.Mesh(p.geometry, mat);
      mesh.castShadow = !p.isFoliage && !p.isFlower;
      mesh.receiveShadow = true;
      g.add(mesh);
    }

    let light: THREE.PointLight | undefined;
    let baseLightIntensity = 0;
    if (recipe.hasNightLight) {
      baseLightIntensity = recipe.lightIntensity ?? 3.8;
      light = new THREE.PointLight(recipe.lightColor ?? 0xffc668, 0, 18, 1.5);
      light.position.set(0, recipe.lightY ?? 2.2, 0.8);
      g.add(light);
    }

    let collider: ColliderCircle | undefined;
    if ((recipe.colliderRadius ?? 0) > 0.1) {
      collider = { x: rec.x, z: rec.z, r: recipe.colliderRadius! };
      this.worldColliders.push(collider);
    }

    this.group.add(g);
    this.placed.set(rec.uid, { uid: rec.uid, recipeId: rec.recipeId, group: g, collider, light, baseLightIntensity });
  }

  public remove(uid: string): void {
    const inst = this.placed.get(uid);
    if (!inst) return;
    this.group.remove(inst.group);
    if (inst.collider) {
      const idx = this.worldColliders.indexOf(inst.collider);
      if (idx >= 0) this.worldColliders.splice(idx, 1);
    }
    this.placed.delete(uid);
  }

  public update(elapsed: number, playerPos: THREE.Vector3, camYaw: number, dayFactor: number): void {
    // 1. Update warm cozy night lights on player houses, lanterns & campfires!
    const nightGlow = Math.max(0, Math.min(1, 1.08 - dayFactor * 1.35));
    for (const inst of this.placed.values()) {
      if (inst.light) {
        const flicker = inst.recipeId === 'build_campfire' ? 0.85 + Math.sin(elapsed * 9.5) * 0.15 : 1.0;
        inst.light.intensity = inst.baseLightIntensity * (0.18 + nightGlow * 1.15) * flicker;
      }
    }

    // 2. Update 3D placement ghost in front of Outa
    if (!this.activeRecipe) return;
    const rad = Math.max(1.2, this.activeRecipe.colliderRadius ?? 1.2);
    const dist = Math.max(4.4, rad + 3.2);
    const gx = playerPos.x - Math.sin(camYaw) * dist;
    const gz = playerPos.z - Math.cos(camYaw) * dist;
    const gy = getTerrainHeight(gx, gz);
    const wY = getWaterSurfaceHeight(gx, gz);
    const [, ny] = getTerrainNormal(gx, gz);

    this.ghostPos.set(gx, gy, gz);
    this.ghostGroup.position.set(gx, gy + (this.activeRecipe.yOffset ?? -0.08), gz);
    this.ghostGroup.rotation.y = this.ghostRotY;

    // Validate placement (dry land, gentle slope, clear of player & big solid props)
    let ok = ny > 0.78 && (wY === null || gy > wY + 0.18);
    if (ok && rad > 0.2) {
      for (const c of this.worldColliders) {
        const minD = rad + c.r * 0.75;
        if ((gx - c.x) ** 2 + (gz - c.z) ** 2 < minD * minD) {
          ok = false;
          break;
        }
      }
    }
    this.canPlace = ok;
    const col = ok ? this.validColor : this.invalidColor;
    const pulse = 0.45 + Math.sin(elapsed * 5.0) * 0.12;
    for (const m of this.ghostMats) {
      m.color.copy(col);
      m.opacity = pulse;
    }
  }
}
