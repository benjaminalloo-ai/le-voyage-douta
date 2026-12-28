import * as THREE from 'three';
import {
  WORLD_HALF,
  WORLD_SIZE,
  CHUNK_SIZE,
  CHUNKS_PER_SIDE,
  getTerrainHeight,
  getTerrainNormal,
  getBiome,
  getBiomeWeights,
  getPathFactor,
  getWaterSurfaceHeight,
  IS_NAMAQUALAND,
} from './terrainMath';
import { clamp, fbm2D, smoothstep } from '../core/noise';
import type { WorldState } from '../core/types';
import {
  createPaintedGrassTexture,
  createPaintedSandTexture,
  createPaintedDirtTexture,
} from './stylizedTextures';

export interface TerrainUniforms {
  uSnowAmount: { value: number };
  uAutumnAmount: { value: number };
  uSpringAmount: { value: number };
  uWetness: { value: number };
  uLowDetail: { value: number };
  uGrassMap: { value: THREE.Texture };
  uSandMap: { value: THREE.Texture };
  uForestMap: { value: THREE.Texture };
  uPebbleMap: { value: THREE.Texture };
  uCliffMap: { value: THREE.Texture };
  uGrassNormal: { value: THREE.Texture };
  uPebbleNormal: { value: THREE.Texture };
  uCliffNormal: { value: THREE.Texture };
  uGrassRough: { value: THREE.Texture };
  uPebbleRough: { value: THREE.Texture };
  uCliffRough: { value: THREE.Texture };
  uDirtMap: { value: THREE.Texture };
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly material: THREE.MeshStandardMaterial;
  public readonly heightTexture: THREE.DataTexture;
  public readonly uniforms: TerrainUniforms;
  private chunks: { mesh: THREE.Mesh; cx: number; cz: number; centerX: number; centerZ: number }[] = [];

  constructor(isMobile = false) {
    this.group.name = 'Terrain_Chunks';

    const loader = new THREE.TextureLoader();
    const maxAniso = isMobile ? 4 : 8;
    const prepTex = (path: string, srgb = true) => {
      const t = loader.load(path);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = maxAniso;
      return t;
    };

    // V12: Hand-painted stylized meadow grass, flowing desert/beach sand & smooth warm trail textures
    const grassMap = createPaintedGrassTexture(maxAniso);
    const sandMap = createPaintedSandTexture(maxAniso);
    const dirtMap = createPaintedDirtTexture(maxAniso);
    const forestMap = prepTex('./textures/cc0_forest_albedo.jpg', true);
    const pebbleMap = prepTex('./textures/cc0_pebbles_albedo.jpg', true);
    const cliffMap = prepTex('./textures/cc0_cliff_albedo.jpg', true);
    const grassNormal = prepTex('./textures/cc0_grass_normal.jpg', false);
    const pebbleNormal = prepTex('./textures/cc0_pebbles_normal.jpg', false);
    const cliffNormal = prepTex('./textures/cc0_cliff_normal.jpg', false);
    const grassRough = prepTex('./textures/cc0_grass_roughness.jpg', false);
    const pebbleRough = prepTex('./textures/cc0_pebbles_roughness.jpg', false);
    const cliffRough = prepTex('./textures/cc0_cliff_roughness.jpg', false);

    this.uniforms = {
      uSnowAmount: { value: 0 },
      uAutumnAmount: { value: 0 },
      uSpringAmount: { value: 0 },
      uWetness: { value: 0 },
      uLowDetail: { value: 0 },
      uGrassMap: { value: grassMap },
      uSandMap: { value: sandMap },
      uForestMap: { value: forestMap },
      uPebbleMap: { value: pebbleMap },
      uCliffMap: { value: cliffMap },
      uGrassNormal: { value: grassNormal },
      uPebbleNormal: { value: pebbleNormal },
      uCliffNormal: { value: cliffNormal },
      uGrassRough: { value: grassRough },
      uPebbleRough: { value: pebbleRough },
      uCliffRough: { value: cliffRough },
      uDirtMap: { value: dirtMap },
    };

    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
    });

    // Multi-biome stylized hand-painted PBR with fast Eco+ path (~5 taps/pixel!)
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowAmount = this.uniforms.uSnowAmount;
      shader.uniforms.uAutumnAmount = this.uniforms.uAutumnAmount;
      shader.uniforms.uSpringAmount = this.uniforms.uSpringAmount;
      shader.uniforms.uWetness = this.uniforms.uWetness;
      shader.uniforms.uLowDetail = this.uniforms.uLowDetail;
      shader.uniforms.uGrassMap = this.uniforms.uGrassMap;
      shader.uniforms.uSandMap = this.uniforms.uSandMap;
      shader.uniforms.uForestMap = this.uniforms.uForestMap;
      shader.uniforms.uPebbleMap = this.uniforms.uPebbleMap;
      shader.uniforms.uCliffMap = this.uniforms.uCliffMap;
      shader.uniforms.uGrassNormal = this.uniforms.uGrassNormal;
      shader.uniforms.uPebbleNormal = this.uniforms.uPebbleNormal;
      shader.uniforms.uCliffNormal = this.uniforms.uCliffNormal;
      shader.uniforms.uGrassRough = this.uniforms.uGrassRough;
      shader.uniforms.uPebbleRough = this.uniforms.uPebbleRough;
      shader.uniforms.uCliffRough = this.uniforms.uCliffRough;
      shader.uniforms.uDirtMap = this.uniforms.uDirtMap;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute vec3 aBiomeMask;
           attribute vec3 aBiomeExtra;
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;
           varying vec3 vBiomeMask;
           varying vec3 vBiomeExtra;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 tWPos = modelMatrix * vec4(transformed, 1.0);
           vTerrainWorldPos = tWPos.xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
           vBiomeMask = aBiomeMask;
           vBiomeExtra = aBiomeExtra;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uSnowAmount;
           uniform float uAutumnAmount;
           uniform float uSpringAmount;
           uniform float uWetness;
           uniform float uLowDetail;
           uniform sampler2D uGrassMap;
           uniform sampler2D uSandMap;
           uniform sampler2D uForestMap;
           uniform sampler2D uPebbleMap;
           uniform sampler2D uCliffMap;
           uniform sampler2D uGrassNormal;
           uniform sampler2D uPebbleNormal;
           uniform sampler2D uCliffNormal;
           uniform sampler2D uGrassRough;
           uniform sampler2D uPebbleRough;
           uniform sampler2D uCliffRough;
           uniform sampler2D uDirtMap;
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;
           varying vec3 vBiomeMask;
           varying vec3 vBiomeExtra;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Hand-painted world-space UVs keep meadows soft & painterly; fast path in Eco+
           vec2 uvNear = vTerrainWorldPos.xz * 0.16;
           float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
           float rockMask = smoothstep(0.18, 0.40, slope);
           float meadowW = vBiomeMask.x;
           float bankW   = vBiomeMask.y;
           float pathW   = vBiomeMask.z;
           float desertW = vBiomeExtra.x;
           float beachW  = vBiomeExtra.y;
           float permSnowW = vBiomeExtra.z;

           vec3 grassTex;
           vec3 forestTex;
           vec3 pebbleTex;
           vec3 dirtTex;
           vec3 cliffCol;
           if (uLowDetail > 0.75) {
             grassTex  = texture2D(uGrassMap, uvNear).rgb;
             forestTex = meadowW > 0.85 ? grassTex * vec3(0.90, 0.96, 0.88) : texture2D(uForestMap, uvNear * 1.1).rgb;
             pebbleTex = bankW > 0.02 ? texture2D(uPebbleMap, vTerrainWorldPos.xz * 0.24).rgb : grassTex;
             dirtTex   = pathW > 0.05 ? texture2D(uDirtMap, vTerrainWorldPos.xz * 0.18).rgb : grassTex;
             cliffCol  = rockMask > 0.02 ? texture2D(uCliffMap, vTerrainWorldPos.xz * 0.08).rgb * 0.98 : grassTex;
           } else {
             vec2 uvFar  = vTerrainWorldPos.xz * 0.048 + vec2(0.31, 0.77);
             grassTex  = mix(texture2D(uGrassMap, uvNear).rgb, texture2D(uGrassMap, uvFar).rgb, 0.36);
             forestTex = mix(texture2D(uForestMap, uvNear * 1.1).rgb, grassTex * vec3(0.84, 0.92, 0.78), 0.48);
             pebbleTex = texture2D(uPebbleMap, vTerrainWorldPos.xz * 0.24).rgb;
             dirtTex   = mix(texture2D(uDirtMap, vTerrainWorldPos.xz * 0.18).rgb, texture2D(uDirtMap, vTerrainWorldPos.xz * 0.07).rgb, 0.32);
             vec3 cliffTop  = texture2D(uCliffMap, vTerrainWorldPos.xz * 0.075).rgb;
             vec3 cliffSide = texture2D(uCliffMap, vec2(vTerrainWorldPos.x * 0.7 + vTerrainWorldPos.z * 0.7, vTerrainWorldPos.y * 1.15) * 0.085).rgb;
             cliffCol = mix(cliffTop, cliffSide, 0.65) * 0.98;
           }

           // Soft painterly meadow-to-trail blending (warm greens, sunlit chartreuse & rich earthy trail)
           float macroSun = 0.93 + 0.14 * sin(vTerrainWorldPos.x * 0.055) * cos(vTerrainWorldPos.z * 0.055);
           float macroFine = 0.96 + 0.08 * sin(vTerrainWorldPos.x * 0.18 + vTerrainWorldPos.z * 0.14);
           vec3 meadowBase = grassTex * ${IS_NAMAQUALAND ? 'vec3(1.18, 0.90, 0.58)' : 'vec3(1.02, 1.06, 0.90)'} * macroSun * macroFine;
           vec3 groundCol = mix(forestTex * ${IS_NAMAQUALAND ? 'vec3(1.10, 0.80, 0.54)' : 'vec3(0.92, 1.02, 0.86)'}, meadowBase, meadowW * 0.85 + 0.15);
           groundCol = mix(groundCol, pebbleTex * 1.00, bankW);
           groundCol = mix(groundCol, dirtTex * vec3(0.76, 0.56, 0.36), smoothstep(0.08, 0.72, pathW) * 0.94);
           vec3 lushTint = mix(${IS_NAMAQUALAND ? 'vec3(1.04, 0.94, 0.82)' : 'vec3(0.94, 1.04, 0.86)'}, diffuseColor.rgb * 1.48, 0.34);
           diffuseColor.rgb = groundCol * lushTint;

           // Hand-painted rippled sand sampled strictly in desert / beach regions (0 extra cost in meadow!)
           if (desertW + beachW > 0.01) {
             vec3 sandTex = texture2D(uSandMap, vTerrainWorldPos.xz * ${IS_NAMAQUALAND ? '0.075' : '0.11'}).rgb;
             float duneShade = 0.94 + 0.10 * sin(vTerrainWorldPos.x * 0.04 + vTerrainWorldPos.z * 0.03);
             vec3 desertCol = sandTex * ${IS_NAMAQUALAND ? 'vec3(0.98, 0.56, 0.34)' : 'vec3(1.02, 0.78, 0.48)'} * duneShade;
             vec3 beachCol  = sandTex * vec3(1.04, 0.98, 0.82) * duneShade;
             diffuseColor.rgb = mix(diffuseColor.rgb, desertCol, desertW * (1.0 - rockMask * 0.65));
             diffuseColor.rgb = mix(diffuseColor.rgb, beachCol, beachW * (1.0 - rockMask * 0.45));
           }
           diffuseColor.rgb = mix(diffuseColor.rgb, mix(cliffCol, ${IS_NAMAQUALAND ? 'vec3(0.78, 0.42, 0.28)' : 'vec3(0.74, 0.50, 0.34)'}, desertW * 0.68), rockMask);

           float greenArea = smoothstep(0.01, 0.14, diffuseColor.g - diffuseColor.b) * (1.0 - rockMask) * (1.0 - bankW * 0.8) * (1.0 - desertW) * (1.0 - beachW);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.26, 0.94, 0.56), uAutumnAmount * greenArea * 0.62);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.98, 1.12, 0.86), uSpringAmount * greenArea * 0.42);

           float elevSnow = smoothstep(14.0, 32.0, vTerrainWorldPos.y) * 0.25;
           float upMask = smoothstep(0.48, 0.80, vTerrainWorldNormal.y);
           float seasonalSnow = clamp((uSnowAmount * 1.15 - 0.12 + elevSnow) * upMask, 0.0, 1.0);
           float noiseVar = sin(vTerrainWorldPos.x * 0.09) * cos(vTerrainWorldPos.z * 0.09) * 0.08;
           float snowMask = max(smoothstep(0.08, 0.72, seasonalSnow + noiseVar * uSnowAmount), permSnowW * smoothstep(0.32, 0.72, vTerrainWorldNormal.y));
           vec3 snowCol = vec3(0.92, 0.96, 1.00) * (0.96 + 0.05 * sin(vTerrainWorldPos.x * 0.12));
           diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, clamp(snowMask, 0.0, 1.0));

           // Soft damp darkening near shoreline & during rainfall + glistening wet beach sand band!
           float wetSandBand = beachW * (1.0 - smoothstep(0.05, 0.82, vTerrainWorldPos.y));
           diffuseColor.rgb *= (1.0 - uWetness * 0.18 - bankW * 0.08 - wetSandBand * 0.30);

           // V14: Subtle dappled forest canopy light patches (gobo) breaking flat sunlit grass/dirt (skip in Eco+)
           if (uLowDetail < 0.75) {
             float goboMask = (1.0 - desertW) * (1.0 - beachW) * (1.0 - permSnowW) * (1.0 - rockMask) * (1.0 - uSnowAmount * 0.6);
             float g1 = sin(vTerrainWorldPos.x * 0.42 + vTerrainWorldPos.z * 0.28) * cos(vTerrainWorldPos.z * 0.39 - vTerrainWorldPos.x * 0.22);
             float g2 = sin(vTerrainWorldPos.x * 0.95 - vTerrainWorldPos.z * 0.78);
             float dapple = smoothstep(-0.22, 0.55, g1 * 0.72 + g2 * 0.28);
             diffuseColor.rgb *= mix(1.0, 0.86 + dapple * 0.21, goboMask * 0.75);

             // Subtle sunlit silica pinpoint sparkle glints on dry desert sand ripples (smooth round dots!)
             if (desertW > 0.25) {
               vec2 spCell = floor(vTerrainWorldPos.xz * 24.0);
               vec2 spLocal = fract(vTerrainWorldPos.xz * 24.0) - 0.5;
               float sg = fract(sin(dot(spCell, vec2(12.9898, 78.233))) * 43758.5453);
               float roundDot = 1.0 - smoothstep(0.08, 0.34, length(spLocal));
               float sv = max(0.0, sin(dot(vTerrainWorldPos.xz, vec2(0.8, 0.6)) * 1.4));
               diffuseColor.rgb += vec3(0.55, 0.45, 0.28) * smoothstep(0.955, 0.999, sg) * roundDot * sv * desertW * 0.55;
             }
           }`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           if (uLowDetail < 0.75) {
             float camDistT = length(vTerrainWorldPos - cameraPosition);
             float maxNDist = uLowDetail > 0.25 ? 60.0 : 128.0;
             float nFade = 1.0 - smoothstep(26.0, maxNDist, camDistT);
             if (nFade > 0.01) {
               vec2 nUv = vTerrainWorldPos.xz * 0.14;
               vec3 ng = texture2D(uGrassNormal, nUv).rgb * 2.0 - 1.0;
               vec3 np = texture2D(uPebbleNormal, vTerrainWorldPos.xz * 0.22).rgb * 2.0 - 1.0;
               vec3 nc = texture2D(uCliffNormal, vec2(vTerrainWorldPos.x * 0.7 + vTerrainWorldPos.z * 0.7, vTerrainWorldPos.y * 1.15) * 0.085).rgb * 2.0 - 1.0;
               float tSlope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
               float tRock = smoothstep(0.18, 0.40, tSlope);
               vec2 nXY = mix(ng.xy * 0.22, np.xy * 0.42, vBiomeMask.y);
               nXY = mix(nXY, nc.xy * 0.50, tRock);
               vec3 pertWorld = vec3(nXY.x, 0.0, nXY.y);
               vec3 pertView = (viewMatrix * vec4(pertWorld, 0.0)).xyz;
               normal = normalize(normal + pertView * nFade * (1.0 - uSnowAmount * 0.65));
             }
           }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float rSlope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
           float rRock = smoothstep(0.18, 0.40, rSlope);
           float texRough;
           if (uLowDetail > 0.75) {
             texRough = mix(0.76, 0.62, vBiomeMask.y);
             texRough = mix(texRough, 0.74, rRock);
           } else {
             float rGrass = mix(0.74, texture2D(uGrassRough, vTerrainWorldPos.xz * 0.14).r, 0.24);
             float rPeb = texture2D(uPebbleRough, vTerrainWorldPos.xz * 0.24).r;
             float rClf = texture2D(uCliffRough, vec2(vTerrainWorldPos.x * 0.7 + vTerrainWorldPos.z * 0.7, vTerrainWorldPos.y * 1.15) * 0.085).r;
             texRough = mix(clamp(rGrass, 0.64, 0.84), clamp(rPeb, 0.40, 0.80), vBiomeMask.y);
             texRough = mix(texRough, clamp(rClf, 0.62, 0.85), rRock);
           }
           roughnessFactor = clamp(texRough, 0.60, 0.85);
           roughnessFactor = mix(roughnessFactor, 0.28, vBiomeMask.y * 0.48);
           float wetSandR = vBiomeExtra.y * (1.0 - smoothstep(0.05, 0.82, vTerrainWorldPos.y));
           roughnessFactor = mix(roughnessFactor, 0.18, wetSandR * 0.85);
           roughnessFactor = mix(roughnessFactor, 0.30, uWetness * 0.64);
           roughnessFactor = mix(roughnessFactor, 0.62, uSnowAmount * 0.55);`
        );
    };

    // Build 384x384 packed heightmap DataTexture for exact coastal & lake depth calculation!
    this.heightTexture = this.buildHeightDataTexture(384);

    // Build 10x10 streamed terrain chunks (28x28 segs each = smooth 1600m world + lean Eco+ count!)
    const segs = 28;
    for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) {
      for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
        const minX = -WORLD_HALF + cx * CHUNK_SIZE;
        const minZ = -WORLD_HALF + cz * CHUNK_SIZE;
        const mesh = this.createChunk(minX, minZ, CHUNK_SIZE, segs);
        this.group.add(mesh);
        this.chunks.push({
          mesh,
          cx,
          cz,
          centerX: minX + CHUNK_SIZE * 0.5,
          centerZ: minZ + CHUNK_SIZE * 0.5,
        });
      }
    }
  }

  private buildHeightDataTexture(res: number): THREE.DataTexture {
    // Store terrain height encoded in RGBA bytes (supports -20..120m with ~0.01m precision via RG pair)
    const data = new Uint8Array(res * res * 4);
    for (let j = 0; j < res; j++) {
      const z = -WORLD_HALF + (j / (res - 1)) * WORLD_SIZE;
      for (let i = 0; i < res; i++) {
        const x = -WORLD_HALF + (i / (res - 1)) * WORLD_SIZE;
        const h = getTerrainHeight(x, z);
        const norm = clamp((h + 20) / 140, 0, 1);
        const val = Math.floor(norm * 65535);
        const idx = (j * res + i) * 4;
        data[idx] = (val >> 8) & 255;
        data[idx + 1] = val & 255;
        data[idx + 2] = 0;
        data[idx + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  private createChunk(minX: number, minZ: number, size: number, segs: number): THREE.Mesh {
    const geom = new THREE.BufferGeometry();
    const vertsPerSide = segs + 1;
    const positions = new Float32Array(vertsPerSide * vertsPerSide * 3);
    const normals = new Float32Array(vertsPerSide * vertsPerSide * 3);
    const colors = new Float32Array(vertsPerSide * vertsPerSide * 3);
    const biomeMasks = new Float32Array(vertsPerSide * vertsPerSide * 3);
    const biomeExtras = new Float32Array(vertsPerSide * vertsPerSide * 3);
    const indices: number[] = [];

    let p = 0;
    for (let iz = 0; iz < vertsPerSide; iz++) {
      const z = minZ + (iz / segs) * size;
      for (let ix = 0; ix < vertsPerSide; ix++) {
        const x = minX + (ix / segs) * size;
        const y = getTerrainHeight(x, z);
        const [nx, ny, nz] = getTerrainNormal(x, z);
        positions[p] = x;
        positions[p + 1] = y;
        positions[p + 2] = z;
        normals[p] = nx;
        normals[p + 1] = ny;
        normals[p + 2] = nz;

        const biome = getBiome(x, z);
        const bw = getBiomeWeights(x, z);
        const patch = fbm2D(x * 0.03, z * 0.03, 3, 909);
        const pathF = getPathFactor(x, z);
        const wY = getWaterSurfaceHeight(x, z);
        const clearingBoost = 1.0 - smoothstep(18, 65, Math.hypot(x - 6, z - 24));

        let r = 0.28;
        let g = 0.56;
        let b = 0.18;
        let meadowW = clearingBoost;
        let bankW = 0.0;

        if (biome === 'desert') {
          r = 0.86 + patch * 0.08;
          g = 0.66 + patch * 0.08;
          b = 0.34 + patch * 0.05;
        } else if (biome === 'beach' || biome === 'ocean') {
          r = 0.88 + patch * 0.06;
          g = 0.80 + patch * 0.06;
          b = 0.60 + patch * 0.05;
        } else if (biome === 'snow_mountain') {
          r = 0.88;
          g = 0.92;
          b = 0.96;
        } else if (biome === 'meadow' || clearingBoost > 0.3) {
          r = 0.34 + patch * 0.12;
          g = 0.62 + patch * 0.12;
          b = 0.20 + patch * 0.06;
          meadowW = Math.max(meadowW, 0.92);
        } else if (biome === 'forest') {
          r = 0.24 + patch * 0.09;
          g = 0.48 + patch * 0.10;
          b = 0.16 + patch * 0.05;
          meadowW = Math.max(meadowW, clamp(patch * 0.65, 0.2, 0.72));
        } else if (biome === 'highland') {
          r = 0.32 + patch * 0.10;
          g = 0.46 + patch * 0.08;
          b = 0.22 + patch * 0.06;
          meadowW = Math.max(meadowW, 0.45);
        } else {
          r = 0.56 + patch * 0.08;
          g = 0.52 + patch * 0.08;
          b = 0.40 + patch * 0.06;
          bankW = 0.92;
        }

        // Smooth transition to pebble texture along wet river shorelines (skip ocean beaches so sand stays bright!)
        if (wY !== null && wY > 0.5 && y < wY + 1.35) {
          bankW = Math.max(bankW, 1.0 - smoothstep(wY - 0.1, wY + 1.35, y));
        }

        if (wY !== null && y < wY) {
          const depthF = smoothstep(0, 2.2, wY - y);
          r = r * (1 - depthF * 0.35) + (wY < 0.5 ? 0.52 : 0.32) * depthF * 0.35;
          g = g * (1 - depthF * 0.35) + (wY < 0.5 ? 0.56 : 0.35) * depthF * 0.35;
          b = b * (1 - depthF * 0.35) + (wY < 0.5 ? 0.48 : 0.30) * depthF * 0.35;
          if (wY > 0.5) bankW = 1.0;
        }

        const effectivePath = pathF > 0.01 && (wY === null || y > wY + 0.3) ? pathF : 0;
        if (effectivePath > 0) {
          r = r * (1 - effectivePath * 0.65) + 0.58 * effectivePath * 0.65;
          g = g * (1 - effectivePath * 0.65) + 0.46 * effectivePath * 0.65;
          b = b * (1 - effectivePath * 0.65) + 0.32 * effectivePath * 0.65;
        }

        colors[p] = r;
        colors[p + 1] = g;
        colors[p + 2] = b;
        biomeMasks[p] = meadowW;
        biomeMasks[p + 1] = bankW;
        biomeMasks[p + 2] = effectivePath;
        biomeExtras[p] = bw.desertW;
        biomeExtras[p + 1] = bw.beachW;
        biomeExtras[p + 2] = bw.snowW;
        p += 3;
      }
    }

    for (let iz = 0; iz < segs; iz++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iz * vertsPerSide + ix;
        const b = a + 1;
        const c = a + vertsPerSide;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aBiomeMask', new THREE.BufferAttribute(biomeMasks, 3));
    geom.setAttribute('aBiomeExtra', new THREE.BufferAttribute(biomeExtras, 3));
    geom.setIndex(indices);
    geom.computeBoundingSphere();

    const mesh = new THREE.Mesh(geom, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
  }

  public setLowDetail(v: number): void {
    this.uniforms.uLowDetail.value = v;
  }

  public update(playerPos: THREE.Vector3, viewDist: number, state: WorldState): void {
    const cullDist = viewDist + CHUNK_SIZE * 0.85;
    for (const c of this.chunks) {
      const dx = c.centerX - playerPos.x;
      const dz = c.centerZ - playerPos.z;
      c.mesh.visible = dx * dx + dz * dz <= cullDist * cullDist;
    }

    // Smooth seasonal blend (0=spring, 1=summer, 2=autumn, 3=winter)
    const sb = ((state.seasonBlend % 4) + 4) % 4;
    const spring = sb < 1 ? 1 - sb : sb > 3 ? sb - 3 : 0;
    const autumn = sb > 1 && sb < 3 ? 1 - Math.abs(sb - 2) : 0;

    this.uniforms.uSpringAmount.value = spring;
    this.uniforms.uAutumnAmount.value = autumn;
    this.uniforms.uSnowAmount.value = state.snowAmount;
    this.uniforms.uWetness.value = state.wetness;
  }
}
