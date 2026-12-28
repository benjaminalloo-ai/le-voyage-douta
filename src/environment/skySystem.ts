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

export class SkySystem {
  public readonly dome: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly moonLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly colors: SkyColors;

  private uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uCloudCover: { value: number };
    uWindOffset: { value: THREE.Vector2 };
    uStarAlpha: { value: number };
    uRainbow: { value: number };
  };

  private windOffset = new THREE.Vector2();
  private pmrem: THREE.PMREMGenerator | null = null;
  private iblScene: THREE.Scene;
  private iblSkyMat: THREE.ShaderMaterial;
  private iblEnvRT: THREE.WebGLRenderTarget | null = null;
  private lastIblKey = '';

  constructor(scene: THREE.Scene, renderer?: THREE.WebGLRenderer) {
    this.colors = {
      zenith: new THREE.Color(0x3a82df),
      horizon: new THREE.Color(0xcce4ff),
      sunColor: new THREE.Color(0xfff1cc),
      fogColor: new THREE.Color(0xc4ddf4),
      sunDir: new THREE.Vector3(0.45, 0.72, -0.52).normalize(),
      dayFactor: 1,
      sunsetFactor: 0,
    };

    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.colors.sunDir.clone() },
      uZenithColor: { value: this.colors.zenith.clone() },
      uHorizonColor: { value: this.colors.horizon.clone() },
      uSunColor: { value: this.colors.sunColor.clone() },
      uCloudCover: { value: 0.42 },
      uWindOffset: { value: this.windOffset },
      uStarAlpha: { value: 0 },
      uRainbow: { value: 0 },
    };

    // Lightweight offscreen IBL scene baked via PMREMGenerator for true physically-based sky reflections!
    if (renderer) {
      this.pmrem = new THREE.PMREMGenerator(renderer);
      this.pmrem.compileEquirectangularShader();
    }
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
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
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
            col += uSunColor * pow(sd, 12.0) * 0.65;
            col += uSunColor * pow(sd, 96.0) * 2.8;
          } else {
            col = mix(uHorizonColor * 0.78, uGroundColor, clamp(-d.y * 2.4, 0.0, 1.0));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.iblScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), this.iblSkyMat));

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uCloudCover;
        uniform vec2 uWindOffset;
        uniform float uStarAlpha;
        uniform float uRainbow;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p = m * p * 2.04 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          float elev = max(d.y, 0.0);

          // Atmospheric zenith -> horizon gradient
          float hCurve = pow(1.0 - elev, 2.35);
          vec3 sky = mix(uZenithColor, uHorizonColor, hCurve);

          // Warm Mie scattering glow toward sun + HDR solar disc driving God Rays & UnrealBloom
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          sky += uSunColor * pow(sunDot, 6.5) * 0.40;
          sky += uSunColor * pow(sunDot, 160.0) * 2.25; // HDR solar disc peak

          // Crisp soft Moon opposite the sun
          float moonDot = max(dot(d, -normalize(uSunDir)), 0.0);
          float moonHalo = pow(moonDot, 14.0) * 0.14 * uStarAlpha;
          float moonDisc = smoothstep(0.9985, 0.9993, moonDot) * 1.15 * uStarAlpha;
          sky += vec3(0.75, 0.86, 1.0) * (moonHalo + moonDisc);

          // Twinkling procedural stars at night
          if (uStarAlpha > 0.01 && d.y > 0.02) {
            vec2 sp = floor(d.xz / (d.y + 0.18) * 180.0);
            float h = hash21(sp);
            if (h > 0.992) {
              float tw = 0.65 + 0.35 * sin(uTime * 2.4 + h * 180.0);
              sky += vec3(0.92, 0.95, 1.0) * tw * uStarAlpha * smoothstep(0.02, 0.25, d.y);
            }
          }

          // V14: Sculpted Pixar-style layered cumulus clouds with golden sunlit rims & soft lavender bellies!
          if (d.y > 0.025) {
            vec2 cloudUv = d.xz / (d.y + 0.24) * 1.45 + uWindOffset * 0.032;
            float n = fbm(cloudUv);
            float nBillow = fbm(cloudUv * 2.15 + vec2(3.1, 1.7));
            float puff = n * 0.78 + nBillow * 0.22;
            float thresh = mix(0.56, 0.28, clamp(uCloudCover, 0.0, 1.0));
            float cloud = smoothstep(thresh, thresh + 0.16, puff);
            cloud *= smoothstep(0.025, 0.18, d.y);

            if (cloud > 0.01) {
              float nSun = fbm(cloudUv + uSunDir.xz * 0.075);
              float lit = clamp((n - nSun) * 3.8 + 0.62, 0.18, 1.25);
              float rim = pow(max(dot(d, normalize(uSunDir)), 0.0), 4.0) * (1.0 - smoothstep(0.45, 0.92, puff));
              vec3 bellyCol = mix(uHorizonColor * 0.76, vec3(0.72, 0.74, 0.90), 0.35);
              vec3 topCol = mix(vec3(1.0, 0.99, 0.97), uSunColor, 0.44);
              vec3 cloudCol = mix(bellyCol, topCol, lit) + uSunColor * rim * 0.38;
              // Darken storm clouds under heavy rain
              cloudCol *= mix(1.0, 0.66, smoothstep(0.65, 1.0, uCloudCover));
              sky = mix(sky, cloudCol, cloud * 0.92);
            }
          }

          // Subtle magical rainbow arc opposite sun after rain!
          if (uRainbow > 0.01 && d.y > 0.0) {
            float antiSun = dot(d, -normalize(uSunDir));
            float ang = acos(clamp(antiSun, -1.0, 1.0));
            float band = smoothstep(0.68, 0.72, ang) * (1.0 - smoothstep(0.75, 0.79, ang));
            float t = clamp((ang - 0.68) / 0.11, 0.0, 1.0);
            vec3 rCol = 0.5 + 0.5 * cos(6.2831 * (t * 0.85 + vec3(0.0, 0.33, 0.67)));
            sky = mix(sky, sky + rCol * 0.35, band * uRainbow * smoothstep(0.0, 0.18, d.y));
          }

          // Subtle ground hemisphere fade below horizon
          if (d.y < 0.0) {
            sky = mix(uHorizonColor, uHorizonColor * 0.72, smoothstep(0.0, -0.35, d.y));
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(880, 32, 20), mat);
    this.dome.name = 'Sky_Dome';
    scene.add(this.dome);

    // Primary dynamic sun light tuned for soft PCFSoftShadowMap Pixar/BotW sculpting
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

    // Soft pastel blue moonlight active at night
    this.moonLight = new THREE.DirectionalLight(0x88b4f2, 0.0);
    scene.add(this.moonLight);

    // Strengthened cyan-sky / soft green-ochre HemisphereLight for simulated GI bounce (no black shadows!)
    this.hemiLight = new THREE.HemisphereLight(0x8ee2ff, 0x6b9444, 1.38);
    scene.add(this.hemiLight);
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, state: WorldState, scene: THREE.Scene, fogMult: number): void {
    this.dome.position.copy(playerPos);
    this.uniforms.uTime.value = elapsed;

    // Move drifting clouds smoothly along global wind vector
    this.windOffset.x += Math.cos(state.windAngle) * state.windStrength * dt * 1.15;
    this.windOffset.y += Math.sin(state.windAngle) * state.windStrength * dt * 1.15;

    // Compute Sun position with slightly lower raking elevation to sculpt PBR bevels & rock reliefs!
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

    // Base sky palette blended cleanly for time of day (Pixar / Zelda: BotW / Kena vibrancy!)
    const zNight = new THREE.Color(0x102247);
    const zDay = new THREE.Color(state.season === 'winter' ? 0x64a2e0 : 0x2f94ee);
    const zSunset = new THREE.Color(0x5c70b8);

    const hNight = new THREE.Color(0x1e355c);
    const hDay = new THREE.Color(state.season === 'winter' ? 0xddeefb : state.season === 'autumn' ? 0xf8dcb8 : 0xcbe9ff);
    const hSunset = new THREE.Color(0xffb474);

    const sDay = new THREE.Color(0xfff3d4);
    const sSunset = new THREE.Color(0xffa452);

    this.colors.zenith.copy(zNight).lerp(zDay, dayF).lerp(zSunset, sunsetF * 0.62);
    this.colors.horizon.copy(hNight).lerp(hDay, dayF).lerp(hSunset, sunsetF * 0.90);
    this.colors.sunColor.copy(sDay).lerp(sSunset, sunsetF);

    // Weather cloud cover & airy atmospheric mist density
    let cloudTarget = 0.34;
    let fogBase = 0.0023;
    if (state.weather === 'breeze') {
      cloudTarget = 0.56;
      fogBase = 0.0026;
    } else if (state.weather === 'fog') {
      cloudTarget = 0.72;
      fogBase = 0.0046;
      this.colors.zenith.lerp(this.colors.horizon, 0.58);
    } else if (state.weather === 'rain') {
      cloudTarget = 0.90;
      fogBase = 0.0034;
      const rainGray = new THREE.Color(0x749099).multiplyScalar(0.42 + dayF * 0.68);
      this.colors.zenith.lerp(rainGray, 0.58);
      this.colors.horizon.lerp(rainGray, 0.46);
    }

    this.uniforms.uCloudCover.value = lerp(this.uniforms.uCloudCover.value, cloudTarget, clamp(dt * 1.4, 0, 1));
    this.uniforms.uZenithColor.value.copy(this.colors.zenith);
    this.uniforms.uHorizonColor.value.copy(this.colors.horizon);
    this.uniforms.uSunColor.value.copy(this.colors.sunColor);
    this.uniforms.uStarAlpha.value = starAlpha * (1.0 - clamp((cloudTarget - 0.5) * 1.4, 0, 0.85));
    this.uniforms.uRainbow.value = state.rainbowStrength * dayF;

    // Position sun shadow camera smoothly centered on player!
    const snapX = Math.round(playerPos.x * 0.5) * 2.0;
    const snapZ = Math.round(playerPos.z * 0.5) * 2.0;
    this.sunLight.target.position.set(snapX, playerPos.y, snapZ);
    this.sunLight.position.set(
      snapX + sunDir.x * 92,
      playerPos.y + Math.max(12, sunDir.y * 92),
      snapZ + sunDir.z * 92
    );
    this.sunLight.color.copy(this.colors.sunColor);
    const weatherSunDim = state.weather === 'rain' ? 0.48 : state.weather === 'fog' ? 0.62 : 1.0;
    this.sunLight.intensity = dayF * 2.60 * weatherSunDim;

    // Soft cool pastel blue moonlight at night so forest silhouettes remain poetic & playable!
    this.moonLight.position.set(-sunDir.x * 80, Math.max(25, -sunDir.y * 80), -sunDir.z * 80);
    this.moonLight.intensity = starAlpha * 0.92;

    // Strengthened cyan-sky / soft green-ochre HemisphereLight simulating warm GI bounce!
    const groundTint = state.season === 'winter' ? 0x9ab8d4 : state.season === 'autumn' ? 0xa37c42 : 0x6b9444;
    this.hemiLight.color.copy(this.colors.zenith).lerp(new THREE.Color(0x9ce6ff), 0.52);
    this.hemiLight.groundColor.setHex(groundTint).lerp(new THREE.Color(0x2d435c), starAlpha * 0.62);
    this.hemiLight.intensity = lerp(0.62, 1.42, dayF) * (state.weather === 'rain' ? 0.90 : 1.0);
    this.iblSkyMat.uniforms.uGroundColor.value.copy(this.hemiLight.groundColor);

    // Re-bake live PMREMGenerator IBL whenever hour/season/weather changes noticeably!
    if (this.pmrem) {
      const iblKey = `${Math.round(state.timeOfDay * 1.5)}_${state.season}_${state.weather}`;
      if (iblKey !== this.lastIblKey) {
        this.lastIblKey = iblKey;
        const nextRT = this.pmrem.fromScene(this.iblScene, 0.032);
        if (this.iblEnvRT) this.iblEnvRT.dispose();
        this.iblEnvRT = nextRT;
        scene.environment = nextRT.texture;
      }
      scene.environmentIntensity = lerp(0.42, 0.90, dayF) * (state.weather === 'rain' ? 0.82 : 1.0);
    }

    // V14: Smooth biome-specific atmospheric grading (apricot desert, aqua coast, icy peaks, pastel lavender valley!)
    const curBiome = getBiome(playerPos.x, playerPos.z);
    if (!this.biomeFogTarget) {
      this.biomeFogTarget = new THREE.Color(0xc6e4fc);
      this.biomeFogSmooth = new THREE.Color(0xc6e4fc);
    }
    const pastelDayFog = new THREE.Color(state.season === 'winter' ? 0xdbeefd : 0xc4e0fc);
    const peachFog = new THREE.Color(0xffcfa0);
    if (curBiome === 'desert') {
      this.biomeFogTarget.setHex(0xffcfa2);
      // Warm golden desert sand + subtle cool lavender shadow bounce!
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

  private biomeFogTarget: THREE.Color | null = null;
  private biomeFogSmooth: THREE.Color = new THREE.Color(0xc6e4fc);
}
