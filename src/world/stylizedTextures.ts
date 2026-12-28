import * as THREE from 'three';
import { seededRng } from '../core/noise';

/**
 * Generates high-resolution, smooth, seamlessly tiling hand-painted textures
 * on offscreen canvases (Pixar / Zelda: BotW / Kena aesthetic) using Linear
 * mipmapped filtering + anisotropy so ground & foliage stay crisp on mobile.
 */
function configureTex(canvas: HTMLCanvasElement, anisotropy: number, wrap: THREE.Wrapping, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

/** Draw callback repeated across 3x3 wrap offsets so canvas strokes tile seamlessly */
function stampWrapped(size: number, x: number, y: number, draw: (ox: number, oy: number) => void): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      draw(x + dx * size, y + dy * size);
    }
  }
}

/**
 * Seamless 512x512 hand-painted meadow grass texture:
 * warm emerald & chartreuse sunlit patches, soft painterly blades, subtle clover specks.
 */
export function createPaintedGrassTexture(anisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = seededRng(12041);

  // Soft warm meadow base
  ctx.fillStyle = '#5da447';
  ctx.fillRect(0, 0, size, size);

  // Layer 1: Broad painterly watercolor patches (warm sunlit yellow-green & cool emerald shade)
  const patchColors = [
    'rgba(128, 194, 72, 0.30)',
    'rgba(104, 178, 66, 0.28)',
    'rgba(66, 136, 58, 0.28)',
    'rgba(156, 206, 86, 0.22)',
    'rgba(78, 148, 60, 0.25)',
  ];
  for (let i = 0; i < 120; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 34 + rng() * 68;
    const col = patchColors[Math.floor(rng() * patchColors.length)];
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox + r < 0 || ox - r > size || oy + r < 0 || oy - r > size) return;
      const g = ctx.createRadialGradient(ox, oy, r * 0.08, ox, oy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(93, 164, 71, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Layer 2: Soft curved hand-painted grass tufts (deep base -> sunny tip)
  const bladeTones = ['#3d7b38', '#4d933f', '#6eb84e', '#8fcb56', '#b1da64'];
  ctx.lineCap = 'round';
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const h = 10 + rng() * 18;
    const lean = (rng() - 0.5) * 14;
    const w = 2.0 + rng() * 2.8;
    const tone = bladeTones[Math.floor(rng() * bladeTones.length)];
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox < -24 || ox > size + 24 || oy < -24 || oy > size + 24) return;
      ctx.strokeStyle = tone;
      ctx.globalAlpha = 0.55 + rng() * 0.35;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + lean * 0.45, oy - h * 0.55, ox + lean, oy - h);
      ctx.stroke();
    });
  }

  // Layer 3: Tiny golden-yellow wildflower/clover sunlit dots
  ctx.globalAlpha = 0.65;
  for (let i = 0; i < 75; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.6 + rng() * 2.2;
    ctx.fillStyle = rng() < 0.7 ? '#d9e872' : '#f7f3c8';
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox < -6 || ox > size + 6 || oy < -6 || oy > size + 6) return;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.globalAlpha = 1.0;

  return configureTex(c, anisotropy, THREE.RepeatWrapping, true);
}

/**
 * Seamless 512x512 hand-painted desert/beach sand texture with flowing wind ripples.
 */
export function createPaintedSandTexture(anisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = seededRng(55029);

  // Warm sunlit golden sand base
  ctx.fillStyle = '#e7c68a';
  ctx.fillRect(0, 0, size, size);

  // Soft tonal warm/peach shifts
  for (let i = 0; i < 90; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 42 + rng() * 84;
    const warm = rng() < 0.5;
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox + r < 0 || ox - r > size || oy + r < 0 || oy - r > size) return;
      const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, r);
      g.addColorStop(0, warm ? 'rgba(248, 224, 168, 0.28)' : 'rgba(198, 146, 84, 0.24)');
      g.addColorStop(1, 'rgba(231, 198, 138, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Sculpted seamless wind ripples across the canvas (exact integer cycles in X & Y!)
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const tau = Math.PI * 2;
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const warp = Math.sin(u * tau * 2.0 + Math.cos(v * tau * 1.0) * 1.4) * 0.28;
      const wave = Math.sin((v * 7.0 + u * 2.0 + warp) * tau);
      const crest = Math.pow(Math.max(0, wave * 0.5 + 0.5), 1.6);
      const grain = (rng() - 0.5) * 9.0;
      const delta = (crest - 0.45) * 26.0 + grain;
      const idx = (py * size + px) * 4;
      d[idx] = Math.max(0, Math.min(255, d[idx] + delta * 1.05));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + delta * 0.92));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + delta * 0.65));
    }
  }
  ctx.putImageData(img, 0, 0);

  return configureTex(c, anisotropy, THREE.RepeatWrapping, true);
}

/**
 * Seamless 512x512 hand-painted warm trail earth texture (eliminates noisy speckled dirt).
 */
export function createPaintedDirtTexture(anisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = seededRng(88421);

  ctx.fillStyle = '#c59560';
  ctx.fillRect(0, 0, size, size);

  const washes = [
    'rgba(218, 174, 118, 0.28)',
    'rgba(176, 126, 78, 0.26)',
    'rgba(148, 108, 66, 0.22)',
    'rgba(232, 198, 146, 0.20)',
  ];
  for (let i = 0; i < 110; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 30 + rng() * 68;
    const col = washes[Math.floor(rng() * washes.length)];
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox + r < 0 || ox - r > size || oy + r < 0 || oy - r > size) return;
      const g = ctx.createRadialGradient(ox, oy, 4, ox, oy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(197, 149, 96, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Soft rounded stylized stepping pebbles painted gently into soil
  for (let i = 0; i < 115; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 4 + rng() * 8.5;
    const ry = rx * (0.62 + rng() * 0.3);
    const rot = rng() * Math.PI;
    const tone = rng() < 0.5 ? '#b38b62' : '#d6b78e';
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox < -16 || ox > size + 16 || oy < -16 || oy > size + 16) return;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(105, 72, 42, 0.24)';
      ctx.beginPath();
      ctx.ellipse(1.5, 2.0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tone;
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  return configureTex(c, anisotropy, THREE.RepeatWrapping, true);
}

/**
 * Crisp 512x512 smooth vector-drawn fern frond alpha texture (zero pixelation!).
 * Symmetrical curved Bezier leaflets with sunlit lime-emerald gradient and central midrib.
 */
export function createVectorFernTexture(anisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const baseY = size * 0.96;
  const tipY = size * 0.05;

  // Draw curved pinnae (leaflets) from base toward tip
  const pairs = 15;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1); // 0 = bottom, 1 = tip
    const py = baseY - (baseY - tipY) * (0.06 + t * 0.88);
    const envelope = Math.sin(Math.pow(1 - t * 0.82, 0.72) * Math.PI * 0.95);
    const len = size * (0.06 + 0.36 * envelope) * (1 - t * 0.25);
    const wid = 13 + (1 - t) * 16;

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx, py);
      ctx.rotate(side * (0.28 + t * 0.16) - (side < 0 ? 0 : 0));

      const grad = ctx.createLinearGradient(0, 0, side * len, -len * 0.35);
      const g1 = Math.round(110 + t * 38);
      const r1 = Math.round(44 + t * 32);
      const r2 = Math.round(118 + t * 48);
      const g2 = Math.round(192 + t * 42);
      grad.addColorStop(0, `rgb(${r1}, ${g1}, 36)`);
      grad.addColorStop(0.55, `rgb(${Math.round((r1 + r2) * 0.5)}, ${Math.round((g1 + g2) * 0.52)}, 48)`);
      grad.addColorStop(1, `rgb(${r2}, ${g2}, 68)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, wid * 0.35);
      ctx.bezierCurveTo(side * len * 0.35, -wid * 0.72, side * len * 0.78, -len * 0.22 - wid * 0.42, side * len, -len * 0.26);
      ctx.bezierCurveTo(side * len * 0.78, -len * 0.04 + wid * 0.58, side * len * 0.35, wid * 0.72, 0, wid * 0.35);
      ctx.closePath();
      ctx.fill();

      // Delicate sunlit mid-vein per leaflet
      ctx.strokeStyle = 'rgba(218, 246, 130, 0.55)';
      ctx.lineWidth = Math.max(1.2, 2.6 * (1 - t * 0.6));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * len * 0.48, -len * 0.08, side * len * 0.90, -len * 0.23);
      ctx.stroke();

      ctx.restore();
    }
  }

  // Smooth terminal leaf tip
  const tipGrad = ctx.createLinearGradient(cx, tipY + 60, cx, tipY - 6);
  tipGrad.addColorStop(0, '#5ea840');
  tipGrad.addColorStop(1, '#bce868');
  ctx.fillStyle = tipGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 14, tipY + 56);
  ctx.quadraticCurveTo(cx - 10, tipY + 18, cx, tipY);
  ctx.quadraticCurveTo(cx + 10, tipY + 18, cx + 14, tipY + 56);
  ctx.closePath();
  ctx.fill();

  // Central smooth stem / rachis
  ctx.strokeStyle = '#7bb846';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, baseY);
  ctx.quadraticCurveTo(cx + 3, size * 0.52, cx, tipY + 18);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 242, 128, 0.5)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - 1.5, baseY);
  ctx.quadraticCurveTo(cx + 1.5, size * 0.52, cx - 1, tipY + 18);
  ctx.stroke();

  return configureTex(c, anisotropy, THREE.ClampToEdgeWrapping, true);
}

/**
 * Seamless 256x256 warm granite & moss-speckled river stone canvas texture for soft rounded boulders.
 */
export function createPaintedMossStoneTexture(anisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = seededRng(40912);

  ctx.fillStyle = '#8b8a7e';
  ctx.fillRect(0, 0, size, size);

  const washes = [
    'rgba(156, 152, 138, 0.34)',
    'rgba(110, 108, 98, 0.34)',
    'rgba(104, 134, 78, 0.30)',
    'rgba(130, 162, 88, 0.24)',
    'rgba(84, 82, 74, 0.28)',
  ];
  for (let i = 0; i < 85; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 34;
    const col = washes[Math.floor(rng() * washes.length)];
    stampWrapped(size, x, y, (ox, oy) => {
      if (ox + r < 0 || ox - r > size || oy + r < 0 || oy - r > size) return;
      const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(139, 138, 126, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Subtle painted stone speckles & lichen dots
  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.0 + rng() * 2.4;
    ctx.fillStyle = rng() < 0.35 ? 'rgba(118, 156, 78, 0.45)' : rng() < 0.7 ? 'rgba(72, 70, 62, 0.36)' : 'rgba(196, 194, 178, 0.36)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTex(c, anisotropy, THREE.RepeatWrapping, true);
}
