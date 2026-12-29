import * as THREE from 'three';
import { seededRng } from '../core/noise';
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

/**
 * Calm high-altitude soaring valley birds only (V18 removes sharp flying butterfly triangles).
 */
export class WildlifeSystem {
  public readonly group = new THREE.Group();
  private birdL: THREE.InstancedMesh;
  private birdR: THREE.InstancedMesh;
  private birds: BirdState[] = [];
  private dummy = new THREE.Object3D();

  constructor() {
    this.group.name = 'Wildlife_Birds';
    const rng = seededRng(771122);

    const wingGeomL = new THREE.BufferGeometry();
    wingGeomL.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -0.22, -0.78, 0.06, 0.08, 0, 0, 0.16], 3)
    );
    wingGeomL.computeVertexNormals();

    const wingGeomR = new THREE.BufferGeometry();
    wingGeomR.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, -0.22, 0, 0, 0.16, 0.78, 0.06, 0.08], 3)
    );
    wingGeomR.computeVertexNormals();

    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a353d, side: THREE.DoubleSide });
    const birdCount = 8;
    this.birdL = new THREE.InstancedMesh(wingGeomL, birdMat, birdCount);
    this.birdR = new THREE.InstancedMesh(wingGeomR, birdMat, birdCount);
    this.birdL.frustumCulled = false;
    this.birdR.frustumCulled = false;

    const flocks = [
      { cx: -30, cz: -115, cy: 62, r: 52 },
      { cx: 55, cz: 72, cy: 56, r: 62 },
    ];
    for (let i = 0; i < birdCount; i++) {
      const f = flocks[i % flocks.length];
      this.birds.push({
        cx: f.cx + (rng() - 0.5) * 32,
        cz: f.cz + (rng() - 0.5) * 32,
        cy: f.cy + (rng() - 0.5) * 10,
        radius: f.r * (0.7 + rng() * 0.5),
        speed: 0.12 + rng() * 0.08,
        phase: rng() * Math.PI * 2,
        flapSpeed: 3.0 + rng() * 1.8,
        scale: 0.7 + rng() * 0.35,
      });
    }
    this.group.add(this.birdL, this.birdR);
  }

  public update(elapsed: number, _state: WorldState, dayFactor: number, densityScale = 1.0): void {
    const scale = Math.max(0.25, Math.min(1.0, densityScale));
    const birdLimit = Math.max(3, Math.round(this.birds.length * scale));
    const showBirds = dayFactor > 0.18;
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
        const y = b.cy + Math.sin(ang * 2.0 + b.phase) * 2.0;
        const heading = Math.atan2(-Math.sin(ang), Math.cos(ang));
        const glideMask = Math.max(0.18, Math.sin(elapsed * 0.65 + b.phase) * 0.5 + 0.5);
        const flap = Math.sin(elapsed * b.flapSpeed + b.phase) * 0.42 * glideMask;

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
  }
}
