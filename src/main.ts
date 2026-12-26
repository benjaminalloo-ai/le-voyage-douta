import * as THREE from 'three';
import './ui/styles.css';
import { QUALITY_PRESETS, type PointOfInterest, type QualityId, type SeasonId, type WorldState } from './core/types';
import { clamp, lerp } from './core/noise';
import { TerrainSystem } from './world/terrainSystem';
import { SkySystem } from './environment/skySystem';
import { WaterSystem } from './water/waterSystem';
import { AtmosphereParticles } from './environment/particles';
import { WorldAssets } from './world/assetsAndProps';
import { PlayerController } from './player/playerController';
import { SoundEngine } from './gameplay/audio';
import { ExplorationSystem } from './gameplay/exploration';
import { GameHUD } from './ui/hud';

const SEASON_ORDER: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

async function bootstrap() {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const state: WorldState = {
    timeOfDay: 10.6,
    autoTime: true,
    timeSpeed: 24 / 720, // 1 full day = 12 real minutes
    season: 'spring',
    seasonBlend: 0.45, // lush fresh sunlit green at start
    autoSeason: false,
    weather: 'clear',
    quality: 'balanced',
    windStrength: 0.55,
    windAngle: 0.42,
    snowAmount: 0,
    wetness: 0,
    rainbowStrength: 0,
    photoMode: false,
    showFps: false,
    muted: false,
  };

  // Detect rough mobile capability for sensible default quality
  const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 900;
  if (isMobile) state.quality = 'balanced';

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 1100);

  const applyQuality = (q: QualityId) => {
    state.quality = q;
    const preset = QUALITY_PRESETS[q];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dprCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = preset.shadowsEnabled;
    sky.sunLight.castShadow = preset.shadowsEnabled;
    if (sky.sunLight.shadow.mapSize.x !== preset.shadowMapSize) {
      sky.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      sky.sunLight.shadow.map?.dispose();
      sky.sunLight.shadow.map = null;
    }
  };

  // Build world systems
  const terrain = new TerrainSystem();
  scene.add(terrain.group);

  const sky = new SkySystem(scene);
  const water = new WaterSystem(terrain.heightTexture);
  scene.add(water.group);

  const particles = new AtmosphereParticles();
  scene.add(particles.group);

  const assets = new WorldAssets();
  scene.add(assets.group);

  const sound = new SoundEngine();
  const exploration = new ExplorationSystem();
  const player = new PlayerController(camera, assets.colliders, (surf) => sound.playFootstep(surf));
  scene.add(player.rig.root);

  const hud = new GameHUD(uiRoot, state, player, exploration, {
    onEnter: () => {
      sound.unlock();
      // Attempt gentle fullscreen landscape lock on Android Chrome
      if (isMobile && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
        const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
        orient?.lock?.('landscape').catch(() => {});
      }
    },
    onQualityChange: (q) => applyQuality(q),
    onSeasonSelect: (s) => {
      state.autoSeason = false;
      state.season = s;
      state.seasonBlend = SEASON_ORDER.indexOf(s);
    },
    onWeatherSelect: (w) => {
      const wasRain = state.weather === 'rain';
      state.weather = w;
      if (wasRain && w !== 'rain') state.rainbowStrength = 1.0;
    },
    onTimeChange: (h) => {
      state.autoTime = false;
      state.timeOfDay = ((h % 24) + 24) % 24;
    },
    onToggleAutoTime: () => {
      state.autoTime = !state.autoTime;
    },
    onToggleAutoSeason: () => {
      state.autoSeason = !state.autoSeason;
    },
    onToggleMute: () => {
      state.muted = !state.muted;
    },
    onTogglePhoto: () => {
      state.photoMode = !state.photoMode;
    },
    onInteract: () => {
      const p = exploration.activePoi;
      if (p) {
        exploration.discover(p);
        sound.playDiscoverChime();
        hud.showDiscovery(p);
      }
    },
    onTeleport: (poi: PointOfInterest) => {
      player.teleport(poi.x, poi.z);
      if (exploration.discover(poi)) sound.playDiscoverChime();
      hud.showDiscovery(poi);
    },
  });

  applyQuality(state.quality);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    const preset = QUALITY_PRESETS[state.quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dprCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Handle WebGL context loss gracefully on mobile memory pressure
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Load all 13 Blender GLBs & populate 1 km² forest!
  await assets.loadAndPopulate(QUALITY_PRESETS[state.quality], (pct, label) => {
    hud.setProgress(pct, label);
  });

  // Expose lightweight helper for automated visual verification across biomes/seasons/angles
  (window as unknown as Record<string, unknown>).__OUTA__ = {
    state,
    teleport: (x: number, z: number, yaw = Math.PI, pitch = 0.22, dist = 10) => {
      player.camYaw = yaw;
      player.camPitch = pitch;
      player.camDist = dist;
      player.teleport(x, z);
    },
    setSeason: (s: SeasonId) => {
      state.autoSeason = false;
      state.season = s;
      state.seasonBlend = SEASON_ORDER.indexOf(s);
      state.snowAmount = s === 'winter' ? 0.95 : 0.0;
    },
    setTime: (h: number) => {
      state.autoTime = false;
      state.timeOfDay = h;
    },
    setWeather: (w: WorldState['weather']) => {
      state.weather = w;
      if (w === 'rain') state.wetness = 0.65;
    },
    enter: () => {
      document.getElementById('loading-screen')?.classList.add('hidden');
    },
    setRainbow: (v: number) => {
      state.rainbowStrength = v;
    },
  };

  // Register lightweight PWA service worker when served cleanly over http/https
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  let prev = performance.now();
  let elapsed = 0;
  let fpsSmooth = 60;
  let hudTick = 0;

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    const dt = Math.min((now - prev) * 0.001, 0.05);
    prev = now;
    elapsed += dt;
    if (dt > 0.0001) fpsSmooth = lerp(fpsSmooth, 1 / dt, 0.08);

    const preset = QUALITY_PRESETS[state.quality];

    // Advance day/night cycle
    if (state.autoTime && !state.photoMode) {
      state.timeOfDay = (state.timeOfDay + state.timeSpeed * dt) % 24;
    }

    // Advance seasons smoothly (or glide smoothly toward selected season)
    if (state.autoSeason && !state.photoMode) {
      state.seasonBlend = (state.seasonBlend + dt * 0.012) % 4;
      state.season = SEASON_ORDER[Math.round(state.seasonBlend) % 4];
    } else {
      const targetIdx = SEASON_ORDER.indexOf(state.season);
      let diff = targetIdx - state.seasonBlend;
      if (diff > 2) diff -= 4;
      if (diff < -2) diff += 4;
      state.seasonBlend = ((state.seasonBlend + diff * Math.min(1, dt * 1.4)) % 4 + 4) % 4;
    }

    // Derived environmental states (smooth snow, wetness, wind, rainbow)
    const wantSnow = state.season === 'winter' ? 0.95 : 0.0;
    state.snowAmount = lerp(state.snowAmount, wantSnow, Math.min(1, dt * 0.9));
    const wantWet = state.weather === 'rain' && state.season !== 'winter' ? 0.85 : 0.0;
    state.wetness = lerp(state.wetness, wantWet, Math.min(1, dt * 0.45));
    const wantWind = state.weather === 'breeze' ? 1.15 : state.weather === 'rain' ? 1.35 : state.weather === 'fog' ? 0.25 : 0.55;
    state.windStrength = lerp(state.windStrength, wantWind, Math.min(1, dt * 0.8));
    if (state.weather !== 'rain') state.rainbowStrength = Math.max(0, state.rainbowStrength - dt * 0.025);

    // Update all world systems
    sky.update(dt, elapsed, player.position, state, scene, preset.fogDensityMult);
    player.update(dt, elapsed, sky.colors.dayFactor, state.snowAmount);
    terrain.update(player.position, preset.viewDistance, state);
    water.update(dt, elapsed, sky.colors, state, (scene.fog as THREE.FogExp2).density);
    assets.update(elapsed, player.position, state, preset);
    particles.update(dt, elapsed, player.position, state, sky.colors.dayFactor);
    sound.update(dt, player.position, state, sky.colors.dayFactor);

    // Check POI discoveries
    const { newlyDiscovered } = exploration.update(player.position.x, player.position.z);
    if (newlyDiscovered) {
      sound.playDiscoverChime();
      hud.showDiscovery(newlyDiscovered);
    }

    // Throttle HUD DOM updates slightly for silky Android frame pacing
    hudTick += dt;
    if (hudTick >= 0.06) {
      hud.update(hudTick, fpsSmooth);
      hudTick = 0;
    }

    renderer.render(scene, camera);
  };

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error(err);
  const label = document.getElementById('progress-label');
  if (label) label.textContent = `Erreur : ${err?.message || err}`;
});
