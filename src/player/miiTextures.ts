import * as THREE from 'three';

let fabricNorm: THREE.CanvasTexture | null = null;
let leatherNorm: THREE.CanvasTexture | null = null;
let knitNorm: THREE.CanvasTexture | null = null;
let contactAoTex: THREE.CanvasTexture | null = null;

function buildNormalFromHeight(size: number, sampleH: (x: number, y: number) => number, strength: number, repeat: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (sampleH(xp, y) - sampleH(xm, y)) * strength;
      const dy = (sampleH(x, yp) - sampleH(x, ym)) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + nz * nz);
      const i = (y * size + x) * 4;
      d[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Lightweight seamless woven linen normal map shared by all Mii tunics/robes/kimonos */
export function getWovenFabricNormal(): THREE.CanvasTexture {
  if (fabricNorm) return fabricNorm;
  fabricNorm = buildNormalFromHeight(
    128,
    (x, y) => {
      const warp = Math.sin((x / 128) * Math.PI * 32);
      const weft = Math.sin((y / 128) * Math.PI * 32);
      const checker = ((Math.floor(x / 4) + Math.floor(y / 4)) & 1) === 0 ? 1 : -1;
      return 0.5 + 0.25 * (warp * checker + weft * -checker) + 0.08 * Math.sin(x * 0.4 + y * 0.3);
    },
    1.8,
    5
  );
  return fabricNorm;
}

/** Subtle pebbled leather normal map shared by Mii belts, ranger vests, and boots */
export function getLeatherNormal(): THREE.CanvasTexture {
  if (leatherNorm) return leatherNorm;
  leatherNorm = buildNormalFromHeight(
    128,
    (x, y) => {
      const a = Math.sin(x * 0.55) * Math.cos(y * 0.55);
      const b = Math.sin((x + y) * 0.92 + Math.cos(x * 0.3) * 1.4);
      const c = Math.cos((x * 0.7 - y * 0.85) * 0.8);
      return 0.5 + 0.2 * a + 0.16 * b + 0.12 * c;
    },
    1.9,
    4
  );
  return leatherNorm;
}

/** Cozy knit wool normal map shared by Mii scarves and woven accents */
export function getKnitWoolNormal(): THREE.CanvasTexture {
  if (knitNorm) return knitNorm;
  knitNorm = buildNormalFromHeight(
    128,
    (x, y) => {
      const u = ((x % 16) / 16) * 2 - 1;
      const v = (y % 16) / 16;
      const chevron = Math.cos((Math.abs(u) * 2.2 - v) * Math.PI * 2);
      const rib = Math.sin((x / 128) * Math.PI * 16);
      return 0.5 + 0.30 * chevron + 0.14 * rib;
    },
    2.1,
    4
  );
  return knitNorm;
}

/** Feathered radial contact shadow disc for the Mii Creator turntable pedestal */
export function getMiiPedestalShadowTex(): THREE.CanvasTexture {
  if (contactAoTex) return contactAoTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(18, 12, 8, 0.58)');
  g.addColorStop(0.55, 'rgba(22, 14, 10, 0.28)');
  g.addColorStop(1, 'rgba(22, 14, 10, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  contactAoTex = new THREE.CanvasTexture(c);
  contactAoTex.needsUpdate = true;
  return contactAoTex;
}
