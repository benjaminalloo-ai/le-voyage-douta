import * as THREE from 'three';
import {
  getTerrainHeight,
  getTerrainNormal,
  getBiome,
  getPathFactor,
  getWaterSurfaceHeight,
  IS_NAMAQUALAND,
} from './terrainMath';
import type { ColliderCircle, QualityId, WorldState } from '../core/types';

const QUALITY_GRASS_BUDGET: Record<QualityId, { count: number; radius: number }> = {
  eco_plus: { count: 280, radius: 22 },
  eco: { count: 560, radius: 28 },
  balanced: { count: 1150, radius: 36 },
  ultra: { count: 1850, radius: 44 },
};

/**
 * Builds one rounded, organically arched 3-blade stylized grass tuft (24 tris total)
 * matching Zelda: Breath of the Wild / Kena / Pixar meadow silhouette.
 */
function buildTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const blades = [
    { ox: -0.09, oz: 0.02, rotY: -0.35, h: 0.44, w: 0.11, bend: 0.16 },
    { ox: 0.0, oz: -0.04, rotY: 0.25, h: 0.56, w: 0.125, bend: 0.14 },
    { ox: 0.10, oz: 0.03, rotY: 1.05, h: 0.38, w: 0.105, bend: 0.18 },
  ];
  const segs = 3;
  let vertOffset = 0;

  for (const b of blades) {
    const cosY = Math.cos(b.rotY);
    const sinY = Math.sin(b.rotY);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs; // 0 = root, 1 = tip
      const halfW = b.w * 0.5 * (1.0 - Math.pow(t, 1.35) * 0.94);
      const y = b.h * (t - t * t * 0.12);
      const zCurve = b.bend * t * t;

      // Left / right vertices of ribbon (single apex collapsed cleanly at tip)
      for (const side of [-1, 1]) {
        const lx = side * halfW;
        const rx = b.ox + lx * cosY + zCurve * sinY;
        const rz = b.oz - lx * sinY + zCurve * cosY;
        positions.push(rx, y, rz);
        uvs.push(side < 0 ? 0 : 1, t);
        // Upward-blended rounded normal prevents flat dark card artifacts
        normals.push(sinY * 0.18, 0.95, cosY * 0.18);
      }
    }

    for (let s = 0; s < segs; s++) {
      const a = vertOffset + s * 2;
      const bIdx = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, bIdx, bIdx, c, d);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Dynamic wind-swaying stylized 3D grass ring anchored around the player AND clustered
 * softly around rocks/boulders. Uses a single InstancedMesh + lightweight vertex wind
 * & sunlit translucency shader so Android GPUs stay silky smooth.
 */
export class StylizedGrassSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly maxCount = 1850;
  private readonly dummy = new THREE.Object3D();
  private lastCellX = 1e9;
  private lastCellZ = 1e9;
  private lastQuality: QualityId | null = null;
  private colliders: ColliderCircle[] = [];

  private readonly uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
    uWindDir: { value: new THREE.Vector2(0.9, 0.4) },
    uBaseColor: { value: new THREE.Color(0x2d7b38) },
    uTipColor: { value: new THREE.Color(0xbce252) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1cc) },
    uDayFactor: { value: 1.0 },
    uSnow: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0xc6e4fc) },
    uFogDensity: { value: 0.0024 },
  };

  private springBase = new THREE.Color(IS_NAMAQUALAND ? 0x6f7c34 : 0x2f863b);
  private springTip = new THREE.Color(IS_NAMAQUALAND ? 0xd9c95a : 0xc6eb5c);
  private summerBase = new THREE.Color(IS_NAMAQUALAND ? 0x7c742c : 0x267434);
  private summerTip = new THREE.Color(IS_NAMAQUALAND ? 0xe3b854 : 0xa6d94c);
  private autumnBase = new THREE.Color(IS_NAMAQUALAND ? 0x8a5f2a : 0x6e5e26);
  private autumnTip = new THREE.Color(IS_NAMAQUALAND ? 0xe8a446 : 0xeab84e);
  private winterBase = new THREE.Color(IS_NAMAQUALAND ? 0x6b7768 : 0x68808a);
  private winterTip = new THREE.Color(IS_NAMAQUALAND ? 0xcfd6b8 : 0xe2eef8);

  constructor(colliders: ColliderCircle[]) {
    this.colliders = colliders;
    const geom = buildTuftGeometry();

    // Custom ultra-lightweight ShaderMaterial (zero PBR overhead, rich Pixar/BotW gradient + wind + SSS!)
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        varying float vHeight;
        varying vec3 vWorldPos;

        void main() {
          vHeight = uv.y;
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 wp = instanceMatrix * vec4(position, 1.0);

          // Organic wind wave + gust ripple across the meadow
          float phase = uTime * (1.8 + uWindStrength * 1.6) + instOrigin.x * 0.22 + instOrigin.z * 0.19;
          float gust = sin(uTime * 0.65 + instOrigin.x * 0.06 - instOrigin.z * 0.05) * 0.5 + 0.5;
          float sway = (sin(phase) * 0.65 + sin(phase * 2.1 + 1.3) * 0.35 + gust * 0.55) * uWindStrength;
          float bend = uv.y * uv.y * 0.22;
          wp.x += uWindDir.x * sway * bend;
          wp.z += uWindDir.y * sway * bend;
          wp.y -= abs(sway) * uv.y * uv.y * 0.05;

          vec4 worldFinal = modelMatrix * wp;
          vWorldPos = worldFinal.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldFinal;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uBaseColor;
        uniform vec3 uTipColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uDayFactor;
        uniform float uSnow;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying float vHeight;
        varying vec3 vWorldPos;

        void main() {
          // Soft painted root-to-tip sunlit gradient + frosted winter tips
          vec3 col = mix(uBaseColor, uTipColor, smoothstep(0.0, 0.92, vHeight));
          col = mix(col, vec3(0.88, 0.93, 0.98), smoothstep(0.45, 0.98, vHeight) * uSnow * 0.72);

          // Gentle ambient root darkening + warm backlit translucency (SSS)
          float ao = mix(0.58, 1.14, smoothstep(0.0, 0.85, vHeight));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float backLit = pow(max(dot(-V, normalize(uSunDir)), 0.0), 2.5);
          float dayLift = mix(0.26, 1.0, uDayFactor);

          vec3 lit = col * ao * mix(vec3(0.62, 0.78, 0.95), vec3(1.06, 1.04, 0.92), uDayFactor) * dayLift;
          lit += uSunColor * vec3(0.75, 0.95, 0.28) * backLit * (0.28 + vHeight * 0.42) * dayLift;

          // Match scene FogExp2 seamlessly
          float dist = length(cameraPosition - vWorldPos);
          float fogF = 1.0 - exp(-(uFogDensity * dist) * (uFogDensity * dist));
          lit = mix(lit, uFogColor, clamp(fogF, 0.0, 1.0));

          gl_FragColor = vec4(lit, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.mesh = new THREE.InstancedMesh(geom, mat, this.maxCount);
    this.mesh.name = 'Stylized_WindGrass';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  public setColliders(colliders: ColliderCircle[]): void {
    this.colliders = colliders;
    this.lastCellX = 1e9; // force refresh once world assets populate colliders
  }

  public update(
    elapsed: number,
    playerPos: THREE.Vector3,
    state: WorldState,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    dayFactor: number,
    fogColor: THREE.Color,
    fogDensity: number
  ): void {
    const budget = QUALITY_GRASS_BUDGET[state.quality];
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uWindStrength.value = state.windStrength;
    this.uniforms.uWindDir.value.set(Math.cos(state.windAngle), Math.sin(state.windAngle));
    this.uniforms.uSunDir.value.copy(sunDir);
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uDayFactor.value = dayFactor;
    this.uniforms.uSnow.value = state.snowAmount;
    this.uniforms.uFogColor.value.copy(fogColor);
    this.uniforms.uFogDensity.value = fogDensity;

    // Smooth seasonal grass palette
    const sb = ((state.seasonBlend % 4) + 4) % 4;
    if (sb < 1) {
      this.uniforms.uBaseColor.value.copy(this.springBase).lerp(this.summerBase, sb);
      this.uniforms.uTipColor.value.copy(this.springTip).lerp(this.summerTip, sb);
    } else if (sb < 2) {
      this.uniforms.uBaseColor.value.copy(this.summerBase).lerp(this.autumnBase, sb - 1);
      this.uniforms.uTipColor.value.copy(this.summerTip).lerp(this.autumnTip, sb - 1);
    } else if (sb < 3) {
      this.uniforms.uBaseColor.value.copy(this.autumnBase).lerp(this.winterBase, sb - 2);
      this.uniforms.uTipColor.value.copy(this.autumnTip).lerp(this.winterTip, sb - 2);
    } else {
      this.uniforms.uBaseColor.value.copy(this.winterBase).lerp(this.springBase, sb - 3);
      this.uniforms.uTipColor.value.copy(this.winterTip).lerp(this.springTip, sb - 3);
    }

    // Snap refresh to 3.5m grid cells so grass stays rooted while walking & avoids per-frame CPU work
    const cellX = Math.floor(playerPos.x / 3.5);
    const cellZ = Math.floor(playerPos.z / 3.5);
    if (cellX === this.lastCellX && cellZ === this.lastCellZ && state.quality === this.lastQuality) return;
    this.lastCellX = cellX;
    this.lastCellZ = cellZ;
    this.lastQuality = state.quality;

    const r = budget.radius;
    const target = budget.count;
    const spacing = Math.max(0.85, (r * 2) / Math.sqrt(target * 1.15));
    const minIx = Math.floor((playerPos.x - r) / spacing);
    const maxIx = Math.ceil((playerPos.x + r) / spacing);
    const minIz = Math.floor((playerPos.z - r) / spacing);
    const maxIz = Math.ceil((playerPos.z + r) / spacing);

    let placed = 0;
    const rSq = r * r;

    // First ring: hug nearby rocks / boulders / trees for grounded Zelda-style silhouettes!
    for (let i = 0; i < this.colliders.length && placed < Math.floor(target * 0.28); i++) {
      const col = this.colliders[i];
      const dx = col.x - playerPos.x;
      const dz = col.z - playerPos.z;
      if (dx * dx + dz * dz > rSq) continue;
      if (col.r < 0.65 || col.r > 3.2) continue;
      const biome = getBiome(col.x, col.z);
      if ((!IS_NAMAQUALAND && biome === 'desert') || biome === 'ocean' || biome === 'beach' || biome === 'snow_mountain') continue;
      const tuftsAround = 4;
      for (let t = 0; t < tuftsAround && placed < target; t++) {
        const h1 = hash2(Math.round(col.x * 10) + t * 13, Math.round(col.z * 10) - t * 7);
        const ang = (t / tuftsAround) * Math.PI * 2 + h1 * 1.1;
        const rad = col.r + 0.16 + h1 * 0.55;
        const gx = col.x + Math.cos(ang) * rad;
        const gz = col.z + Math.sin(ang) * rad;
        if (getPathFactor(gx, gz) > 0.48) continue;
        const gy = getTerrainHeight(gx, gz);
        const wY = getWaterSurfaceHeight(gx, gz);
        if (wY !== null && gy < wY + 0.22) continue;
        const s = 0.85 + h1 * 0.62;
        this.dummy.position.set(gx, gy - 0.05, gz);
        this.dummy.rotation.set(0, h1 * Math.PI * 2, 0);
        this.dummy.scale.set(s, s * (0.9 + hash2(t, i) * 0.45), s);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(placed++, this.dummy.matrix);
      }
    }

    // Second pass: continuous world-locked meadow grass carpet around the player
    for (let iz = minIz; iz <= maxIz && placed < target; iz++) {
      for (let ix = minIx; ix <= maxIx && placed < target; ix++) {
        const h1 = hash2(ix, iz);
        const h2 = hash2(ix + 31.7, iz - 19.3);
        const gx = (ix + (h1 - 0.5) * 0.88) * spacing;
        const gz = (iz + (h2 - 0.5) * 0.88) * spacing;
        const dx = gx - playerPos.x;
        const dz = gz - playerPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > rSq) continue;
        const biome = getBiome(gx, gz);
        if ((!IS_NAMAQUALAND && biome === 'desert') || biome === 'ocean' || biome === 'beach' || biome === 'snow_mountain') continue;
        if (IS_NAMAQUALAND && h1 > 0.58) continue; // let red terracotta earth shine between tufts
        if (getPathFactor(gx, gz) > 0.44) continue;
        const gy = getTerrainHeight(gx, gz);
        const wY = getWaterSurfaceHeight(gx, gz);
        if (wY !== null && gy < wY + 0.25) continue;
        const [, ny] = getTerrainNormal(gx, gz);
        if (ny < 0.78) continue;

        const edgeFade = 1.0 - Math.max(0, (Math.sqrt(dSq) - r * 0.72) / (r * 0.28));
        const sc = (0.78 + h1 * 0.68) * Math.max(0.35, edgeFade);
        this.dummy.position.set(gx, gy - 0.05, gz);
        this.dummy.rotation.set(0, h2 * Math.PI * 2, 0);
        this.dummy.scale.set(sc, sc * (0.72 + h1 * 0.62), sc);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(placed++, this.dummy.matrix);
      }
    }

    this.mesh.count = placed;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
