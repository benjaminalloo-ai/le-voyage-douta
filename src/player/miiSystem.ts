import * as THREE from 'three';
import type { VillagerRole } from '../core/craftingData';
import { getWovenFabricNormal, getLeatherNormal, getKnitWoolNormal } from './miiTextures';
import { attachToonOutline } from '../core/toonOutline';

export type MiiHairStyle = 'spiky' | 'bob' | 'ponytail' | 'long' | 'curly' | 'bun' | 'braid' | 'mohawk' | 'wavy' | 'none';
export type MiiEyeStyle = 'round' | 'happy' | 'sharp';
export type MiiBrowStyle = 'normal' | 'thick' | 'arched';
export type MiiNoseStyle = 'button' | 'pointy' | 'wide';
export type MiiMouthStyle = 'smile' | 'open' | 'neutral';
export type MiiOutfit = 'tunic' | 'dress' | 'armor' | 'ranger' | 'kimono' | 'explorer';
export type MiiAccessory = 'none' | 'glasses' | 'headband' | 'hat' | 'crown' | 'mask';
export type MiiBackAccessory = 'none' | 'scarf' | 'backpack';
export type MiiBeardStyle = 'none' | 'short' | 'long';
export type MiiBuild = 'petit' | 'normal' | 'grand';
export type MiiGender = 'male' | 'female' | 'neutral';
export type MiiHeadShape = 'round' | 'oval';

export interface MiiConfig {
  mode: 'outa' | 'mii';
  name: string;
  gender: MiiGender;
  skinColor: string;
  headShape: MiiHeadShape;
  hairStyle: MiiHairStyle;
  hairColor: string;
  eyeStyle: MiiEyeStyle;
  eyeColor: string;
  browStyle: MiiBrowStyle;
  noseStyle: MiiNoseStyle;
  mouthStyle: MiiMouthStyle;
  outfit: MiiOutfit;
  topColor: string;
  bottomColor: string;
  shoeColor: string;
  accentColor: string;
  accessory: MiiAccessory;
  backAccessory?: MiiBackAccessory;
  beard: boolean; // legacy compatibility
  beardStyle?: MiiBeardStyle;
  freckles?: boolean;
  build?: MiiBuild;
}

export const MII_SKIN_SWATCHES = [
  '#ffe7d1', '#fde1c8', '#f2c39d', '#e8b38a', '#df9f74',
  '#be7d52', '#a3653d', '#8e5534', '#5c3621',
];
export const MII_HAIR_SWATCHES = [
  '#1f1918', '#33241c', '#4c2c18', '#8a4b24', '#b85028',
  '#c9883b', '#e5c675', '#d9d8dc', '#f5f2eb', '#a6362e',
  '#e07aa0', '#7c6f94', '#3578a8', '#2a8f7a',
];
export const MII_EYE_SWATCHES = [
  '#2d6cb5', '#22a3c4', '#3d8f58', '#6b8e36', '#6b4226',
  '#8d6e41', '#c9883b', '#4b5563', '#8f3fb8', '#b83c56',
];
export const MII_CLOTH_SWATCHES = [
  '#2e9c78', '#246b4c', '#3c78c8', '#2b3e78', '#d4525a',
  '#9e2b3e', '#e09a3c', '#c96a2a', '#8b57c4', '#5e438a',
  '#39465c', '#54a348', '#e86f99', '#f2e8cf',
];

export const DEFAULT_OUTA_CONFIG: MiiConfig = {
  mode: 'outa',
  name: 'Outa',
  gender: 'male',
  skinColor: '#f2c39d',
  headShape: 'round',
  hairStyle: 'spiky',
  hairColor: '#4c2c18',
  eyeStyle: 'round',
  eyeColor: '#6b4226',
  browStyle: 'thick',
  noseStyle: 'button',
  mouthStyle: 'smile',
  outfit: 'tunic',
  topColor: '#2e9c78',
  bottomColor: '#39465c',
  shoeColor: '#6e4e35',
  accentColor: '#e09a3c',
  accessory: 'headband',
  backAccessory: 'none',
  beard: false,
  beardStyle: 'none',
  freckles: false,
  build: 'normal',
};

export const MII_PRESETS: { label: string; cfg: Partial<MiiConfig> }[] = [
  {
    label: 'Aventurier',
    cfg: {
      mode: 'mii', gender: 'male', headShape: 'round', hairStyle: 'spiky', hairColor: '#4c2c18',
      skinColor: '#f2c39d', eyeStyle: 'round', eyeColor: '#2d6cb5', browStyle: 'thick',
      noseStyle: 'button', mouthStyle: 'smile', outfit: 'tunic', topColor: '#2e9c78',
      bottomColor: '#39465c', shoeColor: '#6e4e35', accentColor: '#e09a3c', accessory: 'headband',
      backAccessory: 'none', beard: false, beardStyle: 'none', freckles: false, build: 'normal',
    },
  },
  {
    label: 'Exploratrice',
    cfg: {
      mode: 'mii', gender: 'female', headShape: 'oval', hairStyle: 'ponytail', hairColor: '#8a4b24',
      skinColor: '#fde1c8', eyeStyle: 'happy', eyeColor: '#3d8f58', browStyle: 'arched',
      noseStyle: 'button', mouthStyle: 'smile', outfit: 'explorer', topColor: '#3c78c8',
      bottomColor: '#6e4e35', shoeColor: '#4c2c18', accentColor: '#e09a3c', accessory: 'hat',
      backAccessory: 'backpack', beard: false, beardStyle: 'none', freckles: true, build: 'normal',
    },
  },
  {
    label: 'Rôdeur',
    cfg: {
      mode: 'mii', gender: 'neutral', headShape: 'oval', hairStyle: 'braid', hairColor: '#b85028',
      skinColor: '#ffe7d1', eyeStyle: 'round', eyeColor: '#3d8f58', browStyle: 'arched',
      noseStyle: 'button', mouthStyle: 'smile', outfit: 'ranger', topColor: '#246b4c',
      bottomColor: '#39465c', shoeColor: '#4c2c18', accentColor: '#d4525a', accessory: 'none',
      backAccessory: 'scarf', beard: false, beardStyle: 'none', freckles: true, build: 'normal',
    },
  },
  {
    label: 'Samouraï',
    cfg: {
      mode: 'mii', gender: 'neutral', headShape: 'round', hairStyle: 'bun', hairColor: '#1f1918',
      skinColor: '#f2c39d', eyeStyle: 'sharp', eyeColor: '#4b5563', browStyle: 'thick',
      noseStyle: 'pointy', mouthStyle: 'neutral', outfit: 'kimono', topColor: '#2b3e78',
      bottomColor: '#39465c', shoeColor: '#1f1918', accentColor: '#e86f99', accessory: 'mask',
      backAccessory: 'none', beard: false, beardStyle: 'none', freckles: false, build: 'normal',
    },
  },
  {
    label: 'Reine',
    cfg: {
      mode: 'mii', gender: 'female', headShape: 'oval', hairStyle: 'wavy', hairColor: '#d9d8dc',
      skinColor: '#8e5534', eyeStyle: 'round', eyeColor: '#c9883b', browStyle: 'arched',
      noseStyle: 'button', mouthStyle: 'smile', outfit: 'dress', topColor: '#8b57c4',
      bottomColor: '#5e438a', shoeColor: '#39465c', accentColor: '#e5c675', accessory: 'crown',
      backAccessory: 'none', beard: false, beardStyle: 'none', freckles: false, build: 'grand',
    },
  },
  {
    label: 'Druidesse',
    cfg: {
      mode: 'mii', gender: 'female', headShape: 'oval', hairStyle: 'long', hairColor: '#c9883b',
      skinColor: '#df9f74', eyeStyle: 'round', eyeColor: '#3d8f58', browStyle: 'normal',
      noseStyle: 'pointy', mouthStyle: 'smile', outfit: 'dress', topColor: '#54a348',
      bottomColor: '#39465c', shoeColor: '#6e4e35', accentColor: '#f2e8cf', accessory: 'glasses',
      backAccessory: 'none', beard: false, beardStyle: 'none', freckles: false, build: 'normal',
    },
  },
  {
    label: 'Guerrier',
    cfg: {
      mode: 'mii', gender: 'male', headShape: 'round', hairStyle: 'mohawk', hairColor: '#1f1918',
      skinColor: '#8e5534', eyeStyle: 'sharp', eyeColor: '#6b4226', browStyle: 'thick',
      noseStyle: 'wide', mouthStyle: 'open', outfit: 'armor', topColor: '#9e2b3e',
      bottomColor: '#39465c', shoeColor: '#1f1918', accentColor: '#e09a3c', accessory: 'headband',
      backAccessory: 'none', beard: true, beardStyle: 'long', freckles: false, build: 'grand',
    },
  },
  {
    label: 'Nomade',
    cfg: {
      mode: 'mii', gender: 'male', headShape: 'round', hairStyle: 'curly', hairColor: '#33241c',
      skinColor: '#be7d52', eyeStyle: 'sharp', eyeColor: '#c9883b', browStyle: 'thick',
      noseStyle: 'wide', mouthStyle: 'smile', outfit: 'explorer', topColor: '#c96a2a',
      bottomColor: '#f2e8cf', shoeColor: '#4c2c18', accentColor: '#22a3c4', accessory: 'hat',
      backAccessory: 'scarf', beard: true, beardStyle: 'short', freckles: false, build: 'normal',
    },
  },
  {
    label: 'Mage',
    cfg: {
      mode: 'mii', gender: 'neutral', headShape: 'oval', hairStyle: 'bob', hairColor: '#7c6f94',
      skinColor: '#fde1c8', eyeStyle: 'sharp', eyeColor: '#8f3fb8', browStyle: 'arched',
      noseStyle: 'pointy', mouthStyle: 'smile', outfit: 'kimono', topColor: '#5e438a',
      bottomColor: '#39465c', shoeColor: '#39465c', accentColor: '#e5c675', accessory: 'glasses',
      backAccessory: 'scarf', beard: false, beardStyle: 'none', freckles: false, build: 'petit',
    },
  },
];

const pick = <T,>(arr: T[], r = Math.random): T => arr[Math.floor(r() * arr.length)];

export function getEffectiveBeard(cfg: MiiConfig): MiiBeardStyle {
  if (cfg.beardStyle) return cfg.beardStyle;
  return cfg.beard ? 'short' : 'none';
}

export function randomizeMiiConfig(keepName?: string, gender?: MiiGender): MiiConfig {
  const g: MiiGender = gender ?? pick(['male', 'female', 'neutral']);
  const hairs: MiiHairStyle[] =
    g === 'female'
      ? ['bob', 'ponytail', 'long', 'curly', 'bun', 'braid', 'wavy']
      : g === 'male'
        ? ['spiky', 'curly', 'mohawk', 'none', 'bob', 'bun']
        : ['spiky', 'bob', 'ponytail', 'long', 'curly', 'bun', 'braid', 'mohawk', 'wavy'];
  const outfits: MiiOutfit[] =
    g === 'female'
      ? ['dress', 'tunic', 'kimono', 'ranger', 'explorer']
      : g === 'male'
        ? ['tunic', 'armor', 'ranger', 'explorer', 'kimono']
        : ['tunic', 'dress', 'armor', 'ranger', 'kimono', 'explorer'];
  const bStyle: MiiBeardStyle = g === 'male' && Math.random() < 0.35 ? pick(['short', 'long']) : 'none';
  return {
    mode: 'mii',
    name: keepName ?? pick(['Léo', 'Maya', 'Nora', 'Téo', 'Inès', 'Sami', 'Yuna', 'Milo', 'Kaya', 'Lina', 'Sora', 'Noa']),
    gender: g,
    skinColor: pick(MII_SKIN_SWATCHES),
    headShape: pick(['round', 'oval']),
    hairStyle: pick(hairs),
    hairColor: pick(MII_HAIR_SWATCHES),
    eyeStyle: pick(['round', 'happy', 'sharp']),
    eyeColor: pick(MII_EYE_SWATCHES),
    browStyle: pick(['normal', 'thick', 'arched']),
    noseStyle: pick(['button', 'pointy', 'wide']),
    mouthStyle: pick(['smile', 'open', 'neutral']),
    outfit: pick(outfits),
    topColor: pick(MII_CLOTH_SWATCHES),
    bottomColor: pick(['#39465c', '#4c2c18', '#52525b', '#2f4b3c', '#6e4e35', '#f2e8cf']),
    shoeColor: pick(['#4c2c18', '#1f1918', '#6e4e35', '#39465c']),
    accentColor: pick(['#e09a3c', '#f2e8cf', '#d4525a', '#3578a8', '#e86f99', '#22a3c4']),
    accessory: pick(['none', 'none', 'glasses', 'headband', 'hat', 'crown', 'mask']),
    backAccessory: pick(['none', 'none', 'scarf', 'backpack']),
    beard: bStyle !== 'none',
    beardStyle: bStyle,
    freckles: Math.random() < 0.25,
    build: pick(['petit', 'normal', 'normal', 'grand']),
  };
}

export function generateVillagerMii(
  role: VillagerRole,
  tribeId: number,
  tribeColorHex?: number,
  enemyTier?: 'scout' | 'brute' | 'archer' | 'chief'
): MiiConfig {
  const cfg = randomizeMiiConfig(
    tribeId > 0 ? (enemyTier === 'chief' ? 'Chef' : enemyTier === 'brute' ? 'Brute' : enemyTier === 'archer' ? 'Archer' : 'Rôdeur') : undefined
  );
  if (tribeId > 0 && tribeColorHex !== undefined) {
    const col = `#${tribeColorHex.toString(16).padStart(6, '0')}`;
    cfg.topColor = col;
    cfg.accentColor = enemyTier === 'chief' ? '#f5c542' : col;
    cfg.outfit = enemyTier === 'brute' || enemyTier === 'chief' ? 'armor' : enemyTier === 'archer' ? 'ranger' : 'tunic';
    cfg.eyeStyle = 'sharp';
    cfg.browStyle = 'thick';
    cfg.mouthStyle = enemyTier === 'chief' ? 'open' : 'neutral';
    cfg.accessory = enemyTier === 'chief' ? 'crown' : enemyTier === 'archer' ? 'mask' : 'headband';
    cfg.backAccessory = enemyTier === 'scout' ? 'scarf' : 'none';
    const b: MiiBeardStyle = enemyTier === 'chief' ? 'long' : enemyTier === 'brute' ? 'short' : 'none';
    cfg.beard = b !== 'none';
    cfg.beardStyle = b;
  } else {
    if (role === 'lumberjack') {
      cfg.topColor = '#c97c38';
      cfg.outfit = Math.random() < 0.5 ? 'explorer' : 'tunic';
      cfg.backAccessory = 'backpack';
      cfg.accessory = Math.random() < 0.5 ? 'headband' : 'none';
    } else if (role === 'stonemason') {
      cfg.topColor = '#6f8594';
      cfg.outfit = 'armor';
      cfg.accentColor = '#c6d1d9';
      cfg.backAccessory = 'none';
    } else if (role === 'herbalist') {
      cfg.topColor = '#46ad72';
      cfg.outfit = Math.random() < 0.45 ? 'kimono' : Math.random() < 0.7 ? 'dress' : 'tunic';
      cfg.accessory = 'hat';
      cfg.backAccessory = 'scarf';
    } else if (role === 'fisher') {
      cfg.topColor = '#3a8cc4';
      cfg.outfit = Math.random() < 0.5 ? 'explorer' : 'tunic';
      cfg.accessory = 'hat';
      cfg.backAccessory = 'backpack';
    } else if (role === 'guard') {
      cfg.topColor = '#28a88d';
      cfg.outfit = Math.random() < 0.45 ? 'ranger' : 'armor';
      cfg.accentColor = '#f4c668';
      cfg.accessory = 'headband';
      cfg.backAccessory = 'scarf';
      cfg.eyeStyle = 'sharp';
    }
  }
  return cfg;
}

/** Injects lightweight Pixar shading: warm Fresnel rim + subtle skin SSS wrap + silky anisotropic hair band */
function applyMiiRimLight(
  mat: THREE.MeshStandardMaterial,
  rimHex: number,
  strength: number,
  mode: 'skin' | 'hair' | 'cloth' = 'cloth'
): void {
  const rimCol = new THREE.Color(rimHex);
  mat.customProgramCacheKey = () => `mii-pixar-v14-${mode}-${rimHex.toString(16)}-${Math.round(strength * 100)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 rV = normalize(vViewPosition);
          vec3 rN = normalize(normal);
          float NoV = max(0.0, dot(rN, rV));
          float fres = pow(1.0 - NoV, 2.55);
          outgoingLight += uRimColor * fres * uRimStrength;
          ${
            mode === 'hair'
              ? `// Silky Pixar anisotropic crown highlight band
                 float hairBand = exp(-pow((rN.y - 0.56) * 5.2, 2.0)) * smoothstep(0.15, 0.85, NoV);
                 outgoingLight += mix(diffuseColor.rgb, vec3(1.0, 0.96, 0.90), 0.55) * hairBand * 0.24;`
              : mode === 'skin'
                ? `// Soft warm peach subsurface wrap for cheeks, ears & nose
                   float sssWrap = pow(1.0 - NoV, 1.55) * 0.14;
                   outgoingLight += vec3(1.0, 0.52, 0.40) * diffuseColor.rgb * sssWrap;`
                : ''
          }
        }
        #include <opaque_fragment>
        `
      );
  };
  mat.needsUpdate = true;
}

/**
 * Clones mii_avatar.glb, swaps visible modular parts (head/hair/eyes/brows/nose/mouth/outfit/accessories/beard/freckles),
 * applies stature morph, and upgrades materials with shared procedural PBR textures & Pixar shading!
 */
export function buildMiiInstance(proto: THREE.Object3D, cfg: MiiConfig, castShadows = true): THREE.Group {
  const clone = proto.clone(true) as THREE.Group;

  const matCache = new Map<string, THREE.MeshStandardMaterial>();
  const tintMap: Record<string, string> = {
    Mii_Mat_Skin: cfg.skinColor,
    Mii_Mat_Hair: cfg.hairColor,
    Mii_Mat_Iris: cfg.eyeColor,
    Mii_Mat_Top: cfg.topColor,
    Mii_Mat_Bottom: cfg.bottomColor,
    Mii_Mat_Shoes: cfg.shoeColor,
    Mii_Mat_Accent: cfg.accentColor,
  };
  const satinSet = new Set(['Mii_Mat_Skin', 'Mii_Mat_Hair', 'Mii_Mat_Top', 'Mii_Mat_Bottom', 'Mii_Mat_Shoes', 'Mii_Mat_Accent']);
  const beardMode = getEffectiveBeard(cfg);
  const backAcc: MiiBackAccessory = cfg.backAccessory ?? 'none';

  const toRemove: THREE.Object3D[] = [];
  const shouldKeep = (nm: string): boolean | null => {
    const base = nm.replace(/_\d+$/, '');
    if (base === 'Mii_Head_Round') return cfg.headShape === 'round';
    if (base === 'Mii_Head_Oval') return cfg.headShape === 'oval';
    if (base.startsWith('Mii_Hair_')) return cfg.hairStyle !== 'none' && base === `Mii_Hair_${cfg.hairStyle[0].toUpperCase()}${cfg.hairStyle.slice(1)}`;
    if (base.startsWith('Mii_Eyes_')) return base === `Mii_Eyes_${cfg.eyeStyle[0].toUpperCase()}${cfg.eyeStyle.slice(1)}`;
    if (base.startsWith('Mii_Brows_')) return base === `Mii_Brows_${cfg.browStyle[0].toUpperCase()}${cfg.browStyle.slice(1)}`;
    if (base.startsWith('Mii_Nose_')) return base === `Mii_Nose_${cfg.noseStyle[0].toUpperCase()}${cfg.noseStyle.slice(1)}`;
    if (base.startsWith('Mii_Mouth_')) return base === `Mii_Mouth_${cfg.mouthStyle[0].toUpperCase()}${cfg.mouthStyle.slice(1)}`;
    if (base.startsWith('Mii_Body_')) return base === `Mii_Body_${cfg.outfit[0].toUpperCase()}${cfg.outfit.slice(1)}`;
    if (base === 'Mii_Acc_Beard') return beardMode === 'short';
    if (base === 'Mii_Acc_BeardLong') return beardMode === 'long';
    if (base === 'Mii_Acc_Freckles') return Boolean(cfg.freckles);
    if (base === 'Mii_Acc_Glasses') return cfg.accessory === 'glasses';
    if (base === 'Mii_Acc_Headband') return cfg.accessory === 'headband';
    if (base === 'Mii_Acc_Hat') return cfg.accessory === 'hat';
    if (base === 'Mii_Acc_Crown') return cfg.accessory === 'crown';
    if (base === 'Mii_Acc_Mask') return cfg.accessory === 'mask';
    if (base === 'Mii_Back_Scarf') return backAcc === 'scarf';
    if (base === 'Mii_Back_Backpack') return backAcc === 'backpack';
    return null;
  };

  clone.traverse((obj) => {
    const keep = shouldKeep(obj.name);
    if (keep === false) {
      toRemove.push(obj);
      return;
    }
    if (keep === true) {
      obj.visible = true;
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = castShadows;
      mesh.receiveShadow = castShadows;
      const geom = mesh.geometry;
      if (geom && !geom.attributes.uv) {
        const pos = geom.attributes.position as THREE.BufferAttribute;
        const norm = geom.attributes.normal as THREE.BufferAttribute | undefined;
        const uvs = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const ny = norm ? Math.abs(norm.getY(i)) : 0;
          const nx = norm ? Math.abs(norm.getX(i)) : 0;
          if (ny > 0.72) {
            uvs[i * 2] = x * 2.2;
            uvs[i * 2 + 1] = z * 2.2;
          } else if (nx > 0.72) {
            uvs[i * 2] = z * 2.2;
            uvs[i * 2 + 1] = y * 2.2;
          } else {
            uvs[i * 2] = x * 2.2;
            uvs[i * 2 + 1] = y * 2.2;
          }
        }
        geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      }
      const applyMat = (m: THREE.Material): THREE.Material => {
        const key = m.name || '';
        const baseKey = key.split('.')[0];
        if (baseKey === 'Mii_Mat_Leather') {
          if (matCache.has(baseKey)) return matCache.get(baseKey)!;
          const cloned = (m as THREE.MeshStandardMaterial).clone();
          cloned.normalMap = getLeatherNormal();
          cloned.normalScale.set(0.55, 0.55);
          cloned.roughness = 0.54;
          cloned.envMapIntensity = 1.15;
          matCache.set(baseKey, cloned);
          return cloned;
        }
        if (baseKey === 'Mii_Mat_Blush') {
          if (matCache.has(baseKey)) return matCache.get(baseKey)!;
          const cloned = (m as THREE.MeshStandardMaterial).clone();
          cloned.color.set('#f28575');
          cloned.roughness = 0.85;
          matCache.set(baseKey, cloned);
          return cloned;
        }
        if (!tintMap[baseKey]) return m;
        if (matCache.has(baseKey)) return matCache.get(baseKey)!;
        const cloned = (m as THREE.MeshStandardMaterial).clone();
        cloned.color.set(tintMap[baseKey]);
        if (baseKey === 'Mii_Mat_Iris') {
          cloned.roughness = 0.08;
          cloned.metalness = 0.14;
          cloned.envMapIntensity = 1.85;
          cloned.emissive.set(tintMap[baseKey]);
          cloned.emissiveIntensity = 0.18;
        } else if (baseKey === 'Mii_Mat_Top' || baseKey === 'Mii_Mat_Bottom') {
          cloned.normalMap = getWovenFabricNormal();
          cloned.normalScale.set(0.45, 0.45);
          cloned.roughness = 0.78;
        } else if (baseKey === 'Mii_Mat_Shoes') {
          cloned.normalMap = getLeatherNormal();
          cloned.normalScale.set(0.48, 0.48);
          cloned.roughness = 0.58;
        } else if (baseKey === 'Mii_Mat_Accent') {
          cloned.normalMap = getKnitWoolNormal();
          cloned.normalScale.set(0.42, 0.42);
          cloned.roughness = 0.68;
        }
        if (satinSet.has(baseKey)) {
          const mode: 'skin' | 'hair' | 'cloth' = baseKey === 'Mii_Mat_Skin' ? 'skin' : baseKey === 'Mii_Mat_Hair' ? 'hair' : 'cloth';
          if (mode === 'skin') cloned.roughness = 0.62;
          else if (mode === 'hair') cloned.roughness = 0.48;
          applyMiiRimLight(
            cloned,
            mode === 'skin' ? 0xffdfc4 : 0xffe8c2,
            mode === 'hair' ? 0.22 : 0.17,
            mode
          );
        }
        matCache.set(baseKey, cloned);
        return cloned;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(applyMat);
      } else if (mesh.material) {
        mesh.material = applyMat(mesh.material);
      }
    }
  });

  // Physically prune unused modular parts so every villager stays super lean (~3.5-5k tris)
  for (let i = toRemove.length - 1; i >= 0; i--) {
    const o = toRemove[i];
    o.parent?.remove(o);
  }

  // Add warm-ink cartoon outlines to kept solid silhouette parts (skipping flat facial details & iris)
  clone.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const nm = mesh.name || '';
    if (
      nm.startsWith('ToonOutline_') ||
      nm.startsWith('Mii_Eyes_') ||
      nm.startsWith('Mii_Brows_') ||
      nm.startsWith('Mii_Mouth_') ||
      nm.startsWith('Mii_Acc_Freckles') ||
      nm.startsWith('Mii_Acc_Glasses') ||
      nm.startsWith('Mii_Cheeks')
    ) {
      return;
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const skipMat = mats.some((m) => {
      const mn = (m?.name || '').toLowerCase();
      return !m || m.transparent || (m as THREE.MeshStandardMaterial).alphaTest > 0 || mn.includes('iris') || mn.includes('blush') || mn.includes('sclera') || mn.includes('glass');
    });
    if (skipMat) return;
    attachToonOutline(mesh, 'char');
  });

  // Apply stature / build morph cleanly
  if (cfg.build === 'petit') {
    clone.scale.set(0.95, 0.90, 0.95);
  } else if (cfg.build === 'grand') {
    clone.scale.set(1.04, 1.10, 1.04);
  }

  return clone;
}

/** Creates a crisp floating canvas nameplate sprite above multiplayer friends / named characters */
export function makeNameplate(text: string, color = '#fff7e0', bg = 'rgba(20, 14, 10, 0.72)'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.font = 'bold 28px system-ui, sans-serif';
  const w = Math.min(244, Math.max(88, ctx.measureText(text).width + 32));
  const x = (256 - w) / 2;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, 12, w, 40, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 198, 104, 0.75)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 16), 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.1, 0.52, 1);
  sp.renderOrder = 50;
  return sp;
}
