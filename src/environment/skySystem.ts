import * as THREE from 'three';
import { clamp, lerp } from '../core/noise';
import type { WorldState } from '../core/types';
import { getBiome } from '../world/terrainMath';

export interface SkyColors {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  sunDir: THREE.Vector3;
  dayFactor: number;
  sunsetFactor: number;
}

/**
 * V18 Equirectangular HDRI Sky System (Poly Haven CC0 Puresky HDRIs):
 * - Blends real photographed day, golden sunset, and moonlit starry night HDRI skies seamlessly
 * - High-segment SphereGeometry(880, 64, 48) eliminates all low-poly / triangular artifacts
 * - Dynamically tints for overcast rain/fog, updates PMREMGenerator IBL, and matches FogExp2
 */
export class SkySystem {
  public readonly dome: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly moonLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly colors: SkyColors;

  private uniforms: {
    uDayTex: { value: THREE.Texture | null };
    uSunsetTex: { value: THREE.Texture | null };
    uNightTex: { value: THREE.Texture | null };
    uHasTex: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uDayFactor: { value: number };
    uSunsetFactor: { value: number };
    uRainDamp: { value: number };
    uFogMix: { value: number };
    uSkyYaw: { value: number };
    uRainbow: { value: number };
  };

  private pmrem: THREE.PMREMGenerator | null = null;
  private iblScene: THREE.Scene;
  private iblSkyMat: THREE.ShaderMaterial;
  private iblEnvRT: THREE.WebGLRenderTarget | null = null;
  private lastIblKey = '';
  private skyYaw = 0.0;
  private rainSmooth = 0.0;
  private fogSmooth = 0.0;
  private biomeFogTarget: THREE.Color | null = null;
  private biomeFogSmooth = new THREE.Color(0xc6e4fc);

  constructor(scene: THREE.Scene, renderer?: THREE.WebGLRenderer) {
    this.colors = {
      zenith: new THREE.Color(0x3288e6),
      horizon: new THREE.Color(0xcce6ff),
      sunColor: new THREE.Color(0xfff1cc),
      fogColor: new THREE.Color(0xc4ddf4),
      sunDir: new THREE.Vector3(0.45, 0.72, -0.52).normalize(),
      dayFactor: 1,
      sunsetFactor: 0,
    };

    this.uniforms = {
      uDayTex: { value: null },
      uSunsetTex: { value: null },
      uNightTex: { value: null },
      uHasTex: { value: 0 },
      uSunDir: { value: this.colors.sunDir.clone() },
      uZenithColor: { value: this.colors.zenith.clone() },
      uHorizonColor: { value: this.colors.horizon.clone() },
      uSunColor: { value: this.colors.sunColor.clone() },
      uDayFactor: { value: 1.0 },
      uSunsetFactor: { value: 0.0 },
      uRainDamp: { value: 0.0 },
      uFogMix: { value: 0.0 },
      uSkyYaw: { value: 0.0 },
      uRainbow: { value: 0.0 },
    };

    // Load compact CC0 Poly Haven equirectangular HDRI sky textures asynchronously (164 KB total!)
    const loader = new THREE.TextureLoader();
    let loadedCount = 0;
    const setupTex = (tex: THREE.Texture) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      loadedCount++;
      if (loadedCount >= 3) {
        this.uniforms.uHasTex.value = 1;
        this.lastIblKey = ''; // trigger fresh IBL bake
      }
    };
    loader.load('./hdri/sky_day.jpg', (t) => {
      this.uniforms.uDayTex.value = t;
      setupTex(t);
    });
    loader.load('./hdri/sky_sunset.jpg', (t) => {
      this.uniforms.uSunsetTex.value = t;
      setupTex(t);
    });
    loader.load('./hdri/sky_night.jpg', (t) => {
      this.uniforms.uNightTex.value = t;
      setupTex(t);
    });

    if (renderer) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.pmrem.compileEquirectangularShader();
    }

    const skyVert = /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

    // Offscreen smooth IBL sphere baked into PMREMGenerator
    this.iblScene = new THREE.Scene();
    this.iblSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uSunDir: this.uniforms.uSunDir,
        uZenithColor: this.uniforms.uZenithColor,
        uHorizonColor: this.uniforms.uHorizonColor,
        uSunColor: this.uniforms.uSunColor,
        uGroundColor: { value: new THREE.Color(0x415c31) },
      },
      vertexShader: skyVert,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uGroundColor;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col;
          if (d.y >= 0.0) {
            col = mix(uHorizonColor, uZenithColor, pow(d.y, 0.72));
            float sd = max(dot(d, normalize(uSunDir)), 0.0);
            col += uSunColor * pow(sd, 12.0) * 0.55;
            col += uSunColor * pow(sd, 96.0) * 2.2;
          } else {
            col = mix(uHorizonColor * 0.78, uGroundColor, clamp(-d.y * 2.4, 0.0, 1.0));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.iblScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), this.iblSkyMat));

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: skyVert,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayTex;
        uniform sampler2D uSunsetTex;
        uniform sampler2D uNightTex;
        uniform float uHasTex;
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uDayFactor;
        uniform float uSunsetFactor;
        uniform float uRainDamp;
        uniform float uFogMix;
        uniform float uSkyYaw;
        uniform float uRainbow;
        varying vec3 vDir;

        const float INV_2PI = 0.15915494;
        const float INV_PI  = 0.31830989;

        vec2 dirToEquirectUv(vec3 d, float yaw) {
          float phi = atan(d.z, d.x) + yaw;
          float u = fract(phi * INV_2PI + 0.5);
          float v = clamp(0.5 + asin(clamp(d.y, -0.9999, 0.9999)) * INV_PI, 0.002, 0.998);
          return vec2(u, v);
        }

        void main() {
          vec3 d = normalize(vDir);
          float elev = max(d.y, 0.0);

          vec3 sky;
          if (uHasTex > 0.5) {
            vec2 uv = dirToEquirectUv(d, uSkyYaw);
            vec3 cDay = texture2D(uDayTex, uv).rgb;
            vec3 cSun = texture2D(uSunsetTex, uv).rgb;
            vec3 cNight = texture2D(uNightTex, uv).rgb * vec3(0.46, 0.56, 0.78);

            // Clean vibrant painterly lift matching stylized PBR world lighting
            cDay = mix(cDay, cDay * vec3(0.96, 1.04, 1.12), 0.38);
            cSun = mix(cSun, cSun * vec3(1.18, 0.95, 0.80), 0.42);

            sky = mix(cNight, cDay, uDayFactor);
            sky = mix(sky, cSun, uSunsetFactor * 0.78);
          } else {
            float hCurve = pow(1.0 - elev, 2.2);
            sky = mix(uZenithColor, uHorizonColor, hCurve);
          }

          // Smooth overcast/fog atmosphere blending
          vec3 stormTint = mix(vec3(0.32, 0.38, 0.46), vec3(0.72, 0.78, 0.84), uDayFactor);
          sky = mix(sky, stormTint, uRainDamp * 0.68);
          sky = mix(sky, uHorizonColor, uFogMix * 0.62);

          // Crisp subtle sun glow & rim aligned with dynamic DirectionalLight
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          sky += uSunColor * pow(sunDot, 10.0) * 0.24 * uDayFactor * (1.0 - uRainDamp * 0.75);
          sky += uSunColor * pow(sunDot, 180.0) * 1.15 * uDayFactor * (1.0 - uRainDamp * 0.85);

          // Soft rainbow arc after rain
          if (uRainbow > 0.01 && d.y > 0.0) {
            float antiSun = dot(d, -normalize(uSunDir));
            float ang = acos(clamp(antiSun, -1.0, 1.0));
            float band = smoothstep(0.68, 0.72, ang) * (1.0 - smoothstep(0.75, 0.79, ang));
            float t = clamp((ang - 0.68) / 0.11, 0.0, 1.0);
            vec3 rCol = 0.5 + 0.5 * cos(6.2831 * (t * 0.85 + vec3(0.0, 0.33, 0.67)));
            sky += rCol * 0.28 * band * uRainbow * smoothstep(0.0, 0.16, d.y);
          }

          // Seamless horizon melt below y = 0 (avoids hard line below terrain edge)
          if (d.y < 0.02) {
            float lowFade = smoothstep(0.02, -0.22, d.y);
            sky = mix(sky, mix(uHorizonColor, uHorizonColor * 0.76, lowFade * 0.65), lowFade * 0.82);
          }

          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    // High-segment dome (64×48) eliminates all low-poly seam / triangle artifacts!
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(880, 64, 48), mat);
    this.dome.name = 'Sky_HDRI_Dome';
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.sunLight = new THREE.DirectionalLight(0xfff3d4, 2.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 210;
    const sc = 48;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.shadow.radius = 3.2;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight(0x88b4f2, 0.0);
    scene.add(this.moonLight);

    this.hemiLight = new THREE.HemisphereLight(0x8ee2ff, 0x6b9444, 1.38);
    scene.add(this.hemiLight);
  }

  public update(dt: number, _elapsed: number, playerPos: THREE.Vector3, state: WorldState, scene: THREE.Scene, fogMult: number): void {
    this.dome.position.copy(playerPos);
    // Very slow atmospheric cloud drift (HDRI sky gently rotates)
    this.skyYaw = (this.skyYaw + dt * 0.004 * (0.6 + state.windStrength * 0.4)) % (Math.PI * 2);
    this.uniforms.uSkyYaw.value = this.skyYaw;

    const hourAng = ((state.timeOfDay - 6.0) / 24.0) * Math.PI * 2.0;
    const sunElev = Math.sin(hourAng) * 0.82;
    const sunHoriz = Math.cos(hourAng) * 0.96;
    const sunDir = new THREE.Vector3(sunHoriz, sunElev, -0.58).normalize();
    this.colors.sunDir.copy(sunDir);
    this.uniforms.uSunDir.value.copy(sunDir);

    const dayF = clamp((sunElev + 0.14) / 0.42, 0, 1);
    const sunsetF = Math.exp(-Math.pow((sunElev - 0.07) / 0.20, 2)) * clamp(sunElev + 0.25, 0, 1);
    const starAlpha = clamp((-sunElev + 0.02) / 0.28, 0, 1);
    this.colors.dayFactor = dayF;
    this.colors.sunsetFactor = sunsetF;

    const zNight = new THREE.Color(0x102247);
    const zDay = new THREE.Color(state.season === 'winter' ? 0x64a2e0 : 0x2f94ee);
    const zSunset = new THREE.Color(0x5c70b8);

    const hNight = new THREE.Color(0x1d345c);
    const hDay = new THREE.Color(state.season === 'winter' ? 0xddeefb : state.season === 'autumn' ? 0xf8dcb8 : 0xcbe9ff);
    const hSunset = new THREE.Color(0xffb474);

    const sDay = new THREE.Color(0xfff3d4);
    const sSunset = new THREE.Color(0xffa452);

    this.colors.zenith.copy(zNight).lerp(zDay, dayF).lerp(zSunset, sunsetF * 0.62);
    this.colors.horizon.copy(hNight).lerp(hDay, dayF).lerp(hSunset, sunsetF * 0.90);
    this.colors.sunColor.copy(sDay).lerp(sSunset, sunsetF);

    let fogBase = 0.0022;
    let rainTarget = 0.0;
    let fogMixTarget = 0.0;
    if (state.weather === 'breeze') {
      fogBase = 0.0024;
    } else if (state.weather === 'fog') {
      fogBase = 0.0044;
      fogMixTarget = 0.85;
      this.colors.zenith.lerp(this.colors.horizon, 0.58);
    } else if (state.weather === 'rain') {
      fogBase = 0.0033;
      rainTarget = 1.0;
      const rainGray = new THREE.Color(0x749099).multiplyScalar(0.42 + dayF * 0.68);
      this.colors.zenith.lerp(rainGray, 0.58);
      this.colors.horizon.lerp(rainGray, 0.46);
    }

    this.rainSmooth = lerp(this.rainSmooth, rainTarget, clamp(dt * 0.65, 0, 1));
    this.fogSmooth = lerp(this.fogSmooth, fogMixTarget, clamp(dt * 0.65, 0, 1));

    this.uniforms.uZenithColor.value.copy(this.colors.zenith);
    this.uniforms.uHorizonColor.value.copy(this.colors.horizon);
    this.uniforms.uSunColor.value.copy(this.colors.sunColor);
    this.uniforms.uDayFactor.value = dayF;
    this.uniforms.uSunsetFactor.value = sunsetF;
    this.uniforms.uRainDamp.value = this.rainSmooth;
    this.uniforms.uFogMix.value = this.fogSmooth;
    this.uniforms.uRainbow.value = state.rainbowStrength * dayF;

    const snapX = Math.round(playerPos.x * 0.5) * 2.0;
    const snapZ = Math.round(playerPos.z * 0.5) * 2.0;
    this.sunLight.target.position.set(snapX, playerPos.y, snapZ);
    this.sunLight.position.set(
      snapX + sunDir.x * 92,
      playerPos.y + Math.max(12, sunDir.y * 92),
      snapZ + sunDir.z * 92
    );
    this.sunLight.color.copy(this.colors.sunColor);
    const weatherSunDim = 1.0 - this.rainSmooth * 0.52 - this.fogSmooth * 0.34;
    this.sunLight.intensity = dayF * 2.60 * weatherSunDim;

    this.moonLight.position.set(-sunDir.x * 80, Math.max(25, -sunDir.y * 80), -sunDir.z * 80);
    this.moonLight.intensity = starAlpha * 0.92;

    const groundTint = state.season === 'winter' ? 0x9ab8d4 : state.season === 'autumn' ? 0xa37c42 : 0x6b9444;
    this.hemiLight.color.copy(this.colors.zenith).lerp(new THREE.Color(0x9ce6ff), 0.52);
    this.hemiLight.groundColor.setHex(groundTint).lerp(new THREE.Color(0x2d435c), starAlpha * 0.62);
    this.hemiLight.intensity = lerp(0.62, 1.42, dayF) * (1.0 - this.rainSmooth * 0.12);
    this.iblSkyMat.uniforms.uGroundColor.value.copy(this.hemiLight.groundColor);

    if (this.pmrem) {
      const iblKey = `${Math.round(state.timeOfDay * 1.5)}_${state.season}_${state.weather}`;
      if (iblKey !== this.lastIblKey) {
        this.lastIblKey = iblKey;
        const nextRT = this.pmrem.fromScene(this.iblScene, 0.032);
        if (this.iblEnvRT) this.iblEnvRT.dispose();
        this.iblEnvRT = nextRT;
        scene.environment = nextRT.texture;
      }
      scene.environmentIntensity = lerp(0.42, 0.90, dayF) * (1.0 - this.rainSmooth * 0.18);
    }

    const curBiome = getBiome(playerPos.x, playerPos.z);
    if (!this.biomeFogTarget) {
      this.biomeFogTarget = new THREE.Color(0xc6e4fc);
      this.biomeFogSmooth = new THREE.Color(0xc6e4fc);
    }
    const pastelDayFog = new THREE.Color(state.season === 'winter' ? 0xdbeefd : 0xc4e0fc);
    const peachFog = new THREE.Color(0xffcfa0);
    if (curBiome === 'desert') {
      this.biomeFogTarget.setHex(0xffcfa2);
      this.hemiLight.groundColor.lerp(new THREE.Color(0xa6869e), 0.36 * dayF);
      this.sunLight.color.lerp(new THREE.Color(0xffd288), 0.25 * dayF);
      fogBase *= 1.12;
    } else if (curBiome === 'beach' || curBiome === 'ocean') {
      this.biomeFogTarget.setHex(0xc0ebfb);
      this.hemiLight.groundColor.lerp(new THREE.Color(0xc8b482), 0.30 * dayF);
    } else if (curBiome === 'snow_mountain') {
      this.biomeFogTarget.setHex(0xd4eaf8);
      this.hemiLight.groundColor.lerp(new THREE.Color(0x9ab8d8), 0.42 * dayF);
    } else {
      this.biomeFogTarget.copy(pastelDayFog);
    }
    this.biomeFogSmooth.lerp(this.biomeFogTarget, clamp(dt * 1.6, 0, 1));
    this.colors.fogColor
      .copy(this.colors.horizon)
      .lerp(this.biomeFogSmooth, dayF * (1.0 - sunsetF) * 0.56)
      .lerp(peachFog, sunsetF * 0.58);
    if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(this.colors.fogColor.getHex(), fogBase * fogMult);
    } else {
      scene.fog.color.copy(this.colors.fogColor);
      scene.fog.density = lerp(scene.fog.density, fogBase * fogMult, clamp(dt * 1.5, 0, 1));
    }
  }
}
