import * as THREE from 'three';
import './ui/styles.css';
import {
  QUALITY_PRESETS,
  type CameraPresetId,
  type PointOfInterest,
  type QualityId,
  type SeasonId,
  type WorldState,
} from './core/types';
import { lerp } from './core/noise';
import { DistanceBlurPass } from './core/dofPostPass';
import { TerrainSystem } from './world/terrainSystem';
import { SkySystem } from './environment/skySystem';
import { WaterSystem } from './water/waterSystem';
import { AtmosphereParticles } from './environment/particles';
import { WildlifeSystem } from './environment/wildlife';
import { WorldAssets } from './world/assetsAndProps';
import { PlayerController } from './player/playerController';
import { SoundEngine } from './gameplay/audio';
import { ExplorationSystem } from './gameplay/exploration';
import { GameHUD } from './ui/hud';

const SEASON_ORDER: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

async function bootstrap() {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 900;

  const state: WorldState = {
    timeOfDay: 10.6,
    autoTime: true,
    timeSpeed: 24 / 720,
    season: 'spring',
    seasonBlend: 0.45,
    autoSeason: false,
    weather: 'clear',
    quality: 'balanced',
    cameraPreset: 'balanced',
    dofEnabled: true,
    dofStrength: 1.0,
    windStrength: 0.55,
    windAngle: 0.42,
    snowAmount: 0,
    wetness: 0,
    rainbowStrength: 0,
    photoMode: false,
    showFps: false,
    muted: false,
  };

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
  const dofPass = new DistanceBlurPass(renderer, window.innerWidth, window.innerHeight);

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
    state.dofEnabled = preset.dofEnabled;
    dofPass.resize(window.innerWidth, window.innerHeight);
  };

  // Build world systems
  const terrain = new TerrainSystem();
  scene.add(terrain.group);

  const sky = new SkySystem(scene);
  const water = new WaterSystem(terrain.heightTexture);
  scene.add(water.group);

  const particles = new AtmosphereParticles();
  scene.add(particles.group);

  const wildlife = new WildlifeSystem();
  scene.add(wildlife.group);

  const assets = new WorldAssets();
  scene.add(assets.group);

  const sound = new SoundEngine();
  const exploration = new ExplorationSystem();
  const player = new PlayerController(
    camera,
    assets.colliders,
    (surf) => sound.playFootstep(surf),
    (preset) => {
      state.cameraPreset = preset;
      hud.syncDrawerUi();
    }
  );
  scene.add(player.rig.root);

  const hud = new GameHUD(uiRoot, state, player, exploration, {
    onEnter: () => {
      sound.unlock();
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
    onCameraPresetSelect: (p: CameraPresetId) => {
      state.cameraPreset = p;
      player.setCameraPreset(p);
    },
    onToggleDof: () => {
      state.dofEnabled = !state.dofEnabled;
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
    dofPass.resize(window.innerWidth, window.innerHeight);
  });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Load all 30 Blender GLBs & populate 1 km² forest, plains, lakes, cliffs & ruins!
  await assets.loadAndPopulate(QUALITY_PRESETS[state.quality], (pct, label) => {
    hud.setProgress(pct, label);
  });

  // Link animated concentric water ripples under blooming lotus lilies!
  water.addLilyRipples(assets.lilyPositions);

  // Verification helper for automated visual inspection
  (window as unknown as Record<string, unknown>).__OUTA__ = {
    state,
    teleport: (x: number, z: number, yaw = Math.PI, pitch = 0.22, dist = 10) => {
      player.camYaw = yaw;
      player.camPitch = pitch;
      player.setZoomDist(dist);
      player.teleport(x, z);
    },
    setCameraPreset: (p: CameraPresetId) => {
      state.cameraPreset = p;
      player.setCameraPreset(p, true);
      hud.syncDrawerUi();
    },
    setZoom: (d: number) => {
      player.setZoomDist(d);
      hud.syncDrawerUi();
    },
    setDof: (on: boolean, strength = 1.0) => {
      state.dofEnabled = on;
      state.dofStrength = strength;
      hud.syncDrawerUi();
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
    getStats: () => ({
      dofSupported: dofPass.supported,
      dofEnabled: state.dofEnabled,
      cameraPreset: player.cameraPreset,
      camDist: player.camDist,
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
    }),
  };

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

    if (state.autoTime && !state.photoMode) {
      state.timeOfDay = (state.timeOfDay + state.timeSpeed * dt) % 24;
    }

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

    const wantSnow = state.season === 'winter' ? 0.95 : 0.0;
    state.snowAmount = lerp(state.snowAmount, wantSnow, Math.min(1, dt * 0.9));
    const wantWet = state.weather === 'rain' && state.season !== 'winter' ? 0.85 : 0.0;
    state.wetness = lerp(state.wetness, wantWet, Math.min(1, dt * 0.45));
    const wantWind =
      state.weather === 'breeze' ? 1.15 : state.weather === 'rain' ? 1.35 : state.weather === 'fog' ? 0.25 : 0.55;
    state.windStrength = lerp(state.windStrength, wantWind, Math.min(1, dt * 0.8));
    if (state.weather !== 'rain') state.rainbowStrength = Math.max(0, state.rainbowStrength - dt * 0.025);

    // Update all world systems
    sky.update(dt, elapsed, player.position, state, scene, preset.fogDensityMult);
    player.update(dt, elapsed, sky.colors.dayFactor, state.snowAmount);
    terrain.update(player.position, preset.viewDistance, state);
    const inWater = Math.min(1, player.waterDepth * 0.85);
    water.update(dt, elapsed, sky.colors, state, (scene.fog as THREE.FogExp2).density, player.position, inWater);
    assets.update(dt, elapsed, player.position, state, preset, sky.colors.dayFactor);
    particles.update(dt, elapsed, player.position, state, sky.colors.dayFactor);
    wildlife.update(elapsed, state, sky.colors.dayFactor);
    sound.update(dt, player.position, state, sky.colors.dayFactor);

    // Check POI & Herbarium discoveries
    const { newlyDiscovered, newlySpecies } = exploration.update(
      player.position.x,
      player.position.z,
      state,
      sky.colors.dayFactor
    );
    if (newlyDiscovered) {
      sound.playDiscoverChime();
      hud.showDiscovery(newlyDiscovered);
    } else if (newlySpecies) {
      sound.playDiscoverChime();
      hud.showSpeciesDiscovery(newlySpecies);
    }

    hudTick += dt;
    if (hudTick >= 0.06) {
      hud.update(hudTick, fpsSmooth);
      hudTick = 0;
    }

    // Render via subtle distance blur (Depth-of-Field) pass when enabled
    const useDof = state.dofEnabled && preset.dofEnabled && player.cameraPreset !== 'first_person';
    dofPass.render(scene, camera, Math.max(2.0, player.camDist), useDof, state.dofStrength);
  };

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error(err);
  const label = document.getElementById('progress-label');
  if (label) label.textContent = `Erreur : ${err?.message || err}`;
});
