import * as THREE from 'three';
import type { QualityId } from '../core/types';

export interface ShellFurUpdateParams {
  elapsed: number;
  windStrength: number;
  windAngle: number;
  velocity: THREE.Vector3;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  dayFactor: number;
  snowAmount: number;
  fogColor: THREE.Color;
  fogDensity: number;
  directOutput: boolean;
}

const MAX_SHELLS = 20;
const QUALITY_SHELL_COUNT: Record<QualityId, number> = {
  eco_plus: 0,
  eco: 8,
  balanced: 14,
  ultra: 20,
};

const VERT_SHADER = /* glsl */ `
  uniform float uShellFrac;
  uniform float uFurLength;
  uniform float uGravity;
  uniform float uTime;
  uniform vec3 uMoveOffset;
  uniform vec2 uWindDir;
  uniform float uWindStrength;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vMask;
  varying float vShellFrac;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vShellFrac = uShellFrac;

    // Smoothly taper shell fur to zero strictly inside the front face mask (Three.js Y-up: +Z is face front!)
    float dx = position.x / 0.282;
    float dy = (position.y - 0.48) / 0.355;
    float ovalDist = sqrt(dx * dx + dy * dy);
    float faceClear = smoothstep(0.76, 1.12, ovalDist);
    float isFront = smoothstep(0.14, 0.28, position.z);
    float mask = mix(1.0, faceClear, isFront);
    // Keep fur extra fluffy on crown & hips, slightly shorter under jaw
    float crownBoost = 1.0 + 0.36 * smoothstep(0.66, 0.96, position.y);
    float skirtBoost = 1.0 + 0.22 * smoothstep(0.08, -0.35, position.y);
    vMask = mask;

    float h = uShellFrac * mask;
    float h2 = h * h;

    vec3 displaced = position + normal * (h * uFurLength * crownBoost * skirtBoost);

    // Subtle organic sway from wind + hero movement velocity lag + gravity droop
    float swayWave = sin(uTime * 2.8 + position.x * 5.4 + position.y * 4.2 + position.z * 3.8);
    vec3 windDisp = vec3(
      uWindDir.x * (0.013 + 0.011 * swayWave) * uWindStrength,
      -uGravity * (1.0 - 0.55 * smoothstep(0.72, 0.98, position.y)),
      uWindDir.y * (0.013 + 0.011 * swayWave) * uWindStrength
    ) * h2;

    vec4 worldBase = modelMatrix * vec4(displaced + windDisp, 1.0);
    worldBase.xyz += uMoveOffset * h2;

    vWorldPos = worldBase.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldBase;
  }
`;

const FRAG_SHADER = /* glsl */ `
  uniform sampler2D uNoiseMap;
  uniform vec2 uTile;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uHemiSky;
  uniform vec3 uHemiGround;
  uniform float uDayFactor;
  uniform float uSnow;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uDirectOutput;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vMask;
  varying float vShellFrac;

  void main() {
    if (vMask < 0.08) discard;

    // Slight downward comb offset across shells so clumps feel like hanging locks instead of stiff needles
    vec2 combUv = vUv * uTile + vec2(0.0, vShellFrac * 0.055 * (1.0 - smoothstep(0.65, 0.96, vLocalPos.y)));
    vec4 nSample = texture2D(uNoiseMap, combUv);

    float strandHeight = nSample.r;
    float clumpMask = nSample.g;
    float strandShade = nSample.b;

    // Taper density gracefully from plush solid root to wispy pointed tuft tips
    float cutoff = pow(vShellFrac, 0.80) * mix(0.84, 1.08, 1.0 - clumpMask);
    if (strandHeight * vMask < cutoff) discard;

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Rich mahogany-chestnut fur palette in linear HDR (matches Outa Pixar portrait & Cycles lookdev!)
    vec3 rootCol = vec3(0.082, 0.032, 0.012);
    vec3 midCol  = vec3(0.285, 0.125, 0.046);
    vec3 tipCol  = vec3(0.560, 0.275, 0.105);

    vec3 furAlbedo = mix(rootCol, midCol, smoothstep(0.0, 0.48, vShellFrac));
    furAlbedo = mix(furAlbedo, tipCol, smoothstep(0.42, 1.0, vShellFrac));
    furAlbedo *= mix(0.72, 1.28, strandShade);

    // Sun-kissed warm golden-auburn glow on the wild top crown crest
    float crownWarm = smoothstep(0.60, 0.96, vLocalPos.y) * smoothstep(0.22, 1.0, vShellFrac);
    furAlbedo = mix(furAlbedo, furAlbedo * vec3(1.32, 1.18, 0.92), crownWarm * 0.62);

    // Gentle frost dusting in winter on upward outer fur tips
    float snowMask = smoothstep(0.32, 0.85, N.y) * smoothstep(0.35, 1.0, vShellFrac) * uSnow * 0.55;
    furAlbedo = mix(furAlbedo, vec3(0.86, 0.91, 0.97), snowMask);

    // Fake internal self-shadow / AO (keeps deep shadows velvety without crushing to black!)
    float shellAo = mix(0.42, 1.08, pow(vShellFrac, 0.62));
    shellAo *= mix(0.82, 1.08, clumpMask);

    // Soft wrapped diffuse + generous ambient sky/ground bounce so shaded back fur stays rich chestnut
    float ndl = dot(N, L);
    float wrapDiff = clamp((ndl + 0.52) / 1.52, 0.0, 1.0);
    float dayScale = mix(0.24, 1.0, uDayFactor);
    vec3 hemi = mix(uHemiGround * 1.15, uHemiSky * 1.12, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * mix(0.32, 0.95, uDayFactor);

    // Kajiya-Kay-style soft warm velvet sheen & directional golden backlight rim glow
    float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.25);
    float backLit = 0.45 + 0.55 * max(0.0, dot(-V, L));
    float sheen = fresnel * smoothstep(0.14, 0.95, vShellFrac) * backLit;

    vec3 col = furAlbedo * shellAo * (hemi + uSunColor * wrapDiff * 1.16 * dayScale);
    col += uSunColor * mix(vec3(1.0, 0.62, 0.30), vec3(1.0, 0.86, 0.56), crownWarm) * sheen * 0.82 * dayScale;

    // Slight cool night moonlight rim so Outa stays readable under stars
    float nightRim = (1.0 - uDayFactor) * fresnel * 0.25 * vShellFrac;
    col += vec3(0.45, 0.58, 0.88) * nightRim;

    // Match scene FogExp2 seamlessly
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-(uFogDensity * dist) * (uFogDensity * dist));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    // Only apply tone mapping + sRGB encoding when bypassing EffectComposer (eco direct fallback);
    // EffectComposer's OutputPass already tone-maps & gamma-encodes the HDR HalfFloat buffer!
    if (uDirectOutput > 0.5) {
      col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Volumetric multi-shell real-time fur attached directly onto Outa_FurBody.
 * Uses opaque alpha-discard with depthWrite:true so every strand depth-sorts cleanly
 * against face features, arms, and hair cards with zero transparency halos!
 */
export class OutaShellFur {
  public readonly group = new THREE.Group();
  private readonly shells: THREE.Mesh[] = [];
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly lagOffset = new THREE.Vector3();
  private readonly windDir = new THREE.Vector2(1, 0);
  private noiseTex: THREE.Texture | null = null;
  private activeQuality: QualityId = 'ultra';

  constructor(sourceMesh: THREE.Mesh, quality: QualityId = 'ultra') {
    this.group.name = 'Outa_ShellFur';
    this.activeQuality = quality;

    const loader = new THREE.TextureLoader();
    const tex = loader.load('./textures/outa_fur_shell_noise.png');
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.noiseTex = tex;

    const geo = sourceMesh.geometry;

    for (let i = 0; i < MAX_SHELLS; i++) {
      const frac = (i + 1) / MAX_SHELLS;
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT_SHADER,
        fragmentShader: FRAG_SHADER,
        side: THREE.FrontSide,
        depthWrite: true,
        transparent: false,
        uniforms: {
          uShellFrac: { value: frac },
          uFurLength: { value: 0.095 },
          uGravity: { value: 0.036 },
          uTime: { value: 0 },
          uMoveOffset: { value: new THREE.Vector3() },
          uWindDir: { value: this.windDir },
          uWindStrength: { value: 0.55 },
          uNoiseMap: { value: tex },
          uTile: { value: new THREE.Vector2(6.8, 5.2) },
          uSunDir: { value: new THREE.Vector3(0.5, 0.75, 0.4).normalize() },
          uSunColor: { value: new THREE.Color(0xfff0d4) },
          uHemiSky: { value: new THREE.Color(0x9bc4f0) },
          uHemiGround: { value: new THREE.Color(0x6c5a3e) },
          uDayFactor: { value: 1.0 },
          uSnow: { value: 0.0 },
          uFogColor: { value: new THREE.Color(0xaec8de) },
          uFogDensity: { value: 0.002 },
          uDirectOutput: { value: 0.0 },
        },
      });
      const shell = new THREE.Mesh(geo, mat);
      shell.name = `Outa_FurShell_${i + 1}`;
      shell.castShadow = false;
      shell.receiveShadow = false;
      shell.frustumCulled = true;
      shell.renderOrder = i + 1;
      this.materials.push(mat);
      this.shells.push(shell);
      this.group.add(shell);
    }

    sourceMesh.add(this.group);
    this.setQuality(quality);
  }

  public setQuality(quality: QualityId): void {
    this.activeQuality = quality;
    const count = QUALITY_SHELL_COUNT[quality];
    this.group.visible = count > 0;
    for (let i = 0; i < this.shells.length; i++) {
      const visible = i < count;
      this.shells[i].visible = visible;
      if (visible) {
        this.materials[i].uniforms.uShellFrac.value = (i + 1) / count;
      }
    }
  }

  public update(params: ShellFurUpdateParams): void {
    if (!this.group.visible) return;
    this.windDir.set(Math.cos(params.windAngle), Math.sin(params.windAngle));

    const targetLagX = THREE.MathUtils.clamp(-params.velocity.x * 0.009, -0.095, 0.095);
    const targetLagY = THREE.MathUtils.clamp(-params.velocity.y * 0.006, -0.055, 0.055);
    const targetLagZ = THREE.MathUtils.clamp(-params.velocity.z * 0.009, -0.095, 0.095);
    this.lagOffset.x += (targetLagX - this.lagOffset.x) * 0.14;
    this.lagOffset.y += (targetLagY - this.lagOffset.y) * 0.14;
    this.lagOffset.z += (targetLagZ - this.lagOffset.z) * 0.14;

    const count = QUALITY_SHELL_COUNT[this.activeQuality];
    for (let i = 0; i < count; i++) {
      const u = this.materials[i].uniforms;
      u.uTime.value = params.elapsed;
      u.uWindStrength.value = params.windStrength;
      u.uMoveOffset.value.copy(this.lagOffset);
      u.uSunDir.value.copy(params.sunDir);
      u.uSunColor.value.copy(params.sunColor);
      u.uDayFactor.value = params.dayFactor;
      u.uSnow.value = params.snowAmount;
      u.uFogColor.value.copy(params.fogColor);
      u.uFogDensity.value = params.fogDensity;
      u.uDirectOutput.value = params.directOutput ? 1.0 : 0.0;
    }
  }

  public dispose(): void {
    for (const m of this.materials) m.dispose();
    this.noiseTex?.dispose();
    this.group.removeFromParent();
  }
}
