import * as THREE from 'three';
import type { WorldState } from '../core/types';
import { getBiome } from '../world/terrainMath';

function makeSoftDotTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.68)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makePetalTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(0.4);
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.24, size * 0.40, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeRainTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(220,240,255,0.82)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(6, 0, 4, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * V18 Calm Atmosphere Particles:
 * - Drastically reduced airborne clutter (no harsh flying triangle butterflies!)
 * - Subtle seasonal petals/snow, crisp light rain when raining, and gentle fireflies at night
 */
export class AtmosphereParticles {
  public readonly group = new THREE.Group();
  private seasonPts: THREE.Points;
  private seasonMat: THREE.PointsMaterial;
  private rainPts: THREE.Points;
  private rainMat: THREE.PointsMaterial;
  private fireflyPts: THREE.Points;
  private fireflyMat: THREE.PointsMaterial;

  private softDotTex: THREE.CanvasTexture;
  private petalTex: THREE.CanvasTexture;

  private seasonPos: Float32Array;
  private seasonSeeds: Float32Array;
  private rainPos: Float32Array;
  private flyPos: Float32Array;
  private flySeeds: Float32Array;

  private countSeason = 34;
  private countRain = 150;
  private countFly = 18;
  private spread = 48;

  private biomeFn = getBiome;

  constructor() {
    this.group.name = 'Atmosphere_Particles';
    this.softDotTex = makeSoftDotTexture(64);
    this.petalTex = makePetalTexture(64);
    const rainTex = makeRainTexture();

    this.seasonPos = new Float32Array(this.countSeason * 3);
    this.seasonSeeds = new Float32Array(this.countSeason);
    for (let i = 0; i < this.countSeason; i++) {
      this.seasonPos[i * 3] = (Math.random() - 0.5) * this.spread;
      this.seasonPos[i * 3 + 1] = Math.random() * 16;
      this.seasonPos[i * 3 + 2] = (Math.random() - 0.5) * this.spread;
      this.seasonSeeds[i] = Math.random() * Math.PI * 2;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.seasonPos, 3));
    this.seasonMat = new THREE.PointsMaterial({
      map: this.petalTex,
      color: 0xffd1e0,
      size: 0.30,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      alphaTest: 0.05,
    });
    this.seasonPts = new THREE.Points(sg, this.seasonMat);
    this.seasonPts.frustumCulled = false;
    this.group.add(this.seasonPts);

    this.rainPos = new Float32Array(this.countRain * 3);
    for (let i = 0; i < this.countRain; i++) {
      this.rainPos[i * 3] = (Math.random() - 0.5) * 42;
      this.rainPos[i * 3 + 1] = Math.random() * 24;
      this.rainPos[i * 3 + 2] = (Math.random() - 0.5) * 42;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.PointsMaterial({
      map: rainTex,
      color: 0xcfe4ff,
      size: 0.92,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.rainPts = new THREE.Points(rg, this.rainMat);
    this.rainPts.frustumCulled = false;
    this.group.add(this.rainPts);

    this.flyPos = new Float32Array(this.countFly * 3);
    this.flySeeds = new Float32Array(this.countFly);
    for (let i = 0; i < this.countFly; i++) {
      this.flyPos[i * 3] = (Math.random() - 0.5) * 42;
      this.flyPos[i * 3 + 1] = 0.8 + Math.random() * 4.5;
      this.flyPos[i * 3 + 2] = (Math.random() - 0.5) * 42;
      this.flySeeds[i] = Math.random() * Math.PI * 2;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(this.flyPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      map: this.softDotTex,
      color: 0xffe46b,
      size: 0.62,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflyPts = new THREE.Points(fg, this.fireflyMat);
    this.fireflyPts.frustumCulled = false;
    this.group.add(this.fireflyPts);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    state: WorldState,
    dayFactor: number,
    particleScale = 1.0
  ): void {
    const scale = Math.max(0.2, Math.min(1.0, particleScale));
    const curBiome = this.biomeFn(playerPos.x, playerPos.z);
    const activeSeason = state.season === 'summer' && curBiome === 'desert' ? 0 : Math.max(6, Math.round(this.countSeason * scale));
    const activeRain = Math.max(20, Math.round(this.countRain * scale));
    const activeFly = Math.max(4, Math.round(this.countFly * scale));
    this.seasonPts.geometry.setDrawRange(0, activeSeason);
    this.rainPts.geometry.setDrawRange(0, activeRain);
    this.fireflyPts.geometry.setDrawRange(0, activeFly);

    const wx = Math.cos(state.windAngle) * state.windStrength;
    const wz = Math.sin(state.windAngle) * state.windStrength;

    let fallSpeed = 0.65;
    if (state.season === 'spring') {
      this.seasonMat.map = this.petalTex;
      this.seasonMat.color.setHex(0xffd2e2);
      this.seasonMat.size = 0.28;
      this.seasonMat.opacity = 0.50;
      fallSpeed = 0.52;
    } else if (state.season === 'summer') {
      this.seasonMat.map = this.softDotTex;
      this.seasonMat.color.setHex(0xfff5c0);
      this.seasonMat.size = 0.22;
      this.seasonMat.opacity = 0.26 * dayFactor;
      fallSpeed = 0.16;
    } else if (state.season === 'autumn') {
      this.seasonMat.map = this.petalTex;
      this.seasonMat.color.setHex(0xe87c24);
      this.seasonMat.size = 0.44;
      this.seasonMat.opacity = 0.65;
      fallSpeed = 1.35;
    } else {
      this.seasonMat.map = this.softDotTex;
      this.seasonMat.color.setHex(0xf4f9ff);
      this.seasonMat.size = 0.36;
      this.seasonMat.opacity = state.weather === 'rain' ? 0.78 : 0.62;
      fallSpeed = state.weather === 'rain' ? 3.2 : 1.7;
    }

    const hs = this.spread * 0.5;
    if (activeSeason > 0) {
      const sa = this.seasonPts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < activeSeason; i++) {
        const sd = this.seasonSeeds[i];
        let x = sa.getX(i) + (wx * 1.4 + Math.sin(elapsed * 1.1 + sd) * 0.55) * dt;
        let y = sa.getY(i) - (fallSpeed + Math.sin(elapsed * 0.8 + sd) * 0.18) * dt;
        let z = sa.getZ(i) + (wz * 1.4 + Math.cos(elapsed * 1.0 + sd) * 0.55) * dt;
        if (y < playerPos.y - 2) y = playerPos.y + 14 + Math.random() * 4;
        if (x - playerPos.x > hs) x -= this.spread;
        if (x - playerPos.x < -hs) x += this.spread;
        if (z - playerPos.z > hs) z -= this.spread;
        if (z - playerPos.z < -hs) z += this.spread;
        sa.setXYZ(i, x, y, z);
      }
      sa.needsUpdate = true;
    }

    const wantRain = state.weather === 'rain' && state.season !== 'winter';
    this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, wantRain ? 0.55 : 0.0, Math.min(1, dt * 2.0));
    if (this.rainMat.opacity > 0.02) {
      const ra = this.rainPts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < activeRain; i++) {
        let x = ra.getX(i) + wx * 3.0 * dt;
        let y = ra.getY(i) - 18.0 * dt;
        let z = ra.getZ(i) + wz * 3.0 * dt;
        if (y < playerPos.y - 1) {
          y = playerPos.y + 19 + Math.random() * 4;
          x = playerPos.x + (Math.random() - 0.5) * 38;
          z = playerPos.z + (Math.random() - 0.5) * 38;
        }
        ra.setXYZ(i, x, y, z);
      }
      ra.needsUpdate = true;
    }

    const nightVis = Math.max(0, 1.0 - dayFactor * 1.55) * (state.season === 'winter' ? 0.15 : 1.0);
    this.fireflyMat.opacity = nightVis * (0.68 + Math.sin(elapsed * 2.8) * 0.14);
    if (this.fireflyMat.opacity > 0.02) {
      const fa = this.fireflyPts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < activeFly; i++) {
        const sd = this.flySeeds[i];
        let x = fa.getX(i) + Math.sin(elapsed * 0.7 + sd) * 0.42 * dt;
        let y = fa.getY(i) + Math.cos(elapsed * 1.1 + sd * 1.7) * 0.25 * dt;
        let z = fa.getZ(i) + Math.cos(elapsed * 0.65 + sd * 0.9) * 0.42 * dt;
        if (Math.abs(x - playerPos.x) > 26) x = playerPos.x + (Math.random() - 0.5) * 40;
        if (Math.abs(z - playerPos.z) > 26) z = playerPos.z + (Math.random() - 0.5) * 40;
        if (y < playerPos.y - 0.5 || y > playerPos.y + 7) y = playerPos.y + 1.4 + Math.random() * 3.6;
        fa.setXYZ(i, x, y, z);
      }
      fa.needsUpdate = true;
    }
  }
}
