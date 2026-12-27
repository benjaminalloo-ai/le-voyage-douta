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
import { TerrainSystem } from './world/terrainSystem';
import { SkySystem } from './environment/skySystem';
import { SunbeamSystem } from './environment/sunbeams';
import { WaterSystem } from './water/waterSystem';
import { AtmosphereParticles } from './environment/particles';
import { WildlifeSystem } from './environment/wildlife';
import { WorldAssets, type HarvestNode } from './world/assetsAndProps';
import { BuildPlacementManager } from './world/buildPlacement';
import { PlayerController } from './player/playerController';
import { SoundEngine } from './gameplay/audio';
import { ExplorationSystem } from './gameplay/exploration';
import { CraftingSystem, type PlacedBuildingRecord } from './gameplay/craftingSystem';
import { FishingSystem } from './gameplay/fishing';
import { TribeAndWildlifeSystem, type TargetableInfo } from './gameplay/tribeAndWildlife';
import { GameHUD } from './ui/hud';
import { CraftUI } from './ui/craftUi';
import { GtaMinimap } from './ui/minimap';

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
  const veryWeakHardware = isMobile && (deviceMem <= 2 || cores <= 2);
  const weakHardware = isMobile && cores <= 4;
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
    const minDpr = state.quality === 'eco_plus' ? 0.6 : 0.75;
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
    sky.sunLight.castShadow = preset.shadowsEnabled;
    if (sky.sunLight.shadow.mapSize.x !== preset.shadowMapSize) {
      sky.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      sky.sunLight.shadow.map?.dispose();
      sky.sunLight.shadow.map = null;
    }
    state.dofEnabled = preset.dofEnabled;
    state.aoEnabled = preset.aoEnabled;
    state.godRaysEnabled = preset.godRaysEnabled;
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
  const terrain = new TerrainSystem();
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

  const sound = new SoundEngine();
  const exploration = new ExplorationSystem();
  const crafting = new CraftingSystem();
  const fishing = new FishingSystem(scene);
  const tribes = new TribeAndWildlifeSystem(scene);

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
  let isMenuActive = true;
  let currentHarvestNode: HarvestNode | null = null;
  let currentTarget: TargetableInfo | null = null;
  let currentCrate: PlacedBuildingRecord | null = null;
  let canCastFishSpot: { x: number; z: number; y: number } | null = null;
  let gameEnded = false;
  let healAccum = 0;
  let heroLoaded = false;

  const getSaveSummary = () => {
    const hasProgress = crafting.buildings.length > 0 || crafting.playerLevel > 1 || exploration.discovered.size > 1;
    if (!hasProgress) return null;
    return {
      level: crafting.playerLevel,
      buildings: crafting.buildings.length,
      discovered: exploration.discovered.size,
    };
  };

  const syncHeldTool = () => {
    const eq = crafting.getEquippedTool();
    player.rig.setHeldTool(eq?.def.modelKey ?? null);
  };

  const spawnVillagersForBuilding = (rec: PlacedBuildingRecord, recipe: CraftRecipe) => {
    if (!recipe.spawnsRole) return;
    const n = recipe.spawnsCount ?? 1;
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6;
      const vx = rec.x + Math.cos(a) * 3.8;
      const vz = rec.z + Math.sin(a) * 3.8;
      tribes.spawnVillager(0, recipe.spawnsRole, vx, vz, undefined, rec.uid);
    }
  };

  const spawnWorldEntities = (enemyCount: number) => {
    tribes.clearAll();
    tribes.spawnWildlife();
    tribes.spawnEnemyTribes(enemyCount);
    for (const b of crafting.buildings) {
      const recipe = RECIPE_MAP[b.recipeId];
      if (recipe?.spawnsRole) spawnVillagersForBuilding(b, recipe);
    }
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

  const performContextAction = () => {
    if (placement.activeRecipe) return;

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

    // 2. Attack animal / enemy warrior / enemy tribe totem HQ
    if (currentTarget) {
      player.rig.triggerSwing();
      const dmg = crafting.getMeleeDamage();
      const wear = crafting.getEquippedTool() ? crafting.useEquippedTool(1) : {};
      syncHeldTool();
      sound.playHarvest('stone');
      tribes.attackTarget(currentTarget, dmg, player.position.x, player.position.z, {
        onHitFx: (hx, hy, hz, col) => assets.burst(new THREE.Vector3(hx, hy, hz), col, 14),
        onKillAnimal: (kind) => {
          const meatQty = kind === 'boar' ? 2 : 1;
          const leatherQty = kind === 'boar' ? 2 : 1;
          crafting.addResource('meat', meatQty);
          crafting.addResource('leather', leatherQty);
          const pLvl = crafting.gainPlayerXp(kind === 'boar' ? 36 : 20);
          if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
          else {
            hud.showToast(
              kind === 'boar' ? 'Sanglier chassé !' : 'Lapin chassé !',
              `+${meatQty} Viande · +${leatherQty} Cuir`,
              wear.brokeName ? `${wear.brokeName} s’est brisée` : 'Idéal pour soigner ou bâtir',
              2.6
            );
          }
          if (craftUi.isOpen()) craftUi.render();
        },
        onKillEnemy: () => {
          crafting.addResource('flint', 1);
          crafting.addResource('wood', 2);
          crafting.addResource('meat', 1);
          const pLvl = crafting.gainPlayerXp(42);
          sound.playDiscoverChime();
          if (pLvl) notifyPlayerLevelUp(crafting.playerLevel);
          else hud.showToast('Guerrier vaincu !', '+2 Bois · +1 Silex · +1 Viande', 'Poursuivez vers le totem rival', 2.6);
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
          else hud.showToast('Totem détruit !', `${tribe.name} éliminée !`, `Restantes : ${tribes.getAliveEnemyCount()}`, 4.0);
          if (craftUi.isOpen()) craftUi.render();
          checkVictory();
        },
      });
      if (wear.brokeName) {
        hud.showToast('Outil cassé', wear.brokeName, 'Forgez-en un autre dans Outils', 2.4);
      }
      return;
    }

    // 3. Open nearby Storage Crate
    if (currentCrate) {
      sound.unlock();
      craftUi.openCrate(currentCrate.uid, RECIPE_MAP[currentCrate.recipeId]?.name ?? 'Caisse de stockage');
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

    // 5. Harvest nearest natural node (wood, stone, flint, berry, plant, mushroom, crystal)
    if (!currentHarvestNode) return;
    const node = currentHarvestNode;
    player.rig.triggerSwing();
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
    assets.burst(new THREE.Vector3(node.x, node.y, node.z), def.color, node.resource === 'crystal' ? 24 : 14);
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
  };

  const restartNewGame = (enemyCount: number) => {
    for (const b of [...crafting.buildings]) {
      placement.remove(b.uid);
    }
    crafting.resetForNewGame();
    fishing.cancel();
    gameEnded = false;
    player.teleport(0, 32);
    syncHeldTool();
    spawnWorldEntities(enemyCount);
    craftUi.render();
    hud.showToast(
      'Nouvelle partie',
      enemyCount === 0 ? 'Mode exploration libre' : `${enemyCount} tribu(s) rivale(s)`,
      'Construisez votre village et équipez Outa !',
      3.4
    );
  };

  const hud = new GameHUD(uiRoot, state, player, exploration, {
    onEnter: (enemyCount) => {
      isMenuActive = false;
      sound.unlock();
      requestWakeLock();
      gameEnded = false;
      spawnWorldEntities(enemyCount);
      syncHeldTool();
      if (enemyCount > 0) {
        hud.showToast('Objectif de tribu', `${enemyCount} tribu(s) rivale(s) détectée(s)`, 'Suivez les losanges rouges sur la carte GTA', 4.2);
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
    onReturnToMenu: () => {
      craftUi.close();
      craftUi.closeCrate();
      placement.cancelPlacement();
      fishing.cancel();
      isMenuActive = true;
      hud.openStartMenu(getSaveSummary());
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
        craftUi.closeCrate();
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
    onHarvest: () => performContextAction(),
    onToggleCraft: () => {
      sound.unlock();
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
      player.teleport(poi.x, poi.z);
      if (exploration.discover(poi)) sound.playDiscoverChime();
      hud.showDiscovery(poi);
    },
  });

  // Mount GTA-style Tactical Minimap inside #hud-wrap so photo-mode & left-handed swap work cleanly
  const hudWrap = document.getElementById('hud-wrap') ?? uiRoot;
  const minimap = new GtaMinimap(hudWrap);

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
      spawnVillagersForBuilding(rec, recipe);
      const lvl = crafting.spendAndAward(recipe);
      placement.cancelPlacement();
      sound.playBuild();
      assets.burst(pos, '#f4c668', 28);
      if (lvl.playerLeveledUp) {
        notifyPlayerLevelUp(crafting.playerLevel);
      } else if (lvl.leveledUp) {
        sound.playLevelUp();
        hud.showToast('Construction & Niveau !', `${TRADE_MAP[recipe.trade].name} Nv.${lvl.newLevel}`, `${recipe.name} ajoutée à votre village`, 3.6);
      } else {
        const villagerNote = recipe.spawnsRole
          ? `+${recipe.spawnsCount ?? 1} villageois autonome recruté !`
          : recipe.isStorageCrate
            ? 'Approchez-vous pour déposer vos objets'
            : 'Sauvegardé dans votre village';
        hud.showToast('Construit !', recipe.name, villagerNote, 3.2);
      }
      craftUi.render();
    },
    onCancelPlace: () => placement.cancelPlacement(),
    onTeleportBuilding: (b) => {
      player.teleport(b.x + 5.5, b.z + 5.5);
    },
    onDemolishBuilding: (b) => {
      tribes.removeVillagersByBuilding(b.uid);
      placement.remove(b.uid);
      crafting.removeBuilding(b.uid);
      sound.playHarvest('wood');
      hud.showToast('Retiré', 'Matériaux remboursés', '100 % des ressources rendues au sac', 2.2);
    },
    getFriendlyVillagerCount: () => tribes.villagers.filter((v) => v.tribeId === 0).length,
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (isMenuActive) {
      if (e.code === 'Escape') {
        document.getElementById('controls-modal')?.classList.remove('open');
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
      craftUi.close();
      craftUi.closeCrate();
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
  });

  // Load V5 faithful Hero Outa, tools, villagers, tribe totem & forest animals (68% -> 98%)
  const v5Loader = new GLTFLoader();
  const v5Keys = [
    'hero_outa',
    'tool_stick',
    'tool_spear',
    'tool_axe',
    'tool_pickaxe',
    'tool_rod',
    'villager_unit',
    'tribe_totem',
    'animal_rabbit',
    'animal_boar',
  ];
  for (let i = 0; i < v5Keys.length; i++) {
    const k = v5Keys[i];
    hud.setProgress(68 + Math.round((i / v5Keys.length) * 30), `Chargement : ${k.replace(/_/g, ' ')}…`);
    const gltf = await v5Loader.loadAsync(`./models/${k}.glb`);
    if (k === 'hero_outa') {
      player.rig.attachHeroModel(gltf.scene, state.quality);
      heroLoaded = true;
    } else {
      tribes.registerModel(k, gltf.scene);
      if (k.startsWith('tool_')) {
        player.rig.registerToolModel(k, gltf.scene);
      }
    }
  }
  // Register house_cabin prototype for enemy tribe camps next to their totem HQs
  const cabinParts = assets.getModelParts('house_cabin');
  if (cabinParts) {
    const cabinG = new THREE.Group();
    for (const p of cabinParts) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.castShadow = !p.isFoliage;
      m.receiveShadow = true;
      cabinG.add(m);
    }
    tribes.registerModel('house_cabin', cabinG);
  }

  // Restore saved player-built objects & houses, spawn initial entities & equip Outa's flint spear!
  placement.spawnSaved(crafting.buildings);
  syncHeldTool();
  spawnWorldEntities(hud.getSelectedEnemyCount());
  water.addLilyRipples(assets.lilyPositions);
  hud.setSaveSummary(getSaveSummary());
  hud.setProgress(100, 'La forêt d’Outa est prête !');

  // Automated QA & inspection helpers
  (window as unknown as Record<string, unknown>).__OUTA__ = {
    state,
    crafting,
    tribes,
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
    toggleMap: () => minimap.toggleExpand(),
    setEnemyTribes: (n: number) => {
      hud.setSelectedEnemyCount(n);
      spawnWorldEntities(n);
    },
    harvest: () => performContextAction(),
    spawnDemoVillage: () => {
      const items: [string, number, number, number][] = [
        ['build_cabin', -11, 38, -2.85],
        ['build_crate', -4.2, 32.5, 0.2],
        ['build_lantern', -4.8, 34.5, 0],
        ['build_workbench', -11.5, 31, -2.5],
        ['build_herb_hut', 3.5, 35.5, 0],
        ['build_guard_post', 7.5, 30.5, 0],
        ['build_villa', 15.5, 42.5, 2.75],
      ];
      for (const [id, bx, bz, ry] of items) {
        const def = RECIPE_MAP[id];
        if (!def) continue;
        const rec = crafting.addPlacedBuilding(id, bx, bz, ry);
        placement.instantiate(rec, def);
        spawnVillagersForBuilding(rec, def);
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
    enter: (enemyCount?: number) => {
      const n = enemyCount ?? hud.getSelectedEnemyCount();
      isMenuActive = false;
      hud.setSelectedEnemyCount(n);
      spawnWorldEntities(n);
      syncHeldTool();
      hud.hideStartMenu();
    },
    openMenu: () => {
      isMenuActive = true;
      hud.openStartMenu(getSaveSummary());
    },
    isMenuOpen: () => isMenuActive,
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
      heroLoaded,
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
      const minScale = state.quality === 'eco_plus' ? 0.62 : 0.72;
      if (fpsSmooth < 29 && dprScale > minScale) {
        dprScale = Math.max(minScale, dprScale - 0.12);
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

    crafting.update(dt);
    player.speedMult = crafting.speedBoostTimer > 0 ? 1.45 : 1.0;

    // Gentle passive healing near any player campfire!
    if (crafting.hp < crafting.maxHp && !gameEnded) {
      const nearFire = crafting.buildings.some(
        (b) => b.recipeId === 'build_campfire' && Math.hypot(b.x - player.position.x, b.z - player.position.z) < 5.5
      );
      if (nearFire) {
        healAccum += dt * 4.0;
        if (healAccum >= 1) {
          const amt = Math.floor(healAccum);
          healAccum -= amt;
          crafting.heal(amt);
        }
      }
    }

    sky.update(dt, elapsed, player.position, state, scene, preset.fogDensityMult);
    player.update(dt, elapsed, sky.colors.dayFactor, state.snowAmount);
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
      fogDensity: activeFog ? activeFog.density : 0.002,
      directOutput: false,
    });
    terrain.update(player.position, preset.viewDistance, state);
    const inWater = Math.min(1, player.waterDepth * 0.85);
    water.update(dt, elapsed, sky.colors, state, (scene.fog as THREE.FogExp2).density, player.position, inWater);
    assets.update(dt, elapsed, player.position, state, preset, sky.colors.dayFactor);
    placement.update(elapsed, player.position, player.camYaw, sky.colors.dayFactor);
    particles.update(dt, elapsed, player.position, state, sky.colors.dayFactor, preset.particleScale);
    wildlife.update(elapsed, state, sky.colors.dayFactor, preset.particleScale);
    sound.update(dt, player.position, state, sky.colors.dayFactor);

    // Update fishing bobber & bite trigger
    fishing.update(dt, elapsed, player.position, player.yaw, () => {
      sound.playDiscoverChime();
      hud.showToast('Ça mord !', 'Ferrer maintenant !', 'Appuyez sur E ou le bouton Ferrer', 2.4);
    });

    // Update wildlife hunting, autonomous AoE villagers & rival AI tribes (paused while browsing Start Menu!)
    if (!isMenuActive) tribes.update(dt, elapsed, camera, player.position, assets.harvestNodes, {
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
        hud.showToast('Alerte raid !', tribeName, 'Un guerrier ennemi marche vers votre village !', 3.4);
      },
    });

    // Detect contextual action priority (bite/fish > attack > crate > cast rod > harvest)
    if (!isMenuActive && !placement.activeRecipe && !state.photoMode && !gameEnded) {
      currentTarget = tribes.findNearestTarget(player.position.x, player.position.z, 5.2);
      currentCrate = findNearestCrate(player.position.x, player.position.z, 4.4);
      const eq = crafting.getEquippedTool();
      canCastFishSpot = eq?.def.canFish ? fishing.canCastNear(player.position.x, player.position.z, player.yaw) : null;
      currentHarvestNode = assets.findNearestHarvestNode(player.position.x, player.position.z, elapsed, 5.4);
      const showRing = !currentTarget && !currentCrate && fishing.phase === 'idle' && !canCastFishSpot && currentHarvestNode;
      assets.setHighlightedNode(showRing ? currentHarvestNode : null, elapsed);
    } else {
      currentTarget = null;
      currentCrate = null;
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

    hudTick += dt;
    if (hudTick >= 0.06) {
      hud.update(hudTick, fpsSmooth);

      const friendlyCount = tribes.villagers.filter((v) => v.tribeId === 0).length;
      const aliveEnemies = tribes.getAliveEnemyCount();
      const eq = crafting.getEquippedTool();
      hud.updateVitals(
        crafting.hp,
        crafting.maxHp,
        crafting.playerLevel,
        friendlyCount,
        aliveEnemies,
        tribes.totalEnemyTribes,
        crafting.playerXp / crafting.playerXpNeeded(),
        crafting.getResourceCount('crystal'),
        eq?.def.id ?? 'sword'
      );
      minimap.setObjective(
        aliveEnemies > 0
          ? `Vaincre les tribus rivales (${aliveEnemies})`
          : 'Explorer la Forêt Ancienne'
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
      } else if (currentTarget) {
        hud.setContextAction('attack', `Attaquer · ${currentTarget.label}`, '#ef5368', 'sword');
      } else if (currentCrate) {
        hud.setContextAction('crate', 'Ouvrir caisse', '#f4c668', 'crate');
      } else if (canCastFishSpot) {
        hud.setContextAction('fish', 'Pêcher', '#42d8ff', 'tool_rod');
      } else if (currentHarvestNode) {
        const rd = RESOURCES[currentHarvestNode.resource];
        hud.setContextAction('harvest', `Récolter · ${rd.shortName}`, rd.color, currentHarvestNode.resource);
      } else {
        hud.setContextAction(null, null);
      }

      minimap.render(
        player.position.x,
        player.position.z,
        player.yaw,
        elapsed,
        crafting.buildings,
        tribes.villagers,
        tribes.animals,
        tribes.enemyTribes
      );

      craftUi.updatePlacementBar(placement.activeRecipe?.name ?? null, placement.canPlace);
      craftUi.updateBuffPill(crafting.speedBoostTimer);
      hudTick = 0;
    }

    const weatherDamp = state.weather === 'rain' ? 0.35 : state.weather === 'fog' ? 0.6 : 1.0;
    sunbeams.update(elapsed, sky.colors.dayFactor, sky.colors.sunsetFactor, weatherDamp, player.position.y);
    postPipeline.render(camera, sky.colors.sunDir, sky.colors.sunColor, sky.colors.dayFactor, sky.colors.sunsetFactor, weatherDamp, {
      aoEnabled: state.aoEnabled && preset.aoEnabled,
      bloomEnabled: preset.bloomEnabled,
      godRaysEnabled: state.godRaysEnabled && preset.godRaysEnabled,
      directFallback: state.quality === 'eco',
      bypassComposer: state.quality === 'eco_plus',
    });
  };

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error(err);
  const label = document.getElementById('progress-label');
  if (label) label.textContent = `Erreur : ${err?.message || err}`;
});
