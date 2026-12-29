import * as THREE from 'three';
import { getBiome, getTerrainHeight, getWaterSurfaceHeight, IS_NAMAQUALAND, ISLANDS, OASIS_CENTER, WORLD_HALF } from '../world/terrainMath';
import type { ResourceId, VillagerRole } from '../core/craftingData';
import type { HarvestNode } from '../world/assetsAndProps';
import { buildMiiInstance, generateVillagerMii, makeNameplate } from '../player/miiSystem';
import {
  bindHumanoidRig,
  animateHumanoid,
  bindAnimalRig,
  animateAnimal,
  type HumanoidRigRefs,
  type AnimalRigRefs,
} from '../player/characterAnim';
import { createBlobShadow } from '../player/blobShadow';
import { attachToonOutline } from '../core/toonOutline';
import type { VoxelBlockSystem } from '../world/voxelBlocks';

export type AnimalKind = 'rabbit' | 'boar' | 'deer' | 'fox' | 'wolf' | 'bear' | 'sheep' | 'camel' | 'crab' | 'goat';
export type EnemyTier = 'scout' | 'brute' | 'archer' | 'chief';

export interface AnimalEntity {
  id: string;
  kind: AnimalKind;
  group: THREE.Group;
  rig: AnimalRigRefs | null;
  blobShadow: THREE.Mesh;
  phaseOffset: number;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  timer: number;
  fleeing: boolean;
  hostile: boolean;
  hitFlash: number;
  attackCd: number;
  hpBar: THREE.Mesh;
}

export interface VillagerEntity {
  id: string;
  tribeId: number; // 0 = player's tribe (friendly), 1..3 = enemy AI tribes
  role: VillagerRole;
  enemyTier?: EnemyTier;
  name: string;
  homeBuildingUid?: string;
  group: THREE.Group;
  rig: HumanoidRigRefs | null;
  blobShadow: THREE.Mesh;
  phaseOffset: number;
  swingTimer: number;
  hp: number;
  maxHp: number;
  damage: number;
  moveSpeed: number;
  x: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  state: 'gather' | 'return' | 'patrol' | 'chase' | 'attack_hq';
  carryRes?: ResourceId;
  actionCd: number;
  workTimer: number;
  targetX: number;
  targetZ: number;
  hpBar: THREE.Mesh;
}

export interface EnemyTribe {
  id: number;
  name: string;
  color: string;
  colorHex: number;
  hqX: number;
  hqZ: number;
  hqHp: number;
  hqMaxHp: number;
  hqGroup: THREE.Group;
  hqHpBar: THREE.Mesh;
  alive: boolean;
  raidTimer: number;
  relation: 'peace' | 'war';
}

interface Projectile {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  damage: number;
  label: string;
}

export interface TargetableInfo {
  kind: 'animal' | 'enemy' | 'hq';
  id: string | number;
  label: string;
  dist: number;
  x: number;
  z: number;
}

const ANIMAL_STATS: Record<AnimalKind, { label: string; model: string; hp: number; dmg: number; speed: number; aggro: number; barY: number; barW: number; scale: number; alwaysHostile?: boolean; fleeDist?: number }> = {
  rabbit: { label: 'Lapin', model: 'animal_rabbit', hp: 26, dmg: 0, speed: 5.4, aggro: 0, barY: 0.95, barW: 0.7, scale: 1.0, fleeDist: 8.5 },
  boar: { label: 'Sanglier', model: 'animal_boar', hp: 75, dmg: 14, speed: 4.8, aggro: 14, barY: 1.35, barW: 1.1, scale: 1.0 },
  deer: { label: 'Cerf', model: 'animal_deer', hp: 58, dmg: 0, speed: 6.4, aggro: 0, barY: 2.35, barW: 1.1, scale: 1.02, fleeDist: 10.5 },
  fox: { label: 'Renard', model: 'animal_fox', hp: 42, dmg: 9, speed: 5.8, aggro: 9, barY: 1.15, barW: 0.9, scale: 1.0, fleeDist: 7.5 },
  wolf: { label: 'Loup gris', model: 'animal_wolf', hp: 92, dmg: 18, speed: 5.9, aggro: 17, barY: 1.45, barW: 1.15, scale: 1.08, alwaysHostile: true },
  bear: { label: 'Ours brun', model: 'animal_bear', hp: 200, dmg: 28, speed: 4.6, aggro: 15, barY: 1.95, barW: 1.65, scale: 1.18, alwaysHostile: true },
  sheep: { label: 'Mouton', model: 'animal_sheep', hp: 38, dmg: 0, speed: 3.4, aggro: 0, barY: 1.25, barW: 0.95, scale: 1.0, fleeDist: 5.0 },
  camel: { label: 'Dromadaire', model: 'animal_camel', hp: 115, dmg: 0, speed: 4.2, aggro: 0, barY: 2.75, barW: 1.25, scale: 1.05, fleeDist: 8.5 },
  crab: { label: 'Crabe corail', model: 'animal_crab', hp: 28, dmg: 6, speed: 3.2, aggro: 6, barY: 0.72, barW: 0.65, scale: 1.05 },
  goat: { label: 'Bouquetin', model: 'animal_goat', hp: 72, dmg: 12, speed: 5.0, aggro: 10, barY: 1.55, barW: 1.0, scale: 1.05, fleeDist: 7.5 },
};

function makeHpBar(width = 1.1, color = 0x56df94): THREE.Mesh {
  const g = new THREE.PlaneGeometry(width, 0.14);
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.08, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x101816, side: THREE.DoubleSide })
  );
  bg.position.z = -0.01;
  const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  fill.add(bg);
  fill.visible = false;
  return fill;
}

const TRIBE_CONFIGS = IS_NAMAQUALAND
  ? [
      { name: 'Clan du Granite', color: '#eb5768', hex: 0xeb5768, x: -128, z: -42 },
      { name: 'Tribu des Kokerbooms', color: '#a86bf5', hex: 0xa86bf5, x: 136, z: -68 },
      { name: 'Meute Ocre', color: '#f28b30', hex: 0xf28b30, x: -84, z: 152 },
    ]
  : [
      { name: 'Tribu de l’Ouest', color: '#eb5768', hex: 0xeb5768, x: -136, z: -26 },
      { name: 'Clan des Cimes', color: '#a86bf5', hex: 0xa86bf5, x: -102, z: -158 },
      { name: 'Meute de la Rive', color: '#f28b30', hex: 0xf28b30, x: 112, z: -48 },
    ];

export class TribeAndWildlifeSystem {
  public readonly group = new THREE.Group();
  public animals: AnimalEntity[] = [];
  public villagers: VillagerEntity[] = [];
  public enemyTribes: EnemyTribe[] = [];
  public totalEnemyTribes = 0;

  private models = new Map<string, THREE.Object3D>();
  private projectiles: Projectile[] = [];
  private projGeo = new THREE.ConeGeometry(0.11, 0.95, 6);
  private projMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private voxelBlocks: VoxelBlockSystem | null = null;
  private shadowsEnabled = true;
  private entityCullDist = 220;

  public setCullDistance(d: number): void {
    this.entityCullDist = Math.max(60, d);
  }

  public setShadowsEnabled(on: boolean): void {
    this.shadowsEnabled = on;
    for (const a of this.animals) {
      a.blobShadow.visible = !on;
      a.group.traverse((c) => {
        if ((c as THREE.Mesh).isMesh && c !== a.blobShadow && c !== a.hpBar && !c.name.startsWith('ToonOutline_')) {
          c.castShadow = on;
          c.receiveShadow = on;
        }
      });
    }
    for (const v of this.villagers) {
      v.blobShadow.visible = !on;
      v.group.traverse((c) => {
        if ((c as THREE.Mesh).isMesh && c !== v.blobShadow && c !== v.hpBar && !c.name.startsWith('ToonOutline_')) {
          c.castShadow = on;
          c.receiveShadow = on;
        }
      });
    }
  }

  constructor(private scene: THREE.Scene) {
    this.group.name = 'Tribes_And_Wildlife';
    this.scene.add(this.group);
    this.projGeo.rotateX(Math.PI / 2);
  }

  public setVoxelBlocks(vb: VoxelBlockSystem): void {
    this.voxelBlocks = vb;
  }

  public registerModel(key: string, proto: THREE.Object3D): void {
    this.models.set(key, proto);
  }

  private cloneProto(key: string, tintHex?: number): THREE.Group {
    const g = new THREE.Group();
    const proto = this.models.get(key);
    const outlineKind = key.startsWith('house_') ? 'prop' : 'char';
    if (proto) {
      const c = proto.clone(true);
      if (tintHex !== undefined) {
        c.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh && !ch.name.startsWith('ToonOutline_')) {
            const m = ch as THREE.Mesh;
            const mat = (Array.isArray(m.material) ? m.material[0] : m.material).clone() as THREE.MeshStandardMaterial;
            if (mat.name.toLowerCase().includes('banner') || mat.name.toLowerCase().includes('glow')) {
              mat.color.setHex(tintHex);
              if (mat.name.toLowerCase().includes('glow')) {
                mat.emissive.setHex(tintHex);
                mat.emissiveIntensity = 1.1;
              }
            }
            m.material = mat;
            m.castShadow = this.shadowsEnabled;
            m.receiveShadow = this.shadowsEnabled;
            if (!mat.transparent && mat.alphaTest === 0 && !mat.name.toLowerCase().includes('window') && !mat.name.toLowerCase().includes('glow')) {
              attachToonOutline(m, outlineKind);
            }
          }
        });
      } else {
        c.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh && !ch.name.startsWith('ToonOutline_')) {
            const m = ch as THREE.Mesh;
            const mat = Array.isArray(m.material) ? m.material[0] : m.material;
            m.castShadow = this.shadowsEnabled;
            m.receiveShadow = this.shadowsEnabled;
            if (mat && !mat.transparent && (mat as THREE.MeshStandardMaterial).alphaTest === 0) {
              const mn = (mat.name || '').toLowerCase();
              if (!mn.includes('window') && !mn.includes('glow')) attachToonOutline(m, outlineKind);
            }
          }
        });
      }
      g.add(c);
    }
    return g;
  }

  public clearAll(): void {
    while (this.group.children.length > 0) this.group.remove(this.group.children[0]);
    this.animals = [];
    this.villagers = [];
    this.enemyTribes = [];
    this.projectiles = [];
    this.totalEnemyTribes = 0;
  }

  public spawnWildlife(): void {
    const counts: [AnimalKind, number, number, number][] = IS_NAMAQUALAND
      ? [
          ['rabbit', 12, 16, 135],
          ['fox', 9, 26, 175],
          ['sheep', 6, 20, 110],
          ['wolf', 6, 65, 195],
          ['camel', 12, 0, 0], // Desert plateau & Namaqualand oasis!
          ['goat', 14, 0, 0],  // Granite koppies & red canyon!
        ]
      : [
          ['rabbit', 14, 14, 120],
          ['boar', 8, 36, 150],
          ['deer', 9, 28, 165],
          ['fox', 7, 30, 155],
          ['sheep', 8, 20, 105],
          ['wolf', 7, 58, 175],
          ['bear', 3, 72, 185],
          ['camel', 12, 0, 0], // Desert & Oasis!
          ['crab', 16, 0, 0],  // Ocean beaches & 3 islands!
          ['goat', 12, 0, 0],  // Snow Mountains!
        ];
    let idx = 0;
    for (const [kind, num, minR, maxR] of counts) {
      const st = ANIMAL_STATS[kind];
      for (let j = 0; j < num; j++) {
        idx++;
        let ax = 0;
        let az = 0;
        if (kind === 'camel') {
          if (IS_NAMAQUALAND) {
            if (j < 5) {
              const a = (j / 5) * Math.PI * 2 + 0.5;
              ax = OASIS_CENTER.x + Math.cos(a) * (OASIS_CENTER.radius + 12);
              az = OASIS_CENTER.z + Math.sin(a) * (OASIS_CENTER.radius + 12);
            } else {
              ax = -170 + ((j * 79) % 340);
              az = -150 + ((j * 97) % 300);
            }
          } else if (j < 4) {
            const a = (j / 4) * Math.PI * 2 + 0.4;
            ax = OASIS_CENTER.x + Math.cos(a) * (OASIS_CENTER.radius + 14);
            az = OASIS_CENTER.z + Math.sin(a) * (OASIS_CENTER.radius + 14);
          } else {
            ax = 290 + ((j * 73) % 340);
            az = -170 + ((j * 97) % 320);
          }
        } else if (kind === 'crab') {
          if (j < 9) {
            const isl = ISLANDS[j % ISLANDS.length];
            const a = j * 2.1;
            ax = isl.x + Math.cos(a) * (isl.radius * 0.62);
            az = isl.z + Math.sin(a) * (isl.radius * 0.62);
          } else {
            ax = -190 + (j - 9) * 58;
            az = 292 + ((j * 17) % 24);
          }
        } else if (kind === 'goat') {
          if (IS_NAMAQUALAND) {
            const ang = (j * 2.399) + 0.3;
            const rad = 58 + ((j * 29) % 165);
            ax = Math.cos(ang) * rad;
            az = 12 + Math.sin(ang) * rad;
          } else {
            ax = -260 + ((j * 67) % 520);
            az = -335 - ((j * 43) % 195);
          }
        } else {
          for (let t = 0; t < 24; t++) {
            const ang = (idx * 1.618 + t * 0.72) * Math.PI * 2;
            const rad = minR + ((idx * 37 + j * 19 + t * 11) % Math.max(12, maxR - minR));
            ax = Math.cos(ang) * rad;
            az = 26 + Math.sin(ang) * rad;
            const b = getBiome(ax, az);
            const wy = getWaterSurfaceHeight(ax, az);
            const okBiome = IS_NAMAQUALAND
              ? b !== 'ocean' && b !== 'beach'
              : b === 'forest' || b === 'meadow' || b === 'highland' || b === 'bank';
            if (okBiome && (wy === null || getTerrainHeight(ax, az) > wy + 0.4)) break;
          }
        }
        // Signature wildlife sightlines
        if (IS_NAMAQUALAND) {
          if (kind === 'camel' && j === 0) { ax = -18; az = 18; }
          if (kind === 'goat' && j === 0) { ax = 16; az = 16; }
          if (kind === 'fox' && j === 0) { ax = 11; az = 26; }
        } else {
          if (kind === 'deer' && j === 0) { ax = -15; az = 22; }
          if (kind === 'sheep' && j === 0) { ax = 13; az = 28; }
          if (kind === 'fox' && j === 0) { ax = 15; az = 12; }
        }

        const g = this.cloneProto(st.model);
        g.scale.setScalar(st.scale);
        const rig = bindAnimalRig(g);
        const shadowRadius = kind === 'bear' ? 1.05 : kind === 'camel' ? 0.92 : kind === 'deer' ? 0.78 : kind === 'rabbit' || kind === 'crab' ? 0.36 : 0.62;
        const blobShadow = createBlobShadow(shadowRadius, 0.82);
        blobShadow.visible = !this.shadowsEnabled;
        g.add(blobShadow);

        const hpBar = makeHpBar(st.barW, st.alwaysHostile ? 0xef5368 : 0xf2a649);
        hpBar.position.y = st.barY;
        g.add(hpBar);
        const y = getTerrainHeight(ax, az);
        g.position.set(ax, y, az);
        this.group.add(g);
        this.animals.push({
          id: `an_${kind}_${idx}`,
          kind,
          group: g,
          rig,
          blobShadow,
          phaseOffset: idx * 1.13,
          hp: st.hp,
          maxHp: st.hp,
          x: ax,
          z: az,
          yaw: Math.random() * Math.PI * 2,
          homeX: ax,
          homeZ: az,
          targetX: ax,
          targetZ: az,
          timer: Math.random() * 2,
          fleeing: false,
          hostile: Boolean(st.alwaysHostile),
          hitFlash: 0,
          attackCd: 0,
          hpBar,
        });
      }
    }
  }

  public spawnEnemyTribes(count: number): void {
    const clamped = Math.max(0, Math.min(3, Math.floor(count)));
    this.totalEnemyTribes = clamped;
    for (let i = 0; i < clamped; i++) {
      const cfg = TRIBE_CONFIGS[i];
      const hqG = this.cloneProto('house_town_center', cfg.hex);
      const hqY = getTerrainHeight(cfg.x, cfg.z);
      hqG.position.set(cfg.x, hqY - 0.18, cfg.z);
      hqG.rotation.y = Math.atan2(-cfg.x, 32 - cfg.z);
      hqG.scale.setScalar(1.0);
      const bar = makeHpBar(4.2, cfg.hex);
      bar.position.y = 7.4;
      hqG.add(bar);
      this.group.add(hqG);

      // Enemy guard watchtower flanking their Town Center!
      const tower = this.cloneProto('house_guard', cfg.hex);
      tower.position.set(cfg.x + 8.5, getTerrainHeight(cfg.x + 8.5, cfg.z - 2.5) - 0.14, cfg.z - 2.5);
      tower.rotation.y = Math.atan2(-cfg.x, 32 - cfg.z);
      tower.scale.setScalar(0.92);
      this.group.add(tower);

      const tribe: EnemyTribe = {
        id: i + 1,
        name: cfg.name,
        color: cfg.color,
        colorHex: cfg.hex,
        hqX: cfg.x,
        hqZ: cfg.z,
        hqHp: 560,
        hqMaxHp: 560,
        hqGroup: hqG,
        hqHpBar: bar,
        alive: true,
        raidTimer: 48 + i * 18,
        relation: 'peace',
      };
      this.enemyTribes.push(tribe);

      // Strong garrison defending the rival Town Center!
      this.spawnVillager(tribe.id, 'guard', cfg.x + 2.5, cfg.z + 3.8, cfg.hex, undefined, 'chief');
      this.spawnVillager(tribe.id, 'guard', cfg.x - 3.8, cfg.z + 3.6, cfg.hex, undefined, 'brute');
      this.spawnVillager(tribe.id, 'guard', cfg.x + 5.2, cfg.z - 2.2, cfg.hex, undefined, 'archer');
      this.spawnVillager(tribe.id, 'lumberjack', cfg.x - 4.8, cfg.z - 2.8, cfg.hex, undefined, 'scout');
    }
  }

  public spawnVillager(
    tribeId: number,
    role: VillagerRole,
    x: number,
    z: number,
    tintHex?: number,
    homeBuildingUid?: string,
    enemyTier?: EnemyTier
  ): VillagerEntity {
    const roleColor =
      tintHex ??
      (role === 'lumberjack'
        ? 0xd49555
        : role === 'stonemason'
          ? 0x8ea9ba
          : role === 'herbalist'
            ? 0x56d18a
            : role === 'fisher'
              ? 0x4fb6e6
              : 0x3ad1b2);

    const miiCfg = generateVillagerMii(role, tribeId, tintHex, enemyTier);
    const miiProto = this.models.get('mii_avatar');
    let g: THREE.Group;
    let rig: HumanoidRigRefs | null = null;
    if (miiProto) {
      g = new THREE.Group();
      const mii = buildMiiInstance(miiProto, miiCfg, this.shadowsEnabled);
      const scale = enemyTier === 'chief' ? 1.24 : enemyTier === 'brute' ? 1.16 : 1.04;
      mii.scale.setScalar(scale);
      rig = bindHumanoidRig(mii);
      g.add(mii);
    } else {
      g = this.cloneProto('villager_unit', roleColor);
    }

    const blobShadow = createBlobShadow(enemyTier === 'chief' ? 0.85 : 0.68, 0.85);
    blobShadow.visible = !this.shadowsEnabled;
    g.add(blobShadow);

    const toolKey =
      enemyTier === 'archer'
        ? 'tool_stick'
        : role === 'guard'
          ? 'tool_spear'
          : role === 'lumberjack'
            ? 'tool_axe'
            : role === 'stonemason'
              ? 'tool_pickaxe'
              : role === 'fisher'
                ? 'tool_rod'
                : null;
    if (toolKey) {
      const tp = this.cloneProto(toolKey);
      const hand = rig?.forearmL ?? rig?.armL;
      if (hand) {
        if (rig?.forearmL) tp.position.set(-0.048, -0.258, 0.032);
        else tp.position.set(-0.15, -0.44, -0.06);
        tp.rotation.set(0.65, -0.1, 0.25);
        tp.scale.setScalar(enemyTier === 'chief' ? 1.22 : 1.02);
        hand.add(tp);
      } else {
        tp.position.set(0.36, 1.0, 0.14);
        g.add(tp);
      }
    }

    // Subtle nameplate for elite enemies & friendly villagers
    if (enemyTier === 'chief') {
      const plate = makeNameplate('★ Chef rival', '#ffd27a', 'rgba(72,18,22,0.82)');
      plate.position.y = 2.65;
      g.add(plate);
    }

    const maxHp =
      enemyTier === 'chief'
        ? 320
        : enemyTier === 'brute'
          ? 210
          : enemyTier === 'archer'
            ? 120
            : enemyTier === 'scout'
              ? 110
              : role === 'guard'
                ? 155
                : 95;
    const damage =
      enemyTier === 'chief'
        ? 30
        : enemyTier === 'brute'
          ? 24
          : enemyTier === 'archer'
            ? 17
            : enemyTier === 'scout'
              ? 16
              : role === 'guard'
                ? 22
                : 12;
    const moveSpeed =
      enemyTier === 'scout' ? 5.8 : enemyTier === 'chief' ? 5.1 : enemyTier === 'brute' ? 4.4 : role === 'guard' ? 4.6 : 3.6;

    const bar = makeHpBar(enemyTier === 'chief' ? 1.45 : 1.1, tribeId === 0 ? 0x4fe0a0 : roleColor);
    bar.position.y = enemyTier === 'chief' ? 2.4 : 2.12;
    g.add(bar);
    const y = getTerrainHeight(x, z);
    g.position.set(x, y, z);
    this.group.add(g);

    const v: VillagerEntity = {
      id: `v_${Date.now()}_${Math.floor(Math.random() * 99999)}`,
      tribeId,
      role,
      enemyTier,
      name: miiCfg.name,
      homeBuildingUid,
      group: g,
      rig,
      blobShadow,
      phaseOffset: Math.random() * Math.PI * 2,
      swingTimer: 0,
      hp: maxHp,
      maxHp,
      damage,
      moveSpeed,
      x,
      z,
      yaw: 0,
      homeX: x,
      homeZ: z,
      state: role === 'guard' || enemyTier ? 'patrol' : 'gather',
      actionCd: 0,
      workTimer: 0,
      targetX: x,
      targetZ: z,
      hpBar: bar,
    };
    this.villagers.push(v);
    return v;
  }

  public removeVillagersByBuilding(uid: string): void {
    this.villagers = this.villagers.filter((v) => {
      if (v.homeBuildingUid === uid) {
        this.group.remove(v.group);
        return false;
      }
      return true;
    });
  }

  public findNearestTarget(x: number, z: number, maxDist = 5.4): TargetableInfo | null {
    let best: TargetableInfo | null = null;
    let bestD = maxDist;
    for (const v of this.villagers) {
      if (v.tribeId === 0) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) {
        bestD = d;
        const lbl =
          v.enemyTier === 'chief'
            ? 'Chef rival'
            : v.enemyTier === 'brute'
              ? 'Brute rivale'
              : v.enemyTier === 'archer'
                ? 'Archer rival'
                : 'Guerrier rival';
        best = { kind: 'enemy', id: v.id, label: lbl, dist: d, x: v.x, z: v.z };
      }
    }
    for (const t of this.enemyTribes) {
      if (!t.alive) continue;
      const d = Math.hypot(t.hqX - x, t.hqZ - z);
      if (d < maxDist + 2.6 && d < bestD + 1.5) {
        bestD = d;
        best = { kind: 'hq', id: t.id, label: `Centre du Village (${t.name})`, dist: d, x: t.hqX, z: t.hqZ };
      }
    }
    for (const a of this.animals) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d < bestD) {
        bestD = d;
        best = {
          kind: 'animal',
          id: a.id,
          label: ANIMAL_STATS[a.kind].label,
          dist: d,
          x: a.x,
          z: a.z,
        };
      }
    }
    return best;
  }

  public attackTarget(
    target: TargetableInfo,
    damage: number,
    playerX: number,
    playerZ: number,
    cb: {
      onKillAnimal: (kind: AnimalKind, x: number, z: number) => void;
      onKillEnemy: (x: number, z: number) => void;
      onDestroyHq: (tribe: EnemyTribe) => void;
      onHitFx: (x: number, y: number, z: number, color: string) => void;
    }
  ): boolean {
    if (target.kind === 'animal') {
      const a = this.animals.find((it) => it.id === target.id);
      if (!a) return false;
      a.hp -= damage;
      a.hitFlash = 0.25;
      const st = ANIMAL_STATS[a.kind];
      if (st.dmg > 0) a.hostile = true;
      else a.fleeing = true;
      a.hpBar.visible = true;
      cb.onHitFx(a.x, getTerrainHeight(a.x, a.z) + 0.8, a.z, '#e87856');
      if (a.hp <= 0) {
        this.group.remove(a.group);
        this.animals = this.animals.filter((it) => it.id !== a.id);
        cb.onKillAnimal(a.kind, a.x, a.z);
      }
      return true;
    }
    if (target.kind === 'enemy') {
      const v = this.villagers.find((it) => it.id === target.id);
      if (!v) return false;
      v.hp -= damage;
      v.hpBar.visible = true;
      const hitTribe = this.enemyTribes.find((t) => t.id === v.tribeId);
      if (hitTribe && hitTribe.relation !== 'war') hitTribe.relation = 'war';
      // Knockback + alert nearby tribe allies!
      const kAng = Math.atan2(v.x - playerX, v.z - playerZ);
      v.x += Math.sin(kAng) * 0.9;
      v.z += Math.cos(kAng) * 0.9;
      for (const ally of this.villagers) {
        if (ally.tribeId === v.tribeId && Math.hypot(ally.x - v.x, ally.z - v.z) < 22) {
          ally.state = 'chase';
          ally.targetX = playerX;
          ally.targetZ = playerZ;
        }
      }
      cb.onHitFx(v.x, getTerrainHeight(v.x, v.z) + 1.2, v.z, '#f06277');
      if (v.hp <= 0) {
        this.group.remove(v.group);
        this.villagers = this.villagers.filter((it) => it.id !== v.id);
        cb.onKillEnemy(v.x, v.z);
      } else {
        v.targetX = playerX;
        v.targetZ = playerZ;
      }
      return true;
    }
    if (target.kind === 'hq') {
      const t = this.enemyTribes.find((it) => it.id === target.id && it.alive);
      if (!t) return false;
      if (t.relation !== 'war') t.relation = 'war';
      t.hqHp -= damage;
      t.hqHpBar.visible = true;
      cb.onHitFx(t.hqX, getTerrainHeight(t.hqX, t.hqZ) + 2.4, t.hqZ, t.color);
      if (t.hqHp <= 0) {
        t.alive = false;
        this.group.remove(t.hqGroup);
        cb.onDestroyHq(t);
      }
      return true;
    }
    return false;
  }

  public setTribeRelation(tribeId: number, relation: 'peace' | 'war'): void {
    const t = this.enemyTribes.find((x) => x.id === tribeId);
    if (!t) return;
    t.relation = relation;
    if (relation === 'peace') {
      for (const v of this.villagers) {
        if (v.tribeId === tribeId && (v.state === 'chase' || v.state === 'attack_hq')) {
          v.state = 'patrol';
        }
      }
    }
  }

  public isTribeHostile(tribeId: number): boolean {
    if (tribeId === 0) return false;
    const t = this.enemyTribes.find((x) => x.id === tribeId);
    return Boolean(t && t.alive && t.relation === 'war');
  }

  public getAliveEnemyCount(): number {
    return this.enemyTribes.filter((t) => t.alive).length;
  }

  private towerCooldowns = new Map<string, number>();

  public fireFriendlyTowers(
    dt: number,
    towers: { uid: string; x: number; z: number; level: number }[],
    onHitFx?: (x: number, y: number, z: number, color: string) => void,
    onKillEnemy?: (x: number, z: number) => void
  ): void {
    for (const tw of towers) {
      const rem = (this.towerCooldowns.get(tw.uid) ?? 0) - dt;
      if (rem > 0) {
        this.towerCooldowns.set(tw.uid, rem);
        continue;
      }
      const range = 30 + (tw.level - 1) * 8;
      let target: VillagerEntity | null = null;
      let bestD = range;
      for (const v of this.villagers) {
        if (v.tribeId === 0 || !this.isTribeHostile(v.tribeId)) continue;
        const d = Math.hypot(v.x - tw.x, v.z - tw.z);
        if (d < bestD) {
          bestD = d;
          target = v;
        }
      }
      if (!target) {
        this.towerCooldowns.set(tw.uid, 0.25);
        continue;
      }
      this.towerCooldowns.set(tw.uid, Math.max(0.85, 1.5 - (tw.level - 1) * 0.22));
      const sy = getTerrainHeight(tw.x, tw.z) + 5.2;
      const ty = getTerrainHeight(target.x, target.z) + 1.1;
      // Visual golden arrow volley from watchtower roof + instant arrow hit resolution!
      const mesh = new THREE.Mesh(this.projGeo, this.projMat);
      mesh.position.set(tw.x, sy, tw.z);
      mesh.lookAt(target.x, ty, target.z);
      this.group.add(mesh);
      const dir = new THREE.Vector3(target.x - tw.x, ty - sy, target.z - tw.z).normalize();
      this.projectiles.push({
        mesh,
        vx: dir.x * 26,
        vy: dir.y * 26,
        vz: dir.z * 26,
        life: Math.min(1.6, bestD / 26 + 0.08),
        damage: 0,
        label: 'Flèche de garde',
      });
      const dmg = 20 + (tw.level - 1) * 10;
      target.hp -= dmg;
      target.hpBar.visible = true;
      onHitFx?.(target.x, ty, target.z, '#ffcf40');
      if (target.hp <= 0) {
        this.group.remove(target.group);
        this.villagers = this.villagers.filter((x) => x.id !== target!.id);
        onKillEnemy?.(target.x, target.z);
      }
    }
  }

  private fireProjectile(x: number, y: number, z: number, tx: number, ty: number, tz: number, dmg: number, label: string): void {
    const dir = new THREE.Vector3(tx - x, ty - y, tz - z).normalize();
    const mesh = new THREE.Mesh(this.projGeo, this.projMat);
    mesh.position.set(x, y, z);
    mesh.lookAt(tx, ty, tz);
    this.group.add(mesh);
    this.projectiles.push({
      mesh,
      vx: dir.x * 18.5,
      vy: dir.y * 18.5,
      vz: dir.z * 18.5,
      life: 2.2,
      damage: dmg,
      label,
    });
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    harvestNodes: HarvestNode[],
    cb: {
      onVillagerDeposit: (res: ResourceId, qty: number, role: VillagerRole, x: number, z: number) => void;
      onPlayerHit: (dmg: number, attackerLabel: string) => void;
      onRaidAlert: (tribeName: string) => void;
      getPlayerTownCenter?: () => { uid: string; x: number; z: number } | undefined;
      onTownCenterHit?: (uid: string, dmg: number, label: string) => void;
      getBuildingLevel?: (uid: string) => number;
    }
  ): void {
    const faceCam = (bar: THREE.Mesh, ratio: number) => {
      bar.lookAt(camera.position);
      bar.scale.x = Math.max(0.04, ratio);
    };

    // 0. Enemy ranged projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.mesh.position.x += pr.vx * dt;
      pr.mesh.position.y += pr.vy * dt;
      pr.mesh.position.z += pr.vz * dt;
      const distPlayer = Math.hypot(pr.mesh.position.x - playerPos.x, pr.mesh.position.z - playerPos.z);
      const hitWall = this.voxelBlocks?.resolveCollision(pr.mesh.position.x, pr.mesh.position.z, pr.mesh.position.y - 0.5, 0.25).hit;
      if (distPlayer < 1.05 && Math.abs(pr.mesh.position.y - (playerPos.y + 1.1)) < 1.4) {
        cb.onPlayerHit(pr.damage, pr.label);
        this.group.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      if (pr.life <= 0 || hitWall) {
        this.group.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 1. Wild Animals (7 Blender species!)
    for (const a of this.animals) {
      const st = ANIMAL_STATS[a.kind];
      a.timer -= dt;
      a.attackCd = Math.max(0, a.attackCd - dt);
      const pd = Math.hypot(playerPos.x - a.x, playerPos.z - a.z);

      if (a.hostile && st.dmg > 0 && pd < st.aggro) {
        const ang = Math.atan2(playerPos.x - a.x, playerPos.z - a.z);
        a.yaw = ang;
        if (pd > 2.0) {
          a.x += Math.sin(ang) * st.speed * dt;
          a.z += Math.cos(ang) * st.speed * dt;
        } else if (a.attackCd <= 0) {
          a.attackCd = a.kind === 'bear' ? 1.35 : 1.05;
          cb.onPlayerHit(st.dmg, st.label);
        }
      } else if (st.fleeDist && (pd < st.fleeDist || a.fleeing) && pd < 19) {
        const ang = Math.atan2(a.x - playerPos.x, a.z - playerPos.z);
        a.yaw = ang;
        a.x += Math.sin(ang) * st.speed * dt;
        a.z += Math.cos(ang) * st.speed * dt;
        if (pd > 16) a.fleeing = false;
      } else {
        if (a.timer <= 0) {
          a.timer = 2.5 + Math.random() * 4.0;
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * 16;
          a.targetX = a.homeX + Math.cos(ang) * r;
          a.targetZ = a.homeZ + Math.sin(ang) * r;
        }
        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          const ang = Math.atan2(dx, dz);
          a.yaw = ang;
          a.x += Math.sin(ang) * (st.speed * 0.36) * dt;
          a.z += Math.cos(ang) * (st.speed * 0.36) * dt;
        }
      }
      a.x = THREE.MathUtils.clamp(a.x, -WORLD_HALF + 20, WORLD_HALF - 20);
      a.z = THREE.MathUtils.clamp(a.z, -WORLD_HALF + 20, WORLD_HALF - 20);
      if (this.voxelBlocks) {
        const res = this.voxelBlocks.resolveCollision(a.x, a.z, getTerrainHeight(a.x, a.z), 0.55);
        a.x = res.x;
        a.z = res.z;
      }
      const y = getTerrainHeight(a.x, a.z);
      const hop = a.kind === 'rabbit' ? Math.abs(Math.sin(elapsed * 8.0 + a.homeX)) * 0.14 : 0;
      a.group.position.set(a.x, y + hop, a.z);
      a.group.rotation.y = a.yaw;
      const aVis = pd < this.entityCullDist;
      a.group.visible = aVis;
      if (aVis && a.rig) {
        const aSpeed = a.hostile && pd < st.aggro
          ? 0.92
          : st.fleeDist && (pd < st.fleeDist || a.fleeing) && pd < 19
            ? 1.0
            : Math.hypot(a.targetX - a.x, a.targetZ - a.z) > 0.6
              ? 0.36
              : 0;
        const isGrazing = aSpeed === 0 && (a.kind === 'deer' || a.kind === 'sheep') && Math.sin(elapsed * 0.4 + a.phaseOffset) > 0.15;
        animateAnimal(a.rig, elapsed, aSpeed, a.hostile, a.phaseOffset, isGrazing);
      }
      if (aVis && (a.hp < a.maxHp || a.hostile)) {
        a.hpBar.visible = true;
        faceCam(a.hpBar, a.hp / a.maxHp);
      } else {
        a.hpBar.visible = false;
      }
    }

    // 2. Enemy Tribe raids (ONLY for tribes at war!)
    for (const t of this.enemyTribes) {
      if (!t.alive) continue;
      if (t.hqHp < t.hqMaxHp) {
        t.hqHpBar.visible = true;
        faceCam(t.hqHpBar, t.hqHp / t.hqMaxHp);
      }
      if (t.relation !== 'war') continue;
      t.raidTimer -= dt;
      if (t.raidTimer <= 0) {
        t.raidTimer = 34 + Math.random() * 14;
        const myEnemies = this.villagers.filter((v) => v.tribeId === t.id).length;
        if (myEnemies < 7) {
          // Spawn a dangerous squad: Scout/Brute + Archer!
          const r1 = this.spawnVillager(t.id, 'guard', t.hqX + 3, t.hqZ + 3, t.colorHex, undefined, Math.random() < 0.5 ? 'brute' : 'scout');
          r1.state = 'attack_hq';
          const r2 = this.spawnVillager(t.id, 'guard', t.hqX - 2, t.hqZ + 4, t.colorHex, undefined, 'archer');
          r2.state = 'attack_hq';
          cb.onRaidAlert(t.name);
        } else {
          let sent = 0;
          for (const g of this.villagers) {
            if (g.tribeId === t.id && g.role === 'guard' && sent < 2) {
              g.state = 'attack_hq';
              sent++;
            }
          }
          cb.onRaidAlert(t.name);
        }
      }
    }

    // 3. Autonomous Friendly & Elite Enemy Mii Villagers
    for (let i = this.villagers.length - 1; i >= 0; i--) {
      const v = this.villagers[i];
      v.actionCd = Math.max(0, v.actionCd - dt);
      v.workTimer -= dt;
      v.swingTimer = Math.max(0, v.swingTimer - dt);

      const pdPre = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
      const vVis = pdPre < this.entityCullDist;
      v.group.visible = vVis;
      if (vVis && (v.hp < v.maxHp || v.enemyTier === 'chief')) {
        v.hpBar.visible = true;
        faceCam(v.hpBar, v.hp / v.maxHp);
      } else {
        v.hpBar.visible = false;
      }

      const vIsHostileTribe = this.isTribeHostile(v.tribeId);
      let foe: VillagerEntity | null = null;
      let foeDist = v.tribeId === 0 ? 24 : 18;
      if (v.tribeId === 0 || vIsHostileTribe) {
        for (const other of this.villagers) {
          if (other.tribeId === v.tribeId) continue;
          if (v.tribeId === 0 && !this.isTribeHostile(other.tribeId)) continue;
          if (v.tribeId > 0 && other.tribeId !== 0 && !this.isTribeHostile(other.tribeId)) continue;
          const d = Math.hypot(other.x - v.x, other.z - v.z);
          if (d < foeDist) {
            foeDist = d;
            foe = other;
          }
        }
      }

      const pd = pdPre;
      let moveX = 0;
      let moveZ = 0;
      let isWorking = false;
      let isAiming = false;
      const speed = v.moveSpeed;

      if (foe) {
        const ang = Math.atan2(foe.x - v.x, foe.z - v.z);
        v.yaw = ang;
        if (v.enemyTier === 'archer' && foeDist < 16 && foeDist > 5) {
          isAiming = true;
          if (v.actionCd <= 0) {
            v.actionCd = 1.9;
            v.swingTimer = 0.34;
            foe.hp -= v.damage;
            foe.hpBar.visible = true;
            if (foe.hp <= 0) {
              this.group.remove(foe.group);
              const idx = this.villagers.indexOf(foe);
              if (idx >= 0) this.villagers.splice(idx, 1);
              if (idx < i) i--;
            }
          }
        } else if (foeDist > 2.0) {
          moveX = Math.sin(ang);
          moveZ = Math.cos(ang);
        } else if (v.actionCd <= 0) {
          v.actionCd = 0.95;
          v.swingTimer = 0.34;
          foe.hp -= v.damage;
          foe.hpBar.visible = true;
          if (foe.hp <= 0) {
            this.group.remove(foe.group);
            const idx = this.villagers.indexOf(foe);
            if (idx >= 0) this.villagers.splice(idx, 1);
            if (idx < i) i--;
          }
        }
      } else if (v.tribeId > 0 && vIsHostileTribe && (pd < 26 || v.state === 'attack_hq' || v.state === 'chase')) {
        const playerTC = cb.getPlayerTownCenter?.();
        const tcDist = playerTC ? Math.hypot(playerTC.x - v.x, playerTC.z - v.z) : 9999;
        const targetTC = Boolean(playerTC && tcDist < pd + 10);
        const goalX = pd < 28 && !targetTC ? playerPos.x : playerTC ? playerTC.x : 0;
        const goalZ = pd < 28 && !targetTC ? playerPos.z : playerTC ? playerTC.z : 32;
        const dGoal = Math.hypot(goalX - v.x, goalZ - v.z);
        const ang = Math.atan2(goalX - v.x, goalZ - v.z);
        v.yaw = ang;

        if (v.enemyTier === 'archer' && pd < 19 && !targetTC) {
          isAiming = true;
          if (pd < 7) {
            moveX = -Math.sin(ang) * 0.7;
            moveZ = -Math.cos(ang) * 0.7;
          }
          if (v.actionCd <= 0) {
            v.actionCd = 2.1;
            v.swingTimer = 0.34;
            const sy = getTerrainHeight(v.x, v.z) + 1.45;
            this.fireProjectile(v.x, sy, v.z, playerPos.x, playerPos.y + 1.1, playerPos.z, v.damage, 'Flèche rivale');
          }
        } else if (targetTC && playerTC && tcDist <= 4.4) {
          if (v.actionCd <= 0) {
            v.actionCd = v.enemyTier === 'brute' ? 1.1 : 1.0;
            v.swingTimer = 0.34;
            cb.onTownCenterHit?.(playerTC.uid, v.damage, v.enemyTier === 'chief' ? 'Chef rival' : 'Raider rival');
          }
        } else if (pd <= 2.25) {
          if (v.actionCd <= 0) {
            v.actionCd = v.enemyTier === 'scout' ? 0.9 : 1.12;
            v.swingTimer = 0.34;
            const label = v.enemyTier === 'chief' ? 'Chef rival' : v.enemyTier === 'brute' ? 'Brute rivale' : 'Guerrier rival';
            cb.onPlayerHit(v.damage, label);
          }
        } else if (dGoal > (targetTC ? 3.8 : 2.4)) {
          moveX = Math.sin(ang);
          moveZ = Math.cos(ang);
        }
      } else if (v.tribeId === 0) {
        if (v.role === 'guard') {
          const dHome = Math.hypot(v.homeX - v.x, v.homeZ - v.z);
          if (dHome > 9) {
            const ang = Math.atan2(v.homeX - v.x, v.homeZ - v.z);
            v.yaw = ang;
            moveX = Math.sin(ang);
            moveZ = Math.cos(ang);
          } else if (v.workTimer <= 0) {
            v.workTimer = 3.5;
            const pa = Math.random() * Math.PI * 2;
            v.targetX = v.homeX + Math.cos(pa) * 7;
            v.targetZ = v.homeZ + Math.sin(pa) * 7;
          } else {
            const dT = Math.hypot(v.targetX - v.x, v.targetZ - v.z);
            if (dT > 0.8) {
              const ang = Math.atan2(v.targetX - v.x, v.targetZ - v.z);
              v.yaw = ang;
              moveX = Math.sin(ang) * 0.6;
              moveZ = Math.cos(ang) * 0.6;
            }
          }
        } else if (v.state === 'gather') {
          if (v.role === 'fisher') {
            const wx = 18;
            const wz = 72;
            const d = Math.hypot(wx - v.x, wz - v.z);
            if (d > 4.0) {
              const ang = Math.atan2(wx - v.x, wz - v.z);
              v.yaw = ang;
              moveX = Math.sin(ang);
              moveZ = Math.cos(ang);
              v.workTimer = 5.0; // reset 5.0s animation timer while walking!
            } else {
              isWorking = true;
              if (v.workTimer <= 0) {
                v.workTimer = 5.0;
                v.carryRes = 'fish';
                v.state = 'return';
              }
            }
          } else {
            const want: ResourceId =
              v.role === 'lumberjack' ? 'wood' : v.role === 'stonemason' ? 'stone' : 'berry';
            let targetNode: HarvestNode | null = null;
            let ndBest = 60;
            for (let k = 0; k < harvestNodes.length; k++) {
              const n = harvestNodes[k];
              if (n.resource !== want) continue;
              const d = Math.hypot(n.x - v.homeX, n.z - v.homeZ);
              if (d < ndBest) {
                ndBest = d;
                targetNode = n;
              }
            }
            const tx = targetNode ? targetNode.x : v.homeX + 8;
            const tz = targetNode ? targetNode.z : v.homeZ + 4;
            const d = Math.hypot(tx - v.x, tz - v.z);
            if (d > 2.4) {
              const ang = Math.atan2(tx - v.x, tz - v.z);
              v.yaw = ang;
              moveX = Math.sin(ang);
              moveZ = Math.cos(ang);
              v.workTimer = 5.0; // full 5.0s gather animation once arrived!
            } else {
              isWorking = true;
              if (v.workTimer <= 0) {
                v.workTimer = 5.0;
                v.carryRes = want;
                v.state = 'return';
              }
            }
          }
        } else if (v.state === 'return') {
          const d = Math.hypot(v.homeX - v.x, v.homeZ - v.z);
          if (d > 2.4) {
            const ang = Math.atan2(v.homeX - v.x, v.homeZ - v.z);
            v.yaw = ang;
            moveX = Math.sin(ang);
            moveZ = Math.cos(ang);
          } else {
            if (v.carryRes) {
              const depositRes: ResourceId =
                v.role === 'stonemason' && Math.random() < 0.35
                  ? 'flint'
                  : v.role === 'herbalist' && Math.random() < 0.45
                    ? 'plant'
                    : v.carryRes;
              const bLvl = v.homeBuildingUid && cb.getBuildingLevel ? cb.getBuildingLevel(v.homeBuildingUid) : 1;
              cb.onVillagerDeposit(depositRes, bLvl, v.role, v.x, v.z);
            }
            v.carryRes = undefined;
            v.state = 'gather';
            v.workTimer = 5.0;
          }
        }
      }

      let nx = THREE.MathUtils.clamp(v.x + moveX * speed * dt, -WORLD_HALF + 16, WORLD_HALF - 16);
      let nz = THREE.MathUtils.clamp(v.z + moveZ * speed * dt, -WORLD_HALF + 16, WORLD_HALF - 16);
      if (this.voxelBlocks) {
        const col = this.voxelBlocks.resolveCollision(nx, nz, getTerrainHeight(nx, nz), 0.55);
        nx = col.x;
        nz = col.z;
      }
      v.x = nx;
      v.z = nz;
      const y = getTerrainHeight(v.x, v.z);
      const moveMag = Math.hypot(moveX, moveZ);
      v.group.position.set(v.x, y, v.z);
      v.group.rotation.y = v.yaw;

      if (v.rig && pd < 85) {
        const workPose = isAiming
          ? 'aim'
          : isWorking
            ? v.role === 'lumberjack'
              ? 'chop'
              : v.role === 'stonemason'
                ? 'mine'
                : v.role === 'fisher'
                  ? 'fish'
                  : 'gather_low'
            : 'none';
        animateHumanoid(v.rig, elapsed, {
          speedNorm: Math.min(1, moveMag * (speed / 5.4)),
          onGround: true,
          swimming: false,
          swingProgress: v.swingTimer > 0 ? 1.0 - v.swingTimer / 0.34 : 0,
          hasTool: v.role !== 'herbalist',
          workPose,
          phaseOffset: v.phaseOffset,
        });
      }
    }
  }
}
