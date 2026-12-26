import * as THREE from 'three';
import {
  WORLD_HALF,
  WORLD_SIZE,
  CHUNK_SIZE,
  CHUNKS_PER_SIDE,
  getTerrainHeight,
  getTerrainNormal,
  getBiome,
  getPathFactor,
  getWaterSurfaceHeight,
} from './terrainMath';
import { clamp, fbm2D, smoothstep } from '../core/noise';
import type { WorldState } from '../core/types';

export interface TerrainUniforms {
  uSnowAmount: { value: number };
  uAutumnAmount: { value: number };
  uSpringAmount: { value: number };
  uWetness: { value: number };
  uRockMap: { value: THREE.Texture };
  uDetailMap: { value: THREE.Texture };
}

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly material: THREE.MeshStandardMaterial;
  public readonly heightTexture: THREE.DataTexture;
  public readonly uniforms: TerrainUniforms;
  private chunks: { mesh: THREE.Mesh; cx: number; cz: number; centerX: number; centerZ: number }[] = [];

  constructor() {
    this.group.name = 'Terrain_Chunks';

    const loader = new THREE.TextureLoader();
    const detailMap = loader.load('./textures/terrain_detail.jpg');
    detailMap.wrapS = detailMap.wrapT = THREE.RepeatWrapping;
    detailMap.colorSpace = THREE.SRGBColorSpace;

    const rockMap = loader.load('./textures/rock_albedo.jpg');
    rockMap.wrapS = rockMap.wrapT = THREE.RepeatWrapping;
    rockMap.colorSpace = THREE.SRGBColorSpace;

    this.uniforms = {
      uSnowAmount: { value: 0 },
      uAutumnAmount: { value: 0 },
      uSpringAmount: { value: 0 },
      uWetness: { value: 0 },
      uRockMap: { value: rockMap },
      uDetailMap: { value: detailMap },
    };

    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
    });

    // Inject lightweight seasonal tint, micro-detail, rock cliff blend, wetness & snow accumulation
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowAmount = this.uniforms.uSnowAmount;
      shader.uniforms.uAutumnAmount = this.uniforms.uAutumnAmount;
      shader.uniforms.uSpringAmount = this.uniforms.uSpringAmount;
      shader.uniforms.uWetness = this.uniforms.uWetness;
      shader.uniforms.uRockMap = this.uniforms.uRockMap;
      shader.uniforms.uDetailMap = this.uniforms.uDetailMap;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 tWPos = modelMatrix * vec4(transformed, 1.0);
           vTerrainWorldPos = tWPos.xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uSnowAmount;
           uniform float uAutumnAmount;
           uniform float uSpringAmount;
           uniform float uWetness;
           uniform sampler2D uRockMap;
           uniform sampler2D uDetailMap;
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 detailUvA = vTerrainWorldPos.xz * 0.22;
           vec2 detailUvB = vTerrainWorldPos.xz * 0.055 + vec2(0.31, 0.77);
           vec3 detailTex = mix(texture2D(uDetailMap, detailUvA).rgb, texture2D(uDetailMap, detailUvB).rgb, 0.45);
           vec3 rockTex = texture2D(uRockMap, vTerrainWorldPos.xz * 0.085).rgb;
           vec3 rockSide = texture2D(uRockMap, vec2(vTerrainWorldPos.x + vTerrainWorldPos.z, vTerrainWorldPos.y * 1.3) * 0.08).rgb;

           // Rich tactile grass/soil micro detail blended into biome vertex colors
           diffuseColor.rgb *= mix(vec3(0.76), detailTex * 1.44, 0.68);

           // Steep cliff faces automatically turn into textured granite rock!
           float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
           float rockMask = smoothstep(0.18, 0.42, slope);
           diffuseColor.rgb = mix(diffuseColor.rgb, mix(rockTex, rockSide, 0.55) * 0.92, rockMask);

           // Autumn warm amber-leaf ground wash on gentle green ground
           float greenArea = smoothstep(0.02, 0.18, diffuseColor.g - diffuseColor.b) * (1.0 - rockMask);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.26, 0.95, 0.56), uAutumnAmount * greenArea * 0.65);

           // Spring lush sunlit vibrancy
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.03, 1.13, 0.95), uSpringAmount * greenArea * 0.55);

           // Dynamic winter snow accumulation on upward-facing surfaces + highland peaks
           float elevSnow = smoothstep(14.0, 32.0, vTerrainWorldPos.y) * 0.25;
           float upMask = smoothstep(0.56, 0.84, vTerrainWorldNormal.y);
           float snowMask = clamp((uSnowAmount * 1.15 - 0.12 + elevSnow) * upMask, 0.0, 1.0);
           float noiseVar = sin(vTerrainWorldPos.x * 0.09) * cos(vTerrainWorldPos.z * 0.09) * 0.08;
           snowMask = smoothstep(0.08, 0.72, snowMask + noiseVar * uSnowAmount);
           vec3 snowCol = vec3(0.86, 0.91, 0.97);
           diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowMask);

           // Rain wetness darkens terrain slightly
           diffuseColor.rgb *= (1.0 - uWetness * 0.18);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           roughnessFactor = mix(roughnessFactor, 0.52, uWetness * 0.55);`
        );
    };

    // Build 256x256 packed heightmap DataTexture for exact water depth calculation!
    this.heightTexture = this.buildHeightDataTexture(256);

    // Build 8x8 streamed terrain chunks (32x32 segs each = fast + smooth curves!)
    const segs = 32;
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
        const patch = fbm2D(x * 0.03, z * 0.03, 3, 909);
        const pathF = getPathFactor(x, z);
        const wY = getWaterSurfaceHeight(x, z);

        let r = 0.24;
        let g = 0.44;
        let b = 0.16;

        if (biome === 'meadow') {
          r = 0.30 + patch * 0.12;
          g = 0.50 + patch * 0.12;
          b = 0.17 + patch * 0.05;
        } else if (biome === 'forest') {
          r = 0.19 + patch * 0.09;
          g = 0.38 + patch * 0.10;
          b = 0.13 + patch * 0.04;
        } else if (biome === 'highland') {
          r = 0.28 + patch * 0.10;
          g = 0.38 + patch * 0.08;
          b = 0.19 + patch * 0.06;
        } else {
          // Sandy mossy pebble bank
          r = 0.48 + patch * 0.10;
          g = 0.43 + patch * 0.08;
          b = 0.30 + patch * 0.06;
        }

        // Underwater riverbeds turn darker wet pebble/sand
        if (wY !== null && y < wY) {
          const depthF = smoothstep(0, 2.2, wY - y);
          r = r * (1 - depthF * 0.45) + 0.20 * depthF * 0.45;
          g = g * (1 - depthF * 0.45) + 0.22 * depthF * 0.45;
          b = b * (1 - depthF * 0.45) + 0.19 * depthF * 0.45;
        }

        // Subtle dirt exploration path
        if (pathF > 0.01 && (wY === null || y > wY + 0.3)) {
          r = r * (1 - pathF * 0.72) + 0.56 * pathF * 0.72;
          g = g * (1 - pathF * 0.72) + 0.43 * pathF * 0.72;
          b = b * (1 - pathF * 0.72) + 0.27 * pathF * 0.72;
        }

        colors[p] = r;
        colors[p + 1] = g;
        colors[p + 2] = b;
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
    geom.setIndex(indices);
    geom.computeBoundingSphere();

    const mesh = new THREE.Mesh(geom, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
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
