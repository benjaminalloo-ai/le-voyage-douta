import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  WORLD_HALF,
  getTerrainHeight,
  getTerrainNormal,
  getBiome,
  getPathFactor,
  getWaterSurfaceHeight,
  BRIDGES,
  POINTS_OF_INTEREST,
  WATER_Y_LOW,
  ISLANDS,
  OASIS_CENTER,
  IS_NAMAQUALAND,
} from './terrainMath';
import { seededRng, fbm2D } from '../core/noise';
import type { ColliderCircle, QualityPreset, WorldState } from '../core/types';
import { createVectorFernTexture, createPaintedMossStoneTexture } from './stylizedTextures';
import { attachToonOutline, createInstancedOutline, shouldOutlineWorldPart } from '../core/toonOutline';

import type { ResourceId } from '../core/craftingData';

export interface MeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  name: string;
  isFoliage: boolean;
  isPine: boolean;
  isGrass: boolean;
  isMaple: boolean;
  isFlower: boolean;
  isRock: boolean;
}

export interface HarvestNode {
  id: string;
  resource: ResourceId;
  x: number;
  y: number;
  z: number;
  baseQty: number;
  cooldownUntil: number;
  visualGroup?: THREE.Group;
}

function makeEmberTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,245,190,1)');
  g.addColorStop(0.4, 'rgba(255,140,40,0.85)');
  g.addColorStop(1, 'rgba(255,80,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

interface BurstParticle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

export class WorldAssets {
  public readonly group = new THREE.Group();
  public readonly colliders: ColliderCircle[] = [];
  public readonly cairnGems: THREE.Mesh[] = [];
  public readonly lilyPositions: THREE.Vector3[] = [];
  public readonly harvestNodes: HarvestNode[] = [];
  private readonly modelLibrary = new Map<string, MeshPart[]>();

  private harvestRing: THREE.Mesh;
  private burstPoints: THREE.Points;
  private burstData: BurstParticle[] = [];
  private burstPos: Float32Array;
  private burstCol: Float32Array;
  private burstCursor = 0;

  private foliageMats: THREE.MeshStandardMaterial[] = [];
  private crystalMats: THREE.MeshStandardMaterial[] = [];
  private windowGlassMats: THREE.MeshStandardMaterial[] = [];
  private lanternGlowMats: THREE.MeshStandardMaterial[] = [];
  private grassMeshes: THREE.InstancedMesh[] = [];
  private flowerMeshes: THREE.InstancedMesh[] = [];
  private grassMaxPerVariant = 6900;
  private flowerMaxPerVariant = 1300;
  private placedGrass: number[] = [];
  private placedFlowers: number[] = [];

  private oakMatrices: THREE.Matrix4[] = [];
  private oakPositions: THREE.Vector3[] = [];
  private oakLod0Parts: THREE.InstancedMesh[] = [];
  private oakLod0Outlines: THREE.InstancedMesh[] = [];
  private oakLod1Parts: THREE.InstancedMesh[] = [];
  private scaledScatterMeshes: { mesh: THREE.InstancedMesh; maxCount: number; tier: 'decor' | 'micro' | 'tree' }[] = [];
  private scaledOutlinePairs: { src: THREE.InstancedMesh; out: THREE.InstancedMesh }[] = [];
  private lastDecorScale = -1;
  private lastTreeScale = -1;
  private lastOakUpdateX = 1e9;
  private lastOakUpdateZ = 1e9;
  private lastLodDist = -1;
  private lastViewDist = -1;

  private campfireLight: THREE.PointLight | null = null;
  private heroCryLights: THREE.PointLight[] = [];
  private emberPoints: THREE.Points | null = null;
  private emberSeeds: Float32Array | null = null;
  private campfirePos = new THREE.Vector3(24, 0, 18);

  private sharedUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.5 },
    uWindDir: { value: new THREE.Vector2(1, 0.25) },
    uSnowAmount: { value: 0 },
    uFoliageTint: { value: new THREE.Color(1, 1, 1) },
    uMapleTint: { value: new THREE.Color(1, 1, 1) },
    uPineSnow: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52).normalize() },
    uSunColor: { value: new THREE.Color(0xfff3d4) },
    uDayFactor: { value: 1.0 },
  };

  private baseFoliageColor = new THREE.Color(0xffffff);
  private autumnTint = new THREE.Color(0xee8a2f);
  private springTint = new THREE.Color(0xbff496);
  private summerTint = new THREE.Color(0xffffff);
  private winterTint = new THREE.Color(0xc5d8e5);

  private mapleSpring = new THREE.Color(0xf6c292);
  private mapleSummer = new THREE.Color(0xf0b26a);
  private mapleAutumn = new THREE.Color(0xff7236);
  private mapleWinter = new THREE.Color(0xd2dde8);
  private tmpMaple = new THREE.Color(0xffffff);

  constructor() {
    this.group.name = 'Forest_Assets';

    // Glowing golden ground ring highlighting the nearest harvestable node
    const rg = new THREE.RingGeometry(0.85, 1.15, 28);
    rg.rotateX(-Math.PI / 2);
    this.harvestRing = new THREE.Mesh(
      rg,
      new THREE.MeshBasicMaterial({
        color: 0xffd56a,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.harvestRing.visible = false;
    this.harvestRing.renderOrder = 5;
    this.group.add(this.harvestRing);

    // Lightweight reusable particle pool for harvest & build bursts
    const bCount = 72;
    this.burstPos = new Float32Array(bCount * 3);
    this.burstCol = new Float32Array(bCount * 3);
    for (let i = 0; i < bCount; i++) {
      this.burstPos[i * 3 + 1] = -999;
      this.burstData.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0 });
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(this.burstPos, 3));
    bg.setAttribute('color', new THREE.BufferAttribute(this.burstCol, 3));
    this.burstPoints = new THREE.Points(
      bg,
      new THREE.PointsMaterial({
        map: makeEmberTexture(),
        size: 0.52,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
    );
    this.burstPoints.frustumCulled = false;
    this.group.add(this.burstPoints);
  }

  public getModelParts(key: string): MeshPart[] | undefined {
    return this.modelLibrary.get(key);
  }

  public burst(pos: THREE.Vector3, hexColor: string | number, count = 18): void {
    const col = new THREE.Color(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.burstCursor;
      this.burstCursor = (this.burstCursor + 1) % this.burstData.length;
      const p = this.burstData[idx];
      p.life = 0.001;
      p.maxLife = 0.55 + Math.random() * 0.45;
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.4;
      p.vx = Math.cos(a) * spd;
      p.vy = 2.6 + Math.random() * 3.2;
      p.vz = Math.sin(a) * spd;
      this.burstPos[idx * 3] = pos.x + (Math.random() - 0.5) * 0.6;
      this.burstPos[idx * 3 + 1] = pos.y + 0.6;
      this.burstPos[idx * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.6;
      this.burstCol[idx * 3] = col.r;
      this.burstCol[idx * 3 + 1] = col.g;
      this.burstCol[idx * 3 + 2] = col.b;
    }
    this.burstPoints.geometry.attributes.position.needsUpdate = true;
    this.burstPoints.geometry.attributes.color.needsUpdate = true;
  }

  public findNearestHarvestNode(x: number, z: number, elapsed: number, maxDist = 5.2): HarvestNode | null {
    let best: HarvestNode | null = null;
    let bestSq = maxDist * maxDist;
    for (let i = 0; i < this.harvestNodes.length; i++) {
      const n = this.harvestNodes[i];
      if (elapsed < n.cooldownUntil) continue;
      const dx = n.x - x;
      const dz = n.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = n;
      }
    }
    return best;
  }

  public setHighlightedNode(node: HarvestNode | null, elapsed: number): void {
    if (!node) {
      this.harvestRing.visible = false;
      return;
    }
    this.harvestRing.visible = true;
    this.harvestRing.position.set(node.x, node.y + 0.14, node.z);
    const pulse = 0.92 + Math.sin(elapsed * 5.0) * 0.12;
    this.harvestRing.scale.setScalar(pulse);
  }

  public async loadAndPopulate(
    quality: QualityPreset,
    onProgress: (pct: number, label: string) => void,
    isMobile = false
  ): Promise<void> {
    const loader = new GLTFLoader();
    const maxAniso = isMobile ? 4 : 8;
    const vectorFernTex = createVectorFernTexture(maxAniso);
    const assetNames = IS_NAMAQUALAND
      ? [
          // Drive-imported Namaqualand photogrammetry hero boulder!
          'namaqualand_boulder_drive',
          // Shared crafting, camp, ruins & buildings
          'stone_cairn',
          'campfire_ring',
          'bench_log',
          'wooden_signpost',
          'crystal_node',
          'craft_crate',
          'craft_lantern_post',
          'craft_fence',
          'craft_well',
          'craft_workbench',
          'house_cabin',
          'house_stone',
          'house_villa',
          'house_town_center',
          'house_lumber',
          'house_quarry',
          'house_herbalist',
          'house_fisher',
          'house_guard',
          'house_guard_lv3',
          'house_town_center_lv2',
          'house_town_center_lv3',
          'house_lumber_lv3',
          'house_quarry_lv3',
          'house_herbalist_lv3',
          'house_fisher_lv3',
          'house_sawmill',
          'house_workshop',
          'rampart_wood',
          'rampart_stone',
          'rampart_gate',
          'craft_table',
          'craft_harbor',
          'fishing_boat',
          'house_scaffold',
          'tribe_totem',
          // Namaqualand CC0 & desert-bloom flora/rocks
          'ph_quiver_tree',
          'ph_dead_trunk',
          'ph_desert_boulder',
          'ph_desert_succulent',
          'ph_desert_bush',
          'ph_flower_orange',
          'ph_flower_yellow',
          'ph_dandelion',
          'ph_dry_branches',
          'ph_rock_layered',
          'ph_cliff_face',
          'ph_beach_stones',
          'cactus_saguaro',
          'desert_palm',
          'desert_rock',
          'cliff_rock',
          'berry_bush',
          'grass_clump_1',
          'grass_clump_2',
        ]
      : [
          // Core trees & V1 props (12)
          'oak_lod0',
          'oak_lod1',
          'pine',
          'birch',
          'bush',
          'boulder_1',
          'boulder_2',
          'stump',
          'fallen_log',
          'fern',
          'mushroom_cluster',
          'stone_cairn',
          // Upgraded V2 bridge + 17 V2 Blender nature/story assets (18)
          'wood_bridge',
          'grass_clump_1',
          'grass_clump_2',
          'willow',
          'autumn_maple',
          'cypress',
          'berry_bush',
          'reeds',
          'flower_patch_1',
          'flower_patch_2',
          'water_lily_flower',
          'cliff_rock',
          'river_pebbles',
          'shelf_mushrooms',
          'wooden_signpost',
          'ancient_arch',
          'bench_log',
          'campfire_ring',
          // V3 Crafting, Harvesting & Houses (9 -> total 39!)
          'crystal_node',
          'craft_crate',
          'craft_lantern_post',
          'craft_fence',
          'craft_well',
          'craft_workbench',
          'house_cabin',
          'house_stone',
          'house_villa',
          // V5 Tribe HQ / Guard Post
          'tribe_totem',
          // V6 Ancient Jungle Transformation (7)
          'ancient_jungle_tree',
          'jungle_palm',
          'temple_ruin',
          'rope_bridge',
          'hanging_vines',
          'glow_mushroom',
          'exposed_roots',
          // V7 Poly Haven CC0 Photogrammetry Nature Pack (16) + Bespoke Trees/Flora (3)
          'ph_anthurium',
          'ph_calathea',
          'ph_fern',
          'ph_sorrel_shrub',
          'ph_wild_shrub',
          'ph_ground_weed',
          'ph_moss_patch',
          'ph_flower_yellow',
          'ph_flower_orange',
          'ph_dandelion',
          'ph_moss_stump',
          'ph_dry_branches',
          'ph_dead_trunk',
          'ph_boulder_mossy',
          'ph_rock_layered',
          'ph_cliff_face',
          'sakura_tree',
          'bamboo_grove',
          'mountain_cedar',
          // V11 Activity-Faithful PBR Buildings, Construction Scaffold & Biome Flora (12)
          'house_town_center',
          'house_lumber',
          'house_quarry',
          'house_herbalist',
          'house_fisher',
          'house_guard',
          'house_guard_lv3',
          'house_town_center_lv2',
          'house_town_center_lv3',
          'house_lumber_lv3',
          'house_quarry_lv3',
          'house_herbalist_lv3',
          'house_fisher_lv3',
          'house_sawmill',
          'house_workshop',
          'rampart_wood',
          'rampart_stone',
          'rampart_gate',
          'craft_table',
          'craft_harbor',
          'fishing_boat',
          'house_scaffold',
          'cactus_saguaro',
          'desert_palm',
          'desert_rock',
          'snow_pine',
          'seashell_cluster',
          // V13 CC0 Poly Haven Photogrammetry Pack (12) & Bespoke Blender Trees (2)
          'ph_quiver_tree',
          'ph_desert_boulder',
          'ph_desert_succulent',
          'ph_desert_bush',
          'ph_lambis_shell',
          'ph_beach_stones',
          'ph_coast_rocks',
          'ph_beach_grass',
          'ph_root_cluster',
          'ph_periwinkle',
          'ph_flowering_shrub',
          'ph_stump_alt',
          'jacaranda_tree',
          'alpine_pine_sapling',
        ];

    const loaded = this.modelLibrary;
    loaded.clear();
    for (let i = 0; i < assetNames.length; i++) {
      const name = assetNames[i];
      onProgress(Math.round((i / assetNames.length) * 68), `Chargement : ${name.replace(/_/g, ' ')}…`);
      const gltf = await loader.loadAsync(`./models/${name}.glb`);
      const parts: MeshPart[] = [];
      gltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          const geom = m.geometry.clone();
          m.updateWorldMatrix(true, false);
          geom.applyMatrix4(m.matrixWorld);
          const rawMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
          const mat = rawMat.clone();
          const mName = (m.name + ' ' + (mat.name || '')).toLowerCase();

          const isGrass = name.startsWith('grass_clump') || name === 'ph_beach_grass' || mName.includes('grass_clump');
          const isPhFlower =
            name === 'ph_flower_yellow' ||
            name === 'ph_flower_orange' ||
            name === 'ph_dandelion' ||
            name === 'ph_periwinkle' ||
            name === 'ph_flowering_shrub';
          const isFlower = name.startsWith('flower_patch') || isPhFlower;
          const isSakuraBlossom = name === 'sakura_tree' && mName.includes('blossom');
          const isJacarandaBlossom = name === 'jacaranda_tree' && mName.includes('blossom');
          const isBambooLeaf = name === 'bamboo_grove' && mName.includes('leaf');
          const isCedarNeedle = name === 'mountain_cedar' && mName.includes('needle');
          const isSaplingNeedle = name === 'alpine_pine_sapling' && mName.includes('needle');
          const isQuiverLeaf =
            name === 'ph_quiver_tree' &&
            (mName.includes('leaf') || mName.includes('foliage') || mName.includes('crown') || mName.includes('branch'));
          const isPhPlant =
            name === 'ph_anthurium' ||
            name === 'ph_calathea' ||
            name === 'ph_fern' ||
            name === 'ph_sorrel_shrub' ||
            name === 'ph_wild_shrub' ||
            name === 'ph_ground_weed' ||
            name === 'ph_moss_patch' ||
            name === 'ph_desert_succulent' ||
            name === 'ph_desert_bush' ||
            isQuiverLeaf;
          const isMaple = name === 'autumn_maple' && (mName.includes('maple_canopy') || mName.includes('maple_foliage'));
          const isReeds = name === 'reeds';
          const isPine =
            (mName.includes('pine') && mName.includes('needle')) ||
            mName.includes('cypress_needle') ||
            isCedarNeedle ||
            isSaplingNeedle;
          const isWillowCurtain = mName.includes('willow_curtain') || mName.includes('canopy_willow');
          const isFoliage =
            !isPine &&
            !isGrass &&
            !isMaple &&
            !isFlower &&
            !isSakuraBlossom &&
            !isJacarandaBlossom &&
            (isBambooLeaf ||
              isPhPlant ||
              mName.includes('canopy') ||
              mName.includes('foliage') ||
              mName.includes('sprig') ||
              mName.includes('leaves') ||
              mName.includes('fern') ||
              mName.includes('bush') ||
              isWillowCurtain ||
              isReeds);
          const isRock =
            name === 'ph_boulder_mossy' ||
            name === 'ph_rock_layered' ||
            name === 'ph_cliff_face' ||
            name === 'ph_desert_boulder' ||
            name === 'namaqualand_boulder_drive' ||
            name === 'ph_beach_stones' ||
            name === 'ph_coast_rocks' ||
            mName.includes('rock') ||
            mName.includes('boulder') ||
            mName.includes('cairn_rock') ||
            mName.includes('cliff') ||
            mName.includes('arch_stone') ||
            mName.includes('fire_stone') ||
            mName.includes('bridge_stone');

          const isFern = name === 'fern' || name === 'ph_fern';
          const isJungleAlpha =
            mName.includes('jungle_canopy') ||
            mName.includes('jungle_vines') ||
            mName.includes('temple_vines') ||
            mName.includes('hanging_vines') ||
            mName.includes('palm_frond') ||
            isSakuraBlossom ||
            isJacarandaBlossom ||
            isBambooLeaf ||
            isCedarNeedle ||
            isSaplingNeedle;

          // Replace legacy foreground fern texture with crisp high-res vector Bezier frond
          if (name === 'fern') {
            mat.map = vectorFernTex;
            mat.color.setHex(0xffffff);
            mat.normalMap = null;
          }

          if (mat.alphaTest > 0 || mName.includes('sprig') || isGrass || isWillowCurtain || isFern || isJungleAlpha) {
            mat.alphaTest = isGrass ? 0.42 : name === 'fern' ? 0.32 : isJungleAlpha ? 0.36 : 0.40;
            mat.transparent = false;
            mat.side = THREE.DoubleSide;
            mat.depthWrite = true;
            if ((isGrass || isWillowCurtain || isFern || isJungleAlpha) && mat.map) {
              mat.map.wrapS = THREE.ClampToEdgeWrapping;
              mat.map.wrapT = THREE.ClampToEdgeWrapping;
              mat.map.needsUpdate = true;
            }
          }
          if (isPhPlant || isPhFlower) {
            mat.side = THREE.DoubleSide;
          }
          // Explicitly enforce smooth Linear mipmapped filtering + anisotropy (zero NearestFilter pixelation!)
          for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.emissiveMap]) {
            if (!tex) continue;
            tex.magFilter = THREE.LinearFilter;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.generateMipmaps = true;
            tex.anisotropy = maxAniso;
          }

          const isCrystal = mName.includes('crystal_emerald') || mName.includes('crystal_azure') || mName.includes('crystal_shards');
          const isWindowGlass = mName.includes('_window');
          const isLanternGlow = mName.includes('lantern_glow');
          const isMetal = mName.includes('iron') || mName.includes('tool');

          if (isCrystal) {
            mat.color.setHex(0x28c8ff);
            mat.emissive.setHex(0x1da8ff);
            mat.emissiveIntensity = 1.65;
            mat.roughness = 0.12;
            mat.metalness = 0.15;
            mat.envMapIntensity = 1.5;
            this.crystalMats.push(mat);
          } else if (isWindowGlass) {
            mat.color.setHex(0x304250);
            mat.emissive.setHex(0xff9f28);
            mat.emissiveIntensity = 0.06;
            mat.roughness = 0.14;
            mat.metalness = 0.42;
            mat.envMapIntensity = 1.45;
            this.windowGlassMats.push(mat);
          } else if (mName.includes('glowmush_capsgold')) {
            mat.color.setHex(0xe59c2e);
            mat.emissive.setHex(0xd67c14);
            mat.emissiveIntensity = 0.24;
            mat.roughness = 0.62;
          } else if (mName.includes('glowmush_capblue')) {
            mat.color.setHex(0x3894f5);
            mat.emissive.setHex(0x1f76e0);
            mat.emissiveIntensity = 0.48;
            mat.roughness = 0.60;
          } else if (isLanternGlow) {
            mat.color.setHex(0xffc952);
            mat.emissive.setHex(0xff961e);
            mat.emissiveIntensity = 0.35;
            this.lanternGlowMats.push(mat);
          } else if (isMetal) {
            mat.envMapIntensity = 1.35;
          } else if (isGrass) {
            mat.roughness = 0.72;
            mat.emissive.setHex(0x20380b);
            mat.emissiveIntensity = 0.10;
            this.injectWindAndSeasonShader(mat, name !== 'ph_beach_grass', false, true, false, true, false);
            if (name !== 'ph_beach_grass') this.foliageMats.push(mat);
          } else if (isSakuraBlossom) {
            // Vivid Pixar cherry-blossom pink (prevents blown-out white canopy!)
            mat.color.setHex(0xf490b4);
            mat.roughness = 0.66;
            mat.emissive.setHex(0x5c1c34);
            mat.emissiveIntensity = 0.14;
            this.injectWindAndSeasonShader(mat, false, false, false, false, true, true);
          } else if (isJacarandaBlossom) {
            // Luminous Pixar lavender-violet Jacaranda blossom canopy with warm lilac SSS!
            mat.color.setHex(0xc89eff);
            mat.roughness = 0.64;
            mat.emissive.setHex(0x3c1e66);
            mat.emissiveIntensity = 0.15;
            this.injectWindAndSeasonShader(mat, false, false, false, false, true, true);
          } else if (isFlower) {
            mat.roughness = 0.65;
            mat.emissive.setHex(name === 'ph_periwinkle' ? 0x241d3c : 0x2c2a12);
            mat.emissiveIntensity = 0.10;
            this.injectWindAndSeasonShader(mat, false, false, true, false, isPhFlower, name === 'ph_periwinkle');
          } else if (isMaple) {
            mat.roughness = 0.68;
            mat.emissive.setHex(0x3b1a06);
            mat.emissiveIntensity = 0.10;
            this.injectWindAndSeasonShader(mat, true, false, false, true, false, true);
            this.foliageMats.push(mat);
          } else if (isPhPlant) {
            // Lift dark olive photogrammetry ferns/broadleaves so foreground foliage sings like Kena/BotW!
            const lift = name === 'ph_fern' ? 1.24 : name === 'ph_desert_succulent' || name === 'ph_desert_bush' ? 1.12 : 1.18;
            mat.color.multiplyScalar(lift);
            mat.roughness = 0.66;
            mat.emissive.setHex(name === 'ph_desert_bush' ? 0x2a2614 : 0x223b0d);
            mat.emissiveIntensity = name === 'ph_desert_bush' ? 0.06 : 0.11;
            mat.envMapIntensity = 0.88;
            this.injectWindAndSeasonShader(mat, false, false, name !== 'ph_quiver_tree', false, true, false);
          } else if (isFoliage || isPine) {
            mat.roughness = isPine ? 0.72 : 0.66;
            mat.emissive.setHex(isPine ? 0x13260f : 0x1d350a);
            mat.emissiveIntensity = isPine ? 0.05 : 0.07;
            this.injectWindAndSeasonShader(
              mat,
              isFoliage && !isReeds && !isBambooLeaf,
              isPine,
              isReeds || isFern,
              false,
              isWillowCurtain || isFern || isBambooLeaf || isCedarNeedle || isSaplingNeedle,
              false
            );
            if (isFoliage && !isBambooLeaf) this.foliageMats.push(mat);
          } else if (
            isRock ||
            name === 'ph_moss_stump' ||
            name === 'ph_stump_alt' ||
            name === 'ph_root_cluster' ||
            name === 'ph_dry_branches' ||
            name === 'ph_dead_trunk' ||
            name === 'ph_quiver_tree' ||
            mName.includes('bark') ||
            mName.includes('stump') ||
            mName.includes('log') ||
            mName.includes('bridge') ||
            mName.includes('wood') ||
            mName.includes('bench') ||
            mName.includes('roof') ||
            mName.includes('stone') ||
            mName.includes('crate') ||
            mName.includes('fence')
          ) {
            // Soft stylized satin roughness (0.60 - 0.85, zero chalky flatness or hard plastic!)
            mat.roughness = THREE.MathUtils.clamp(mat.roughness || 0.74, 0.62, 0.84);
            mat.envMapIntensity = isRock ? 0.98 : 0.88;
            if (mat.normalMap) {
              const ns = mName.includes('bark') || name === 'ph_root_cluster' || name === 'ph_stump_alt' ? 1.38 : isRock ? 1.24 : 1.05;
              mat.normalScale.set(ns, ns);
            }
            this.injectSnowShader(mat);
          } else if (name === 'ph_lambis_shell') {
            mat.roughness = 0.42;
            mat.envMapIntensity = 1.15;
          } else {
            mat.roughness = THREE.MathUtils.clamp(mat.roughness || 0.72, 0.60, 0.85);
          }

          parts.push({ geometry: geom, material: mat, name: m.name, isFoliage, isPine, isGrass, isMaple, isFlower, isRock });
        }
      });
      loaded.set(name, parts);
    }

    onProgress(74, IS_NAMAQUALAND ? 'Sculpture des koppies de Namaqualand…' : 'Sculpture des forêts, saules, falaises et ruines…');
    const rng = seededRng(IS_NAMAQUALAND ? 20261229 : 20261226);
    if (IS_NAMAQUALAND) {
      this.populateNamaqualand(loaded, quality, rng, onProgress);
      return;
    }
    const dummy = new THREE.Object3D();

    const isClear = (x: number, z: number, minDistPoi = 8.2): boolean => {
      if (getPathFactor(x, z) > 0.24) return false;
      for (const poi of POINTS_OF_INTEREST) {
        const req = poi.id === 'grand_oak' ? 16 : poi.id === 'travelers_camp' ? 11 : minDistPoi;
        if (Math.hypot(x - poi.x, z - poi.z) < req) return false;
      }
      for (const b of BRIDGES) {
        if (Math.hypot(x - b.x, z - b.z) < 13.5) return false;
      }
      return true;
    };

    // 1. Hero Giant Ancient Oak at Le Chêne Millénaire (-78, -28)
    const heroOakGroup = new THREE.Group();
    const hy = getTerrainHeight(-78, -28);
    heroOakGroup.position.set(-78, hy - 0.15, -28);
    heroOakGroup.scale.setScalar(2.35);
    for (const p of loaded.get('oak_lod0')!) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.castShadow = !p.isFoliage;
      mesh.receiveShadow = true;
      if (shouldOutlineWorldPart(p)) attachToonOutline(mesh, 'prop');
      heroOakGroup.add(mesh);
    }
    this.group.add(heroOakGroup);
    this.colliders.push({ x: -78, z: -28, r: 2.3 });

    // 2. Hero storytelling landmarks
    const placeStatic = (key: string, x: number, z: number, ry: number, scale: number, yOff = -0.08, cast = true) => {
      const g = new THREE.Group();
      const y = getTerrainHeight(x, z);
      g.position.set(x, y + yOff, z);
      g.rotation.y = ry;
      g.scale.setScalar(scale);
      for (const p of loaded.get(key)!) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = cast && !p.isFoliage;
        mesh.receiveShadow = true;
        if (shouldOutlineWorldPart(p)) attachToonOutline(mesh, 'prop');
        g.add(mesh);
      }
      this.group.add(g);
      return y;
    };

    // Ancient Mossy Archway framing the western path (-64, 36)
    placeStatic('ancient_arch', -64, 36, Math.PI * 0.44, 1.18, -0.25, true);
    // Side pillar colliders so Outa walks cleanly THROUGH the arch!
    const archAng = Math.PI * 0.44;
    for (const side of [-3.75, 3.75]) {
      this.colliders.push({
        x: -64 + Math.cos(archAng) * side,
        z: 36 - Math.sin(archAng) * side,
        r: 0.95,
      });
    }

    // Travelers' Campfire clearing (24, 18) with flickering warm light + sparks!
    const campY = placeStatic('campfire_ring', 24, 18, 0.35, 1.12, -0.06, false);
    this.campfirePos.set(24, campY + 0.45, 18);
    this.colliders.push({ x: 24, z: 18, r: 0.95 });
    placeStatic('bench_log', 20.5, 16.5, 1.05, 1.05, -0.06, true);
    placeStatic('bench_log', 27.2, 20.2, -2.0, 1.05, -0.06, true);
    this.colliders.push({ x: 20.5, z: 16.5, r: 0.9 });
    this.colliders.push({ x: 27.2, z: 20.2, r: 0.9 });

    this.campfireLight = new THREE.PointLight(0xff9b40, 2.8, 18, 1.6);
    this.campfireLight.position.set(24, campY + 0.95, 18);
    this.group.add(this.campfireLight);

    // Rising campfire embers
    const eCount = 32;
    const ePos = new Float32Array(eCount * 3);
    this.emberSeeds = new Float32Array(eCount);
    for (let i = 0; i < eCount; i++) {
      this.emberSeeds[i] = Math.random();
      ePos[i * 3] = 24 + (Math.random() - 0.5) * 0.7;
      ePos[i * 3 + 1] = campY + 0.3 + Math.random() * 3.0;
      ePos[i * 3 + 2] = 18 + (Math.random() - 0.5) * 0.7;
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
    this.emberPoints = new THREE.Points(
      eg,
      new THREE.PointsMaterial({
        map: makeEmberTexture(),
        color: 0xffc668,
        size: 0.42,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    this.group.add(this.emberPoints);

    // Viewpoint bench overlooking the roaring Grand Cascade!
    placeStatic('bench_log', -4, -124, Math.atan2(-43 - -4, -136 - -124) + Math.PI / 2, 1.15, -0.05, true);
    this.colliders.push({ x: -4, z: -124, r: 0.8 });

    // Wooden signposts at charming path forks
    for (const [sx, sz, ry] of [
      [4.5, 25, 0.35],
      [-28, 35, 1.8],
      [13, -52, -0.4],
      [-92, 68, 2.2],
      [-48, -42, 1.1],
    ] as [number, number, number][]) {
      placeStatic('wooden_signpost', sx, sz, ry, 1.05, -0.1, true);
      this.colliders.push({ x: sx, z: sz, r: 0.35 });
    }

    // ===== V6 ANCIENT JUNGLE HERO VISTA (framing spawn trail straight toward rope bridge & carved temple ruin!) =====
    // Monumental ancient mossy jungle trees flanking foreground left & right
    const jungleTrees: [number, number, number, number][] = [
      [-10.8, 23.0, 1.05, 0.45],
      [11.4, 22.5, 1.10, 2.35],
      [-15.5, 7.5, 1.18, 1.2],
      [15.2, 6.5, 1.14, -0.8],
      [-12.5, -5.0, 1.22, 0.7],
      [13.0, -6.5, 1.18, 2.9],
      // Valley landmarks
      [-62, -16, 1.32, 0.9],
      [96, -14, 1.28, 2.1],
    ];
    for (const [tx, tz, sc, ry] of jungleTrees) {
      placeStatic('ancient_jungle_tree', tx, tz, ry, sc, -0.35, true);
      this.colliders.push({ x: tx, z: tz, r: 1.55 * sc });
    }

    // Lush arched tropical jungle palms flanking trail, bridge & riverbanks
    const palmSpots: [number, number, number, number][] = [
      [-7.2, 16.5, 1.05, 0.6],
      [8.2, 15.8, 1.08, 2.4],
      [-9.5, 3.8, 1.15, 1.3],
      [9.4, 2.8, 1.12, -1.1],
      [-14.0, 28.5, 0.95, 0.2],
      [14.2, 27.5, 0.92, 3.0],
      // Scatter palms near lake & waterfalls
      [18, 86, 1.12, 1.1],
      [32, 74, 1.05, 2.6],
      [-34, -126, 1.15, 0.8],
      [104, -4, 1.10, 2.0],
      [-66, 26, 1.08, 0.5],
    ];
    for (const [px, pz, sc, ry] of palmSpots) {
      const pwY = getWaterSurfaceHeight(px, pz);
      if (pwY !== null && getTerrainHeight(px, pz) < pwY + 0.18) continue;
      placeStatic('jungle_palm', px, pz, ry, sc, -0.22, true);
      this.colliders.push({ x: px, z: pz, r: 0.45 * sc });
    }

    // Monumental Carved Ancient Temple Ruin straight down the sunlit trail (+ distant second ruin!)
    placeStatic('temple_ruin', 0.0, 1.5, 0.04, 1.08, -0.38, true);
    this.colliders.push({ x: -2.9, z: 1.5, r: 1.05 });
    this.colliders.push({ x: 2.9, z: 1.5, r: 1.05 });
    placeStatic('temple_ruin', -14.0, -28.0, 0.42, 0.92, -0.35, true);
    placeStatic('temple_ruin', 112.0, -16.0, -0.55, 0.95, -0.35, true);

    // Sagging Rope & Plank Suspension Bridge leading directly toward the temple ruin!
    placeStatic('rope_bridge', 0.0, 12.2, 0.02, 1.0, 0.48, true);

    // Draped overhead vine curtains framing the vista cleanly without obscuring sunbeams
    placeStatic('hanging_vines', -8.8, 21.0, 0.35, 1.05, 8.8, false);
    placeStatic('hanging_vines', 9.2, 20.5, -0.32, 1.0, 9.0, false);

    // Twisting exposed mossy roots hugging the warm ochre dirt path
    placeStatic('exposed_roots', -1.8, 25.0, 0.4, 0.95, -0.05, false);
    placeStatic('exposed_roots', 2.2, 19.8, -0.55, 0.88, -0.05, false);
    placeStatic('exposed_roots', -0.6, 5.8, 0.18, 1.02, -0.05, false);

    // Glowing golden-cream & blue forest mushroom clusters around giant tree roots!
    for (const [mx, mz, sc, ry] of [
      [-6.8, 23.8, 1.05, 0.4],
      [7.2, 22.8, 1.15, 2.2],
      [-5.4, 18.8, 0.85, 1.1],
      [5.8, 17.5, 0.92, 3.0],
      [-4.2, 4.5, 1.08, 0.7],
      [4.5, 4.2, 0.98, 2.5],
    ] as [number, number, number, number][]) {
      placeStatic('glow_mushroom', mx, mz, ry, sc, -0.06, false);
    }

    // Lush foreground azure-blue crystal cluster framing the left giant tree (matching reference!)
    const heroCrySpots: [number, number, number][] = [
      [-5.6, 22.5, 1.25],
      [5.9, 6.2, 1.18],
      [-4.8, 5.4, 1.08],
    ];
    const heroCryParts = loaded.get('crystal_node')!;
    for (let i = 0; i < heroCrySpots.length; i++) {
      const [cx, cz, sc] = heroCrySpots[i];
      const cy = getTerrainHeight(cx, cz);
      const cg = new THREE.Group();
      cg.position.set(cx, cy - 0.10, cz);
      cg.rotation.y = i * 1.4;
      cg.scale.setScalar(sc);
      for (const p of heroCryParts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        cg.add(mesh);
      }
      this.group.add(cg);
      // Soft cyan point light so nearby moss & ferns pick up magical glow!
      const cl = new THREE.PointLight(0x28c8ff, 2.4, 9.5, 1.8);
      cl.position.set(cx, cy + 1.0, cz);
      this.group.add(cl);
      this.heroCryLights.push(cl);
      this.harvestNodes.push({ id: `hero_cry_${i}`, resource: 'crystal', x: cx, y: cy, z: cz, baseQty: 2, cooldownUntil: 0, visualGroup: cg });
    }

    // 3. Dramatic stratified CC0 granite cliff walls anchored deeply into BOTH waterfall gorges!
    const cliffSpecs: [number, number, number, number, number][] = [
      // Grand Cascade flanking canyon walls (deep yOff prevents hillside hovering!)
      [-58, -142, 0.4, 1.75, -4.5],
      [-56, -134, 1.2, 1.48, -5.2],
      [-31, -141, 2.5, 1.65, -4.6],
      [-26, -133, 0.8, 1.42, -5.6],
      [-50, -152, 1.9, 1.55, -3.5],
      [-35, -152, 0.2, 1.48, -3.6],
      // Fern Cascade flanking rocky gorge
      [100, -12, 0.9, 1.55, -4.2],
      [123, -18, 2.2, 1.62, -4.6],
      [132, -5, 1.4, 1.38, -4.4],
      [102, 1, 2.8, 1.32, -3.8],
      // Alpine ridge drama
      [-140, -195, 0.7, 1.95, -4.2],
      [-182, -142, 1.8, 2.15, -4.2],
      [148, -90, 2.4, 1.85, -4.0],
    ];
    for (const [cx, cz, ry, sc, yOff] of cliffSpecs) {
      placeStatic('cliff_rock', cx, cz, ry, sc, yOff, true);
      this.colliders.push({ x: cx, z: cz, r: 3.6 * sc });
    }

    // 4. Placement buffers for lush instanced nature
    const pineMats: THREE.Matrix4[] = [];
    const birchMats: THREE.Matrix4[] = [];
    const willowMats: THREE.Matrix4[] = [];
    const mapleMats: THREE.Matrix4[] = [];
    const cypressMats: THREE.Matrix4[] = [];
    const bushMats: THREE.Matrix4[] = [];
    const berryMats: THREE.Matrix4[] = [];
    const boulder1Mats: THREE.Matrix4[] = [];
    const boulder2Mats: THREE.Matrix4[] = [];
    const pebbleMats: THREE.Matrix4[] = [];
    const reedsMats: THREE.Matrix4[] = [];
    const stumpMats: THREE.Matrix4[] = [];
    const logMats: THREE.Matrix4[] = [];
    const fernMats: THREE.Matrix4[] = [];
    const shroomMats: THREE.Matrix4[] = [];
    const chanterelleMats: THREE.Matrix4[] = [];

    // Hero framed Pixar oaks, willows, maples & cypresses flanking key vistas!
    const framedOaks: [number, number, number, number][] = [
      [-13, 18, 1.28, 0.5],
      [15, 14, 1.24, 2.1],
      [-24, -4, 1.38, 4.0],
      [25, -20, 1.22, 1.3],
      [-32, 42, 1.28, 5.1],
      [24, 44, 1.18, 3.2],
      [-8, -14, 1.15, 0.9],
      [-60, -118, 1.32, 2.6],
      [-2, -110, 1.22, 4.5],
      [-28, -150, 1.18, 1.7],
      [42, -55, 1.30, 0.3],
      [-82, 58, 1.24, 2.8],
      [-48, 86, 1.20, 5.4],
    ];
    for (const [ox, oz, s, ry] of framedOaks) {
      const oy = getTerrainHeight(ox, oz);
      dummy.position.set(ox, oy - 0.14, oz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      this.oakMatrices.push(dummy.matrix.clone());
      this.oakPositions.push(new THREE.Vector3(ox, oy, oz));
      this.colliders.push({ x: ox, z: oz, r: 0.9 * s });
    }

    // Graceful hero Weeping Willows curving strictly along DRY lake & riverbanks!
    const heroWillows: [number, number, number, number][] = [
      [14, 108, 1.24, 0.4],
      [4, 96, 1.12, 2.1],
      [18, 126, 1.16, 3.8],
      [-10, 74, 1.08, 5.1],
      [-8, -94, 1.06, 1.4],
      [142, 28, 1.12, 4.3],
    ];
    for (const [wx, wz, s, ry] of heroWillows) {
      const wy = getTerrainHeight(wx, wz);
      const wwY = getWaterSurfaceHeight(wx, wz);
      if (wwY !== null && wy < wwY + 0.18) continue;
      dummy.position.set(wx, wy - 0.18, wz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      willowMats.push(dummy.matrix.clone());
      this.colliders.push({ x: wx, z: wz, r: 0.72 * s });
    }

    // Vibrant hero Maples framing clearings & Lavender Meadow
    const heroMaples: [number, number, number, number][] = [
      [-18, 24, 1.05, 1.1],
      [-92, 116, 1.22, 2.7],
      [-115, 134, 1.18, 0.5],
      [-76, 48, 1.08, 4.2],
      [32, 6, 1.02, 3.1],
      [-48, -38, 1.06, 5.0],
    ];
    for (const [mx, mz, s, ry] of heroMaples) {
      const my = getTerrainHeight(mx, mz);
      dummy.position.set(mx, my - 0.14, mz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mapleMats.push(dummy.matrix.clone());
      this.colliders.push({ x: mx, z: mz, r: 0.65 * s });
    }

    // Tall proud Cypresses crowning Cypress Ridge (-158, -162)
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + rng() * 0.3;
      const r = 10 + rng() * 26;
      const cx = -158 + Math.cos(a) * r;
      const cz = -162 + Math.sin(a) * r;
      const cy = getTerrainHeight(cx, cz);
      const s = 0.95 + rng() * 0.65;
      dummy.position.set(cx, cy - 0.14, cz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      cypressMats.push(dummy.matrix.clone());
      this.colliders.push({ x: cx, z: cz, r: 0.42 * s });
    }

    // Procedural dense forest & riverbank ecosystems across central valley (kept out of new outer biomes!)
    for (let i = 0; i < 3100; i++) {
      const x = (rng() * 2 - 1) * 420;
      const z = (rng() * 2 - 1) * 420;
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + 0.55) continue;
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.72) continue;
      if (!isClear(x, z, 8.2)) continue;

      const biome = getBiome(x, z);
      if (biome === 'desert' || biome === 'ocean' || biome === 'beach' || biome === 'snow_mountain') continue;
      const grove = fbm2D(x * 0.015, z * 0.015, 2, 707);

      if (biome === 'meadow' && grove < 0.62) continue;
      dummy.position.set(x, y - 0.14, z);
      dummy.rotation.set((rng() - 0.5) * 0.06, rng() * Math.PI * 2, (rng() - 0.5) * 0.06);

      if (biome === 'bank') {
        if (willowMats.length < 48 && rng() < 0.25) {
          const s = 0.9 + rng() * 0.45;
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          willowMats.push(dummy.matrix.clone());
          this.colliders.push({ x, z, r: 0.68 * s });
        }
        continue;
      }

      if (biome === 'highland' && cypressMats.length < 130 && rng() < 0.26) {
        const s = 0.9 + rng() * 0.7;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        cypressMats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: 0.42 * s });
      } else if ((biome === 'highland' || (biome === 'forest' && grove > 0.60)) && pineMats.length < 410) {
        const s = 0.85 + rng() * 1.05;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        pineMats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: 0.65 * s });
      } else if (biome === 'forest' && rng() < 0.16 && mapleMats.length < 110) {
        const s = 0.88 + rng() * 0.62;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        mapleMats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: 0.62 * s });
      } else if (biome === 'forest' && rng() < 0.76 && this.oakPositions.length < 490) {
        const s = 0.88 + rng() * 0.82;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        this.oakMatrices.push(dummy.matrix.clone());
        this.oakPositions.push(new THREE.Vector3(x, y, z));
        this.colliders.push({ x, z, r: 0.9 * s });
      } else if (birchMats.length < 240) {
        const s = 0.9 + rng() * 0.65;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        birchMats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: 0.45 * s });
      }
    }

    // Lush understory: berry bushes, bushes, boulders, river pebbles, reeds, ferns, stumps, logs, mushrooms & chanterelles!
    for (let i = 0; i < 4200; i++) {
      const x = (rng() * 2 - 1) * 420;
      const z = (rng() * 2 - 1) * 420;
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      const [, ny] = getTerrainNormal(x, z);

      // Shoreline reeds & wet river pebbles hugging fresh water edge only!
      if (wY !== null && wY > 0.5) {
        const depth = wY - y;
        if (depth > -0.45 && depth < 0.60) {
          dummy.position.set(x, y - 0.08, z);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          if (rng() < 0.50 && reedsMats.length < 360) {
            dummy.scale.setScalar(0.85 + rng() * 0.65);
            dummy.updateMatrix();
            reedsMats.push(dummy.matrix.clone());
          } else if (pebbleMats.length < 420) {
            dummy.scale.setScalar(0.85 + rng() * 1.1);
            dummy.updateMatrix();
            pebbleMats.push(dummy.matrix.clone());
          }
          continue;
        }
        if (depth >= 0.60) continue;
      }

      if (getPathFactor(x, z) > 0.34) continue;
      const biome = getBiome(x, z);
      if (biome === 'desert' || biome === 'ocean' || biome === 'beach' || biome === 'snow_mountain') continue;
      const roll = rng();
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);

      if (roll < 0.16 && bushMats.length < 520 && ny > 0.78 && biome !== 'highland') {
        dummy.scale.setScalar(0.8 + rng() * 0.95);
        dummy.updateMatrix();
        bushMats.push(dummy.matrix.clone());
        if (bushMats.length % 4 === 0) this.harvestNodes.push({ id: `plant_${i}`, resource: 'plant', x, y, z, baseQty: 2, cooldownUntil: 0 });
      } else if (roll < 0.27 && berryMats.length < 260 && ny > 0.78 && biome !== 'highland') {
        dummy.scale.setScalar(0.8 + rng() * 0.65);
        dummy.updateMatrix();
        berryMats.push(dummy.matrix.clone());
        if (berryMats.length % 2 === 0) this.harvestNodes.push({ id: `berry_${i}`, resource: 'berry', x, y, z, baseQty: 2, cooldownUntil: 0 });
      } else if (
        roll < 0.42 &&
        Math.hypot(x, z - 38) > 14 &&
        (biome === 'bank' || biome === 'highland' || rng() < 0.42) &&
        boulder1Mats.length + boulder2Mats.length < 440
      ) {
        const big = rng() < 0.38;
        const s = big ? 0.8 + rng() * 1.25 : 0.65 + rng() * 1.05;
        dummy.scale.set(s * (0.9 + rng() * 0.25), s * (0.75 + rng() * 0.4), s * (0.9 + rng() * 0.25));
        dummy.position.y = y - 0.25 * s;
        dummy.updateMatrix();
        if (big) boulder2Mats.push(dummy.matrix.clone());
        else boulder1Mats.push(dummy.matrix.clone());
        this.colliders.push({ x, z, r: (big ? 1.85 : 1.15) * s });
        const rockIdx = boulder1Mats.length + boulder2Mats.length;
        if (rockIdx % 2 === 0) {
          const isFlint = rockIdx % 6 === 0;
          this.harvestNodes.push({
            id: `${isFlint ? 'flint' : 'stone'}_${i}`,
            resource: isFlint ? 'flint' : 'stone',
            x,
            y,
            z,
            baseQty: big ? 3 : 2,
            cooldownUntil: 0,
          });
        }
      } else if (roll < 0.49 && biome === 'forest' && ny > 0.84 && stumpMats.length < 150) {
        dummy.scale.setScalar(0.75 + rng() * 0.55);
        dummy.updateMatrix();
        stumpMats.push(dummy.matrix.clone());
        this.harvestNodes.push({ id: `wood_st_${i}`, resource: 'wood', x, y, z, baseQty: 2, cooldownUntil: 0 });
      } else if (roll < 0.55 && biome === 'forest' && ny > 0.86 && logMats.length < 120) {
        dummy.scale.setScalar(0.85 + rng() * 0.55);
        dummy.updateMatrix();
        logMats.push(dummy.matrix.clone());
        this.harvestNodes.push({ id: `wood_lg_${i}`, resource: 'wood', x, y, z, baseQty: 3, cooldownUntil: 0 });
      } else if (roll < 0.82 && (biome === 'forest' || biome === 'bank') && ny > 0.72 && fernMats.length < 860) {
        dummy.scale.setScalar(0.95 + rng() * 1.0);
        dummy.updateMatrix();
        fernMats.push(dummy.matrix.clone());
        if (fernMats.length % 5 === 0) this.harvestNodes.push({ id: `fern_${i}`, resource: 'plant', x, y, z, baseQty: 2, cooldownUntil: 0 });
      } else if (roll < 0.91 && biome === 'forest' && ny > 0.84 && shroomMats.length < 240) {
        dummy.scale.setScalar(0.8 + rng() * 0.7);
        dummy.updateMatrix();
        shroomMats.push(dummy.matrix.clone());
        if (shroomMats.length % 2 === 0) this.harvestNodes.push({ id: `mush_${i}`, resource: 'mushroom', x, y, z, baseQty: 2, cooldownUntil: 0 });
      } else if (biome === 'forest' && ny > 0.84 && chanterelleMats.length < 180) {
        dummy.scale.setScalar(0.9 + rng() * 0.7);
        dummy.updateMatrix();
        chanterelleMats.push(dummy.matrix.clone());
        this.harvestNodes.push({ id: `chant_${i}`, resource: 'mushroom', x, y, z, baseQty: 2, cooldownUntil: 0 });
      }
    }

    // Extra dense golden chanterelles around Le Sentier des Chanterelles (-42, -48)
    for (let i = 0; i < 24; i++) {
      const x = -42 + (rng() - 0.5) * 26;
      const z = -48 + (rng() - 0.5) * 26;
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y - 0.05, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.95 + rng() * 0.8);
      dummy.updateMatrix();
      chanterelleMats.push(dummy.matrix.clone());
      if (i % 2 === 0) this.harvestNodes.push({ id: `chant_trail_${i}`, resource: 'mushroom', x, y, z, baseQty: 2, cooldownUntil: 0 });
    }

    // Guaranteed visible starter harvestables right around Clairière du Départ so players can gather immediately!
    const starterProps: [string, ResourceId, number, number, number, number][] = [
      ['stump', 'wood', -6.5, 27.5, 1.05, 2],
      ['fallen_log', 'wood', 9.5, 29.0, 0.95, 3],
      ['boulder_1', 'stone', 7.2, 22.8, 0.92, 2],
      ['boulder_2', 'flint', 5.2, 28.5, 0.62, 2],
      ['berry_bush', 'berry', -5.8, 22.0, 1.05, 2],
      ['bush', 'plant', -10.5, 28.0, 0.95, 2],
      ['shelf_mushrooms', 'mushroom', -8.8, 24.5, 1.15, 2],
    ];
    for (let i = 0; i < starterProps.length; i++) {
      const [key, res, sx, sz, sc, qty] = starterProps[i];
      const sy = getTerrainHeight(sx, sz);
      const g = new THREE.Group();
      const yOff = key === 'fallen_log' ? -0.24 : -0.06;
      g.position.set(sx, sy + yOff, sz);
      g.rotation.y = i * 1.1;
      g.scale.setScalar(sc);
      for (const p of loaded.get(key)!) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = !p.isFoliage;
        mesh.receiveShadow = true;
        g.add(mesh);
      }
      this.group.add(g);
      this.harvestNodes.push({ id: `starter_${i}`, resource: res, x: sx, y: sy, z: sz, baseQty: qty, cooldownUntil: 0, visualGroup: g });
    }

    // Glowing Emerald Crystal clusters near waterfalls, ruins, camp, ridges & clearing edge!
    const crystalSpots: [number, number][] = [
      [8.5, 25.0],
      [29.0, 15.5],
      [-60.5, 32.5],
      [-72.0, -24.0],
      [-9.5, -118.0],
      [-15.0, -96.0],
      [-112.0, -238.0],
      [106.0, 8.0],
      [12.0, 102.0],
      [-96.0, 122.0],
      [-130.0, 88.0],
      [-154.0, -158.0],
      [-38.0, -52.0],
      [22.0, -68.0],
      [-8.0, 82.0],
      [34.0, 26.0],
    ];
    const crystalParts = loaded.get('crystal_node')!;
    for (let i = 0; i < crystalSpots.length; i++) {
      const [cx, cz] = crystalSpots[i];
      const cy = getTerrainHeight(cx, cz);
      const cg = new THREE.Group();
      cg.position.set(cx, cy - 0.06, cz);
      cg.rotation.y = i * 0.9;
      cg.scale.setScalar(1.0 + (i % 3) * 0.14);
      for (const p of crystalParts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        cg.add(mesh);
      }
      this.group.add(cg);
      this.harvestNodes.push({ id: `crystal_${i}`, resource: 'crystal', x: cx, y: cy, z: cz, baseQty: 1, cooldownUntil: 0, visualGroup: cg });
    }

    // Also allow harvesting wood from framed oaks!
    for (let i = 0; i < this.oakPositions.length; i++) {
      if (i < 16 || i % 7 === 0) {
        const op = this.oakPositions[i];
        this.harvestNodes.push({ id: `oak_w_${i}`, resource: 'wood', x: op.x, y: op.y, z: op.z, baseQty: 2, cooldownUntil: 0 });
      }
    }

    // Extra lush reeds hugging Willow Grove & Lake shoreline
    for (let i = 0; i < 95; i++) {
      const a = rng() * Math.PI * 2;
      const r = 46 + rng() * 14;
      const x = 78 + Math.cos(a) * r * 1.15;
      const z = 82 + Math.sin(a) * r * 0.92;
      const y = getTerrainHeight(x, z);
      if (WATER_Y_LOW - y > -0.35 && WATER_Y_LOW - y < 0.65) {
        dummy.position.set(x, y - 0.1, z);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.95 + rng() * 0.65);
        dummy.updateMatrix();
        reedsMats.push(dummy.matrix.clone());
        if (i % 4 === 0) this.harvestNodes.push({ id: `reed_${i}`, resource: 'plant', x, y, z, baseQty: 2, cooldownUntil: 0 });
      }
    }

    // Build InstancedMeshes for oaks (LOD0 near, LOD1 far)
    for (const p of loaded.get('oak_lod0')!) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, this.oakMatrices.length);
      im.count = 0;
      im.castShadow = !p.isFoliage;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
      this.oakLod0Parts.push(im);
      if (shouldOutlineWorldPart(p)) {
        const out = createInstancedOutline(im, 'prop');
        if (out) {
          this.group.add(out);
          this.oakLod0Outlines.push(out);
        }
      }
    }
    for (const p of loaded.get('oak_lod1')!) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, this.oakMatrices.length);
      im.count = 0;
      im.castShadow = false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
      this.oakLod1Parts.push(im);
    }

    const buildInstanced = (key: string, mats: THREE.Matrix4[], castShadow = false) => {
      if (mats.length === 0) return;
      const parts = loaded.get(key);
      if (!parts) return;
      const tier: 'decor' | 'micro' | 'tree' | null =
        key === 'river_pebbles' || key === 'mushroom_cluster' || key === 'shelf_mushrooms'
          ? 'micro'
          : key === 'fern' || key === 'bush' || key === 'berry_bush' || key === 'reeds'
            ? 'decor'
            : key === 'pine' ||
                key === 'birch' ||
                key === 'willow' ||
                key === 'autumn_maple' ||
                key === 'cypress' ||
                key === 'boulder_1' ||
                key === 'boulder_2' ||
                key === 'stump' ||
                key === 'fallen_log'
              ? 'tree'
              : null;
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = castShadow && !p.isFoliage;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.group.add(im);
        if (tier) this.scaledScatterMeshes.push({ mesh: im, maxCount: mats.length, tier });
        if (shouldOutlineWorldPart(p) && tier !== 'micro' && key !== 'bush' && key !== 'berry_bush' && key !== 'reeds') {
          const out = createInstancedOutline(im, 'prop');
          if (out) {
            this.group.add(out);
            if (tier) this.scaledOutlinePairs.push({ src: im, out });
          }
        }
      }
    };

    buildInstanced('pine', pineMats, true);
    buildInstanced('birch', birchMats, true);
    buildInstanced('willow', willowMats, true);
    buildInstanced('autumn_maple', mapleMats, true);
    buildInstanced('cypress', cypressMats, true);
    buildInstanced('bush', bushMats, false);
    buildInstanced('berry_bush', berryMats, false);
    buildInstanced('boulder_1', boulder1Mats, true);
    buildInstanced('boulder_2', boulder2Mats, true);
    buildInstanced('river_pebbles', pebbleMats, false);
    buildInstanced('reeds', reedsMats, false);
    buildInstanced('stump', stumpMats, false);
    buildInstanced('fallen_log', logMats, false);
    buildInstanced('fern', fernMats, false);
    buildInstanced('mushroom_cluster', shroomMats, false);
    buildInstanced('shelf_mushrooms', chanterelleMats, false);

    // 5. Upgraded solid timber arched bridges spanning mid & low rivers!
    const bridgeParts = loaded.get('wood_bridge')!;
    for (const b of BRIDGES) {
      const bg = new THREE.Group();
      bg.position.set(b.x, b.baseY, b.z);
      bg.rotation.y = b.rotY;
      bg.scale.set(1.05, b.archHeight / 0.90, (b.halfLength * 2) / 11.4);
      for (const p of bridgeParts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        bg.add(mesh);
      }
      this.group.add(bg);
    }

    // 6. Glowing Stone Cairns at discovery POIs (skip bespoke camp/arch/bench/spawn)
    const skipCairn = new Set(['spawn_clearing', 'travelers_camp', 'mossy_arch', 'cascade_bench']);
    const cairnParts = loaded.get('stone_cairn')!;
    for (const poi of POINTS_OF_INTEREST) {
      if (skipCairn.has(poi.id)) continue;
      const cg = new THREE.Group();
      const cy = getTerrainHeight(poi.x, poi.z);
      cg.position.set(poi.x, cy - 0.08, poi.z);
      cg.rotation.y = rng() * Math.PI * 2;
      for (const p of cairnParts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (p.material.emissiveIntensity > 0 || p.material.name.toLowerCase().includes('glow')) {
          this.cairnGems.push(mesh);
        }
        cg.add(mesh);
      }
      this.group.add(cg);
    }

    // 7. Sculpted Blender alpha-cutout grass clumps, rich daisy/lavender patches & blooming lotus lilies!
    onProgress(86, 'Semis des herbes Blender, lavandes et nénuphars…');
    this.buildGrassAndFlowers(loaded, quality, rng);
    this.buildWaterLilies(loaded, rng);

    // 8. V7 Poly Haven CC0 photogrammetry pack (16) + Sakura, Bamboo & Mountain Cedar (3)!
    onProgress(90, 'Enrichissement Poly Haven CC0 (sakuras, bambous, fougères, roches)…');
    this.populateV7Nature(loaded, rng);

    // 9. V11 Multi-Biome Ecosystems: Desert & Oasis, Beaches & 3 Tropical Islands, Snow Mountains!
    onProgress(94, 'Écosystèmes du désert, plages, îles et cimes enneigées…');
    this.populateV11Biomes(loaded, rng);

    // 9b. V13 Poly Haven CC0 Deluxe & Bespoke Trees (Jacarandas, Quiver trees, coastal rocks, shells, alpine saplings)
    onProgress(97, 'Détails naturels V13 (jacarandas, pervenches, coquillages, roches)…');
    this.populateV13Nature(loaded, rng);

    // 10. V12 Soft rounded stylized mossy stones (high-segment SphereGeometry + organic sculpting + painted moss texture)
    const smoothStoneGeo = new THREE.SphereGeometry(0.48, 18, 14);
    const sp = smoothStoneGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < sp.count; vi++) {
      const vx = sp.getX(vi);
      const vy = sp.getY(vi);
      const vz = sp.getZ(vi);
      const n = 1.0 + 0.11 * Math.sin(vx * 5.2 + vy * 3.1) * Math.cos(vz * 4.8);
      sp.setXYZ(vi, vx * n * 1.22, vy * n * 0.56, vz * n);
    }
    smoothStoneGeo.computeVertexNormals();
    const smoothStoneMat = new THREE.MeshStandardMaterial({
      map: createPaintedMossStoneTexture(maxAniso),
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.85,
    });
    this.injectSnowShader(smoothStoneMat);
    const stoneSpots: [number, number, number][] = [
      [-3.8, 28.2, 0.95], [-4.5, 27.6, 0.58], [3.9, 27.4, 0.85], [4.7, 26.8, 0.52],
      [-5.2, 23.4, 0.78], [5.4, 24.1, 0.92], [-2.9, 19.2, 0.65], [3.4, 18.8, 0.72],
      [-6.8, 31.4, 1.10], [6.6, 31.0, 0.88], [-8.4, 21.8, 0.66], [8.2, 21.2, 0.76],
      [-10.2, 29.6, 0.98], [10.4, 29.2, 0.64], [-1.8, 34.8, 0.55], [2.4, 34.4, 0.72],
    ];
    const stoneIM = new THREE.InstancedMesh(smoothStoneGeo, smoothStoneMat, stoneSpots.length);
    stoneIM.name = 'Stylized_RoundedStones';
    for (let i = 0; i < stoneSpots.length; i++) {
      const [sx, sz, sc] = stoneSpots[i];
      const sy = getTerrainHeight(sx, sz);
      dummy.position.set(sx, sy - 0.08 * sc, sz);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      stoneIM.setMatrixAt(i, dummy.matrix);
    }
    stoneIM.instanceMatrix.needsUpdate = true;
    stoneIM.castShadow = true;
    stoneIM.receiveShadow = true;
    this.group.add(stoneIM);

    onProgress(100, 'Prêt pour le voyage !');
  }

  private populateV7Nature(loaded: Map<string, MeshPart[]>, rng: () => number): void {
    const dummy = new THREE.Object3D();
    const buckets = new Map<string, THREE.Matrix4[]>();
    const addM = (
      key: string,
      x: number,
      z: number,
      scale: number,
      ry: number,
      yOff = -0.06,
      tilt = 0.04,
      colliderR = 0,
      harvestRes?: ResourceId,
      harvestQty = 2
    ) => {
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + yOff, z);
      dummy.rotation.set((rng() - 0.5) * tilt, ry, (rng() - 0.5) * tilt);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(dummy.matrix.clone());
      if (colliderR > 0) this.colliders.push({ x, z, r: colliderR * scale });
      if (harvestRes) {
        this.harvestNodes.push({
          id: `v7_${key}_${list.length}`,
          resource: harvestRes,
          x,
          y,
          z,
          baseQty: harvestQty,
          cooldownUntil: 0,
        });
      }
    };

    const isDryAndOffPath = (x: number, z: number, minWaterClear = 0.45, maxPath = 0.36, minNy = 0.72): boolean => {
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + minWaterClear) return false;
      if (getPathFactor(x, z) > maxPath) return false;
      const [, ny] = getTerrainNormal(x, z);
      return ny >= minNy;
    };

    // --- A. Foreground Ancient Jungle Vista around spawn (0, 32) so Start Menu camera gleams! ---
    const fgSpecs: [string, number, number, number, number][] = [
      ['sakura_tree', -8.8, 12.2, 1.02, 0.8],
      ['sakura_tree', 10.6, 13.8, 0.96, 2.5],
      ['bamboo_grove', 13.5, 11.2, 0.95, 0.4],
      ['bamboo_grove', -15.8, 26.0, 0.92, 1.9],
      ['ph_boulder_mossy', -8.8, 19.6, 0.92, 0.7],
      ['ph_boulder_mossy', 9.2, 19.0, 0.88, 2.3],
      ['ph_moss_stump', -11.5, 25.2, 0.95, 1.1],
      ['ph_dry_branches', 6.5, 20.5, 0.82, 0.6],
      ['ph_anthurium', -6.8, 26.2, 1.15, 0.4],
      ['ph_anthurium', 7.2, 26.8, 1.10, 2.1],
      ['ph_calathea', -4.8, 18.2, 1.12, 1.2],
      ['ph_calathea', 5.2, 17.8, 1.08, 2.9],
      ['ph_fern', -5.4, 29.5, 1.32, 0.3],
      ['ph_fern', 6.0, 29.8, 1.24, 2.0],
      ['ph_flower_orange', -7.2, 30.8, 1.48, 0.5],
      ['ph_flower_orange', 7.8, 30.2, 1.52, 1.8],
      ['ph_flower_yellow', -4.6, 33.4, 1.32, 0.9],
      ['ph_flower_yellow', 5.4, 33.0, 1.30, 2.7],
      ['ph_dandelion', -9.2, 33.2, 1.22, 1.2],
      ['ph_dandelion', 9.6, 32.8, 1.22, 2.4],
      ['ph_sorrel_shrub', -3.6, 22.8, 1.22, 0.2],
      ['ph_sorrel_shrub', 3.8, 23.2, 1.18, 1.9],
    ];
    for (const [key, x, z, s, ry] of fgSpecs) {
      const col = key === 'sakura_tree' ? 0.65 : key === 'bamboo_grove' ? 0.55 : key === 'ph_boulder_mossy' ? 0.9 : 0;
      addM(key, x, z, s, ry, key === 'ph_boulder_mossy' ? -0.28 * s : -0.06, 0.05, col);
    }

    // --- B. Curated 6 Brand-New Nature Landmarks ---
    // 1. Le Jardin des Cerisiers (-24, 96) — dry sunny bluff of blooming pink sakura overlooking the lake!
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng() * 0.25;
      const r = 6 + rng() * 22;
      const x = -24 + Math.cos(a) * r;
      const z = 96 + Math.sin(a) * r;
      if (isDryAndOffPath(x, z, 0.9, 0.4, 0.72)) {
        addM('sakura_tree', x, z, 0.95 + rng() * 0.45, rng() * Math.PI * 2, -0.18, 0.06, 0.68, i % 3 === 0 ? 'wood' : undefined, 2);
      }
    }
    for (let i = 0; i < 72; i++) {
      const x = -24 + (rng() - 0.5) * 44;
      const z = 96 + (rng() - 0.5) * 44;
      if (isDryAndOffPath(x, z, 0.5, 0.45, 0.76)) {
        const k = i % 3 === 0 ? 'ph_dandelion' : i % 3 === 1 ? 'ph_flower_yellow' : 'ph_sorrel_shrub';
        addM(k, x, z, 1.05 + rng() * 0.75, rng() * Math.PI * 2, -0.05, 0.08);
      }
    }

    // 2. Le Bosquet de Bambous (58, -14) — dense emerald bamboo culms + moss + ferns
    for (let i = 0; i < 32; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 0.72) * 26;
      const x = 58 + Math.cos(a) * r;
      const z = -14 + Math.sin(a) * r;
      if (isDryAndOffPath(x, z, 0.5, 0.35, 0.72)) {
        addM('bamboo_grove', x, z, 0.85 + rng() * 0.55, rng() * Math.PI * 2, -0.15, 0.07, 0.55, i % 4 === 0 ? 'wood' : undefined, 2);
      }
    }
    for (let i = 0; i < 65; i++) {
      const x = 58 + (rng() - 0.5) * 48;
      const z = -14 + (rng() - 0.5) * 48;
      if (isDryAndOffPath(x, z, 0.35, 0.4, 0.76)) {
        const k = i % 3 === 0 ? 'ph_moss_patch' : i % 3 === 1 ? 'ph_fern' : 'ph_ground_weed';
        addM(k, x, z, 0.85 + rng() * 0.7, rng() * Math.PI * 2, -0.04, 0.08);
      }
    }

    // 3. La Jungle d'Anthurium (118, 22) — tropical broadleaf understory near Fern Cascade
    for (let i = 0; i < 90; i++) {
      const x = 118 + (rng() - 0.5) * 52;
      const z = 22 + (rng() - 0.5) * 52;
      if (isDryAndOffPath(x, z, 0.35, 0.42, 0.74)) {
        const r = rng();
        const k = r < 0.32 ? 'ph_anthurium' : r < 0.62 ? 'ph_calathea' : r < 0.82 ? 'ph_fern' : 'ph_wild_shrub';
        addM(k, x, z, 0.9 + rng() * 0.85, rng() * Math.PI * 2, -0.05, 0.08, 0, i % 6 === 0 ? 'plant' : undefined, 2);
      }
    }

    // 4. La Clairière des Gazanias (-146, 56) — vivid golden-orange wildflower carpet
    for (let i = 0; i < 155; i++) {
      const x = -146 + (rng() - 0.5) * 66;
      const z = 56 + (rng() - 0.5) * 66;
      if (isDryAndOffPath(x, z, 0.45, 0.42, 0.78)) {
        const r = rng();
        const k = r < 0.52 ? 'ph_flower_orange' : r < 0.82 ? 'ph_flower_yellow' : 'ph_dandelion';
        addM(k, x, z, 1.25 + rng() * 0.78, rng() * Math.PI * 2, -0.04, 0.08);
      }
    }

    // 5. Le Sanctuaire des Mousses (-58, -8) — mossy boulders, ancient stumps & dead branches
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 8 + rng() * 14;
      const x = -58 + Math.cos(a) * r;
      const z = -8 + Math.sin(a) * r;
      if (i % 2 === 0) {
        addM('ph_boulder_mossy', x, z, 0.85 + rng() * 0.7, rng() * Math.PI * 2, -0.32, 0.12, 1.0, 'stone', 2);
      } else {
        addM('ph_moss_stump', x, z, 0.85 + rng() * 0.55, rng() * Math.PI * 2, -0.1, 0.08, 0.55, 'wood', 3);
      }
    }
    for (let i = 0; i < 22; i++) {
      const x = -58 + (rng() - 0.5) * 34;
      const z = -8 + (rng() - 0.5) * 34;
      addM(i % 2 === 0 ? 'ph_dry_branches' : 'ph_moss_patch', x, z, 0.85 + rng() * 0.65, rng() * Math.PI * 2, -0.04, 0.08, 0, i % 4 === 0 ? 'wood' : undefined, 2);
    }

    // 6. La Crête des Troncs Anciens (64, -126) — gnarled dead trunks, layered rock faces & mountain cedars
    for (let i = 0; i < 16; i++) {
      const x = 64 + (rng() - 0.5) * 56;
      const z = -126 + (rng() - 0.5) * 48;
      if (isDryAndOffPath(x, z, 0.8, 0.35, 0.68)) {
        if (i < 7) addM('ph_dead_trunk', x, z, 0.9 + rng() * 0.7, rng() * Math.PI * 2, -0.35, 0.16, 0.8, 'wood', 3);
        else if (i < 12) addM('mountain_cedar', x, z, 0.95 + rng() * 0.5, rng() * Math.PI * 2, -0.25, 0.05, 0.7);
        else addM('ph_rock_layered', x, z, 0.9 + rng() * 0.85, rng() * Math.PI * 2, -0.32, 0.14, 1.0, 'flint', 2);
      }
    }

    // Dramatic Poly Haven scanned cliff faces flanking waterfalls & ridge overlooks!
    const phCliffs: [number, number, number, number, number][] = [
      [-62, -138, 0.35, 1.55, -2.5],
      [-23, -137, 2.7, 1.48, -2.8],
      [-48, -158, 1.7, 1.62, -2.0],
      [96, -15, 0.8, 1.45, -2.4],
      [126, -10, 2.1, 1.52, -2.5],
      [74, -142, 1.1, 1.75, -2.2],
      [-172, -152, 0.9, 1.9, -2.6],
      [-136, -184, 2.4, 1.8, -2.5],
    ];
    for (const [cx, cz, ry, sc, yOff] of phCliffs) {
      addM('ph_cliff_face', cx, cz, sc, ry, yOff, 0.06, 2.8 * sc);
    }

    // --- C. Valley-wide InstancedMesh ecosystem scatter (1 km²) ---
    const scatterDefs: {
      key: string;
      target: number;
      biomes: string[];
      sMin: number;
      sMax: number;
      yOff: number;
      colR: number;
      harvest?: ResourceId;
      harvestEvery?: number;
      minNy?: number;
    }[] = [
      { key: 'ph_anthurium', target: 155, biomes: ['forest', 'bank'], sMin: 0.78, sMax: 1.45, yOff: -0.05, colR: 0, harvest: 'plant', harvestEvery: 7 },
      { key: 'ph_calathea', target: 145, biomes: ['forest', 'bank'], sMin: 0.78, sMax: 1.40, yOff: -0.05, colR: 0 },
      { key: 'ph_fern', target: 320, biomes: ['forest', 'bank', 'highland'], sMin: 0.85, sMax: 1.55, yOff: -0.04, colR: 0, harvest: 'plant', harvestEvery: 8 },
      { key: 'ph_sorrel_shrub', target: 260, biomes: ['forest', 'meadow'], sMin: 0.85, sMax: 1.55, yOff: -0.04, colR: 0 },
      { key: 'ph_wild_shrub', target: 165, biomes: ['forest', 'meadow'], sMin: 0.80, sMax: 1.35, yOff: -0.08, colR: 0 },
      { key: 'ph_ground_weed', target: 280, biomes: ['forest', 'meadow', 'bank'], sMin: 0.85, sMax: 1.50, yOff: -0.04, colR: 0 },
      { key: 'ph_moss_patch', target: 195, biomes: ['forest', 'bank', 'highland'], sMin: 0.75, sMax: 1.55, yOff: -0.04, colR: 0 },
      { key: 'ph_flower_yellow', target: 195, biomes: ['meadow', 'forest'], sMin: 0.85, sMax: 1.45, yOff: -0.04, colR: 0 },
      { key: 'ph_flower_orange', target: 170, biomes: ['meadow'], sMin: 0.85, sMax: 1.45, yOff: -0.04, colR: 0 },
      { key: 'ph_dandelion', target: 175, biomes: ['meadow', 'forest'], sMin: 0.85, sMax: 1.45, yOff: -0.04, colR: 0 },
      { key: 'ph_moss_stump', target: 58, biomes: ['forest'], sMin: 0.75, sMax: 1.35, yOff: -0.10, colR: 0.45, harvest: 'wood', harvestEvery: 2 },
      { key: 'ph_dry_branches', target: 92, biomes: ['forest', 'highland'], sMin: 0.70, sMax: 1.30, yOff: -0.04, colR: 0, harvest: 'wood', harvestEvery: 2 },
      { key: 'ph_dead_trunk', target: 28, biomes: ['highland', 'forest'], sMin: 0.85, sMax: 1.45, yOff: -0.35, colR: 0.75, harvest: 'wood', harvestEvery: 2 },
      { key: 'ph_boulder_mossy', target: 96, biomes: ['forest', 'bank', 'highland'], sMin: 0.72, sMax: 1.55, yOff: -0.30, colR: 0.95, harvest: 'stone', harvestEvery: 2 },
      { key: 'ph_rock_layered', target: 88, biomes: ['highland', 'bank'], sMin: 0.75, sMax: 1.60, yOff: -0.32, colR: 0.95, harvest: 'flint', harvestEvery: 3, minNy: 0.62 },
      { key: 'sakura_tree', target: 20, biomes: ['meadow', 'forest'], sMin: 0.88, sMax: 1.38, yOff: -0.18, colR: 0.65 },
      { key: 'bamboo_grove', target: 32, biomes: ['bank', 'forest'], sMin: 0.85, sMax: 1.42, yOff: -0.15, colR: 0.52 },
      { key: 'mountain_cedar', target: 76, biomes: ['highland', 'forest'], sMin: 0.88, sMax: 1.55, yOff: -0.25, colR: 0.65 },
    ];

    for (const cfg of scatterDefs) {
      let placed = 0;
      let attempts = 0;
      while (placed < cfg.target && attempts < cfg.target * 8) {
        attempts++;
        const x = (rng() * 2 - 1) * 430;
        const z = (rng() * 2 - 1) * 430;
        // Keep spawn clearing framed cleanly without blocking Start Menu camera
        if (Math.hypot(x, z - 32) < 16) continue;
        if (!isDryAndOffPath(x, z, 0.42, 0.36, cfg.minNy ?? 0.74)) continue;
        const b = getBiome(x, z);
        if (!cfg.biomes.includes(b)) continue;
        const sc = cfg.sMin + rng() * (cfg.sMax - cfg.sMin);
        const doHarvest = cfg.harvest && cfg.harvestEvery && placed % cfg.harvestEvery === 0;
        addM(cfg.key, x, z, sc, rng() * Math.PI * 2, cfg.yOff, 0.08, cfg.colR, doHarvest ? cfg.harvest : undefined, 2);
        placed++;
      }
    }

    // Build efficient InstancedMeshes for every populated V7 model!
    const castKeys = new Set([
      'sakura_tree',
      'bamboo_grove',
      'mountain_cedar',
      'ph_boulder_mossy',
      'ph_rock_layered',
      'ph_cliff_face',
      'ph_dead_trunk',
      'ph_moss_stump',
    ]);
    const microKeys = new Set([
      'ph_ground_weed',
      'ph_moss_patch',
      'ph_flower_yellow',
      'ph_flower_orange',
      'ph_dandelion',
      'ph_dry_branches',
    ]);
    const decorKeys = new Set([
      'ph_anthurium',
      'ph_calathea',
      'ph_fern',
      'ph_sorrel_shrub',
      'ph_wild_shrub',
    ]);
    const treeKeys = new Set([
      'mountain_cedar',
      'ph_boulder_mossy',
      'ph_rock_layered',
      'ph_moss_stump',
      'ph_dead_trunk',
      'sakura_tree',
      'bamboo_grove',
    ]);
    for (const [key, mats] of buckets.entries()) {
      if (mats.length === 0) continue;
      const parts = loaded.get(key);
      if (!parts) continue;
      const cast = castKeys.has(key);
      const tier: 'decor' | 'micro' | 'tree' | null = microKeys.has(key)
        ? 'micro'
        : decorKeys.has(key)
          ? 'decor'
          : treeKeys.has(key)
            ? 'tree'
            : null;
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = cast && !p.isFoliage;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.group.add(im);
        if (tier) this.scaledScatterMeshes.push({ mesh: im, maxCount: mats.length, tier });
        if (shouldOutlineWorldPart(p) && tier !== 'micro') {
          const out = createInstancedOutline(im, 'prop');
          if (out) {
            this.group.add(out);
            if (tier) this.scaledOutlinePairs.push({ src: im, out });
          }
        }
      }
    }
  }

  private populateV11Biomes(loaded: Map<string, MeshPart[]>, rng: () => number): void {
    const dummy = new THREE.Object3D();
    const buckets = new Map<string, THREE.Matrix4[]>();
    const addM = (
      key: string,
      x: number,
      z: number,
      sc: number,
      ry: number,
      yOff = -0.08,
      colR = 0,
      harvestRes?: ResourceId
    ) => {
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + yOff, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(dummy.matrix.clone());
      if (colR > 0) this.colliders.push({ x, z, r: colR * sc });
      if (harvestRes) {
        this.harvestNodes.push({
          id: `v11_${key}_${list.length}`,
          resource: harvestRes,
          x,
          y,
          z,
          baseQty: harvestRes === 'wood' ? 3 : 2,
          cooldownUntil: 0,
        });
      }
    };

    // 1. Desert Oasis Palms + Cacti + Sandstone Mesa Rocks (East: x > 220, -250 < z < 230)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng() * 0.25;
      const r = OASIS_CENTER.radius * (0.95 + rng() * 0.55);
      const px = OASIS_CENTER.x + Math.cos(a) * r;
      const pz = OASIS_CENTER.z + Math.sin(a) * r;
      if (getTerrainHeight(px, pz) < 6.4) continue;
      addM('desert_palm', px, pz, 0.9 + rng() * 0.45, rng() * Math.PI * 2, -0.18, 0.42, i % 3 === 0 ? 'wood' : undefined);
    }

    let placedCacti = 0;
    let placedDRocks = 0;
    for (let i = 0; i < 1200 && (placedCacti < 135 || placedDRocks < 88); i++) {
      const x = 225 + rng() * 480;
      const z = -235 + rng() * 465;
      if (Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z) < OASIS_CENTER.radius + 10) continue;
      const b = getBiome(x, z);
      if (b !== 'desert') continue;
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.78) continue;
      if (rng() < 0.62 && placedCacti < 135) {
        addM('cactus_saguaro', x, z, 0.8 + rng() * 0.75, rng() * Math.PI * 2, -0.12, 0.36, placedCacti % 4 === 0 ? 'plant' : undefined);
        placedCacti++;
      } else if (placedDRocks < 88) {
        addM('desert_rock', x, z, 0.85 + rng() * 1.45, rng() * Math.PI * 2, -0.34, 1.35, placedDRocks % 2 === 0 ? 'stone' : 'flint');
        placedDRocks++;
      }
    }

    // 2. Beaches & 3 Tropical Islands (Palms, Shells & Starfish!)
    for (const isl of ISLANDS) {
      for (let i = 0; i < 18; i++) {
        const a = rng() * Math.PI * 2;
        const r = isl.radius * (0.14 + rng() * 0.68);
        const px = isl.x + Math.cos(a) * r;
        const pz = isl.z + Math.sin(a) * r;
        if (getTerrainHeight(px, pz) < 1.1) continue;
        addM('desert_palm', px, pz, 0.88 + rng() * 0.48, rng() * Math.PI * 2, -0.16, 0.42, i % 4 === 0 ? 'wood' : undefined);
      }
      for (let i = 0; i < 14; i++) {
        const a = rng() * Math.PI * 2;
        const r = isl.radius * (0.55 + rng() * 0.34);
        const sx = isl.x + Math.cos(a) * r;
        const sz = isl.z + Math.sin(a) * r;
        const sy = getTerrainHeight(sx, sz);
        if (sy < 0.22 || sy > 2.4) continue;
        addM('seashell_cluster', sx, sz, 0.9 + rng() * 0.7, rng() * Math.PI * 2, -0.02, 0, i % 5 === 0 ? 'flint' : undefined);
      }
      // Landmark azure crystal cluster on Treasure Island!
      if (isl.id === 'treasure_island') {
        const cy = getTerrainHeight(isl.x, isl.z);
        this.harvestNodes.push({ id: 'island_treasure_cry', resource: 'crystal', x: isl.x, y: cy, z: isl.z, baseQty: 4, cooldownUntil: 0 });
        const cp = loaded.get('crystal_node');
        if (cp) {
          const cg = new THREE.Group();
          cg.position.set(isl.x, cy - 0.12, isl.z);
          cg.scale.setScalar(1.35);
          for (const p of cp) cg.add(new THREE.Mesh(p.geometry, p.material));
          this.group.add(cg);
        }
      }
    }

    let beachPalms = 0;
    let beachShells = 0;
    for (let i = 0; i < 1600 && (beachPalms < 95 || beachShells < 110); i++) {
      const x = (rng() * 2 - 1) * (WORLD_HALF - 60);
      const z = (rng() * 2 - 1) * (WORLD_HALF - 60);
      if (getBiome(x, z) !== 'beach') continue;
      const y = getTerrainHeight(x, z);
      if (y < 0.35 || y > 4.6) continue;
      if (rng() < 0.45 && beachPalms < 95 && y > 1.2) {
        addM('desert_palm', x, z, 0.85 + rng() * 0.50, rng() * Math.PI * 2, -0.16, 0.42, beachPalms % 4 === 0 ? 'wood' : undefined);
        beachPalms++;
      } else if (beachShells < 110 && y < 2.6) {
        addM('seashell_cluster', x, z, 0.8 + rng() * 0.75, rng() * Math.PI * 2, -0.02, 0);
        beachShells++;
      }
    }

    // 3. Snow Mountains (North: z < -250): Snow-Laden Alpine Pines & Crystal/Flint Outcrops
    let snowPines = 0;
    let snowRocks = 0;
    for (let i = 0; i < 1600 && (snowPines < 185 || snowRocks < 55); i++) {
      const x = (rng() * 2 - 1) * 620;
      const z = -255 - rng() * 440;
      const b = getBiome(x, z);
      if (b !== 'snow_mountain') continue;
      const y = getTerrainHeight(x, z);
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.68) continue;
      if (rng() < 0.78 && snowPines < 185 && y < 68) {
        addM('snow_pine', x, z, 0.92 + rng() * 0.72, rng() * Math.PI * 2, -0.22, 0.55, snowPines % 5 === 0 ? 'wood' : undefined);
        snowPines++;
      } else if (snowRocks < 55) {
        addM('ph_rock_layered', x, z, 0.85 + rng() * 1.15, rng() * Math.PI * 2, -0.35, 1.0, snowRocks % 2 === 0 ? 'crystal' : 'stone');
        snowRocks++;
      }
    }

    const microKeys = new Set(['seashell_cluster']);
    const treeKeys = new Set(['cactus_saguaro', 'desert_palm', 'desert_rock', 'snow_pine', 'ph_rock_layered']);
    for (const [key, mats] of buckets.entries()) {
      if (mats.length === 0) continue;
      const parts = loaded.get(key);
      if (!parts) continue;
      const tier: 'decor' | 'micro' | 'tree' = microKeys.has(key) ? 'micro' : treeKeys.has(key) ? 'tree' : 'decor';
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = !microKeys.has(key) && !p.isFoliage;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.group.add(im);
        this.scaledScatterMeshes.push({ mesh: im, maxCount: mats.length, tier });
        if (shouldOutlineWorldPart(p) && tier !== 'micro') {
          const out = createInstancedOutline(im, 'prop');
          if (out) {
            this.group.add(out);
            this.scaledOutlinePairs.push({ src: im, out });
          }
        }
      }
    }
  }

  private populateV13Nature(loaded: Map<string, MeshPart[]>, rng: () => number): void {
    const dummy = new THREE.Object3D();
    const buckets = new Map<string, THREE.Matrix4[]>();
    const addM = (
      key: string,
      x: number,
      z: number,
      sc: number,
      ry: number,
      yOff = -0.06,
      tilt = 0.05,
      colR = 0,
      harvestRes?: ResourceId,
      harvestQty = 2
    ) => {
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + yOff, z);
      dummy.rotation.set((rng() - 0.5) * tilt, ry, (rng() - 0.5) * tilt);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(dummy.matrix.clone());
      if (colR > 0) this.colliders.push({ x, z, r: colR * sc });
      if (harvestRes) {
        this.harvestNodes.push({
          id: `v13_${key}_${list.length}`,
          resource: harvestRes,
          x,
          y,
          z,
          baseQty: harvestQty,
          cooldownUntil: 0,
        });
      }
    };

    const isDryAndOffPath = (x: number, z: number, minWaterClear = 0.45, maxPath = 0.36, minNy = 0.72): boolean => {
      const y = getTerrainHeight(x, z);
      const wY = getWaterSurfaceHeight(x, z);
      if (wY !== null && y < wY + minWaterClear) return false;
      if (getPathFactor(x, z) > maxPath) return false;
      const [, ny] = getTerrainNormal(x, z);
      return ny >= minNy;
    };

    const aoSpots: [number, number, number, number][] = [];
    const pushAo = (x: number, z: number, r: number, strength = 0.34) => {
      aoSpots.push([x, z, r, strength]);
    };

    // --- A. Hero framing near Spawn Clearing (0, 32) so Start Menu & Clearing shine with V13 color & detail ---
    const fgV13: [string, number, number, number, number, number, number][] = [
      ['jacaranda_tree', -14.8, 19.2, 1.05, 0.7, -0.18, 0.65],
      ['jacaranda_tree', 14.4, 18.6, 0.98, 2.3, -0.18, 0.65],
      ['alpine_pine_sapling', -17.5, 29.8, 1.12, 1.1, -0.12, 0.32],
      ['alpine_pine_sapling', 17.8, 29.2, 1.08, 2.8, -0.12, 0.32],
      ['ph_root_cluster', -10.8, 22.8, 0.92, 0.4, -0.14, 0.85],
      ['ph_stump_alt', 11.4, 24.4, 0.95, 1.8, -0.10, 0.55],
      ['ph_flowering_shrub', -8.4, 28.4, 1.05, 0.5, -0.06, 0],
      ['ph_flowering_shrub', 9.0, 27.6, 1.02, 2.2, -0.06, 0],
      ['ph_periwinkle', -5.6, 31.8, 1.35, 0.6, -0.04, 0],
      ['ph_periwinkle', 6.4, 31.4, 1.32, 2.4, -0.04, 0],
      ['ph_periwinkle', -3.4, 26.8, 1.25, 1.5, -0.04, 0],
      ['ph_periwinkle', 3.8, 26.4, 1.28, 3.1, -0.04, 0],
    ];
    for (const [key, x, z, sc, ry, yOff, col] of fgV13) {
      addM(key, x, z, sc, ry, yOff, 0.04, col);
      pushAo(x, z, key === 'jacaranda_tree' ? 2.4 * sc : key === 'ph_root_cluster' ? 1.8 * sc : key === 'ph_stump_alt' ? 1.3 * sc : 0.95 * sc, 0.40);
    }
    // Grounding AO for existing foreground Start Menu landmarks (arch, mossy boulders, sakura trunks, giant trees)
    pushAo(-8.8, 19.6, 1.75, 0.42);
    pushAo(9.2, 19.0, 1.65, 0.42);
    pushAo(-11.5, 25.2, 1.45, 0.40);
    pushAo(-8.8, 12.2, 2.2, 0.36);
    pushAo(10.6, 13.8, 2.1, 0.36);

    // --- B. Valley / Meadows / Forest / Highland scatter ---
    const valleyDefs: {
      key: string;
      target: number;
      biomes: string[];
      sMin: number;
      sMax: number;
      yOff: number;
      colR: number;
      harvest?: ResourceId;
      harvestEvery?: number;
      minNy?: number;
    }[] = [
      { key: 'jacaranda_tree', target: 24, biomes: ['meadow', 'forest'], sMin: 0.92, sMax: 1.42, yOff: -0.18, colR: 0.65, harvest: 'wood', harvestEvery: 4 },
      { key: 'alpine_pine_sapling', target: 85, biomes: ['highland', 'forest'], sMin: 0.85, sMax: 1.35, yOff: -0.12, colR: 0.30 },
      { key: 'ph_root_cluster', target: 42, biomes: ['forest', 'bank'], sMin: 0.82, sMax: 1.35, yOff: -0.18, colR: 0.85, harvest: 'wood', harvestEvery: 2 },
      { key: 'ph_stump_alt', target: 56, biomes: ['forest', 'meadow'], sMin: 0.82, sMax: 1.32, yOff: -0.10, colR: 0.52, harvest: 'wood', harvestEvery: 2 },
      { key: 'ph_flowering_shrub', target: 118, biomes: ['meadow', 'forest'], sMin: 0.85, sMax: 1.35, yOff: -0.08, colR: 0 },
      { key: 'ph_periwinkle', target: 188, biomes: ['meadow', 'forest', 'bank'], sMin: 1.05, sMax: 1.65, yOff: -0.04, colR: 0, harvest: 'plant', harvestEvery: 9 },
    ];
    for (const cfg of valleyDefs) {
      let placed = 0;
      let attempts = 0;
      while (placed < cfg.target && attempts < cfg.target * 8) {
        attempts++;
        const x = (rng() * 2 - 1) * 440;
        const z = (rng() * 2 - 1) * 440;
        if (Math.hypot(x, z - 32) < 18) continue;
        if (!isDryAndOffPath(x, z, 0.42, 0.36, cfg.minNy ?? 0.74)) continue;
        if (!cfg.biomes.includes(getBiome(x, z))) continue;
        const sc = cfg.sMin + rng() * (cfg.sMax - cfg.sMin);
        const doHarvest = cfg.harvest && cfg.harvestEvery && placed % cfg.harvestEvery === 0;
        addM(cfg.key, x, z, sc, rng() * Math.PI * 2, cfg.yOff, 0.06, cfg.colR, doHarvest ? cfg.harvest : undefined, 2);
        if (cfg.key === 'jacaranda_tree' || cfg.key === 'ph_root_cluster' || cfg.key === 'ph_stump_alt') {
          pushAo(x, z, (cfg.key === 'jacaranda_tree' ? 2.1 : 1.45) * sc, 0.34);
        }
        placed++;
      }
    }

    // --- C. Desert & Oasis Deluxe CC0 Pack (Quiver trees, boulder+succulent+bush grounded clusters) ---
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const r = OASIS_CENTER.radius * (1.28 + rng() * 0.45);
      const qx = OASIS_CENTER.x + Math.cos(a) * r;
      const qz = OASIS_CENTER.z + Math.sin(a) * r;
      if (getTerrainHeight(qx, qz) > 6.8) {
        addM('ph_quiver_tree', qx, qz, 1.0 + rng() * 0.35, rng() * Math.PI * 2, -0.22, 0.05, 0.55, 'wood', 3);
        pushAo(qx, qz, 1.8, 0.34);
      }
    }
    let qCount = 0;
    let dbCount = 0;
    let dsCount = 0;
    let dshCount = 0;
    for (let i = 0; i < 1800 && (qCount < 34 || dbCount < 88 || dsCount < 115 || dshCount < 128); i++) {
      const x = 225 + rng() * 490;
      const z = -235 + rng() * 470;
      if (Math.hypot(x - OASIS_CENTER.x, z - OASIS_CENTER.z) < OASIS_CENTER.radius + 9) continue;
      if (getBiome(x, z) !== 'desert') continue;
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.74) continue;
      const r = rng();
      if (r < 0.14 && qCount < 34) {
        const sc = 0.88 + rng() * 0.52;
        addM('ph_quiver_tree', x, z, sc, rng() * Math.PI * 2, -0.22, 0.06, 0.52, qCount % 3 === 0 ? 'wood' : undefined, 3);
        pushAo(x, z, 1.65 * sc, 0.34);
        qCount++;
      } else if (r < 0.40 && dbCount < 88) {
        const sc = 0.85 + rng() * 1.45;
        addM('ph_desert_boulder', x, z, sc, rng() * Math.PI * 2, -0.38, 0.10, 1.15, dbCount % 2 === 0 ? 'stone' : 'flint', 2);
        pushAo(x, z, 2.25 * sc, 0.42);
        // V14: Hug desert boulders with succulents & dry desert shrubs so nothing floats on bare sand!
        for (let k = 0; k < 2; k++) {
          const ha = rng() * Math.PI * 2;
          const hr = 1.25 * sc + rng() * 0.75;
          addM(k === 0 ? 'ph_desert_succulent' : 'ph_desert_bush', x + Math.cos(ha) * hr, z + Math.sin(ha) * hr, 0.82 + rng() * 0.45, rng() * Math.PI * 2, -0.05, 0.08);
        }
        dbCount++;
      } else if (r < 0.70 && dsCount < 115) {
        addM('ph_desert_succulent', x, z, 0.90 + rng() * 0.80, rng() * Math.PI * 2, -0.04, 0.08, 0, dsCount % 5 === 0 ? 'plant' : undefined, 2);
        dsCount++;
      } else if (dshCount < 128) {
        addM('ph_desert_bush', x, z, 0.85 + rng() * 0.75, rng() * Math.PI * 2, -0.06, 0.08);
        dshCount++;
      }
    }

    // --- D. Beaches & Tropical Islands (Rock + Conch Shell + Coastal Grass natural micro-clusters!) ---
    for (const isl of ISLANDS) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rng() * 0.4;
        const r = isl.radius * (0.72 + rng() * 0.20);
        const rx = isl.x + Math.cos(a) * r;
        const rz = isl.z + Math.sin(a) * r;
        const ry = getTerrainHeight(rx, rz);
        if (ry < 0.1 || ry > 2.8) continue;
        const sc = 0.85 + rng() * 0.65;
        const isRock = i % 2 === 0;
        addM(isRock ? 'ph_coast_rocks' : 'ph_beach_stones', rx, rz, sc, rng() * Math.PI * 2, -0.22, 0.06, isRock ? 1.1 : 0, i === 0 ? 'stone' : undefined);
        pushAo(rx, rz, (isRock ? 2.1 : 1.3) * sc, 0.36);
        if (isRock) {
          // Cluster lambis shells & dune grass right next to coastal rock!
          for (let k = 0; k < 2; k++) {
            const ca = a + (k === 0 ? 0.9 : -0.8);
            const cr = 1.2 * sc + rng() * 0.6;
            const cx = rx + Math.cos(ca) * cr;
            const cz = rz + Math.sin(ca) * cr;
            if (getTerrainHeight(cx, cz) > 0.18) {
              addM(k === 0 ? 'ph_lambis_shell' : 'ph_beach_grass', cx, cz, k === 0 ? 1.05 + rng() * 0.35 : 0.95 + rng() * 0.4, rng() * Math.PI * 2, -0.02, 0.05);
            }
          }
        }
      }
      for (let i = 0; i < 8; i++) {
        const a = rng() * Math.PI * 2;
        const r = isl.radius * (0.58 + rng() * 0.30);
        const sx = isl.x + Math.cos(a) * r;
        const sz = isl.z + Math.sin(a) * r;
        const sy = getTerrainHeight(sx, sz);
        if (sy < 0.25 || sy > 2.5) continue;
        addM(i % 2 === 0 ? 'ph_lambis_shell' : 'ph_beach_grass', sx, sz, i % 2 === 0 ? 0.95 + rng() * 0.55 : 0.9 + rng() * 0.7, rng() * Math.PI * 2, -0.02, 0.05);
      }
    }
    let shCount = 0;
    let bsCount = 0;
    let crCount = 0;
    let bgCount = 0;
    for (let i = 0; i < 2000 && (shCount < 70 || bsCount < 80 || crCount < 42 || bgCount < 165); i++) {
      const x = (rng() * 2 - 1) * (WORLD_HALF - 55);
      const z = (rng() * 2 - 1) * (WORLD_HALF - 55);
      if (getBiome(x, z) !== 'beach') continue;
      const y = getTerrainHeight(x, z);
      if (y < 0.25 || y > 4.6) continue;
      const r = rng();
      if (r < 0.22 && shCount < 70 && y < 2.4) {
        addM('ph_lambis_shell', x, z, 0.9 + rng() * 0.65, rng() * Math.PI * 2, -0.02, 0.06, 0, shCount % 4 === 0 ? 'flint' : undefined, 2);
        shCount++;
      } else if (r < 0.44 && bsCount < 80 && y < 2.8) {
        addM('ph_beach_stones', x, z, 0.8 + rng() * 0.8, rng() * Math.PI * 2, -0.10, 0.06);
        bsCount++;
      } else if (r < 0.58 && crCount < 42 && y < 3.6) {
        const sc = 0.85 + rng() * 0.85;
        addM('ph_coast_rocks', x, z, sc, rng() * Math.PI * 2, -0.26, 0.08, 1.25, crCount % 2 === 0 ? 'stone' : undefined, 2);
        pushAo(x, z, 2.15 * sc, 0.36);
        const ha = rng() * Math.PI * 2;
        addM('ph_lambis_shell', x + Math.cos(ha) * 1.4, z + Math.sin(ha) * 1.4, 1.05, rng() * Math.PI * 2, -0.02, 0.05);
        addM('ph_beach_grass', x + Math.cos(ha + 2.1) * 1.5, z + Math.sin(ha + 2.1) * 1.5, 1.05, rng() * Math.PI * 2, -0.03, 0.05);
        crCount++;
      } else if (bgCount < 165 && y > 1.0) {
        addM('ph_beach_grass', x, z, 0.85 + rng() * 0.85, rng() * Math.PI * 2, -0.04, 0.06);
        bgCount++;
      }
    }

    // --- E. Snow Mountains (Alpine pine saplings + snow-capped boulders) ---
    let spCount = 0;
    let srCount = 0;
    for (let i = 0; i < 1400 && (spCount < 92 || srCount < 42); i++) {
      const x = (rng() * 2 - 1) * 620;
      const z = -255 - rng() * 440;
      if (getBiome(x, z) !== 'snow_mountain') continue;
      const y = getTerrainHeight(x, z);
      const [, ny] = getTerrainNormal(x, z);
      if (ny < 0.66) continue;
      if (rng() < 0.72 && spCount < 92 && y < 64) {
        addM('alpine_pine_sapling', x, z, 0.90 + rng() * 0.65, rng() * Math.PI * 2, -0.14, 0.05, 0.30, spCount % 5 === 0 ? 'wood' : undefined, 2);
        spCount++;
      } else if (srCount < 42) {
        const sc = 0.90 + rng() * 1.25;
        addM('ph_desert_boulder', x, z, sc, rng() * Math.PI * 2, -0.34, 0.10, 1.15, srCount % 2 === 0 ? 'stone' : 'crystal', 2);
        pushAo(x, z, 2.0 * sc, 0.34);
        srCount++;
      }
    }

    // --- F. V14: ONE single InstancedMesh for feathered Contact AO discs beneath key props (0 cost in Eco+!) ---
    if (aoSpots.length > 0) {
      const aoCanvas = document.createElement('canvas');
      aoCanvas.width = 64;
      aoCanvas.height = 64;
      const ctx = aoCanvas.getContext('2d')!;
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(18, 22, 12, 0.44)');
      g.addColorStop(0.55, 'rgba(20, 24, 14, 0.20)');
      g.addColorStop(1, 'rgba(20, 24, 14, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const aoTex = new THREE.CanvasTexture(aoCanvas);
      aoTex.needsUpdate = true;

      const aoGeo = new THREE.PlaneGeometry(2, 2);
      aoGeo.rotateX(-Math.PI / 2);
      const aoMat = new THREE.MeshBasicMaterial({
        map: aoTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const aoIM = new THREE.InstancedMesh(aoGeo, aoMat, aoSpots.length);
      aoIM.name = 'Props_ContactAO';
      aoIM.renderOrder = 2;
      const up = new THREE.Vector3(0, 1, 0);
      const norm = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      for (let i = 0; i < aoSpots.length; i++) {
        const [ax, az, ar] = aoSpots[i];
        const ay = getTerrainHeight(ax, az);
        const [nx, ny, nz] = getTerrainNormal(ax, az);
        norm.set(nx, ny, nz).normalize();
        quat.setFromUnitVectors(up, norm);
        dummy.position.set(ax, ay + 0.06, az);
        dummy.quaternion.copy(quat);
        dummy.scale.set(ar, 1, ar);
        dummy.updateMatrix();
        aoIM.setMatrixAt(i, dummy.matrix);
      }
      aoIM.instanceMatrix.needsUpdate = true;
      aoIM.computeBoundingSphere();
      this.group.add(aoIM);
    }

    const castKeys = new Set([
      'jacaranda_tree',
      'alpine_pine_sapling',
      'ph_quiver_tree',
      'ph_desert_boulder',
      'ph_coast_rocks',
      'ph_root_cluster',
      'ph_stump_alt',
    ]);
    const microKeys = new Set(['ph_lambis_shell', 'ph_periwinkle', 'ph_beach_stones']);
    const decorKeys = new Set(['ph_desert_succulent', 'ph_desert_bush', 'ph_beach_grass', 'ph_flowering_shrub']);
    for (const [key, mats] of buckets.entries()) {
      if (mats.length === 0) continue;
      const parts = loaded.get(key);
      if (!parts) continue;
      const cast = castKeys.has(key);
      const tier: 'decor' | 'micro' | 'tree' = microKeys.has(key)
        ? 'micro'
        : decorKeys.has(key)
          ? 'decor'
          : 'tree';
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = cast && !p.isFoliage;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.group.add(im);
        this.scaledScatterMeshes.push({ mesh: im, maxCount: mats.length, tier });
        if (shouldOutlineWorldPart(p) && tier !== 'micro') {
          const out = createInstancedOutline(im, 'prop');
          if (out) {
            this.group.add(out);
            this.scaledOutlinePairs.push({ src: im, out });
          }
        }
      }
    }
  }

  /**
   * Dedicated separate-session Namaqualand world showcase built around the user's Google Drive
   * `namaqualand_boulder_02_1k.blend` -> `namaqualand_boulder_drive.glb` monoliths, quiver trees,
   * Gazania/Empodium spring bloom carpets, crystalline succulents, rooibos shrubs & oasis rock-pool.
   */
  private populateNamaqualand(
    loaded: Map<string, MeshPart[]>,
    _quality: QualityPreset,
    rng: () => number,
    onProgress: (pct: number, label: string) => void
  ): void {
    const dummy = new THREE.Object3D();
    const buckets = new Map<string, THREE.Matrix4[]>();
    const aoSpots: [number, number, number][] = [];

    const addM = (
      key: string,
      x: number,
      z: number,
      scale: number,
      ry: number,
      yOff = -0.14,
      tilt = 0.05,
      colR = 0,
      harvestRes?: ResourceId,
      harvestQty = 2,
      aoR = 0
    ) => {
      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y + yOff, z);
      dummy.rotation.set((rng() - 0.5) * tilt, ry, (rng() - 0.5) * tilt);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(dummy.matrix.clone());
      if (colR > 0) this.colliders.push({ x, z, r: colR * scale });
      if (aoR > 0) aoSpots.push([x, z, aoR * scale]);
      if (harvestRes) {
        this.harvestNodes.push({
          id: `nmq_${key}_${list.length}`,
          resource: harvestRes,
          x,
          y,
          z,
          baseQty: harvestQty,
          cooldownUntil: 0,
        });
      }
    };

    const placeStatic = (key: string, x: number, z: number, ry: number, scale: number, yOff = -0.16, cast = true) => {
      const parts = loaded.get(key);
      if (!parts) return 0;
      const g = new THREE.Group();
      const y = getTerrainHeight(x, z);
      g.position.set(x, y + yOff, z);
      g.rotation.y = ry;
      g.scale.setScalar(scale);
      for (const p of parts) {
        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.castShadow = cast && !p.isFoliage;
        mesh.receiveShadow = true;
        if (shouldOutlineWorldPart(p)) attachToonOutline(mesh, 'prop');
        g.add(mesh);
      }
      this.group.add(g);
      return y;
    };

    // 1. Inviting Namaqualand camp + signposts right near spawn (0, 32)
    const campY = placeStatic('campfire_ring', 13, 24, 0.4, 1.12, -0.06, false);
    this.campfirePos.set(13, campY, 24);
    placeStatic('bench_log', 9.8, 22.8, 1.15, 1.05, -0.06, true);
    placeStatic('bench_log', 16.0, 25.4, -2.0, 1.05, -0.06, true);
    for (const [sx, sz, ry] of [
      [-5.2, 24.5, -0.35],
      [6.4, 21.5, 0.95],
      [-28.0, 36.5, 1.8],
      [66.0, 26.0, 1.35],
    ] as [number, number, number][]) {
      placeStatic('wooden_signpost', sx, sz, ry, 1.05, -0.10, true);
      this.colliders.push({ x: sx, z: sz, r: 0.35 });
    }

    // 2. Hero Google Drive Namaqualand granite monoliths framing the spawn vista straight ahead!
    const heroMonoliths: [number, number, number, number, number][] = [
      [-10.5, 13.5, 0.42, 3.3, -0.68],
      [11.8, 10.2, 2.35, 3.8, -0.82],
      [-22.0, -16.0, 0.85, 5.2, -1.15], // Monumental Drive landmark POI!
      [-14.5, -18.5, 3.10, 3.6, -0.78],
      [-28.8, -11.5, 1.92, 3.2, -0.70],
      [18.5, -14.0, 1.15, 4.4, -0.96],
      [-4.2, -26.5, 2.72, 3.1, -0.66],
      [34.0, 22.0, 0.25, 3.4, -0.72],
      [-34.0, 28.0, 1.65, 3.6, -0.78],
    ];
    for (const [bx, bz, ry, sc, yOff] of heroMonoliths) {
      addM('namaqualand_boulder_drive', bx, bz, sc, ry, yOff, 0.04, 1.02, 'stone', 3, 1.35);
      // Skirt foreground monoliths with iconic spring Gazanias, Empodium & iceplants!
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rng() * 0.4;
        const r = 1.6 * sc + rng() * 1.4;
        const fx = bx + Math.cos(a) * r;
        const fz = bz + Math.sin(a) * r;
        const pick = k % 3 === 0 ? 'ph_desert_succulent' : k % 2 === 0 ? 'ph_flower_orange' : 'ph_flower_yellow';
        addM(pick, fx, fz, 1.0 + rng() * 0.65, rng() * Math.PI * 2, -0.05, 0.06);
      }
    }

    // Glowing mineral crystal cluster tucked beside the hero Drive monolith
    const cryParts = loaded.get('crystal_node');
    if (cryParts) {
      for (const [cx, cz, sc] of [
        [-6.8, 17.5, 1.12],
        [-18.0, -11.5, 1.32],
      ] as [number, number, number][]) {
        const cy = placeStatic('crystal_node', cx, cz, rng() * 6, sc, -0.10, true);
        const cl = new THREE.PointLight(0x28c8ff, 1.9, 8.5, 1.8);
        cl.position.set(cx, cy + 1.0, cz);
        this.group.add(cl);
        this.heroCryLights.push(cl);
        this.harvestNodes.push({ id: `nmq_cry_${cx}`, resource: 'crystal', x: cx, y: cy, z: cz, baseQty: 2, cooldownUntil: 0 });
      }
    }

    // 3. Silhouette Quiver trees framing spawn, monoliths & Quiver Ridge!
    const heroQuivers: [number, number, number, number][] = [
      [-15.5, 22.0, 1.18, 0.6],
      [17.2, 19.5, 1.24, 2.2],
      [-7.2, 4.8, 1.06, 1.3],
      [8.6, 1.5, 1.14, 2.8],
      [-18.5, -2.5, 1.32, 0.9],
      [22.5, -6.0, 1.26, 3.1],
      [-28.0, 12.0, 1.12, 1.7],
      [30.0, 8.0, 1.22, 0.4],
    ];
    for (const [qx, qz, sc, ry] of heroQuivers) {
      addM('ph_quiver_tree', qx, qz, sc, ry, -0.22, 0.05, 0.52, 'wood', 3, 1.6);
    }

    // 4. Stratified dramatic horizon cliff walls framing the reserve
    const cliffs: [number, number, number, number][] = [
      [-148, -148, 0.6, 2.2],
      [-118, -158, 1.9, 1.9],
      [-172, -118, 2.5, 2.0],
      [24, -242, 0.3, 2.4],
      [-18, -238, 1.4, 2.1],
      [68, -234, 2.7, 2.0],
      [154, -92, 1.1, 1.95],
      [225, 38, 2.2, 2.1],
      [212, 82, 0.8, 1.85],
    ];
    for (const [cx, cz, ry, sc] of cliffs) {
      placeStatic('cliff_rock', cx, cz, ry, sc, -4.4, true);
      this.colliders.push({ x: cx, z: cz, r: 3.6 * sc });
    }

    // 5. Oasis rock-pool palms, boulders & shore pebbles at (185, 42)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rng() * 0.25;
      const r = OASIS_CENTER.radius + 4.5 + rng() * 14;
      const px = OASIS_CENTER.x + Math.cos(a) * r;
      const pz = OASIS_CENTER.z + Math.sin(a) * r;
      if (i % 2 === 0) addM('desert_palm', px, pz, 1.05 + rng() * 0.48, rng() * 6.28, -0.22, 0.05, 0.46, 'wood', 3, 1.8);
      else addM('namaqualand_boulder_drive', px, pz, 1.4 + rng() * 1.9, rng() * 6.28, -0.45, 0.06, 0.95, 'stone', 2, 1.1);
    }
    for (let i = 0; i < 42; i++) {
      const a = rng() * Math.PI * 2;
      const r = OASIS_CENTER.radius - 2.0 + rng() * 11;
      const sx = OASIS_CENTER.x + Math.cos(a) * r;
      const sz = OASIS_CENTER.z + Math.sin(a) * r;
      addM('ph_beach_stones', sx, sz, 0.85 + rng() * 0.65, rng() * 6.28, -0.06, 0.08);
    }

    // 6. Stone Cairns marking each Namaqualand POI
    const cairnParts = loaded.get('stone_cairn');
    if (cairnParts) {
      for (const poi of POINTS_OF_INTEREST) {
        if (poi.id === 'spawn_clearing' || poi.id === 'namaqua_monoliths') continue;
        const cg = new THREE.Group();
        const cy = getTerrainHeight(poi.x, poi.z);
        cg.position.set(poi.x, cy - 0.08, poi.z);
        cg.rotation.y = rng() * Math.PI * 2;
        for (const p of cairnParts) {
          const mesh = new THREE.Mesh(p.geometry, p.material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (p.material.emissiveIntensity > 0 || p.material.name.toLowerCase().includes('glow')) {
            this.cairnGems.push(mesh);
          }
          cg.add(mesh);
        }
        this.group.add(cg);
      }
    }

    onProgress(86, 'Semis des fleurs de Namaqualand et kokerbooms…');

    // 7. Massive scattered Drive monolith outcrops, Quiver trees, succulents, rooibos, saguaros & dry branches!
    for (let i = 0; i < 145; i++) {
      const a = rng() * Math.PI * 2;
      const r = 34 + Math.pow(rng(), 0.72) * 340;
      const x = Math.cos(a) * r;
      const z = 20 + Math.sin(a) * r;
      if (getPathFactor(x, z) > 0.25 || getWaterSurfaceHeight(x, z) !== null) continue;
      if (Math.hypot(x - 13, z - 24) < 9 || Math.hypot(x, z - 32) < 16) continue;
      const sc = 1.6 + rng() * 2.8;
      addM('namaqualand_boulder_drive', x, z, sc, rng() * 6.28, -0.22 * sc, 0.08, 0.96, i % 3 === 0 ? 'stone' : i % 3 === 1 ? 'flint' : undefined, 2, 1.15);
      // Natural cluster of succulent & wildflower around monolith feet
      for (let k = 0; k < 2; k++) {
        const ha = rng() * 6.28;
        const hr = 1.3 * sc + rng() * 1.4;
        addM(k === 0 ? 'ph_desert_succulent' : 'ph_desert_bush', x + Math.cos(ha) * hr, z + Math.sin(ha) * hr, 0.85 + rng() * 0.55, rng() * 6.28, -0.05, 0.08);
      }
    }

    for (let i = 0; i < 120; i++) {
      const isRidge = i < 42;
      const x = isRidge ? 116 + (rng() - 0.5) * 140 : (rng() - 0.5) * 660;
      const z = isRidge ? -54 + (rng() - 0.5) * 140 : (rng() - 0.5) * 660;
      if (getPathFactor(x, z) > 0.25 || getWaterSurfaceHeight(x, z) !== null) continue;
      if (Math.hypot(x, z - 32) < 18) continue;
      const sc = 0.92 + rng() * 0.62;
      addM('ph_quiver_tree', x, z, sc, rng() * 6.28, -0.22, 0.06, 0.52, i % 3 === 0 ? 'wood' : undefined, 3, 1.5);
    }

    for (let i = 0; i < 75; i++) {
      const x = (rng() - 0.5) * 620;
      const z = (rng() - 0.5) * 620;
      if (getPathFactor(x, z) > 0.28 || getWaterSurfaceHeight(x, z) !== null || Math.hypot(x, z - 32) < 18) continue;
      const rPick = rng();
      if (rPick < 0.35) addM('ph_dead_trunk', x, z, 0.85 + rng() * 0.55, rng() * 6.28, -0.14, 0.08, 0.45, 'wood', 2, 0.9);
      else if (rPick < 0.65) addM('cactus_saguaro', x, z, 0.95 + rng() * 0.55, rng() * 6.28, -0.15, 0.04, 0.45, 'plant', 2, 0.7);
      else addM('ph_rock_layered', x, z, 1.1 + rng() * 1.4, rng() * 6.28, -0.35, 0.08, 0.95, 'stone', 2, 1.0);
    }

    for (let i = 0; i < 180; i++) {
      const x = (rng() - 0.5) * 540;
      const z = (rng() - 0.5) * 540;
      if (getPathFactor(x, z) > 0.3 || getWaterSurfaceHeight(x, z) !== null || Math.hypot(x, z - 32) < 11) continue;
      const pick = rng() < 0.42 ? 'ph_desert_bush' : rng() < 0.78 ? 'ph_desert_succulent' : 'ph_dry_branches';
      addM(pick, x, z, 0.85 + rng() * 0.8, rng() * 6.28, -0.05, 0.08, 0, i % 7 === 0 ? 'plant' : undefined, 2);
    }

    // Harvestable berry bushes near camp/oasis for early food!
    for (let i = 0; i < 28; i++) {
      const a = rng() * 6.28;
      const r = 10 + rng() * 88;
      const bx = Math.cos(a) * r;
      const bz = 28 + Math.sin(a) * r;
      if (getPathFactor(bx, bz) > 0.25 || getWaterSurfaceHeight(bx, bz) !== null) continue;
      addM('berry_bush', bx, bz, 0.95 + rng() * 0.35, rng() * 6.28, -0.04, 0.05, 0.35, 'berry', 2);
    }

    // 8. Signature Namaqualand Spring Wildflower Carpets (Gazania orange + Empodium yellow + Dandelions!)
    onProgress(94, 'Floraison de printemps (gazanias & empodium)…');
    for (let i = 0; i < 95; i++) {
      // Lush foreground wildflower meadow framing the golden trail!
      const a = rng() * Math.PI * 2;
      const r = 4.2 + Math.pow(rng(), 0.78) * 34;
      const fx = Math.cos(a) * r;
      const fz = 22 + Math.sin(a) * r;
      if (getPathFactor(fx, fz) > 0.55) continue;
      const pick = i % 5 === 0 ? 'ph_dandelion' : i % 2 === 0 ? 'ph_flower_orange' : 'ph_flower_yellow';
      addM(pick, fx, fz, 1.15 + rng() * 0.85, rng() * 6.28, -0.04, 0.06);
    }
    for (let i = 0; i < 620; i++) {
      // Broad blooming valleys (-118, 62) & (62, 145) plus plateau drifts
      let fx: number, fz: number;
      if (i < 240) {
        fx = -118 + (rng() - 0.5) * 165;
        fz = 62 + (rng() - 0.5) * 165;
      } else if (i < 420) {
        fx = 62 + (rng() - 0.5) * 155;
        fz = 145 + (rng() - 0.5) * 145;
      } else {
        fx = (rng() - 0.5) * 440;
        fz = (rng() - 0.5) * 440;
      }
      if (getPathFactor(fx, fz) > 0.35 || getWaterSurfaceHeight(fx, fz) !== null) continue;
      const pick = rng() < 0.48 ? 'ph_flower_orange' : rng() < 0.84 ? 'ph_flower_yellow' : 'ph_dandelion';
      addM(pick, fx, fz, 1.05 + rng() * 0.95, rng() * 6.28, -0.04, 0.06);
    }

    // 9. One-draw-call Contact AO discs grounding every monolith, boulder & quiver tree!
    if (aoSpots.length > 0) {
      const aoCanvas = document.createElement('canvas');
      aoCanvas.width = 64;
      aoCanvas.height = 64;
      const ctx = aoCanvas.getContext('2d')!;
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(34, 18, 10, 0.42)');
      g.addColorStop(0.55, 'rgba(34, 18, 10, 0.18)');
      g.addColorStop(1, 'rgba(34, 18, 10, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const aoTex = new THREE.CanvasTexture(aoCanvas);
      aoTex.needsUpdate = true;
      const aoGeo = new THREE.PlaneGeometry(2, 2);
      aoGeo.rotateX(-Math.PI / 2);
      const aoMat = new THREE.MeshBasicMaterial({
        map: aoTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const aoIM = new THREE.InstancedMesh(aoGeo, aoMat, aoSpots.length);
      aoIM.name = 'Props_ContactAO';
      aoIM.renderOrder = 2;
      const up = new THREE.Vector3(0, 1, 0);
      const norm = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      for (let i = 0; i < aoSpots.length; i++) {
        const [ax, az, ar] = aoSpots[i];
        const ay = getTerrainHeight(ax, az);
        const [nx, ny, nz] = getTerrainNormal(ax, az);
        norm.set(nx, ny, nz).normalize();
        quat.setFromUnitVectors(up, norm);
        dummy.position.set(ax, ay + 0.06, az);
        dummy.quaternion.copy(quat);
        dummy.scale.set(ar, 1, ar);
        dummy.updateMatrix();
        aoIM.setMatrixAt(i, dummy.matrix);
      }
      aoIM.instanceMatrix.needsUpdate = true;
      aoIM.computeBoundingSphere();
      this.group.add(aoIM);
    }

    // 10. Flush all Namaqualand InstancedMeshes with Eco+ scaling tiers!
    const castKeys = new Set(['namaqualand_boulder_drive', 'ph_quiver_tree', 'ph_dead_trunk', 'ph_rock_layered', 'desert_palm', 'cactus_saguaro']);
    const microKeys = new Set(['ph_beach_stones', 'ph_dandelion']);
    const decorKeys = new Set(['ph_desert_succulent', 'ph_desert_bush', 'ph_dry_branches', 'ph_flower_orange', 'ph_flower_yellow']);
    for (const [key, mats] of buckets.entries()) {
      if (mats.length === 0) continue;
      const parts = loaded.get(key);
      if (!parts) continue;
      const cast = castKeys.has(key);
      const tier: 'decor' | 'micro' | 'tree' = microKeys.has(key) ? 'micro' : decorKeys.has(key) ? 'decor' : 'tree';
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = cast && !p.isFoliage;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.group.add(im);
        this.scaledScatterMeshes.push({ mesh: im, maxCount: mats.length, tier });
        if (shouldOutlineWorldPart(p) && tier !== 'micro') {
          const out = createInstancedOutline(im, 'prop');
          if (out) {
            this.group.add(out);
            this.scaledOutlinePairs.push({ src: im, out });
          }
        }
      }
    }

    onProgress(100, 'Réserve de Namaqualand prête !');
  }

  private buildGrassAndFlowers(loaded: Map<string, MeshPart[]>, quality: QualityPreset, rng: () => number): void {
    const dummy = new THREE.Object3D();

    // Dual sculpted Blender grass tuft InstancedMeshes (`grass_clump_1` & `grass_clump_2`)
    const gKeys = ['grass_clump_1', 'grass_clump_2'];
    for (let v = 0; v < 2; v++) {
      const parts = loaded.get(gKeys[v])!;
      const p = parts[0];
      const im = new THREE.InstancedMesh(p.geometry, p.material, this.grassMaxPerVariant);
      let placed = 0;
      let attempts = 0;
      while (placed < this.grassMaxPerVariant && attempts < this.grassMaxPerVariant * 4) {
        attempts++;
        // Concentrate lush meadow grass densely around clearing, arch, camp, plains & lake!
        const zone = rng();
        let x: number;
        let z: number;
        if (zone < 0.34) {
          const rad = Math.pow(rng(), 0.68) * 68;
          const ang = rng() * Math.PI * 2;
          x = Math.cos(ang) * rad - 4;
          z = Math.sin(ang) * rad + 22;
        } else if (zone < 0.62) {
          const rad = Math.pow(rng(), 0.72) * 85;
          const ang = rng() * Math.PI * 2;
          x = Math.cos(ang) * rad - 82;
          z = Math.sin(ang) * rad + 78;
        } else {
          const rad = Math.pow(rng(), 0.75) * 215;
          const ang = rng() * Math.PI * 2;
          x = Math.cos(ang) * rad - 14;
          z = Math.sin(ang) * rad - 8;
        }
        const y = getTerrainHeight(x, z);
        const wY = getWaterSurfaceHeight(x, z);
        if (wY !== null && y < wY + 0.25) continue;
        if (getPathFactor(x, z) > 0.52) continue;
        const [, ny] = getTerrainNormal(x, z);
        if (ny < 0.78) continue;
        const b = getBiome(x, z);
        if (b === 'desert' || b === 'ocean' || b === 'beach' || b === 'snow_mountain') continue;

        dummy.position.set(x, y - 0.04, z);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        const s = b === 'meadow' ? 1.12 + rng() * 0.72 : 0.92 + rng() * 0.65;
        dummy.scale.set(s, s * (0.76 + rng() * 0.44), s);
        dummy.updateMatrix();
        im.setMatrixAt(placed++, dummy.matrix);
      }
      this.placedGrass.push(placed);
      im.count = Math.min(placed, Math.floor(quality.grassCount / 2));
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      im.castShadow = false;
      this.group.add(im);
      this.grassMeshes.push(im);
    }

    // Two distinct Blender flower patch models: daisies (`flower_patch_1`) & lavender/bluebells (`flower_patch_2`)
    const fConfigs = [
      { key: 'flower_patch_1', cx: -120, cz: 82, spread: 145 },
      { key: 'flower_patch_2', cx: -102, cz: 128, spread: 115 },
    ];
    for (let v = 0; v < fConfigs.length; v++) {
      const cfg = fConfigs[v];
      const parts = loaded.get(cfg.key)!;
      const mats: THREE.Matrix4[] = [];
      let attempts = 0;
      while (mats.length < this.flowerMaxPerVariant && attempts < this.flowerMaxPerVariant * 6) {
        attempts++;
        const rad = Math.pow(rng(), 0.75) * cfg.spread;
        const ang = rng() * Math.PI * 2;
        let x = cfg.cx + Math.cos(ang) * rad;
        let z = cfg.cz + Math.sin(ang) * rad;
        // Also seed lively patches right near starting clearing so first sight pops!
        if (attempts < 420) {
          x = (rng() - 0.5) * 85 - 6;
          z = (rng() - 0.5) * 78 + 24;
        }
        const y = getTerrainHeight(x, z);
        const wY = getWaterSurfaceHeight(x, z);
        if (wY !== null && y < wY + 0.5) continue;
        if (getPathFactor(x, z) > 0.35) continue;
        const [, ny] = getTerrainNormal(x, z);
        if (ny < 0.80) continue;
        if (v === 0 && getBiome(x, z) !== 'meadow' && rng() > 0.32) continue;

        dummy.position.set(x, y - 0.04, z);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.85 + rng() * 0.75);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
      }
      this.placedFlowers.push(mats.length);
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
        for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
        im.count = Math.min(mats.length, Math.floor(quality.flowerCount / 2));
        im.instanceMatrix.needsUpdate = true;
        im.receiveShadow = true;
        im.castShadow = false;
        this.group.add(im);
        this.flowerMeshes.push(im);
      }
    }
  }

  private buildWaterLilies(loaded: Map<string, MeshPart[]>, rng: () => number): void {
    const parts = loaded.get('water_lily_flower')!;
    const count = 56;
    const mats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 420 && mats.length < count; i++) {
      const ang = rng() * Math.PI * 2;
      const r = 10 + rng() * 44;
      const x = 78 + Math.cos(ang) * r * 1.1;
      const z = 82 + Math.sin(ang) * r * 0.85;
      const bed = getTerrainHeight(x, z);
      if (WATER_Y_LOW - bed > 0.5 && WATER_Y_LOW - bed < 3.4) {
        dummy.position.set(x, WATER_Y_LOW + 0.04, z);
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.8 + rng() * 0.75);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
        this.lilyPositions.push(new THREE.Vector3(x, WATER_Y_LOW, z));
      }
    }

    for (const p of parts) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.receiveShadow = true;
      this.group.add(im);
    }
  }

  private injectWindAndSeasonShader(
    mat: THREE.MeshStandardMaterial,
    isFoliage: boolean,
    isPine: boolean,
    isGrass = false,
    isMaple = false,
    isBackfaceLit = false,
    isWarmBlossom = false
  ): void {
    mat.customProgramCacheKey = () =>
      `foliage-v12-${isFoliage ? 1 : 0}-${isPine ? 1 : 0}-${isGrass ? 1 : 0}-${isMaple ? 1 : 0}-${isBackfaceLit ? 1 : 0}-${isWarmBlossom ? 1 : 0}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.sharedUniforms.uTime;
      shader.uniforms.uWindStrength = this.sharedUniforms.uWindStrength;
      shader.uniforms.uWindDir = this.sharedUniforms.uWindDir;
      shader.uniforms.uSnowAmount = this.sharedUniforms.uSnowAmount;
      shader.uniforms.uFoliageTint = this.sharedUniforms.uFoliageTint;
      shader.uniforms.uMapleTint = this.sharedUniforms.uMapleTint;
      shader.uniforms.uPineSnow = this.sharedUniforms.uPineSnow;
      shader.uniforms.uSunDir = this.sharedUniforms.uSunDir;
      shader.uniforms.uSunColor = this.sharedUniforms.uSunColor;
      shader.uniforms.uDayFactor = this.sharedUniforms.uDayFactor;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWindStrength;
           uniform vec2 uWindDir;
           varying vec3 vFoliageWPos;
           varying vec3 vFoliageWNorm;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 wOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             wOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           #endif
           float swayWeight = ${isGrass ? 'clamp(transformed.y * 1.45, 0.0, 1.0) * 0.16' : 'smoothstep(1.2, 5.2, transformed.y) * 0.22'};
           float phase = uTime * (1.2 + uWindStrength * 1.2) + wOrigin.x * 0.17 + wOrigin.z * 0.13;
           float sway = (sin(phase) + 0.35 * sin(phase * 2.1 + 1.4)) * uWindStrength * swayWeight;
           transformed.x += uWindDir.x * sway;
           transformed.z += uWindDir.y * sway;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 fwp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             fwp = instanceMatrix * fwp;
           #endif
           fwp = modelMatrix * fwp;
           vFoliageWPos = fwp.xyz;
           mat3 nMat = mat3(modelMatrix);
           #ifdef USE_INSTANCING
             nMat = nMat * mat3(instanceMatrix);
           #endif
           vFoliageWNorm = normalize(nMat * objectNormal);`
        );

      let frag = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uSnowAmount;
           uniform vec3 uFoliageTint;
           uniform vec3 uMapleTint;
           uniform float uPineSnow;
           uniform vec3 uSunDir;
           uniform vec3 uSunColor;
           uniform float uDayFactor;
           varying vec3 vFoliageWPos;
           varying vec3 vFoliageWNorm;`
        );
      if (isBackfaceLit) {
        // Prevent DoubleSide backface normal flip from turning grass & willow curtains pitch black!
        frag = frag.replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
           vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
           normal = normalize(mix(abs(normal), upView, 0.85));`
        );
      }
      frag = frag
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
             ${isMaple ? 'diffuseColor.rgb *= uMapleTint;' : isFoliage ? `diffuseColor.rgb *= uFoliageTint${isGrass ? ' * 1.24' : ''};` : ''}
             float upS = smoothstep(${isPine ? '0.28' : '0.45'}, 0.85, ${isBackfaceLit ? '1.0' : 'vFoliageWNorm.y'});
             float snowCap = clamp(${isPine ? 'uPineSnow' : 'uSnowAmount'} * upS * ${isGrass ? '0.86' : '0.78'}, 0.0, 0.88);
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.94, 0.99), snowCap);`
        )
        .replace(
          '#include <opaque_fragment>',
          `{
             // Lightweight stylized subsurface scattering (SSS) & warm sun-side leaf glow!
             vec3 sV = normalize(cameraPosition - vFoliageWPos);
             vec3 sL = normalize(uSunDir);
             float backT = pow(max(dot(-sV, sL), 0.0), 2.6);
             float sunSide = 0.5 + 0.5 * dot(normalize(vFoliageWNorm), sL);
             vec3 sssTint = ${isWarmBlossom ? 'vec3(1.0, 0.56, 0.62)' : 'vec3(0.62, 0.92, 0.24)'};
             outgoingLight += uSunColor * sssTint * (backT * 0.24 + sunSide * 0.07) * uDayFactor * (1.0 - uSnowAmount * 0.55);
           }
           #include <opaque_fragment>`
        );
      shader.fragmentShader = frag;
    };
  }

  private injectSnowShader(mat: THREE.MeshStandardMaterial): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowAmount = this.sharedUniforms.uSnowAmount;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vSnowWNorm;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           mat3 snMat = mat3(modelMatrix);
           #ifdef USE_INSTANCING
             snMat = snMat * mat3(instanceMatrix);
           #endif
           vSnowWNorm = normalize(snMat * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uSnowAmount;
           varying vec3 vSnowWNorm;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float upRock = smoothstep(0.50, 0.86, vSnowWNorm.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.94, 0.99), clamp(uSnowAmount * upRock * 0.92, 0.0, 0.92));`
        );
    };
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    state: WorldState,
    quality: QualityPreset,
    dayFactor: number,
    sunDir?: THREE.Vector3,
    sunColor?: THREE.Color
  ): void {
    this.sharedUniforms.uTime.value = elapsed;
    this.sharedUniforms.uWindStrength.value = state.windStrength;
    this.sharedUniforms.uWindDir.value.set(Math.cos(state.windAngle), Math.sin(state.windAngle));
    this.sharedUniforms.uSnowAmount.value = state.snowAmount;
    this.sharedUniforms.uPineSnow.value = state.snowAmount;
    this.sharedUniforms.uDayFactor.value = dayFactor;
    if (sunDir) this.sharedUniforms.uSunDir.value.copy(sunDir);
    if (sunColor) this.sharedUniforms.uSunColor.value.copy(sunColor);

    // Smooth seasonal foliage & maple tints
    // Dynamic day/night glow for emerald crystals, cottage windows & lantern posts (warm amber at night, crisp glass/gems in day!)
    const nightAmt = Math.max(0, Math.min(1, 1.05 - dayFactor * 1.25));
    const winEmit = 0.05 + nightAmt * 1.15;
    for (let i = 0; i < this.windowGlassMats.length; i++) {
      this.windowGlassMats[i].emissiveIntensity = winEmit;
    }
    const lanEmit = 0.30 + nightAmt * 1.20;
    for (let i = 0; i < this.lanternGlowMats.length; i++) {
      this.lanternGlowMats[i].emissiveIntensity = lanEmit;
    }
    const cryEmit = 1.35 + nightAmt * 0.95 + Math.sin(elapsed * 2.4) * 0.16;
    for (let i = 0; i < this.crystalMats.length; i++) {
      this.crystalMats[i].emissiveIntensity = cryEmit;
    }

    const sb = ((state.seasonBlend % 4) + 4) % 4;
    if (sb < 1) {
      this.baseFoliageColor.copy(this.springTint).lerp(this.summerTint, sb);
      this.tmpMaple.copy(this.mapleSpring).lerp(this.mapleSummer, sb);
    } else if (sb < 2) {
      this.baseFoliageColor.copy(this.summerTint).lerp(this.autumnTint, sb - 1);
      this.tmpMaple.copy(this.mapleSummer).lerp(this.mapleAutumn, sb - 1);
    } else if (sb < 3) {
      this.baseFoliageColor.copy(this.autumnTint).lerp(this.winterTint, sb - 2);
      this.tmpMaple.copy(this.mapleAutumn).lerp(this.mapleWinter, sb - 2);
    } else {
      this.baseFoliageColor.copy(this.winterTint).lerp(this.springTint, sb - 3);
      this.tmpMaple.copy(this.mapleWinter).lerp(this.mapleSpring, sb - 3);
    }
    this.sharedUniforms.uFoliageTint.value.copy(this.baseFoliageColor);
    this.sharedUniforms.uMapleTint.value.copy(this.tmpMaple);

    // Update dynamic grass & flower counts per quality tier
    const halfGrass = Math.floor(quality.grassCount / 2);
    for (let v = 0; v < this.grassMeshes.length; v++) {
      this.grassMeshes[v].count = Math.min(this.placedGrass[v] || 0, halfGrass);
    }
    const halfFlowers = Math.floor(quality.flowerCount / 2);
    const hideFlowers = state.snowAmount >= 0.65;
    for (const fm of this.flowerMeshes) {
      fm.visible = !hideFlowers;
      fm.count = Math.min(fm.instanceMatrix.count, halfFlowers);
    }

    if (quality.decorScale !== this.lastDecorScale || quality.treeScale !== this.lastTreeScale) {
      this.lastDecorScale = quality.decorScale;
      this.lastTreeScale = quality.treeScale;
      const ds = quality.decorScale;
      const ts = quality.treeScale;
      const hideMicro = ds < 0.5;
      for (let i = 0; i < this.heroCryLights.length; i++) {
        this.heroCryLights[i].visible = ds >= 0.1 || i === 0;
      }
      for (let i = 0; i < this.scaledScatterMeshes.length; i++) {
        const entry = this.scaledScatterMeshes[i];
        if (entry.tier === 'micro') {
          entry.mesh.visible = !hideMicro;
          entry.mesh.count = hideMicro ? 0 : entry.maxCount;
        } else if (entry.tier === 'tree') {
          const target = ts >= 0.99 ? entry.maxCount : Math.max(4, Math.round(entry.maxCount * ts));
          entry.mesh.visible = target > 0;
          entry.mesh.count = target;
        } else {
          const target = ds >= 0.99 ? entry.maxCount : Math.max(2, Math.round(entry.maxCount * ds));
          entry.mesh.visible = target > 0;
          entry.mesh.count = target;
        }
      }
      for (let i = 0; i < this.scaledOutlinePairs.length; i++) {
        const pair = this.scaledOutlinePairs[i];
        pair.out.visible = pair.src.visible;
        pair.out.count = pair.src.count;
      }
    }

    // Flickering warm campfire light + rising embers
    if (this.campfireLight) {
      const duskBoost = 1.0 + (1.0 - dayFactor) * 1.45;
      this.campfireLight.intensity = (2.4 + Math.sin(elapsed * 8.5) * 0.45 + Math.cos(elapsed * 13.7) * 0.25) * duskBoost;
    }
    if (this.emberPoints && this.emberSeeds) {
      const attr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.emberSeeds.length; i++) {
        let y = attr.getY(i) + dt * (0.75 + this.emberSeeds[i] * 0.9);
        let x = attr.getX(i) + Math.sin(elapsed * 2.1 + i) * dt * 0.22;
        let z = attr.getZ(i) + Math.cos(elapsed * 1.8 + i) * dt * 0.22;
        if (y > this.campfirePos.y + 3.4) {
          y = this.campfirePos.y - 0.1;
          x = this.campfirePos.x + (Math.sin(elapsed * 5 + i * 3) * 0.35);
          z = this.campfirePos.z + (Math.cos(elapsed * 4 + i * 5) * 0.35);
        }
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }

    // Subtle floating glow animation on POI cairn crystals (anchored to baseY — zero drift!)
    for (let i = 0; i < this.cairnGems.length; i++) {
      const g = this.cairnGems[i];
      if (g.userData.baseY === undefined) g.userData.baseY = g.position.y;
      g.rotation.y = elapsed * 1.1 + i;
      g.position.y = (g.userData.baseY as number) + Math.sin(elapsed * 2.2 + i) * 0.08;
    }

    // Update harvest/build burst particle physics
    let anyBurst = false;
    for (let i = 0; i < this.burstData.length; i++) {
      const p = this.burstData[i];
      if (p.life <= 0) continue;
      anyBurst = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.life = 0;
        this.burstPos[i * 3 + 1] = -999;
      } else {
        p.vy -= 9.5 * dt;
        this.burstPos[i * 3] += p.vx * dt;
        this.burstPos[i * 3 + 1] += p.vy * dt;
        this.burstPos[i * 3 + 2] += p.vz * dt;
      }
    }
    if (anyBurst) {
      this.burstPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Smooth visual regrowth for harvested crystal/starter nodes
    for (let i = 0; i < this.harvestNodes.length; i++) {
      const n = this.harvestNodes[i];
      if (!n.visualGroup) continue;
      const ready = elapsed >= n.cooldownUntil;
      n.visualGroup.visible = ready;
    }

    // Dynamic Oak LOD0 / LOD1 swap — ONLY re-upload GPU instance matrices when moved > 6m or LOD/treeScale changed!
    const movedSq =
      (playerPos.x - this.lastOakUpdateX) * (playerPos.x - this.lastOakUpdateX) +
      (playerPos.z - this.lastOakUpdateZ) * (playerPos.z - this.lastOakUpdateZ);
    if (movedSq > 36 || quality.lodDistance !== this.lastLodDist || quality.viewDistance !== this.lastViewDist) {
      this.lastOakUpdateX = playerPos.x;
      this.lastOakUpdateZ = playerPos.z;
      this.lastLodDist = quality.lodDistance;
      this.lastViewDist = quality.viewDistance;

      const lodSq = quality.lodDistance * quality.lodDistance;
      const viewSq = (quality.viewDistance + 60) * (quality.viewDistance + 60);
      const oakStep = quality.treeScale < 0.4 ? 3 : quality.treeScale < 0.8 ? 2 : 1;
      let c0 = 0;
      let c1 = 0;
      for (let i = 0; i < this.oakPositions.length; i++) {
        const p = this.oakPositions[i];
        const dx = p.x - playerPos.x;
        const dz = p.z - playerPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= lodSq) {
          for (const im of this.oakLod0Parts) im.setMatrixAt(c0, this.oakMatrices[i]);
          c0++;
        } else if (dSq <= viewSq && (i < 16 || i % oakStep === 0)) {
          for (const im of this.oakLod1Parts) im.setMatrixAt(c1, this.oakMatrices[i]);
          c1++;
        }
      }
      for (const im of this.oakLod0Parts) {
        im.count = c0;
        im.instanceMatrix.needsUpdate = true;
      }
      for (const out of this.oakLod0Outlines) {
        out.count = c0;
      }
      for (const im of this.oakLod1Parts) {
        im.count = c1;
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
