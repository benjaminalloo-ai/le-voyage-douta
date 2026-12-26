import * as THREE from 'three';
import { getWalkableHeight, WORLD_HALF } from '../world/terrainMath';
import { clamp, lerp } from '../core/noise';
import type { ColliderCircle } from '../core/types';

/**
 * Clean modular PlayerRig placeholder for Outa — easily swappable later with a final .glb character!
 * Stylized hooded cloak silhouette with tiny backpack and glowing night lantern.
 */
export class PlayerRig {
  public readonly root = new THREE.Group();
  private body = new THREE.Group();
  private cloak!: THREE.Mesh;
  private lanternLight: THREE.PointLight;
  private lanternBulb: THREE.Mesh;

  constructor() {
    this.root.name = 'Outa_PlayerRig';
    this.root.add(this.body);

    const cloakMat = new THREE.MeshStandardMaterial({ color: 0xd96643, roughness: 0.72 });
    const tunicMat = new THREE.MeshStandardMaterial({ color: 0x2f5f58, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfb0, roughness: 0.65 });
    const packMat = new THREE.MeshStandardMaterial({ color: 0x8c5a32, roughness: 0.85 });

    // Lower tunic / legs capsule
    const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 6, 12), tunicMat);
    legs.position.y = 0.58;
    legs.castShadow = true;
    this.body.add(legs);

    // Expressive traveler cloak
    this.cloak = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.96, 12, 1, false), cloakMat);
    this.cloak.position.y = 0.98;
    this.cloak.castShadow = true;
    this.body.add(this.cloak);

    // Rounded head + traveler hood
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), skinMat);
    head.position.y = 1.62;
    head.castShadow = true;
    this.body.add(head);

    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), cloakMat);
    hood.position.set(0, 1.66, -0.05);
    hood.rotation.x = -0.35;
    hood.castShadow = true;
    this.body.add(hood);

    // Cute scarf collar
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.075, 8, 14), new THREE.MeshStandardMaterial({ color: 0xf5c451, roughness: 0.7 }));
    scarf.position.y = 1.38;
    scarf.rotation.x = Math.PI / 2;
    this.body.add(scarf);

    // Tiny wooden backpack
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.22), packMat);
    pack.position.set(0, 1.06, -0.28);
    pack.castShadow = true;
    this.body.add(pack);

    // Warm brass exploration lantern (auto-lights at dusk & night!)
    this.lanternBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd578 })
    );
    this.lanternBulb.position.set(0.28, 0.96, -0.32);
    this.body.add(this.lanternBulb);

    this.lanternLight = new THREE.PointLight(0xffbe61, 0, 14, 1.8);
    this.lanternLight.position.set(0.28, 1.12, -0.32);
    this.body.add(this.lanternLight);
  }

  public animate(elapsed: number, speedNorm: number, onGround: boolean, swimming: boolean, dayFactor: number): void {
    const bob = swimming
      ? Math.sin(elapsed * 3.8) * 0.10
      : onGround
        ? Math.abs(Math.sin(elapsed * (3.2 + speedNorm * 8.5))) * (0.025 + speedNorm * 0.13)
        : 0.08;
    this.body.position.y = bob;
    this.body.rotation.x = swimming ? 0.32 : speedNorm * 0.14;
    this.body.rotation.z = onGround && speedNorm > 0.1 ? Math.sin(elapsed * 8.5) * 0.06 * speedNorm : 0;
    this.cloak.rotation.x = -0.05 - speedNorm * 0.28;

    // Lantern warms up poetically at sunset and night
    const night = clamp(1.0 - dayFactor * 1.4, 0, 1);
    this.lanternLight.intensity = night * (3.8 + Math.sin(elapsed * 5.0) * 0.35);
    this.lanternBulb.visible = night > 0.08;
  }
}

export class PlayerController {
  public readonly rig = new PlayerRig();
  public readonly position = new THREE.Vector3(0, 12, 32);
  public velocity = new THREE.Vector3();
  public yaw = 0; // Facing North (-Z) toward oak clearing, bridge & Grand Cascade!
  public camYaw = 0.08;
  public camPitch = 0.26;
  public camDist = 9.2;
  public onGround = true;
  public swimming = false;
  public onBridge = false;
  public autoRun = false;
  public speedNorm = 0;

  // Touch / keyboard virtual inputs
  public moveInput = new THREE.Vector2(0, 0); // x=right, y=forward
  private keys = new Set<string>();
  private jumpQueued = false;
  private stepAccum = 0;
  private currentCamPos = new THREE.Vector3(0, 16, 42);
  private currentLookAt = new THREE.Vector3(0, 13, 30);

  constructor(private camera: THREE.PerspectiveCamera, private colliders: ColliderCircle[], private onFootstep: (surface: 'grass' | 'wood' | 'water' | 'snow') => void) {
    const start = getWalkableHeight(0, 32);
    this.position.set(0, start.y, 32);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.code === 'Space') this.jumpQueued = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  public requestJump(): void {
    this.jumpQueued = true;
  }

  public teleport(x: number, z: number): void {
    const info = getWalkableHeight(x, z);
    this.position.set(x, info.y + 0.1, z);
    this.velocity.set(0, 0, 0);
    this.rig.root.position.copy(this.position);
    const camX = x + Math.sin(this.camYaw) * this.camDist;
    const camZ = z + Math.cos(this.camYaw) * this.camDist;
    this.currentCamPos.set(camX, info.y + 4.5, camZ);
  }

  public update(dt: number, elapsed: number, dayFactor: number, snowAmount: number): void {
    // Combine touch joystick + PC keyboard input
    let ix = this.moveInput.x;
    let iy = this.moveInput.y;
    if (this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyW') || this.keys.has('KeyZ') || this.keys.has('ArrowUp')) iy += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy -= 1;

    const inputLen = Math.hypot(ix, iy);
    if (inputLen > 1) {
      ix /= inputLen;
      iy /= inputLen;
    } else if (this.autoRun && inputLen < 0.15) {
      iy = 0.85;
    }

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Math.hypot(ix, iy) > 0.72;
    const moveSpeed = this.swimming ? 4.6 : sprint ? 10.5 : 5.4;

    // Camera-relative movement direction
    const forward = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    const desiredDir = new THREE.Vector3()
      .addScaledVector(right, ix)
      .addScaledVector(forward, iy);

    if (desiredDir.lengthSq() > 0.002) {
      desiredDir.normalize();
      const targetYaw = Math.atan2(desiredDir.x, desiredDir.z);
      let delta = targetYaw - this.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.yaw += delta * Math.min(1, dt * 10);
    }

    const mag = clamp(Math.hypot(ix, iy), 0, 1);
    const targetVx = desiredDir.x * moveSpeed * mag;
    const targetVz = desiredDir.z * moveSpeed * mag;
    this.velocity.x = lerp(this.velocity.x, targetVx, Math.min(1, dt * 11));
    this.velocity.z = lerp(this.velocity.z, targetVz, Math.min(1, dt * 11));

    let nx = clamp(this.position.x + this.velocity.x * dt, -(WORLD_HALF - 48), WORLD_HALF - 48);
    let nz = clamp(this.position.z + this.velocity.z * dt, -(WORLD_HALF - 48), WORLD_HALF - 48);

    // Smooth circle collision sliding against trees & boulders
    const pRad = 0.55;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const dx = nx - c.x;
      const dz = nz - c.z;
      const minD = pRad + c.r;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const push = minD - d;
        nx += (dx / d) * push;
        nz += (dz / d) * push;
      }
    }

    const ground = getWalkableHeight(nx, nz);
    this.onBridge = ground.onBridge;
    const swimLevel = ground.waterDepth > 1.15 ? ground.y + ground.waterDepth - 1.15 : null;
    this.swimming = swimLevel !== null;

    if (this.jumpQueued && (this.onGround || this.swimming)) {
      this.velocity.y = this.swimming ? 4.8 : 7.8;
      this.onGround = false;
    }
    this.jumpQueued = false;

    this.velocity.y -= (this.swimming ? 8.0 : 20.0) * dt;
    let ny = this.position.y + this.velocity.y * dt;
    const floorY = this.swimming ? swimLevel! : ground.y;

    if (ny <= floorY) {
      ny = floorY;
      this.velocity.y = 0;
      this.onGround = true;
    } else if (ny - floorY < 0.25 && this.velocity.y <= 0 && !this.swimming) {
      ny = floorY;
      this.velocity.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    this.position.set(nx, ny, nz);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;

    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.speedNorm = clamp(hSpeed / 10.0, 0, 1);
    this.rig.animate(elapsed, this.speedNorm, this.onGround, this.swimming, dayFactor);

    // Surface-aware footsteps audio rhythm
    if (this.onGround && hSpeed > 1.0) {
      this.stepAccum += hSpeed * dt;
      if (this.stepAccum > 2.65) {
        this.stepAccum = 0;
        const surf = this.onBridge
          ? 'wood'
          : ground.waterDepth > 0.15
            ? 'water'
            : snowAmount > 0.5
              ? 'snow'
              : 'grass';
        this.onFootstep(surf);
      }
    }

    // Smooth 3rd-person orbital follow camera with automatic terrain clearance!
    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertOff = Math.sin(this.camPitch) * this.camDist + 1.9;
    const desiredCam = new THREE.Vector3(
      this.position.x + Math.sin(this.camYaw) * horizDist,
      this.position.y + vertOff,
      this.position.z + Math.cos(this.camYaw) * horizDist
    );
    const camFloor = getWalkableHeight(desiredCam.x, desiredCam.z).y + 1.15;
    if (desiredCam.y < camFloor) desiredCam.y = camFloor;

    const lookTarget = new THREE.Vector3(this.position.x, this.position.y + 1.75, this.position.z);
    this.currentCamPos.lerp(desiredCam, Math.min(1, dt * 8.5));
    this.currentLookAt.lerp(lookTarget, Math.min(1, dt * 12));
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
  }
}
