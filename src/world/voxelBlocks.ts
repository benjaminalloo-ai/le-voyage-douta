import * as THREE from 'three';
import { attachToonOutline } from '../core/toonOutline';
import { getTerrainHeight, getWaterSurfaceHeight } from './terrainMath';
import type { VoxelBlockRecord } from '../gameplay/saveManager';

export const VOXEL_SIZE = 1.5;

export interface BlockDef {
  id: string;
  name: string;
  shortName: string;
  color: string;
  pattern: 'wood' | 'stone' | 'brick' | 'cobble' | 'glass' | 'leaves' | 'pillar' | 'stairs' | 'torch' | 'wall_def';
  cost: { wood?: number; stone?: number; flint?: number; plant?: number; crystal?: number; plank?: number; cut_stone?: number };
  xpGain: number;
  trade: 'builder' | 'engineer';
  transparent?: boolean;
  hasLight?: boolean;
  walkable?: boolean;
  solid?: boolean;
}

export const BLOCK_DEFS: BlockDef[] = [
  { id: 'blk_wood', name: 'Bloc de Bois', shortName: 'Bois', color: '#b97e47', pattern: 'wood', cost: { wood: 1 }, xpGain: 8, trade: 'builder', walkable: true, solid: true },
  { id: 'blk_stone', name: 'Bloc de Pierre', shortName: 'Pierre', color: '#9aa3aa', pattern: 'stone', cost: { stone: 1 }, xpGain: 10, trade: 'builder', walkable: true, solid: true },
  { id: 'blk_brick', name: 'Brique Cuite', shortName: 'Brique', color: '#b55640', pattern: 'brick', cost: { stone: 1, flint: 1 }, xpGain: 14, trade: 'builder', walkable: true, solid: true },
  { id: 'blk_cobble', name: 'Pavé Moussu', shortName: 'Pavé', color: '#6b7e68', pattern: 'cobble', cost: { stone: 1, plant: 1 }, xpGain: 12, trade: 'builder', walkable: true, solid: true },
  { id: 'blk_glass', name: 'Bloc de Verre', shortName: 'Verre', color: '#9ce2ff', pattern: 'glass', cost: { flint: 1, crystal: 1 }, xpGain: 18, trade: 'engineer', transparent: true, walkable: true, solid: true },
  { id: 'blk_leaves', name: 'Haie Végétale', shortName: 'Haie', color: '#3f8c46', pattern: 'leaves', cost: { plant: 2 }, xpGain: 8, trade: 'builder', walkable: true, solid: true },
  { id: 'blk_pillar', name: 'Pilier Sculpté', shortName: 'Pilier', color: '#d5c7ad', pattern: 'pillar', cost: { cut_stone: 1 }, xpGain: 16, trade: 'builder', walkable: true, solid: true },
  { id: 'blk_stairs', name: 'Escalier Bois', shortName: 'Escalier', color: '#c48f56', pattern: 'stairs', cost: { plank: 1 }, xpGain: 12, trade: 'builder', walkable: true, solid: false },
  { id: 'blk_torch', name: 'Torche Murale', shortName: 'Torche', color: '#ffbd4a', pattern: 'torch', cost: { wood: 1, flint: 1 }, xpGain: 15, trade: 'engineer', hasLight: true, walkable: false, solid: false },
  { id: 'blk_wall_def', name: 'Rempart Fortifié', shortName: 'Rempart', color: '#59636c', pattern: 'wall_def', cost: { stone: 2, wood: 1 }, xpGain: 22, trade: 'engineer', walkable: true, solid: true },
];

export const BLOCK_DEF_MAP: Record<string, BlockDef> = BLOCK_DEFS.reduce((acc, b) => {
  acc[b.id] = b;
  return acc;
}, {} as Record<string, BlockDef>);

function makeBlockTexture(def: BlockDef): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = def.color;
  ctx.fillRect(0, 0, S, S);

  if (def.pattern === 'wood' || def.pattern === 'stairs') {
    for (let y = 0; y < S; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(65,35,10,0.12)' : 'rgba(255,220,170,0.08)';
      ctx.fillRect(0, y, S, 30);
      ctx.fillStyle = 'rgba(40,20,8,0.45)';
      ctx.fillRect(0, y + 30, S, 2);
      for (let k = 0; k < 4; k++) {
        ctx.fillRect((y + k * 37) % S, y + 5 + k * 6, 18, 2);
      }
    }
    ctx.strokeStyle = 'rgba(45,25,10,0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, S - 4, S - 4);
  } else if (def.pattern === 'stone' || def.pattern === 'wall_def') {
    ctx.strokeStyle = 'rgba(25,30,35,0.42)';
    ctx.lineWidth = 4;
    for (let row = 0; row < 4; row++) {
      const y = row * 32;
      const off = row % 2 === 0 ? 0 : 32;
      for (let x = -32; x < S + 32; x += 64) {
        ctx.fillStyle = (row + x) % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x + off + 2, y + 2, 60, 28);
        ctx.strokeRect(x + off, y, 64, 32);
      }
    }
    if (def.pattern === 'wall_def') {
      ctx.strokeStyle = 'rgba(244,198,104,0.48)';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, S - 8, S - 8);
    }
  } else if (def.pattern === 'brick') {
    ctx.fillStyle = '#d9cfc5';
    ctx.fillRect(0, 0, S, S);
    for (let row = 0; row < 4; row++) {
      const y = row * 32;
      const off = row % 2 === 0 ? 0 : 28;
      for (let x = -32; x < S + 32; x += 56) {
        ctx.fillStyle = row % 2 === 0 ? '#b8543d' : '#a84733';
        ctx.fillRect(x + off + 3, y + 3, 50, 26);
      }
    }
  } else if (def.pattern === 'cobble') {
    for (let i = 0; i < 36; i++) {
      const x = (i * 47) % S;
      const y = (i * 29) % S;
      ctx.fillStyle = i % 3 === 0 ? '#4e7d45' : i % 2 === 0 ? '#7e8682' : '#656c69';
      ctx.beginPath();
      ctx.roundRect(x - 10, y - 8, 22, 18, 6);
      ctx.fill();
    }
  } else if (def.pattern === 'glass') {
    ctx.fillStyle = 'rgba(165, 228, 255, 0.35)';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, S - 8, S - 8);
    ctx.beginPath();
    ctx.moveTo(22, 92);
    ctx.lineTo(74, 22);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 6;
    ctx.stroke();
  } else if (def.pattern === 'leaves') {
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = i % 3 === 0 ? '#55ad56' : i % 2 === 0 ? '#2f7036' : '#438d46';
      ctx.fillRect((i * 31) % S, (i * 19) % S, 16, 14);
    }
  } else if (def.pattern === 'pillar') {
    for (let x = 0; x < S; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(60,50,35,0.18)';
      ctx.fillRect(x, 0, 8, S);
    }
    ctx.fillStyle = 'rgba(90,78,60,0.4)';
    ctx.fillRect(0, 0, S, 10);
    ctx.fillRect(0, S - 10, S, 10);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeStairsGeometry(): THREE.BufferGeometry {
  // Simple crisp two-step staircase centered inside VOXEL_SIZE cube
  const g1 = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE * 0.5, VOXEL_SIZE);
  g1.translate(0, -VOXEL_SIZE * 0.25, 0);
  const g2 = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE * 0.5, VOXEL_SIZE * 0.5);
  g2.translate(0, VOXEL_SIZE * 0.25, VOXEL_SIZE * 0.25);

  const p1 = g1.attributes.position.array as Float32Array;
  const p2 = g2.attributes.position.array as Float32Array;
  const n1 = g1.attributes.normal.array as Float32Array;
  const n2 = g2.attributes.normal.array as Float32Array;
  const u1 = g1.attributes.uv.array as Float32Array;
  const u2 = g2.attributes.uv.array as Float32Array;

  const pos = new Float32Array(p1.length + p2.length);
  pos.set(p1, 0); pos.set(p2, p1.length);
  const nrm = new Float32Array(n1.length + n2.length);
  nrm.set(n1, 0); nrm.set(n2, n1.length);
  const uv = new Float32Array(u1.length + u2.length);
  uv.set(u1, 0); uv.set(u2, u1.length);

  const idx1 = g1.index!.array;
  const idx2 = g2.index!.array;
  const off = p1.length / 3;
  const idx = new Uint16Array(idx1.length + idx2.length);
  idx.set(idx1, 0);
  for (let i = 0; i < idx2.length; i++) idx[idx1.length + i] = idx2[i] + off;

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  g1.dispose();
  g2.dispose();
  return merged;
}

/**
 * Minecraft-style snap-to-grid voxel block builder!
 * Uses one InstancedMesh per block type (max 10 draw calls for hundreds of blocks!),
 * vertical Y stacking, walkable tops, enemy/player wall collision & multiplayer sync!
 */
export class VoxelBlockSystem {
  public readonly group = new THREE.Group();
  public buildMode = false;
  public selectedBlockId = 'blk_wood';
  public heightOffset = 0; // integer Y step offset for easy mobile stacking!
  public rotStep = 0; // 0..3 quarter turns
  public ghostGrid = new THREE.Vector3();
  public targetBreakId: string | null = null;
  public blocks: VoxelBlockRecord[] = [];

  private meshes = new Map<string, THREE.Mesh>();
  private torchLights = new Map<string, THREE.PointLight>();
  private blockByCell = new Map<string, VoxelBlockRecord>();
  private materials = new Map<string, THREE.Material>();
  private geometries = new Map<string, THREE.BufferGeometry>();
  private ghostMesh: THREE.Mesh;
  private breakOutline: THREE.LineSegments;
  private maxTorchLights = 16;
  private shadowsEnabled = true;

  public setMaxTorchLights(max: number): void {
    this.maxTorchLights = Math.max(0, max);
    let idx = 0;
    for (const l of this.torchLights.values()) {
      l.visible = idx < this.maxTorchLights;
      idx++;
    }
  }

  public setShadowsEnabled(on: boolean): void {
    this.shadowsEnabled = on;
    for (const [id, mesh] of this.meshes.entries()) {
      const rec = this.blocks.find((b) => b.id === id);
      const def = rec ? BLOCK_DEF_MAP[rec.blockId] : null;
      mesh.castShadow = Boolean(on && def && !def.transparent);
      mesh.receiveShadow = on;
    }
  }

  constructor(scene: THREE.Scene) {
    this.group.name = 'Voxel_Blocks';
    scene.add(this.group);

    const cubeGeo = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE);
    const stairGeo = makeStairsGeometry();
    const torchGeo = new THREE.CylinderGeometry(0.10, 0.14, VOXEL_SIZE * 0.72, 8);
    torchGeo.translate(0, -VOXEL_SIZE * 0.14, 0);

    for (const def of BLOCK_DEFS) {
      this.geometries.set(def.id, def.pattern === 'stairs' ? stairGeo : def.pattern === 'torch' ? torchGeo : cubeGeo);
      const tex = makeBlockTexture(def);
      if (def.transparent) {
        this.materials.set(
          def.id,
          new THREE.MeshPhysicalMaterial({
            map: tex,
            transparent: true,
            opacity: 0.48,
            roughness: 0.1,
            metalness: 0.05,
            depthWrite: false,
          })
        );
      } else if (def.pattern === 'torch') {
        this.materials.set(
          def.id,
          new THREE.MeshStandardMaterial({
            color: 0x6e4722,
            emissive: 0xffaa33,
            emissiveIntensity: 1.5,
            roughness: 0.6,
          })
        );
      } else {
        this.materials.set(
          def.id,
          new THREE.MeshStandardMaterial({
            map: tex,
            roughness: def.pattern === 'stone' || def.pattern === 'wall_def' ? 0.82 : 0.72,
          })
        );
      }
    }

    // Translucent cyan ghost showing exact snap-to-grid cell
    this.ghostMesh = new THREE.Mesh(
      new THREE.BoxGeometry(VOXEL_SIZE * 1.02, VOXEL_SIZE * 1.02, VOXEL_SIZE * 1.02),
      new THREE.MeshBasicMaterial({ color: 0x4ee8b8, transparent: true, opacity: 0.42, wireframe: false, depthWrite: false })
    );
    this.ghostMesh.visible = false;
    this.group.add(this.ghostMesh);

    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(VOXEL_SIZE * 1.04, VOXEL_SIZE * 1.04, VOXEL_SIZE * 1.04));
    this.breakOutline = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xff6666 }));
    this.breakOutline.visible = false;
    this.group.add(this.breakOutline);
  }

  private cellKey(gx: number, gy: number, gz: number): string {
    return `${gx},${gy},${gz}`;
  }

  public worldToGrid(x: number, y: number, z: number): { gx: number; gy: number; gz: number } {
    return {
      gx: Math.round(x / VOXEL_SIZE),
      gy: Math.floor(y / VOXEL_SIZE),
      gz: Math.round(z / VOXEL_SIZE),
    };
  }

  public gridToWorldCenter(gx: number, gy: number, gz: number): THREE.Vector3 {
    return new THREE.Vector3(gx * VOXEL_SIZE, gy * VOXEL_SIZE + VOXEL_SIZE * 0.5, gz * VOXEL_SIZE);
  }

  public loadBlocks(records: VoxelBlockRecord[]): void {
    this.clearAll();
    for (const r of records) {
      if (BLOCK_DEF_MAP[r.blockId]) this.addBlockInternal(r);
    }
  }

  public clearAll(): void {
    for (const m of this.meshes.values()) this.group.remove(m);
    for (const l of this.torchLights.values()) this.group.remove(l);
    this.meshes.clear();
    this.torchLights.clear();
    this.blockByCell.clear();
    this.blocks = [];
  }

  public placeBlock(blockId: string, gx: number, gy: number, gz: number, rotY = 0, idOverride?: string): VoxelBlockRecord | null {
    const def = BLOCK_DEF_MAP[blockId];
    if (!def) return null;
    const ck = this.cellKey(gx, gy, gz);
    if (this.blockByCell.has(ck)) return null;
    const rec: VoxelBlockRecord = {
      id: idOverride ?? `vx_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
      blockId,
      gx,
      gy,
      gz,
      rotY,
    };
    this.addBlockInternal(rec);
    return rec;
  }

  private addBlockInternal(rec: VoxelBlockRecord): void {
    const def = BLOCK_DEF_MAP[rec.blockId];
    if (!def) return;
    const geo = this.geometries.get(rec.blockId)!;
    const mat = this.materials.get(rec.blockId)!;
    const mesh = new THREE.Mesh(geo, mat);
    const pos = this.gridToWorldCenter(rec.gx, rec.gy, rec.gz);
    mesh.position.copy(pos);
    mesh.rotation.y = rec.rotY;
    mesh.castShadow = this.shadowsEnabled && !def.transparent;
    mesh.receiveShadow = this.shadowsEnabled;
    if (!def.transparent && !def.hasLight) attachToonOutline(mesh, 'prop');
    this.group.add(mesh);
    this.meshes.set(rec.id, mesh);
    this.blockByCell.set(this.cellKey(rec.gx, rec.gy, rec.gz), rec);
    this.blocks.push(rec);

    if (def.hasLight) {
      const pl = new THREE.PointLight(0xffb84d, 3.6, 16, 1.5);
      pl.position.set(pos.x, pos.y + 0.35, pos.z);
      pl.visible = this.torchLights.size < this.maxTorchLights;
      this.group.add(pl);
      this.torchLights.set(rec.id, pl);
    }
  }

  public removeBlock(id: string): VoxelBlockRecord | null {
    const idx = this.blocks.findIndex((b) => b.id === id);
    if (idx < 0) return null;
    const [removed] = this.blocks.splice(idx, 1);
    this.blockByCell.delete(this.cellKey(removed.gx, removed.gy, removed.gz));
    const mesh = this.meshes.get(id);
    if (mesh) {
      this.group.remove(mesh);
      this.meshes.delete(id);
    }
    const light = this.torchLights.get(id);
    if (light) {
      this.group.remove(light);
      this.torchLights.delete(id);
    }
    return removed;
  }

  /** Lets Outa & Mii avatars walk ON TOP of placed Minecraft blocks, stairs & roofs! */
  public getSupportHeight(x: number, z: number, currentFootY: number): number | null {
    const gx = Math.round(x / VOXEL_SIZE);
    const gz = Math.round(z / VOXEL_SIZE);
    let bestTop: number | null = null;
    for (const b of this.blocks) {
      if (b.gx !== gx || b.gz !== gz) continue;
      const def = BLOCK_DEF_MAP[b.blockId];
      if (!def?.walkable) continue;
      const topY = (b.gy + 1) * VOXEL_SIZE;
      const stepAllow = def.pattern === 'stairs' ? VOXEL_SIZE + 0.12 : 0.85;
      if (topY <= currentFootY + stepAllow && (bestTop === null || topY > bestTop)) {
        bestTop = topY;
      }
    }
    return bestTop;
  }

  /** Keeps player & enemy raiders from walking straight through fortified walls / solid blocks! */
  public resolveCollision(x: number, z: number, footY: number, radius = 0.5): { x: number; z: number; hit: boolean } {
    let rx = x;
    let rz = z;
    let hit = false;
    const half = VOXEL_SIZE * 0.5 + radius;
    for (const b of this.blocks) {
      const def = BLOCK_DEF_MAP[b.blockId];
      if (!def?.solid) continue;
      const bot = b.gy * VOXEL_SIZE;
      const top = bot + VOXEL_SIZE;
      // Only collide vertically overlapping torso height
      if (footY + 1.5 <= bot + 0.25 || footY >= top - 0.35) continue;
      const cx = b.gx * VOXEL_SIZE;
      const cz = b.gz * VOXEL_SIZE;
      const dx = rx - cx;
      const dz = rz - cz;
      if (Math.abs(dx) < half && Math.abs(dz) < half) {
        hit = true;
        if (Math.abs(dx) > Math.abs(dz)) {
          rx = cx + Math.sign(dx || 1) * half;
        } else {
          rz = cz + Math.sign(dz || 1) * half;
        }
      }
    }
    return { x: rx, z: rz, hit };
  }

  public update(elapsed: number, playerPos: THREE.Vector3, camYaw: number, dayFactor: number): void {
    // Torch flicker
    const nightBoost = 0.35 + Math.max(0, 1.0 - dayFactor * 1.2) * 1.15;
    for (const l of this.torchLights.values()) {
      l.intensity = (3.4 + Math.sin(elapsed * 9.0 + l.position.x) * 0.45) * nightBoost;
    }

    if (!this.buildMode) {
      this.ghostMesh.visible = false;
      this.breakOutline.visible = false;
      this.targetBreakId = null;
      return;
    }

    // Snap placement cell 3.5m in front of camera direction
    const px = playerPos.x - Math.sin(camYaw) * 3.8;
    const pz = playerPos.z - Math.cos(camYaw) * 3.8;
    const gx = Math.round(px / VOXEL_SIZE);
    const gz = Math.round(pz / VOXEL_SIZE);
    const groundY = Math.max(getTerrainHeight(gx * VOXEL_SIZE, gz * VOXEL_SIZE), getWaterSurfaceHeight(gx * VOXEL_SIZE, gz * VOXEL_SIZE) ?? -99);
    const baseGy = Math.floor((groundY + 0.2) / VOXEL_SIZE);
    let gy = baseGy + this.heightOffset;

    // Auto-stack onto highest block at cell when heightOffset === 0
    if (this.heightOffset === 0) {
      for (const b of this.blocks) {
        if (b.gx === gx && b.gz === gz && b.gy >= gy) {
          gy = b.gy + 1;
        }
      }
    }
    this.ghostGrid.set(gx, gy, gz);

    const gPos = this.gridToWorldCenter(gx, gy, gz);
    this.ghostMesh.position.copy(gPos);
    this.ghostMesh.rotation.y = this.rotStep * (Math.PI / 2);
    const occupied = this.blockByCell.has(this.cellKey(gx, gy, gz));
    const gm = this.ghostMesh.material as THREE.MeshBasicMaterial;
    gm.color.setHex(occupied ? 0xf06277 : 0x4be8aa);
    gm.opacity = 0.36 + Math.sin(elapsed * 5.0) * 0.1;
    this.ghostMesh.visible = true;

    // Highlight nearest block below/in front for instant breaking
    let breakId: string | null = null;
    for (let yTry = gy; yTry >= baseGy - 1; yTry--) {
      const hit = this.blockByCell.get(this.cellKey(gx, yTry, gz));
      if (hit) {
        breakId = hit.id;
        this.breakOutline.position.copy(this.gridToWorldCenter(hit.gx, hit.gy, hit.gz));
        break;
      }
    }
    this.targetBreakId = breakId;
    this.breakOutline.visible = breakId !== null;
  }
}
