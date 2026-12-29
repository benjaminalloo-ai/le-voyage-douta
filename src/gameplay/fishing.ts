import * as THREE from 'three';
import { getWaterSurfaceHeight } from '../world/terrainMath';

export type FishingPhase = 'idle' | 'waiting' | 'bite';

/**
 * Crisp river/lake fishing system with floating bobber, bite splash, and reel-in catch!
 */
export class FishingSystem {
  public phase: FishingPhase = 'idle';
  public readonly bobber: THREE.Mesh;
  public readonly line: THREE.Line;
  private waitTimer = 0;
  private biteTimer = 0;
  private bobberBaseY = 0;
  private linePos = new Float32Array(6);

  constructor(scene: THREE.Scene) {
    this.bobber = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xe64545, roughness: 0.35 })
    );
    const whiteCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    this.bobber.add(whiteCap);
    this.bobber.visible = false;
    scene.add(this.bobber);

    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    this.line = new THREE.Line(
      lg,
      new THREE.LineBasicMaterial({ color: 0xe8e0c8, transparent: true, opacity: 0.85 })
    );
    this.line.visible = false;
    this.line.frustumCulled = false;
    scene.add(this.line);
  }

  public canCastNear(x: number, z: number, yaw: number): { x: number; z: number; y: number } | null {
    for (const d of [4.2, 6.0, 8.0]) {
      const tx = x + Math.sin(yaw) * d;
      const tz = z + Math.cos(yaw) * d;
      const wy = getWaterSurfaceHeight(tx, tz);
      if (wy !== null) return { x: tx, z: tz, y: wy };
    }
    return null;
  }

  public cast(target: { x: number; z: number; y: number }, speedMult = 1.0): void {
    this.phase = 'waiting';
    this.waitTimer = (2.0 + Math.random() * 2.8) / Math.max(0.5, speedMult);
    this.biteTimer = 0;
    this.bobberBaseY = target.y;
    this.bobber.position.set(target.x, target.y, target.z);
    this.bobber.visible = true;
    this.line.visible = true;
  }

  public cancel(): void {
    this.phase = 'idle';
    this.bobber.visible = false;
    this.line.visible = false;
  }

  public reel(): 'fish' | 'miss' | null {
    if (this.phase === 'idle') return null;
    if (this.phase === 'bite') {
      this.cancel();
      return 'fish';
    }
    this.cancel();
    return 'miss';
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, playerYaw: number, onBite: () => void): void {
    if (this.phase === 'idle') return;

    // Keep line anchored between right hand tip & floating bobber
    const hx = playerPos.x + Math.sin(playerYaw + 0.35) * 1.4;
    const hz = playerPos.z + Math.cos(playerYaw + 0.35) * 1.4;
    this.linePos[0] = hx;
    this.linePos[1] = playerPos.y + 1.85;
    this.linePos[2] = hz;
    this.linePos[3] = this.bobber.position.x;
    this.linePos[4] = this.bobber.position.y;
    this.linePos[5] = this.bobber.position.z;
    this.line.geometry.attributes.position.needsUpdate = true;

    if (this.phase === 'waiting') {
      this.bobber.position.y = this.bobberBaseY + Math.sin(elapsed * 3.5) * 0.06;
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.phase = 'bite';
        this.biteTimer = 3.2;
        onBite();
      }
    } else if (this.phase === 'bite') {
      this.bobber.position.y = this.bobberBaseY - 0.14 + Math.sin(elapsed * 22.0) * 0.12;
      this.biteTimer -= dt;
      if (this.biteTimer <= 0) {
        this.cancel();
      }
    }

    if (playerPos.distanceTo(this.bobber.position) > 16) this.cancel();
  }
}
