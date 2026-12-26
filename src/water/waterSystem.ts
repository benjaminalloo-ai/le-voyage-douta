import * as THREE from 'three';
import {
  WORLD_HALF,
  WORLD_SIZE,
  WATER_Y_UPPER,
  WATER_Y_MID,
  WATER_Y_LOW,
  WATERFALLS,
  type WaterfallSpec,
} from '../world/terrainMath';
import type { SkyColors } from '../environment/skySystem';
import type { WorldState } from '../core/types';

function makeSoftCircleTexture(size = 128, innerAlpha = 0.85): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(255,255,255,${innerAlpha})`);
  g.addColorStop(0.45, `rgba(240,250,255,${innerAlpha * 0.55})`);
  g.addColorStop(0.78, `rgba(230,245,255,${innerAlpha * 0.16})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeFoamRingTexture(size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const g = ctx.createRadialGradient(cx, cx, size * 0.05, cx, cx, size * 0.49);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.32, 'rgba(232,250,255,0.68)');
  g.addColorStop(0.62, 'rgba(210,246,255,0.28)');
  g.addColorStop(0.84, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class WaterSystem {
  public readonly group = new THREE.Group();
  private waterUniforms: {
    uTime: { value: number };
    uNormalMap: { value: THREE.Texture };
    uHeightMap: { value: THREE.DataTexture };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uWindDir: { value: THREE.Vector2 };
    uWindStrength: { value: number };
    uSnowAmount: { value: number };
    uWaterY: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
  }[];
  private wfUniforms: {
    uTime: { value: number };
    uFoamTex: { value: THREE.Texture };
    uSunColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
  };
  private mistPoints: THREE.Points[] = [];
  private mistData: { base: THREE.Vector3; width: number; seeds: Float32Array; vel: Float32Array }[] = [];
  private softMistTex: THREE.CanvasTexture;
  private foamRingTex: THREE.CanvasTexture;

  constructor(heightTexture: THREE.DataTexture) {
    this.group.name = 'Water_And_Waterfalls';
    this.waterUniforms = [];
    this.softMistTex = makeSoftCircleTexture(128, 0.58);
    this.foamRingTex = makeFoamRingTexture(256);

    const loader = new THREE.TextureLoader();
    const normalMap = loader.load('./textures/water_normal.png');
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;

    const foamTex = loader.load('./textures/waterfall_foam.jpg');
    foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping;

    const planes = [
      { cx: -75, cz: -206, w: 145, d: 138, y: WATER_Y_UPPER },
      { cx: 36, cz: -76, w: 196, d: 124, y: WATER_Y_MID },
      { cx: -40, cz: 165, w: 560, d: 400, y: WATER_Y_LOW },
    ];

    for (const p of planes) {
      const uniforms = {
        uTime: { value: 0 },
        uNormalMap: { value: normalMap },
        uHeightMap: { value: heightTexture },
        uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52) },
        uSunColor: { value: new THREE.Color(0xfff1cc) },
        uSkyHorizon: { value: new THREE.Color(0xcde6ff) },
        uSkyZenith: { value: new THREE.Color(0x2f7be0) },
        uWindDir: { value: new THREE.Vector2(1, 0.3) },
        uWindStrength: { value: 0.5 },
        uSnowAmount: { value: 0 },
        uWaterY: { value: p.y },
        uFogColor: { value: new THREE.Color(0xcde6ff) },
        uFogDensity: { value: 0.00145 },
      };
      this.waterUniforms.push(uniforms);

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms,
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          uniform float uTime;
          uniform float uWindStrength;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            wp.y += (sin(wp.x * 0.25 + uTime * 1.4) + cos(wp.z * 0.31 - uTime * 1.1)) * 0.03 * (0.6 + uWindStrength * 0.5);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform sampler2D uNormalMap;
          uniform sampler2D uHeightMap;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSkyHorizon;
          uniform vec3 uSkyZenith;
          uniform vec2 uWindDir;
          uniform float uWindStrength;
          uniform float uSnowAmount;
          uniform float uWaterY;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec3 vWorldPos;

          float sampleTerrainH(vec2 xz) {
            vec2 uv = (xz + ${WORLD_HALF.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)};
            vec4 enc = texture2D(uHeightMap, clamp(uv, 0.0, 1.0));
            // Fix: Three.js RGBA DataTexture normalizes bytes to [0..1], so decode via 65280 & 255!
            float val = (enc.r * 255.0 * 256.0 + enc.g * 255.0) / 65535.0;
            return val * 140.0 - 20.0;
          }

          void main() {
            float bedY = sampleTerrainH(vWorldPos.xz);
            float depth = uWaterY - bedY;
            if (depth <= 0.0) discard;

            // Dual scrolling tangent-space wave normal maps (crisp sunlit ripples)
            vec2 flow = normalize(uWindDir + vec2(0.28, 0.14));
            vec2 uv1 = vWorldPos.xz * 0.085 + flow * uTime * (0.048 + uWindStrength * 0.032);
            vec2 uv2 = vWorldPos.xz * 0.145 - vec2(flow.y, -flow.x) * uTime * 0.04 + vec2(0.37, 0.71);
            vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
            vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
            vec3 n = normalize(vec3((n1.x + n2.x) * 0.36, 1.0, (n1.y + n2.y) * 0.36));

            vec3 V = normalize(cameraPosition - vWorldPos);
            float NoV = clamp(dot(n, V), 0.0, 1.0);
            float fresnel = pow(1.0 - NoV, 3.2);

            // Vibrant crystal-clear Pixar turquoise shallows -> rich emerald-teal deep water!
            vec3 shallowCol = mix(vec3(0.22, 0.80, 0.74), vec3(0.58, 0.82, 0.90), uSnowAmount * 0.65);
            vec3 midCol = mix(vec3(0.08, 0.56, 0.60), vec3(0.30, 0.58, 0.70), uSnowAmount * 0.60);
            vec3 deepCol = mix(vec3(0.04, 0.28, 0.40), vec3(0.16, 0.34, 0.48), uSnowAmount * 0.55);

            vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.0, 1.4, depth));
            waterCol = mix(waterCol, deepCol, smoothstep(1.2, 3.8, depth));

            // Dynamic Fresnel reflection of the live sky dome
            vec3 R = reflect(-V, n);
            vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.45, 0.0, 1.0));
            vec3 col = mix(waterCol, skyRefl, clamp(fresnel * 0.66 + 0.05, 0.0, 0.80));

            // Subtle caustics shimmer on shallow riverbeds!
            float caustic = pow(max(0.0, sin((vWorldPos.x * 1.4 + n1.x * 4.0) + uTime * 2.1) * cos((vWorldPos.z * 1.3 + n2.y * 4.0) - uTime * 1.7)), 3.0);
            col += vec3(0.25, 0.42, 0.38) * caustic * (1.0 - smoothstep(0.0, 2.2, depth)) * 0.45;

            // Sparkling sun/moon specular glitter!
            vec3 L = normalize(uSunDir);
            vec3 H = normalize(L + V);
            float spec = pow(max(dot(n, H), 0.0), 150.0);
            float specSoft = pow(max(dot(n, H), 0.0), 24.0) * 0.16;
            col += uSunColor * (spec * 1.75 + specSoft);

            // Animated shoreline & shallow rock white foam!
            float foamWave = sin(depth * 13.0 - uTime * 2.8 + (n1.x + n2.y) * 2.8) * 0.5 + 0.5;
            float shoreBand = 1.0 - smoothstep(0.0, 1.05, depth);
            float shoreFoam = shoreBand * smoothstep(0.22, 0.82, foamWave + 0.30 * (1.0 - depth));
            float frostEdge = uSnowAmount * (1.0 - smoothstep(0.0, 1.4, depth)) * 0.72;
            col = mix(col, vec3(0.94, 0.98, 1.0), clamp(shoreFoam * 0.82 + frostEdge, 0.0, 0.94));

            // Exponential fog match
            float dist = length(vWorldPos - cameraPosition);
            float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
            col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

            // Translucent shallow banks showing real pebbled riverbed underneath!
            float alpha = clamp(smoothstep(0.0, 0.85, depth) * 0.86 + fresnel * 0.22 + shoreFoam * 0.42, 0.0, 0.96);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

      const geom = new THREE.PlaneGeometry(p.w, p.d, 28, 28);
      geom.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(p.cx, p.y, p.cz);
      mesh.renderOrder = 2;
      this.group.add(mesh);
    }

    this.wfUniforms = {
      uTime: { value: 0 },
      uFoamTex: { value: foamTex },
      uSunColor: { value: new THREE.Color(0xfff1cc) },
      uFogColor: { value: new THREE.Color(0xcde6ff) },
      uFogDensity: { value: 0.00145 },
    };

    for (const wf of WATERFALLS) {
      this.buildWaterfall(wf);
    }
  }

  private buildWaterfall(wf: WaterfallSpec): void {
    const segsU = 16;
    const segsV = 20;
    const dir = new THREE.Vector2(wf.botX - wf.topX, wf.botZ - wf.topZ).normalize();
    const right = new THREE.Vector2(-dir.y, dir.x);

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV;
      const fwd = Math.pow(v, 0.65);
      const drop = Math.pow(v, 1.72);
      const cx = THREE.MathUtils.lerp(wf.topX, wf.botX, fwd);
      const cz = THREE.MathUtils.lerp(wf.topZ, wf.botZ, fwd);
      const cy = THREE.MathUtils.lerp(wf.topY + 0.15, wf.botY - 0.25, drop);
      const wHere = wf.width * (1.0 + v * 0.28);

      for (let iu = 0; iu <= segsU; iu++) {
        const u = iu / segsU;
        const side = (u - 0.5) * wHere;
        const bulge = Math.sin(u * Math.PI) * 0.52 * Math.sin(v * Math.PI);
        positions.push(cx + right.x * side + dir.x * bulge, cy, cz + right.y * side + dir.y * bulge);
        uvs.push(u, v);
      }
    }

    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = iv * (segsU + 1) + iu;
        const b = a + 1;
        const c = a + (segsU + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: this.wfUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uFoamTex;
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          float f1 = texture2D(uFoamTex, vec2(vUv.x * 1.4, vUv.y * 1.8 - uTime * 1.35)).r;
          float f2 = texture2D(uFoamTex, vec2(vUv.x * 2.3 + 0.3, vUv.y * 2.6 - uTime * 1.95)).r;
          float foam = clamp(f1 * 0.65 + f2 * 0.65, 0.0, 1.0);

          vec3 core = vec3(0.18, 0.78, 0.80);
          vec3 white = mix(vec3(0.95, 0.99, 1.0), uSunColor, 0.14);
          float crest = smoothstep(0.0, 0.14, 1.0 - vUv.y) * 0.4;
          float splash = smoothstep(0.75, 1.0, vUv.y) * 0.85;
          vec3 col = mix(core, white, clamp(foam * 0.82 + crest + splash, 0.0, 1.0));

          float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(0.0, 0.16, 1.0 - vUv.x);
          float dist = length(vWorldPos - cameraPosition);
          float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

          float alpha = edgeFade * clamp(0.72 + foam * 0.25 + splash * 0.2, 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 3;
    this.group.add(mesh);

    // Soft radial-sprite billowing splash mist (ZERO squares!)
    const count = 85;
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const vel = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      seeds[i] = Math.random();
      vel[i] = 0.28 + Math.random() * 0.48;
      pos[i * 3] = wf.botX + (Math.random() - 0.5) * wf.width * 1.45;
      pos[i * 3 + 1] = wf.botY + Math.random() * 5.8;
      pos[i * 3 + 2] = wf.botZ + (Math.random() - 0.5) * 6.5;
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mm = new THREE.PointsMaterial({
      map: this.softMistTex,
      color: 0xf4fbff,
      size: 6.2,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const pts = new THREE.Points(mg, mm);
    pts.renderOrder = 4;
    this.group.add(pts);
    this.mistPoints.push(pts);
    this.mistData.push({ base: new THREE.Vector3(wf.botX, wf.botY, wf.botZ), width: wf.width, seeds, vel });

    // Soft feathered foam boil disc (ZERO hard circular edge!)
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(wf.width * 2.1, wf.width * 1.85),
      new THREE.MeshBasicMaterial({ map: this.foamRingTex, transparent: true, opacity: 0.85, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(wf.botX, wf.botY + 0.08, wf.botZ + 1.4);
    ring.renderOrder = 3;
    this.group.add(ring);
  }

  public update(dt: number, elapsed: number, sky: SkyColors, state: WorldState, fogDensity: number): void {
    const wx = Math.cos(state.windAngle);
    const wz = Math.sin(state.windAngle);
    for (const u of this.waterUniforms) {
      u.uTime.value = elapsed;
      u.uSunDir.value.copy(sky.sunDir);
      u.uSunColor.value.copy(sky.sunColor);
      u.uSkyHorizon.value.copy(sky.horizon);
      u.uSkyZenith.value.copy(sky.zenith);
      u.uWindDir.value.set(wx, wz);
      u.uWindStrength.value = state.windStrength;
      u.uSnowAmount.value = state.snowAmount;
      u.uFogColor.value.copy(sky.fogColor);
      u.uFogDensity.value = fogDensity;
    }

    this.wfUniforms.uTime.value = elapsed;
    this.wfUniforms.uSunColor.value.copy(sky.sunColor);
    this.wfUniforms.uFogColor.value.copy(sky.fogColor);
    this.wfUniforms.uFogDensity.value = fogDensity;

    for (let k = 0; k < this.mistPoints.length; k++) {
      const attr = this.mistPoints[k].geometry.getAttribute('position') as THREE.BufferAttribute;
      const d = this.mistData[k];
      for (let i = 0; i < d.seeds.length; i++) {
        let y = attr.getY(i) + d.vel[i] * dt * 4.2;
        let x = attr.getX(i) + wx * dt * 1.1;
        let z = attr.getZ(i) + wz * dt * 1.1;
        if (y > d.base.y + 6.4) {
          y = d.base.y + 0.1;
          x = d.base.x + (Math.sin(i * 12.7 + elapsed) * 0.5) * d.width * 1.25;
          z = d.base.z + (Math.cos(i * 7.3 + elapsed) * 0.5) * 6.5;
        }
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }
  }
}
