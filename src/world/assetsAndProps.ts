import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  WORLD_HALF,
  getTerrainHeight,
  getTerrainNormal,
  getBiome,
  getPathFactor,
  getWaterSurfaceHeight,
  BRIDGES,
  POINTS_OF_INTEREST,
  WATER_Y_LOW,
} from './terrainMath';
import { seededRng, fbm2D, clamp, lerp } from '../core/noise';
import type { ColliderCircle, QualityPreset, WorldState } from '../core/types';

interface MeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  name: string;
  isFoliage: boolean;
  isPine: boolean;
  isRock: boolean;
}

export class WorldAssets {
  public readonly group = new THREE.Group();
  public readonly colliders: ColliderCircle[] = [];
  public readonly cairnGems: THREE.Mesh[] = [];

  private foliageMats: THREE.MeshStandardMaterial[] = [];
  private pineMats: THREE.MeshStandardMaterial[] = [];
  private snowMats: THREE.MeshStandardMaterial[] = [];
  private grassMesh!: THREE.InstancedMesh;
  private grassMat!: THREE.MeshStandardMaterial;
  private flowerMesh!: THREE.InstancedMesh;
  private flowerMat!: THREE.MeshStandardMaterial;
  private oakMatrices: THREE.Matrix4[] = [];
  private oakPositions: THREE.Vector3[] = [];
  private oakLod0Parts: THREE.InstancedMesh[] = [];
  private oakLod1Parts: THREE.InstancedMesh[] = [];

  private sharedUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.5 },
    uWindDir: { value: new THREE.Vector2(1, 0.25) },
    uSnowAmount: { value: 0 },
    uFoliageTint: { value: new THREE.Color(1, 1, 1) },
    uPineSnow: { value: 0 },
  };

  private baseFoliageColor = new THREE.Color(0xffffff);
  private autumnTint = new THREE.Color(0xee8a2f);
  private springTint = new THREE.Color(0xbef295);
  private summerTint = new THREE.Color(0xffffff);
  private winterTint = new THREE.Color(0xc5d8e5);

  constructor() {
    this.group.name = 'Forest_Assets';
  }

  public async loadAndPopulate(
    quality: QualityPreset,
    onProgress: (pct: number, label: string) => void
  ): Promise<void> {
    const loader = new GLTFLoader();
    const assetNames = [
      'oak_lod0',
      'oak_lod1',
      'pine',
      'birch',
      'bush',
      'boulder_1',
      'boulder_2',
      'stump',
      'fallen_log',
      'fern',
      'mushroom_cluster',
      'wood_bridge',
      'stone_cairn',
    ];

    const loaded = new Map<string, MeshPart[]>();
    for (let i = 0; i < assetNames.length; i++) {
      const name = assetNames[i];
      onProgress(Math.round((i / assetNames.length) * 70), `Chargement : ${name.replace('_', ' ')}…`);
      const gltf = await loader.loadAsync(`./models/${name}.glb`);
      const parts: MeshPart[] = [];
      gltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          const geom = m.geometry.clone();
          m.updateWorldMatrix(true, false);
          geom.applyMatrix4(m.matrixWorld);
          const rawMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
          const mat = rawMat.clone();
          const mName = (m.name + ' ' + (mat.name || '')).toLowerCase();
          const isPine = mName.includes('pine') && mName.includes('needle');
          const isFoliage =
            !isPine &&
            (mName.includes('canopy') || mName.includes('foliage') || mName.includes('sprig') || mName.includes('leaves') || mName.includes('fern') || mName.includes('bush'));
          const isRock = mName.includes('rock') || mName.includes('boulder') || mName.includes('cairn_rock');

          if (mat.alphaTest > 0 || mName.includes('sprig')) {
            mat.alphaTest = 0.42;
            mat.transparent = false;
            mat.side = THREE.DoubleSide;
          }
          if (isFoliage || isPine) {
            this.injectWindAndSeasonShader(mat, isFoliage, isPine);
            if (isFoliage) this.foliageMats.push(mat);
            if (isPine) this.pineMats.push(mat);
          } else if (isRock || mName.includes('bark') || mName.includes('stump') || mName.includes('log') || mName.includes('bridge')) {
            this.injectSnowShader(mat);
            this.snowMats.push(mat);
          }
          parts.push({ geometry: geom, material: mat, name: m.name, isFoliage, isPine, isRock });
        }
      });
      loaded.set(name, parts);
    }

    onProgress(76, 'Sculpture de la forêt et des plaines…');
    const rng = seededRng(20261226);

    // 1. Hero Giant Ancient Oak at Le Chêne Millénaire (-78, -28)
    const oakParts = loaded.get('oak_lod0')!;
    const heroOakGroup = new THREE.Group();
    const hy = getTerrainHeight(-78, -28);
    heroOakGroup.position.set(-78, hy - 0.15, -28);
    heroOakGroup.scale.setScalar(2.35);
    for (const p of oakParts) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      heroOakGroup.add(mesh);
    }
    this.group.add(heroOakGroup);
    this.colliders.push({ x: -78, z: -28, r: 2.3 });

    // 2. Gather oak placements for dynamic LOD0 / LOD1 swapping!
    const pineMats: THREE.Matrix4[] = [];
    const birchMats: THREE.Matrix4[] = [];
    const bushMats: THREE.Matrix4[] = [];
    const boulder1Mats: THREE.Matrix4[] = [];
    const boulder2Mats: THREE.Matrix4[] = [];
    const stumpMats: THREE.Matrix4[] = [];
    const logMats: THREE.Matrix4[] = [];
    const fernMats: THREE.Matrix4[] = [];
    const shroomMats: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    const isClear = (x: number, z: number, minDistPoi = 7.5): boolean => {
      if (getPathFactor(x, z) > 0.25) return false;
      for (const poi of POINTS_OF_INTEREST) {
        if (Math.hypot(x - poi.x, z - poi.z) < (poi.id === 'grand_oak' ? 16 : minDistPoi)) return false;
      }
      for (const b of BRIDGES) {
        if (Math.hypot(x - b.x, z - b.z) < 13) return false;
      }
      return true;
    };

    // Scatter rich lush trees across the massive 1 km² valley respecting biomes & slopes
    for (let i = 0; i < 2400; i++) {
      const x = (rng() * 2 - 1) * (WORLD_HALF - 42);
      const z = (rng() * 2 - 1) * (WORLD_HALF - 42);
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + 0.8) continue;
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.72) continue;
      if (!isClear(x, z, 8.2)) continue;

      const biome = getBiome(x, z);
      const grove = fbm2D(x * 0.015, z * 0.015, 2, 707);

      if (biome === 'meadow' && grove < 0.62) continue;
      if (biome === 'bank' && rng() > 0.35) continue;

      dummy.position.set(x, y - 0.14, z);
      dummy.rotation.set((rng() - 0.5) * 0.07, rng() * Math.PI * 2, (rng() - 0.5) * 0.07);

      if ((biome === 'highland' || (biome === 'forest' && grove > 0.60)) && pineMats.length < 360) {
        const s = 0.85 + rng() * 1.05;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        pineMats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: 0.65 * s });
      } else if (biome === 'forest' && rng() < 0.78 && this.oakPositions.length < 440) {
        const s = 0.88 + rng() * 0.82;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        this.oakMatrices.push(dummy.matrix.clone());
        this.oakPositions.push(new THREE.Vector3(x, y, z));
        this.colliders.push({ x, z, r: 0.9 * s });
      } else if (birchMats.length < 220) {
        const s = 0.9 + rng() * 0.65;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        birchMats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: 0.45 * s });
      }
    }

    // Hero framed Pixar oaks flanking the starting clearing, river path & Grand Cascade!
    const framedOaks: [number, number, number, number][] = [
      [-13, 18, 1.28, 0.5],
      [15, 16, 1.32, 2.1],
      [-24, -4, 1.38, 4.0],
      [25, -20, 1.22, 1.3],
      [-32, 42, 1.28, 5.1],
      [24, 44, 1.18, 3.2],
      [-8, -14, 1.15, 0.9],
      [-60, -118, 1.32, 2.6],
      [-2, -112, 1.26, 4.5],
      [-28, -148, 1.18, 1.7],
      [42, -55, 1.30, 0.3],
      [-82, 58, 1.24, 2.8],
      [-48, 86, 1.20, 5.4],
    ];
    for (const [ox, oz, s, ry] of framedOaks) {
      const oy = getTerrainHeight(ox, oz);
      dummy.position.set(ox, oy - 0.14, oz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      this.oakMatrices.push(dummy.matrix.clone());
      this.oakPositions.push(new THREE.Vector3(ox, oy, oz));
      this.colliders.push({ x: ox, z: oz, r: 0.9 * s });
    }

    // Scatter lush understory: bushes, boulders, stumps, logs, ferns, mushrooms
    for (let i = 0; i < 2000; i++) {
      const x = (rng() * 2 - 1) * (WORLD_HALF - 55);
      const z = (rng() * 2 - 1) * (WORLD_HALF - 55);
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + 0.18) continue;
      const [, ny] = getTerrainNormal(x, z);
      if (getPathFactor(x, z) > 0.35) continue;

      const biome = getBiome(x, z);
      const roll = rng();
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);

      if (roll < 0.25 && bushMats.length < 480 && ny > 0.78 && biome !== 'highland') {
        dummy.scale.setScalar(0.8 + rng() * 0.95);
        dummy.updateMatrix();
        bushMats.push(dummy.matrix.clone());
      } else if (roll < 0.44 && (biome === 'bank' || biome === 'highland' || rng() < 0.38) && boulder1Mats.length + boulder2Mats.length < 340) {
        const big = rng() < 0.38;
        const s = big ? 0.8 + rng() * 1.25 : 0.65 + rng() * 1.05;
        dummy.scale.set(s * (0.9 + rng() * 0.25), s * (0.75 + rng() * 0.4), s * (0.9 + rng() * 0.25));
        dummy.position.y = y - 0.25 * s;
        dummy.updateMatrix();
        if (big) boulder2Mats.push(dummy.matrix.clone());
        else boulder1Mats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: (big ? 1.85 : 1.15) * s });
      } else if (roll < 0.52 && biome === 'forest' && ny > 0.84 && stumpMats.length < 130) {
        dummy.scale.setScalar(0.75 + rng() * 0.55);
        dummy.updateMatrix();
        stumpMats.push(dummy.matrix.clone());
      } else if (roll < 0.58 && biome === 'forest' && ny > 0.86 && logMats.length < 100) {
        dummy.scale.setScalar(0.85 + rng() * 0.55);
        dummy.updateMatrix();
        logMats.push(dummy.matrix.clone());
      } else if (roll < 0.82 && (biome === 'forest' || biome === 'bank') && ny > 0.75 && fernMats.length < 520) {
        dummy.scale.setScalar(0.95 + rng() * 0.95);
        dummy.updateMatrix();
        fernMats.push(dummy.matrix.clone());
      } else if (biome === 'forest' && ny > 0.84 && shroomMats.length < 220) {
        dummy.scale.setScalar(0.8 + rng() * 0.7);
        dummy.updateMatrix();
        shroomMats.push(dummy.matrix.clone());
      }
    }

    // Build InstancedMeshes for oaks (LOD0 near, LOD1 far — updated every few frames!)
    const lod0 = loaded.get('oak_lod0')!;
    const lod1 = loaded.get('oak_lod1')!;
    for (const p of lod0) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, this.oakMatrices.length);
      im.count = 0;
      im.castShadow = p.isFoliage ? false : true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
      this.oakLod0Parts.push(im);
    }
    for (const p of lod1) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, this.oakMatrices.length);
      im.count = 0;
      im.castShadow = false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
      this.oakLod1Parts.push(im);
    }

    // Helper to create static instanced meshes from asset parts
    const buildInstanced = (key: string, mats: THREE.Matrix4[], castShadow = false) => {
      if (mats.length === 0) return;
      const parts = loaded.get(key);
      if (!parts) return;
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = castShadow && !p.isFoliage;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.group.add(im);
      }
    };

    buildInstanced('pine', pineMats, true);
    buildInstanced('birch', birchMats, true);
    buildInstanced('bush', bushMats, false);
    buildInstanced('boulder_1', boulder1Mats, true);
    buildInstanced('boulder_2', boulder2Mats, true);
    buildInstanced('stump', stumpMats, false);
    buildInstanced('fallen_log', logMats, false);
    buildInstanced('fern', fernMats, false);
    buildInstanced('mushroom_cluster', shroomMats, false);

    // 3. Place the 2 rustic arched timber bridges spanning the rivers!
    const bridgeParts = loaded.get('wood_bridge')!;
    for (const b of BRIDGES) {
      const bg = new THREE.Group();
      bg.position.set(b.x, b.baseY, b.z);
      bg.rotation.y = b.rotY;
      bg.scale.set(1.05, 1.25, (b.halfLength * 2) / 11.0);
      for (const p of bridgeParts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        bg.add(mesh);
      }
      this.group.add(bg);
    }

    // 4. Place glowing Stone Cairns at each Point of Interest!
    const cairnParts = loaded.get('stone_cairn')!;
    for (const poi of POINTS_OF_INTEREST) {
      if (poi.id === 'spawn_clearing') continue;
      const cg = new THREE.Group();
      const cy = getTerrainHeight(poi.x, poi.z);
      cg.position.set(poi.x, cy - 0.08, poi.z);
      cg.rotation.y = rng() * Math.PI * 2;
      for (const p of cairnParts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (p.material.emissiveIntensity > 0 || p.material.name.toLowerCase().includes('glow')) {
          this.cairnGems.push(mesh);
        }
        cg.add(mesh);
      }
      this.group.add(cg);
    }

    // 5. Lush instanced grass blades & seasonal wildflowers + calm lake water lilies!
    onProgress(88, 'Semis des prairies, fleurs et nénuphars…');
    this.buildGrassAndFlowers(quality, rng);
    this.buildWaterLilies(rng);

    onProgress(100, 'Prêt pour le voyage !');
  }

  private buildGrassAndFlowers(quality: QualityPreset, rng: () => number): void {
    // Delicate 5-blade organic meadow grass tuft geometry
    const gPos: number[] = [];
    const gCol: number[] = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + k * 0.3;
      const ox = Math.cos(a) * 0.14;
      const oz = Math.sin(a) * 0.14;
      const px = -Math.sin(a) * 0.048;
      const pz = Math.cos(a) * 0.048;
      const tipX = ox + Math.cos(a) * 0.09;
      const tipZ = oz + Math.sin(a) * 0.09;
      const h = 0.38 + (k % 3) * 0.09;
      gPos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tipX, h, tipZ);
      gCol.push(0.24, 0.44, 0.15, 0.24, 0.44, 0.15, 0.56, 0.78, 0.30);
    }
    const gGeom = new THREE.BufferGeometry();
    gGeom.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gGeom.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
    gGeom.computeVertexNormals();

    this.grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    this.injectWindAndSeasonShader(this.grassMat, true, false, true);

    const gMax = 9200;
    this.grassMesh = new THREE.InstancedMesh(gGeom, this.grassMat, gMax);
    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempts = 0;
    while (placed < gMax && attempts < gMax * 4) {
      attempts++;
      // Bias density smoothly toward playable central valley, waterfalls & Flower Plain!
      const rad = Math.pow(rng(), 0.75) * 205;
      const ang = rng() * Math.PI * 2;
      const x = Math.cos(ang) * rad - 18;
      const z = Math.sin(ang) * rad + 2;
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + 0.25) continue;
      if (getPathFactor(x, z) > 0.48) continue;
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.78) continue;
      const b = getBiome(x, z);

      dummy.position.set(x, y - 0.05, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = b === 'meadow' ? 0.92 + rng() * 0.98 : 0.75 + rng() * 0.78;
      dummy.scale.set(s, s * (0.78 + rng() * 0.52), s);
      dummy.updateMatrix();
      this.grassMesh.setMatrixAt(placed++, dummy.matrix);
    }
    this.grassMesh.count = Math.min(placed, quality.grassCount);
    this.grassMesh.instanceMatrix.needsUpdate = true;
    this.grassMesh.receiveShadow = true;
    this.group.add(this.grassMesh);

    // Wildflowers (bright petals blooming on meadow plains in spring/summer!)
    const fGeom = new THREE.ConeGeometry(0.16, 0.22, 5);
    fGeom.rotateX(Math.PI);
    fGeom.translate(0, 0.42, 0);
    this.flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    const fMax = 2100;
    this.flowerMesh = new THREE.InstancedMesh(fGeom, this.flowerMat, fMax);
    const palette = [0xffe05a, 0xff9ec2, 0xfff8e7, 0x99ccff, 0xffad69];
    const col = new THREE.Color();
    let fPlaced = 0;
    attempts = 0;
    while (fPlaced < fMax && attempts < fMax * 6) {
      attempts++;
      const x = (rng() * 2 - 1) * 280 - 45;
      const z = (rng() * 2 - 1) * 240 + 45;
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + 0.5) continue;
      if (getPathFactor(x, z) > 0.35) continue;
      if (getBiome(x, z) !== 'meadow' && rng() > 0.22) continue;
      dummy.position.set(x, y - 0.05, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.75 + rng() * 0.75);
      dummy.updateMatrix();
      this.flowerMesh.setMatrixAt(fPlaced, dummy.matrix);
      col.setHex(palette[Math.floor(rng() * palette.length)]);
      this.flowerMesh.setColorAt(fPlaced, col);
      fPlaced++;
    }
    this.flowerMesh.count = Math.min(fPlaced, quality.flowerCount);
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerMesh.instanceColor) this.flowerMesh.instanceColor.needsUpdate = true;
    this.group.add(this.flowerMesh);
  }

  private buildWaterLilies(rng: () => number): void {
    const padGeom = new THREE.CircleGeometry(0.68, 12, 0.25, Math.PI * 1.85);
    padGeom.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x2f7d40, roughness: 0.48 });
    const count = 65;
    const im = new THREE.InstancedMesh(padGeom, padMat, count);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < 400 && placed < count; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 12 + rng() * 44;
      const x = 78 + Math.cos(ang) * r * 1.1;
      const z = 82 + Math.sin(ang) * r * 0.85;
      const bed = getTerrainHeight(x, z);
      if (WATER_Y_LOW - bed > 0.55 && WATER_Y_LOW - bed < 3.4) {
        dummy.position.set(x, WATER_Y_LOW + 0.05, z);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.65 + rng() * 0.75);
        dummy.updateMatrix();
        im.setMatrixAt(placed++, dummy.matrix);
      }
    }
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    this.group.add(im);
  }

  private injectWindAndSeasonShader(
    mat: THREE.MeshStandardMaterial,
    isFoliage: boolean,
    isPine: boolean,
    isGrass = false
  ): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.sharedUniforms.uTime;
      shader.uniforms.uWindStrength = this.sharedUniforms.uWindStrength;
      shader.uniforms.uWindDir = this.sharedUniforms.uWindDir;
      shader.uniforms.uSnowAmount = this.sharedUniforms.uSnowAmount;
      shader.uniforms.uFoliageTint = this.sharedUniforms.uFoliageTint;
      shader.uniforms.uPineSnow = this.sharedUniforms.uPineSnow;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWindStrength;
           uniform vec2 uWindDir;
           varying vec3 vFoliageWPos;
           varying vec3 vFoliageWNorm;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 wOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             wOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           #endif
           float swayWeight = ${isGrass ? 'clamp(transformed.y * 1.4, 0.0, 1.0)' : 'smoothstep(1.2, 5.2, transformed.y) * 0.24'};
           float phase = uTime * (1.2 + uWindStrength * 1.2) + wOrigin.x * 0.17 + wOrigin.z * 0.13;
           float sway = (sin(phase) + 0.35 * sin(phase * 2.1 + 1.4)) * uWindStrength * swayWeight;
           transformed.x += uWindDir.x * sway;
           transformed.z += uWindDir.y * sway;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 fwp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             fwp = instanceMatrix * fwp;
           #endif
           fwp = modelMatrix * fwp;
           vFoliageWPos = fwp.xyz;
           mat3 nMat = mat3(modelMatrix);
           #ifdef USE_INSTANCING
             nMat = nMat * mat3(instanceMatrix);
           #endif
           vFoliageWNorm = normalize(nMat * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uSnowAmount;
           uniform vec3 uFoliageTint;
           uniform float uPineSnow;
           varying vec3 vFoliageWPos;
           varying vec3 vFoliageWNorm;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           ${isFoliage ? 'diffuseColor.rgb *= uFoliageTint;' : ''}
           float upS = smoothstep(${isPine ? '0.28' : '0.45'}, 0.85, vFoliageWNorm.y);
           float snowCap = clamp(${isPine ? 'uPineSnow' : 'uSnowAmount'} * upS * ${isGrass ? '0.92' : '0.78'}, 0.0, 0.88);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 0.98), snowCap);`
        );
    };
  }

  private injectSnowShader(mat: THREE.MeshStandardMaterial): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowAmount = this.sharedUniforms.uSnowAmount;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vSnowWNorm;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           mat3 snMat = mat3(modelMatrix);
           #ifdef USE_INSTANCING
             snMat = snMat * mat3(instanceMatrix);
           #endif
           vSnowWNorm = normalize(snMat * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uSnowAmount;
           varying vec3 vSnowWNorm;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float upRock = smoothstep(0.50, 0.86, vSnowWNorm.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.98), clamp(uSnowAmount * upRock * 0.92, 0.0, 0.92));`
        );
    };
  }

  public update(elapsed: number, playerPos: THREE.Vector3, state: WorldState, quality: QualityPreset): void {
    this.sharedUniforms.uTime.value = elapsed;
    this.sharedUniforms.uWindStrength.value = state.windStrength;
    this.sharedUniforms.uWindDir.value.set(Math.cos(state.windAngle), Math.sin(state.windAngle));
    this.sharedUniforms.uSnowAmount.value = state.snowAmount;
    this.sharedUniforms.uPineSnow.value = state.snowAmount;

    // Smooth seasonal leaf tinting (Spring lime -> Summer rich -> Autumn gold/amber -> Winter frosty)
    const sb = ((state.seasonBlend % 4) + 4) % 4;
    if (sb < 1) {
      this.baseFoliageColor.copy(this.springTint).lerp(this.summerTint, sb);
    } else if (sb < 2) {
      this.baseFoliageColor.copy(this.summerTint).lerp(this.autumnTint, sb - 1);
    } else if (sb < 3) {
      this.baseFoliageColor.copy(this.autumnTint).lerp(this.winterTint, sb - 2);
    } else {
      this.baseFoliageColor.copy(this.winterTint).lerp(this.springTint, sb - 3);
    }
    this.sharedUniforms.uFoliageTint.value.copy(this.baseFoliageColor);

    // Hide wildflowers in deep winter
    this.flowerMesh.visible = state.snowAmount < 0.65;
    this.grassMesh.count = quality.grassCount;
    this.flowerMesh.count = quality.flowerCount;

    // Subtle floating glow animation on POI cairn crystals
    for (let i = 0; i < this.cairnGems.length; i++) {
      const g = this.cairnGems[i];
      g.rotation.y = elapsed * 1.1 + i;
      g.position.y += Math.sin(elapsed * 2.2 + i) * 0.0012;
    }

    // Dynamic Oak LOD0 / LOD1 distance swap!
    const lodSq = quality.lodDistance * quality.lodDistance;
    const viewSq = (quality.viewDistance + 60) * (quality.viewDistance + 60);
    let c0 = 0;
    let c1 = 0;
    for (let i = 0; i < this.oakPositions.length; i++) {
      const p = this.oakPositions[i];
      const dx = p.x - playerPos.x;
      const dz = p.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= lodSq) {
        for (const im of this.oakLod0Parts) im.setMatrixAt(c0, this.oakMatrices[i]);
        c0++;
      } else if (dSq <= viewSq) {
        for (const im of this.oakLod1Parts) im.setMatrixAt(c1, this.oakMatrices[i]);
        c1++;
      }
    }
    for (const im of this.oakLod0Parts) {
      im.count = c0;
      im.instanceMatrix.needsUpdate = true;
    }
    for (const im of this.oakLod1Parts) {
      im.count = c1;
      im.instanceMatrix.needsUpdate = true;
    }
  }
}
