import { POINTS_OF_INTEREST } from '../world/terrainMath';
import { QUALITY_PRESETS, type PointOfInterest, type QualityId, type SeasonId, type WeatherId, type WorldState } from '../core/types';
import { clamp } from '../core/noise';
import type { PlayerController } from '../player/playerController';
import type { ExplorationSystem } from '../gameplay/exploration';

export interface HudCallbacks {
  onEnter: () => void;
  onQualityChange: (q: QualityId) => void;
  onSeasonSelect: (s: SeasonId) => void;
  onWeatherSelect: (w: WeatherId) => void;
  onTimeChange: (h: number) => void;
  onToggleAutoTime: () => void;
  onToggleAutoSeason: () => void;
  onToggleMute: () => void;
  onTogglePhoto: () => void;
  onInteract: () => void;
  onTeleport: (poi: PointOfInterest) => void;
}

const SEASON_LABELS: Record<SeasonId, string> = {
  spring: '🌸 Printemps',
  summer: '☀️ Été',
  autumn: '🍂 Automne',
  winter: '❄️ Hiver',
};

const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Dégagé',
  breeze: 'Brise',
  fog: 'Brume',
  rain: 'Pluie',
};

export class GameHUD {
  private root: HTMLElement;
  private loadingEl!: HTMLElement;
  private progressBar!: HTMLElement;
  private progressLabel!: HTMLElement;
  private enterBtn!: HTMLButtonElement;
  private hudWrap!: HTMLElement;
  private statusText!: HTMLElement;
  private compassEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private bannerTitle!: HTMLElement;
  private bannerSub!: HTMLElement;
  private drawerEl!: HTMLElement;
  private interactBtn!: HTMLButtonElement;
  private autoRunBtn!: HTMLButtonElement;
  private photoBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private timeSlider!: HTMLInputElement;
  private timeVal!: HTMLElement;
  private fpsEl!: HTMLElement;
  private joystickEl!: HTMLElement;
  private joystickKnob!: HTMLElement;
  private poiListEl!: HTMLElement;
  private poiCountEl!: HTMLElement;

  private bannerTimer = 0;
  private joyTouchId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private camTouchId: number | null = null;
  private camLast = { x: 0, y: 0 };
  private pinchDist: number | null = null;
  private mouseDrag = false;
  private compassMarks: { el: HTMLElement; yawOffset?: number; poi?: PointOfInterest }[] = [];

  constructor(
    container: HTMLElement,
    private state: WorldState,
    private player: PlayerController,
    private exploration: ExplorationSystem,
    private cb: HudCallbacks
  ) {
    this.root = container;
    this.buildDom();
    this.bindTouchAndMouse();
    this.syncDrawerUi();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="loading-screen" id="loading-screen">
        <div class="brand-card">
          <img class="brand-icon" src="./icons/icon-192.png" alt="Le Voyage d'Outa" />
          <h1 class="brand-title">Le Voyage d'Outa</h1>
          <p class="brand-sub">Explorez une grande forêt stylisée, ses plaines, ses rivières et ses cascades au fil des saisons et du ciel.</p>
          <div class="progress-wrap"><div class="progress-bar" id="progress-bar"></div></div>
          <div class="progress-label" id="progress-label">Préparation du monde…</div>
          <button class="enter-btn" id="enter-btn" style="display:none">Entrer dans la forêt</button>
        </div>
      </div>

      <div id="hud-wrap">
        <div class="touch-left" id="touch-left"></div>
        <div class="touch-right" id="touch-right"></div>
        <div class="joystick" id="joystick"><div class="joystick-knob" id="joystick-knob"></div></div>

        <div class="top-hud">
          <div class="pill status-pill" id="status-text">10:30 · Printemps</div>
          <div class="compass" id="compass"><div class="compass-center"></div></div>
          <div class="top-actions">
            <button class="icon-btn" id="btn-photo" title="Mode Photo" aria-label="Mode Photo">📷</button>
            <button class="icon-btn" id="btn-mute" title="Son" aria-label="Son">🔊</button>
            <button class="icon-btn" id="btn-menu" title="Monde et Carnet" aria-label="Monde et Carnet">⚙️</button>
          </div>
        </div>

        <div class="banner" id="banner">
          <div class="banner-kicker">Lieu découvert</div>
          <div class="banner-title" id="banner-title"></div>
          <div class="banner-sub" id="banner-sub"></div>
        </div>

        <div class="action-pad">
          <button class="pad-btn interact" id="btn-interact" style="display:none">✨ Observer</button>
          <div class="action-row">
            <button class="pad-btn small" id="btn-autorun" title="Course auto"><span class="glyph">▶</span></button>
            <button class="pad-btn" id="btn-jump"><span class="glyph">↑</span><span>Saut</span></button>
          </div>
        </div>

        <div class="drawer" id="drawer">
          <div class="drawer-section">
            <div class="drawer-title">
              <span>Heure du jour</span>
              <span id="time-val">10:30</span>
            </div>
            <div class="slider-row">
              <input type="range" id="time-slider" min="0" max="24" step="0.1" value="10.5" />
            </div>
            <div class="chip-grid" style="margin-top:8px">
              <button class="chip" id="chip-auto-time">Cycle jour/nuit</button>
              <button class="chip" id="chip-golden">Crépuscule</button>
            </div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title">
              <span>Saison</span>
              <button class="chip" id="chip-auto-season" style="padding:3px 8px;font-size:0.65rem">Auto</button>
            </div>
            <div class="chip-grid" id="season-chips"></div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title"><span>Ciel & Météo</span></div>
            <div class="chip-grid" id="weather-chips"></div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title"><span>Performance Android</span></div>
            <div class="chip-grid three" id="quality-chips"></div>
            <div style="margin-top:8px">
              <button class="chip" id="chip-fps" style="width:100%">Afficher FPS</button>
            </div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title">
              <span>Carnet d'Outa</span>
              <span id="poi-count">1 / 9</span>
            </div>
            <div class="poi-list" id="poi-list"></div>
          </div>
        </div>

        <div class="rotate-hint">↻ Tournez votre téléphone en mode paysage</div>
        <div class="hint-desktop">ZQSD / Flèches : marcher · Souris : caméra · Espace : saut · Maj : courir</div>
        <div class="fps-badge" id="fps-badge" style="display:none">-- FPS</div>
      </div>
    `;

    this.loadingEl = this.root.querySelector('#loading-screen')!;
    this.progressBar = this.root.querySelector('#progress-bar')!;
    this.progressLabel = this.root.querySelector('#progress-label')!;
    this.enterBtn = this.root.querySelector('#enter-btn')!;
    this.hudWrap = this.root.querySelector('#hud-wrap')!;
    this.statusText = this.root.querySelector('#status-text')!;
    this.compassEl = this.root.querySelector('#compass')!;
    this.bannerEl = this.root.querySelector('#banner')!;
    this.bannerTitle = this.root.querySelector('#banner-title')!;
    this.bannerSub = this.root.querySelector('#banner-sub')!;
    this.drawerEl = this.root.querySelector('#drawer')!;
    this.interactBtn = this.root.querySelector('#btn-interact')!;
    this.autoRunBtn = this.root.querySelector('#btn-autorun')!;
    this.photoBtn = this.root.querySelector('#btn-photo')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.timeSlider = this.root.querySelector('#time-slider')!;
    this.timeVal = this.root.querySelector('#time-val')!;
    this.fpsEl = this.root.querySelector('#fps-badge')!;
    this.joystickEl = this.root.querySelector('#joystick')!;
    this.joystickKnob = this.root.querySelector('#joystick-knob')!;
    this.poiListEl = this.root.querySelector('#poi-list')!;
    this.poiCountEl = this.root.querySelector('#poi-count')!;

    // Build compass ticks (cardinals + POI diamonds)
    const cardinals: [string, number][] = [
      ['N', 0],
      ['E', -Math.PI / 2],
      ['S', Math.PI],
      ['O', Math.PI / 2],
    ];
    for (const [label, ang] of cardinals) {
      const el = document.createElement('div');
      el.className = 'compass-mark';
      el.textContent = label;
      this.compassEl.appendChild(el);
      this.compassMarks.push({ el, yawOffset: ang });
    }
    for (const poi of POINTS_OF_INTEREST) {
      if (poi.id === 'spawn_clearing') continue;
      const el = document.createElement('div');
      el.className = 'compass-mark poi';
      el.textContent = '◆';
      this.compassEl.appendChild(el);
      this.compassMarks.push({ el, poi });
    }

    // Build season chips
    const sGrid = this.root.querySelector('#season-chips')!;
    (['spring', 'summer', 'autumn', 'winter'] as SeasonId[]).forEach((s) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.season = s;
      b.textContent = SEASON_LABELS[s];
      b.onclick = () => {
        this.cb.onSeasonSelect(s);
        this.syncDrawerUi();
      };
      sGrid.appendChild(b);
    });

    // Build weather chips
    const wGrid = this.root.querySelector('#weather-chips')!;
    (['clear', 'breeze', 'fog', 'rain'] as WeatherId[]).forEach((w) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.weather = w;
      b.textContent = WEATHER_LABELS[w];
      b.onclick = () => {
        this.cb.onWeatherSelect(w);
        this.syncDrawerUi();
      };
      wGrid.appendChild(b);
    });

    // Build quality chips
    const qGrid = this.root.querySelector('#quality-chips')!;
    (['eco', 'balanced', 'ultra'] as QualityId[]).forEach((q) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.quality = q;
      b.textContent = QUALITY_PRESETS[q].label;
      b.onclick = () => {
        this.cb.onQualityChange(q);
        this.syncDrawerUi();
      };
      qGrid.appendChild(b);
    });

    // Button listeners
    this.enterBtn.onclick = () => {
      this.loadingEl.classList.add('hidden');
      this.cb.onEnter();
    };
    this.root.querySelector('#btn-menu')!.addEventListener('click', () => {
      this.drawerEl.classList.toggle('open');
      this.renderPoiList();
    });
    this.photoBtn.onclick = () => {
      this.cb.onTogglePhoto();
      this.hudWrap.classList.toggle('photo-mode', this.state.photoMode);
      this.photoBtn.classList.toggle('active', this.state.photoMode);
    };
    this.muteBtn.onclick = () => {
      this.cb.onToggleMute();
      this.muteBtn.textContent = this.state.muted ? '🔇' : '🔊';
    };
    this.root.querySelector('#btn-jump')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.player.requestJump();
    });
    this.autoRunBtn.onclick = () => {
      this.player.autoRun = !this.player.autoRun;
      this.autoRunBtn.classList.toggle('active', this.player.autoRun);
    };
    this.interactBtn.onclick = () => this.cb.onInteract();

    this.timeSlider.addEventListener('input', () => {
      this.cb.onTimeChange(parseFloat(this.timeSlider.value));
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-auto-time')!.addEventListener('click', () => {
      this.cb.onToggleAutoTime();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-golden')!.addEventListener('click', () => {
      this.cb.onTimeChange(17.7);
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-auto-season')!.addEventListener('click', () => {
      this.cb.onToggleAutoSeason();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-fps')!.addEventListener('click', () => {
      this.state.showFps = !this.state.showFps;
      this.fpsEl.style.display = this.state.showFps ? 'block' : 'none';
      this.syncDrawerUi();
    });
  }

  private bindTouchAndMouse(): void {
    const left = this.root.querySelector('#touch-left') as HTMLElement;
    const right = this.root.querySelector('#touch-right') as HTMLElement;
    const maxR = 46;

    // Floating virtual joystick on left side
    left.addEventListener('touchstart', (e) => {
      if (this.joyTouchId !== null) return;
      const t = e.changedTouches[0];
      this.joyTouchId = t.identifier;
      this.joyOrigin = { x: t.clientX, y: t.clientY };
      this.joystickEl.style.left = `${t.clientX}px`;
      this.joystickEl.style.top = `${t.clientY}px`;
      this.joystickEl.classList.add('active');
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    }, { passive: true });

    left.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.joyTouchId) continue;
        const dx = t.clientX - this.joyOrigin.x;
        const dy = t.clientY - this.joyOrigin.y;
        const dist = Math.hypot(dx, dy);
        const cl = Math.min(dist, maxR);
        const nx = dist > 0.1 ? (dx / dist) * cl : 0;
        const ny = dist > 0.1 ? (dy / dist) * cl : 0;
        this.joystickKnob.style.transform = `translate(calc(-50% + ${nx}px), calc(-50% + ${ny}px))`;
        this.player.moveInput.set(nx / maxR, -ny / maxR);
        if (Math.hypot(nx, ny) > 8 && this.player.autoRun) {
          this.player.autoRun = false;
          this.autoRunBtn.classList.remove('active');
        }
      }
    }, { passive: true });

    const endJoy = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          this.joystickEl.classList.remove('active');
          this.player.moveInput.set(0, 0);
        }
      }
    };
    left.addEventListener('touchend', endJoy);
    left.addEventListener('touchcancel', endJoy);

    // Right side: camera orbit + 2-finger pinch zoom
    right.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const a = e.touches[0];
        const b = e.touches[1];
        this.pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        this.camTouchId = null;
      } else if (e.touches.length === 1 && this.camTouchId === null) {
        const t = e.changedTouches[0];
        this.camTouchId = t.identifier;
        this.camLast = { x: t.clientX, y: t.clientY };
      }
    }, { passive: true });

    right.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && this.pinchDist !== null) {
        const a = e.touches[0];
        const b = e.touches[1];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const delta = this.pinchDist - d;
        this.pinchDist = d;
        this.player.camDist = clamp(this.player.camDist + delta * 0.03, 4.5, 22);
        return;
      }
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.camTouchId) continue;
        const dx = t.clientX - this.camLast.x;
        const dy = t.clientY - this.camLast.y;
        this.camLast = { x: t.clientX, y: t.clientY };
        this.player.camYaw -= dx * 0.0065;
        this.player.camPitch = clamp(this.player.camPitch + dy * 0.0048, -0.18, 1.05);
      }
    }, { passive: true });

    const endCam = (e: TouchEvent) => {
      if (e.touches.length < 2) this.pinchDist = null;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.camTouchId) this.camTouchId = null;
      }
    };
    right.addEventListener('touchend', endCam);
    right.addEventListener('touchcancel', endCam);

    // Desktop mouse drag fallback on right/left zones
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.drawer, button, input')) return;
      this.mouseDrag = true;
      this.camLast = { x: e.clientX, y: e.clientY };
    };
    const onMove = (e: MouseEvent) => {
      if (!this.mouseDrag) return;
      const dx = e.clientX - this.camLast.x;
      const dy = e.clientY - this.camLast.y;
      this.camLast = { x: e.clientX, y: e.clientY };
      this.player.camYaw -= dx * 0.0055;
      this.player.camPitch = clamp(this.player.camPitch + dy * 0.0042, -0.18, 1.05);
    };
    const onUp = () => {
      this.mouseDrag = false;
    };
    left.addEventListener('mousedown', onDown);
    right.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('wheel', (e) => {
      this.player.camDist = clamp(this.player.camDist + e.deltaY * 0.01, 4.5, 22);
    }, { passive: true });
  }

  public setProgress(pct: number, label: string): void {
    this.progressBar.style.width = `${pct}%`;
    this.progressLabel.textContent = label;
    if (pct >= 100) {
      this.enterBtn.style.display = 'inline-block';
    }
  }

  public showDiscovery(poi: PointOfInterest): void {
    this.bannerTitle.textContent = poi.name;
    this.bannerSub.textContent = poi.subtitle;
    this.bannerEl.classList.add('show');
    this.bannerTimer = 4.2;
    this.renderPoiList();
  }

  public syncDrawerUi(): void {
    const h = Math.floor(this.state.timeOfDay) % 24;
    const m = Math.floor((this.state.timeOfDay % 1) * 60);
    const fmt = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    this.timeVal.textContent = fmt;
    this.timeSlider.value = String(this.state.timeOfDay.toFixed(1));
    this.root.querySelector('#chip-auto-time')?.classList.toggle('active', this.state.autoTime);
    this.root.querySelector('#chip-auto-season')?.classList.toggle('active', this.state.autoSeason);
    this.root.querySelector('#chip-fps')?.classList.toggle('active', this.state.showFps);

    this.root.querySelectorAll('[data-season]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.season === this.state.season);
    });
    this.root.querySelectorAll('[data-weather]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.weather === this.state.weather);
    });
    this.root.querySelectorAll('[data-quality]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.quality === this.state.quality);
    });
    this.renderPoiList();
  }

  private renderPoiList(): void {
    this.poiCountEl.textContent = `${this.exploration.discovered.size} / ${POINTS_OF_INTEREST.length}`;
    this.poiListEl.innerHTML = '';
    for (const poi of POINTS_OF_INTEREST) {
      const found = this.exploration.discovered.has(poi.id);
      const row = document.createElement('div');
      row.className = 'poi-item';
      row.innerHTML = `
        <div>
          <strong>${found ? '✓' : '◆'} ${poi.name}</strong>
          <small>${found ? poi.subtitle : 'À découvrir dans la vallée'}</small>
        </div>
        <button class="poi-tp">Y aller</button>
      `;
      row.querySelector('.poi-tp')!.addEventListener('click', () => {
        this.cb.onTeleport(poi);
        this.drawerEl.classList.remove('open');
      });
      this.poiListEl.appendChild(row);
    }
  }

  public update(dt: number, fps: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.remove('show');
    }

    const h = Math.floor(this.state.timeOfDay) % 24;
    const m = Math.floor((this.state.timeOfDay % 1) * 60);
    const fmt = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    this.statusText.textContent = `${fmt} · ${SEASON_LABELS[this.state.season].replace(/^.\S*\s/, '')}`;

    if (this.state.showFps) this.fpsEl.textContent = `${Math.round(fps)} FPS`;

    // Contextual interact button near POI
    if (this.exploration.activePoi) {
      this.interactBtn.style.display = 'flex';
      this.interactBtn.textContent = `✨ ${this.exploration.activePoi.name}`;
    } else {
      this.interactBtn.style.display = 'none';
    }

    // Compass bearings relative to player camera forward
    const camFwdAng = this.player.camYaw;
    for (const cm of this.compassMarks) {
      let targetAng = cm.yawOffset ?? 0;
      if (cm.poi) {
        const dx = cm.poi.x - this.player.position.x;
        const dz = cm.poi.z - this.player.position.z;
        targetAng = Math.atan2(-dx, -dz);
        cm.el.classList.toggle('found', this.exploration.discovered.has(cm.poi.id));
      }
      let diff = targetAng - camFwdAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      // Show markers inside ~150 degree field
      const pct = 50 - (diff / (Math.PI * 0.85)) * 50;
      cm.el.style.left = `${pct}%`;
      cm.el.style.opacity = pct > 4 && pct < 96 ? '1' : '0';
    }
  }
}
