import * as THREE from 'three';
import {
  WORLD_HALF,
  WORLD_SIZE,
  WATER_Y_UPPER,
  WATER_Y_MID,
  WATER_Y_LOW,
  WATER_Y_OASIS,
  WATER_Y_OCEAN,
  OASIS_CENTER,
  WATERFALLS,
  IS_NAMAQUALAND,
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
  const g = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.49);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.28, 'rgba(232,250,255,0.72)');
  g.addColorStop(0.58, 'rgba(210,246,255,0.32)');
  g.addColorStop(0.84, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeRippleRingTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  ctx.clearRect(0, 0, size, size);
  for (const [r, w, a] of [
    [size * 0.25, 2.5, 0.35],
    [size * 0.38, 3.2, 0.55],
    [size * 0.45, 2.0, 0.22],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cx, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(235, 252, 255, ${a})`;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

interface WaterUniformSet {
  uTime: { value: number };
  uNormalMap: { value: THREE.Texture };
  uCausticsMap: { value: THREE.Texture };
  uPebbleMap: { value: THREE.Texture };
  uHeightMap: { value: THREE.DataTexture };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uSkyZenith: { value: THREE.Color };
  uWindDir: { value: THREE.Vector2 };
  uFlowBias: { value: THREE.Vector2 };
  uWindStrength: { value: number };
  uSnowAmount: { value: number };
  uWaterY: { value: number };
  uPlayerPos: { value: THREE.Vector3 };
  uPlayerInWater: { value: number };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  uLowDetail: { value: number };
}

export class WaterSystem {
  public readonly group = new THREE.Group();
  private waterUniforms: WaterUniformSet[] = [];
  private wfUniforms: {
    uTime: { value: number };
    uFoamTex: { value: THREE.Texture };
    uCausticsMap: { value: THREE.Texture };
    uSunColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
  };
  private mistPoints: THREE.Points[] = [];
  private mistData: { base: THREE.Vector3; width: number; seeds: Float32Array; vel: Float32Array }[] = [];
  private lilyRipples: { mesh: THREE.Mesh; phase: number; baseScale: number }[] = [];
  private softMistTex: THREE.CanvasTexture;
  private foamRingTex: THREE.CanvasTexture;
  private rippleRingTex: THREE.CanvasTexture;

  public setLowDetail(v: number): void {
    for (const u of this.waterUniforms) u.uLowDetail.value = v;
  }

  constructor(heightTexture: THREE.DataTexture) {
    this.group.name = 'Water_And_Waterfalls';
    this.softMistTex = makeSoftCircleTexture(128, 0.56);
    this.foamRingTex = makeFoamRingTexture(256);
    this.rippleRingTex = makeRippleRingTexture(128);

    const loader = new THREE.TextureLoader();
    const normalMap = loader.load('./textures/water_normal.png');
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;

    const causticsMap = loader.load('./textures/water_caustics.jpg');
    causticsMap.wrapS = causticsMap.wrapT = THREE.RepeatWrapping;

    const pebbleMap = loader.load('./textures/cc0_pebbles_albedo.jpg');
    pebbleMap.wrapS = pebbleMap.wrapT = THREE.RepeatWrapping;
    pebbleMap.colorSpace = THREE.SRGBColorSpace;

    const foamTex = loader.load('./textures/waterfall_foam.jpg');
    foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping;

    const planes = IS_NAMAQUALAND
      ? [
          // Namaqualand crystalline rock-pool oasis
          { cx: OASIS_CENTER.x, cz: OASIS_CENTER.z, w: 108, d: 108, y: WATER_Y_OASIS, flow: new THREE.Vector2(0.18, 0.08) },
        ]
      : [
          // Upper alpine stream flowing SE toward Grand Cascade
          { cx: -75, cz: -206, w: 145, d: 138, y: WATER_Y_UPPER, flow: new THREE.Vector2(0.45, 0.9) },
          // Middle emerald river flowing E toward Fern Cascade
          { cx: 36, cz: -76, w: 196, d: 124, y: WATER_Y_MID, flow: new THREE.Vector2(0.88, 0.42) },
          // Lower Crystal Meadow Lake & valley river flowing gently SW
          { cx: -40, cz: 132, w: 560, d: 290, y: WATER_Y_LOW, flow: new THREE.Vector2(-0.55, 0.55) },
          // Desert Oasis pond
          { cx: OASIS_CENTER.x, cz: OASIS_CENTER.z, w: 96, d: 96, y: WATER_Y_OASIS, flow: new THREE.Vector2(0.25, 0.1) },
          // South Ocean (catches river mouth & surrounds palm/treasure islands)
          { cx: 0, cz: 536, w: 1620, d: 532, y: WATER_Y_OCEAN, flow: new THREE.Vector2(0.35, -0.82) },
          // West Ocean (surrounds coral island without touching interior Meadow Lake)
          { cx: -556, cz: -10, w: 492, d: 620, y: WATER_Y_OCEAN, flow: new THREE.Vector2(0.85, 0.25) },
        ];

    for (const p of planes) {
      const uniforms: WaterUniformSet = {
        uTime: { value: 0 },
        uNormalMap: { value: normalMap },
        uCausticsMap: { value: causticsMap },
        uPebbleMap: { value: pebbleMap },
        uHeightMap: { value: heightTexture },
        uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52) },
        uSunColor: { value: new THREE.Color(0xfff1cc) },
        uSkyHorizon: { value: new THREE.Color(0xcde6ff) },
        uSkyZenith: { value: new THREE.Color(0x2f7be0) },
        uWindDir: { value: new THREE.Vector2(1, 0.3) },
        uFlowBias: { value: p.flow.clone().normalize() },
        uWindStrength: { value: 0.5 },
        uSnowAmount: { value: 0 },
        uWaterY: { value: p.y },
        uPlayerPos: { value: new THREE.Vector3() },
        uPlayerInWater: { value: 0 },
        uFogColor: { value: new THREE.Color(0xcde6ff) },
        uFogDensity: { value: 0.00145 },
        uLowDetail: { value: 0 },
      };
      this.waterUniforms.push(uniforms);

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          uniform float uTime;
          uniform float uWindStrength;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            float w = 0.026 * (0.65 + uWindStrength * 0.55);
            wp.y += (sin(wp.x * 0.24 + uTime * 1.45) + cos(wp.z * 0.29 - uTime * 1.15) + 0.45 * sin((wp.x + wp.z) * 0.42 + uTime * 2.1)) * w;
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform sampler2D uNormalMap;
          uniform sampler2D uCausticsMap;
          uniform sampler2D uPebbleMap;
          uniform sampler2D uHeightMap;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSkyHorizon;
          uniform vec3 uSkyZenith;
          uniform vec2 uWindDir;
          uniform vec2 uFlowBias;
          uniform float uWindStrength;
          uniform float uSnowAmount;
          uniform float uWaterY;
          uniform vec3 uPlayerPos;
          uniform float uPlayerInWater;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uLowDetail;
          varying vec3 vWorldPos;

          float sampleTerrainH(vec2 xz) {
            vec2 uv = (xz + ${WORLD_HALF.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)};
            vec4 enc = texture2D(uHeightMap, clamp(uv, 0.0, 1.0));
            float val = (enc.r * 255.0 * 256.0 + enc.g * 255.0) / 65535.0;
            return val * 140.0 - 20.0;
          }

          void main() {
            float bedY = sampleTerrainH(vWorldPos.xz);
            float depth = uWaterY - bedY;
            if (depth <= 0.0) discard;

            // Combine downstream river flow with wind direction across wave octaves
            vec2 flow = normalize(uFlowBias * 0.72 + uWindDir * 0.45);
            vec2 crossF = vec2(-flow.y, flow.x);
            float spd = 0.045 + uWindStrength * 0.032;

            vec2 uv1 = vWorldPos.xz * 0.072 + flow * uTime * spd;
            vec2 uv2 = vWorldPos.xz * 0.135 - crossF * uTime * (spd * 0.82) + vec2(0.37, 0.71);
            vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
            vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
            vec3 n3 = vec3(0.0);
            if (uLowDetail < 0.75) {
              vec2 uv3 = vWorldPos.xz * 0.240 + (flow * 0.6 - crossF * 0.6) * uTime * 0.068;
              n3 = texture2D(uNormalMap, uv3).rgb * 2.0 - 1.0;
            }
            vec3 n = normalize(vec3((n1.x + n2.x * 0.8 + n3.x * 0.45) * 0.34, 1.0, (n1.y + n2.y * 0.8 + n3.y * 0.45) * 0.34));

            // Dynamic concentric player ripple ring perturbation when wading/swimming!
            float playerDist = length(vWorldPos.xz - uPlayerPos.xz);
            float rippleBoost = 0.0;
            if (uPlayerInWater > 0.05 && playerDist < 9.5) {
              float ringFade = (1.0 - smoothstep(0.6, 9.5, playerDist)) * uPlayerInWater;
              float ring = sin(playerDist * 5.2 - uTime * 6.8) * ringFade;
              vec2 rDir = normalize(vWorldPos.xz - uPlayerPos.xz + vec2(0.0001));
              n = normalize(n + vec3(rDir.x * ring * 0.32, 0.0, rDir.y * ring * 0.32));
              rippleBoost = max(0.0, ring) * smoothstep(3.5, 0.5, playerDist) * 0.45;
            }

            vec3 V = normalize(cameraPosition - vWorldPos);
            float NoV = clamp(dot(n, V), 0.0, 1.0);
            float fresnel = pow(1.0 - NoV, 3.3);

            // Real CC0 pebbled riverbed subtly refracted through crystal shallows!
            vec3 pebbleBed = vec3(0.24, 0.38, 0.34);
            float caustics = 0.0;
            float causticFade = 1.0 - smoothstep(0.0, 3.6, depth);
            if (uLowDetail < 0.75) {
              vec2 refrUv = vWorldPos.xz * 0.25 + n.xz * (0.04 + smoothstep(0.0, 1.5, depth) * 0.10);
              pebbleBed = texture2D(uPebbleMap, refrUv).rgb;
              vec2 cUvA = vWorldPos.xz * 0.16 + flow * uTime * 0.048 + n.xz * 0.18;
              vec2 cUvB = vWorldPos.xz * 0.24 - crossF * uTime * 0.038 + vec2(0.42, 0.19) + n.zx * 0.14;
              float cA = texture2D(uCausticsMap, cUvA).r;
              float cB = texture2D(uCausticsMap, cUvB).r;
              caustics = pow(clamp(min(cA, cB) * 1.55 + (cA + cB) * 0.38, 0.0, 1.0), 1.65);
            } else if (causticFade > 0.05) {
              vec2 cUvA = vWorldPos.xz * 0.16 + flow * uTime * 0.045 + n.xz * 0.18;
              caustics = pow(texture2D(uCausticsMap, cUvA).r, 1.35);
            }

            // Beer-Lambert optical absorption: crystal turquoise ocean vs emerald forest rivers
            float isOcean = 1.0 - step(0.5, uWaterY);
            vec3 shallowCol = mix(mix(vec3(0.22, 0.80, 0.74), vec3(0.18, 0.90, 0.88), isOcean), vec3(0.58, 0.82, 0.90), uSnowAmount * 0.65);
            vec3 midCol     = mix(mix(vec3(0.05, 0.48, 0.56), vec3(0.04, 0.48, 0.76), isOcean), vec3(0.28, 0.56, 0.70), uSnowAmount * 0.60);
            vec3 deepCol    = mix(mix(vec3(0.02, 0.19, 0.34), vec3(0.02, 0.16, 0.44), isOcean), vec3(0.14, 0.31, 0.46), uSnowAmount * 0.55);

            vec3 absorb = exp(-vec3(0.70, 0.30, 0.21) * depth);
            vec3 waterCol = mix(deepCol, mix(shallowCol, midCol, smoothstep(0.0, 1.9, depth)), clamp(absorb.g * 0.96, 0.0, 1.0));

            // Blend visible refracted pebbles/sand + luminous Voronoi caustics in shallow water
            float bedVis = (1.0 - smoothstep(0.04, 2.35, depth)) * (1.0 - uSnowAmount * 0.75);
            vec3 refrCol = mix(pebbleBed * vec3(0.78, 0.98, 0.94), waterCol, 0.38);
            refrCol += vec3(0.46, 0.72, 0.68) * caustics * causticFade * 0.95;
            waterCol = mix(waterCol, refrCol, bedVis * 0.84);
            waterCol += vec3(0.24, 0.42, 0.40) * caustics * causticFade * 0.48;

            // Enhanced Fresnel reflection of the live sky dome + horizon cloud glow!
            vec3 R = reflect(-V, n);
            vec3 sunN = normalize(uSunDir);
            vec3 reflSun = uSunColor * pow(max(dot(R, sunN), 0.0), 22.0) * 0.72;
            vec3 skyRefl = mix(uSkyHorizon * 1.10, uSkyZenith * 1.05, clamp(R.y * 1.42, 0.0, 1.0)) + reflSun;
            vec3 col = mix(waterCol, skyRefl, clamp(fresnel * 0.88 + 0.09, 0.0, 0.92));

            // Crisp HDR solar specular glitter + secondary wave sparkle catching sunlight!
            vec3 H = normalize(sunN + V);
            float specTight = pow(max(dot(n, H), 0.0), 340.0);
            float specSpark = pow(max(dot(normalize(n + vec3(n2.x * 0.28, 0.0, n1.y * 0.28)), H), 0.0), 190.0);
            float specSoft = pow(max(dot(n, H), 0.0), 26.0) * 0.26;
            col += uSunColor * (specTight * 3.4 + specSpark * 1.45 + specSoft);

            // Crisp double-layer animated lacy shoreline foam + glistening meniscus + winter frost edge
            float foamWaveA = sin(depth * 22.0 - uTime * 3.2 + (n1.x + n2.y) * 3.8) * 0.5 + 0.5;
            float foamWaveB = sin(depth * 36.0 - uTime * 2.2 - (n1.y - n2.x) * 4.6) * 0.5 + 0.5;
            float shoreBand = 1.0 - smoothstep(0.0, 0.74, depth);
            float laceMask = smoothstep(0.42, 0.86, max(foamWaveA, foamWaveB * 0.88) + 0.30 * (1.0 - min(depth * 1.7, 1.0)));
            float shoreFoam = shoreBand * laceMask;
            float lipLine = (1.0 - smoothstep(0.0, 0.16, depth)) * 0.82;
            float frostEdge = uSnowAmount * (1.0 - smoothstep(0.0, 1.35, depth)) * 0.70;
            col = mix(col, vec3(0.98, 0.996, 1.0), clamp(shoreFoam * 0.72 + lipLine + frostEdge + rippleBoost, 0.0, 0.95));

            // Subtle exponential fog match
            float dist = length(vWorldPos - cameraPosition);
            float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
            col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

            // Crystal-clear transparent meniscus blending seamlessly onto damp pebbles & golden beach sand!
            float alpha = clamp(smoothstep(0.0, 0.58, depth) * 0.86 + fresnel * 0.28 + shoreFoam * 0.36 + lipLine * 0.4 + rippleBoost * 0.45, 0.0, 0.97);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

      const geom = new THREE.PlaneGeometry(p.w, p.d, 24, 24);
      geom.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(p.cx, p.y, p.cz);
      mesh.renderOrder = 2;
      this.group.add(mesh);
    }

    this.wfUniforms = {
      uTime: { value: 0 },
      uFoamTex: { value: foamTex },
      uCausticsMap: { value: causticsMap },
      uSunColor: { value: new THREE.Color(0xfff1cc) },
      uFogColor: { value: new THREE.Color(0xcde6ff) },
      uFogDensity: { value: 0.00145 },
    };

    for (const wf of WATERFALLS) {
      this.buildWaterfall(wf);
    }
  }

  private buildWaterfall(wf: WaterfallSpec): void {
    const segsU = 18;
    const segsV = 24;
    const dir = new THREE.Vector2(wf.botX - wf.topX, wf.botZ - wf.topZ).normalize();
    const right = new THREE.Vector2(-dir.y, dir.x);

    const buildSheet = (widthMult: number, bulgeOffset: number, speedOffset: number, opacityMult: number) => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (let iv = 0; iv <= segsV; iv++) {
        const v = iv / segsV;
        const fwd = Math.pow(v, 0.65);
        const drop = Math.pow(v, 1.72);
        const cx = THREE.MathUtils.lerp(wf.topX, wf.botX, fwd);
        const cz = THREE.MathUtils.lerp(wf.topZ, wf.botZ, fwd);
        const cy = THREE.MathUtils.lerp(wf.topY + 0.16, wf.botY - 0.25, drop);
        const wHere = wf.width * widthMult * (1.0 + v * 0.28);

        for (let iu = 0; iu <= segsU; iu++) {
          const u = iu / segsU;
          const side = (u - 0.5) * wHere;
          const bulge = (Math.sin(u * Math.PI) * 0.52 + bulgeOffset) * Math.sin(v * Math.PI);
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
        uniforms: {
          ...this.wfUniforms,
          uSpeedOff: { value: speedOffset },
          uOpacityMult: { value: opacityMult },
        },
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
          uniform float uSpeedOff;
          uniform float uOpacityMult;
          uniform sampler2D uFoamTex;
          uniform sampler2D uCausticsMap;
          uniform vec3 uSunColor;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec2 vUv;
          varying vec3 vWorldPos;

          void main() {
            float spd = 1.38 + uSpeedOff;
            float f1 = texture2D(uFoamTex, vec2(vUv.x * 1.45, vUv.y * 1.85 - uTime * spd)).r;
            float f2 = texture2D(uFoamTex, vec2(vUv.x * 2.5 + 0.3, vUv.y * 2.8 - uTime * (spd + 0.65))).r;
            float c1 = texture2D(uCausticsMap, vec2(vUv.x * 2.2, vUv.y * 2.1 - uTime * 1.15)).r;
            float foam = clamp(f1 * 0.56 + f2 * 0.52 + c1 * 0.25, 0.0, 1.0);

            vec3 core = vec3(0.14, 0.74, 0.80);
            vec3 white = mix(vec3(0.96, 0.99, 1.0), uSunColor, 0.14);
            float crest = smoothstep(0.0, 0.14, 1.0 - vUv.y) * 0.65;
            float splash = smoothstep(0.72, 1.0, vUv.y) * 0.92;
            vec3 col = mix(core, white, clamp(foam * 0.86 + crest + splash, 0.0, 1.0));

            float edgeFade = smoothstep(0.0, 0.17, vUv.x) * smoothstep(0.0, 0.17, 1.0 - vUv.x);
            float dist = length(vWorldPos - cameraPosition);
            float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
            col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

            float alpha = edgeFade * clamp((0.66 + foam * 0.28 + splash * 0.24) * uOpacityMult, 0.0, 0.95);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

      const mesh = new THREE.Mesh(geom, mat);
      mesh.renderOrder = 3;
      this.group.add(mesh);
    };

    // Dual-layer volumetric-looking rushing cascade (dense turquoise core + wispy outer spray)
    buildSheet(1.0, 0.0, 0.0, 0.96);
    buildSheet(1.12, 0.42, 0.35, 0.54);

    // Top crest boiling foam pad at waterfall lip
    const crestRing = new THREE.Mesh(
      new THREE.PlaneGeometry(wf.width * 1.35, 5.4),
      new THREE.MeshBasicMaterial({ map: this.foamRingTex, transparent: true, opacity: 0.78, depthWrite: false })
    );
    crestRing.rotation.x = -Math.PI / 2;
    crestRing.position.set(wf.topX, wf.topY + 0.09, wf.topZ);
    crestRing.rotation.z = Math.atan2(dir.x, dir.y);
    crestRing.renderOrder = 3;
    this.group.add(crestRing);

    // Plunge pool billowing soft mist sprites (ZERO square edges!)
    const count = 110;
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const vel = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      seeds[i] = Math.random();
      vel[i] = 0.26 + Math.random() * 0.46;
      pos[i * 3] = wf.botX + (Math.random() - 0.5) * wf.width * 1.55;
      pos[i * 3 + 1] = wf.botY + Math.random() * 6.4;
      pos[i * 3 + 2] = wf.botZ + (Math.random() - 0.5) * 7.2;
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mm = new THREE.PointsMaterial({
      map: this.softMistTex,
      color: 0xf4fbff,
      size: 6.8,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const pts = new THREE.Points(mg, mm);
    pts.renderOrder = 4;
    this.group.add(pts);
    this.mistPoints.push(pts);
    this.mistData.push({ base: new THREE.Vector3(wf.botX, wf.botY, wf.botZ), width: wf.width, seeds, vel });

    // Soft feathered plunge pool foam boil disc
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(wf.width * 2.35, wf.width * 2.05),
      new THREE.MeshBasicMaterial({ map: this.foamRingTex, transparent: true, opacity: 0.88, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(wf.botX, wf.botY + 0.08, wf.botZ + 1.4);
    ring.renderOrder = 3;
    this.group.add(ring);
  }

  /** Add subtle expanding concentric ripple rings around blooming lilies on the lake */
  public addLilyRipples(positions: THREE.Vector3[]): void {
    const geom = new THREE.PlaneGeometry(2.1, 2.1);
    geom.rotateX(-Math.PI / 2);
    const max = Math.min(positions.length, 24);
    for (let i = 0; i < max; i++) {
      const p = positions[i];
      const mat = new THREE.MeshBasicMaterial({
        map: this.rippleRingTex,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(p.x, p.y + 0.03, p.z);
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.lilyRipples.push({ mesh, phase: i * 0.65, baseScale: 0.9 + (i % 3) * 0.22 });
    }
  }

  public update(
    dt: number,
    elapsed: number,
    sky: SkyColors,
    state: WorldState,
    fogDensity: number,
    playerPos?: THREE.Vector3,
    playerInWater = 0
  ): void {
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
      if (playerPos) u.uPlayerPos.value.copy(playerPos);
      u.uPlayerInWater.value = playerInWater;
    }

    this.wfUniforms.uTime.value = elapsed;
    this.wfUniforms.uSunColor.value.copy(sky.sunColor);
    this.wfUniforms.uFogColor.value.copy(sky.fogColor);
    this.wfUniforms.uFogDensity.value = fogDensity;

    // Gentle expanding ripple pulses under lotus lilies
    for (const r of this.lilyRipples) {
      const cycle = ((elapsed * 0.35 + r.phase) % 1.0);
      const s = r.baseScale * (0.78 + cycle * 0.95);
      r.mesh.scale.setScalar(s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(cycle * Math.PI) * 0.28 * (1.0 - state.snowAmount * 0.8);
    }

    for (let k = 0; k < this.mistPoints.length; k++) {
      const attr = this.mistPoints[k].geometry.getAttribute('position') as THREE.BufferAttribute;
      const d = this.mistData[k];
      for (let i = 0; i < d.seeds.length; i++) {
        let y = attr.getY(i) + d.vel[i] * dt * 4.4;
        let x = attr.getX(i) + wx * dt * 1.15;
        let z = attr.getZ(i) + wz * dt * 1.15;
        if (y > d.base.y + 6.8) {
          y = d.base.y + 0.1;
          x = d.base.x + (Math.sin(i * 12.7 + elapsed) * 0.5) * d.width * 1.3;
          z = d.base.z + (Math.cos(i * 7.3 + elapsed) * 0.5) * 6.8;
        }
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }
  }
}
