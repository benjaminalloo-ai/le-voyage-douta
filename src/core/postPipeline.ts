import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GOD_RAYS_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.72) },
    uSunColor: { value: new THREE.Color(0xffe6b0) },
    uIntensity: { value: 0.0 },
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
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      if (uIntensity > 0.005) {
        vec2 delta = (uSunScreenPos - vUv) * (0.88 / 12.0);
        vec2 suv = vUv;
        float decay = 1.0;
        float accum = 0.0;
        for (int i = 0; i < 12; i++) {
          suv += delta;
          vec2 clamped = clamp(suv, 0.0, 1.0);
          vec3 s = texture2D(tDiffuse, clamped).rgb;
          float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
          // Strictly harvest bright sky/horizon peaks so sun shafts never fog up dark forest interiors!
          float bright = smoothstep(0.88, 2.2, lum);
          accum += bright * decay;
          decay *= 0.90;
        }
        float sunDist = length((vUv - uSunScreenPos) * vec2(1.45, 1.0));
        float radialMask = smoothstep(1.15, 0.05, sunDist);
        col += uSunColor * (accum / 12.0) * uIntensity * radialMask;
      }

      // Subtle cinematic micro-vignette framing depth naturally
      vec2 vc = vUv - 0.5;
      float vig = 1.0 - dot(vc, vc) * 0.24;
      col *= clamp(vig, 0.84, 1.0);

      gl_FragColor = vec4(col, base.a);
    }
  `,
};

/**
 * Photorealistic EffectComposer pipeline:
 * RenderPass -> GTAOPass (subtle contact shadows) -> UnrealBloomPass (0.9 / 0.18 / 0.4) -> GodRaysPass -> OutputPass (ACES + sRGB).
 */
export class PhotorealPostPipeline {
  public readonly supported: boolean;
  public readonly composer: EffectComposer;
  public readonly gtaoPass: GTAOPass | null = null;
  public readonly bloomPass: UnrealBloomPass;
  public readonly godRaysPass: ShaderPass;
  public readonly outputPass: OutputPass;

  private tmpSunWorld = new THREE.Vector3();
  private tmpCamFwd = new THREE.Vector3();
  private tmpNdc = new THREE.Vector3();

  constructor(
    private renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ) {
    this.supported = renderer.capabilities.isWebGL2;

    const rt = new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
      type: this.supported ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });

    this.composer = new EffectComposer(renderer, rt);
    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    if (this.supported) {
      try {
        const gtao = new GTAOPass(scene, camera, width, height);
        gtao.output = GTAOPass.OUTPUT.Default;
        gtao.blendIntensity = 0.44;
        gtao.updateGtaoMaterial({
          radius: 0.48,
          distanceExponent: 1.45,
          thickness: 1.15,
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
        this.composer.addPass(gtao);
        this.gtaoPass = gtao;
      } catch (e) {
        console.warn('GTAOPass unavailable, continuing without AO:', e);
      }
    }

    // Requested subtle cinematic UnrealBloomPass (threshold: 0.9, strength: 0.18, radius: 0.4)
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.max(1, width), Math.max(1, height)), 0.18, 0.4, 0.9);
    this.composer.addPass(this.bloomPass);

    // Lightweight screen-space volumetric God Rays / solar halo pass
    this.godRaysPass = new ShaderPass(GOD_RAYS_SHADER);
    this.composer.addPass(this.godRaysPass);

    // OutputPass applies ACESFilmicToneMapping + SRGBColorSpace ONCE cleanly
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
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
    opts: { aoEnabled: boolean; bloomEnabled: boolean; godRaysEnabled: boolean; directFallback?: boolean }
  ): void {
    if (opts.directFallback) {
      this.composer.render();
      return;
    }

    if (this.gtaoPass) {
      this.gtaoPass.enabled = opts.aoEnabled;
    }
    this.bloomPass.enabled = opts.bloomEnabled;

    // Project distant solar disc to screen UV for radial volumetric shafts
    if (opts.godRaysEnabled && dayFactor > 0.08) {
      camera.getWorldDirection(this.tmpCamFwd);
      const facingSun = this.tmpCamFwd.dot(sunDir);
      this.tmpSunWorld.copy(camera.position).addScaledVector(sunDir, 600);
      this.tmpNdc.copy(this.tmpSunWorld).project(camera);
      const sx = this.tmpNdc.x * 0.5 + 0.5;
      const sy = this.tmpNdc.y * 0.5 + 0.5;
      const onScreenFade = Math.max(0, Math.min(1, (facingSun + 0.15) * 1.4));
      const goldenBoost = 1.0 + sunsetFactor * 0.85;
      this.godRaysPass.uniforms.uSunScreenPos.value.set(sx, sy);
      this.godRaysPass.uniforms.uSunColor.value.copy(sunColor);
      this.godRaysPass.uniforms.uIntensity.value = onScreenFade * dayFactor * goldenBoost * weatherDamp * 0.44;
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
