import * as THREE from 'three';
import { getTerrainHeight, getWaterSurfaceHeight, WORLD_HALF } from '../world/terrainMath';
import type { ResourceId, VillagerRole } from '../core/craftingData';
import type { HarvestNode } from '../world/assetsAndProps';

export interface AnimalEntity {
  id: string;
  kind: 'rabbit' | 'boar';
  group: THREE.Group;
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
  hitFlash: number;
  attackCd: number;
  hpBar: THREE.Mesh;
}

export interface VillagerEntity {
  id: string;
  tribeId: number; // 0 = Outa's tribe (friendly), 1..3 = enemy AI tribes
  role: VillagerRole;
  homeBuildingUid?: string;
  group: THREE.Group;
  hp: number;
  maxHp: number;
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
}

export interface TargetableInfo {
  kind: 'animal' | 'enemy' | 'hq';
  id: string | number;
  label: string;
  dist: number;
  x: number;
  z: number;
}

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

const TRIBE_CONFIGS = [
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
  private tmpMat = new THREE.Matrix4();

  constructor(private scene: THREE.Scene) {
    this.group.name = 'Tribes_And_Wildlife';
    this.scene.add(this.group);
  }

  public registerModel(key: string, proto: THREE.Object3D): void {
    this.models.set(key, proto);
  }

  private cloneProto(key: string, tintHex?: number): THREE.Group {
    const g = new THREE.Group();
    const proto = this.models.get(key);
    if (proto) {
      const c = proto.clone(true);
      if (tintHex !== undefined) {
        c.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh) {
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
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
      } else {
        c.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh) {
            ch.castShadow = true;
            ch.receiveShadow = true;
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
    this.totalEnemyTribes = 0;
  }

  public spawnWildlife(): void {
    // 22 rabbits + 12 wild boars spread around clearings & forests
    for (let i = 0; i < 34; i++) {
      const isBoar = i >= 22;
      const kind = isBoar ? 'boar' : 'rabbit';
      let ax = 0;
      let az = 0;
      for (let t = 0; t < 20; t++) {
        const ang = (i * 1.618 + t * 0.7) * Math.PI * 2;
        const rad = i < 4 ? 12 + i * 4.5 : 28 + ((i * 37) % 150);
        ax = Math.cos(ang) * rad;
        az = 26 + Math.sin(ang) * rad;
        const wy = getWaterSurfaceHeight(ax, az);
        if (wy === null || getTerrainHeight(ax, az) > wy + 0.35) break;
      }
      const g = this.cloneProto(isBoar ? 'animal_boar' : 'animal_rabbit');
      const hpBar = makeHpBar(isBoar ? 1.1 : 0.7, 0xf2a649);
      hpBar.position.y = isBoar ? 1.35 : 0.95;
      g.add(hpBar);
      const y = getTerrainHeight(ax, az);
      g.position.set(ax, y, az);
      this.group.add(g);
      this.animals.push({
        id: `an_${i}`,
        kind,
        group: g,
        hp: isBoar ? 65 : 26,
        maxHp: isBoar ? 65 : 26,
        x: ax,
        z: az,
        yaw: Math.random() * Math.PI * 2,
        homeX: ax,
        homeZ: az,
        targetX: ax,
        targetZ: az,
        timer: Math.random() * 2,
        fleeing: false,
        hitFlash: 0,
        attackCd: 0,
        hpBar,
      });
    }
  }

  public spawnEnemyTribes(count: number): void {
    const clamped = Math.max(0, Math.min(3, Math.floor(count)));
    this.totalEnemyTribes = clamped;
    for (let i = 0; i < clamped; i++) {
      const cfg = TRIBE_CONFIGS[i];
      const hqG = this.cloneProto('tribe_totem', cfg.hex);
      const hqY = getTerrainHeight(cfg.x, cfg.z);
      hqG.position.set(cfg.x, hqY - 0.1, cfg.z);
      hqG.scale.setScalar(1.28);
      const bar = makeHpBar(3.2, cfg.hex);
      bar.position.y = 5.4;
      hqG.add(bar);
      this.group.add(hqG);

      // Decorative enemy camp hut next to totem
      const hut = this.cloneProto('house_cabin');
      hut.position.set(cfg.x + 6.5, getTerrainHeight(cfg.x + 6.5, cfg.z - 2) - 0.2, cfg.z - 2);
      hut.rotation.y = Math.atan2(-cfg.x, 32 - cfg.z);
      hut.scale.setScalar(0.95);
      this.group.add(hut);

      const tribe: EnemyTribe = {
        id: i + 1,
        name: cfg.name,
        color: cfg.color,
        colorHex: cfg.hex,
        hqX: cfg.x,
        hqZ: cfg.z,
        hqHp: 220,
        hqMaxHp: 220,
        hqGroup: hqG,
        hqHpBar: bar,
        alive: true,
        raidTimer: 48 + i * 24,
      };
      this.enemyTribes.push(tribe);

      // Spawn 2 guards + 1 gatherer for each rival tribe
      this.spawnVillager(tribe.id, 'guard', cfg.x + 3.2, cfg.z + 3.2, cfg.hex);
      this.spawnVillager(tribe.id, 'guard', cfg.x - 3.2, cfg.z + 3.8, cfg.hex);
      this.spawnVillager(tribe.id, 'lumberjack', cfg.x - 4.5, cfg.z - 2.5, cfg.hex);
    }
  }

  public spawnVillager(
    tribeId: number,
    role: VillagerRole,
    x: number,
    z: number,
    tintHex?: number,
    homeBuildingUid?: string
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
    const g = this.cloneProto('villager_unit', roleColor);
    if (role === 'guard') {
      const spear = this.cloneProto('tool_spear');
      spear.position.set(0.36, 1.0, 0.14);
      spear.rotation.x = 0.1;
      spear.scale.setScalar(0.95);
      g.add(spear);
    } else if (role === 'lumberjack') {
      const axe = this.cloneProto('tool_axe');
      axe.position.set(0.36, 1.0, 0.14);
      g.add(axe);
    } else if (role === 'stonemason') {
      const pick = this.cloneProto('tool_pickaxe');
      pick.position.set(0.36, 1.0, 0.14);
      g.add(pick);
    } else if (role === 'fisher') {
      const rod = this.cloneProto('tool_rod');
      rod.position.set(0.36, 1.0, 0.14);
      g.add(rod);
    }
    const bar = makeHpBar(1.05, tribeId === 0 ? 0x4fe0a0 : roleColor);
    bar.position.y = 2.15;
    g.add(bar);
    const y = getTerrainHeight(x, z);
    g.position.set(x, y, z);
    this.group.add(g);

    const v: VillagerEntity = {
      id: `v_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      tribeId,
      role,
      homeBuildingUid,
      group: g,
      hp: role === 'guard' ? 110 : 75,
      maxHp: role === 'guard' ? 110 : 75,
      x,
      z,
      yaw: 0,
      homeX: x,
      homeZ: z,
      state: role === 'guard' ? 'patrol' : 'gather',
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

  public findNearestTarget(x: number, z: number, maxDist = 5.0): TargetableInfo | null {
    let best: TargetableInfo | null = null;
    let bestD = maxDist;
    for (const v of this.villagers) {
      if (v.tribeId === 0) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) {
        bestD = d;
        best = { kind: 'enemy', id: v.id, label: 'Guerrier rival', dist: d, x: v.x, z: v.z };
      }
    }
    for (const t of this.enemyTribes) {
      if (!t.alive) continue;
      const d = Math.hypot(t.hqX - x, t.hqZ - z);
      if (d < maxDist + 2.4 && d < bestD + 1.5) {
        bestD = d;
        best = { kind: 'hq', id: t.id, label: `Totem (${t.name})`, dist: d, x: t.hqX, z: t.hqZ };
      }
    }
    for (const a of this.animals) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d < bestD) {
        bestD = d;
        best = {
          kind: 'animal',
          id: a.id,
          label: a.kind === 'boar' ? 'Sanglier' : 'Lapin',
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
      onKillAnimal: (kind: 'rabbit' | 'boar', x: number, z: number) => void;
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
      a.fleeing = a.kind === 'rabbit';
      a.hpBar.visible = true;
      cb.onHitFx(a.x, getTerrainHeight(a.x, a.z) + 0.6, a.z, '#e87856');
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
      cb.onHitFx(v.x, getTerrainHeight(v.x, v.z) + 1.1, v.z, '#f06277');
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
      t.hqHp -= damage;
      t.hqHpBar.visible = true;
      cb.onHitFx(t.hqX, getTerrainHeight(t.hqX, t.hqZ) + 2.2, t.hqZ, t.color);
      if (t.hqHp <= 0) {
        t.alive = false;
        this.group.remove(t.hqGroup);
        cb.onDestroyHq(t);
      }
      return true;
    }
    return false;
  }

  public getAliveEnemyCount(): number {
    return this.enemyTribes.filter((t) => t.alive).length;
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
    }
  ): void {
    void this.tmpMat;
    const faceCam = (bar: THREE.Mesh, ratio: number) => {
      bar.lookAt(camera.position);
      bar.scale.x = Math.max(0.04, ratio);
    };

    // 1. Wild Animals
    for (const a of this.animals) {
      a.timer -= dt;
      a.attackCd = Math.max(0, a.attackCd - dt);
      const pd = Math.hypot(playerPos.x - a.x, playerPos.z - a.z);

      if (a.kind === 'rabbit' && (pd < 8.5 || a.fleeing) && pd < 16) {
        const ang = Math.atan2(a.x - playerPos.x, a.z - playerPos.z);
        a.yaw = ang;
        a.x += Math.sin(ang) * 5.2 * dt;
        a.z += Math.cos(ang) * 5.2 * dt;
        if (pd > 13) a.fleeing = false;
      } else if (a.kind === 'boar' && a.hp < a.maxHp && pd < 14) {
        const ang = Math.atan2(playerPos.x - a.x, playerPos.z - a.z);
        a.yaw = ang;
        if (pd > 1.8) {
          a.x += Math.sin(ang) * 4.5 * dt;
          a.z += Math.cos(ang) * 4.5 * dt;
        } else if (a.attackCd <= 0) {
          a.attackCd = 1.4;
          cb.onPlayerHit(11, 'Sanglier');
        }
      } else {
        if (a.timer <= 0) {
          a.timer = 2.5 + Math.random() * 4.0;
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * 14;
          a.targetX = a.homeX + Math.cos(ang) * r;
          a.targetZ = a.homeZ + Math.sin(ang) * r;
        }
        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          const ang = Math.atan2(dx, dz);
          a.yaw = ang;
          const spd = a.kind === 'boar' ? 1.8 : 2.1;
          a.x += Math.sin(ang) * spd * dt;
          a.z += Math.cos(ang) * spd * dt;
        }
      }
      a.x = THREE.MathUtils.clamp(a.x, -WORLD_HALF + 20, WORLD_HALF - 20);
      a.z = THREE.MathUtils.clamp(a.z, -WORLD_HALF + 20, WORLD_HALF - 20);
      const y = getTerrainHeight(a.x, a.z);
      const hop = a.kind === 'rabbit' ? Math.abs(Math.sin(elapsed * 8.0 + a.homeX)) * 0.14 : 0;
      a.group.position.set(a.x, y + hop, a.z);
      a.group.rotation.y = a.yaw;
      if (a.hp < a.maxHp) {
        a.hpBar.visible = true;
        faceCam(a.hpBar, a.hp / a.maxHp);
      }
    }

    // 2. Enemy Tribe periodic raiders!
    for (const t of this.enemyTribes) {
      if (!t.alive) continue;
      if (t.hqHp < t.hqMaxHp) {
        t.hqHpBar.visible = true;
        faceCam(t.hqHpBar, t.hqHp / t.hqMaxHp);
      }
      t.raidTimer -= dt;
      if (t.raidTimer <= 0) {
        t.raidTimer = 58 + Math.random() * 20;
        const myEnemies = this.villagers.filter((v) => v.tribeId === t.id).length;
        if (myEnemies < 5) {
          const raider = this.spawnVillager(t.id, 'guard', t.hqX + 3, t.hqZ + 3, t.colorHex);
          raider.state = 'attack_hq';
          cb.onRaidAlert(t.name);
        } else {
          // Send existing guard on raid
          const g = this.villagers.find((v) => v.tribeId === t.id && v.role === 'guard');
          if (g) g.state = 'attack_hq';
        }
      }
    }

    // 3. Autonomous Friendly & Enemy Villagers (Age-of-Empires AI!)
    for (let i = this.villagers.length - 1; i >= 0; i--) {
      const v = this.villagers[i];
      v.actionCd = Math.max(0, v.actionCd - dt);
      v.workTimer -= dt;

      if (v.hp < v.maxHp) {
        v.hpBar.visible = true;
        faceCam(v.hpBar, v.hp / v.maxHp);
      }

      // Check for nearby rival units to defend village automatically!
      let foe: VillagerEntity | null = null;
      let foeDist = v.tribeId === 0 ? 22 : 16;
      for (const other of this.villagers) {
        if (other.tribeId === v.tribeId) continue;
        const d = Math.hypot(other.x - v.x, other.z - v.z);
        if (d < foeDist) {
          foeDist = d;
          foe = other;
        }
      }

      const pd = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
      let moveX = 0;
      let moveZ = 0;
      let speed = v.role === 'guard' ? 4.2 : 3.4;

      if (foe) {
        const ang = Math.atan2(foe.x - v.x, foe.z - v.z);
        v.yaw = ang;
        if (foeDist > 1.9) {
          moveX = Math.sin(ang);
          moveZ = Math.cos(ang);
        } else if (v.actionCd <= 0) {
          v.actionCd = 1.05;
          foe.hp -= v.role === 'guard' ? 18 : 10;
          foe.hpBar.visible = true;
          if (foe.hp <= 0) {
            this.group.remove(foe.group);
            const idx = this.villagers.indexOf(foe);
            if (idx >= 0) this.villagers.splice(idx, 1);
            if (idx < i) i--;
          }
        }
      } else if (v.tribeId > 0 && (pd < 18 || v.state === 'attack_hq')) {
        const goalX = pd < 18 ? playerPos.x : 0;
        const goalZ = pd < 18 ? playerPos.z : 32;
        const dGoal = Math.hypot(goalX - v.x, goalZ - v.z);
        const ang = Math.atan2(goalX - v.x, goalZ - v.z);
        v.yaw = ang;
        if (pd <= 2.2) {
          if (v.actionCd <= 0) {
            v.actionCd = 1.25;
            cb.onPlayerHit(12, 'Guerrier rival');
          }
        } else if (dGoal > 2.5) {
          moveX = Math.sin(ang);
          moveZ = Math.cos(ang);
        }
      } else if (v.tribeId === 0) {
        // Friendly villager autonomous gathering loop!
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
            // Walk gently toward lake shore `(20, 68)` then fish!
            const wx = 18;
            const wz = 72;
            const d = Math.hypot(wx - v.x, wz - v.z);
            if (d > 4.0) {
              const ang = Math.atan2(wx - v.x, wz - v.z);
              v.yaw = ang;
              moveX = Math.sin(ang);
              moveZ = Math.cos(ang);
            } else if (v.workTimer <= 0) {
              v.workTimer = 4.2;
              v.carryRes = 'fish';
              v.state = 'return';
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
            } else if (v.workTimer <= 0) {
              v.workTimer = 3.6;
              v.carryRes = want;
              v.state = 'return';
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
              cb.onVillagerDeposit(depositRes, 1, v.role, v.x, v.z);
            }
            v.carryRes = undefined;
            v.state = 'gather';
          }
        }
      }

      v.x = THREE.MathUtils.clamp(v.x + moveX * speed * dt, -WORLD_HALF + 16, WORLD_HALF - 16);
      v.z = THREE.MathUtils.clamp(v.z + moveZ * speed * dt, -WORLD_HALF + 16, WORLD_HALF - 16);
      const y = getTerrainHeight(v.x, v.z);
      const moving = Math.hypot(moveX, moveZ) > 0.05;
      const bob = moving ? Math.abs(Math.sin(elapsed * 8.5 + i)) * 0.10 : Math.sin(elapsed * 2.5 + i) * 0.02;
      v.group.position.set(v.x, y + bob, v.z);
      v.group.rotation.y = v.yaw;
    }
  }
}
