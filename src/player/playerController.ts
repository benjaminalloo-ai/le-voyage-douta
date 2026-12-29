import * as THREE from 'three';
import { getWalkableHeight, WORLD_HALF } from '../world/terrainMath';
import { clamp, lerp } from '../core/noise';
import { CAMERA_PRESETS, type CameraPresetId, type ColliderCircle, type QualityId } from '../core/types';
import { OutaShellFur, type ShellFurUpdateParams } from './outaShellFur';
import { buildMiiInstance, makeNameplate, type MiiConfig } from './miiSystem';
import { bindHumanoidRig, animateHumanoid, type HumanoidRigRefs } from './characterAnim';
import { createBlobShadow } from './blobShadow';
import { attachToonOutline } from '../core/toonOutline';
import type { VoxelBlockSystem } from '../world/voxelBlocks';

const PRESET_ORDER: CameraPresetId[] = ['close', 'balanced', 'far', 'cinematic', 'first_person'];

interface SssUniformBundle {
  uSssColor: { value: THREE.Color };
  uSssStrength: { value: number };
  uSssSunDir: { value: THREE.Vector3 };
  uSssDay: { value: number };
}

/**
 * Injects gentle view-dependent Subsurface Scattering (SSS) wrap glow on skin materials
 * without altering Three.js shadow or lighting math — zero WebGL compile failures!
 */
function applyFakeSss(
  mat: THREE.MeshStandardMaterial,
  colorHex: number,
  strength: number,
  bundles: SssUniformBundle[]
): void {
  const bundle: SssUniformBundle = {
    uSssColor: { value: new THREE.Color(colorHex) },
    uSssStrength: { value: strength },
    uSssSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uSssDay: { value: 1.0 },
  };
  bundles.push(bundle);
  mat.customProgramCacheKey = () => `outa-sss-v1-${colorHex.toString(16)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = bundle.uSssColor;
    shader.uniforms.uSssStrength = bundle.uSssStrength;
    shader.uniforms.uSssSunDir = bundle.uSssSunDir;
    shader.uniforms.uSssDay = bundle.uSssDay;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uSssColor;
        uniform float uSssStrength;
        uniform vec3 uSssSunDir;
        uniform float uSssDay;
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 sssV = normalize(vViewPosition);
          vec3 sssN = normalize(normal);
          float sssFres = pow(1.0 - max(0.0, dot(sssN, sssV)), 2.25);
          float sssBack = 0.42 + 0.58 * max(0.0, dot(-sssV, normalize(uSssSunDir)));
          outgoingLight += uSssColor * uSssStrength * sssFres * sssBack * mix(0.28, 1.0, uSssDay);
          outgoingLight += uSssColor * (uSssStrength * 0.16) * (1.0 - max(0.0, dot(sssN, normalize(uSssSunDir)))) * uSssDay;
        }
        #include <opaque_fragment>
        `
      );
  };
  mat.needsUpdate = true;
}

/**
 * Articulated PlayerRig hosting the Pixar-grade hero_outa.glb (V8) OR V10 Mii avatar:
 * volumetric Shell Fur on Outa_FurBody, articulated elbow/knee/spine/head procedural animation,
 * grounded BlobShadow disc when shadow maps are disabled, and live hand socket swapping 3D tools.
 */
export class PlayerRig {
  public readonly root = new THREE.Group();
  private body = new THREE.Group();
  private placeholder = new THREE.Group();
  private heroModel: THREE.Object3D | null = null;
  private miiModel: THREE.Group | null = null;
  private activeMode: 'outa' | 'mii' = 'outa';
  private outaRig: HumanoidRigRefs | null = null;
  private miiRig: HumanoidRigRefs | null = null;
  private blobShadow: THREE.Mesh;
  private armL: THREE.Object3D | null = null;
  private armR: THREE.Object3D | null = null;
  private shellFur: OutaShellFur | null = null;
  private nameplate: THREE.Sprite | null = null;
  private sssBundles: SssUniformBundle[] = [];
  private eyeBlinkTargets: { obj: THREE.Object3D; baseScaleY: number }[] = [];
  private blinkTimer = 3.2;
  private blinkPhase = 0; // >0 while actively blinking (0..0.14s)
  private tmpSunView = new THREE.Vector3();
  private tmpNormalMat = new THREE.Matrix3();
  private toolSocket = new THREE.Group();
  private toolProtos = new Map<string, THREE.Object3D>();
  private currentToolKey: string | null = null;
  private swingTimer = 0;
  public workPose: 'none' | 'chop' | 'mine' | 'gather_low' | 'build' | 'fish' | 'aim' = 'none';

  private lanternLight: THREE.PointLight;
  private lanternBulb: THREE.Mesh;

  constructor() {
    this.root.name = 'Outa_PlayerRig';
    this.root.add(this.body);

    this.blobShadow = createBlobShadow(0.72, 0.9);
    this.root.add(this.blobShadow);

    // Minimal temporary placeholder hidden immediately once hero_outa.glb attaches (smoothed segments)
    const fallback = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.72, 12, 20),
      new THREE.MeshStandardMaterial({ color: 0x9b623b, roughness: 0.76 })
    );
    fallback.position.y = 0.78;
    fallback.castShadow = true;
    this.placeholder.add(fallback);
    this.body.add(this.placeholder);

    this.lanternBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xffd578 })
    );
    this.lanternBulb.position.set(-0.42, 0.96, 0.25);
    this.body.add(this.lanternBulb);

    this.lanternLight = new THREE.PointLight(0xffbe61, 0, 14, 1.8);
    this.lanternLight.position.set(-0.42, 1.12, 0.25);
    this.body.add(this.lanternLight);
  }

  public attachHeroModel(scene: THREE.Object3D, quality: QualityId = 'ultra'): void {
    this.heroModel = scene;
    this.sssBundles = [];
    this.eyeBlinkTargets = [];

    this.heroModel.traverse((c) => {
      if (c.name === 'Outa_Arm_L') this.armL = c;
      if (c.name === 'Outa_Arm_R') this.armR = c;

      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh) return;

      const nm = mesh.name;
      const isCornea = nm.startsWith('Outa_Cornea_');
      const isTear = nm.startsWith('Outa_Tearline_');
      const isIris = nm.startsWith('Outa_Iris_');
      const isSclera = nm.startsWith('Outa_Sclera_');
      const isHairCard = nm === 'Outa_HairCards' || nm === 'Outa_Eyebrows';
      const isFurBody = nm === 'Outa_FurBody';
      const isNose = nm === 'Outa_Nose';
      const isFace = nm === 'Outa_FaceSkin';
      const isSkin =
        isFace ||
        nm.startsWith('Outa_Ear_') ||
        nm.startsWith('Outa_Arm_') ||
        nm.endsWith('_Skin') ||
        nm === 'Outa_Lips' ||
        nm === 'Outa_Tongue';

      mesh.castShadow = !isCornea && !isTear && !isIris;
      mesh.receiveShadow = !isCornea && !isTear;

      if (isSclera || isIris || isCornea || nm.startsWith('Outa_LashLine_') || isTear) {
        this.eyeBlinkTargets.push({ obj: mesh, baseScaleY: mesh.scale.y || 1 });
      }

      if (isCornea) {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.04,
          roughness: 0.015,
          metalness: 0.0,
          ior: 1.45,
          reflectivity: 1.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.01,
          envMapIntensity: 3.4,
          depthWrite: false,
        });
        mesh.renderOrder = 35;
        return;
      }

      if (isTear) {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: 0xfff8f4,
          roughness: 0.04,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          envMapIntensity: 2.2,
        });
        return;
      }

      if (isSclera) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.color.setHex(0xffffff);
        m.roughness = 0.10;
        m.emissive.setHex(0x453d36);
        m.emissiveIntensity = 0.44;
        m.envMapIntensity = 1.0;
        mesh.material = m;
        return;
      }

      if (isIris) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.roughness = 0.12;
        m.envMapIntensity = 1.2;
        if (m.map) {
          m.map.anisotropy = 4;
          m.emissive.setHex(0xffffff);
          m.emissiveMap = m.map;
          m.emissiveIntensity = 0.30;
        }
        mesh.material = m;
        return;
      }

      if (nm === 'Outa_BrowCore') {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.color.setHex(0xbd7546);
        m.emissive.setHex(0x3b1a09);
        m.emissiveIntensity = 0.34;
        m.roughness = 0.72;
        mesh.material = m;
        return;
      }

      if (isHairCard) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.alphaTest = 0.30;
        m.transparent = false;
        m.depthWrite = true;
        m.side = THREE.DoubleSide;
        // Rich warm chestnut + crisp golden rim so back hair reads clearly in Eco+ too!
        m.color.setHex(0xe4a06e);
        m.emissive.setHex(0x421d09);
        m.emissiveIntensity = 0.26;
        m.roughness = 0.68;
        m.metalness = 0.0;
        m.envMapIntensity = 0.90;
        if (m.map) m.map.anisotropy = 4;
        applyFakeSss(m, 0xffd28e, 0.54, this.sssBundles);
        mesh.material = m;
        return;
      }

      if (isFurBody) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        // Rich mahogany-chestnut + satin roughness (0.78) + crisp golden Fresnel contour rim
        m.color.setHex(0xc98050);
        m.emissive.setHex(0x3b1808);
        m.emissiveIntensity = 0.24;
        m.roughness = 0.78;
        m.envMapIntensity = 0.85;
        applyFakeSss(m, 0xffcf82, 0.62, this.sssBundles);
        mesh.material = m;
        // Attach real-time volumetric Shell Fur directly onto Outa_FurBody!
        this.shellFur?.dispose();
        this.shellFur = new OutaShellFur(mesh, quality);
        attachToonOutline(mesh, 'fur');
        return;
      }

      if (isNose) {
        const src = mesh.material as THREE.MeshStandardMaterial;
        const phys = new THREE.MeshPhysicalMaterial({
          color: src.color ? src.color.clone() : new THREE.Color(0xd65745),
          normalMap: src.normalMap ?? null,
          normalScale: src.normalScale ? src.normalScale.clone() : new THREE.Vector2(0.35, 0.35),
          roughness: 0.32,
          clearcoat: 0.32,
          clearcoatRoughness: 0.24,
          envMapIntensity: 1.2,
        });
        applyFakeSss(phys, 0xff5a3c, 0.44, this.sssBundles);
        mesh.material = phys;
        attachToonOutline(mesh, 'char');
        return;
      }

      if (isSkin) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.roughness = isFace ? 0.60 : 0.62;
        m.envMapIntensity = 0.92;
        const sssCol = nm.startsWith('Outa_Ear_') ? 0xff764a : nm === 'Outa_Tongue' ? 0xff5563 : 0xff9b74;
        const sssStr = nm.startsWith('Outa_Ear_') ? 0.52 : isFace ? 0.38 : 0.34;
        applyFakeSss(m, sssCol, sssStr, this.sssBundles);
        mesh.material = m;
        if (nm !== 'Outa_Tongue' && nm !== 'Outa_Lips') attachToonOutline(mesh, 'char');
        return;
      }

      if (!nm.startsWith('Outa_LashLine_') && !nm.startsWith('Outa_ShellFur') && nm !== 'Outa_Teeth') {
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (mat && !mat.transparent && (mat as THREE.MeshStandardMaterial).alphaTest === 0) {
          attachToonOutline(mesh, 'char');
        }
      }
    });

    // Save Outa articulated rig so swapping back from Mii -> Outa is instant and zero-cost
    this.outaRig = bindHumanoidRig(this.heroModel);
    this.armL = this.outaRig.armL;
    this.armR = this.outaRig.armR;

    // Seat Outa's sandals cleanly on ground y = 0
    this.heroModel.scale.setScalar(1.06);
    this.heroModel.position.y = 0.02;
    this.placeholder.visible = false;
    this.body.add(this.heroModel);
    this.heroModel.visible = this.activeMode === 'outa';
    this.setQuality(quality);

    // Mount weapon socket in Outa's screen-right hand (Blender -X = armL) matching reference pose!
    if (this.activeMode === 'outa') {
      this.attachToolSocketTo(this.armL, -0.18, -0.49, -0.10);
    }
  }

  private attachToolSocketTo(targetArm: THREE.Object3D | null, x: number, y: number, z: number): void {
    if (this.toolSocket.parent) this.toolSocket.parent.remove(this.toolSocket);
    if (targetArm) {
      this.toolSocket.position.set(x, y, z);
      this.toolSocket.rotation.set(0.08, 0, 0);
      targetArm.add(this.toolSocket);
    } else if (this.armR) {
      this.toolSocket.position.set(0.20, -0.50, 0.12);
      this.toolSocket.rotation.set(0.08, 0, 0);
      this.armR.add(this.toolSocket);
    } else {
      this.toolSocket.position.set(0.55, 0.72, 0.22);
      this.body.add(this.toolSocket);
    }
    if (this.currentToolKey) {
      const k = this.currentToolKey;
      this.currentToolKey = null;
      this.setHeldTool(k);
    }
  }

  public setHeroConfig(cfg: MiiConfig, miiProto: THREE.Object3D | null, quality: QualityId): void {
    // Update floating nameplate only when customized / in Mii mode
    if (this.nameplate) {
      this.body.remove(this.nameplate);
      const mat = this.nameplate.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.nameplate = null;
    }
    const cleanName = (cfg.name || 'Outa').trim();
    if (cfg.mode === 'mii' || (cleanName && cleanName !== 'Outa')) {
      this.nameplate = makeNameplate(cleanName || 'Aventurier', '#fff7e0', 'rgba(28, 20, 14, 0.76)');
      this.nameplate.position.set(0, cfg.mode === 'mii' ? 2.32 : 2.48, 0);
      this.body.add(this.nameplate);
    }

    const castShadows = quality === 'balanced' || quality === 'ultra';
    if (cfg.mode === 'mii' && miiProto) {
      this.activeMode = 'mii';
      if (this.heroModel) this.heroModel.visible = false;
      this.shellFur?.setQuality('eco_plus');
      if (this.miiModel) {
        this.body.remove(this.miiModel);
        this.miiModel.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (mat && mat.name?.startsWith('Mii_Mat_')) mat.dispose();
          });
        });
        this.miiModel = null;
      }
      const mii = buildMiiInstance(miiProto, cfg, castShadows);
      mii.scale.setScalar(1.1);
      mii.position.y = 0.02;
      this.miiRig = bindHumanoidRig(mii);
      this.miiModel = mii;
      this.armL = this.miiRig.armL;
      this.armR = this.miiRig.armR;
      this.placeholder.visible = false;
      this.body.add(mii);
      // Attach directly into V15 sculpted hand palm on Mii_Forearm_L (glTF Y-up: +Z front!)
      if (this.miiRig.forearmL) {
        this.attachToolSocketTo(this.miiRig.forearmL, -0.016, -0.290, 0.024);
      } else {
        this.attachToolSocketTo(this.armL, -0.15, -0.44, -0.06);
      }
    } else {
      this.activeMode = 'outa';
      if (this.miiModel) {
        this.miiModel.visible = false;
        this.body.remove(this.miiModel);
        this.miiModel = null;
        this.miiRig = null;
      }
      if (this.heroModel) {
        this.heroModel.visible = true;
        this.placeholder.visible = false;
      }
      this.armL = this.outaRig?.armL ?? null;
      this.armR = this.outaRig?.armR ?? null;
      this.shellFur?.setQuality(quality);
      this.attachToolSocketTo(this.armL, -0.18, -0.49, -0.10);
    }
    this.setQuality(quality);
  }

  public setQuality(quality: QualityId): void {
    const shadowsOn = quality === 'balanced' || quality === 'ultra';
    this.blobShadow.visible = true;
    (this.blobShadow.material as THREE.MeshBasicMaterial).opacity = shadowsOn ? 0.34 : 0.72;
    this.shellFur?.setQuality(this.activeMode === 'outa' ? quality : 'eco_plus');
    if (this.miiModel) {
      this.miiModel.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !o.name.startsWith('ToonOutline_')) {
          o.castShadow = shadowsOn;
          o.receiveShadow = shadowsOn;
        }
      });
    }
  }

  public updateShading(camera: THREE.Camera, furParams: ShellFurUpdateParams): void {
    if (this.activeMode === 'outa' && this.shellFur) {
      this.shellFur.update(furParams);
    }
    if (this.activeMode === 'outa' && this.sssBundles.length > 0) {
      // Transform world sunDir into view-space so fake SSS rim matches live time-of-day
      this.tmpNormalMat.getNormalMatrix(camera.matrixWorldInverse);
      this.tmpSunView.copy(furParams.sunDir).applyMatrix3(this.tmpNormalMat).normalize();
      for (let i = 0; i < this.sssBundles.length; i++) {
        this.sssBundles[i].uSssSunDir.value.copy(this.tmpSunView);
        this.sssBundles[i].uSssDay.value = furParams.dayFactor;
      }
    }
  }

  public registerToolModel(key: string, proto: THREE.Object3D): void {
    this.toolProtos.set(key, proto);
    if (this.currentToolKey === key && this.toolSocket.children.length === 0) {
      this.setHeldTool(key);
    }
  }

  public setHeldTool(key: string | null): void {
    if (key === this.currentToolKey && (key === null || this.toolSocket.children.length > 0)) return;
    this.currentToolKey = key;
    while (this.toolSocket.children.length > 0) this.toolSocket.remove(this.toolSocket.children[0]);
    if (!key) return;
    const proto = this.toolProtos.get(key);
    if (!proto) return;
    const clone = proto.clone(true);
    clone.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && !m.name.startsWith('ToonOutline_')) {
        m.castShadow = true;
        attachToonOutline(m, 'char');
      }
    });
    clone.scale.setScalar(key === 'tool_rod' ? 1.05 : key === 'tool_spear' ? 1.15 : 1.0);
    // Diagonal heroic explorer stance angling flint blade up-right in 3rd-person view!
    if (key === 'tool_spear') {
      clone.rotation.set(0.72, -0.18, 0.36);
    } else {
      clone.rotation.set(0.24, 0, 0.12);
    }
    this.toolSocket.add(clone);
  }

  public triggerSwing(): void {
    this.swingTimer = 0.34;
  }

  public isSwinging(): boolean {
    return this.swingTimer > 0;
  }

  public animate(
    elapsed: number,
    dt: number,
    speedNorm: number,
    onGround: boolean,
    swimming: boolean,
    dayFactor: number
  ): void {
    const bob = swimming ? Math.sin(elapsed * 3.8) * 0.08 - 0.14 : 0;
    this.body.position.y = bob;
    this.body.rotation.x = 0;
    this.body.rotation.z = 0;

    let swingProgress = 0;
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      swingProgress = 1.0 - this.swingTimer / 0.34;
    }

    const activeRig = this.activeMode === 'mii' ? this.miiRig : this.outaRig;
    if (activeRig) {
      animateHumanoid(activeRig, elapsed, {
        speedNorm,
        onGround,
        swimming,
        swingProgress,
        hasTool: Boolean(this.currentToolKey),
        workPose: this.workPose,
      });
    }

    // Subtle natural periodic Pixar eye blink every ~3.4–5.6 s (Outa hero)
    if (this.activeMode === 'outa' && this.eyeBlinkTargets.length > 0) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0 && this.blinkPhase <= 0) {
        this.blinkPhase = 0.14;
        this.blinkTimer = 3.4 + ((Math.sin(elapsed * 12.7) * 0.5 + 0.5) * 2.2);
      }
      let sy = 1.0;
      if (this.blinkPhase > 0) {
        this.blinkPhase = Math.max(0, this.blinkPhase - dt);
        const t = 1.0 - this.blinkPhase / 0.14;
        sy = 1.0 - Math.sin(t * Math.PI) * 0.88;
      }
      for (let i = 0; i < this.eyeBlinkTargets.length; i++) {
        const tgt = this.eyeBlinkTargets[i];
        tgt.obj.scale.y = tgt.baseScaleY * sy;
      }
    }

    const night = clamp(1.0 - dayFactor * 1.4, 0, 1);
    this.lanternLight.intensity = night * (3.8 + Math.sin(elapsed * 5.0) * 0.35);
    this.lanternBulb.visible = night > 0.08;
  }
}

export class PlayerController {
  public readonly rig = new PlayerRig();
  public readonly position = new THREE.Vector3(0, 12, 32);
  public velocity = new THREE.Vector3();
  public yaw = Math.PI; // Facing North (-Z) straight down the sunlit jungle trail toward rope bridge & temple ruins!
  public camYaw = 0.08;
  public camPitch = 0.14;
  public camDist = 6.8;
  public targetCamDist = 6.8;
  public cameraPreset: CameraPresetId = 'balanced';
  public waterDepth = 0;
  public onGround = true;
  public swimming = false;
  public onBridge = false;
  public autoRun = false;
  public speedNorm = 0;
  public speedMult = 1.0;

  // Touch / keyboard virtual inputs
  public moveInput = new THREE.Vector2(0, 0);
  public isSprinting = false;
  public autoCameraFollow = true;
  private lastCamInputTime = -10;
  private recentering = false;
  private targetRecenterYaw = 0;
  private keys = new Set<string>();
  private jumpQueued = false;
  private stepAccum = 0;
  private currentCamPos = new THREE.Vector3(0, 16, 42);
  private currentLookAt = new THREE.Vector3(0, 13, 30);
  private curShoulderX = 0;
  private curLookY = 1.75;
  private curFov = 58;
  private voxelBlocks: VoxelBlockSystem | null = null;
  private _fwd = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _desired = new THREE.Vector3();
  private _side = new THREE.Vector3();
  private _camPos = new THREE.Vector3();
  private _look = new THREE.Vector3();

  public setVoxelBlocks(vb: VoxelBlockSystem | null): void {
    this.voxelBlocks = vb;
  }

  public markManualCamInput(elapsedNow: number): void {
    this.lastCamInputTime = elapsedNow;
    this.recentering = false;
  }

  public recenterCamera(): void {
    // Camera sits behind Outa when camYaw === yaw + PI (since camera looks toward -sin(camYaw), -cos(camYaw) while Outa faces +sin(yaw), +cos(yaw))
    this.targetRecenterYaw = this.yaw + Math.PI;
    this.recentering = true;
  }

  constructor(
    private camera: THREE.PerspectiveCamera,
    private colliders: ColliderCircle[],
    private onFootstep: (surface: 'grass' | 'wood' | 'water' | 'snow') => void,
    private onPresetCycle?: (preset: CameraPresetId) => void
  ) {
    const start = getWalkableHeight(0, 32);
    this.position.set(0, start.y, 32);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;

    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.code === 'Space') this.jumpQueued = true;
      if (e.code === 'KeyC' && !e.repeat) {
        const next = this.cycleCameraPreset();
        this.onPresetCycle?.(next);
      }
      if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoomBy(-1.8);
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoomBy(1.8);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  public setCameraPreset(preset: CameraPresetId, snap = false): void {
    this.cameraPreset = preset;
    const cfg = CAMERA_PRESETS[preset];
    this.targetCamDist = cfg.dist;
    this.camPitch = cfg.pitch;
    if (snap) {
      this.camDist = cfg.dist;
      this.curFov = cfg.fov;
      this.curLookY = cfg.lookY;
      this.curShoulderX = cfg.shoulderX;
      this.camera.fov = cfg.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  public cycleCameraPreset(): CameraPresetId {
    const idx = PRESET_ORDER.indexOf(this.cameraPreset);
    const next = PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
    this.setCameraPreset(next);
    return next;
  }

  public setZoomDist(d: number): void {
    const clamped = clamp(d, 1.8, 34);
    this.targetCamDist = clamped;
    this.camDist = clamped;
    if (this.cameraPreset === 'first_person' && clamped > 2.0) {
      this.cameraPreset = 'close';
      this.onPresetCycle?.('close');
    }
  }

  public zoomBy(delta: number): void {
    if (this.cameraPreset === 'first_person' && delta > 0) {
      this.setCameraPreset('close');
      this.setZoomDist(3.0);
      return;
    }
    this.setZoomDist(this.targetCamDist + delta);
  }

  public requestJump(): void {
    this.jumpQueued = true;
  }

  public teleport(x: number, z: number): void {
    const info = getWalkableHeight(x, z);
    this.position.set(x, info.y + 0.1, z);
    this.velocity.set(0, 0, 0);
    this.waterDepth = info.waterDepth;
    this.rig.root.position.copy(this.position);
    const d = this.cameraPreset === 'first_person' ? 0 : Math.max(2.0, this.camDist);
    const camX = x + Math.sin(this.camYaw) * d;
    const camZ = z + Math.cos(this.camYaw) * d;
    this.currentCamPos.set(camX, info.y + (this.cameraPreset === 'first_person' ? 1.62 : 4.2), camZ);
  }

  public update(dt: number, elapsed: number, dayFactor: number, snowAmount: number): void {
    let ix = this.moveInput.x;
    let iy = this.moveInput.y;
    if (this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyW') || this.keys.has('KeyZ') || this.keys.has('ArrowUp')) iy += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy -= 1;

    const rawLen = Math.hypot(ix, iy);
    // Smooth radial deadzone so accidental thumb wobble stays calm
    if (rawLen < 0.08) {
      ix = 0;
      iy = 0;
    } else if (rawLen > 1) {
      ix /= rawLen;
      iy /= rawLen;
    } else if (this.autoRun && rawLen < 0.15) {
      iy = 0.85;
    }

    const inputLen = Math.hypot(ix, iy);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || inputLen > 0.72;
    this.isSprinting = sprint && inputLen > 0.15;
    const moveSpeed = (this.swimming ? 4.6 : sprint ? 10.5 : 5.4) * this.speedMult;

    this._fwd.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    this._desired
      .set(0, 0, 0)
      .addScaledVector(this._right, ix)
      .addScaledVector(this._fwd, iy);

    if (this._desired.lengthSq() > 0.002) {
      this._desired.normalize();
      const targetYaw = Math.atan2(this._desired.x, this._desired.z);
      let delta = targetYaw - this.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.yaw += delta * Math.min(1, dt * 10);
    }

    // Smooth camera recenter button / double-tap OR gentle 1-thumb auto-follow when walking laterally
    if (this.recentering) {
      let dYaw = this.targetRecenterYaw - this.camYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.camYaw += dYaw * Math.min(1, dt * 8.0);
      if (Math.abs(dYaw) < 0.015) this.recentering = false;
    } else if (
      this.autoCameraFollow &&
      this.cameraPreset !== 'first_person' &&
      elapsed - this.lastCamInputTime > 1.5 &&
      inputLen > 0.2 &&
      Math.abs(ix) > 0.25
    ) {
      // Gentle cinematic shoulder drift so 1-thumb players never fight the camera!
      this.camYaw -= ix * dt * 0.72;
    }

    const mag = clamp(inputLen, 0, 1);
    const targetVx = this._desired.x * moveSpeed * mag;
    const targetVz = this._desired.z * moveSpeed * mag;
    this.velocity.x = lerp(this.velocity.x, targetVx, Math.min(1, dt * 11));
    this.velocity.z = lerp(this.velocity.z, targetVz, Math.min(1, dt * 11));

    let nx = clamp(this.position.x + this.velocity.x * dt, -(WORLD_HALF - 48), WORLD_HALF - 48);
    let nz = clamp(this.position.z + this.velocity.z * dt, -(WORLD_HALF - 48), WORLD_HALF - 48);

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

    if (this.voxelBlocks) {
      const hit = this.voxelBlocks.resolveCollision(nx, nz, this.position.y, pRad);
      nx = hit.x;
      nz = hit.z;
    }

    const ground = getWalkableHeight(nx, nz);
    const blockTop = this.voxelBlocks ? this.voxelBlocks.getSupportHeight(nx, nz, this.position.y) : null;
    this.onBridge = ground.onBridge;
    this.waterDepth = blockTop !== null && blockTop > ground.y + ground.waterDepth ? 0 : ground.waterDepth;
    const swimLevel = this.waterDepth > 1.15 ? ground.y + ground.waterDepth - 1.15 : null;
    this.swimming = swimLevel !== null;

    if (this.jumpQueued && (this.onGround || this.swimming)) {
      this.velocity.y = this.swimming ? 5.0 : 8.4;
      this.onGround = false;
    }
    this.jumpQueued = false;

    this.velocity.y -= (this.swimming ? 8.0 : 20.0) * dt;
    let ny = this.position.y + this.velocity.y * dt;
    const floorY = this.swimming ? Math.max(swimLevel!, blockTop ?? -999) : Math.max(ground.y, blockTop ?? -999);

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
    this.rig.animate(elapsed, dt, this.speedNorm, this.onGround, this.swimming, dayFactor);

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

    // Smooth camera preset interpolation (FOV, distance, look height, over-the-shoulder offset)
    const cfg = CAMERA_PRESETS[this.cameraPreset];
    const smoothK = Math.min(1, dt * 7.5);
    this.camDist = lerp(this.camDist, this.targetCamDist, smoothK);
    this.curLookY = lerp(this.curLookY, cfg.lookY, smoothK);
    this.curShoulderX = lerp(this.curShoulderX, cfg.shoulderX, smoothK);
    this.curFov = lerp(this.curFov, cfg.fov, smoothK);
    if (Math.abs(this.camera.fov - this.curFov) > 0.05) {
      this.camera.fov = this.curFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraPreset === 'first_person') {
      this.rig.root.visible = false;
      const eyeY = this.position.y + 1.62;
      this._camPos.set(this.position.x, eyeY, this.position.z);
      this._look.set(
        -Math.sin(this.camYaw) * Math.cos(this.camPitch),
        -Math.sin(this.camPitch),
        -Math.cos(this.camYaw) * Math.cos(this.camPitch)
      );
      this.currentCamPos.lerp(this._camPos, Math.min(1, dt * 16));
      this.currentLookAt.copy(this.currentCamPos).addScaledVector(this._look, 12);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    this.rig.root.visible = true;
    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertOff = Math.sin(this.camPitch) * this.camDist + this.curLookY * 0.96;
    this._side.copy(this._right).multiplyScalar(this.curShoulderX);

    this._camPos.set(
      this.position.x + Math.sin(this.camYaw) * horizDist + this._side.x,
      this.position.y + vertOff,
      this.position.z + Math.cos(this.camYaw) * horizDist + this._side.z
    );
    const camFloor = getWalkableHeight(this._camPos.x, this._camPos.z).y + 1.1;
    if (this._camPos.y < camFloor) this._camPos.y = camFloor;

    this._look.set(
      this.position.x + this._side.x * 0.6,
      this.position.y + this.curLookY,
      this.position.z + this._side.z * 0.6
    );
    this.currentCamPos.lerp(this._camPos, Math.min(1, dt * 9.0));
    this.currentLookAt.lerp(this._look, Math.min(1, dt * 12.5));
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
  }
}
