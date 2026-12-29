import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import './ui/styles.css';
import {
  QUALITY_PRESETS,
  type CameraPresetId,
  type PointOfInterest,
  type QualityId,
  type SeasonId,
  type WorldState,
} from './core/types';
import { RECIPE_MAP, RESOURCES, TOOL_MAP, TRADE_MAP, type CraftRecipe, type ToolDef } from './core/craftingData';
import { clamp, lerp } from './core/noise';
import { PhotorealPostPipeline } from './core/postPipeline';
import { isToonOutlinesEnabled, setToonOutlinesEnabled, updateToonOutlineUniforms } from './core/toonOutline';
import { TerrainSystem } from './world/terrainSystem';
import { SkySystem } from './environment/skySystem';
import { SunbeamSystem } from './environment/sunbeams';
import { WaterSystem } from './water/waterSystem';
import { AtmosphereParticles } from './environment/particles';
import { WildlifeSystem } from './environment/wildlife';
import { WorldAssets, type HarvestNode } from './world/assetsAndProps';
import { StylizedGrassSystem } from './world/stylizedGrass';
import { BuildPlacementManager } from './world/buildPlacement';
import { PlayerController } from './player/playerController';
import { SoundEngine } from './gameplay/audio';
import { ExplorationSystem } from './gameplay/exploration';
import { FogOfWarSystem } from './gameplay/fogOfWar';
import { CraftingSystem, type PlacedBuildingRecord } from './gameplay/craftingSystem';
import { FishingSystem } from './gameplay/fishing';
import { TribeAndWildlifeSystem, type AnimalKind, type TargetableInfo } from './gameplay/tribeAndWildlife';
import { GameHUD } from './ui/hud';
import { CraftUI } from './ui/craftUi';
import { GtaMinimap } from './ui/minimap';
import { MiiCreatorModal } from './ui/miiCreator';
import { MpModal } from './ui/mpModal';
import { DiplomacyModal } from './ui/diplomacyModal';
import { DEFAULT_OUTA_CONFIG, type MiiConfig } from './player/miiSystem';
import {
  createSlotId,
  deleteSaveSlot,
  listSaveSlots,
  loadSaveSlot,
  writeSaveSlot,
  type FullGameSave,
} from './gameplay/saveManager';
import { MultiplayerManager } from './multiplayer/mpManager';
import { ACTIVE_WORLD_ID, getTerrainHeight, getWaterSurfaceHeight, IS_NAMAQUALAND } from './world/terrainMath';
import { BLOCK_DEF_MAP, VoxelBlockSystem } from './world/voxelBlocks';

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
  const deviceMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency || 8;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Smart GPU auto-detection: catches Xiaomi Redmi Pad / Redmi Pad SE (Mali-G57 / Adreno 610)
  // even when they report 4-6 GB RAM and 8 CPU cores!
  let gpuRendererStr = '';
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    gpuRendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
  } catch {
    gpuRendererStr = '';
  }
  const veryWeakGpu = /Mali-G31|Mali-G52|Mali-G57|Mali-T|PowerVR|IMG|Adreno \(TM\) [3-5]|Adreno \(TM\) 6[1-3]|SwiftShader|llvmpipe/i.test(gpuRendererStr);
  const midMobileGpu = /Mali-G68|Mali-G7|Adreno \(TM\) 6[4-6]|Adreno \(TM\) 71/i.test(gpuRendererStr);
  const veryWeakHardware = veryWeakGpu || (isMobile && (deviceMem <= 4 || cores <= 4));
  const weakHardware = midMobileGpu || (isMobile && deviceMem <= 8);
  const defaultQuality: QualityId =
    prefs.quality && prefs.quality in QUALITY_PRESETS
      ? prefs.quality
      : veryWeakHardware
        ? 'eco_plus'
        : weakHardware
          ? 'eco'
          : isMobile
            ? 'balanced'
            : 'ultra';
  const defPreset = QUALITY_PRESETS[defaultQuality];

  const state: WorldState = {
    timeOfDay: 9.6,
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
    teamColor: '#28b88a',
  };

  const scene = new THREE.Scene();

  const getViewportSize = () => {
    const vv = window.visualViewport;
    return {
      w: Math.max(1, Math.round(vv ? vv.width : window.innerWidth)),
      h: Math.max(1, Math.round(vv ? vv.height : window.innerHeight)),
    };
  };

  const initVp = getViewportSize();
  const camera = new THREE.PerspectiveCamera(58, initVp.w / initVp.h, 0.2, 1800);
  const postPipeline = new PhotorealPostPipeline(
    renderer,
    scene,
    camera,
    initVp.w,
    initVp.h,
    defaultQuality === 'eco_plus' || defaultQuality === 'eco'
  );

  let dprScale = 1.0;
  let lastResizeW = initVp.w;
  let lastResizeH = initVp.h;

  const syncRendererSize = (forcePostResize = false) => {
    const { w, h } = getViewportSize();
    const preset = QUALITY_PRESETS[state.quality];
    const minDpr = state.quality === 'eco_plus' ? 0.55 : 0.72;
    const targetDpr = clamp(
      Math.min(window.devicePixelRatio || 1, preset.dprCap) * (state.autoResolution ? dprScale : 1.0),
      minDpr,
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
    renderer.shadowMap.autoUpdate = preset.shadowsEnabled;
    sky.sunLight.castShadow = preset.shadowsEnabled;
    if (sky.sunLight.shadow.mapSize.x !== preset.shadowMapSize) {
      sky.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      sky.sunLight.shadow.map?.dispose();
      sky.sunLight.shadow.map = null;
    }
    state.dofEnabled = preset.dofEnabled;
    state.aoEnabled = preset.aoEnabled;
    state.godRaysEnabled = preset.godRaysEnabled;
    const lowDetail = q === 'eco_plus' ? 1.0 : q === 'eco' ? 0.5 : 0.0;
    terrain.setLowDetail(lowDetail);
    water.setLowDetail(lowDetail);
    voxelBlocks.setMaxTorchLights(q === 'eco_plus' ? 2 : q === 'eco' ? 5 : 16);
    voxelBlocks.setShadowsEnabled(preset.shadowsEnabled);
    tribes.setShadowsEnabled(preset.shadowsEnabled);
    tribes.setCullDistance(q === 'eco_plus' ? 88 : q === 'eco' ? 135 : 220);
    mp.setShadowsEnabled(preset.shadowsEnabled);
    player.rig.setQuality(q);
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
  const terrain = new TerrainSystem(isMobile);
  scene.add(terrain.group);

  const sky = new SkySystem(scene, renderer);
  const sunbeams = new SunbeamSystem();
  scene.add(sunbeams.group);
  const water = new WaterSystem(terrain.heightTexture);
  scene.add(water.group);

  const particles = new AtmosphereParticles();
  scene.add(particles.group);

  const wildlife = new WildlifeSystem();
  scene.add(wildlife.group);

  const assets = new WorldAssets();
  scene.add(assets.group);

  const stylizedGrass = new StylizedGrassSystem(assets.colliders);
  scene.add(stylizedGrass.mesh);

  const sound = new SoundEngine();
  const exploration = new ExplorationSystem();
  const fog = new FogOfWarSystem();
  const crafting = new CraftingSystem();
  const fishing = new FishingSystem(scene);
  const tribes = new TribeAndWildlifeSystem(scene);
  const voxelBlocks = new VoxelBlockSystem(scene);
  tribes.setVoxelBlocks(voxelBlocks);

  const placement = new BuildPlacementManager((key) => assets.getModelParts(key), assets.colliders);
  placement.setTeamColor(state.teamColor);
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
  player.setVoxelBlocks(voxelBlocks);
  scene.add(player.rig.root);

  let elapsed = 0;
  let paused = false;
  let isMenuActive = true;
  let currentHarvestNode: HarvestNode | null = null;
  let currentTarget: TargetableInfo | null = null;
  let currentCrate: PlacedBuildingRecord | null = null;
  let currentUpgradeBuilding: PlacedBuildingRecord | null = null;
  let currentBoatUid: string | null = null;
  let boardingBoatUid: string | null = null;
  let currentUsable: { rec: PlacedBuildingRecord; recipe: CraftRecipe } | null = null;
  let currentDiplomacyTribeId: number | null = null;
  let weatherAutoTimer = 95;
  let tableCooldownUntil = 0;
  let activeHarvest: {
    node: HarvestNode;
    elapsed: number;
    duration: number;
    pose: 'chop' | 'mine' | 'gather_low';
    startX: number;
    startZ: number;
    hitTimer: number;
  } | null = null;
  let canCastFishSpot: { x: number; z: number; y: number } | null = null;
  let gameEnded = false;
  let healAccum = 0;
  let heroLoaded = false;

  // V9: Mii Avatar, Multi-Slot Saves, Multiplayer & Minecraft Voxel State
  let heroOutaProto: THREE.Object3D | null = null;
  let miiProto: THREE.Object3D | null = null;
  let activeMiiConfig: MiiConfig = { ...DEFAULT_OUTA_CONFIG };
  let activePortraitUrl: string | null = null;
  let activeSlotId: string | null = null;
  let activeSlotName = 'Partie principale';
  let loadingSlot = false;
  let saveTimer: number | null = null;

  const getWorldSlots = () => listSaveSlots().filter((s) => (s.worldId ?? 'outa') === ACTIVE_WORLD_ID);

  const getSaveSummary = () => {
    const slots = getWorldSlots();
    if (slots.length > 0) {
      const s = slots[0];
      return { level: s.level, buildings: s.buildingsCount, discovered: s.discoveredCount };
    }
    const hasProgress = crafting.buildings.length > 0 || crafting.playerLevel > 1 || exploration.discovered.size > 1 || voxelBlocks.blocks.length > 0;
    if (!hasProgress) return null;
    return {
      level: crafting.playerLevel,
      buildings: crafting.buildings.length,
      discovered: exploration.discovered.size,
    };
  };

  const saveActiveSlot = (): void => {
    if (loadingSlot) return;
    if (!activeSlotId) activeSlotId = createSlotId();
    const save: FullGameSave = {
      id: activeSlotId,
      slotName: activeSlotName,
      worldId: ACTIVE_WORLD_ID,
      updatedAt: Date.now(),
      miiConfig: { ...activeMiiConfig },
      playerPos: { x: player.position.x, z: player.position.z, yaw: player.yaw },
      world: {
        timeOfDay: state.timeOfDay,
        season: state.season,
        weather: state.weather,
        enemyTribes: tribes.totalEnemyTribes || hud.getSelectedEnemyCount(),
        teamColor: state.teamColor,
      },
      craft: {
        ...crafting.exportSnapshot(),
        blocks: [...voxelBlocks.blocks],
      },
      exploration: {
        ...exploration.exportData(),
        fog: fog.serialize(),
      },
    };
    writeSaveSlot(save);
    hud.setSlotsList(listSaveSlots(), activeSlotId);
  };

  const scheduleAutoSave = (): void => {
    if (isMenuActive || loadingSlot || !activeSlotId) return;
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      saveActiveSlot();
    }, 450);
  };
  crafting.onAutoSave = () => scheduleAutoSave();

  const applyHeroConfig = (cfg: MiiConfig, portraitUrl?: string | null) => {
    activeMiiConfig = { ...cfg };
    if (portraitUrl !== undefined) activePortraitUrl = portraitUrl;
    if (cfg.mode === 'outa') activePortraitUrl = null;
    player.rig.setHeroConfig(activeMiiConfig, miiProto, state.quality);
    hud.setHeroPortrait(activePortraitUrl, activeMiiConfig.name || 'Outa');
    if (activeSlotId && !loadingSlot) saveActiveSlot();
  };

  const syncHeldTool = () => {
    const eq = crafting.getEquippedTool();
    player.rig.setHeldTool(eq?.def.modelKey ?? null);
    hud.setEquippedWeaponIcon(eq?.def.id ?? null, Boolean(currentTarget));
  };

  const spawnVillagersForBuilding = (rec: PlacedBuildingRecord, recipe: CraftRecipe) => {
    if (!recipe.spawnsRole) return;
    const n = recipe.spawnsCount ?? 1;
    const teamHex = new THREE.Color(state.teamColor).getHex();
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6;
      const vx = rec.x + Math.cos(a) * 3.8;
      const vz = rec.z + Math.sin(a) * 3.8;
      tribes.spawnVillager(0, recipe.spawnsRole, vx, vz, teamHex, rec.uid);
    }
  };

  placement.onDustFx = (pos, color) => {
    assets.burst(pos, color, 8);
  };
  placement.onBuildingCompleted = (uid, recipe, recX, recZ, level) => {
    sound.playLevelUp();
    if (level <= 1) {
      const rec = crafting.buildings.find((b) => b.uid === uid) ?? { uid, recipeId: recipe.id, x: recX, z: recZ, rotY: 0, level: 1, buildProgress: 1 };
      spawnVillagersForBuilding(rec, recipe);
      hud.showToast('Construction terminée !', recipe.name, recipe.spawnsRole ? 'Artisan autonome recruté !' : 'Prêt à l’emploi', 3.4);
    } else {
      if (recipe.isTownCenter || recipe.id === 'build_guard_post' || recipe.id === 'build_villa') {
        const teamHex = new THREE.Color(state.teamColor).getHex();
        tribes.spawnVillager(0, 'guard', recX + 3.4, recZ + 2.8, teamHex, uid);
      }
      hud.showToast('Amélioration terminée !', `${recipe.name} Nv.${level}`, 'Nouveau modèle & PV max !', 3.4);
    }
    if (craftUi.isOpen()) craftUi.render();
    scheduleAutoSave();
  };

  const spawnWorldEntities = (enemyCount: number) => {
    tribes.clearAll();
    tribes.spawnWildlife();
    tribes.spawnEnemyTribes(enemyCount);
    for (const b of crafting.buildings) {
      if ((b.buildProgress ?? 1) < 1) continue;
      const recipe = RECIPE_MAP[b.recipeId];
      if (recipe?.spawnsRole) spawnVillagersForBuilding(b, recipe);
    }
  };

  const findNearestUpgradeable = (x: number, z: number, maxDist = 5.6): PlacedBuildingRecord | null => {
    let best: PlacedBuildingRecord | null = null;
    let bestD = maxDist;
    for (const b of crafting.buildings) {
      if ((b.buildProgress ?? 1) < 1 || (b.level ?? 1) >= 3) continue;
      const r = RECIPE_MAP[b.recipeId];
      if (!r?.upgradeCost) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  };

  const findNearestCrate = (x: number, z: number, maxDist = 4.4): PlacedBuildingRecord | null => {
    let best: PlacedBuildingRecord | null = null;
    let bestD = maxDist;
    for (const b of crafting.buildings) {
      if (!RECIPE_MAP[b.recipeId]?.isStorageCrate) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  };

  const findNearestBoat = (x: number, z: number, maxDist = 6.2): string | null => {
    let best: string | null = null;
    let bestD = maxDist;
    for (const boat of placement.getBoatInstances()) {
      const d = Math.hypot(boat.x - x, boat.z - z);
      if (d < bestD) {
        bestD = d;
        best = boat.uid;
      }
    }
    return best;
  };

  const findNearestUsable = (x: number, z: number, maxDist = 4.6): { rec: PlacedBuildingRecord; recipe: CraftRecipe } | null => {
    let best: { rec: PlacedBuildingRecord; recipe: CraftRecipe } | null = null;
    let bestD = maxDist;
    for (const b of crafting.buildings) {
      if ((b.buildProgress ?? 1) < 1) continue;
      const r = RECIPE_MAP[b.recipeId];
      if (!r || (!r.isUsable && !r.isWorkshop)) continue;
      if (r.isStorageCrate) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) {
        bestD = d;
        best = { rec: b, recipe: r };
      }
    }
    return best;
  };

  const disembarkBoat = () => {
    if (!boardingBoatUid) return;
    const boat = placement.getBoatInstances().find((b) => b.uid === boardingBoatUid);
    boardingBoatUid = null;
    if (boat) {
      // Find nearest dry shore within 12m, else step beside the boat
      let sx = boat.x;
      let sz = boat.z;
      for (let r = 2.5; r <= 12; r += 2) {
        let found = false;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const tx = boat.x + Math.cos(a) * r;
          const tz = boat.z + Math.sin(a) * r;
          const wy = getWaterSurfaceHeight(tx, tz);
          if (wy === null || getTerrainHeight(tx, tz) > wy + 0.15) {
            sx = tx;
            sz = tz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      player.teleport(sx, sz);
    }
    hud.showToast('Débarqué', 'Retour sur la terre ferme', 'Bonne exploration !', 1.8);
  };

  const notifyPlayerLevelUp = (newLevel: number) => {
    sound.playLevelUp();
    hud.showToast(
      'Niveau supérieur !',
      `Outa Niveau ${newLevel}`,
      `PV max augmentés à ${crafting.maxHp} (soin complet !)`,
      3.5
    );
  };

  const checkVictory = () => {
    if (gameEnded) return;
    if (tribes.totalEnemyTribes > 0 && tribes.getAliveEnemyCount() === 0) {
      gameEnded = true;
      sound.playLevelUp();
      const friendlyCount = tribes.villagers.filter((v) => v.tribeId === 0).length;
      hud.showEndScreen('victory', {
        level: crafting.playerLevel,
        villagers: friendlyCount,
        buildings: crafting.buildings.length,
        enemyTotal: tribes.totalEnemyTribes,
      });
    }
  };

  const quickEatFood = () => {
    const food = crafting.getBestFood();
    if (!food) {
      hud.showToast('Sac vide', 'Aucun aliment', 'Cueillez des baies, chassez ou pêchez !', 2.0);
      return;
    }
    if (crafting.hp >= crafting.maxHp) {
      hud.showToast('En pleine forme', `${Math.ceil(crafting.hp)}/${crafting.maxHp} PV`, 'Vos points de vie sont déjà au maximum', 1.8);
      return;
    }
    const gained = crafting.eatFood(food);
    if (gained > 0) {
      sound.playHarvest('plant');
      assets.burst(player.position, '#56df94', 12);
      hud.showToast('Repas', `+${gained} PV`, `${RESOURCES[food].name} consommée`, 1.8);
      if (craftUi.isOpen()) craftUi.render();
    }
  };

  const toggleBlockMode = (force?: boolean) => {
    const next = force !== undefined ? force : !voxelBlocks.buildMode;
    voxelBlocks.buildMode = next;
    hud.setBlocksActive(next);
    if (next) {
      placement.cancelPlacement();
      craftUi.close();
      craftUi.closeCrate();
      fishing.cancel();
    }
  };

  const placeVoxelBlock = (): boolean => {
    const def = BLOCK_DEF_MAP[voxelBlocks.selectedBlockId];
    if (!def) return false;
    if (!crafting.canSpendCost(def.cost)) {
      hud.showToast('Matériaux insuffisants', def.name, 'Récoltez davantage de ressources', 2.0);
      return false;
    }
    const { x: gx, y: gy, z: gz } = voxelBlocks.ghostGrid;
    const rotY = voxelBlocks.rotStep * (Math.PI / 2);
    const rec = voxelBlocks.placeBlock(def.id, gx, gy, gz, rotY);
    if (!rec) {
      hud.showToast('Emplacement occupé', def.shortName, 'Changez de case ou montez d’un niveau (+)', 1.8);
      return false;
    }
    crafting.spendCost(def.cost);
    const tLvl = crafting.gainXp(def.trade, def.xpGain);
    const pLvl = crafting.gainPlayerXp(8);
    sound.playBuild();
    assets.burst(voxelBlocks.gridToWorldCenter(gx, gy, gz), def.color, 10);
    mp.broadcast({ type: 'block_place', block: rec });
    scheduleAutoSave();
    if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
    else if (tLvl.leveledUp) {
      sound.playLevelUp();
      hud.showToast('Métier monté !', `${TRADE_MAP[def.trade].name} Nv.${tLvl.newLevel}`, def.name, 2.8);
    }
    if (craftUi.isOpen()) craftUi.render();
    return true;
  };

  const breakVoxelBlock = (): boolean => {
    const bid = voxelBlocks.targetBreakId;
    if (!bid) return false;
    const removed = voxelBlocks.removeBlock(bid);
    if (!removed) return false;
    const def = BLOCK_DEF_MAP[removed.blockId];
    if (def) {
      crafting.refundCost(def.cost);
      assets.burst(voxelBlocks.gridToWorldCenter(removed.gx, removed.gy, removed.gz), def.color, 12);
    }
    sound.playHarvest('stone');
    mp.broadcast({ type: 'block_break', blockId: removed.id });
    scheduleAutoSave();
    if (craftUi.isOpen()) craftUi.render();
    return true;
  };

  const performAttackAction = () => {
    if (placement.activeRecipe) return;
    if (fishing.phase !== 'idle') {
      performContextAction();
      return;
    }
    player.rig.triggerSwing();
    if (!currentTarget) {
      // Allow swinging weapon freely anytime (and casting rod if near water!)
      const eq = crafting.getEquippedTool();
      if (eq?.def.canFish && canCastFishSpot) {
        fishing.cast(canCastFishSpot);
        hud.showToast('Pêche lancée', 'Patientez…', 'Appuyez quand le bouchon plonge !', 2.2);
      } else {
        sound.playHarvest('wood');
      }
      return;
    }
    const dmg = crafting.getMeleeDamage();
    const wear = crafting.getEquippedTool() ? crafting.useEquippedTool(1) : {};
    syncHeldTool();
    sound.playHarvest('stone');
    const ANIMAL_LOOT: Record<AnimalKind, { label: string; meat: number; leather: number; wool?: number; flint?: number; crystal?: number; xp: number }> = {
      rabbit: { label: 'Lapin chassé !', meat: 1, leather: 1, xp: 20 },
      boar: { label: 'Sanglier chassé !', meat: 2, leather: 2, xp: 36 },
      deer: { label: 'Cerf chassé !', meat: 2, leather: 2, xp: 32 },
      fox: { label: 'Renard chassé !', meat: 1, leather: 2, xp: 28 },
      sheep: { label: 'Mouton tondu !', meat: 1, leather: 0, wool: 2, xp: 24 },
      wolf: { label: 'Loup gris vaincu !', meat: 2, leather: 2, flint: 1, xp: 48 },
      bear: { label: 'Ours brun terrassé !', meat: 3, leather: 2, crystal: 1, xp: 95 },
      camel: { label: 'Dromadaire chassé !', meat: 3, leather: 3, xp: 45 },
      crab: { label: 'Crabe corail attrapé !', meat: 1, leather: 0, flint: 1, xp: 24 },
      goat: { label: 'Bouquetin chassé !', meat: 2, leather: 1, wool: 2, xp: 40 },
    };
    tribes.attackTarget(currentTarget, dmg, player.position.x, player.position.z, {
      onHitFx: (hx, hy, hz, col) => assets.burst(new THREE.Vector3(hx, hy, hz), col, 14),
      onKillAnimal: (kind) => {
        const loot = ANIMAL_LOOT[kind];
        if (loot.meat) crafting.addResource('meat', loot.meat);
        if (loot.leather) crafting.addResource('leather', loot.leather);
        if (loot.wool) crafting.addResource('wool', loot.wool);
        if (loot.flint) crafting.addResource('flint', loot.flint);
        if (loot.crystal) crafting.addResource('crystal', loot.crystal);
        const pLvl = crafting.gainPlayerXp(loot.xp);
        if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
        else {
          const parts: string[] = [];
          if (loot.meat) parts.push(`+${loot.meat} Viande`);
          if (loot.leather) parts.push(`+${loot.leather} Cuir`);
          if (loot.wool) parts.push(`+${loot.wool} Laine`);
          if (loot.flint) parts.push(`+${loot.flint} Silex`);
          if (loot.crystal) parts.push(`+${loot.crystal} Cristal`);
          hud.showToast(
            loot.label,
            parts.join(' · '),
            wear.brokeName ? `${wear.brokeName} s’est brisée` : 'Idéal pour soigner ou bâtir',
            2.8
          );
        }
        if (craftUi.isOpen()) craftUi.render();
      },
      onKillEnemy: () => {
        crafting.addResource('flint', 1);
        crafting.addResource('wood', 2);
        crafting.addResource('meat', 1);
        crafting.addResource('rope', 1);
        const pLvl = crafting.gainPlayerXp(55);
        sound.playDiscoverChime();
        if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
        else hud.showToast('Guerrier vaincu !', '+2 Bois · +1 Silex · +1 Corde · +1 Viande', 'Poursuivez vers le Centre rival', 2.8);
        if (craftUi.isOpen()) craftUi.render();
      },
      onDestroyHq: (tribe) => {
        crafting.addResource('crystal', 2);
        crafting.addResource('plank', 4);
        crafting.addResource('cut_stone', 3);
        const pLvl = crafting.gainPlayerXp(95);
        sound.playLevelUp();
        assets.burst(new THREE.Vector3(tribe.hqX, 2.5, tribe.hqZ), tribe.color, 36);
        if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
        else hud.showToast('Centre détruit !', `${tribe.name} éliminée !`, `Restantes : ${tribes.getAliveEnemyCount()}`, 4.0);
        if (craftUi.isOpen()) craftUi.render();
        checkVictory();
      },
    });
    if (wear.brokeName) {
      hud.showToast('Outil cassé', wear.brokeName, 'Forgez-en un autre dans Outils', 2.4);
    }
  };

  const performContextAction = () => {
    if (placement.activeRecipe) return;
    if (voxelBlocks.buildMode) {
      placeVoxelBlock();
      return;
    }

    // 1. Active Fishing bobber reel!
    if (fishing.phase !== 'idle') {
      const res = fishing.reel();
      player.rig.triggerSwing();
      if (res === 'fish') {
        crafting.addResource('fish', 1);
        const tLvl = crafting.gainXp('herbalist', 22);
        const pLvl = crafting.gainPlayerXp(22);
        const wear = crafting.useEquippedTool(1);
        syncHeldTool();
        sound.playDiscoverChime();
        assets.burst(fishing.bobber.position, '#5bb8d9', 18);
        if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
        else if (tLvl.leveledUp) {
          sound.playLevelUp();
          hud.showToast('Métier monté !', `Herboriste Nv.${tLvl.newLevel}`, '+1 Truite de rivière', 3.0);
        } else {
          hud.showToast('Belle prise !', '+1 Truite de rivière', wear.brokeName ? `${wear.brokeName} cassée !` : 'Touchez le sac pour manger (+32 PV)', 2.6);
        }
        if (craftUi.isOpen()) craftUi.render();
      } else {
        hud.showToast('Raté', 'Le poisson s’est échappé', 'Attendez que le bouchon plonge !', 1.8);
      }
      return;
    }

    // 1b. Boat disembark when aboard!
    if (boardingBoatUid) {
      if (canCastFishSpot && crafting.getEquippedTool()?.def.canFish) {
        fishing.cast(canCastFishSpot, 2.0);
        hud.showToast('Pêche en bateau !', 'Morsure 2× plus rapide', 'Appuyez dès que le bouchon plonge', 2.2);
      } else {
        disembarkBoat();
      }
      return;
    }

    // 2. Attack animal / enemy warrior / enemy tribe totem HQ (if at war or animal)
    if (currentTarget) {
      performAttackAction();
      return;
    }

    // 2b. Board nearby completed fishing boat!
    if (currentBoatUid) {
      boardingBoatUid = currentBoatUid;
      sound.playDiscoverChime();
      hud.showToast('À bord !', 'Bateau de pêche', 'ZQSD/joystick pour naviguer · pêche 2× rapide', 2.6);
      return;
    }

    // 2c. Open Diplomacy & Barter when near a peaceful rival HQ!
    if (currentDiplomacyTribeId !== null) {
      sound.unlock();
      diplomacyModal.open(tribes.enemyTribes);
      return;
    }

    // 3. Open nearby Storage Crate
    if (currentCrate) {
      sound.unlock();
      craftUi.openCrate(currentCrate.uid, RECIPE_MAP[currentCrate.recipeId]?.name ?? 'Caisse de stockage');
      return;
    }

    // 3a. Use village objects (Bench rest, Table banquet, Workshop open!)
    if (currentUsable) {
      const { recipe } = currentUsable;
      if (recipe.isUsable === 'bench') {
        const gained = crafting.heal(30);
        sound.playHarvest('plant');
        assets.burst(player.position, '#56df94', 12);
        hud.showToast('Repos sur le banc', gained > 0 ? `+${gained} PV` : 'En pleine forme !', 'Vous reprenez votre souffle', 2.0);
        return;
      }
      if (recipe.isUsable === 'table') {
        if (elapsed < tableCooldownUntil) {
          hud.showToast('Table de banquet', 'Bientôt prête', `${Math.ceil(tableCooldownUntil - elapsed)} s`, 1.8);
          return;
        }
        tableCooldownUntil = elapsed + 22;
        const gained = crafting.heal(45);
        crafting.speedBoostTimer = Math.max(crafting.speedBoostTimer, 20);
        sound.playDiscoverChime();
        assets.burst(player.position, '#ffcf40', 16);
        hud.showToast('Banquet partagé !', gained > 0 ? `+${gained} PV · +20 s vitesse` : '+20 s vitesse', 'La table du village régénère', 2.4);
        return;
      }
      if (recipe.isWorkshop) {
        sound.unlock();
        craftUi.openWorkshop(recipe.isWorkshop);
        return;
      }
    }

    // 3b. Upgrade nearby completed building (Nv.1 -> 2 -> 3)
    if (currentUpgradeBuilding) {
      const check = crafting.canUpgradeBuilding(currentUpgradeBuilding.uid);
      const rName = RECIPE_MAP[currentUpgradeBuilding.recipeId]?.name ?? 'Bâtiment';
      if (!check.ok) {
        hud.showToast('Impossible d’améliorer', rName, check.reason ?? 'Ressources manquantes', 2.4);
        return;
      }
      const upg = crafting.upgradeBuilding(currentUpgradeBuilding.uid);
      if (upg) {
        placement.beginUpgrade(upg);
        sound.playBuild();
        assets.burst(new THREE.Vector3(upg.x, player.position.y + 1.5, upg.z), '#ffe082', 26);
        hud.showToast('Amélioration lancée !', `${rName} → Nv.${upg.level}`, 'Échafaudage en place', 3.0);
        if (craftUi.isOpen()) craftUi.render();
        scheduleAutoSave();
      }
      return;
    }

    // 4. Cast Fishing Rod into river or lake
    const eq = crafting.getEquippedTool();
    if (eq?.def.canFish && canCastFishSpot) {
      player.rig.triggerSwing();
      fishing.cast(canCastFishSpot);
      hud.showToast('Pêche lancée', 'Patientez…', 'Appuyez quand le bouchon plonge !', 2.2);
      return;
    }

    // 5. Start 5.0-second animated harvest on nearest natural node!
    if (!currentHarvestNode) return;
    if (activeHarvest && activeHarvest.node.id === currentHarvestNode.id) return;
    const node = currentHarvestNode;
    const pose: 'chop' | 'mine' | 'gather_low' =
      node.resource === 'wood'
        ? 'chop'
        : node.resource === 'stone' || node.resource === 'flint' || node.resource === 'crystal'
          ? 'mine'
          : 'gather_low';
    player.yaw = Math.atan2(node.x - player.position.x, node.z - player.position.z);
    player.rig.workPose = pose;
    activeHarvest = {
      node,
      elapsed: 0,
      duration: 5.0,
      pose,
      startX: player.position.x,
      startZ: player.position.z,
      hitTimer: 0.25,
    };
    const rd = RESOURCES[node.resource];
    hud.setHarvestProgress(0, `${rd.name}… 5.0 s`);
    sound.unlock();
  };

  const completePlayerHarvest = (node: HarvestNode) => {
    node.cooldownUntil = elapsed + (node.resource === 'crystal' ? 75 : 42);
    const res = crafting.registerHarvest(node.resource, node.baseQty);
    syncHeldTool();
    const def = RESOURCES[res.resource];
    sound.playHarvest(
      node.resource === 'wood'
        ? 'wood'
        : node.resource === 'stone' || node.resource === 'flint'
          ? 'stone'
          : node.resource === 'crystal'
            ? 'crystal'
            : 'plant'
    );
    assets.burst(new THREE.Vector3(node.x, node.y, node.z), def.color, node.resource === 'crystal' ? 24 : 16);
    if (res.playerLeveledUp) {
      notifyPlayerLevelUp(crafting.playerLevel);
    } else if (res.leveledUp) {
      sound.playLevelUp();
      hud.showToast(
        'Métier monté !',
        `${TRADE_MAP[res.trade].name} Niveau ${res.newLevel}`,
        `+${res.qty} ${def.name} · Nouveaux bonus débloqués`,
        3.4
      );
    } else {
      const sub = res.toolBroke
        ? `${res.toolBroke} s’est cassée !`
        : `Stock : ${crafting.getResourceCount(res.resource)}`;
      hud.showToast(TRADE_MAP[res.trade].name, `+${res.qty} ${def.name}`, sub, 1.9);
    }
    if (craftUi.isOpen()) craftUi.render();
    currentHarvestNode = null;
    assets.setHighlightedNode(null, elapsed);
    hud.setHarvestProgress(null);
    player.rig.workPose = 'none';
  };

  const applyLoadedSlot = (save: FullGameSave) => {
    loadingSlot = true;
    activeSlotId = save.id;
    activeSlotName = save.slotName || 'Partie';
    for (const b of [...crafting.buildings]) placement.remove(b.uid);
    voxelBlocks.clearAll();
    crafting.importSnapshot(save.craft);
    exploration.importData(save.exploration.pois || [], save.exploration.species || []);
    voxelBlocks.loadBlocks(save.craft.blocks || []);
    placement.spawnSaved(crafting.buildings);
    state.timeOfDay = save.world.timeOfDay ?? 9.6;
    state.season = save.world.season ?? 'spring';
    state.seasonBlend = SEASON_ORDER.indexOf(state.season);
    state.weather = save.world.weather ?? 'clear';
    if (save.world.teamColor) {
      state.teamColor = save.world.teamColor;
      placement.setTeamColor(state.teamColor);
      hud.setTeamColorUi(state.teamColor);
    }
    fog.deserialize(save.exploration.fog);
    fog.reveal(save.playerPos.x, save.playerPos.z, 85);
    hud.setSelectedEnemyCount(save.world.enemyTribes ?? 1);
    player.teleport(save.playerPos.x, save.playerPos.z);
    player.yaw = save.playerPos.yaw ?? Math.PI;
    applyHeroConfig(save.miiConfig || DEFAULT_OUTA_CONFIG, null);
    syncHeldTool();
    spawnWorldEntities(save.world.enemyTribes ?? 1);
    gameEnded = false;
    loadingSlot = false;
    craftUi.render();
    hud.syncDrawerUi();
  };

  const loadSlotAndEnter = (slotId: string) => {
    const save = loadSaveSlot(slotId);
    if (!save) {
      hud.showToast('Erreur', 'Partie introuvable', 'Lancement d’une nouvelle aventure', 2.4);
      restartNewGame(hud.getSelectedEnemyCount());
      return;
    }
    const targetWorld = save.worldId ?? 'outa';
    if (targetWorld !== ACTIVE_WORLD_ID) {
      const url = new URL(location.href);
      if (targetWorld === 'namaqualand') url.searchParams.set('world', 'namaqualand');
      else url.searchParams.delete('world');
      url.searchParams.set('slot', save.id);
      location.href = url.toString();
      return;
    }
    applyLoadedSlot(save);
    isMenuActive = false;
    sound.unlock();
    requestWakeLock();
    hud.showToast('Partie reprise', `${activeMiiConfig.name || 'Outa'} · Nv.${crafting.playerLevel}`, `${crafting.buildings.length} bât. · ${voxelBlocks.blocks.length} blocs`, 3.0);
  };

  const restartNewGame = (enemyCount: number) => {
    loadingSlot = true;
    activeHarvest = null;
    hud.setHarvestProgress(null);
    player.rig.workPose = 'none';
    for (const b of [...crafting.buildings]) {
      placement.remove(b.uid);
    }
    voxelBlocks.clearAll();
    toggleBlockMode(false);
    crafting.resetForNewGame();
    exploration.reset();
    fog.clear();
    fog.reveal(0, 32, 95);
    placement.setTeamColor(state.teamColor);
    fishing.cancel();
    gameEnded = false;
    const slots = getWorldSlots();
    activeSlotId = createSlotId();
    activeSlotName = IS_NAMAQUALAND ? `Namaqualand #${slots.length + 1}` : `Aventure #${slots.length + 1}`;
    player.teleport(0, 32);
    syncHeldTool();
    spawnWorldEntities(enemyCount);
    loadingSlot = false;
    saveActiveSlot();
    craftUi.render();
    hud.showToast(
      'Nouvelle partie',
      enemyCount === 0 ? 'Mode exploration libre' : `${enemyCount} tribu(s) rivale(s)`,
      IS_NAMAQUALAND
        ? 'Explorez les koppies granitiques, les gazanias et l’oasis !'
        : 'Construisez votre village, vos blocs et battez les chefs rivaux !',
      3.4
    );
  };

  const saveAndQuitToMenu = () => {
    saveActiveSlot();
    toggleBlockMode(false);
    craftUi.close();
    craftUi.closeCrate();
    placement.cancelPlacement();
    fishing.cancel();
    mp.disconnect();
    isMenuActive = true;
    hud.openStartMenu(getSaveSummary(), listSaveSlots(), activeSlotId);
    hud.showToast('Sauvegardé', `${activeMiiConfig.name || 'Outa'}`, 'Votre partie est prête à être reprise.', 2.6);
  };

  const hud = new GameHUD(uiRoot, state, player, exploration, {
    onEnter: (enemyCount) => {
      const slots = getWorldSlots();
      if (slots.length > 0 && !activeSlotId) {
        loadSlotAndEnter(slots[0].id);
        return;
      }
      isMenuActive = false;
      sound.unlock();
      requestWakeLock();
      gameEnded = false;
      if (!activeSlotId) {
        activeSlotId = createSlotId();
        activeSlotName = IS_NAMAQUALAND ? `Namaqualand #${slots.length + 1}` : `Aventure #${slots.length + 1}`;
        spawnWorldEntities(enemyCount);
        saveActiveSlot();
      }
      syncHeldTool();
      if (enemyCount > 0) {
        hud.showToast('Objectif de tribu', `${enemyCount} tribu(s) rivale(s) détectée(s)`, 'Suivez les losanges rouges sur la carte', 4.2);
      }
      if (isMobile && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
        const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
        orient?.lock?.('landscape').catch(() => {});
      }
    },
    onNewGame: (enemyCount) => {
      isMenuActive = false;
      sound.unlock();
      requestWakeLock();
      restartNewGame(enemyCount);
      if (isMobile && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
        const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
        orient?.lock?.('landscape').catch(() => {});
      }
    },
    onLoadSlot: (slotId) => {
      loadSlotAndEnter(slotId);
    },
    onDeleteSlot: (slotId) => {
      deleteSaveSlot(slotId);
      if (activeSlotId === slotId) activeSlotId = null;
      const slots = listSaveSlots();
      hud.setSlotsList(slots, activeSlotId);
      hud.setSaveSummary(getSaveSummary());
    },
    onReturnToMenu: () => {
      toggleBlockMode(false);
      craftUi.close();
      craftUi.closeCrate();
      placement.cancelPlacement();
      fishing.cancel();
      isMenuActive = true;
      hud.openStartMenu(getSaveSummary(), listSaveSlots(), activeSlotId);
    },
    onSaveAndQuit: () => saveAndQuitToMenu(),
    onOpenMii: () => {
      sound.unlock();
      miiCreator.open(activeMiiConfig);
    },
    onTeamColorChange: (hex) => {
      state.teamColor = hex;
      placement.setTeamColor(hex);
      scheduleAutoSave();
    },
    onOpenMp: () => {
      sound.unlock();
      mpModal.open();
    },
    onOpenDiplomacy: () => {
      sound.unlock();
      diplomacyModal.open(tribes.enemyTribes);
    },
    onClearWaypoint: () => {
      minimap.clearWaypoint();
      hud.updateWaypointArrow(null, player.position.x, player.position.z, player.camYaw);
    },
    onToggleBlocks: () => {
      sound.unlock();
      toggleBlockMode();
    },
    onQualityChange: (q) => applyQuality(q),
    onSeasonSelect: (s) => {
      state.autoSeason = false;
      state.season = s;
      state.seasonBlend = SEASON_ORDER.indexOf(s);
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
    onInteract: () => {
      const p = exploration.activePoi;
      if (p) {
        exploration.discover(p);
        sound.playDiscoverChime();
        hud.showDiscovery(p);
      }
    },
    onHarvest: () => performContextAction(),
    onAttackClick: () => performAttackAction(),
    onToggleCraft: () => {
      sound.unlock();
      if (voxelBlocks.buildMode) toggleBlockMode(false);
      craftUi.toggle();
    },
    onToggleMap: () => {
      minimap.toggleExpand();
    },
    onCycleTool: () => {
      fishing.cancel();
      const next = crafting.cycleTool();
      syncHeldTool();
      if (next) {
        hud.showToast('Outil équipé', TOOL_MAP[next.toolId].name, `Durabilité ${next.durability}/${next.maxDurability}`, 1.6);
      }
      if (craftUi.isOpen()) craftUi.render();
    },
    onQuickEat: () => quickEatFood(),
    onRestartNewGame: (enemyCount) => restartNewGame(enemyCount),
    onTeleport: (poi: PointOfInterest) => {
      if (poi.id === 'desert_oasis') {
        player.teleport(poi.x - 10, poi.z - 40);
      } else if (poi.id === 'sunset_beach') {
        player.teleport(poi.x, poi.z + 6);
      } else {
        player.teleport(poi.x + 4.5, poi.z + 4.5);
      }
      if (exploration.discover(poi)) sound.playDiscoverChime();
      hud.showDiscovery(poi);
    },
  });

  // Mount GTA-style Tactical Minimap inside #hud-wrap so photo-mode & left-handed swap work cleanly
  const hudWrap = document.getElementById('hud-wrap') ?? uiRoot;
  const minimap = new GtaMinimap(hudWrap);

  // V18: AI Tribe Diplomacy & Barter Modal
  const diplomacyModal = new DiplomacyModal(uiRoot, crafting, {
    onBarter: (tribe, offer) => {
      const ok = crafting.barter(offer.give, offer.giveQty, offer.get, offer.getQty);
      if (ok) {
        sound.playDiscoverChime();
        assets.burst(player.position, '#ffcf40', 14);
        hud.showToast(
          `Troc avec ${tribe.name}`,
          `−${offer.giveQty} ${RESOURCES[offer.give].shortName} → +${offer.getQty} ${RESOURCES[offer.get].shortName}`,
          'Échange conclu !',
          2.6
        );
        if (craftUi.isOpen()) craftUi.render();
        scheduleAutoSave();
      }
    },
    onToggleRelation: (tribe, target) => {
      tribes.setTribeRelation(tribe.id, target);
      sound.playBuild();
      hud.showToast(
        target === 'peace' ? 'Paix signée' : 'Guerre déclarée !',
        tribe.name,
        target === 'peace' ? 'Le troc est de nouveau ouvert' : 'Préparez vos gardes et vos tours !',
        2.8
      );
    },
  });

  // V9: Multiplayer (PeerJS WebRTC + instant same-browser BroadcastChannel fallback)
  const mp: MultiplayerManager = new MultiplayerManager(scene, {
    getLocalPacket: () => ({
      id: mp.localId,
      name: activeMiiConfig.name || 'Outa',
      mii: { ...activeMiiConfig },
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      yaw: player.yaw,
      speedNorm: player.speedNorm,
      swimming: player.swimming,
      toolKey: crafting.getEquippedTool()?.def.modelKey ?? null,
      swinging: player.rig.isSwinging(),
      hp: crafting.hp,
    }),
    getWorldSnapshot: () => ({
      world: { timeOfDay: state.timeOfDay, season: state.season, weather: state.weather },
      blocks: [...voxelBlocks.blocks],
      buildings: [...crafting.buildings],
    }),
    onApplyWorldSnapshot: (msg) => {
      state.timeOfDay = msg.world.timeOfDay ?? state.timeOfDay;
      if (SEASON_ORDER.includes(msg.world.season as SeasonId)) {
        state.season = msg.world.season as SeasonId;
        state.seasonBlend = SEASON_ORDER.indexOf(state.season);
      }
      state.weather = (msg.world.weather as WorldState['weather']) || state.weather;
      voxelBlocks.loadBlocks(msg.blocks || []);
      for (const b of [...crafting.buildings]) placement.remove(b.uid);
      crafting.buildings = (msg.buildings || []).filter((b) => RECIPE_MAP[b.recipeId]);
      placement.spawnSaved(crafting.buildings);
      craftUi.render();
      hud.showToast('Session synchronisée', `${msg.hostPlayer.name} (hôte)`, `${voxelBlocks.blocks.length} blocs · ${crafting.buildings.length} bât.`, 2.8);
    },
    onRemoteBlockPlace: (blk) => {
      voxelBlocks.placeBlock(blk.blockId, blk.gx, blk.gy, blk.gz, blk.rotY, blk.id);
    },
    onRemoteBlockBreak: (blockId) => {
      voxelBlocks.removeBlock(blockId);
    },
    onRemoteBuildingPlace: (rec) => {
      if (crafting.buildings.some((b) => b.uid === rec.uid)) return;
      const recipe = RECIPE_MAP[rec.recipeId];
      if (!recipe) return;
      crafting.buildings.push(rec);
      placement.instantiate(rec, recipe);
      craftUi.render();
    },
    onRemoteBuildingRemove: (uid) => {
      placement.remove(uid);
      crafting.buildings = crafting.buildings.filter((b) => b.uid !== uid);
      craftUi.render();
    },
    onChat: (fromName, text) => {
      mpModal.appendChat(fromName, text);
      hud.showToast('Chat multijoueur', fromName, text, 3.0);
    },
    onStatusChange: (status, code, peerCount) => {
      mpModal.setStatus(status, code, peerCount);
      hud.setMpBadge(Boolean(code), peerCount);
    },
  });

  // V9: Mii Creator Modal (Switch-style modular character editor with live 3D turntable)
  const miiCreator = new MiiCreatorModal(uiRoot, activeMiiConfig, {
    getOutaProto: () => heroOutaProto,
    getMiiProto: () => miiProto,
    onApply: (cfg, portraitUrl) => {
      applyHeroConfig(cfg, portraitUrl);
      sound.playDiscoverChime();
      hud.showToast(
        cfg.mode === 'mii' ? 'Avatar Mii prêt !' : 'Outa activé',
        cfg.name,
        cfg.mode === 'mii' ? 'Votre héros personnalisé remplace Outa !' : 'Modèle Pixar temps réel actif',
        2.6
      );
    },
  });

  // V9: Multiplayer Invite-Code Modal
  const mpModal = new MpModal(uiRoot, {
    onHost: () => {
      if (isMenuActive) {
        isMenuActive = false;
        hud.hideStartMenu();
      }
      if (!activeSlotId) {
        activeSlotId = createSlotId();
        activeSlotName = `Multi ${new Date().toLocaleDateString('fr-FR')}`;
        spawnWorldEntities(hud.getSelectedEnemyCount());
        saveActiveSlot();
      }
      const code = mp.hostRoom();
      hud.showToast('Salon créé !', `Code : ${code}`, 'Partagez ce code pour inviter un ami', 4.0);
      return code;
    },
    onJoin: (rawCode) => {
      if (isMenuActive) {
        isMenuActive = false;
        hud.hideStartMenu();
        if (!activeSlotId) {
          activeSlotId = createSlotId();
          activeSlotName = `Invité ${rawCode.toUpperCase()}`;
          spawnWorldEntities(0);
        }
      }
      const ok = mp.joinRoom(rawCode);
      if (ok) hud.showToast('Connexion…', rawCode.toUpperCase(), 'Synchronisation avec l’hôte', 3.0);
      return ok;
    },
    onDisconnect: () => {
      mp.disconnect();
      hud.showToast('Multijoueur', 'Session quittée', 'Vous jouez maintenant en solo', 2.2);
    },
    onSendChat: (text) => mp.sendChat(text),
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
      if (lvl.playerLeveledUp) notifyPlayerLevelUp(crafting.playerLevel);
      else if (lvl.leveledUp) {
        sound.playLevelUp();
        hud.showToast('Métier monté !', `${TRADE_MAP[recipe.trade].name} Niveau ${lvl.newLevel}`, recipe.name, 3.2);
      } else {
        hud.showToast('Fabriqué', recipe.name, recipe.kind === 'elixir' ? 'Vitesse +45 % pendant 60 s +25 PV !' : 'Ajouté à votre sac', 2.4);
      }
    },
    onCraftTool: (tool: ToolDef) => {
      const res = crafting.craftTool(tool);
      if (!res) return;
      syncHeldTool();
      sound.playBuild();
      assets.burst(player.position, '#f4c668', 18);
      if (res.playerLeveledUp) notifyPlayerLevelUp(crafting.playerLevel);
      else hud.showToast('Outil forgé !', tool.name, `Équipé · Durabilité ${tool.maxDurability}/${tool.maxDurability}`, 2.6);
    },
    onEquipTool: (uid: string) => {
      fishing.cancel();
      crafting.equipTool(uid);
      syncHeldTool();
    },
    onEatFood: (resId) => {
      const gained = crafting.eatFood(resId);
      if (gained > 0) {
        sound.playHarvest('plant');
        assets.burst(player.position, '#56df94', 12);
        hud.showToast('Repas', `+${gained} PV`, `${RESOURCES[resId].name} consommée`, 1.8);
      }
    },
    onStartPlace: (recipe: CraftRecipe) => {
      sound.unlock();
      toggleBlockMode(false);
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
      placement.instantiate(rec, recipe, false);
      mp.broadcast({ type: 'building_place', rec });
      const lvl = crafting.spendAndAward(recipe);
      placement.cancelPlacement();
      sound.playBuild();
      assets.burst(pos, '#f4c668', 24);
      const dur = recipe.buildDuration ?? 8;
      if (lvl.playerLeveledUp) {
        notifyPlayerLevelUp(crafting.playerLevel);
      } else if (lvl.leveledUp) {
        sound.playLevelUp();
        hud.showToast('Chantier lancé & Niveau !', `${TRADE_MAP[recipe.trade].name} Nv.${lvl.newLevel}`, `${recipe.name} (${dur} s)`, 3.6);
      } else {
        hud.showToast('Chantier démarré !', `${recipe.name} (${dur} s)`, recipe.spawnsRole ? 'L’artisan arrivera à la fin' : 'Construction progressive', 3.2);
      }
      craftUi.render();
      scheduleAutoSave();
    },
    onCancelPlace: () => placement.cancelPlacement(),
    onTeleportBuilding: (b) => {
      player.teleport(b.x + 5.5, b.z + 5.5);
    },
    onUpgradeBuilding: (b) => {
      const check = crafting.canUpgradeBuilding(b.uid);
      const rName = RECIPE_MAP[b.recipeId]?.name ?? 'Bâtiment';
      if (!check.ok) {
        hud.showToast('Impossible', rName, check.reason ?? 'Ressources manquantes', 2.4);
        return;
      }
      const upg = crafting.upgradeBuilding(b.uid);
      if (upg) {
        placement.beginUpgrade(upg);
        sound.playBuild();
        assets.burst(new THREE.Vector3(upg.x, player.position.y + 1.5, upg.z), '#ffe082', 26);
        hud.showToast('Amélioration !', `${rName} → Nv.${upg.level}`, 'Échafaudage en place', 3.0);
        scheduleAutoSave();
      }
    },
    onDemolishBuilding: (b) => {
      tribes.removeVillagersByBuilding(b.uid);
      placement.remove(b.uid);
      crafting.removeBuilding(b.uid);
      mp.broadcast({ type: 'building_remove', uid: b.uid });
      sound.playHarvest('wood');
      hud.showToast('Retiré', 'Matériaux remboursés', '100 % des ressources rendues au sac', 2.2);
      scheduleAutoSave();
    },
    getFriendlyVillagerCount: () => tribes.villagers.filter((v) => v.tribeId === 0).length,
    onSelectBlock: (blockId) => {
      voxelBlocks.selectedBlockId = blockId;
    },
    onPlaceBlock: () => {
      sound.unlock();
      placeVoxelBlock();
    },
    onBreakBlock: () => {
      sound.unlock();
      breakVoxelBlock();
    },
    onRotateBlock: () => {
      voxelBlocks.rotStep = (voxelBlocks.rotStep + 1) % 4;
    },
    onStepBlockHeight: (delta) => {
      voxelBlocks.heightOffset = clamp(voxelBlocks.heightOffset + delta, -2, 8);
    },
    onCloseBlockMode: () => toggleBlockMode(false),
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (isMenuActive) {
      if (e.code === 'Escape') {
        document.getElementById('controls-modal')?.classList.remove('open');
        miiCreator.close();
        mpModal.close();
      }
      return;
    }
    if ((e.code === 'KeyE' || e.code === 'KeyF') && !e.repeat) {
      if (placement.activeRecipe) {
        placement.rotateGhost(Math.PI / 4);
      } else {
        performContextAction();
      }
    }
    if (e.code === 'KeyV' && !e.repeat) {
      toggleBlockMode();
    }
    if (voxelBlocks.buildMode) {
      if (e.code === 'KeyX' && !e.repeat) breakVoxelBlock();
      if (e.code === 'KeyR' && !e.repeat) voxelBlocks.rotStep = (voxelBlocks.rotStep + 1) % 4;
      if (e.code === 'BracketLeft') voxelBlocks.heightOffset = clamp(voxelBlocks.heightOffset - 1, -2, 8);
      if (e.code === 'BracketRight') voxelBlocks.heightOffset = clamp(voxelBlocks.heightOffset + 1, -2, 8);
    }
    if (e.code === 'KeyB' && !e.repeat) {
      sound.unlock();
      craftUi.toggle();
    }
    if (e.code === 'KeyM' && !e.repeat) {
      minimap.toggleExpand();
    }
    if (e.code === 'KeyT' && !e.repeat) {
      fishing.cancel();
      crafting.cycleTool();
      syncHeldTool();
    }
    if (e.code === 'KeyH' && !e.repeat) {
      quickEatFood();
    }
    if (e.code === 'Escape') {
      placement.cancelPlacement();
      toggleBlockMode(false);
      craftUi.close();
      craftUi.closeCrate();
      miiCreator.close();
      mpModal.close();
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

  // Load world Blender GLBs (68% progress)
  await assets.loadAndPopulate(QUALITY_PRESETS[state.quality], (pct, label) => {
    hud.setProgress(pct, label);
  }, isMobile);
  stylizedGrass.setColliders(assets.colliders);

  // Load Hero Outa, modular Mii avatar, tools, villagers, tribe totem & 7 Blender animals (68% -> 98%)
  const v5Loader = new GLTFLoader();
  const v5Keys = [
    'hero_outa',
    'mii_avatar',
    'tool_stick',
    'tool_spear',
    'tool_axe',
    'tool_pickaxe',
    'tool_rod',
    'villager_unit',
    'tribe_totem',
    'animal_rabbit',
    'animal_boar',
    'animal_deer',
    'animal_fox',
    'animal_wolf',
    'animal_bear',
    'animal_sheep',
    'animal_camel',
    'animal_crab',
    'animal_goat',
  ];
  for (let i = 0; i < v5Keys.length; i++) {
    const k = v5Keys[i];
    hud.setProgress(68 + Math.round((i / v5Keys.length) * 30), `Chargement : ${k.replace(/_/g, ' ')}…`);
    const gltf = await v5Loader.loadAsync(`./models/${k}.glb`);
    if (k === 'hero_outa') {
      heroOutaProto = gltf.scene;
      player.rig.attachHeroModel(gltf.scene, state.quality);
      heroLoaded = true;
    } else if (k === 'mii_avatar') {
      miiProto = gltf.scene;
      tribes.registerModel(k, gltf.scene);
    } else {
      tribes.registerModel(k, gltf.scene);
      if (k.startsWith('tool_')) {
        player.rig.registerToolModel(k, gltf.scene);
        mp.registerTool(k, gltf.scene);
      }
    }
  }
  mp.setPrototypes(heroOutaProto, miiProto);
  // Register V11 PBR Town Center, Guard Tower & Cabin prototypes for rival tribe camps!
  for (const protoKey of ['house_cabin', 'house_town_center', 'house_guard']) {
    const pList = assets.getModelParts(protoKey);
    if (pList) {
      const grp = new THREE.Group();
      for (const p of pList) {
        const m = new THREE.Mesh(p.geometry, p.material);
        m.castShadow = !p.isFoliage;
        m.receiveShadow = true;
        grp.add(m);
      }
      tribes.registerModel(protoKey, grp);
    }
  }

  // Reveal initial starting clearing on the Fog of War map!
  fog.reveal(0, 32, 95);

  // Populate multi-slot Start Menu (auto-migrating legacy V2-V8 saves!)
  const initSlots = listSaveSlots();
  hud.setSlotsList(initSlots, activeSlotId);
  placement.spawnSaved(crafting.buildings);
  syncHeldTool();
  spawnWorldEntities(hud.getSelectedEnemyCount());
  water.addLilyRipples(assets.lilyPositions);
  hud.setSaveSummary(getSaveSummary());
  hud.setProgress(100, IS_NAMAQUALAND ? 'Réserve de Namaqualand prête !' : 'La forêt d’Outa est prête !');

  // Auto-resume a specific save slot when redirected across worlds (?world=...&slot=...)
  const urlSlotId = new URLSearchParams(location.search).get('slot');
  if (urlSlotId) {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete('slot');
    history.replaceState(null, '', cleanUrl.toString());
    const targetSave = loadSaveSlot(urlSlotId);
    if (targetSave && (targetSave.worldId ?? 'outa') === ACTIVE_WORLD_ID) {
      setTimeout(() => {
        hud.hideStartMenu();
        loadSlotAndEnter(urlSlotId);
      }, 280);
    }
  }

  // If opened with ?join=OUTA-XXXX invite link, prefill multiplayer modal automatically!
  const urlJoinCode = new URLSearchParams(location.search).get('join');
  if (urlJoinCode) {
    setTimeout(() => mpModal.open(urlJoinCode), 250);
  }

  // Automated QA & inspection helpers
  (window as unknown as Record<string, unknown>).__OUTA__ = {
    state,
    crafting,
    tribes,
    voxelBlocks,
    mp,
    teleport: (x: number, z: number, yaw = Math.PI, pitch = 0.22, dist = 10) => {
      player.camYaw = yaw;
      player.camPitch = pitch;
      player.setZoomDist(dist);
      player.teleport(x, z);
    },
    setPlayerYaw: (y: number) => {
      player.yaw = y;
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
    openCraft: (tab?: 'tools' | 'recipes' | 'trades' | 'village') => {
      if (tab === undefined && craftUi.isOpen()) craftUi.close();
      else craftUi.open(tab);
    },
    openCrateDemo: () => {
      const crate = crafting.buildings.find((b) => RECIPE_MAP[b.recipeId]?.isStorageCrate);
      if (crate) {
        craftUi.openCrate(crate.uid, 'Caisse de stockage');
        return true;
      }
      return false;
    },
    openMii: (open = true) => {
      if (open) miiCreator.open(activeMiiConfig);
      else miiCreator.close();
    },
    setMiiPreset: (label: string) => miiCreator.applyPresetByLabel(label),
    applyMiiConfig: (cfg: Partial<MiiConfig>) => {
      applyHeroConfig({ ...activeMiiConfig, ...cfg }, null);
    },
    openMp: (open = true, code?: string) => {
      if (open) mpModal.open(code);
      else mpModal.close();
    },
    hostRoom: (customCode?: string) => {
      if (isMenuActive) {
        isMenuActive = false;
        hud.hideStartMenu();
      }
      if (!activeSlotId) {
        activeSlotId = createSlotId();
        activeSlotName = 'Salon Multi';
      }
      return mp.hostRoom(customCode);
    },
    joinRoom: (code: string) => {
      if (isMenuActive) {
        isMenuActive = false;
        hud.hideStartMenu();
      }
      return mp.joinRoom(code);
    },
    sendChat: (txt: string) => mp.sendChat(txt),
    toggleBlocks: (force?: boolean) => toggleBlockMode(force),
    selectBlock: (blockId: string) => {
      voxelBlocks.selectedBlockId = blockId;
    },
    placeBlock: () => placeVoxelBlock(),
    breakBlock: () => breakVoxelBlock(),
    saveAndQuit: () => saveAndQuitToMenu(),
    getSlots: () => listSaveSlots(),
    loadSlot: (id: string) => loadSlotAndEnter(id),
    teleportToAnimal: (kind: AnimalKind) => {
      const a = tribes.animals.find((x) => x.kind === kind);
      if (!a) return false;
      player.camYaw = 0;
      player.camPitch = 0.25;
      player.setZoomDist(7.5);
      player.teleport(a.x, a.z + 5.5);
      return true;
    },
    toggleMap: () => minimap.toggleExpand(),
    setEnemyTribes: (n: number) => {
      hud.setSelectedEnemyCount(n);
      spawnWorldEntities(n);
    },
    harvest: () => performContextAction(),
    spawnDemoVillage: () => {
      const items: [string, number, number, number][] = [
        ['build_town_center', 0, 42, Math.PI],
        ['build_sawmill', -11, 38, -2.7],
        ['build_workshop', -11.5, 29, -2.4],
        ['build_table', -4.8, 36.2, 0.2],
        ['build_bench', -2.6, 36.8, -0.1],
        ['build_crate', -4.2, 32.5, 0.2],
        ['build_lantern', -4.8, 34.5, 0],
        ['build_herb_hut', 5.2, 36.5, 0.2],
        ['build_guard_post', 9.2, 31.0, -0.3],
        ['build_rampart_wood', -6.5, 24.5, 0],
        ['build_rampart_gate', 0, 24.0, 0],
        ['build_rampart_stone', 6.5, 24.5, 0],
      ];
      for (const [id, bx, bz, ry] of items) {
        const def = RECIPE_MAP[id];
        if (!def) continue;
        const rec = crafting.addPlacedBuilding(id, bx, bz, ry);
        placement.instantiate(rec, def, true);
        spawnVillagersForBuilding(rec, def);
      }
      craftUi.render();
      return crafting.buildings.length;
    },
    upgradeBuildingByRecipe: (recipeId: string, level: 2 | 3 = 3, instant = false) => {
      const b = crafting.buildings.find((x) => x.recipeId === recipeId);
      const r = b ? RECIPE_MAP[b.recipeId] : null;
      if (!b || !r) return false;
      b.level = level;
      if (instant) {
        b.buildProgress = 1;
        placement.remove(b.uid);
        placement.instantiate(b, r, true);
      } else {
        placement.beginUpgrade(b);
      }
      return true;
    },
    spawnDemoHarbor: (x = 18, z = 72) => {
      const harborDef = RECIPE_MAP['build_harbor'];
      const boatDef = RECIPE_MAP['build_boat'];
      if (harborDef) {
        const hRec = crafting.addPlacedBuilding('build_harbor', x, z, Math.PI * 0.15);
        placement.instantiate(hRec, harborDef, true);
      }
      if (boatDef) {
        const bRec = crafting.addPlacedBuilding('build_boat', x + 5.2, z + 3.5, Math.PI * 0.35);
        placement.instantiate(bRec, boatDef, true);
      }
      craftUi.render();
      return true;
    },
    openDiplomacy: (open = true) => {
      if (open) diplomacyModal.open(tribes.enemyTribes);
      else diplomacyModal.close();
    },
    setWaypoint: (x: number, z: number) => {
      minimap.setWaypoint(x, z);
    },
    clearWaypoint: () => {
      minimap.clearWaypoint();
    },
    zoomMinimap: (dir: 'in' | 'out') => {
      if (dir === 'in') minimap.zoomIn();
      else minimap.zoomOut();
      return minimap.getSpanMeters();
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
    enter: (enemyCount?: number) => {
      const n = enemyCount ?? hud.getSelectedEnemyCount();
      isMenuActive = false;
      hud.setSelectedEnemyCount(n);
      if (!activeSlotId) {
        activeSlotId = createSlotId();
        activeSlotName = `Aventure #${listSaveSlots().length + 1}`;
      }
      spawnWorldEntities(n);
      syncHeldTool();
      saveActiveSlot();
      hud.hideStartMenu();
    },
    openMenu: () => {
      isMenuActive = true;
      hud.openStartMenu(getSaveSummary(), listSaveSlots(), activeSlotId);
    },
    isMenuOpen: () => isMenuActive,
    setRainbow: (v: number) => {
      state.rainbowStrength = v;
    },
    setQuality: (q: QualityId) => {
      applyQuality(q);
      hud.syncDrawerUi();
    },
    setOutlines: (on: boolean) => setToonOutlinesEnabled(on),
    getOutlines: () => isToonOutlinesEnabled(),
    setAo: (on: boolean) => {
      state.aoEnabled = on;
      hud.syncDrawerUi();
    },
    setGodRays: (on: boolean) => {
      state.godRaysEnabled = on;
      hud.syncDrawerUi();
    },
    getStats: () => ({
      heroLoaded,
      heroMode: activeMiiConfig.mode,
      heroName: activeMiiConfig.name,
      hp: crafting.hp,
      maxHp: crafting.maxHp,
      level: crafting.playerLevel,
      tools: crafting.tools.length,
      equippedTool: crafting.getEquippedTool()?.def.id ?? null,
      villagers: tribes.villagers.filter((v) => v.tribeId === 0).length,
      enemyUnits: tribes.villagers.filter((v) => v.tribeId > 0).length,
      animals: tribes.animals.length,
      enemyTribes: tribes.totalEnemyTribes,
      aliveTribes: tribes.getAliveEnemyCount(),
      blocks: voxelBlocks.blocks.length,
      mpPeers: mp.remotePlayers.size,
      mpCode: mp.roomCode,
      slots: listSaveSlots().length,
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
      waypoint: minimap.waypoint,
      minimapSpan: minimap.getSpanMeters(),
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
      const minScale = state.quality === 'eco_plus' ? 0.55 : 0.68;
      if (fpsSmooth < 29 && dprScale > minScale) {
        dprScale = Math.max(minScale, dprScale - 0.12);
        syncRendererSize(false);
      } else if (fpsSmooth > 52 && dprScale < 1.0) {
        dprScale = Math.min(1.0, dprScale + 0.08);
        syncRendererSize(false);
      }
    }

    // V18: 15 real-time minutes DAY (06:00–18:00 = 900 s), 3 real-time minutes NIGHT (18:00–06:00 = 180 s)!
    if (state.autoTime && !state.photoMode) {
      const isDaytime = state.timeOfDay >= 6 && state.timeOfDay < 18;
      const speedHoursPerSec = isDaytime ? 12 / 900 : 12 / 180;
      state.timeOfDay = (state.timeOfDay + speedHoursPerSec * dt) % 24;
    }

    // V18: Automatic evolving weather (no manual weather controls!)
    if (!state.photoMode) {
      weatherAutoTimer -= dt;
      if (weatherAutoTimer <= 0) {
        weatherAutoTimer = 75 + Math.random() * 65;
        const wasRain = state.weather === 'rain';
        const r = Math.random();
        const nextW: WorldState['weather'] =
          r < 0.45 ? 'clear' : r < 0.72 ? 'breeze' : r < 0.86 ? 'fog' : 'rain';
        state.weather = nextW;
        if (wasRain && nextW !== 'rain') state.rainbowStrength = 1.0;
      }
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

    crafting.update(dt);
    player.speedMult = boardingBoatUid ? 1.85 : crafting.speedBoostTimer > 0 ? 1.45 : 1.0;

    // Gentle passive healing near any player campfire or placed bench!
    if (crafting.hp < crafting.maxHp && !gameEnded) {
      const nearRest = crafting.buildings.some(
        (b) =>
          (b.recipeId === 'build_campfire' || b.recipeId === 'build_bench') &&
          Math.hypot(b.x - player.position.x, b.z - player.position.z) < 5.5
      );
      if (nearRest) {
        healAccum += dt * 4.0;
        if (healAccum >= 1) {
          const amt = Math.floor(healAccum);
          healAccum -= amt;
          crafting.heal(amt);
        }
      }
    }

    const prevPx = player.position.x;
    const prevPz = player.position.z;
    sky.update(dt, elapsed, player.position, state, scene, preset.fogDensityMult);
    player.update(dt, elapsed, sky.colors.dayFactor, state.snowAmount);

    // Keep player riding cleanly atop their steerable Fishing Boat!
    if (boardingBoatUid) {
      const wy = getWaterSurfaceHeight(player.position.x, player.position.z);
      const ty = getTerrainHeight(player.position.x, player.position.z);
      if (wy === null || ty > wy + 0.14) {
        player.position.x = prevPx;
        player.position.z = prevPz;
      }
      const bwy = getWaterSurfaceHeight(player.position.x, player.position.z) ?? player.position.y;
      const bob = Math.sin(elapsed * 2.4) * 0.06;
      placement.moveBoat(boardingBoatUid, player.position.x, player.position.z, player.yaw, bob);
      player.position.y = bwy + 0.42 + bob;
      player.rig.root.position.copy(player.position);
    }

    if (isMenuActive) {
      // Serene cinematic orbit framing Outa, pink sakura, bamboo, Poly Haven ferns, bridge & temple ruin!
      const orbitA = Math.sin(elapsed * 0.16) * 0.48;
      const dist = 9.4 + Math.cos(elapsed * 0.11) * 1.1;
      const cx = player.position.x + Math.sin(orbitA) * dist;
      const cz = player.position.z + Math.cos(orbitA) * dist;
      const cy = player.position.y + 2.85 + Math.sin(elapsed * 0.22) * 0.35;
      camera.position.set(cx, cy, cz);
      camera.lookAt(player.position.x * 0.35, player.position.y + 0.65, player.position.z - 8.5);
    }
    const activeFog = scene.fog as THREE.FogExp2 | null;
    player.rig.updateShading(camera, {
      elapsed,
      windStrength: state.windStrength,
      windAngle: state.windAngle,
      velocity: player.velocity,
      sunDir: sky.colors.sunDir,
      sunColor: sky.colors.sunColor,
      dayFactor: sky.colors.dayFactor,
      snowAmount: state.snowAmount,
      fogColor: activeFog ? activeFog.color : sky.colors.fogColor,
      fogDensity: activeFog ? activeFog.density : 0.0023,
      directOutput: state.quality === 'eco' || state.quality === 'eco_plus',
    });
    terrain.update(player.position, preset.viewDistance, state);
    const inWater = Math.min(1, player.waterDepth * 0.85);
    water.update(dt, elapsed, sky.colors, state, (scene.fog as THREE.FogExp2).density, player.position, inWater);
    assets.update(dt, elapsed, player.position, state, preset, sky.colors.dayFactor, sky.colors.sunDir, sky.colors.sunColor);
    stylizedGrass.update(
      elapsed,
      player.position,
      state,
      sky.colors.sunDir,
      sky.colors.sunColor,
      sky.colors.dayFactor,
      activeFog ? activeFog.color : sky.colors.fogColor,
      activeFog ? activeFog.density : 0.0023
    );
    updateToonOutlineUniforms(
      activeFog ? activeFog.color : sky.colors.fogColor,
      activeFog ? activeFog.density : 0.0023,
      sky.colors.dayFactor,
      sky.colors.sunsetFactor
    );
    // Tick 5.0-second player harvest animation & cancel cleanly if player walks away!
    if (activeHarvest) {
      const moved = Math.hypot(player.position.x - activeHarvest.startX, player.position.z - activeHarvest.startZ);
      if (moved > 1.4 || isMenuActive || gameEnded) {
        activeHarvest = null;
        player.rig.workPose = 'none';
        hud.setHarvestProgress(null);
      } else {
        activeHarvest.elapsed += dt;
        activeHarvest.hitTimer -= dt;
        player.rig.workPose = activeHarvest.pose;
        player.yaw = Math.atan2(activeHarvest.node.x - player.position.x, activeHarvest.node.z - player.position.z);
        const rem = Math.max(0, activeHarvest.duration - activeHarvest.elapsed);
        const rd = RESOURCES[activeHarvest.node.resource];
        hud.setHarvestProgress(
          Math.min(1, activeHarvest.elapsed / activeHarvest.duration),
          `${rd.name} · ${rem.toFixed(1)} s`
        );
        if (activeHarvest.hitTimer <= 0) {
          activeHarvest.hitTimer = 0.85;
          sound.playHarvest(
            activeHarvest.node.resource === 'wood'
              ? 'wood'
              : activeHarvest.node.resource === 'stone' || activeHarvest.node.resource === 'flint'
                ? 'stone'
                : activeHarvest.node.resource === 'crystal'
                  ? 'crystal'
                  : 'plant'
          );
          assets.burst(
            new THREE.Vector3(activeHarvest.node.x, activeHarvest.node.y + 0.6, activeHarvest.node.z),
            rd.color,
            5
          );
        }
        if (activeHarvest.elapsed >= activeHarvest.duration) {
          const doneNode = activeHarvest.node;
          activeHarvest = null;
          completePlayerHarvest(doneNode);
        }
      }
    }

    placement.update(dt, elapsed, camera, player.position, player.camYaw, sky.colors.dayFactor, crafting.buildings);
    voxelBlocks.update(elapsed, player.position, player.camYaw, sky.colors.dayFactor);
    mp.update(dt, elapsed);
    particles.update(dt, elapsed, player.position, state, sky.colors.dayFactor, preset.particleScale);
    wildlife.update(elapsed, state, sky.colors.dayFactor, preset.particleScale);
    sound.update(dt, player.position, state, sky.colors.dayFactor);

    // Update fishing bobber & bite trigger
    fishing.update(dt, elapsed, player.position, player.yaw, () => {
      sound.playDiscoverChime();
      hud.showToast('Ça mord !', 'Ferrer maintenant !', 'Appuyez sur E ou le bouton Ferrer', 2.4);
    });

    // Update wildlife hunting, autonomous AoE villagers & rival AI tribes (paused while browsing Start Menu!)
    if (!isMenuActive) {
      // V18: Friendly archer watchtowers fire defensive golden arrows at hostile raiders!
      const towers = crafting.buildings
        .filter((b) => (b.buildProgress ?? 1) >= 1 && RECIPE_MAP[b.recipeId]?.isArcherTower)
        .map((b) => ({ uid: b.uid, x: b.x, z: b.z, level: placement.getBuildingVisualLevel(b.uid) }));
      if (towers.length > 0) {
        tribes.fireFriendlyTowers(
          dt,
          towers,
          (hx, hy, hz, col) => assets.burst(new THREE.Vector3(hx, hy, hz), col, 8),
          () => {
            crafting.addResource('flint', 1);
            crafting.addResource('wood', 1);
            crafting.gainPlayerXp(30);
          }
        );
      }
      tribes.update(dt, elapsed, camera, player.position, assets.harvestNodes, {
        onVillagerDeposit: (res, qty, _role, vx, vz) => {
          crafting.addResource(res, qty);
          assets.burst(new THREE.Vector3(vx, player.position.y + 0.5, vz), RESOURCES[res].color, 5);
          if (craftUi.isOpen()) craftUi.render();
        },
        onPlayerHit: (rawDmg, attackerLabel) => {
          if (gameEnded) return;
          const { actual, dead } = crafting.damage(rawDmg);
          sound.playHarvest('stone');
          assets.burst(player.position, '#ef5368', 10);
          if (dead) {
            gameEnded = true;
            hud.showEndScreen('defeat', {
              level: crafting.playerLevel,
              villagers: tribes.villagers.filter((v) => v.tribeId === 0).length,
              buildings: crafting.buildings.length,
              enemyTotal: tribes.totalEnemyTribes,
            });
          } else {
            hud.showToast('Attaque !', `-${actual} PV (${attackerLabel})`, `PV restants : ${Math.ceil(crafting.hp)}/${crafting.maxHp}`, 1.2);
          }
        },
        onRaidAlert: (tribeName) => {
          hud.showToast('Alerte raid !', tribeName, 'Escouade ennemie en route vers votre Centre du Village !', 3.4);
        },
        getPlayerTownCenter: () => {
          const tc = crafting.getTownCenter();
          return tc && (tc.buildProgress ?? 1) >= 1 ? { uid: tc.uid, x: tc.x, z: tc.z } : undefined;
        },
        onTownCenterHit: (uid, dmg, label) => {
          if (gameEnded) return;
          const res = crafting.damageBuilding(uid, dmg);
          if (res.rec) assets.burst(new THREE.Vector3(res.rec.x, player.position.y + 2.0, res.rec.z), '#f05668', 8);
          if (res.destroyed && res.isTownCenter) {
            placement.remove(uid);
            tribes.removeVillagersByBuilding(uid);
            gameEnded = true;
            hud.showEndScreen('defeat', {
              level: crafting.playerLevel,
              villagers: tribes.villagers.filter((v) => v.tribeId === 0).length,
              buildings: crafting.buildings.length,
              enemyTotal: tribes.totalEnemyTribes,
            });
          } else if (res.rec && Math.random() < 0.25) {
            hud.showToast('Centre attaqué !', label, `${Math.round(res.rec.hp ?? 0)}/${res.rec.maxHp ?? 600} PV restants`, 1.4);
          }
        },
        getBuildingLevel: (uid) => placement.getBuildingVisualLevel(uid),
      });
    }

    // Detect contextual action priority (boat > diplomacy > attack > crate > usable > upgrade > fish > harvest)
    if (!isMenuActive && !placement.activeRecipe && !voxelBlocks.buildMode && !state.photoMode && !gameEnded) {
      currentTarget = tribes.findNearestTarget(player.position.x, player.position.z, 5.2);
      currentBoatUid = !boardingBoatUid ? findNearestBoat(player.position.x, player.position.z, 6.2) : null;
      const nearPeaceHq = tribes.enemyTribes.find(
        (t) => t.alive && t.relation !== 'war' && Math.hypot(t.hqX - player.position.x, t.hqZ - player.position.z) < 9.5
      );
      currentDiplomacyTribeId = nearPeaceHq ? nearPeaceHq.id : null;
      currentCrate = findNearestCrate(player.position.x, player.position.z, 4.4);
      currentUsable = findNearestUsable(player.position.x, player.position.z, 4.6);
      currentUpgradeBuilding = findNearestUpgradeable(player.position.x, player.position.z, 5.6);
      const eq = crafting.getEquippedTool();
      canCastFishSpot = eq?.def.canFish ? fishing.canCastNear(player.position.x, player.position.z, player.yaw) : null;
      currentHarvestNode = boardingBoatUid ? null : assets.findNearestHarvestNode(player.position.x, player.position.z, elapsed, 5.4);
      const showRing =
        !boardingBoatUid &&
        !currentTarget &&
        !currentBoatUid &&
        !currentDiplomacyTribeId &&
        !currentCrate &&
        !currentUsable &&
        !currentUpgradeBuilding &&
        fishing.phase === 'idle' &&
        !canCastFishSpot &&
        currentHarvestNode;
      assets.setHighlightedNode(showRing ? currentHarvestNode : null, elapsed);
    } else {
      currentTarget = null;
      currentBoatUid = null;
      currentDiplomacyTribeId = null;
      currentCrate = null;
      currentUsable = null;
      currentUpgradeBuilding = null;
      canCastFishSpot = null;
      currentHarvestNode = null;
      assets.setHighlightedNode(null, elapsed);
    }

    const { newlyDiscovered, newlySpecies } = isMenuActive
      ? { newlyDiscovered: null, newlySpecies: null }
      : exploration.update(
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

    // Progressive Fog of War reveal around player, buildings, Town Center & villagers!
    if (!isMenuActive) {
      fog.reveal(player.position.x, player.position.z, 78);
    }

    hudTick += dt;
    if (hudTick >= 0.06) {
      hud.update(hudTick, fpsSmooth);

      // Update floating directional Waypoint arrow (auto-clear upon arrival < 10m!)
      if (minimap.waypoint) {
        const dWp = Math.hypot(minimap.waypoint.x - player.position.x, minimap.waypoint.z - player.position.z);
        if (dWp < 10 && !isMenuActive) {
          minimap.clearWaypoint();
          sound.playDiscoverChime();
          hud.showToast('Arrivé !', 'Repère atteint', 'Vous êtes à destination', 2.2);
          hud.updateWaypointArrow(null, player.position.x, player.position.z, player.camYaw);
        } else {
          hud.updateWaypointArrow(minimap.waypoint, player.position.x, player.position.z, player.camYaw);
        }
      } else {
        hud.updateWaypointArrow(null, player.position.x, player.position.z, player.camYaw);
      }

      for (const b of crafting.buildings) {
        fog.reveal(b.x, b.z, RECIPE_MAP[b.recipeId]?.isTownCenter ? 88 : 48);
      }
      for (const v of tribes.villagers) {
        if (v.tribeId === 0) fog.reveal(v.x, v.z, 40);
      }

      const friendlyCount = tribes.villagers.filter((v) => v.tribeId === 0).length;
      const aliveEnemies = tribes.getAliveEnemyCount();
      const hasTC = Boolean(crafting.getTownCenter());
      const eq = crafting.getEquippedTool();
      hud.setEquippedWeaponIcon(eq?.def.id ?? null, Boolean(currentTarget));
      hud.updateVitals(
        crafting.hp,
        crafting.maxHp,
        crafting.playerLevel,
        friendlyCount,
        aliveEnemies,
        tribes.totalEnemyTribes,
        crafting.playerXp / crafting.playerXpNeeded(),
        crafting.getResourceCount('crystal'),
        eq?.def.id ?? 'fist'
      );
      minimap.setObjective(
        !hasTC
          ? 'Bâtir le Centre du Village'
          : aliveEnemies > 0
            ? `Clans actifs : ${aliveEnemies} (troc / guerre)`
            : 'Explorer les 4 biomes'
      );

      const hasShield = crafting.tools.some((t) => t.toolId === 'tool_shield');
      const bestFood = crafting.getBestFood();
      const foodCount = bestFood ? crafting.getResourceCount(bestFood) : 0;
      hud.updateHotbar(
        eq?.def.id ?? null,
        eq?.def.name ?? 'Mains',
        eq?.inst.durability ?? 0,
        eq?.inst.maxDurability ?? 1,
        hasShield,
        bestFood,
        foodCount
      );

      if (fishing.phase === 'bite') {
        hud.setContextAction('bite', 'Ferrer !', '#42d8ff', 'fish');
      } else if (fishing.phase === 'waiting') {
        hud.setContextAction('fish', 'Relever', '#42d8ff', 'tool_rod');
      } else if (boardingBoatUid) {
        if (canCastFishSpot && eq?.def.canFish) {
          hud.setContextAction('fish', 'Pêcher (2×)', '#42d8ff', 'tool_rod');
        } else {
          hud.setContextAction('disembark', 'Débarquer', '#56d6e6', 'boat');
        }
      } else if (currentBoatUid) {
        hud.setContextAction('boat', 'Embarquer', '#56d6e6', 'boat');
      } else if (currentDiplomacyTribeId !== null) {
        hud.setContextAction('diplomacy', 'Troc / Clans', '#f4c668', 'peace');
      } else if (currentTarget) {
        hud.setContextAction('attack', `Attaquer · ${currentTarget.label}`, '#ef5368', eq?.def.id ?? 'fist');
      } else if (currentCrate) {
        hud.setContextAction('crate', 'Ouvrir caisse', '#f4c668', 'crate');
      } else if (currentUsable) {
        const uR = currentUsable.recipe;
        if (uR.isUsable === 'bench') hud.setContextAction('bench', 'Se reposer (+PV)', '#56df94', 'bench');
        else if (uR.isUsable === 'table') hud.setContextAction('table', 'Banquet (+PV)', '#ffcf40', 'table');
        else if (uR.isWorkshop) hud.setContextAction('workshop', `Ouvrir ${uR.name}`, '#e5a858', uR.id === 'build_sawmill' ? 'sawmill' : 'workshop');
      } else if (currentUpgradeBuilding) {
        const upgR = RECIPE_MAP[currentUpgradeBuilding.recipeId];
        const nextLvl = (currentUpgradeBuilding.level ?? 1) + 1;
        hud.setContextAction('upgrade', `Améliorer · ${upgR?.name ?? 'Bât.'} Nv.${nextLvl}`, '#3ce0aa', 'trophy');
      } else if (canCastFishSpot) {
        hud.setContextAction('fish', 'Pêcher', '#42d8ff', 'tool_rod');
      } else if (currentHarvestNode && !activeHarvest) {
        const rd = RESOURCES[currentHarvestNode.resource];
        hud.setContextAction('harvest', `Récolter · ${rd.shortName} (5s)`, rd.color, currentHarvestNode.resource);
      } else {
        hud.setContextAction(null, null);
      }

      const remoteList = Array.from(mp.remotePlayers.values()).map((r) => ({
        x: r.group.position.x,
        z: r.group.position.z,
        name: r.name,
      }));
      minimap.render(
        player.position.x,
        player.position.z,
        player.yaw,
        elapsed,
        state.teamColor,
        fog,
        crafting.buildings,
        tribes.villagers,
        tribes.animals,
        tribes.enemyTribes,
        remoteList
      );

      craftUi.updatePlacementBar(placement.activeRecipe?.name ?? null, placement.canPlace);
      const selBlk = BLOCK_DEF_MAP[voxelBlocks.selectedBlockId];
      craftUi.updateBlockBar(
        voxelBlocks.buildMode,
        voxelBlocks.selectedBlockId,
        voxelBlocks.heightOffset,
        Boolean(voxelBlocks.targetBreakId),
        Boolean(selBlk && crafting.canSpendCost(selBlk.cost))
      );
      craftUi.updateBuffPill(crafting.speedBoostTimer);
      hudTick = 0;
    }

    const weatherDamp = state.weather === 'rain' ? 0.35 : state.weather === 'fog' ? 0.6 : 1.0;
    sunbeams.update(elapsed, sky.colors.dayFactor, sky.colors.sunsetFactor, weatherDamp, player.position.y);
    if (!miiCreator.isOpen()) {
      postPipeline.render(camera, sky.colors.sunDir, sky.colors.sunColor, sky.colors.dayFactor, sky.colors.sunsetFactor, weatherDamp, {
        aoEnabled: state.aoEnabled && preset.aoEnabled,
        bloomEnabled: preset.bloomEnabled,
        godRaysEnabled: state.godRaysEnabled && preset.godRaysEnabled,
        directFallback: state.quality === 'eco',
        bypassComposer: state.quality === 'eco_plus',
      });
    }
  };

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error(err);
  const label = document.getElementById('progress-label');
  if (label) label.textContent = `Erreur : ${err?.message || err}`;
});
