import * as THREE from 'three';

/**
 * Lightweight single-pass Depth-of-Field (subtle distance blur) tailored for Android WebGL2.
 * Keeps Outa & nearby scenery razor-sharp while applying a gentle atmospheric 9-tap Poisson-disc blur
 * strictly to far background mountains, ridges, and horizon. Automatically falls back if unsupported.
 */
export class DistanceBlurPass {
  public readonly supported: boolean;
  private rt: THREE.WebGLRenderTarget | null = null;
  private quadScene: THREE.Scene;
  private quadCamera: THREE.OrthographicCamera;
  private mat: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, width: number, height: number) {
    const gl = renderer.getContext();
    const isWebGL2 = renderer.capabilities.isWebGL2;
    this.supported = isWebGL2 || Boolean(gl.getExtension('WEBGL_depth_texture'));

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.mat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / Math.max(1, width), 1 / Math.max(1, height)) },
        uNear: { value: 0.2 },
        uFar: { value: 1100.0 },
        uFocusDist: { value: 9.2 },
        uStrength: { value: 1.0 },
        uExposure: { value: renderer.toneMappingExposure },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uTexelSize;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocusDist;
        uniform float uStrength;
        uniform float uExposure;
        varying vec2 vUv;

        float linearDepth(float d) {
          float zNdc = d * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / max(0.0001, (uFar + uNear - zNdc * (uFar - uNear)));
        }

        // Standard ACES Filmic curve matching Three.js ACESFilmicToneMapping
        vec3 acesToneMap(vec3 color) {
          color *= uExposure;
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((color * (a * color + b)) / (color * (c * color + d) + e), 0.0, 1.0);
        }

        vec3 linearToSRGB(vec3 c) {
          return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
        }

        void main() {
          vec3 centerCol = texture2D(tColor, vUv).rgb;
          float rawD = texture2D(tDepth, vUv).r;
          float dist = linearDepth(rawD);

          // Subtle cinematic far blur: razor-sharp around Outa & mid-foreground, soft over distant valley/peaks!
          float farStart = uFocusDist + 32.0;
          float farEnd   = uFocusDist + 235.0;
          float coc = smoothstep(farStart, farEnd, dist);
          // Sky dome receives a delicate dreamy softness (never excessive)
          if (rawD >= 0.9995) coc = 0.38;
          coc *= clamp(uStrength, 0.0, 1.5);

          vec3 col = centerCol;
          if (coc > 0.025) {
            float radius = coc * 3.1; // subtle natural blur radius in texels (never muddy!)
            vec2 taps[8];
            taps[0] = vec2(-0.70, -0.70);
            taps[1] = vec2( 0.70, -0.70);
            taps[2] = vec2(-0.70,  0.70);
            taps[3] = vec2( 0.70,  0.70);
            taps[4] = vec2( 1.00,  0.00);
            taps[5] = vec2(-1.00,  0.00);
            taps[6] = vec2( 0.00,  1.00);
            taps[7] = vec2( 0.00, -1.00);

            vec3 sum = centerCol * 1.4;
            float wSum = 1.4;
            for (int i = 0; i < 8; i++) {
              vec2 suv = clamp(vUv + taps[i] * uTexelSize * radius, 0.0, 1.0);
              float sRaw = texture2D(tDepth, suv).r;
              float sDist = linearDepth(sRaw);
              // Depth-aware weight prevents sharp foreground character/trees from bleeding halos onto blurred horizon
              float w = sRaw >= 0.9995 ? 0.85 : smoothstep(farStart - 10.0, farStart + 36.0, sDist);
              sum += texture2D(tColor, suv).rgb * w;
              wSum += w;
            }
            col = sum / wSum;
          }

          col = acesToneMap(col);
          col = linearToSRGB(col);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quadScene.add(quad);

    if (this.supported) {
      this.createTarget(width, height);
    }
  }

  private createTarget(width: number, height: number): void {
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    if (this.rt) {
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
    }
    const depthTex = new THREE.DepthTexture(w, h);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = this.renderer.capabilities.isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType;

    this.rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: this.renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
      depthTexture: depthTex,
      stencilBuffer: false,
    });
    this.mat.uniforms.tColor.value = this.rt.texture;
    this.mat.uniforms.tDepth.value = depthTex;
    this.mat.uniforms.uTexelSize.value.set(1 / w, 1 / h);
  }

  public resize(width: number, height: number): void {
    if (!this.supported) return;
    this.createTarget(width, height);
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    focusDist: number,
    enabled: boolean,
    strength: number
  ): void {
    if (!enabled || !this.supported || !this.rt || strength <= 0.01) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    // Temporarily render linear un-tonemapped scene into RT, then apply depth blur + ACES + sRGB once!
    const prevTone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    this.mat.uniforms.uNear.value = camera.near;
    this.mat.uniforms.uFar.value = camera.far;
    this.mat.uniforms.uFocusDist.value = Math.max(0.5, focusDist);
    this.mat.uniforms.uStrength.value = strength;
    this.mat.uniforms.uExposure.value = this.renderer.toneMappingExposure;

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
    this.renderer.toneMapping = prevTone;
  }

  public dispose(): void {
    this.rt?.depthTexture?.dispose();
    this.rt?.dispose();
  }
}
