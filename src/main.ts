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
import { RECIPE_MAP, RESOURCES, TRADE_MAP, type CraftRecipe } from './core/craftingData';
import { clamp, lerp } from './core/noise';
import { PhotorealPostPipeline } from './core/postPipeline';
import { TerrainSystem } from './world/terrainSystem';
import { SkySystem } from './environment/skySystem';
import { WaterSystem } from './water/waterSystem';
import { AtmosphereParticles } from './environment/particles';
import { WildlifeSystem } from './environment/wildlife';
import { WorldAssets, type HarvestNode } from './world/assetsAndProps';
import { BuildPlacementManager } from './world/buildPlacement';
import { PlayerController } from './player/playerController';
import { SoundEngine } from './gameplay/audio';
import { ExplorationSystem } from './gameplay/exploration';
import { CraftingSystem } from './gameplay/craftingSystem';
import { GameHUD } from './ui/hud';
import { CraftUI } from './ui/craftUi';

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
  const defaultQuality: QualityId = prefs.quality ?? (weakHardware ? 'eco' : isMobile ? 'balanced' : 'ultra');
  const defPreset = QUALITY_PRESETS[defaultQuality];

  const state: WorldState = {
    timeOfDay: 9.6, // crisp raking morning sunlight carving bevels & reliefs!
    autoTime: true,
    timeSpeed: 24 / 720,
    season: 'spring',
    seasonBlend: 0.45,
    autoSeason: false,
    weather: 'clear',
    quality: defaultQuality,
    cameraPreset: 'balanced',
    dofEnabled: defPreset.dofEnabled,
    dofStrength: 1.0,
    aoEnabled: defPreset.aoEnabled,
    godRaysEnabled: defPreset.godRaysEnabled,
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
  renderer.toneMappingExposure = 1.05;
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
  const postPipeline = new PhotorealPostPipeline(renderer, scene, camera, initVp.w, initVp.h);

  let dprScale = 1.0;
  let lastResizeW = initVp.w;
  let lastResizeH = initVp.h;

  const syncRendererSize = (forcePostResize = false) => {
    const { w, h } = getViewportSize();
    const preset = QUALITY_PRESETS[state.quality];
    const targetDpr = clamp(
      Math.min(window.devicePixelRatio || 1, preset.dprCap) * (state.autoResolution ? dprScale : 1.0),
      0.75,
      preset.dprCap
    );
    const changed = w !== lastResizeW || h !== lastResizeH || Math.abs(renderer.getPixelRatio() - targetDpr) > 0.04;
    if (changed || forcePostResize) {
      lastResizeW = w;
      lastResizeH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(targetDpr);
      renderer.setSize(w, h, false);
      postPipeline.resize(w, h);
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
    state.aoEnabled = preset.aoEnabled;
    state.godRaysEnabled = preset.godRaysEnabled;
    syncRendererSize(true);
    savePrefs(state);
  };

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
      // Ignore if unsupported
    }
  };

  // Build world systems
  const terrain = new TerrainSystem();
  scene.add(terrain.group);

  const sky = new SkySystem(scene, renderer);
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
  const crafting = new CraftingSystem();

  const placement = new BuildPlacementManager((key) => assets.getModelParts(key), assets.colliders);
  scene.add(placement.group);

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
  let currentHarvestNode: HarvestNode | null = null;

  const performHarvest = () => {
    if (!currentHarvestNode || placement.activeRecipe) return;
    const node = currentHarvestNode;
    node.cooldownUntil = elapsed + (node.resource === 'crystal' ? 75 : 42);
    const res = crafting.registerHarvest(node.resource, node.baseQty);
    const def = RESOURCES[res.resource];
    sound.playHarvest(node.resource === 'wood' ? 'wood' : node.resource === 'stone' ? 'stone' : node.resource === 'crystal' ? 'crystal' : 'plant');
    assets.burst(new THREE.Vector3(node.x, node.y, node.z), def.color, node.resource === 'crystal' ? 24 : 14);
    if (res.leveledUp) {
      sound.playLevelUp();
      hud.showToast(
        'Métier monté !',
        `${TRADE_MAP[res.trade].name} Niveau ${res.newLevel}`,
        `+${res.qty} ${def.name} · Nouveaux bonus débloqués`,
        3.4
      );
    } else {
      hud.showToast(
        TRADE_MAP[res.trade].name,
        `+${res.qty} ${def.name}`,
        `Stock : ${crafting.getResourceCount(res.resource)}`,
        1.8
      );
    }
    if (craftUi.isOpen()) craftUi.render();
    currentHarvestNode = null;
    assets.setHighlightedNode(null, elapsed);
    hud.setHarvestTarget(null);
  };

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
    onToggleAo: () => {
      state.aoEnabled = !state.aoEnabled;
    },
    onToggleGodRays: () => {
      state.godRaysEnabled = !state.godRaysEnabled;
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
      if (state.photoMode) {
        craftUi.close();
        placement.cancelPlacement();
      }
    },
    onInteract: () => {
      const p = exploration.activePoi;
      if (p) {
        exploration.discover(p);
        sound.playDiscoverChime();
        hud.showDiscovery(p);
      }
    },
    onHarvest: () => performHarvest(),
    onToggleCraft: () => {
      sound.unlock();
      craftUi.toggle();
    },
    onTeleport: (poi: PointOfInterest) => {
      player.teleport(poi.x, poi.z);
      if (exploration.discover(poi)) sound.playDiscoverChime();
      hud.showDiscovery(poi);
    },
  });

  const craftUi = new CraftUI(uiRoot, crafting, {
    onSelectSpecialty: (t) => {
      crafting.setActiveSpecialty(t);
      sound.playDiscoverChime();
      hud.showToast('Spécialité active', TRADE_MAP[t].name, TRADE_MAP[t].bonusDesc, 2.6);
    },
    onCraftImmediate: (recipe: CraftRecipe) => {
      const check = crafting.canCraft(recipe);
      if (!check.ok) return;
      const lvl = crafting.spendAndAward(recipe);
      sound.playBuild();
      assets.burst(player.position, TRADE_MAP[recipe.trade].color, 16);
      if (lvl.leveledUp) {
        sound.playLevelUp();
        hud.showToast('Métier monté !', `${TRADE_MAP[recipe.trade].name} Niveau ${lvl.newLevel}`, recipe.name, 3.2);
      } else {
        hud.showToast('Fabriqué', recipe.name, recipe.kind === 'elixir' ? 'Vitesse +45 % pendant 60 s !' : 'Ajouté à votre sac', 2.4);
      }
    },
    onStartPlace: (recipe: CraftRecipe) => {
      sound.unlock();
      placement.startPlacement(recipe, player.yaw);
    },
    onRotatePlace: (deltaRad: number) => placement.rotateGhost(deltaRad),
    onConfirmPlace: () => {
      const recipe = placement.activeRecipe;
      if (!recipe || !placement.canPlace) return;
      if (!crafting.canCraft(recipe).ok) {
        placement.cancelPlacement();
        return;
      }
      const pos = placement.ghostPos.clone();
      const rotY = placement.ghostRotY;
      const rec = crafting.addPlacedBuilding(recipe.id, pos.x, pos.z, rotY);
      placement.instantiate(rec, recipe);
      const lvl = crafting.spendAndAward(recipe);
      placement.cancelPlacement();
      sound.playBuild();
      assets.burst(pos, '#f4c668', 28);
      if (lvl.leveledUp) {
        sound.playLevelUp();
        hud.showToast('Construction & Niveau !', `${TRADE_MAP[recipe.trade].name} Nv.${lvl.newLevel}`, `${recipe.name} ajoutée à votre village`, 3.6);
      } else {
        hud.showToast('Construit !', recipe.name, 'Sauvegardé automatiquement dans votre monde', 3.0);
      }
      craftUi.render();
    },
    onCancelPlace: () => placement.cancelPlacement(),
    onTeleportBuilding: (b) => {
      player.teleport(b.x + 5.5, b.z + 5.5);
    },
    onDemolishBuilding: (b) => {
      placement.remove(b.uid);
      crafting.removeBuilding(b.uid);
      sound.playHarvest('wood');
      hud.showToast('Retiré', 'Matériaux remboursés', '100 % des ressources rendues au sac', 2.2);
    },
  });

  // Desktop quick shortcuts: E/F to harvest, B for Atelier, Escape to close/cancel
  window.addEventListener('keydown', (e) => {
    if ((e.code === 'KeyE' || e.code === 'KeyF') && !e.repeat) {
      if (placement.activeRecipe) {
        placement.rotateGhost(Math.PI / 4);
      } else {
        performHarvest();
      }
    }
    if (e.code === 'KeyB' && !e.repeat) {
      sound.unlock();
      craftUi.toggle();
    }
    if (e.code === 'Escape') {
      placement.cancelPlacement();
      craftUi.close();
    }
  });

  applyQuality(state.quality);

  const onViewportResize = () => syncRendererSize(true);
  window.addEventListener('resize', onViewportResize);
  window.addEventListener('orientationchange', () => setTimeout(onViewportResize, 120));
  window.visualViewport?.addEventListener('resize', onViewportResize);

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

  // Load all 39 Blender GLBs & populate 1 km² forest, lakes, cliffs, crystals & ruins!
  await assets.loadAndPopulate(QUALITY_PRESETS[state.quality], (pct, label) => {
    hud.setProgress(pct, label);
  });

  // Restore saved player-built objects & houses into the world!
  placement.spawnSaved(crafting.buildings);

  // Link animated concentric water ripples under blooming lotus lilies!
  water.addLilyRipples(assets.lilyPositions);

  // Verification helper for automated visual inspection
  (window as unknown as Record<string, unknown>).__OUTA__ = {
    state,
    crafting,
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
    openCraft: (tab?: 'recipes' | 'trades' | 'village') => {
      if (tab === undefined && craftUi.isOpen()) craftUi.close();
      else craftUi.open(tab);
    },
    harvest: () => performHarvest(),
    placeTestBuilding: (recipeId: string, x: number, z: number, rotY = 0) => {
      const r = craftUi && crafting;
      if (!r) return false;
      const rec = crafting.addPlacedBuilding(recipeId, x, z, rotY);
      const def = (window as unknown as { __RECIPES__?: Record<string, CraftRecipe> }).__RECIPES__?.[recipeId];
      if (def) placement.instantiate(rec, def);
      return rec;
    },
    spawnDemoVillage: () => {
      const items: [string, number, number, number][] = [
        ['build_cabin', -11, 38, -2.85],
        ['build_lantern', -4.8, 34, 0],
        ['build_workbench', -11.5, 31, -2.5],
        ['build_well', 3.5, 35.5, 0],
        ['build_villa', 15.5, 42.5, 2.75],
      ];
      for (const [id, bx, bz, ry] of items) {
        const def = RECIPE_MAP[id];
        if (!def) continue;
        const rec = crafting.addPlacedBuilding(id, bx, bz, ry);
        placement.instantiate(rec, def);
      }
      craftUi.render();
      return crafting.buildings.length;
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
    setQuality: (q: QualityId) => {
      applyQuality(q);
      hud.syncDrawerUi();
    },
    setAo: (on: boolean) => {
      state.aoEnabled = on;
      hud.syncDrawerUi();
    },
    setGodRays: (on: boolean) => {
      state.godRaysEnabled = on;
      hud.syncDrawerUi();
    },
    getStats: () => ({
      composerSupported: postPipeline.supported,
      gtaoSupported: Boolean(postPipeline.gtaoPass),
      aoEnabled: state.aoEnabled,
      godRaysEnabled: state.godRaysEnabled,
      hasIbl: Boolean(scene.environment),
      quality: state.quality,
      shadowMapSize: sky.sunLight.shadow.mapSize.x,
      exposure: renderer.toneMappingExposure,
      cameraPreset: player.cameraPreset,
      camDist: player.camDist,
      dpr: renderer.getPixelRatio(),
      nodes: assets.harvestNodes.length,
      buildings: crafting.buildings.length,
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

    // Update crafting timers & elixir sprint speed buff
    crafting.update(dt);
    player.speedMult = crafting.speedBoostTimer > 0 ? 1.45 : 1.0;

    // Update all world systems
    sky.update(dt, elapsed, player.position, state, scene, preset.fogDensityMult);
    player.update(dt, elapsed, sky.colors.dayFactor, state.snowAmount);
    terrain.update(player.position, preset.viewDistance, state);
    const inWater = Math.min(1, player.waterDepth * 0.85);
    water.update(dt, elapsed, sky.colors, state, (scene.fog as THREE.FogExp2).density, player.position, inWater);
    assets.update(dt, elapsed, player.position, state, preset, sky.colors.dayFactor);
    placement.update(elapsed, player.position, player.camYaw, sky.colors.dayFactor);
    particles.update(dt, elapsed, player.position, state, sky.colors.dayFactor);
    wildlife.update(elapsed, state, sky.colors.dayFactor);
    sound.update(dt, player.position, state, sky.colors.dayFactor);

    // Detect closest harvestable node within reach
    if (!placement.activeRecipe && !state.photoMode) {
      currentHarvestNode = assets.findNearestHarvestNode(player.position.x, player.position.z, elapsed, 5.4);
      assets.setHighlightedNode(currentHarvestNode, elapsed);
    } else {
      currentHarvestNode = null;
      assets.setHighlightedNode(null, elapsed);
    }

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
      if (currentHarvestNode) {
        const rd = RESOURCES[currentHarvestNode.resource];
        hud.setHarvestTarget(rd.shortName, rd.color);
      } else {
        hud.setHarvestTarget(null);
      }
      craftUi.updatePlacementBar(placement.activeRecipe?.name ?? null, placement.canPlace);
      craftUi.updateBuffPill(crafting.speedBoostTimer);
      hudTick = 0;
    }

    const weatherDamp = state.weather === 'rain' ? 0.35 : state.weather === 'fog' ? 0.6 : 1.0;
    postPipeline.render(camera, sky.colors.sunDir, sky.colors.sunColor, sky.colors.dayFactor, sky.colors.sunsetFactor, weatherDamp, {
      aoEnabled: state.aoEnabled && preset.aoEnabled,
      bloomEnabled: preset.bloomEnabled,
      godRaysEnabled: state.godRaysEnabled && preset.godRaysEnabled,
      directFallback: state.quality === 'eco',
    });
  };

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error(err);
  const label = document.getElementById('progress-label');
  if (label) label.textContent = `Erreur : ${err?.message || err}`;
});
