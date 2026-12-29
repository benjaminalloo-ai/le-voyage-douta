import * as THREE from 'three';
import { RECIPE_MAP, type CraftRecipe } from '../core/craftingData';
import { getTerrainHeight, getTerrainNormal, getWaterSurfaceHeight } from './terrainMath';
import type { ColliderCircle } from '../core/types';
import type { PlacedBuildingRecord } from '../gameplay/craftingSystem';
import { attachToonOutline, shouldOutlineWorldPart } from '../core/toonOutline';
import type { MeshPart } from './assetsAndProps';

interface PlacedInstance {
  uid: string;
  recipeId: string;
  level: number;
  buildProgress: number; // 0..1
  buildDuration: number; // seconds
  dustTimer: number;
  popTimer: number;
  x: number;
  z: number;
  group: THREE.Group;
  structGroup: THREE.Group;
  scaffoldGroup: THREE.Group | null;
  progressBarBg: THREE.Mesh;
  progressBarFill: THREE.Mesh;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  levelSprite: THREE.Sprite | null;
  teamMats: THREE.MeshStandardMaterial[];
  collider?: ColliderCircle;
  light?: THREE.PointLight;
  baseLightIntensity: number;
  baseScale: number;
}

function makeBarPair(width: number, colorHex: number): { bg: THREE.Mesh; fill: THREE.Mesh } {
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.14, 0.28),
    new THREE.MeshBasicMaterial({ color: 0x0b1114, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.18),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
  );
  fill.position.z = 0.01;
  bg.add(fill);
  bg.visible = false;
  return { bg, fill };
}

function makeLevelBadge(level: number, teamHex: number): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const col = '#' + teamHex.toString(16).padStart(6, '0');
  ctx.fillStyle = 'rgba(10, 18, 22, 0.86)';
  ctx.beginPath();
  ctx.roundRect(12, 8, 136, 48, 22);
  ctx.fill();
  ctx.strokeStyle = level >= 3 ? '#ffd86b' : col;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = level >= 3 ? '#ffe082' : '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Nv.${level} ${level >= 3 ? '★' : '▲'}`, 80, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(2.4, 0.96, 1);
  return sp;
}

/**
 * V11 Player-Constructed Buildings Manager:
 * - Translucent emerald/coral 3D placement ghost aligned to terrain
 * - Dynamic Team_Banner tinting matching the player's chosen team color!
 * - Progressive construction & upgrade animations using Blender `house_scaffold.glb`
 *   with duration scaled per building (4s..18s), rising mesh, dust FX & 3D progress bar!
 * - Level badges (`Nv.2 ▲`, `Nv.3 ★`), HP bars, and Town Center protection tracking.
 */
export class BuildPlacementManager {
  public readonly group = new THREE.Group();
  public activeRecipe: CraftRecipe | null = null;
  public ghostRotY = 0;
  public canPlace = false;
  public ghostPos = new THREE.Vector3();
  public teamColorHex = 0x28b88a;

  public onBuildingCompleted: ((uid: string, recipe: CraftRecipe, recX: number, recZ: number, level: number) => void) | null = null;
  public onDustFx: ((pos: THREE.Vector3, color: string) => void) | null = null;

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

  public setTeamColor(hexCss: string): void {
    const col = new THREE.Color(hexCss);
    this.teamColorHex = col.getHex();
    for (const inst of this.placed.values()) {
      for (const m of inst.teamMats) {
        m.color.copy(col);
        if (m.emissiveIntensity > 0) m.emissive.copy(col);
      }
      if (inst.level >= 2) {
        if (inst.levelSprite) inst.group.remove(inst.levelSprite);
        inst.levelSprite = makeLevelBadge(inst.level, this.teamColorHex);
        inst.levelSprite.position.y = (RECIPE_MAP[inst.recipeId]?.lightY ?? 2.6) + 2.5;
        inst.group.add(inst.levelSprite);
      }
    }
  }

  public startPlacement(recipe: CraftRecipe, playerYaw: number): void {
    this.cancelPlacement();
    if (recipe.kind !== 'placeable' || !recipe.modelKey) return;
    const parts = this.getModelParts(recipe.modelKey);
    if (!parts) return;

    this.activeRecipe = recipe;
    this.ghostRotY = playerYaw + Math.PI; // glTF +Z front porch faces Outa by default!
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
      if (recipe) this.instantiate(rec, recipe, true);
    }
  }

  private resolveModelKey(recipe: CraftRecipe, level: number): string {
    if (level >= 3 && recipe.upgradeModels?.[3]) return recipe.upgradeModels[3];
    if (level >= 2 && recipe.upgradeModels?.[2]) return recipe.upgradeModels[2];
    if (level >= 3 && recipe.upgradeModels?.[2]) return recipe.upgradeModels[2];
    return recipe.modelKey || '';
  }

  private fillStructGroup(structGroup: THREE.Group, recipe: CraftRecipe, level: number, teamMats: THREE.MeshStandardMaterial[]): void {
    while (structGroup.children.length > 0) structGroup.remove(structGroup.children[0]);
    teamMats.length = 0;
    const mk = this.resolveModelKey(recipe, level);
    const parts = this.getModelParts(mk) || (recipe.modelKey ? this.getModelParts(recipe.modelKey) : null);
    if (!parts) return;
    for (const p of parts) {
      let mat = p.material;
      const mn = (mat.name || '').toLowerCase();
      if (mn.includes('team_banner') || mn.includes('banner') || (recipe.id === 'build_guard_post' && mn.includes('glow'))) {
        mat = mat.clone();
        mat.color.setHex(this.teamColorHex);
        if (mn.includes('glow')) {
          mat.emissive.setHex(this.teamColorHex);
          mat.emissiveIntensity = 1.05;
        }
        teamMats.push(mat);
      }
      const mesh = new THREE.Mesh(p.geometry, mat);
      mesh.castShadow = !p.isFoliage && !p.isFlower;
      mesh.receiveShadow = true;
      if (shouldOutlineWorldPart(p)) attachToonOutline(mesh, 'prop');
      structGroup.add(mesh);
    }
  }

  public instantiate(rec: PlacedBuildingRecord, recipe: CraftRecipe, instantIfDone = false): void {
    if (!recipe.modelKey) return;
    const parts = this.getModelParts(recipe.modelKey);
    if (!parts) return;

    const g = new THREE.Group();
    const ty = getTerrainHeight(rec.x, rec.z);
    const wy = getWaterSurfaceHeight(rec.x, rec.z);
    const y = recipe.isBoat
      ? (wy ?? ty) + 0.08
      : recipe.isHarbor && wy !== null
        ? wy - 0.12
        : ty + (recipe.yOffset ?? -0.10);
    g.position.set(rec.x, y, rec.z);
    g.rotation.y = rec.rotY;

    const level = rec.level ?? 1;
    const baseScale = (recipe.scale ?? 1.0) * (1 + (level - 1) * 0.06);
    const structGroup = new THREE.Group();
    structGroup.scale.setScalar(baseScale);

    const teamMats: THREE.MeshStandardMaterial[] = [];
    this.fillStructGroup(structGroup, recipe, level, teamMats);
    g.add(structGroup);

    const isDone = instantIfDone || (rec.buildProgress ?? 0) >= 1;
    if (isDone) rec.buildProgress = 1;
    const buildProgress = isDone ? 1 : Math.max(0, rec.buildProgress ?? 0);
    const buildDuration = recipe.buildDuration ?? 8;

    // Scaffolding cage visible during construction / upgrades!
    let scaffoldGroup: THREE.Group | null = null;
    const scParts = this.getModelParts('house_scaffold');
    if (scParts && (recipe.colliderRadius ?? 0) >= 1.5) {
      scaffoldGroup = new THREE.Group();
      const sFactor = Math.max(0.75, (recipe.colliderRadius ?? 2.4) / 2.45);
      scaffoldGroup.scale.set(sFactor, sFactor * 1.1, sFactor);
      for (const sp of scParts) {
        const sm = new THREE.Mesh(sp.geometry, sp.material);
        sm.castShadow = false;
        sm.receiveShadow = true;
        scaffoldGroup.add(sm);
      }
      scaffoldGroup.visible = !isDone;
      g.add(scaffoldGroup);
    }

    if (!isDone) {
      structGroup.scale.set(baseScale, baseScale * 0.14, baseScale);
    }

    // 3D Construction Progress Bar & Combat HP Bar
    const barY = (recipe.lightY ?? 2.6) + 2.1;
    const progPair = makeBarPair(2.8, 0xf2b84b);
    progPair.bg.position.y = barY;
    progPair.bg.visible = !isDone;
    g.add(progPair.bg);

    const hpPair = makeBarPair(recipe.isTownCenter ? 3.8 : 2.6, 0x45e095);
    hpPair.bg.position.y = barY + 0.42;
    hpPair.bg.visible = Boolean(recipe.isTownCenter && isDone && (rec.hp ?? 1) < (rec.maxHp ?? 1));
    g.add(hpPair.bg);

    let levelSprite: THREE.Sprite | null = null;
    if (level >= 2) {
      levelSprite = makeLevelBadge(level, this.teamColorHex);
      levelSprite.position.y = barY + 0.85;
      g.add(levelSprite);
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
    this.placed.set(rec.uid, {
      uid: rec.uid,
      recipeId: rec.recipeId,
      level,
      buildProgress,
      buildDuration,
      dustTimer: 0.4,
      popTimer: 0,
      x: rec.x,
      z: rec.z,
      group: g,
      structGroup,
      scaffoldGroup,
      progressBarBg: progPair.bg,
      progressBarFill: progPair.fill,
      hpBarBg: hpPair.bg,
      hpBarFill: hpPair.fill,
      levelSprite,
      teamMats,
      collider,
      light,
      baseLightIntensity,
      baseScale,
    });
  }

  public beginUpgrade(rec: PlacedBuildingRecord): void {
    const inst = this.placed.get(rec.uid);
    if (!inst) return;
    const recipe = RECIPE_MAP[rec.recipeId];
    inst.level = rec.level ?? inst.level + 1;
    inst.buildProgress = 0;
    inst.buildDuration = Math.max(6, Math.round((recipe?.buildDuration ?? 10) * 0.68));
    inst.baseScale = (recipe?.scale ?? 1.0) * (1 + (inst.level - 1) * 0.06);
    if (recipe) this.fillStructGroup(inst.structGroup, recipe, inst.level, inst.teamMats);
    if (inst.scaffoldGroup) inst.scaffoldGroup.visible = true;
    inst.progressBarBg.visible = true;
    if (inst.levelSprite) inst.group.remove(inst.levelSprite);
    inst.levelSprite = makeLevelBadge(inst.level, this.teamColorHex);
    inst.levelSprite.position.y = (recipe?.lightY ?? 2.6) + 2.95;
    inst.group.add(inst.levelSprite);
  }

  public moveBoat(uid: string, x: number, z: number, rotY: number, bobY = 0): void {
    const inst = this.placed.get(uid);
    if (!inst) return;
    const wy = getWaterSurfaceHeight(x, z);
    const ty = getTerrainHeight(x, z);
    inst.x = x;
    inst.z = z;
    inst.group.position.set(x, (wy ?? ty) + 0.08 + bobY, z);
    inst.group.rotation.y = rotY;
  }

  public getBoatInstances(): { uid: string; x: number; z: number; rotY: number }[] {
    const out: { uid: string; x: number; z: number; rotY: number }[] = [];
    for (const inst of this.placed.values()) {
      if (inst.recipeId === 'build_boat' && inst.buildProgress >= 1) {
        out.push({ uid: inst.uid, x: inst.x, z: inst.z, rotY: inst.group.rotation.y });
      }
    }
    return out;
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

  public isComplete(uid: string): boolean {
    const inst = this.placed.get(uid);
    return !inst || inst.buildProgress >= 1;
  }

  public getBuildingVisualLevel(uid: string): number {
    return this.placed.get(uid)?.level ?? 1;
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    camYaw: number,
    dayFactor: number,
    records: PlacedBuildingRecord[]
  ): void {
    const nightGlow = Math.max(0, Math.min(1, 1.08 - dayFactor * 1.35));

    for (const inst of this.placed.values()) {
      const rec = records.find((r) => r.uid === inst.uid);
      // 1. Progressive Construction / Upgrade Animation!
      if (inst.buildProgress < 1) {
        inst.buildProgress = Math.min(1, inst.buildProgress + dt / Math.max(1, inst.buildDuration));
        if (rec) rec.buildProgress = inst.buildProgress;
        const ease = 1 - Math.pow(1 - inst.buildProgress, 2.2);
        inst.structGroup.scale.set(
          inst.baseScale * (0.92 + 0.08 * ease),
          inst.baseScale * (0.14 + 0.86 * ease),
          inst.baseScale * (0.92 + 0.08 * ease)
        );
        inst.progressBarBg.visible = true;
        inst.progressBarBg.lookAt(camera.position);
        inst.progressBarFill.scale.x = Math.max(0.03, inst.buildProgress);
        inst.progressBarFill.position.x = -(1 - inst.buildProgress) * 1.4;

        inst.dustTimer -= dt;
        if (inst.dustTimer <= 0 && this.onDustFx) {
          inst.dustTimer = 0.65;
          this.onDustFx(
            new THREE.Vector3(
              inst.x + (Math.random() - 0.5) * 3.0,
              getTerrainHeight(inst.x, inst.z) + 0.8 + ease * 1.8,
              inst.z + (Math.random() - 0.5) * 3.0
            ),
            '#d9be8d'
          );
        }

        if (inst.buildProgress >= 1) {
          inst.popTimer = 0.45;
          if (inst.scaffoldGroup) inst.scaffoldGroup.visible = false;
          inst.progressBarBg.visible = false;
          const recipe = RECIPE_MAP[inst.recipeId];
          if (recipe && this.onBuildingCompleted) {
            this.onBuildingCompleted(inst.uid, recipe, inst.x, inst.z, inst.level);
          }
          if (this.onDustFx) {
            this.onDustFx(new THREE.Vector3(inst.x, getTerrainHeight(inst.x, inst.z) + 2.2, inst.z), '#ffe082');
          }
        }
      } else if (inst.popTimer > 0) {
        inst.popTimer = Math.max(0, inst.popTimer - dt);
        const bounce = 1 + Math.sin((inst.popTimer / 0.45) * Math.PI) * 0.08;
        inst.structGroup.scale.set(inst.baseScale * bounce, inst.baseScale * bounce, inst.baseScale * bounce);
      } else {
        inst.structGroup.scale.setScalar(inst.baseScale);
      }

      // Gentle bobbing for floating fishing boats
      if (inst.recipeId === 'build_boat' && inst.buildProgress >= 1) {
        const wy = getWaterSurfaceHeight(inst.x, inst.z);
        if (wy !== null) {
          inst.group.position.y = wy + 0.08 + Math.sin(elapsed * 2.1 + inst.x) * 0.05;
        }
      }

      // 2. HP bar when damaged
      if (rec && rec.maxHp && rec.hp !== undefined && rec.hp < rec.maxHp && inst.buildProgress >= 1) {
        const ratio = Math.max(0.02, rec.hp / rec.maxHp);
        inst.hpBarBg.visible = true;
        inst.hpBarBg.lookAt(camera.position);
        inst.hpBarFill.scale.x = ratio;
        (inst.hpBarFill.material as THREE.MeshBasicMaterial).color.setHex(
          ratio > 0.5 ? 0x45e095 : ratio > 0.25 ? 0xf2b84b : 0xf05668
        );
      } else {
        inst.hpBarBg.visible = false;
      }

      // 3. Night warm glow
      if (inst.light) {
        const flicker = inst.recipeId === 'build_campfire' ? 0.85 + Math.sin(elapsed * 9.5) * 0.15 : 1.0;
        const doneFactor = inst.buildProgress >= 1 ? 1.0 : inst.buildProgress * 0.35;
        inst.light.intensity = inst.baseLightIntensity * (0.18 + nightGlow * 1.15) * flicker * doneFactor;
      }
    }

    // 4. Placement Ghost preview
    if (!this.activeRecipe) return;
    const rad = Math.max(1.2, this.activeRecipe.colliderRadius ?? 1.2);
    const dist = this.activeRecipe.isBoat ? 6.2 : this.activeRecipe.isHarbor ? 5.6 : Math.max(4.4, rad + 3.2);
    const gx = playerPos.x - Math.sin(camYaw) * dist;
    const gz = playerPos.z - Math.cos(camYaw) * dist;
    const gy = getTerrainHeight(gx, gz);
    const wY = getWaterSurfaceHeight(gx, gz);
    const [, ny] = getTerrainNormal(gx, gz);

    const ghostY = this.activeRecipe.isBoat
      ? (wY ?? gy) + 0.08
      : this.activeRecipe.isHarbor && wY !== null
        ? wY - 0.12
        : gy + (this.activeRecipe.yOffset ?? -0.10);
    this.ghostPos.set(gx, gy, gz);
    this.ghostGroup.position.set(gx, ghostY, gz);
    this.ghostGroup.rotation.y = this.ghostRotY;

    let ok: boolean;
    if (this.activeRecipe.isBoat) {
      ok = wY !== null && gy < wY - 0.05;
    } else if (this.activeRecipe.isHarbor) {
      ok = wY !== null && gy > wY - 4.2 && gy < wY + 2.4;
    } else {
      ok = ny > 0.78 && (wY === null || gy > wY + 0.18);
    }
    if (ok && rad > 0.2 && !this.activeRecipe.isBoat && !this.activeRecipe.isHarbor) {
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
