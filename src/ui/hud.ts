import { ACTIVE_WORLD_ID, IS_NAMAQUALAND, POINTS_OF_INTEREST } from '../world/terrainMath';
import {
  CAMERA_PRESETS,
  QUALITY_PRESETS,
  TEAM_COLORS,
  type CameraPresetId,
  type PointOfInterest,
  type QualityId,
  type SeasonId,
  type SpeciesEntry,
  type WeatherId,
  type WorldState,
} from '../core/types';
import { clamp } from '../core/noise';
import { iconSvg } from '../core/icons';
import { RESOURCES, type ResourceId } from '../core/craftingData';
import type { PlayerController } from '../player/playerController';
import { SPECIES_CATALOG, type ExplorationSystem } from '../gameplay/exploration';
import { formatSaveDate, type SaveSlotSummary } from '../gameplay/saveManager';

export type ContextActionKind =
  | 'harvest'
  | 'attack'
  | 'crate'
  | 'fish'
  | 'bite'
  | 'upgrade'
  | 'boat'
  | 'disembark'
  | 'bench'
  | 'table'
  | 'workshop'
  | 'diplomacy';

export interface HudCallbacks {
  onEnter: (enemyTribeCount: number) => void;
  onNewGame: (enemyTribeCount: number) => void;
  onTeamColorChange?: (hex: string) => void;
  onLoadSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onReturnToMenu: () => void;
  onSaveAndQuit: () => void;
  onOpenMii: () => void;
  onOpenMp: () => void;
  onOpenDiplomacy?: () => void;
  onClearWaypoint?: () => void;
  onToggleBlocks: () => void;
  onQualityChange: (q: QualityId) => void;
  onSeasonSelect: (s: SeasonId) => void;
  onWeatherSelect?: (w: WeatherId) => void;
  onTimeChange: (h: number) => void;
  onToggleAutoTime: () => void;
  onToggleAutoSeason: () => void;
  onCameraPresetSelect: (p: CameraPresetId) => void;
  onToggleDof: () => void;
  onToggleAo: () => void;
  onToggleGodRays: () => void;
  onTouchSettingsChange: () => void;
  onCamInput: () => void;
  onToggleMute: () => void;
  onTogglePhoto?: () => void;
  onInteract: () => void;
  onHarvest: () => void;
  onAttackClick?: () => void;
  onToggleCraft: () => void;
  onToggleMap: () => void;
  onCycleTool: () => void;
  onQuickEat: () => void;
  onRestartNewGame: (enemyTribeCount: number) => void;
  onTeleport: (poi: PointOfInterest) => void;
}

const SEASON_LABELS: Record<SeasonId, string> = {
  spring: '🌸 Printemps',
  summer: '☀️ Été',
  autumn: '🍂 Automne',
  winter: '❄️ Hiver',
};

const CAMERA_ORDER: CameraPresetId[] = ['close', 'balanced', 'far', 'cinematic', 'first_person'];

export class GameHUD {
  private root: HTMLElement;
  private loadingEl!: HTMLElement;
  private loadingPanelEl!: HTMLElement;
  private startMenuEl!: HTMLElement;
  private controlsModalEl!: HTMLElement;
  private progressBar!: HTMLElement;
  private progressLabel!: HTMLElement;
  private enterBtn!: HTMLButtonElement;
  private newGameBtn!: HTMLButtonElement;
  private continueSubEl!: HTMLElement;
  private menuMuteBtn!: HTMLButtonElement;
  private slotsWrapEl!: HTMLElement;
  private slotsListEl!: HTMLElement;
  private mpHudDotEl!: HTMLElement;
  private blocksBtnEl!: HTMLButtonElement;
  private heroPortraitImg!: HTMLImageElement;
  private hasSave = false;
  private hudWrap!: HTMLElement;
  private statusText!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private hpLabelEl!: HTMLElement;
  private tribeBadgeEl!: HTMLElement;
  private compassEl!: HTMLElement;
  private bannerEl!: HTMLElement;
  private bannerKicker!: HTMLElement;
  private bannerTitle!: HTMLElement;
  private bannerSub!: HTMLElement;
  private drawerEl!: HTMLElement;
  private interactBtn!: HTMLButtonElement;
  private harvestBtn!: HTMLButtonElement;
  private attackBtn!: HTMLButtonElement;
  private waypointEl!: HTMLElement;
  private wpArrowSvg!: HTMLElement;
  private wpDistEl!: HTMLElement;
  private lastAttackIconKey = '';
  private autoRunBtn!: HTMLButtonElement;
  private camPresetBtn!: HTMLButtonElement;
  private zoomSlider!: HTMLInputElement;
  private zoomVal!: HTMLElement;
  private sensSlider!: HTMLInputElement;
  private sensVal!: HTMLElement;
  private timeSlider!: HTMLInputElement;
  private timeVal!: HTMLElement;
  private fpsEl!: HTMLElement;
  private joystickEl!: HTMLElement;
  private joystickKnob!: HTMLElement;
  private joyHintEl!: HTMLElement;
  private poiListEl!: HTMLElement;
  private poiCountEl!: HTMLElement;
  private hotbarToolBtn!: HTMLButtonElement;
  private hotbarShieldEl!: HTMLElement;
  private hotbarFoodBtn!: HTMLButtonElement;
  private endOverlayEl!: HTMLElement;
  private journalTab: 'pois' | 'species' = 'pois';
  private selectedEnemyCount = 1;
  private selectedTimePreset: 'dawn' | 'morning' | 'golden' | 'night' = 'morning';

  private bannerTimer = 0;
  private joyTouchId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private camTouchId: number | null = null;
  private camLast = { x: 0, y: 0 };
  private camTapStart = { x: 0, y: 0, t: 0 };
  private lastTapTime = 0;
  private pinchDist: number | null = null;
  private mouseDrag = false;
  private lastInteractPoiId: string | null = null;
  private lastHarvestKey: string | null = null;
  private lastHotbarKey = '';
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

  public getSelectedEnemyCount(): number {
    return this.selectedEnemyCount;
  }

  public setSelectedEnemyCount(count: number): void {
    this.selectedEnemyCount = Math.max(0, Math.min(3, Math.floor(count)));
    this.root.querySelectorAll('[data-ai-count]').forEach((el) => {
      el.classList.toggle('active', Number((el as HTMLElement).dataset.aiCount) === this.selectedEnemyCount);
    });
  }

  private haptic(pattern: number | number[] = 10): void {
    if (!this.state.hapticsEnabled) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Ignore unsupported browsers
    }
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="loading-screen" id="loading-screen">
        <!-- Phase 1: Loading bar (fades out once 100% loaded) -->
        <div class="brand-card loading-panel" id="loading-panel">
          <img class="brand-icon" src="./icons/outa_portrait.png" alt="Le Voyage d'Outa" />
          <h1 class="brand-title">${IS_NAMAQUALAND ? 'Le Voyage d’Outa — Namaqualand' : "Le Voyage d'Outa"}</h1>
          <p class="brand-sub">${
            IS_NAMAQUALAND
              ? 'Session séparée · Plateau granitique · Fleurs de printemps · Drive Assets'
              : 'Monde 1,6 km² · Désert, Plages, Îles, Neige · 29 lieux'
          }</p>
          <div class="progress-wrap"><div class="progress-bar" id="progress-bar"></div></div>
          <div class="progress-label" id="progress-label">${
            IS_NAMAQUALAND ? 'Préparation de Namaqualand…' : 'Préparation du monde…'
          }</div>
        </div>

        <!-- Phase 2: Atmospheric live-3D Start Menu -->
        <div class="start-menu" id="start-menu">
          <div class="start-hero">
            <img class="start-emblem" src="./icons/outa_portrait.png" alt="Outa" />
            <div class="start-titles">
              <div class="start-kicker">${
                IS_NAMAQUALAND
                  ? 'Session séparée · Koppies · Kokerbooms · Oasis'
                  : 'Aventure · Nature · Artisanat · Tribus'
              }</div>
              <h1 class="start-title">${IS_NAMAQUALAND ? 'Namaqualand' : 'Le Voyage d’Outa'}</h1>
              <div class="start-meta">${
                IS_NAMAQUALAND
                  ? 'Plateau granitique (Drive Blender + CC0) · 8 lieux · Fleurs de printemps'
                  : '1,6 km² · 4 biomes · 29 lieux · 110 modèles 3D (Blender + CC0)'
              }</div>
            </div>
          </div>

          <div class="start-panel">
            <div class="world-switch-row" role="tablist" aria-label="Choisir le monde">
              <span class="world-switch-label">Session</span>
              <button type="button" class="world-pill-btn${ACTIVE_WORLD_ID === 'outa' ? ' active' : ''}" data-world-switch="outa">
                🌲 Île d’Outa
              </button>
              <button type="button" class="world-pill-btn namaqualand${ACTIVE_WORLD_ID === 'namaqualand' ? ' active' : ''}" data-world-switch="namaqualand">
                🏜️ Namaqualand
              </button>
            </div>
            <div class="start-cta-row">
              <button type="button" class="start-btn primary" id="enter-btn">
                <span>▶ Continuer</span>
                <small id="continue-sub"></small>
              </button>
              <button type="button" class="start-btn secondary" id="new-game-btn">
                <span>✦ Nouvelle partie</span>
              </button>
            </div>

            <div class="start-grid">
              <div class="start-group">
                <div class="start-label">Adversaires IA</div>
                <div class="start-chips">
                  <button type="button" class="ai-chip" data-ai-count="0">Libre</button>
                  <button type="button" class="ai-chip active" data-ai-count="1">1 tribu</button>
                  <button type="button" class="ai-chip" data-ai-count="2">2</button>
                  <button type="button" class="ai-chip" data-ai-count="3">3</button>
                </div>
              </div>
              <div class="start-group">
                <div class="start-label">Saison de départ</div>
                <div class="start-chips">
                  <button type="button" class="ai-chip active" data-start-season="spring">🌸</button>
                  <button type="button" class="ai-chip" data-start-season="summer">☀️</button>
                  <button type="button" class="ai-chip" data-start-season="autumn">🍂</button>
                  <button type="button" class="ai-chip" data-start-season="winter">❄️</button>
                </div>
              </div>
              <div class="start-group">
                <div class="start-label">Ciel & Moment</div>
                <div class="start-chips">
                  <button type="button" class="ai-chip" data-start-time="dawn">Aube</button>
                  <button type="button" class="ai-chip active" data-start-time="morning">Matin</button>
                  <button type="button" class="ai-chip" data-start-time="golden">Or</button>
                  <button type="button" class="ai-chip" data-start-time="night">Nuit</button>
                </div>
              </div>
              <div class="start-group">
                <div class="start-label">Qualité graphique</div>
                <div class="start-chips quality-four">
                  <button type="button" class="ai-chip" data-start-quality="eco_plus">Éco +</button>
                  <button type="button" class="ai-chip" data-start-quality="eco">Éco</button>
                  <button type="button" class="ai-chip" data-start-quality="balanced">Moyenne</button>
                  <button type="button" class="ai-chip" data-start-quality="ultra">Élevée</button>
                </div>
              </div>
              <div class="start-group start-color-group">
                <div class="start-label">Couleur de l’équipe</div>
                <div class="team-swatches" id="team-swatches">
                  ${TEAM_COLORS.map(
                    (tc) =>
                      `<button type="button" class="team-swatch${this.state.teamColor === tc.hex ? ' active' : ''}" data-team-color="${tc.hex}" title="${tc.name}" aria-label="${tc.name}" style="--sw:${tc.hex}"></button>`
                  ).join('')}
                </div>
              </div>
            </div>

            <div class="slots-wrap" id="start-slots-wrap" style="display:none">
              <div class="start-label" style="margin-bottom:4px">Mes Parties en cours</div>
              <div class="slots-list" id="start-slots-list"></div>
            </div>

            <div class="start-footer">
              <button type="button" class="start-util-btn mii-accent" id="menu-btn-mii">👤 Créer mon Mii</button>
              <button type="button" class="start-util-btn mp-accent" id="menu-btn-mp">🌐 Multijoueur</button>
              <button type="button" class="start-util-btn" id="menu-btn-mute">🔊 Son actif</button>
              <button type="button" class="start-util-btn" id="menu-btn-controls">? Commandes</button>
            </div>
          </div>
        </div>

        <div class="controls-modal" id="controls-modal">
          <div class="controls-card">
            <h3>Commandes — PC & Mobile</h3>
            <div class="controls-cols">
              <div>
                <strong>Clavier & Souris</strong>
                <ul>
                  <li><b>ZQSD / Flèches</b> : marcher (Shift : courir)</li>
                  <li><b>E / F</b> : récolter, attaquer, pêcher, poser bloc</li>
                  <li><b>V</b> : Mode Blocs (construction type Minecraft)</li>
                  <li><b>B</b> : inventaire, outils, métiers & constructions</li>
                  <li><b>M</b> : agrandir la carte tactique</li>
                  <li><b>T / H / C</b> : outil / manger / caméra</li>
                  <li><b>Molette</b> : zoom caméra libre</li>
                </ul>
              </div>
              <div>
                <strong>Téléphone & Tablette</strong>
                <ul>
                  <li><b>Pouce gauche</b> : joystick adaptatif (course &gt; 72 %)</li>
                  <li><b>Pouce droit</b> : orienter la caméra · double-tap recentre</li>
                  <li><b>Pincement 2 doigts</b> : zoom fluide</li>
                  <li><b>Bouton Blocs</b> : empiler remparts, verre, torches</li>
                </ul>
              </div>
            </div>
            <button type="button" class="start-btn primary" id="controls-close" style="margin-top:12px;width:100%">Compris</button>
          </div>
        </div>
      </div>

      <div id="hud-wrap" class="menu-open" data-handed="${this.state.leftHanded ? 'left' : 'right'}">
        <div class="touch-left" id="touch-left"></div>
        <div class="touch-right" id="touch-right"></div>
        <div class="joy-hint" id="joy-hint" aria-hidden="true"><span></span></div>
        <div class="joystick" id="joystick"><div class="joystick-knob" id="joystick-knob"></div></div>

        <div class="top-hud">
          <div class="top-left-stack">
            <div class="hero-hud-card">
              <div class="hero-portrait-wrap" title="Outa" id="hero-portrait-wrap">
                <img src="./icons/outa_portrait.png" alt="Outa" class="hero-portrait-img" id="hero-portrait-img" />
              </div>
              <div class="hero-bars-col">
                <div class="wood-bar hp-wood-bar" id="hp-pill" title="Points de vie">
                  <div class="hp-bar-fill" id="hp-bar-fill"></div>
                  <svg class="vine-overlay" viewBox="0 0 180 28" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M-2 19 C32 4, 62 24, 98 11 C130 0, 152 22, 182 9" fill="none" stroke="#3c7a2f" stroke-width="3.2" stroke-linecap="round"/>
                    <path d="M52 13 C55 4, 67 6, 62 15 Z" fill="#5da63f" stroke="#2c5c22" stroke-width="1"/>
                    <path d="M116 9 C120 0, 132 3, 127 12 Z" fill="#68b845" stroke="#2c5c22" stroke-width="1"/>
                    <path d="M84 18 C80 26, 92 26, 90 16 Z" fill="#4f9637" stroke="#2c5c22" stroke-width="1"/>
                  </svg>
                  <span class="bar-txt" id="hp-label">100/100 · Nv.1</span>
                </div>
                <div class="wood-bar xp-wood-bar" title="Expérience">
                  <div class="xp-bar-fill" id="xp-bar-fill" style="width:28%"></div>
                </div>
                <div class="hero-sub-row">
                  <div class="wood-weapon-badge" id="hero-weapon-badge">${iconSvg('tool_spear', 22)}</div>
                  <div class="crystal-counter" id="crystal-counter">
                    ${iconSvg('crystal', 20)}
                    <span id="crystal-label">0 / 100</span>
                  </div>
                  <div class="pill tribe-pill wood-mini-pill" id="tribe-badge" style="display:none"></div>
                  <div class="pill status-pill wood-mini-pill" id="status-text">09:36 · Printemps</div>
                </div>
              </div>
            </div>
            <div class="cam-bar" id="cam-bar">
              <button class="cam-pill-btn wood-chip" id="btn-cam-cycle" title="Changer la caméra (C)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                <span id="cam-short-label">Normal</span>
              </button>
              <button class="cam-zoom-btn wood-chip" id="btn-zoom-in" title="Zoomer (+)" aria-label="Zoomer">+</button>
              <button class="cam-zoom-btn wood-chip" id="btn-zoom-out" title="Dézoomer (-)" aria-label="Dézoomer">−</button>
              <button class="cam-pill-btn wood-chip" id="btn-quality-quick" title="Basculer Qualité Élevée (GTAO) / Moyenne">
                <span id="quality-quick-label">Élevée</span>
              </button>
            </div>
          </div>

          <div class="compass" id="compass"><div class="compass-center"></div></div>

          <div class="top-actions wood-actions">
            <button class="icon-btn wood-icon-btn" id="btn-craft" title="Inventaire, Outils & Atelier (B)" aria-label="Inventaire et Atelier">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
            </button>
            <button class="icon-btn wood-icon-btn" id="btn-blocks" title="Mode Blocs Minecraft (V)" aria-label="Mode Blocs">
              ${iconSvg('blocks', 24)}
            </button>
            <button class="icon-btn wood-icon-btn" id="btn-mii" title="Personnaliser Outa / Mii" aria-label="Atelier Mii">
              ${iconSvg('mii', 24)}
            </button>
            <button class="icon-btn wood-icon-btn mp-btn-wrap" id="btn-mp" title="Multijoueur — Code d’invitation" aria-label="Multijoueur">
              ${iconSvg('mp', 24)}
              <span class="mp-hud-dot" id="mp-hud-dot"></span>
            </button>
            <button class="icon-btn wood-icon-btn" id="btn-map" title="Carte tactique (M)" aria-label="Carte tactique">
              ${iconSvg('map', 24)}
            </button>
            <button class="icon-btn wood-icon-btn" id="btn-menu" title="Monde et Carnet" aria-label="Monde et Carnet">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.4 1.08H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
          </div>
        </div>

        <!-- Floating Waypoint Directional Arrow -->
        <div class="waypoint-arrow" id="waypoint-arrow" style="display:none">
          <div class="wp-arrow-svg" id="wp-arrow-svg">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="#ffcf40" stroke="#241508" stroke-width="1.8" stroke-linejoin="round"><polygon points="12 2 20 20 12 15.5 4 20 12 2"/></svg>
          </div>
          <span class="wp-dist" id="wp-dist">0 m</span>
          <button type="button" class="wp-clear" id="wp-clear" aria-label="Effacer le repère">✕</button>
        </div>

        <div class="banner" id="banner">
          <div class="banner-kicker" id="banner-kicker">Lieu découvert</div>
          <div class="banner-title" id="banner-title"></div>
          <div class="banner-sub" id="banner-sub"></div>
        </div>

        <!-- Bottom-Center Tool & Quick-Eat Hotbar -->
        <div class="hotbar" id="hotbar">
          <button type="button" class="hotbar-slot" id="hotbar-tool" title="Changer d'outil (T)">
            ${iconSvg('tool_spear', 34)}
          </button>
          <div class="hotbar-slot shield" id="hotbar-shield" style="display:none" title="Bouclier actif (-45 % dégâts)">
            ${iconSvg('tool_shield', 28)}
          </div>
          <button type="button" class="hotbar-slot food" id="hotbar-food" title="Manger pour se soigner (H)">
            ${iconSvg('berry', 32)}
          </button>
        </div>

        <div class="action-pad">
          <button class="pad-btn harvest" id="btn-harvest" style="display:none">Récolter</button>
          <button class="pad-btn interact" id="btn-interact" style="display:none">Observer</button>
          <div class="action-row">
            <button class="pad-btn small" id="btn-recenter" title="Recentrer caméra (double-tap)" aria-label="Recentrer caméra">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>
            </button>
            <button class="pad-btn small" id="btn-autorun" title="Course auto" aria-label="Course auto"><span class="glyph">▶</span></button>
            <button class="pad-btn attack-always" id="btn-attack" title="Attaquer / Utiliser l'arme équipée" aria-label="Attaquer">
              <span class="atk-ico">${iconSvg('tool_spear', 34)}</span>
            </button>
            <button class="pad-btn" id="btn-jump" aria-label="Saut"><span class="glyph">↑</span><span>Saut</span></button>
          </div>
        </div>

        <div class="drawer" id="drawer">
          <div class="drawer-section">
            <div class="drawer-title">
              <span>Commandes tactiles</span>
              <span id="sens-val">${this.state.touchSensitivity.toFixed(1)}×</span>
            </div>
            <div class="slider-row">
              <span class="slider-lbl">Sensibilité</span>
              <input type="range" id="sens-slider" min="0.5" max="2.0" step="0.1" value="${this.state.touchSensitivity}" />
            </div>
            <div class="chip-grid" style="margin-top:8px">
              <button class="chip" id="chip-autofollow">Suivi auto</button>
              <button class="chip" id="chip-inverty">Inverser Y</button>
              <button class="chip" id="chip-haptics">Vibrations</button>
              <button class="chip" id="chip-lefthanded">Mode Gaucher</button>
            </div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title">
              <span>Caméra & Flou</span>
              <span id="zoom-val">9.2 m</span>
            </div>
            <div class="chip-grid three" id="camera-chips"></div>
            <div class="slider-row" style="margin-top:8px">
              <span class="slider-lbl">Zoom</span>
              <input type="range" id="zoom-slider" min="1.8" max="34" step="0.2" value="9.2" />
            </div>
            <div style="margin-top:8px">
              <button class="chip" id="chip-dof" style="width:100%">Flou de distance</button>
            </div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title">
              <span>Cycle Jour (15m) / Nuit (3m)</span>
              <span id="time-val">09:36</span>
            </div>
            <div class="slider-row">
              <input type="range" id="time-slider" min="0" max="24" step="0.1" value="9.6" />
            </div>
            <div class="chip-grid" style="margin-top:8px">
              <button class="chip" id="chip-auto-time">Cycle auto</button>
              <button class="chip" id="chip-golden">Crépuscule</button>
            </div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title">
              <span>Saison</span>
              <button class="chip" id="chip-auto-season" style="padding:4px 10px;font-size:0.68rem">Auto</button>
            </div>
            <div class="chip-grid" id="season-chips"></div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title"><span>Qualité & Rendu</span></div>
            <div class="chip-grid four" id="quality-chips"></div>
            <div class="inv-hint" style="margin:6px 0 0">Éco + : optimisé tablettes premiers prix (sans ombres, ni post-traitement, ni Shell Fur).</div>
            <div class="chip-grid" style="margin-top:8px">
              <button class="chip" id="chip-ao">Ombres AO (GTAO)</button>
              <button class="chip" id="chip-godrays">Rayons solaires</button>
              <button class="chip" id="chip-autores">Résolution auto</button>
              <button class="chip" id="chip-fps">Afficher FPS</button>
            </div>
          </div>

          <div class="drawer-section">
            <div class="drawer-title">
              <span>Carnet d'Outa</span>
              <span id="poi-count">1 / ${POINTS_OF_INTEREST.length}</span>
            </div>
            <div class="chip-grid" style="margin-bottom:8px">
              <button class="chip active" id="tab-pois">Lieux (${POINTS_OF_INTEREST.length})</button>
              <button class="chip" id="tab-species">Herbier (${SPECIES_CATALOG.length})</button>
            </div>
            <div class="poi-list" id="poi-list"></div>
          </div>

          <div class="drawer-section drawer-quit-row">
            <button type="button" class="start-btn primary" id="btn-save-quit" style="min-height:44px;font-size:0.86rem;flex:1.4">
              💾 Sauvegarder et quitter
            </button>
            <button type="button" class="chip" id="btn-return-menu" style="min-height:44px;font-weight:700;padding:0 12px">⌂ Menu</button>
          </div>
        </div>

        <div class="harvest-progress-wrap" id="harvest-progress-wrap" style="display:none">
          <div class="hp-prog-label" id="harvest-progress-label">Récolte…</div>
          <div class="hp-prog-track"><div class="hp-prog-fill" id="harvest-progress-fill"></div></div>
        </div>
        <div class="end-overlay" id="end-overlay"></div>
        <div class="rotate-hint">↻ Tournez votre téléphone en paysage pour un confort optimal</div>
        <div class="hint-desktop">ZQSD : marcher · E : action/poser · V : blocs · B : sac · T : outil · H : manger · M : carte · C : caméra</div>
        <div class="fps-badge" id="fps-badge" style="display:none">-- FPS</div>
      </div>
    `;

    this.loadingEl = this.root.querySelector('#loading-screen')!;
    this.loadingPanelEl = this.root.querySelector('#loading-panel')!;
    this.startMenuEl = this.root.querySelector('#start-menu')!;
    this.controlsModalEl = this.root.querySelector('#controls-modal')!;
    this.progressBar = this.root.querySelector('#progress-bar')!;
    this.progressLabel = this.root.querySelector('#progress-label')!;
    this.enterBtn = this.root.querySelector('#enter-btn')!;
    this.newGameBtn = this.root.querySelector('#new-game-btn')!;
    this.continueSubEl = this.root.querySelector('#continue-sub')!;
    this.menuMuteBtn = this.root.querySelector('#menu-btn-mute')!;
    this.slotsWrapEl = this.root.querySelector('#start-slots-wrap')!;
    this.slotsListEl = this.root.querySelector('#start-slots-list')!;
    this.mpHudDotEl = this.root.querySelector('#mp-hud-dot')!;
    this.blocksBtnEl = this.root.querySelector('#btn-blocks')!;
    this.heroPortraitImg = this.root.querySelector('#hero-portrait-img')!;
    this.hudWrap = this.root.querySelector('#hud-wrap')!;
    this.statusText = this.root.querySelector('#status-text')!;
    this.hpFillEl = this.root.querySelector('#hp-bar-fill')!;
    this.hpLabelEl = this.root.querySelector('#hp-label')!;
    this.tribeBadgeEl = this.root.querySelector('#tribe-badge')!;
    this.compassEl = this.root.querySelector('#compass')!;
    this.bannerEl = this.root.querySelector('#banner')!;
    this.bannerKicker = this.root.querySelector('#banner-kicker')!;
    this.bannerTitle = this.root.querySelector('#banner-title')!;
    this.bannerSub = this.root.querySelector('#banner-sub')!;
    this.drawerEl = this.root.querySelector('#drawer')!;
    this.interactBtn = this.root.querySelector('#btn-interact')!;
    this.harvestBtn = this.root.querySelector('#btn-harvest')!;
    this.attackBtn = this.root.querySelector('#btn-attack')!;
    this.waypointEl = this.root.querySelector('#waypoint-arrow')!;
    this.wpArrowSvg = this.root.querySelector('#wp-arrow-svg')!;
    this.wpDistEl = this.root.querySelector('#wp-dist')!;
    this.autoRunBtn = this.root.querySelector('#btn-autorun')!;
    this.camPresetBtn = this.root.querySelector('#btn-cam-cycle')!;
    this.zoomSlider = this.root.querySelector('#zoom-slider')!;
    this.zoomVal = this.root.querySelector('#zoom-val')!;
    this.sensSlider = this.root.querySelector('#sens-slider')!;
    this.sensVal = this.root.querySelector('#sens-val')!;
    this.timeSlider = this.root.querySelector('#time-slider')!;
    this.timeVal = this.root.querySelector('#time-val')!;
    this.fpsEl = this.root.querySelector('#fps-badge')!;
    this.joystickEl = this.root.querySelector('#joystick')!;
    this.joystickKnob = this.root.querySelector('#joystick-knob')!;
    this.joyHintEl = this.root.querySelector('#joy-hint')!;
    this.poiListEl = this.root.querySelector('#poi-list')!;
    this.poiCountEl = this.root.querySelector('#poi-count')!;
    this.hotbarToolBtn = this.root.querySelector('#hotbar-tool')!;
    this.hotbarShieldEl = this.root.querySelector('#hotbar-shield')!;
    this.hotbarFoodBtn = this.root.querySelector('#hotbar-food')!;
    this.endOverlayEl = this.root.querySelector('#end-overlay')!;

    // Start Menu chips: AI opponents, live season, live sky time, quality
    this.root.querySelectorAll('[data-ai-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.haptic(8);
        this.setSelectedEnemyCount(Number((btn as HTMLElement).dataset.aiCount));
      });
    });
    this.root.querySelectorAll('[data-team-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.haptic(8);
        const hex = (btn as HTMLElement).dataset.teamColor!;
        this.state.teamColor = hex;
        this.root.querySelectorAll('[data-team-color]').forEach((b) =>
          b.classList.toggle('active', (b as HTMLElement).dataset.teamColor === hex)
        );
        this.cb.onTeamColorChange?.(hex);
      });
    });
    this.root.querySelectorAll('[data-start-season]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.haptic(8);
        const s = (btn as HTMLElement).dataset.startSeason as SeasonId;
        this.cb.onSeasonSelect(s);
        this.syncStartMenuChips();
        this.syncDrawerUi();
      });
    });
    const TIME_MAP: Record<string, number> = { dawn: 6.3, morning: 9.6, golden: 17.6, night: 22.8 };
    this.root.querySelectorAll('[data-start-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.haptic(8);
        const t = (btn as HTMLElement).dataset.startTime as 'dawn' | 'morning' | 'golden' | 'night';
        this.selectedTimePreset = t;
        this.cb.onTimeChange(TIME_MAP[t] ?? 9.6);
        this.syncStartMenuChips();
        this.syncDrawerUi();
      });
    });
    this.root.querySelectorAll('[data-start-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.haptic(8);
        const q = (btn as HTMLElement).dataset.startQuality as QualityId;
        this.cb.onQualityChange(q);
        this.syncStartMenuChips();
        this.syncDrawerUi();
      });
    });
    this.menuMuteBtn.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onToggleMute();
      this.syncStartMenuChips();
    });
    this.root.querySelector('#menu-btn-controls')!.addEventListener('click', () => {
      this.haptic(8);
      this.controlsModalEl.classList.add('open');
    });
    this.root.querySelector('#controls-close')!.addEventListener('click', () => {
      this.haptic(8);
      this.controlsModalEl.classList.remove('open');
    });
    this.newGameBtn.addEventListener('click', () => {
      this.haptic(14);
      this.hideStartMenu();
      this.cb.onNewGame(this.selectedEnemyCount);
    });
    this.root.querySelectorAll('[data-world-switch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = (btn as HTMLElement).dataset.worldSwitch;
        if (!target || target === ACTIVE_WORLD_ID) return;
        this.haptic(12);
        const url = new URL(location.href);
        url.searchParams.delete('slot');
        if (target === 'namaqualand') url.searchParams.set('world', 'namaqualand');
        else url.searchParams.delete('world');
        location.href = url.toString();
      });
    });
    this.root.querySelector('#menu-btn-mii')!.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onOpenMii();
    });
    this.root.querySelector('#menu-btn-mp')!.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onOpenMp();
    });
    this.root.querySelector('#btn-save-quit')!.addEventListener('click', () => {
      this.haptic(12);
      this.drawerEl.classList.remove('open');
      this.cb.onSaveAndQuit();
    });
    this.root.querySelector('#btn-return-menu')!.addEventListener('click', () => {
      this.haptic(10);
      this.drawerEl.classList.remove('open');
      this.cb.onReturnToMenu();
    });
    this.syncStartMenuChips();

    // Compass ticks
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

    // Camera preset chips
    const cGrid = this.root.querySelector('#camera-chips')!;
    CAMERA_ORDER.forEach((p) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.camera = p;
      b.textContent = CAMERA_PRESETS[p].shortLabel;
      b.onclick = () => {
        this.haptic(8);
        this.cb.onCameraPresetSelect(p);
        this.syncDrawerUi();
      };
      cGrid.appendChild(b);
    });

    // Season chips
    const sGrid = this.root.querySelector('#season-chips')!;
    (['spring', 'summer', 'autumn', 'winter'] as SeasonId[]).forEach((s) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.season = s;
      b.textContent = SEASON_LABELS[s];
      b.onclick = () => {
        this.haptic(8);
        this.cb.onSeasonSelect(s);
        this.syncDrawerUi();
      };
      sGrid.appendChild(b);
    });

    // Quality chips
    const qGrid = this.root.querySelector('#quality-chips')!;
    (['eco_plus', 'eco', 'balanced', 'ultra'] as QualityId[]).forEach((q) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.quality = q;
      b.textContent = QUALITY_PRESETS[q].label;
      b.onclick = () => {
        this.haptic(8);
        this.cb.onQualityChange(q);
        this.syncDrawerUi();
      };
      qGrid.appendChild(b);
    });

    // Buttons (including previously unwired #btn-mii, #btn-blocks, #btn-mp, #tribe-badge & #wp-clear!)
    this.root.querySelector('#btn-craft')!.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onToggleCraft();
    });
    this.root.querySelector('#btn-blocks')?.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onToggleBlocks();
    });
    this.root.querySelector('#btn-mii')?.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onOpenMii();
    });
    this.root.querySelector('#btn-mp')?.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onOpenMp();
    });
    this.root.querySelector('#btn-map')!.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onToggleMap();
    });
    this.root.querySelector('#btn-menu')!.addEventListener('click', () => {
      this.haptic(8);
      document.getElementById('craft-drawer')?.classList.remove('open');
      this.drawerEl.classList.toggle('open');
      this.syncDrawerUi();
    });
    this.tribeBadgeEl.style.cursor = 'pointer';
    this.tribeBadgeEl.title = 'Clans & Troc (paix / guerre / échanges)';
    this.tribeBadgeEl.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onOpenDiplomacy?.();
    });
    this.root.querySelector('#wp-clear')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.haptic(8);
      this.cb.onClearWaypoint?.();
    });
    this.attackBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.haptic(14);
      this.cb.onAttackClick?.();
    });
    this.enterBtn.onclick = () => {
      this.haptic(12);
      this.hideStartMenu();
      this.cb.onEnter(this.selectedEnemyCount);
    };
    this.hotbarToolBtn.addEventListener('click', () => {
      this.haptic(8);
      this.cb.onCycleTool();
    });
    this.hotbarFoodBtn.addEventListener('click', () => {
      this.haptic(10);
      this.cb.onQuickEat();
    });
    this.root.querySelector('#btn-jump')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.haptic(12);
      this.player.requestJump();
    });
    this.root.querySelector('#btn-recenter')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.haptic(8);
      this.player.recenterCamera();
    });
    this.autoRunBtn.onclick = () => {
      this.haptic(10);
      this.player.autoRun = !this.player.autoRun;
      this.autoRunBtn.classList.toggle('active', this.player.autoRun);
    };
    this.interactBtn.onclick = () => {
      this.haptic([12, 30, 16]);
      this.cb.onInteract();
    };
    this.harvestBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.haptic(14);
      this.cb.onHarvest();
    });

    this.camPresetBtn.onclick = () => {
      this.haptic(8);
      const next = this.player.cycleCameraPreset();
      this.cb.onCameraPresetSelect(next);
      this.syncDrawerUi();
    };
    this.root.querySelector('#btn-zoom-in')!.addEventListener('click', () => {
      this.player.zoomBy(-2.6);
      this.syncDrawerUi();
    });
    this.root.querySelector('#btn-zoom-out')!.addEventListener('click', () => {
      this.player.zoomBy(2.6);
      this.syncDrawerUi();
    });
    this.zoomSlider.addEventListener('input', () => {
      this.player.setZoomDist(parseFloat(this.zoomSlider.value));
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-dof')!.addEventListener('click', () => {
      this.cb.onToggleDof();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-ao')!.addEventListener('click', () => {
      this.cb.onToggleAo();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-godrays')!.addEventListener('click', () => {
      this.cb.onToggleGodRays();
      this.syncDrawerUi();
    });
    this.root.querySelector('#btn-quality-quick')!.addEventListener('click', () => {
      this.haptic(8);
      const order: QualityId[] = ['eco_plus', 'eco', 'balanced', 'ultra'];
      const next = order[(order.indexOf(this.state.quality) + 1) % order.length];
      this.cb.onQualityChange(next);
      this.syncDrawerUi();
    });

    this.sensSlider.addEventListener('input', () => {
      this.state.touchSensitivity = parseFloat(this.sensSlider.value);
      this.sensVal.textContent = `${this.state.touchSensitivity.toFixed(1)}×`;
      this.cb.onTouchSettingsChange();
    });
    this.root.querySelector('#chip-autofollow')!.addEventListener('click', () => {
      this.state.autoCameraFollow = !this.state.autoCameraFollow;
      this.player.autoCameraFollow = this.state.autoCameraFollow;
      this.cb.onTouchSettingsChange();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-inverty')!.addEventListener('click', () => {
      this.state.invertY = !this.state.invertY;
      this.cb.onTouchSettingsChange();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-haptics')!.addEventListener('click', () => {
      this.state.hapticsEnabled = !this.state.hapticsEnabled;
      this.haptic(10);
      this.cb.onTouchSettingsChange();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-lefthanded')!.addEventListener('click', () => {
      this.state.leftHanded = !this.state.leftHanded;
      this.hudWrap.dataset.handed = this.state.leftHanded ? 'left' : 'right';
      this.cb.onTouchSettingsChange();
      this.syncDrawerUi();
    });
    this.root.querySelector('#chip-autores')!.addEventListener('click', () => {
      this.state.autoResolution = !this.state.autoResolution;
      this.cb.onTouchSettingsChange();
      this.syncDrawerUi();
    });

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

    const tabPois = this.root.querySelector('#tab-pois')!;
    const tabSpecies = this.root.querySelector('#tab-species')!;
    tabPois.addEventListener('click', () => {
      this.journalTab = 'pois';
      tabPois.classList.add('active');
      tabSpecies.classList.remove('active');
      this.renderJournal();
    });
    tabSpecies.addEventListener('click', () => {
      this.journalTab = 'species';
      tabSpecies.classList.add('active');
      tabPois.classList.remove('active');
      this.renderJournal();
    });
  }

  private getJoystickRadius(): number {
    return window.innerWidth >= 768 ? 58 : 48;
  }

  private bindTouchAndMouse(): void {
    const moveZone = this.root.querySelector('#touch-left') as HTMLElement;
    const camZone = this.root.querySelector('#touch-right') as HTMLElement;

    moveZone.addEventListener('touchstart', (e) => {
      if (this.joyTouchId !== null || e.changedTouches.length === 0) return;
      const t = e.changedTouches[0];
      this.joyTouchId = t.identifier;
      this.joyOrigin = { x: t.clientX, y: t.clientY };
      this.joystickEl.style.left = `${t.clientX}px`;
      this.joystickEl.style.top = `${t.clientY}px`;
      this.joystickEl.classList.add('active');
      this.joystickEl.classList.remove('sprint');
      this.joyHintEl.classList.add('hidden');
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    }, { passive: true });

    moveZone.addEventListener('touchmove', (e) => {
      const maxR = this.getJoystickRadius();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.joyTouchId) continue;
        let dx = t.clientX - this.joyOrigin.x;
        let dy = t.clientY - this.joyOrigin.y;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR * 1.18) {
          const pull = dist - maxR * 1.18;
          this.joyOrigin.x += (dx / dist) * pull;
          this.joyOrigin.y += (dy / dist) * pull;
          this.joystickEl.style.left = `${this.joyOrigin.x}px`;
          this.joystickEl.style.top = `${this.joyOrigin.y}px`;
          dx = t.clientX - this.joyOrigin.x;
          dy = t.clientY - this.joyOrigin.y;
        }
        const clamped = Math.min(Math.hypot(dx, dy), maxR);
        const curDist = Math.hypot(dx, dy);
        const nx = curDist > 0.1 ? (dx / curDist) * clamped : 0;
        const ny = curDist > 0.1 ? (dy / curDist) * clamped : 0;
        this.joystickKnob.style.transform = `translate(calc(-50% + ${nx}px), calc(-50% + ${ny}px))`;
        this.player.moveInput.set(nx / maxR, -ny / maxR);
        this.joystickEl.classList.toggle('sprint', clamped / maxR > 0.72);
        if (clamped > 8 && this.player.autoRun) {
          this.player.autoRun = false;
          this.autoRunBtn.classList.remove('active');
        }
      }
    }, { passive: true });

    const endJoy = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          this.joystickEl.classList.remove('active', 'sprint');
          this.joyHintEl.classList.remove('hidden');
          this.player.moveInput.set(0, 0);
        }
      }
    };
    moveZone.addEventListener('touchend', endJoy);
    moveZone.addEventListener('touchcancel', endJoy);

    camZone.addEventListener('touchstart', (e) => {
      if (e.targetTouches.length === 2) {
        const a = e.targetTouches[0];
        const b = e.targetTouches[1];
        this.pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        this.camTouchId = null;
      } else if (e.targetTouches.length === 1 && this.camTouchId === null) {
        const t = e.targetTouches[0];
        this.camTouchId = t.identifier;
        this.camLast = { x: t.clientX, y: t.clientY };
        this.camTapStart = { x: t.clientX, y: t.clientY, t: performance.now() };
      }
    }, { passive: true });

    camZone.addEventListener('touchmove', (e) => {
      if (e.targetTouches.length === 2 && this.pinchDist !== null) {
        const a = e.targetTouches[0];
        const b = e.targetTouches[1];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const delta = this.pinchDist - d;
        this.pinchDist = d;
        this.player.setZoomDist(this.player.targetCamDist + delta * 0.048);
        return;
      }
      const sens = this.state.touchSensitivity;
      const ySign = this.state.invertY ? -1 : 1;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.camTouchId) continue;
        const dx = t.clientX - this.camLast.x;
        const dy = t.clientY - this.camLast.y;
        this.camLast = { x: t.clientX, y: t.clientY };
        this.player.camYaw -= dx * 0.0062 * sens;
        this.player.camPitch = clamp(this.player.camPitch + dy * 0.0046 * sens * ySign, -0.35, 1.08);
        this.cb.onCamInput();
      }
    }, { passive: true });

    const endCam = (e: TouchEvent) => {
      if (e.targetTouches.length < 2) this.pinchDist = null;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.camTouchId) {
          const dtTap = performance.now() - this.camTapStart.t;
          const moved = Math.hypot(t.clientX - this.camTapStart.x, t.clientY - this.camTapStart.y);
          if (dtTap < 240 && moved < 14) {
            const now = performance.now();
            if (now - this.lastTapTime < 320) {
              this.haptic(8);
              this.player.recenterCamera();
              this.lastTapTime = 0;
            } else {
              this.lastTapTime = now;
            }
          }
          this.camTouchId = null;
        }
      }
    };
    camZone.addEventListener('touchend', endCam);
    camZone.addEventListener('touchcancel', endCam);

    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.drawer, .craft-drawer, .crate-modal, .mii-modal, .mp-modal, .voxel-bar, .end-overlay, .gta-minimap, .hotbar, .placement-bar, .cam-bar, .top-actions, button, input')) return;
      this.mouseDrag = true;
      this.camLast = { x: e.clientX, y: e.clientY };
    };
    const onMove = (e: MouseEvent) => {
      if (!this.mouseDrag) return;
      const dx = e.clientX - this.camLast.x;
      const dy = e.clientY - this.camLast.y;
      this.camLast = { x: e.clientX, y: e.clientY };
      const sens = this.state.touchSensitivity;
      const ySign = this.state.invertY ? -1 : 1;
      this.player.camYaw -= dx * 0.0055 * sens;
      this.player.camPitch = clamp(this.player.camPitch + dy * 0.0042 * sens * ySign, -0.35, 1.08);
      this.cb.onCamInput();
    };
    const onUp = () => {
      this.mouseDrag = false;
    };
    moveZone.addEventListener('mousedown', onDown);
    camZone.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('wheel', (e) => {
      if ((e.target as HTMLElement).closest('.drawer, .craft-drawer, .crate-modal, .mii-modal, .mp-modal, .voxel-bar')) return;
      this.player.zoomBy(e.deltaY * 0.015);
    }, { passive: true });
  }

  public syncStartMenuChips(): void {
    this.root.querySelectorAll('[data-start-season]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.startSeason === this.state.season);
    });
    this.root.querySelectorAll('[data-start-time]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.startTime === this.selectedTimePreset);
    });
    this.root.querySelectorAll('[data-start-quality]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.startQuality === this.state.quality);
    });
    this.menuMuteBtn.textContent = this.state.muted ? '🔇 Son coupé' : '🔊 Son actif';
    this.menuMuteBtn.classList.toggle('muted', this.state.muted);
  }

  public setSaveSummary(summary: { level: number; buildings: number; discovered: number } | null): void {
    this.hasSave = Boolean(summary);
    if (summary) {
      this.enterBtn.querySelector('span')!.textContent = '▶ Continuer';
      this.continueSubEl.textContent = `Nv.${summary.level} · ${summary.buildings} bât. · ${summary.discovered} ${summary.discovered > 1 ? 'lieux' : 'lieu'}`;
      this.newGameBtn.style.display = 'flex';
    } else {
      this.enterBtn.querySelector('span')!.textContent = '▶ Jouer';
      this.continueSubEl.textContent = IS_NAMAQUALAND
        ? 'Explorer le plateau de Namaqualand'
        : 'Explorer la vallée d’Outa';
      this.newGameBtn.style.display = 'none';
    }
  }

  public setSlotsList(slots: SaveSlotSummary[], activeSlotId?: string | null): void {
    if (!slots || slots.length === 0) {
      this.slotsWrapEl.style.display = 'none';
      this.slotsListEl.innerHTML = '';
      return;
    }
    this.slotsWrapEl.style.display = 'block';
    this.slotsListEl.innerHTML = '';
    for (const s of slots) {
      const card = document.createElement('div');
      card.className = `slot-card${s.id === activeSlotId ? ' active' : ''}`;
      const badge = s.heroMode === 'mii' ? 'Mii' : 'Outa';
      const wId = s.worldId ?? 'outa';
      const wLabel = wId === 'namaqualand' ? 'Namaqualand' : 'Île d’Outa';
      const dateStr = formatSaveDate(s.updatedAt);
      card.innerHTML = `
        <div class="slot-info">
          <strong>${s.heroName.replace(/</g, '&lt;')} <span class="slot-badge ${s.heroMode}">${badge}</span><span class="slot-world-tag ${wId}">${wLabel}</span></strong>
          <small>Nv.${s.level} · ${s.buildingsCount} bât. · ${s.blocksCount} ${s.blocksCount > 1 ? 'blocs' : 'bloc'} · ${dateStr}</small>
        </div>
        <div class="slot-btns">
          <button type="button" class="slot-play" title="Reprendre">▶</button>
          <button type="button" class="slot-del" title="Supprimer">✕</button>
        </div>
      `;
      card.querySelector('.slot-play')!.addEventListener('click', () => {
        this.haptic(12);
        this.hideStartMenu();
        this.cb.onLoadSlot(s.id);
      });
      card.querySelector('.slot-del')!.addEventListener('click', () => {
        this.haptic(10);
        this.cb.onDeleteSlot(s.id);
      });
      this.slotsListEl.appendChild(card);
    }
  }

  public setMpBadge(online: boolean, peerCount: number): void {
    this.mpHudDotEl.className = `mp-hud-dot${peerCount > 1 ? ' connected' : online ? ' waiting' : ''}`;
    const btn = this.root.querySelector('#btn-mp') as HTMLElement | null;
    if (btn) {
      btn.title = peerCount > 1 ? `Multijoueur (${peerCount} joueurs)` : online ? 'Multijoueur — en attente d’un ami' : 'Multijoueur — Code d’invitation';
    }
  }

  public setBlocksActive(active: boolean): void {
    this.blocksBtnEl.classList.toggle('active', active);
  }

  public setHeroPortrait(portraitUrl: string | null, heroName: string): void {
    if (this.heroPortraitImg) {
      this.heroPortraitImg.src = portraitUrl || './icons/outa_portrait.png';
      this.heroPortraitImg.alt = heroName || 'Outa';
    }
    const wrap = this.root.querySelector('#hero-portrait-wrap');
    if (wrap) wrap.setAttribute('title', heroName || 'Outa');
  }

  public isMenuOpen(): boolean {
    return !this.loadingEl.classList.contains('hidden');
  }

  public openStartMenu(
    summary?: { level: number; buildings: number; discovered: number } | null,
    slots?: SaveSlotSummary[],
    activeSlotId?: string | null
  ): void {
    if (summary !== undefined) this.setSaveSummary(summary);
    if (slots !== undefined) this.setSlotsList(slots, activeSlotId);
    this.loadingEl.classList.remove('hidden');
    this.loadingEl.classList.add('ready');
    this.loadingPanelEl.style.display = 'none';
    this.startMenuEl.classList.add('open');
    this.hudWrap.classList.add('menu-open');
    this.syncStartMenuChips();
  }

  public hideStartMenu(): void {
    this.controlsModalEl.classList.remove('open');
    this.loadingEl.classList.add('hidden');
    this.hudWrap.classList.remove('menu-open');
  }

  public setProgress(pct: number, label: string): void {
    this.progressBar.style.width = `${pct}%`;
    this.progressLabel.textContent = label;
    if (pct >= 100) {
      this.loadingEl.classList.add('ready');
      this.loadingPanelEl.style.display = 'none';
      this.startMenuEl.classList.add('open');
      this.hudWrap.classList.add('menu-open');
      this.syncStartMenuChips();
    }
  }

  public showToast(kicker: string, title: string, sub: string, duration = 2.8): void {
    this.bannerKicker.textContent = kicker;
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.bannerEl.classList.add('show');
    this.bannerTimer = duration;
  }

  public updateVitals(
    hp: number,
    maxHp: number,
    level: number,
    villagers: number,
    aliveTribes: number,
    totalTribes: number,
    xpRatio = 0.25,
    crystalCount = 0,
    weaponId = 'tool_spear'
  ): void {
    const pct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
    this.hpFillEl.style.width = `calc(${pct}% - 4px)`;
    this.hpLabelEl.textContent = `${Math.ceil(hp)}/${maxHp} · Nv.${level}`;

    const xpFill = this.root.querySelector('#xp-bar-fill') as HTMLElement | null;
    if (xpFill) xpFill.style.width = `${Math.max(4, Math.min(100, Math.round(xpRatio * 100)))}%`;

    const cryLbl = this.root.querySelector('#crystal-label');
    if (cryLbl) cryLbl.textContent = `${crystalCount} / 100`;

    const wep = this.root.querySelector('#hero-weapon-badge');
    if (wep && wep.getAttribute('data-wep') !== weaponId) {
      wep.setAttribute('data-wep', weaponId);
      wep.innerHTML = iconSvg(weaponId || 'sword', 20);
    }

    if (totalTribes > 0 || villagers > 0) {
      this.tribeBadgeEl.style.display = 'flex';
      const tribeTxt =
        totalTribes > 0
          ? `${iconSvg('trophy', 15)} ${aliveTribes}/${totalTribes}`
          : '';
      const vilTxt = `${iconSvg('villager', 15)} ${villagers}`;
      this.tribeBadgeEl.innerHTML = `${vilTxt}${tribeTxt ? `<span class="sep">·</span>${tribeTxt}` : ''}`;
    } else {
      this.tribeBadgeEl.style.display = 'none';
    }
  }

  public updateHotbar(
    toolId: string | null,
    toolName: string,
    durability: number,
    maxDurability: number,
    hasShield: boolean,
    bestFood: ResourceId | null,
    foodCount: number
  ): void {
    const key = `${toolId}|${durability}|${maxDurability}|${hasShield}|${bestFood}|${foodCount}`;
    if (key === this.lastHotbarKey) return;
    this.lastHotbarKey = key;

    if (toolId) {
      const pct = Math.max(0, Math.min(100, Math.round((durability / maxDurability) * 100)));
      const barCol = pct > 50 ? '#4ce3a8' : pct > 25 ? '#f4b942' : '#f06277';
      this.hotbarToolBtn.innerHTML = `
        ${iconSvg(toolId, 30)}
        <span class="hb-dur"><i style="width:${pct}%;background:${barCol}"></i></span>
        <span class="hb-sub">${durability}/${maxDurability}</span>
      `;
      this.hotbarToolBtn.title = `${toolName} (${durability}/${maxDurability}) — toucher pour changer`;
    } else {
      this.hotbarToolBtn.innerHTML = `${iconSvg('sword', 26)}<span class="hb-sub">Mains</span>`;
    }

    this.hotbarShieldEl.style.display = hasShield ? 'flex' : 'none';

    if (bestFood && foodCount > 0) {
      const fd = RESOURCES[bestFood];
      this.hotbarFoodBtn.classList.remove('empty');
      this.hotbarFoodBtn.innerHTML = `
        ${iconSvg(bestFood, 28)}
        <span class="hb-badge">${foodCount}</span>
        <span class="hb-sub">+${fd.healAmount} PV</span>
      `;
    } else {
      this.hotbarFoodBtn.classList.add('empty');
      this.hotbarFoodBtn.innerHTML = `${iconSvg('berry', 24)}<span class="hb-sub">Vide</span>`;
    }
  }

  public setEquippedWeaponIcon(toolId: string | null, hasTarget = false): void {
    const iconId = toolId || 'fist';
    const key = `${iconId}|${hasTarget ? 1 : 0}`;
    if (key === this.lastAttackIconKey) return;
    this.lastAttackIconKey = key;
    this.attackBtn.classList.toggle('has-target', hasTarget);
    this.attackBtn.innerHTML = `<span class="atk-ico">${iconSvg(iconId, 36)}</span>`;
  }

  public updateWaypointArrow(
    wp: { x: number; z: number } | null,
    px: number,
    pz: number,
    camYaw: number
  ): void {
    if (!wp) {
      this.waypointEl.style.display = 'none';
      return;
    }
    const dx = wp.x - px;
    const dz = wp.z - pz;
    const dist = Math.hypot(dx, dz);
    // Camera forward vector is (-sin(camYaw), -cos(camYaw)); match compass bearing convention
    const targetAng = Math.atan2(-dx, -dz);
    let diff = targetAng - camYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    // Rotate SVG arrow (0° = straight ahead/up; +diff means target is to the left => rotate negative)
    const deg = (-diff * 180) / Math.PI;
    this.waypointEl.style.display = 'flex';
    this.wpArrowSvg.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    this.wpDistEl.textContent = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  }

  public setContextAction(
    kind: ContextActionKind | null,
    label: string | null,
    colorHex = '#4cc29c',
    iconId?: string
  ): void {
    const key = kind && label ? `${kind}:${label}:${colorHex}:${iconId}` : null;
    if (key === this.lastHarvestKey) return;
    this.lastHarvestKey = key;
    if (!kind || !label) {
      this.harvestBtn.style.display = 'none';
      return;
    }
    this.harvestBtn.style.display = 'flex';
    this.harvestBtn.className = `pad-btn harvest kind-${kind}`;
    this.harvestBtn.style.borderColor = colorHex;
    const ico =
      iconId ??
      (kind === 'attack'
        ? 'sword'
        : kind === 'crate'
          ? 'crate'
          : kind === 'fish'
            ? 'tool_rod'
            : kind === 'bite'
              ? 'fish'
              : kind === 'upgrade'
                ? 'trophy'
                : kind === 'boat' || kind === 'disembark'
                  ? 'boat'
                  : kind === 'bench'
                    ? 'bench'
                    : kind === 'table'
                      ? 'table'
                      : kind === 'workshop'
                        ? 'workshop'
                        : kind === 'diplomacy'
                          ? 'peace'
                          : 'plant');
    this.harvestBtn.innerHTML = `${iconSvg(ico, 24)}<span>${label}</span>`;
  }

  public setHarvestProgress(ratio: number | null, label?: string): void {
    const wrap = this.root.querySelector('#harvest-progress-wrap') as HTMLElement | null;
    if (!wrap) return;
    if (ratio === null) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    const lbl = wrap.querySelector('#harvest-progress-label') as HTMLElement | null;
    const fill = wrap.querySelector('#harvest-progress-fill') as HTMLElement | null;
    if (lbl && label) lbl.textContent = label;
    if (fill) fill.style.width = `${pct}%`;
  }

  public setTeamColorUi(hex: string): void {
    this.state.teamColor = hex;
    this.root.querySelectorAll('[data-team-color]').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.teamColor === hex)
    );
  }

  public showEndScreen(
    mode: 'victory' | 'defeat',
    stats: { level: number; villagers: number; buildings: number; enemyTotal: number }
  ): void {
    const isWin = mode === 'victory';
    this.endOverlayEl.innerHTML = `
      <div class="end-card ${mode}">
        <div class="end-ico">${iconSvg(isWin ? 'trophy' : 'heart', 52)}</div>
        <h2>${isWin ? 'Victoire de la tribu d’Outa !' : 'Outa est tombé au combat'}</h2>
        <p>${
          isWin
            ? `Toutes les ${stats.enemyTotal} tribu(s) rivale(s) ont été éliminées.`
            : 'Votre tribu peut repartir au combat ou recommencer une nouvelle partie.'
        }</p>
        <div class="end-stats">
          <span>Niveau ${stats.level}</span>
          <span>${stats.villagers} villageois</span>
          <span>${stats.buildings} constructions</span>
        </div>
        <div class="ai-setup" style="margin:12px 0">
          <div class="ai-setup-title">Nouvelle partie — Tribus IA</div>
          <div class="ai-chips">
            ${[0, 1, 2, 3]
              .map(
                (n) =>
                  `<button type="button" class="ai-chip${n === this.selectedEnemyCount ? ' active' : ''}" data-end-ai="${n}">${n === 0 ? '0 · Libre' : `${n} ${n > 1 ? 'tribus' : 'tribu'}`}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="end-btns">
          <button class="enter-btn" id="btn-end-restart">Nouvelle partie</button>
          <button class="chip" id="btn-end-continue" style="min-height:46px;padding:0 18px">Continuer</button>
        </div>
      </div>
    `;
    this.endOverlayEl.classList.add('open');
    this.endOverlayEl.querySelectorAll('[data-end-ai]').forEach((b) => {
      b.addEventListener('click', () => {
        this.setSelectedEnemyCount(Number((b as HTMLElement).dataset.endAi));
        this.endOverlayEl.querySelectorAll('[data-end-ai]').forEach((x) => {
          x.classList.toggle('active', Number((x as HTMLElement).dataset.endAi) === this.selectedEnemyCount);
        });
      });
    });
    this.endOverlayEl.querySelector('#btn-end-restart')?.addEventListener('click', () => {
      this.endOverlayEl.classList.remove('open');
      this.cb.onRestartNewGame(this.selectedEnemyCount);
    });
    this.endOverlayEl.querySelector('#btn-end-continue')?.addEventListener('click', () => {
      this.endOverlayEl.classList.remove('open');
    });
  }

  public showDiscovery(poi: PointOfInterest): void {
    this.haptic([16, 40, 22]);
    this.showToast('Lieu découvert', poi.name, poi.subtitle, 4.2);
    this.renderJournal();
  }

  public showSpeciesDiscovery(sp: SpeciesEntry): void {
    this.haptic([14, 30, 18]);
    this.showToast('Herbier complété', `${sp.icon} ${sp.name}`, sp.subtitle, 4.0);
    this.renderJournal();
  }

  public syncDrawerUi(): void {
    this.hudWrap.dataset.handed = this.state.leftHanded ? 'left' : 'right';
    const h = Math.floor(this.state.timeOfDay) % 24;
    const m = Math.floor((this.state.timeOfDay % 1) * 60);
    const fmt = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    this.timeVal.textContent = fmt;
    this.timeSlider.value = String(this.state.timeOfDay.toFixed(1));
    this.sensSlider.value = String(this.state.touchSensitivity.toFixed(1));
    this.sensVal.textContent = `${this.state.touchSensitivity.toFixed(1)}×`;
    this.zoomSlider.value = String(clamp(this.player.targetCamDist, 1.8, 34).toFixed(1));
    this.zoomVal.textContent =
      this.player.cameraPreset === 'first_person' ? 'Yeux' : `${this.player.targetCamDist.toFixed(1)} m`;

    const shortLabel = this.root.querySelector('#cam-short-label');
    if (shortLabel) shortLabel.textContent = CAMERA_PRESETS[this.player.cameraPreset].shortLabel;

    const quickLabel = this.root.querySelector('#quality-quick-label');
    if (quickLabel) {
      quickLabel.textContent =
        this.state.quality === 'ultra' && this.state.aoEnabled
          ? 'Élevée · AO'
          : QUALITY_PRESETS[this.state.quality].label;
    }

    this.root.querySelector('#chip-autofollow')?.classList.toggle('active', this.state.autoCameraFollow);
    this.root.querySelector('#chip-inverty')?.classList.toggle('active', this.state.invertY);
    this.root.querySelector('#chip-haptics')?.classList.toggle('active', this.state.hapticsEnabled);
    this.root.querySelector('#chip-lefthanded')?.classList.toggle('active', this.state.leftHanded);
    this.root.querySelector('#chip-autores')?.classList.toggle('active', this.state.autoResolution);
    this.root.querySelector('#chip-auto-time')?.classList.toggle('active', this.state.autoTime);
    this.root.querySelector('#chip-auto-season')?.classList.toggle('active', this.state.autoSeason);
    this.root.querySelector('#chip-fps')?.classList.toggle('active', this.state.showFps);
    this.root.querySelector('#chip-dof')?.classList.toggle('active', this.state.dofEnabled);
    this.root.querySelector('#chip-ao')?.classList.toggle('active', this.state.aoEnabled && QUALITY_PRESETS[this.state.quality].aoEnabled);
    this.root.querySelector('#chip-godrays')?.classList.toggle('active', this.state.godRaysEnabled && QUALITY_PRESETS[this.state.quality].godRaysEnabled);

    this.root.querySelectorAll('[data-camera]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.camera === this.player.cameraPreset);
    });
    this.root.querySelectorAll('[data-season]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.season === this.state.season);
    });
    this.root.querySelectorAll('[data-weather]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.weather === this.state.weather);
    });
    this.root.querySelectorAll('[data-quality]').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.quality === this.state.quality);
    });
    this.renderJournal();
  }

  private renderJournal(): void {
    this.poiListEl.innerHTML = '';
    if (this.journalTab === 'species') {
      this.poiCountEl.textContent = `${this.exploration.speciesFound.size} / ${SPECIES_CATALOG.length}`;
      for (const sp of SPECIES_CATALOG) {
        const found = this.exploration.speciesFound.has(sp.id);
        const row = document.createElement('div');
        row.className = 'poi-item';
        row.innerHTML = `
          <div>
            <strong>${found ? sp.icon : '🔒'} ${found ? sp.name : 'Espèce inconnue'}</strong>
            <small>${found ? sp.subtitle : 'Explorez les biomes, la pluie ou la nuit'}</small>
          </div>
        `;
        this.poiListEl.appendChild(row);
      }
      return;
    }

    this.poiCountEl.textContent = `${this.exploration.discovered.size} / ${POINTS_OF_INTEREST.length}`;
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
        this.haptic(10);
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

    const shortLabel = this.root.querySelector('#cam-short-label');
    if (shortLabel) shortLabel.textContent = CAMERA_PRESETS[this.player.cameraPreset].shortLabel;
    this.zoomVal.textContent =
      this.player.cameraPreset === 'first_person' ? 'Yeux' : `${this.player.targetCamDist.toFixed(1)} m`;

    if (this.state.showFps) this.fpsEl.textContent = `${Math.round(fps)} FPS`;

    const curPoi = this.exploration.activePoi;
    const curPoiId = curPoi ? curPoi.id : null;
    if (curPoiId !== this.lastInteractPoiId) {
      this.lastInteractPoiId = curPoiId;
      if (curPoi) {
        this.interactBtn.style.display = 'flex';
        this.interactBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.1 6.4L20.5 10.5l-6.4 2.1L12 19l-2.1-6.4L3.5 10.5l6.4-2.1L12 2z"/></svg><span>${curPoi.name}</span>`;
      } else {
        this.interactBtn.style.display = 'none';
      }
    }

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
      const pct = 50 - (diff / (Math.PI * 0.85)) * 50;
      cm.el.style.left = `${pct}%`;
      cm.el.style.opacity = pct > 4 && pct < 96 ? '1' : '0';
    }
  }
}
