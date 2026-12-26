import * as THREE from 'three';
import { clamp, lerp } from '../core/noise';
import type { WorldState } from '../core/types';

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

  constructor(scene: THREE.Scene) {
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

          // Warm Mie scattering glow toward sun
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          sky += uSunColor * pow(sunDot, 7.0) * 0.34;
          sky += uSunColor * pow(sunDot, 160.0) * 1.45; // Crisp solar disc

          // Crisp soft Moon opposite the sun
          float moonDot = max(dot(d, -normalize(uSunDir)), 0.0);
          float moonHalo = pow(moonDot, 14.0) * 0.14 * uStarAlpha;
          float moonDisc = smoothstep(0.9985, 0.9993, moonDot) * 0.95 * uStarAlpha;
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

          // Interactive layered drifting stylized clouds!
          if (d.y > 0.03) {
            vec2 cloudUv = d.xz / (d.y + 0.22) * 1.6 + uWindOffset * 0.035;
            float n = fbm(cloudUv);
            float thresh = mix(0.58, 0.30, clamp(uCloudCover, 0.0, 1.0));
            float cloud = smoothstep(thresh, thresh + 0.24, n);
            cloud *= smoothstep(0.03, 0.20, d.y);

            // Cloud self-shading lit warmly by sun
            float nSun = fbm(cloudUv + uSunDir.xz * 0.08);
            float lit = clamp((n - nSun) * 3.0 + 0.65, 0.25, 1.15);
            vec3 cloudCol = mix(uHorizonColor * 0.82, mix(vec3(0.98, 0.98, 1.0), uSunColor, 0.38), lit);
            // Darken storm clouds under heavy rain
            cloudCol *= mix(1.0, 0.68, smoothstep(0.65, 1.0, uCloudCover));
            sky = mix(sky, cloudCol, cloud * 0.88);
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

    // Primary dynamic sun light (ONLY light casting real-time mobile shadows!)
    this.sunLight = new THREE.DirectionalLight(0xfff1cc, 2.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const sc = 56;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Soft blue moonlight active at night
    this.moonLight = new THREE.DirectionalLight(0x7ca7e8, 0.0);
    scene.add(this.moonLight);

    // Sky/ground hemisphere ambient bounce light
    this.hemiLight = new THREE.HemisphereLight(0x8ac4ff, 0x4b6e35, 1.15);
    scene.add(this.hemiLight);
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, state: WorldState, scene: THREE.Scene, fogMult: number): void {
    this.dome.position.copy(playerPos);
    this.uniforms.uTime.value = elapsed;

    // Move drifting clouds smoothly along global wind vector
    this.windOffset.x += Math.cos(state.windAngle) * state.windStrength * dt * 1.15;
    this.windOffset.y += Math.sin(state.windAngle) * state.windStrength * dt * 1.15;

    // Compute Sun position from 0..24 hour cycle (6h=sunrise, 12h=zenith, 18h=sunset, 0h=midnight)
    const hourAng = ((state.timeOfDay - 6.0) / 24.0) * Math.PI * 2.0;
    const sunElev = Math.sin(hourAng);
    const sunHoriz = Math.cos(hourAng);
    const sunDir = new THREE.Vector3(sunHoriz * 0.85, sunElev, -0.52).normalize();
    this.colors.sunDir.copy(sunDir);
    this.uniforms.uSunDir.value.copy(sunDir);

    const dayF = clamp((sunElev + 0.14) / 0.42, 0, 1);
    const sunsetF = Math.exp(-Math.pow((sunElev - 0.06) / 0.19, 2)) * clamp(sunElev + 0.25, 0, 1);
    const starAlpha = clamp((-sunElev + 0.02) / 0.28, 0, 1);
    this.colors.dayFactor = dayF;
    this.colors.sunsetFactor = sunsetF;

    // Base sky palette blended cleanly for time of day
    const zNight = new THREE.Color(0x0b1730);
    const zDay = new THREE.Color(state.season === 'winter' ? 0x5c8dc4 : 0x2f7be0);
    const zSunset = new THREE.Color(0x4b589c);

    const hNight = new THREE.Color(0x182b4a);
    const hDay = new THREE.Color(state.season === 'winter' ? 0xd8e6f4 : state.season === 'autumn' ? 0xf2dfc8 : 0xcde6ff);
    const hSunset = new THREE.Color(0xf6a26e);

    const sDay = new THREE.Color(0xfff3d4);
    const sSunset = new THREE.Color(0xff9b52);

    this.colors.zenith.copy(zNight).lerp(zDay, dayF).lerp(zSunset, sunsetF * 0.65);
    this.colors.horizon.copy(hNight).lerp(hDay, dayF).lerp(hSunset, sunsetF * 0.88);
    this.colors.sunColor.copy(sDay).lerp(sSunset, sunsetF);

    // Weather cloud cover & atmosphere damping
    let cloudTarget = 0.36;
    let fogBase = 0.00145;
    if (state.weather === 'breeze') {
      cloudTarget = 0.56;
      fogBase = 0.0016;
    } else if (state.weather === 'fog') {
      cloudTarget = 0.72;
      fogBase = 0.0046;
      this.colors.zenith.lerp(this.colors.horizon, 0.58);
    } else if (state.weather === 'rain') {
      cloudTarget = 0.90;
      fogBase = 0.0032;
      const rainGray = new THREE.Color(0x6e8094).multiplyScalar(0.35 + dayF * 0.7);
      this.colors.zenith.lerp(rainGray, 0.62);
      this.colors.horizon.lerp(rainGray, 0.50);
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
      snapX + sunDir.x * 95,
      playerPos.y + Math.max(12, sunDir.y * 95),
      snapZ + sunDir.z * 95
    );
    this.sunLight.color.copy(this.colors.sunColor);
    const weatherSunDim = state.weather === 'rain' ? 0.42 : state.weather === 'fog' ? 0.55 : 1.0;
    this.sunLight.intensity = dayF * 2.65 * weatherSunDim;

    // Soft cool blue moonlight at night so forest silhouettes remain poetic & playable!
    this.moonLight.position.set(-sunDir.x * 80, Math.max(25, -sunDir.y * 80), -sunDir.z * 80);
    this.moonLight.intensity = starAlpha * 0.85;

    // Hemisphere ambient fill adapts cleanly to time of day & season!
    const groundTint = state.season === 'winter' ? 0x8ea4b8 : state.season === 'autumn' ? 0x705633 : 0x4c7036;
    this.hemiLight.color.copy(this.colors.zenith).lerp(new THREE.Color(0xffffff), 0.35);
    this.hemiLight.groundColor.setHex(groundTint).lerp(new THREE.Color(0x1f2f42), starAlpha * 0.65);
    this.hemiLight.intensity = lerp(0.55, 1.32, dayF) * (state.weather === 'rain' ? 0.82 : 1.0);

    // Atmospheric distance fog blends horizon seamlessly
    this.colors.fogColor.copy(this.colors.horizon);
    if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(this.colors.fogColor.getHex(), fogBase * fogMult);
    } else {
      scene.fog.color.copy(this.colors.fogColor);
      scene.fog.density = lerp(scene.fog.density, fogBase * fogMult, clamp(dt * 1.5, 0, 1));
    }
  }
}
