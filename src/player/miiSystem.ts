import * as THREE from 'three';
import type { VillagerRole } from '../core/craftingData';

export type MiiHairStyle = 'spiky' | 'bob' | 'ponytail' | 'long' | 'curly' | 'none';
export type MiiEyeStyle = 'round' | 'happy' | 'sharp';
export type MiiBrowStyle = 'normal' | 'thick' | 'arched';
export type MiiNoseStyle = 'button' | 'pointy' | 'wide';
export type MiiMouthStyle = 'smile' | 'open' | 'neutral';
export type MiiOutfit = 'tunic' | 'dress' | 'armor';
export type MiiAccessory = 'none' | 'glasses' | 'headband' | 'hat';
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
  beard: boolean;
}

export const MII_SKIN_SWATCHES = ['#fde1c8', '#f2c39d', '#df9f74', '#be7d52', '#8e5534', '#5c3621'];
export const MII_HAIR_SWATCHES = ['#1f1918', '#4c2c18', '#8a4b24', '#c9883b', '#e5c675', '#a6362e', '#7c6f7a', '#3578a8'];
export const MII_EYE_SWATCHES = ['#2d6cb5', '#3d8f58', '#6b4226', '#8d6e41', '#4b5563', '#8f3fb8'];
export const MII_CLOTH_SWATCHES = ['#2e9c78', '#3c78c8', '#d4525a', '#e09a3c', '#8b57c4', '#39465c', '#54a348', '#e86f99', '#f2e8cf', '#6e4e35'];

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
  beard: false,
};

export const MII_PRESETS: { label: string; cfg: Partial<MiiConfig> }[] = [
  {
    label: 'Aventurier',
    cfg: {
      mode: 'mii', gender: 'male', headShape: 'round', hairStyle: 'spiky', hairColor: '#4c2c18',
      skinColor: '#f2c39d', eyeStyle: 'round', eyeColor: '#2d6cb5', browStyle: 'thick',
      noseStyle: 'button', mouthStyle: 'smile', outfit: 'tunic', topColor: '#2e9c78',
      bottomColor: '#39465c', shoeColor: '#6e4e35', accentColor: '#e09a3c', accessory: 'headband', beard: false,
    },
  },
  {
    label: 'Exploratrice',
    cfg: {
      mode: 'mii', gender: 'female', headShape: 'oval', hairStyle: 'ponytail', hairColor: '#8a4b24',
      skinColor: '#fde1c8', eyeStyle: 'happy', eyeColor: '#3d8f58', browStyle: 'arched',
      noseStyle: 'button', mouthStyle: 'smile', outfit: 'tunic', topColor: '#3c78c8',
      bottomColor: '#6e4e35', shoeColor: '#4c2c18', accentColor: '#e09a3c', accessory: 'hat', beard: false,
    },
  },
  {
    label: 'Druidesse',
    cfg: {
      mode: 'mii', gender: 'female', headShape: 'oval', hairStyle: 'long', hairColor: '#c9883b',
      skinColor: '#df9f74', eyeStyle: 'round', eyeColor: '#3d8f58', browStyle: 'normal',
      noseStyle: 'pointy', mouthStyle: 'smile', outfit: 'dress', topColor: '#54a348',
      bottomColor: '#39465c', shoeColor: '#6e4e35', accentColor: '#f2e8cf', accessory: 'glasses', beard: false,
    },
  },
  {
    label: 'Guerrier',
    cfg: {
      mode: 'mii', gender: 'male', headShape: 'round', hairStyle: 'curly', hairColor: '#1f1918',
      skinColor: '#8e5534', eyeStyle: 'sharp', eyeColor: '#6b4226', browStyle: 'thick',
      noseStyle: 'wide', mouthStyle: 'neutral', outfit: 'armor', topColor: '#d4525a',
      bottomColor: '#39465c', shoeColor: '#1f1918', accentColor: '#e09a3c', accessory: 'headband', beard: true,
    },
  },
  {
    label: 'Mage',
    cfg: {
      mode: 'mii', gender: 'neutral', headShape: 'oval', hairStyle: 'bob', hairColor: '#7c6f7a',
      skinColor: '#fde1c8', eyeStyle: 'sharp', eyeColor: '#8f3fb8', browStyle: 'arched',
      noseStyle: 'pointy', mouthStyle: 'smile', outfit: 'dress', topColor: '#8b57c4',
      bottomColor: '#39465c', shoeColor: '#39465c', accentColor: '#e5c675', accessory: 'glasses', beard: false,
    },
  },
];

const pick = <T,>(arr: T[], r = Math.random): T => arr[Math.floor(r() * arr.length)];

export function randomizeMiiConfig(keepName?: string, gender?: MiiGender): MiiConfig {
  const g: MiiGender = gender ?? pick(['male', 'female', 'neutral']);
  const hairs: MiiHairStyle[] =
    g === 'female' ? ['bob', 'ponytail', 'long', 'curly'] : g === 'male' ? ['spiky', 'curly', 'none', 'bob'] : ['spiky', 'bob', 'ponytail', 'long', 'curly'];
  const outfits: MiiOutfit[] = g === 'female' ? ['dress', 'tunic'] : g === 'male' ? ['tunic', 'armor'] : ['tunic', 'dress', 'armor'];
  return {
    mode: 'mii',
    name: keepName ?? pick(['Léo', 'Maya', 'Nora', 'Téo', 'Inès', 'Sami', 'Yuna', 'Milo', 'Kaya', 'Lina']),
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
    bottomColor: pick(['#39465c', '#4c2c18', '#52525b', '#2f4b3c', '#6e4e35']),
    shoeColor: pick(['#4c2c18', '#1f1918', '#6e4e35', '#39465c']),
    accentColor: pick(['#e09a3c', '#f2e8cf', '#d4525a', '#3578a8']),
    accessory: pick(['none', 'none', 'glasses', 'headband', 'hat']),
    beard: g === 'male' && Math.random() < 0.35,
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
    cfg.outfit = enemyTier === 'brute' || enemyTier === 'chief' ? 'armor' : 'tunic';
    cfg.eyeStyle = 'sharp';
    cfg.browStyle = 'thick';
    cfg.mouthStyle = enemyTier === 'chief' ? 'open' : 'neutral';
    cfg.accessory = enemyTier === 'chief' ? 'hat' : 'headband';
    cfg.beard = enemyTier === 'brute' || enemyTier === 'chief';
  } else {
    if (role === 'lumberjack') {
      cfg.topColor = '#c97c38';
      cfg.outfit = 'tunic';
      cfg.accessory = Math.random() < 0.5 ? 'headband' : 'none';
    } else if (role === 'stonemason') {
      cfg.topColor = '#6f8594';
      cfg.outfit = 'armor';
      cfg.accentColor = '#c6d1d9';
    } else if (role === 'herbalist') {
      cfg.topColor = '#46ad72';
      cfg.outfit = Math.random() < 0.5 ? 'dress' : 'tunic';
      cfg.accessory = 'hat';
    } else if (role === 'fisher') {
      cfg.topColor = '#3a8cc4';
      cfg.outfit = 'tunic';
      cfg.accessory = 'hat';
    } else if (role === 'guard') {
      cfg.topColor = '#28a88d';
      cfg.outfit = 'armor';
      cfg.accentColor = '#f4c668';
      cfg.accessory = 'headband';
      cfg.eyeStyle = 'sharp';
    }
  }
  return cfg;
}

/** Injects a lightweight warm Fresnel Rim Light contour so Mii characters pop crisply on mobile (including Eco+) */
function applyMiiRimLight(mat: THREE.MeshStandardMaterial, rimHex: number, strength: number): void {
  const rimCol = new THREE.Color(rimHex);
  mat.customProgramCacheKey = () => `mii-rim-v12-${rimHex.toString(16)}-${Math.round(strength * 100)}`;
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
          float fres = pow(1.0 - max(0.0, dot(rN, rV)), 2.5);
          outgoingLight += uRimColor * fres * uRimStrength;
        }
        #include <opaque_fragment>
        `
      );
  };
  mat.needsUpdate = true;
}

/**
 * Clones mii_avatar.glb, swaps visible modular parts (head/hair/eyes/brows/nose/mouth/outfit/accessory)
 * and tints ONLY the 7 named materials so every character looks unique with minimal RAM usage!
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
  const satinSet = new Set(['Mii_Mat_Skin', 'Mii_Mat_Hair', 'Mii_Mat_Top', 'Mii_Mat_Bottom', 'Mii_Mat_Shoes']);

  const toRemove: THREE.Object3D[] = [];
  const shouldKeep = (nm: string): boolean | null => {
    // GLTF splits multi-material Blender objects into Group "Mii_Hair_Ponytail" + children "Mii_Hair_Ponytail_1", etc.
    const base = nm.replace(/_\d+$/, '');
    if (base === 'Mii_Head_Round') return cfg.headShape === 'round';
    if (base === 'Mii_Head_Oval') return cfg.headShape === 'oval';
    if (base.startsWith('Mii_Hair_')) return cfg.hairStyle !== 'none' && base === `Mii_Hair_${cfg.hairStyle[0].toUpperCase()}${cfg.hairStyle.slice(1)}`;
    if (base.startsWith('Mii_Eyes_')) return base === `Mii_Eyes_${cfg.eyeStyle[0].toUpperCase()}${cfg.eyeStyle.slice(1)}`;
    if (base.startsWith('Mii_Brows_')) return base === `Mii_Brows_${cfg.browStyle[0].toUpperCase()}${cfg.browStyle.slice(1)}`;
    if (base.startsWith('Mii_Nose_')) return base === `Mii_Nose_${cfg.noseStyle[0].toUpperCase()}${cfg.noseStyle.slice(1)}`;
    if (base.startsWith('Mii_Mouth_')) return base === `Mii_Mouth_${cfg.mouthStyle[0].toUpperCase()}${cfg.mouthStyle.slice(1)}`;
    if (base.startsWith('Mii_Body_')) return base === `Mii_Body_${cfg.outfit[0].toUpperCase()}${cfg.outfit.slice(1)}`;
    if (base === 'Mii_Acc_Beard') return Boolean(cfg.beard);
    if (base === 'Mii_Acc_Glasses') return cfg.accessory === 'glasses';
    if (base === 'Mii_Acc_Headband') return cfg.accessory === 'headband';
    if (base === 'Mii_Acc_Hat') return cfg.accessory === 'hat';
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
      const applyMat = (m: THREE.Material): THREE.Material => {
        const key = m.name || '';
        const baseKey = key.split('.')[0];
        if (!tintMap[baseKey]) return m;
        if (matCache.has(baseKey)) return matCache.get(baseKey)!;
        const cloned = (m as THREE.MeshStandardMaterial).clone();
        cloned.color.set(tintMap[baseKey]);
        // V12 soft satin roughness (0.60-0.82) + subtle warm Fresnel contour rim light
        if (satinSet.has(baseKey)) {
          cloned.roughness = THREE.MathUtils.clamp(cloned.roughness, 0.60, 0.82);
          applyMiiRimLight(cloned, baseKey === 'Mii_Mat_Skin' ? 0xffdfc4 : 0xffe8c2, baseKey === 'Mii_Mat_Hair' ? 0.34 : 0.28);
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

  // Physically prune unused modular parts so every villager is ~3.5k tris instead of ~15.6k!
  for (let i = toRemove.length - 1; i >= 0; i--) {
    const o = toRemove[i];
    o.parent?.remove(o);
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
