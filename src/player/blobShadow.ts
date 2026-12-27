import * as THREE from 'three';

let sharedTex: THREE.CanvasTexture | null = null;
let sharedGeo: THREE.PlaneGeometry | null = null;

function getBlobTexture(): THREE.CanvasTexture {
  if (sharedTex) return sharedTex;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(8, 12, 10, 0.55)');
  g.addColorStop(0.45, 'rgba(8, 12, 10, 0.28)');
  g.addColorStop(0.82, 'rgba(8, 12, 10, 0.06)');
  g.addColorStop(1, 'rgba(8, 12, 10, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  sharedTex = new THREE.CanvasTexture(c);
  sharedTex.needsUpdate = true;
  return sharedTex;
}

function getBlobGeo(): THREE.PlaneGeometry {
  if (sharedGeo) return sharedGeo;
  sharedGeo = new THREE.PlaneGeometry(1, 1);
  sharedGeo.rotateX(-Math.PI / 2);
  return sharedGeo;
}

/**
 * Lightweight grounded contact shadow disc for characters & animals.
 * Keeps visuals grounded & rich when real shadow maps are OFF on Eco+ / Eco tablets!
 */
export function createBlobShadow(radius = 0.72, opacity = 0.85): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: getBlobTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const m = new THREE.Mesh(getBlobGeo(), mat);
  m.scale.set(radius * 2, 1, radius * 2);
  m.position.y = 0.04;
  m.renderOrder = 1;
  m.frustumCulled = false;
  return m;
}
