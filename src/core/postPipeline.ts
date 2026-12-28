import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * V6 Combined Volumetric God Rays + Cinematic Jungle Color Grading Image Filter:
 * - Screen-space radial solar shafts
 * - Emerald-teal shadow lift + warm sun-kissed golden highlights (split-toning)
 * - Subtle vibrance boost & gentle S-curve micro-contrast
 * - Soft organic lens vignette framing the forest trail!
 */
const JUNGLE_GRADE_AND_RAYS_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.72) },
    uSunColor: { value: new THREE.Color(0xffe6a6) },
    uIntensity: { value: 0.0 },
    uDayFactor: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform vec3 uSunColor;
    uniform float uIntensity;
    uniform float uDayFactor;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      // 1. Volumetric screen-space God Rays harvesting canopy sky gaps
      if (uIntensity > 0.005) {
        vec2 delta = (uSunScreenPos - vUv) * (0.90 / 12.0);
        vec2 suv = vUv;
        float decay = 1.0;
        float accum = 0.0;
        for (int i = 0; i < 12; i++) {
          suv += delta;
          vec2 clamped = clamp(suv, 0.0, 1.0);
          vec3 s = texture2D(tDiffuse, clamped).rgb;
          float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
          float bright = smoothstep(0.72, 2.0, lum);
          accum += bright * decay;
          decay *= 0.90;
        }
        float sunDist = length((vUv - uSunScreenPos) * vec2(1.35, 1.0));
        float radialMask = smoothstep(1.25, 0.04, sunDist);
        col += uSunColor * (accum / 12.0) * uIntensity * radialMask;
      }

      // 2. Stylized Pixar / BotW / Kena Color Grade: luminous cyan-teal shadows & warm peach-gold sunlit highlights!
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowW = 1.0 - smoothstep(0.03, 0.42, lum);
      float highW = smoothstep(0.38, 1.15, lum);
      vec3 shadowTint = vec3(0.010, 0.022, 0.028) * (0.55 + uDayFactor * 0.45);
      col += shadowTint * shadowW;
      col *= mix(vec3(1.0), vec3(1.06, 1.02, 0.91), highW * 0.58 * uDayFactor);

      // Clean vibrance boost so emerald meadows, sakura blossoms & azure sky sing without clipping
      float g = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(g), col, 1.18);

      // Gentle airy contrast curve
      col = max(col, vec3(0.0));
      col = mix(col, pow(col, vec3(1.02)) * 1.03, 0.25);

      // Subtle warm airy vignette (keeps frame bright like modern 3D animation)
      vec2 vc = vUv - 0.5;
      float vig = 1.0 - dot(vc, vc) * 0.16;
      col *= clamp(vig, 0.88, 1.0);

      gl_FragColor = vec4(col, base.a);
    }
  `,
};

export class PhotorealPostPipeline {
  public readonly supported: boolean;
  public readonly composer: EffectComposer;
  public gtaoPass: GTAOPass | null = null;
  public readonly bloomPass: UnrealBloomPass;
  public readonly godRaysPass: ShaderPass;
  public readonly outputPass: OutputPass;

  private tmpSunWorld = new THREE.Vector3();
  private tmpCamFwd = new THREE.Vector3();
  private tmpNdc = new THREE.Vector3();
  private curW = 1;
  private curH = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    deferGtao = false
  ) {
    this.supported = renderer.capabilities.isWebGL2;
    this.curW = Math.max(1, width);
    this.curH = Math.max(1, height);

    const rt = new THREE.WebGLRenderTarget(this.curW, this.curH, {
      type: this.supported ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });

    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));

    if (this.supported && !deferGtao) {
      this.ensureGtaoPass();
    }

    // Gentle stylized bloom so crystals, mushrooms & sunlit horizons glow softly without blowing out sky/sakura
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.curW, this.curH), 0.20, 0.45, 0.84);
    this.composer.addPass(this.bloomPass);

    this.godRaysPass = new ShaderPass(JUNGLE_GRADE_AND_RAYS_SHADER);
    this.composer.addPass(this.godRaysPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  private ensureGtaoPass(): void {
    if (!this.supported || this.gtaoPass) return;
    try {
      const gtao = new GTAOPass(this.scene, this.camera, this.curW, this.curH);
      gtao.output = GTAOPass.OUTPUT.Default;
      gtao.blendIntensity = 0.52;
      gtao.updateGtaoMaterial({
        radius: 0.55,
        distanceExponent: 1.45,
        thickness: 1.25,
        scale: 1.0,
        samples: 12,
        distanceFallOff: 0.85,
        screenSpaceRadius: false,
      });
      gtao.updatePdMaterial({
        lumaPhi: 10.0,
        depthPhi: 2.0,
        normalPhi: 3.0,
        radius: 5.0,
        radiusExponent: 1.2,
        rings: 2,
        samples: 8,
      });
      // Insert right after RenderPass (index 1) so AO runs before Bloom & Grade
      this.composer.insertPass(gtao, 1);
      this.gtaoPass = gtao;
    } catch (e) {
      console.warn('GTAOPass unavailable:', e);
    }
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.curW = w;
    this.curH = h;
    const dpr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    if (this.gtaoPass) {
      this.gtaoPass.setSize(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)));
    }
    this.bloomPass.setSize(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)));
  }

  public render(
    camera: THREE.PerspectiveCamera,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    dayFactor: number,
    sunsetFactor: number,
    weatherDamp: number,
    opts: {
      aoEnabled: boolean;
      bloomEnabled: boolean;
      godRaysEnabled: boolean;
      directFallback?: boolean;
      bypassComposer?: boolean;
    }
  ): void {
    // True direct hardware render in BOTH Eco+ and Eco modes (avoids HalfFloat HDR composer fillrate!)
    if (opts.bypassComposer || opts.directFallback) {
      this.renderer.render(this.scene, camera);
      return;
    }

    if (opts.aoEnabled && !this.gtaoPass) {
      this.ensureGtaoPass();
    }
    if (this.gtaoPass) this.gtaoPass.enabled = opts.aoEnabled;
    this.bloomPass.enabled = opts.bloomEnabled;
    this.godRaysPass.uniforms.uDayFactor.value = dayFactor;

    if (opts.godRaysEnabled && dayFactor > 0.08) {
      camera.getWorldDirection(this.tmpCamFwd);
      const facingSun = this.tmpCamFwd.dot(sunDir);
      this.tmpSunWorld.copy(camera.position).addScaledVector(sunDir, 600);
      this.tmpNdc.copy(this.tmpSunWorld).project(camera);
      const sx = this.tmpNdc.x * 0.5 + 0.5;
      const sy = this.tmpNdc.y * 0.5 + 0.5;
      const onScreenFade = Math.max(0, Math.min(1, (facingSun + 0.25) * 1.4));
      const goldenBoost = 1.0 + sunsetFactor * 0.85;
      this.godRaysPass.uniforms.uSunScreenPos.value.set(sx, sy);
      this.godRaysPass.uniforms.uSunColor.value.copy(sunColor);
      this.godRaysPass.uniforms.uIntensity.value = onScreenFade * dayFactor * goldenBoost * weatherDamp * 0.52;
    } else {
      this.godRaysPass.uniforms.uIntensity.value = 0.0;
    }

    this.composer.render();
  }

  public dispose(): void {
    this.gtaoPass?.dispose?.();
    this.bloomPass?.dispose?.();
    this.composer.dispose();
  }
}
