import * as THREE from 'three';
import { getMiiPedestalShadowTex } from '../player/miiTextures';
import {
  MII_CLOTH_SWATCHES,
  MII_EYE_SWATCHES,
  MII_HAIR_SWATCHES,
  MII_PRESETS,
  MII_SKIN_SWATCHES,
  buildMiiInstance,
  getEffectiveBeard,
  randomizeMiiConfig,
  type MiiAccessory,
  type MiiBackAccessory,
  type MiiBeardStyle,
  type MiiBrowStyle,
  type MiiBuild,
  type MiiConfig,
  type MiiEyeStyle,
  type MiiGender,
  type MiiHairStyle,
  type MiiHeadShape,
  type MiiMouthStyle,
  type MiiNoseStyle,
  type MiiOutfit,
} from '../player/miiSystem';
import { iconSvg } from '../core/icons';
import { animateHumanoid, bindHumanoidRig, type HumanoidRigRefs } from '../player/characterAnim';

type CreatorTab = 'identity' | 'face' | 'hair' | 'outfit' | 'acc';

export interface MiiCreatorCallbacks {
  getOutaProto: () => THREE.Object3D | null;
  getMiiProto: () => THREE.Object3D | null;
  onApply: (cfg: MiiConfig, portraitDataUrl: string | null) => void;
}

const HAIR_OPTIONS: { id: MiiHairStyle; label: string }[] = [
  { id: 'spiky', label: 'Hérissé' },
  { id: 'bob', label: 'Carré' },
  { id: 'ponytail', label: 'Queue' },
  { id: 'long', label: 'Long' },
  { id: 'curly', label: 'Bouclé' },
  { id: 'bun', label: 'Chignon' },
  { id: 'braid', label: 'Tresse' },
  { id: 'mohawk', label: 'Crête' },
  { id: 'wavy', label: 'Ondulé' },
  { id: 'none', label: 'Rasé' },
];

const EYE_OPTIONS: { id: MiiEyeStyle; label: string }[] = [
  { id: 'round', label: 'Ronds' },
  { id: 'happy', label: 'Rieurs' },
  { id: 'sharp', label: 'Vifs' },
];

const BROW_OPTIONS: { id: MiiBrowStyle; label: string }[] = [
  { id: 'normal', label: 'Doux' },
  { id: 'thick', label: 'Épais' },
  { id: 'arched', label: 'Arqués' },
];

const NOSE_OPTIONS: { id: MiiNoseStyle; label: string }[] = [
  { id: 'button', label: 'Bouton' },
  { id: 'pointy', label: 'Fin' },
  { id: 'wide', label: 'Large' },
];

const MOUTH_OPTIONS: { id: MiiMouthStyle; label: string }[] = [
  { id: 'smile', label: 'Sourire' },
  { id: 'open', label: 'Joyeux' },
  { id: 'neutral', label: 'Calme' },
];

const OUTFIT_OPTIONS: { id: MiiOutfit; label: string }[] = [
  { id: 'tunic', label: 'Tunique' },
  { id: 'dress', label: 'Robe' },
  { id: 'armor', label: 'Armure' },
  { id: 'ranger', label: 'Rôdeur' },
  { id: 'kimono', label: 'Kimono' },
  { id: 'explorer', label: 'Aventurier' },
];

const HEAD_ACC_OPTIONS: { id: MiiAccessory; label: string }[] = [
  { id: 'none', label: 'Aucun' },
  { id: 'glasses', label: 'Lunettes' },
  { id: 'headband', label: 'Bandeau' },
  { id: 'hat', label: 'Chapeau' },
  { id: 'crown', label: 'Couronne' },
  { id: 'mask', label: 'Masque' },
];

const BACK_ACC_OPTIONS: { id: MiiBackAccessory; label: string }[] = [
  { id: 'none', label: 'Aucun' },
  { id: 'scarf', label: 'Écharpe' },
  { id: 'backpack', label: 'Sac à dos' },
];

const BEARD_OPTIONS: { id: MiiBeardStyle; label: string }[] = [
  { id: 'none', label: 'Aucune' },
  { id: 'short', label: 'Courte' },
  { id: 'long', label: 'Longue' },
];

const BUILD_OPTIONS: { id: MiiBuild; label: string }[] = [
  { id: 'petit', label: 'Petit' },
  { id: 'normal', label: 'Normal' },
  { id: 'grand', label: 'Grand' },
];

/**
 * Nintendo Switch-style modular Mii Creator modal (V13 Deluxe) with live Pixar-lit 3D turntable!
 * Expanded with 10 hairstyles, 6 outfits, 6 head + 3 back accessories, 3 beard styles, freckles, build & 9 presets.
 */
export class MiiCreatorModal {
  private modalEl: HTMLElement;
  private previewHost: HTMLElement;
  private controlsBody: HTMLElement;
  private draft: MiiConfig;
  private tab: CreatorTab = 'identity';

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private pivot: THREE.Group | null = null;
  private previewRig: HumanoidRigRefs | null = null;
  private animElapsed = 0;
  private rafId = 0;
  private rotY = 0.25;
  private dragging = false;
  private lastX = 0;
  private autoSpin = true;

  constructor(
    container: HTMLElement,
    initialCfg: MiiConfig,
    private cb: MiiCreatorCallbacks
  ) {
    this.draft = { ...initialCfg };
    this.modalEl = document.createElement('div');
    this.modalEl.className = 'mii-modal';
    this.modalEl.id = 'mii-modal';
    this.modalEl.innerHTML = `
      <div class="mii-card">
        <div class="mii-head">
          <span>${iconSvg('mii', 22)} Atelier Avatar (Outa / Mii)</span>
          <button type="button" class="craft-close" id="mii-close" aria-label="Fermer">✕</button>
        </div>
        <div class="mii-layout">
          <div class="mii-preview-col">
            <div class="mii-mode-toggle">
              <button type="button" class="chip" data-mii-mode="outa">Outa (Pixar)</button>
              <button type="button" class="chip" data-mii-mode="mii">Mon Mii</button>
            </div>
            <div class="mii-canvas-wrap" id="mii-canvas-wrap" title="Glisser pour tourner">
              <div class="mii-canvas-hint">↺ Glisser pour tourner</div>
            </div>
            <div class="mii-presets-row" id="mii-presets-row"></div>
            <button type="button" class="chip mii-rand-btn" id="mii-random">🎲 Aléatoire</button>
          </div>
          <div class="mii-controls-col">
            <div class="mii-tabs">
              <button type="button" class="chip active" data-mtab="identity">Identité</button>
              <button type="button" class="chip" data-mtab="face">Visage</button>
              <button type="button" class="chip" data-mtab="hair">Cheveux</button>
              <button type="button" class="chip" data-mtab="outfit">Tenue</button>
              <button type="button" class="chip" data-mtab="acc">Access.</button>
            </div>
            <div class="mii-controls-body" id="mii-controls-body"></div>
          </div>
        </div>
        <div class="mii-footer">
          <button type="button" class="chip" id="mii-cancel" style="min-height:42px;padding:0 18px">Annuler</button>
          <button type="button" class="start-btn primary" id="mii-apply" style="min-height:42px;flex:1">✓ Appliquer ce personnage</button>
        </div>
      </div>
    `;
    container.appendChild(this.modalEl);

    this.previewHost = this.modalEl.querySelector('#mii-canvas-wrap')!;
    this.controlsBody = this.modalEl.querySelector('#mii-controls-body')!;

    const prRow = this.modalEl.querySelector('#mii-presets-row')!;
    for (const p of MII_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'filter-chip';
      b.textContent = p.label;
      b.addEventListener('click', () => {
        this.draft = { ...this.draft, ...p.cfg, mode: 'mii' };
        this.syncModeButtons();
        this.rebuildPreviewModel();
        this.renderControls();
      });
      prRow.appendChild(b);
    }

    this.modalEl.querySelector('#mii-close')!.addEventListener('click', () => this.close());
    this.modalEl.querySelector('#mii-cancel')!.addEventListener('click', () => this.close());
    this.modalEl.querySelector('#mii-apply')!.addEventListener('click', () => this.applyAndClose());
    this.modalEl.querySelector('#mii-random')!.addEventListener('click', () => {
      this.draft = randomizeMiiConfig(this.draft.name || undefined, this.draft.gender);
      this.syncModeButtons();
      this.rebuildPreviewModel();
      this.renderControls();
    });

    this.modalEl.querySelectorAll('[data-mii-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.mode = (btn as HTMLElement).dataset.miiMode as 'outa' | 'mii';
        this.syncModeButtons();
        this.rebuildPreviewModel();
        this.renderControls();
      });
    });

    this.modalEl.querySelectorAll('[data-mtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tab = (btn as HTMLElement).dataset.mtab as CreatorTab;
        this.modalEl.querySelectorAll('[data-mtab]').forEach((x) => x.classList.toggle('active', x === btn));
        this.updatePreviewCamera();
        this.renderControls();
      });
    });

    this.previewHost.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.autoSpin = false;
      this.lastX = e.clientX;
      this.previewHost.setPointerCapture?.(e.pointerId);
    });
    this.previewHost.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      this.lastX = e.clientX;
      this.rotY += dx * 0.014;
    });
    const stopDrag = () => {
      this.dragging = false;
    };
    this.previewHost.addEventListener('pointerup', stopDrag);
    this.previewHost.addEventListener('pointercancel', stopDrag);
  }

  public isOpen(): boolean {
    return this.modalEl.classList.contains('open');
  }

  public open(currentCfg: MiiConfig): void {
    this.draft = {
      ...currentCfg,
      backAccessory: currentCfg.backAccessory ?? 'none',
      beardStyle: getEffectiveBeard(currentCfg),
      freckles: Boolean(currentCfg.freckles),
      build: currentCfg.build ?? 'normal',
    };
    this.modalEl.classList.add('open');
    this.rotY = 0.25;
    this.autoSpin = true;
    this.syncModeButtons();
    this.initPreviewRenderer();
    this.rebuildPreviewModel();
    this.updatePreviewCamera();
    this.renderControls();
    this.startLoop();
  }

  public close(): void {
    this.modalEl.classList.remove('open');
    this.disposePreviewRenderer();
  }

  public applyPresetByLabel(label: string): boolean {
    const p = MII_PRESETS.find((x) => x.label.toLowerCase() === label.toLowerCase());
    if (!p) return false;
    this.draft = { ...this.draft, ...p.cfg, mode: 'mii' };
    if (this.isOpen()) {
      this.syncModeButtons();
      this.rebuildPreviewModel();
      this.renderControls();
    }
    return true;
  }

  private syncModeButtons(): void {
    this.modalEl.querySelectorAll('[data-mii-mode]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.miiMode === this.draft.mode);
    });
  }

  private initPreviewRenderer(): void {
    this.disposePreviewRenderer();
    const w = Math.max(180, this.previewHost.clientWidth || 240);
    const h = Math.max(180, this.previewHost.clientHeight || 260);

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      this.previewHost.style.background = 'radial-gradient(circle at 50% 34%, #3d523a 0%, #243127 56%, #141a15 100%)';
      this.previewHost.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);

      // Warm Pixar-grade 3-point + soft bounce turntable lighting (zero cyan skin cast!)
      const hemi = new THREE.HemisphereLight(0xfff3e0, 0x8f7458, 1.12);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xfff2d8, 2.25);
      key.position.set(2.6, 4.4, 3.8);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0xdcebff, 0.62);
      fill.position.set(-3.2, 2.2, 2.2);
      scene.add(fill);
      const rim = new THREE.DirectionalLight(0xffddb0, 0.90);
      rim.position.set(-2.2, 2.8, -3.2);
      scene.add(rim);

      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.88, 0.12, 36),
        new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.72 })
      );
      pedestal.position.y = -0.06;
      scene.add(pedestal);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.77, 0.018, 12, 48),
        new THREE.MeshStandardMaterial({ color: 0xeec46a, roughness: 0.34, metalness: 0.48 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.005;
      scene.add(ring);

      // Grounded soft contact AO shadow disc under boots on the wooden turntable
      const aoShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.95),
        new THREE.MeshBasicMaterial({ map: getMiiPedestalShadowTex(), transparent: true, depthWrite: false })
      );
      aoShadow.rotation.x = -Math.PI / 2;
      aoShadow.position.y = 0.004;
      scene.add(aoShadow);

      const pivot = new THREE.Group();
      scene.add(pivot);

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.pivot = pivot;
    } catch {
      // Headless / WebGL limit fallback
    }
  }

  private disposePreviewRenderer(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.renderer) {
      this.renderer.domElement.remove();
      this.renderer.dispose();
      this.renderer.forceContextLoss?.();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.pivot = null;
    this.previewRig = null;
  }

  private rebuildPreviewModel(): void {
    if (!this.pivot) return;
    while (this.pivot.children.length > 0) this.pivot.remove(this.pivot.children[0]);
    this.previewRig = null;

    if (this.draft.mode === 'mii') {
      const proto = this.cb.getMiiProto();
      if (proto) {
        const inst = buildMiiInstance(proto, this.draft);
        inst.scale.multiplyScalar(1.06);
        this.previewRig = bindHumanoidRig(inst);
        animateHumanoid(this.previewRig, this.animElapsed, {
          speedNorm: 0,
          onGround: true,
          swimming: false,
          swingProgress: 0,
          hasTool: false,
        });
        this.pivot.add(inst);
      }
    } else {
      const outa = this.cb.getOutaProto();
      if (outa) {
        const clone = outa.clone(true);
        clone.scale.setScalar(1.04);
        clone.position.y = 0.02;
        this.previewRig = bindHumanoidRig(clone);
        this.pivot.add(clone);
      }
    }
  }

  private updatePreviewCamera(): void {
    if (!this.camera) return;
    const isCloseup = this.draft.mode === 'mii' && (this.tab === 'face' || this.tab === 'hair');
    if (isCloseup) {
      // Young-adult V15 head sits at y ≈ 1.56..1.72 m (scale 1.06)
      this.camera.position.set(0, 1.62, 2.02);
      this.camera.lookAt(0, 1.56, 0);
    } else if (this.draft.mode === 'outa') {
      this.camera.position.set(0, 1.12, 3.85);
      this.camera.lookAt(0, 0.80, 0);
    } else {
      this.camera.position.set(0, 1.16, 4.18);
      this.camera.lookAt(0, 0.94, 0);
    }
  }

  private startLoop(): void {
    let last = performance.now();
    const tick = (now: number) => {
      if (!this.renderer || !this.scene || !this.camera || !this.pivot) return;
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      this.animElapsed += dt;
      if (this.previewRig) {
        animateHumanoid(this.previewRig, this.animElapsed, {
          speedNorm: 0,
          onGround: true,
          swimming: false,
          swingProgress: 0,
          hasTool: false,
        });
      }
      if (this.autoSpin && !this.dragging) {
        this.rotY += dt * 0.45;
      }
      this.pivot.rotation.y = this.rotY;
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private capturePortrait(): string | null {
    if (this.draft.mode !== 'mii' || !this.renderer || !this.scene || !this.camera || !this.pivot) return null;
    try {
      const prevRot = this.pivot.rotation.y;
      const prevPos = this.camera.position.clone();
      this.pivot.rotation.y = 0.14;
      this.camera.position.set(0, 1.60, 1.52);
      this.camera.lookAt(0, 1.56, 0);
      this.renderer.render(this.scene, this.camera);
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      this.pivot.rotation.y = prevRot;
      this.camera.position.copy(prevPos);
      this.updatePreviewCamera();
      return dataUrl;
    } catch {
      return null;
    }
  }

  private applyAndClose(): void {
    this.draft.name = (this.draft.name || (this.draft.mode === 'outa' ? 'Outa' : 'Aventurier')).trim().slice(0, 16);
    this.draft.beard = getEffectiveBeard(this.draft) !== 'none';
    const portrait = this.capturePortrait();
    const out = { ...this.draft };
    this.close();
    this.cb.onApply(out, portrait);
  }

  private makeOptionRow<T extends string>(
    label: string,
    options: { id: T; label: string }[],
    current: T,
    onPick: (val: T) => void
  ): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'mii-field';
    wrap.innerHTML = `<div class="mii-field-lbl">${label}</div><div class="mii-chip-row"></div>`;
    const row = wrap.querySelector('.mii-chip-row')!;
    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `mii-opt${opt.id === current ? ' active' : ''}`;
      b.textContent = opt.label;
      b.addEventListener('click', () => {
        onPick(opt.id);
        this.rebuildPreviewModel();
        this.renderControls();
      });
      row.appendChild(b);
    }
    return wrap;
  }

  private makeSwatchRow(label: string, swatches: string[], current: string, onPick: (hex: string) => void): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'mii-field';
    wrap.innerHTML = `<div class="mii-field-lbl">${label}</div><div class="mii-swatch-row"></div>`;
    const row = wrap.querySelector('.mii-swatch-row')!;
    for (const hex of swatches) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `mii-swatch${hex.toLowerCase() === current.toLowerCase() ? ' active' : ''}`;
      b.style.background = hex;
      b.ariaLabel = hex;
      b.addEventListener('click', () => {
        onPick(hex);
        this.rebuildPreviewModel();
        this.renderControls();
      });
      row.appendChild(b);
    }
    return wrap;
  }

  private renderControls(): void {
    this.controlsBody.innerHTML = '';

    if (this.draft.mode === 'outa') {
      const notice = document.createElement('div');
      notice.className = 'mii-outa-note';
      notice.innerHTML = `
        <strong>Outa (Modèle Pixar Temps Réel)</strong>
        <p>Fourrure volumétrique Shell Fur, cheveux peints Cycles, yeux double-sphère et contour doré Fresnel.</p>
        <p>Passez sur <b>« Mon Mii »</b> pour explorer les <b>10 coiffures, 6 tenues, couronne, masque, écharpe, sac à dos, barbes, taches de rousseur & stature</b> !</p>
      `;
      this.controlsBody.appendChild(notice);

      const nameWrap = document.createElement('div');
      nameWrap.className = 'mii-field';
      nameWrap.innerHTML = `<div class="mii-field-lbl">Nom affiché</div><input type="text" class="mii-input" maxlength="16" value="${this.draft.name}" placeholder="Outa" />`;
      nameWrap.querySelector('input')!.addEventListener('input', (e) => {
        this.draft.name = (e.target as HTMLInputElement).value;
      });
      this.controlsBody.appendChild(nameWrap);
      return;
    }

    if (this.tab === 'identity') {
      const nameWrap = document.createElement('div');
      nameWrap.className = 'mii-field';
      nameWrap.innerHTML = `<div class="mii-field-lbl">Nom du personnage</div><input type="text" class="mii-input" maxlength="16" value="${this.draft.name}" placeholder="Aventurier" />`;
      nameWrap.querySelector('input')!.addEventListener('input', (e) => {
        this.draft.name = (e.target as HTMLInputElement).value;
      });
      this.controlsBody.appendChild(nameWrap);

      this.controlsBody.appendChild(
        this.makeOptionRow<MiiGender>('Sexe / Genre', [
          { id: 'male', label: '♂ Homme' },
          { id: 'female', label: '♀ Femme' },
          { id: 'neutral', label: '✦ Libre' },
        ], this.draft.gender, (v) => (this.draft.gender = v))
      );

      this.controlsBody.appendChild(
        this.makeOptionRow<MiiBuild>('Stature / Taille', BUILD_OPTIONS, this.draft.build ?? 'normal', (v) => (this.draft.build = v))
      );

      this.controlsBody.appendChild(
        this.makeOptionRow<MiiHeadShape>('Forme de tête', [
          { id: 'round', label: 'Ronde' },
          { id: 'oval', label: 'Ovale' },
        ], this.draft.headShape, (v) => (this.draft.headShape = v))
      );

      this.controlsBody.appendChild(
        this.makeSwatchRow('Teint de peau', MII_SKIN_SWATCHES, this.draft.skinColor, (c) => (this.draft.skinColor = c))
      );
      return;
    }

    if (this.tab === 'face') {
      this.controlsBody.appendChild(this.makeOptionRow('Yeux', EYE_OPTIONS, this.draft.eyeStyle, (v) => (this.draft.eyeStyle = v)));
      this.controlsBody.appendChild(
        this.makeSwatchRow('Couleur des yeux', MII_EYE_SWATCHES, this.draft.eyeColor, (c) => (this.draft.eyeColor = c))
      );
      this.controlsBody.appendChild(this.makeOptionRow('Sourcils', BROW_OPTIONS, this.draft.browStyle, (v) => (this.draft.browStyle = v)));
      this.controlsBody.appendChild(this.makeOptionRow('Nez', NOSE_OPTIONS, this.draft.noseStyle, (v) => (this.draft.noseStyle = v)));
      this.controlsBody.appendChild(this.makeOptionRow('Bouche', MOUTH_OPTIONS, this.draft.mouthStyle, (v) => (this.draft.mouthStyle = v)));
      this.controlsBody.appendChild(
        this.makeOptionRow<MiiBeardStyle>('Barbe', BEARD_OPTIONS, getEffectiveBeard(this.draft), (v) => {
          this.draft.beardStyle = v;
          this.draft.beard = v !== 'none';
        })
      );
      const freckleWrap = document.createElement('div');
      freckleWrap.className = 'mii-field';
      freckleWrap.innerHTML = `<button type="button" class="chip${this.draft.freckles ? ' active' : ''}" style="width:100%">Taches de rousseur : ${this.draft.freckles ? 'Oui' : 'Non'}</button>`;
      freckleWrap.querySelector('button')!.addEventListener('click', () => {
        this.draft.freckles = !this.draft.freckles;
        this.rebuildPreviewModel();
        this.renderControls();
      });
      this.controlsBody.appendChild(freckleWrap);
      return;
    }

    if (this.tab === 'hair') {
      this.controlsBody.appendChild(this.makeOptionRow('Coupe de cheveux (10)', HAIR_OPTIONS, this.draft.hairStyle, (v) => (this.draft.hairStyle = v)));
      this.controlsBody.appendChild(
        this.makeSwatchRow('Couleur des cheveux', MII_HAIR_SWATCHES, this.draft.hairColor, (c) => (this.draft.hairColor = c))
      );
      return;
    }

    if (this.tab === 'outfit') {
      this.controlsBody.appendChild(this.makeOptionRow('Style de tenue (6)', OUTFIT_OPTIONS, this.draft.outfit, (v) => (this.draft.outfit = v)));
      this.controlsBody.appendChild(
        this.makeSwatchRow('Haut / Tunique / Robe', MII_CLOTH_SWATCHES, this.draft.topColor, (c) => (this.draft.topColor = c))
      );
      this.controlsBody.appendChild(
        this.makeSwatchRow('Pantalon / Bas', MII_CLOTH_SWATCHES, this.draft.bottomColor, (c) => (this.draft.bottomColor = c))
      );
      this.controlsBody.appendChild(
        this.makeSwatchRow('Chaussures', ['#1f1918', '#4c2c18', '#6e4e35', '#39465c', '#d4525a', '#2e9c78', '#f2e8cf'], this.draft.shoeColor, (c) => (this.draft.shoeColor = c))
      );
      this.controlsBody.appendChild(
        this.makeSwatchRow('Ceinture / Obi / Accent', ['#e09a3c', '#f2e8cf', '#d4525a', '#3578a8', '#54a348', '#8b57c4', '#e86f99', '#22a3c4'], this.draft.accentColor, (c) => (this.draft.accentColor = c))
      );
      return;
    }

    // acc tab (head + independent back/neck accessory!)
    this.controlsBody.appendChild(
      this.makeOptionRow<MiiAccessory>('Accessoire de tête', HEAD_ACC_OPTIONS, this.draft.accessory, (v) => (this.draft.accessory = v))
    );
    this.controlsBody.appendChild(
      this.makeOptionRow<MiiBackAccessory>('Accessoire dos / cou (cumulable)', BACK_ACC_OPTIONS, this.draft.backAccessory ?? 'none', (v) => (this.draft.backAccessory = v))
    );
    this.controlsBody.appendChild(
      this.makeSwatchRow('Couleur d’accent (couronne, écharpe, ruban)', ['#e09a3c', '#f2e8cf', '#d4525a', '#3578a8', '#54a348', '#8b57c4', '#e86f99', '#22a3c4'], this.draft.accentColor, (c) => (this.draft.accentColor = c))
    );
  }
}
