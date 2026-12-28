import * as THREE from 'three';
import type { WorldState } from '../core/types';

function makeSoftDotTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.18)');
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
  ctx.ellipse(0, 0, size * 0.24, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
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
  g.addColorStop(0.5, 'rgba(220,240,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(6, 0, 4, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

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

  private countSeason = 340;
  private countRain = 520;
  private countFly = 120;
  private spread = 46;

  constructor() {
    this.group.name = 'Atmosphere_Particles';
    this.softDotTex = makeSoftDotTexture(64);
    this.petalTex = makePetalTexture(64);
    const rainTex = makeRainTexture();

    this.seasonPos = new Float32Array(this.countSeason * 3);
    this.seasonSeeds = new Float32Array(this.countSeason);
    for (let i = 0; i < this.countSeason; i++) {
      this.seasonPos[i * 3] = (Math.random() - 0.5) * this.spread;
      this.seasonPos[i * 3 + 1] = Math.random() * 18;
      this.seasonPos[i * 3 + 2] = (Math.random() - 0.5) * this.spread;
      this.seasonSeeds[i] = Math.random() * Math.PI * 2;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.seasonPos, 3));
    this.seasonMat = new THREE.PointsMaterial({
      map: this.petalTex,
      color: 0xffd1e0,
      size: 0.44,
      transparent: true,
      opacity: 0.85,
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
      size: 1.05,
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
      this.flyPos[i * 3] = (Math.random() - 0.5) * 48;
      this.flyPos[i * 3 + 1] = 0.8 + Math.random() * 5.8;
      this.flyPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
      this.flySeeds[i] = Math.random() * Math.PI * 2;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(this.flyPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      map: this.softDotTex,
      color: 0xffe46b,
      size: 0.85,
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
    const scale = Math.max(0.15, Math.min(1.0, particleScale));
    const activeSeason = Math.max(16, Math.round(this.countSeason * scale));
    const activeRain = Math.max(24, Math.round(this.countRain * scale));
    const activeFly = Math.max(8, Math.round(this.countFly * scale));
    this.seasonPts.geometry.setDrawRange(0, activeSeason);
    this.rainPts.geometry.setDrawRange(0, activeRain);
    this.fireflyPts.geometry.setDrawRange(0, activeFly);

    const wx = Math.cos(state.windAngle) * state.windStrength;
    const wz = Math.sin(state.windAngle) * state.windStrength;

    let fallSpeed = 0.8;
    if (state.season === 'spring') {
      this.seasonMat.map = this.petalTex;
      this.seasonMat.color.setHex(0xffc9dc);
      this.seasonMat.size = 0.42;
      this.seasonMat.opacity = 0.78;
      fallSpeed = 0.65;
    } else if (state.season === 'summer') {
      this.seasonMat.map = this.softDotTex;
      this.seasonMat.color.setHex(0xfff5c0);
      this.seasonMat.size = 0.34;
      this.seasonMat.opacity = 0.45 * dayFactor;
      fallSpeed = 0.22;
    } else if (state.season === 'autumn') {
      this.seasonMat.map = this.petalTex;
      this.seasonMat.color.setHex(0xe87c24);
      this.seasonMat.size = 0.68;
      this.seasonMat.opacity = 0.94;
      fallSpeed = 1.65;
    } else {
      this.seasonMat.map = this.softDotTex;
      this.seasonMat.color.setHex(0xf4f9ff);
      this.seasonMat.size = 0.48;
      this.seasonMat.opacity = state.weather === 'rain' ? 0.95 : 0.82;
      fallSpeed = state.weather === 'rain' ? 3.8 : 2.1;
    }
    this.seasonMat.needsUpdate = false;

    const hs = this.spread * 0.5;
    const sa = this.seasonPts.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < activeSeason; i++) {
      const sd = this.seasonSeeds[i];
      let x = sa.getX(i) + (wx * 2.4 + Math.sin(elapsed * 1.4 + sd) * 0.8) * dt;
      let y = sa.getY(i) - (fallSpeed + Math.sin(elapsed * 0.9 + sd) * 0.25) * dt;
      let z = sa.getZ(i) + (wz * 2.4 + Math.cos(elapsed * 1.2 + sd) * 0.8) * dt;
      if (y < playerPos.y - 2) y = playerPos.y + 15 + Math.random() * 4;
      if (x - playerPos.x > hs) x -= this.spread;
      if (x - playerPos.x < -hs) x += this.spread;
      if (z - playerPos.z > hs) z -= this.spread;
      if (z - playerPos.z < -hs) z += this.spread;
      sa.setXYZ(i, x, y, z);
    }
    sa.needsUpdate = true;

    const wantRain = state.weather === 'rain' && state.season !== 'winter';
    this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, wantRain ? 0.65 : 0.0, Math.min(1, dt * 2.5));
    if (this.rainMat.opacity > 0.02) {
      const ra = this.rainPts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < activeRain; i++) {
        let x = ra.getX(i) + wx * 3.5 * dt;
        let y = ra.getY(i) - 18.0 * dt;
        let z = ra.getZ(i) + wz * 3.5 * dt;
        if (y < playerPos.y - 1) {
          y = playerPos.y + 19 + Math.random() * 4;
          x = playerPos.x + (Math.random() - 0.5) * 38;
          z = playerPos.z + (Math.random() - 0.5) * 38;
        }
        ra.setXYZ(i, x, y, z);
      }
      ra.needsUpdate = true;
    }

    const nightVis = Math.max(0, 1.0 - dayFactor * 1.45) * (state.season === 'winter' ? 0.15 : 1.0);
    this.fireflyMat.opacity = nightVis * (0.85 + Math.sin(elapsed * 3.2) * 0.15);
    if (this.fireflyMat.opacity > 0.02) {
      const fa = this.fireflyPts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < activeFly; i++) {
        const sd = this.flySeeds[i];
        let x = fa.getX(i) + Math.sin(elapsed * 0.8 + sd) * 0.55 * dt;
        let y = fa.getY(i) + Math.cos(elapsed * 1.3 + sd * 1.7) * 0.35 * dt;
        let z = fa.getZ(i) + Math.cos(elapsed * 0.7 + sd * 0.9) * 0.55 * dt;
        if (Math.abs(x - playerPos.x) > 28) x = playerPos.x + (Math.random() - 0.5) * 44;
        if (Math.abs(z - playerPos.z) > 28) z = playerPos.z + (Math.random() - 0.5) * 44;
        if (y < playerPos.y - 0.5 || y > playerPos.y + 8) y = playerPos.y + 1.4 + Math.random() * 4.2;
        fa.setXYZ(i, x, y, z);
      }
      fa.needsUpdate = true;
    }

    // V13: Living daytime butterflies drifting over sunny meadows (hidden at night/winter/heavy rain)
    if (!this.butterflyMesh) this.initButterflies();
    if (this.butterflyMesh && this.bfUniforms) {
      const bfActive = dayFactor > 0.3 && state.season !== 'winter' && state.weather !== 'rain';
      this.butterflyMesh.visible = bfActive;
      if (bfActive) {
        this.bfUniforms.uTime.value = elapsed;
        const nBf = Math.max(6, Math.round(28 * scale));
        this.butterflyMesh.count = nBf;
        const d = this.bfDummy;
        for (let i = 0; i < nBf; i++) {
          const sd = this.bfSeeds[i];
          const ox = Math.sin(elapsed * 0.28 + sd * 3.1) * 14 + Math.cos(sd * 11.7) * 9;
          const oz = Math.cos(elapsed * 0.24 + sd * 2.7) * 14 + Math.sin(sd * 7.3) * 9;
          const oy = 1.05 + Math.sin(elapsed * 2.2 + sd * 5.0) * 0.65 + (sd % 1.4);
          d.position.set(playerPos.x + ox, playerPos.y + oy, playerPos.z + oz);
          d.rotation.set(0, Math.atan2(Math.cos(elapsed * 0.28 + sd * 3.1), -Math.sin(elapsed * 0.24 + sd * 2.7)), 0);
          d.scale.setScalar(0.75 + (sd % 0.55));
          d.updateMatrix();
          this.butterflyMesh.setMatrixAt(i, d.matrix);
        }
        this.butterflyMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private butterflyMesh: THREE.InstancedMesh | null = null;
  private bfUniforms: { uTime: { value: number } } | null = null;
  private bfSeeds: number[] = [];
  private bfDummy = new THREE.Object3D();

  private initButterflies(): void {
    const geom = new THREE.BufferGeometry();
    // Dual rounded triangular butterfly wings hinged along X=0 so vertex shader flaps naturally!
    const pos = new Float32Array([
      0, 0, -0.05,   0.18, 0.04, 0.08,   0.15, 0.0, -0.10,
      0, 0, -0.05,  -0.15, 0.0, -0.10,  -0.18, 0.04, 0.08,
    ]);
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.bfUniforms = { uTime: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.bfUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vColor;
        void main() {
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(1.0, 0.85, 0.35);
          #endif
          vec3 p = position;
          float flap = sin(uTime * 15.0 + float(gl_InstanceID) * 1.9);
          if (abs(p.x) > 0.01) {
            p.y += abs(p.x) * flap * 0.92;
          }
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          gl_FragColor = vec4(vColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const maxBf = 28;
    const im = new THREE.InstancedMesh(geom, mat, maxBf);
    im.frustumCulled = false;
    const palette = [0xffe066, 0x8ad8ff, 0xff94b8, 0xffffff, 0xffb36b];
    for (let i = 0; i < maxBf; i++) {
      this.bfSeeds.push(i * 1.618 + Math.random() * 0.8);
      im.setColorAt(i, new THREE.Color(palette[i % palette.length]));
    }
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.butterflyMesh = im;
    this.group.add(im);
  }
}
