import * as THREE from 'three';
import { seededRng } from '../core/noise';
import { getTerrainHeight } from '../world/terrainMath';
import type { WorldState } from '../core/types';

interface BirdState {
  cx: number;
  cz: number;
  cy: number;
  radius: number;
  speed: number;
  phase: number;
  flapSpeed: number;
  scale: number;
}

interface ButterflyState {
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  radius: number;
  speed: number;
  phase: number;
  flapFreq: number;
  scale: number;
}

/**
 * Lightweight living wildlife: soaring valley birds with flapping wings & colorful meadow butterflies.
 * Uses only 4 tiny InstancedMeshes total — zero mobile overhead!
 */
export class WildlifeSystem {
  public readonly group = new THREE.Group();
  private birdL: THREE.InstancedMesh;
  private birdR: THREE.InstancedMesh;
  private birds: BirdState[] = [];

  private flyL: THREE.InstancedMesh;
  private flyR: THREE.InstancedMesh;
  private butterflies: ButterflyState[] = [];

  private dummy = new THREE.Object3D();

  constructor() {
    this.group.name = 'Wildlife_Birds_Butterflies';
    const rng = seededRng(771122);

    // 1. Soaring valley birds (sleek curved wing triangles)
    const wingGeomL = new THREE.BufferGeometry();
    wingGeomL.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -0.35, -1.15, 0.08, 0.12, 0, 0, 0.25], 3)
    );
    wingGeomL.computeVertexNormals();

    const wingGeomR = new THREE.BufferGeometry();
    wingGeomR.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -0.35, 0, 0, 0.25, 1.15, 0.08, 0.12], 3)
    );
    wingGeomR.computeVertexNormals();

    const birdMat = new THREE.MeshBasicMaterial({ color: 0x263138, side: THREE.DoubleSide });
    const birdCount = 24;
    this.birdL = new THREE.InstancedMesh(wingGeomL, birdMat, birdCount);
    this.birdR = new THREE.InstancedMesh(wingGeomR, birdMat, birdCount);
    this.birdL.frustumCulled = false;
    this.birdR.frustumCulled = false;

    const flocks = [
      { cx: -30, cz: -115, cy: 48, r: 42 }, // above Grand Cascade
      { cx: 55, cz: 72, cy: 36, r: 58 },    // above Meadow Lake
      { cx: -115, cz: 88, cy: 40, r: 55 },  // above Flower Plain
      { cx: 8, cz: 10, cy: 42, r: 48 },     // above central valley
    ];
    for (let i = 0; i < birdCount; i++) {
      const f = flocks[i % flocks.length];
      this.birds.push({
        cx: f.cx + (rng() - 0.5) * 32,
        cz: f.cz + (rng() - 0.5) * 32,
        cy: f.cy + (rng() - 0.5) * 14,
        radius: f.r * (0.65 + rng() * 0.6),
        speed: 0.14 + rng() * 0.11,
        phase: rng() * Math.PI * 2,
        flapSpeed: 3.4 + rng() * 2.2,
        scale: 0.85 + rng() * 0.55,
      });
    }
    this.group.add(this.birdL, this.birdR);

    // 2. Meadow butterflies (pastel golden, sky-blue, coral & pearl wings)
    const flyGeomL = new THREE.BufferGeometry();
    flyGeomL.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -0.05, -0.18, 0.02, 0.08, -0.14, 0.0, -0.12], 3)
    );
    flyGeomL.computeVertexNormals();
    const flyGeomR = new THREE.BufferGeometry();
    flyGeomR.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -0.05, 0.14, 0.0, -0.12, 0.18, 0.02, 0.08], 3)
    );
    flyGeomR.computeVertexNormals();

    const flyMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const flyCount = 60;
    this.flyL = new THREE.InstancedMesh(flyGeomL, flyMat, flyCount);
    this.flyR = new THREE.InstancedMesh(flyGeomR, flyMat, flyCount);

    const anchors = [
      { x: 0, z: 26, r: 22 },
      { x: -125, z: 92, r: 34 },   // Flower Plain
      { x: -102, z: 128, r: 28 },  // Lavender Meadow
      { x: 16, z: 108, r: 18 },    // Willow Grove
      { x: -64, z: 36, r: 16 },    // Mossy Arch
      { x: 24, z: 18, r: 14 },     // Travelers Camp
    ];
    const palette = [0xffe066, 0x87d8ff, 0xffa6c9, 0xfff6e0, 0xd8a8ff];
    const c = new THREE.Color();

    for (let i = 0; i < flyCount; i++) {
      const a = anchors[i % anchors.length];
      const bx = a.x + (rng() - 0.5) * a.r * 1.4;
      const bz = a.z + (rng() - 0.5) * a.r * 1.4;
      const by = getTerrainHeight(bx, bz) + 0.9 + rng() * 1.8;
      this.butterflies.push({
        anchorX: bx,
        anchorY: by,
        anchorZ: bz,
        radius: 1.5 + rng() * 3.8,
        speed: 0.7 + rng() * 0.9,
        phase: rng() * Math.PI * 2,
        flapFreq: 13 + rng() * 6,
        scale: 0.8 + rng() * 0.55,
      });
      c.setHex(palette[i % palette.length]);
      this.flyL.setColorAt(i, c);
      this.flyR.setColorAt(i, c);
    }
    if (this.flyL.instanceColor) this.flyL.instanceColor.needsUpdate = true;
    if (this.flyR.instanceColor) this.flyR.instanceColor.needsUpdate = true;
    this.flyL.frustumCulled = false;
    this.flyR.frustumCulled = false;
    this.group.add(this.flyL, this.flyR);
  }

  public update(elapsed: number, state: WorldState, dayFactor: number, densityScale = 1.0): void {
    const scale = Math.max(0.25, Math.min(1.0, densityScale));
    const birdLimit = Math.max(6, Math.round(this.birds.length * scale));
    const flyLimit = scale <= 0.3 ? 0 : Math.max(10, Math.round(this.butterflies.length * scale));

    // Birds soar quietly during day & dusk, fewer visible at deep night
    const showBirds = dayFactor > 0.14;
    this.birdL.visible = showBirds;
    this.birdR.visible = showBirds;
    this.birdL.count = birdLimit;
    this.birdR.count = birdLimit;

    if (showBirds) {
      for (let i = 0; i < birdLimit; i++) {
        const b = this.birds[i];
        const ang = elapsed * b.speed + b.phase;
        const x = b.cx + Math.cos(ang) * b.radius;
        const z = b.cz + Math.sin(ang) * b.radius;
        const y = b.cy + Math.sin(ang * 2.0 + b.phase) * 2.4;
        // Tangent heading along circular orbit
        const heading = Math.atan2(-Math.sin(ang), Math.cos(ang));
        // Alternating glide & flap cycle
        const glideMask = Math.max(0.18, Math.sin(elapsed * 0.65 + b.phase) * 0.5 + 0.5);
        const flap = Math.sin(elapsed * b.flapSpeed + b.phase) * 0.45 * glideMask;

        this.dummy.position.set(x, y, z);
        this.dummy.scale.setScalar(b.scale);
        this.dummy.rotation.set(0.04, heading, flap);
        this.dummy.updateMatrix();
        this.birdL.setMatrixAt(i, this.dummy.matrix);

        this.dummy.rotation.set(0.04, heading, -flap);
        this.dummy.updateMatrix();
        this.birdR.setMatrixAt(i, this.dummy.matrix);
      }
      this.birdL.instanceMatrix.needsUpdate = true;
      this.birdR.instanceMatrix.needsUpdate = true;
    }

    // Butterflies dance on sunny spring/summer afternoons (hidden in Éco + to save fillrate!)
    const showFlies = flyLimit > 0 && dayFactor > 0.35 && state.snowAmount < 0.25 && state.weather !== 'rain';
    this.flyL.visible = showFlies;
    this.flyR.visible = showFlies;
    this.flyL.count = flyLimit;
    this.flyR.count = flyLimit;
    if (showFlies) {
      for (let i = 0; i < flyLimit; i++) {
        const f = this.butterflies[i];
        const t = elapsed * f.speed + f.phase;
        const x = f.anchorX + Math.sin(t) * f.radius;
        const z = f.anchorZ + Math.cos(t * 0.85) * f.radius;
        const y = f.anchorY + Math.sin(t * 2.3) * 0.55;
        const heading = Math.atan2(Math.cos(t), -Math.sin(t * 0.85) * 0.85);
        const flap = Math.sin(elapsed * f.flapFreq + f.phase) * 1.1;

        this.dummy.position.set(x, y, z);
        this.dummy.scale.setScalar(f.scale);
        this.dummy.rotation.set(0.15, heading, flap);
        this.dummy.updateMatrix();
        this.flyL.setMatrixAt(i, this.dummy.matrix);

        this.dummy.rotation.set(0.15, heading, -flap);
        this.dummy.updateMatrix();
        this.flyR.setMatrixAt(i, this.dummy.matrix);
      }
      this.flyL.instanceMatrix.needsUpdate = true;
      this.flyR.instanceMatrix.needsUpdate = true;
    }
  }
}
