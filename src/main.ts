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
import { clamp, lerp } from './core/noise';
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
const PREFS_KEY = 'le-voyage-douta-mobile-prefs-v1';

interface SavedPrefs {
  touchSensitivity?: number;
  invertY?: boolean;
  autoCameraFollow?: boolean;
  leftHanded?: boolean;
  hapticsEnabled?: boolean;
  autoResolution?: boolean;
  quality?: QualityId;
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? (JSON.parse(raw) as SavedPrefs) : {};
  } catch {
    return {};
  }
}

function savePrefs(state: WorldState): void {
  try {
    const data: SavedPrefs = {
      touchSensitivity: state.touchSensitivity,
      invertY: state.invertY,
      autoCameraFollow: state.autoCameraFollow,
      leftHanded: state.leftHanded,
      hapticsEnabled: state.hapticsEnabled,
      autoResolution: state.autoResolution,
      quality: state.quality,
    };
    localStorage.setItem(PREFS_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

async function bootstrap() {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 960;
  const prefs = loadPrefs();
  const weakHardware = isMobile && (navigator.hardwareConcurrency || 8) <= 4;

  const state: WorldState = {
    timeOfDay: 10.6,
    autoTime: true,
    timeSpeed: 24 / 720,
    season: 'spring',
    seasonBlend: 0.45,
    autoSeason: false,
    weather: 'clear',
    quality: prefs.quality ?? (weakHardware ? 'eco' : 'balanced'),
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
    touchSensitivity: prefs.touchSensitivity ?? 1.0,
    invertY: prefs.invertY ?? false,
    autoCameraFollow: prefs.autoCameraFollow ?? true,
    leftHanded: prefs.leftHanded ?? false,
    hapticsEnabled: prefs.hapticsEnabled ?? true,
    autoResolution: prefs.autoResolution ?? true,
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

  const getViewportSize = () => {
    const vv = window.visualViewport;
    return {
      w: Math.max(1, Math.round(vv ? vv.width : window.innerWidth)),
      h: Math.max(1, Math.round(vv ? vv.height : window.innerHeight)),
    };
  };

  const initVp = getViewportSize();
  const camera = new THREE.PerspectiveCamera(58, initVp.w / initVp.h, 0.2, 1100);
  const dofPass = new DistanceBlurPass(renderer, initVp.w, initVp.h);

  // Adaptive resolution scale (smoothly protects mobile phones/tablets from overheating & stutter)
  let dprScale = 1.0;
  let lastResizeW = initVp.w;
  let lastResizeH = initVp.h;

  const syncRendererSize = (forceDofResize = false) => {
    const { w, h } = getViewportSize();
    const preset = QUALITY_PRESETS[state.quality];
    const targetDpr = clamp(
      Math.min(window.devicePixelRatio || 1, preset.dprCap) * (state.autoResolution ? dprScale : 1.0),
      0.75,
      preset.dprCap
    );
    const changed = w !== lastResizeW || h !== lastResizeH || Math.abs(renderer.getPixelRatio() - targetDpr) > 0.04;
    if (changed || forceDofResize) {
      lastResizeW = w;
      lastResizeH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(targetDpr);
      renderer.setSize(w, h, false);
      dofPass.resize(w, h);
    }
  };

  const applyQuality = (q: QualityId) => {
    state.quality = q;
    const preset = QUALITY_PRESETS[q];
    dprScale = 1.0;
    renderer.shadowMap.enabled = preset.shadowsEnabled;
    sky.sunLight.castShadow = preset.shadowsEnabled;
    if (sky.sunLight.shadow.mapSize.x !== preset.shadowMapSize) {
      sky.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      sky.sunLight.shadow.map?.dispose();
      sky.sunLight.shadow.map = null;
    }
    state.dofEnabled = preset.dofEnabled;
    syncRendererSize(true);
    savePrefs(state);
  };

  // Screen Wake Lock keeps phone/tablet screen awake during calm walks
  let wakeLockSentinel: { release: () => Promise<void> } | null = null;
  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock && document.visibilityState === 'visible') {
        wakeLockSentinel = await nav.wakeLock.request('screen');
      }
    } catch {
      // Ignore if battery saver / unsupported browser blocks wakeLock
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
  player.autoCameraFollow = state.autoCameraFollow;
  scene.add(player.rig.root);

  let elapsed = 0;
  let paused = false;

  const hud = new GameHUD(uiRoot, state, player, exploration, {
    onEnter: () => {
      sound.unlock();
      requestWakeLock();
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
    onTouchSettingsChange: () => {
      savePrefs(state);
      syncRendererSize(false);
    },
    onCamInput: () => {
      player.markManualCamInput(elapsed);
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

  const onViewportResize = () => syncRendererSize(true);
  window.addEventListener('resize', onViewportResize);
  window.addEventListener('orientationchange', () => setTimeout(onViewportResize, 120));
  window.visualViewport?.addEventListener('resize', onViewportResize);

  // Save mobile battery & thermals when tab/app goes to background!
  let prev = performance.now();
  document.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState !== 'visible';
    paused = hidden;
    sound.setPaused(hidden);
    if (!hidden) {
      prev = performance.now();
      requestWakeLock();
      syncRendererSize(true);
    } else if (wakeLockSentinel) {
      wakeLockSentinel.release().catch(() => {});
      wakeLockSentinel = null;
    }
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
    setLeftHanded: (on: boolean) => {
      state.leftHanded = on;
      hud.syncDrawerUi();
    },
    openDrawer: (open: boolean) => {
      document.getElementById('drawer')?.classList.toggle('open', open);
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
      dpr: renderer.getPixelRatio(),
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
    }),
  };

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  let fpsSmooth = 60;
  let hudTick = 0;
  let perfTick = 0;

  const animate = (now: number) => {
    requestAnimationFrame(animate);
    if (paused) return;

    const dt = Math.min((now - prev) * 0.001, 0.05);
    prev = now;
    elapsed += dt;
    if (dt > 0.0001) fpsSmooth = lerp(fpsSmooth, 1 / dt, 0.08);

    const preset = QUALITY_PRESETS[state.quality];

    // Gentle adaptive resolution scaling every 2.5s when enabled on mobile/tablet
    perfTick += dt;
    if (state.autoResolution && perfTick >= 2.5 && elapsed > 4.0) {
      perfTick = 0;
      if (fpsSmooth < 29 && dprScale > 0.72) {
        dprScale = Math.max(0.72, dprScale - 0.12);
        syncRendererSize(false);
      } else if (fpsSmooth > 52 && dprScale < 1.0) {
        dprScale = Math.min(1.0, dprScale + 0.08);
        syncRendererSize(false);
      }
    }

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
