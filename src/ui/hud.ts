import type { CameraPreset, ControlMode, GameSnapshot } from '../systems/types.ts';
import type { CpuDifficultyConfig, DifficultySetting } from '../config/difficulty.ts';
import { ECONOMY_CONFIG } from '../config/economy.ts';
import { BRAND, buildGraffitiLogoSvg } from '../config/brand.ts';
import { ShopPreview } from '../scenes/shopPreview.ts';

export interface HudActions {
  onPressStart(): void;
  onSkipIntro(): void;
  onReplayIntro(): void;
  onGoToTitle(): void;
  onContinueStory(): void;
  onNewGame(): void;
  onOpenQuickFight(): void;
  onOpenStorySelect(): void;
  onOpenShop(): void;
  onOpenSettings(): void;
  onOpenPractice(dummyMode: 'dummy' | 'cpu'): void;
  onStartQuickFight(): void;
  onStartStoryChapter(chapter: number): void;
  onAdvanceDialogue(): void;
  onSelectCharacter(playerId: 0 | 1, characterId: string): void;
  onToggleRandomOpponent(enabled: boolean): void;
  onBuyCharacter(characterId: string): void;
  onModeChange(mode: ControlMode): void;
  onSetCameraPreset(preset: CameraPreset): void;
  onSetDifficulty(setting: DifficultySetting): void;
  onSetVolume(channel: 'master' | 'music' | 'sfx', value: number): void;
  onToggleSkipIntro(): void;
  onCycleCamera(): void;
  onToggleDebugPanel(): void;
  onUpdateCpuTuning(partial: Partial<CpuDifficultyConfig>): void;
  onTogglePause(): void;
  onToggleHitboxes(): void;
  onToggleWireframe(): void;
  onToggleSkeleton(): void;
  onToggleFps(): void;
  onToggleMute(): void;
  onResetSave(): void;
  onRematch(): void;
  onMenuHover(): void;
}

const CAMERA_LABELS: Record<string, string> = {
  dynamic: 'DYNAMIC',
  side: 'SIDE 2.5D',
  closeup: 'CLOSE-UP',
  low: 'LOW ANGLE',
  wide: 'WIDE',
};

export class GameHud {
  private readonly root: HTMLElement;
  private readonly actions: HudActions;

  private readonly pressStartOverlay: HTMLElement;
  private readonly introOverlay: HTMLElement;
  private readonly introCaptionEl: HTMLElement;
  private readonly introSubEl: HTMLElement;
  private readonly introLogoEl: HTMLElement;
  private readonly introPerfTag: HTMLElement;

  private readonly battleHud: HTMLElement;
  private readonly p1Fill: HTMLElement;
  private readonly p1Trail: HTMLElement;
  private readonly p2Fill: HTMLElement;
  private readonly p2Trail: HTMLElement;
  private readonly p2HpFrame: HTMLElement;
  private readonly p1Name: HTMLElement;
  private readonly p2Name: HTMLElement;
  private readonly p1Pips: HTMLElement[];
  private readonly p2Pips: HTMLElement[];
  private readonly p1Combo: HTMLElement;
  private readonly p2Combo: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly roundTag: HTMLElement;
  private readonly announcer: HTMLElement;
  private readonly announceMain: HTMLElement;
  private readonly announceSub: HTMLElement;

  private readonly walletBar: HTMLElement;
  private readonly walletAmount: HTMLElement;
  private readonly dailyToast: HTMLElement;
  private readonly errorToast: HTMLElement;

  private readonly titleOverlay: HTMLElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly newGameBtn: HTMLButtonElement;
  private readonly quickFightOverlay: HTMLElement;
  private readonly qfP1List: HTMLElement;
  private readonly qfP2List: HTMLElement;
  private readonly qfRandomBtn: HTMLButtonElement;
  private readonly qf2pBtn: HTMLButtonElement;
  private readonly qfCpuBtn: HTMLButtonElement;

  private readonly shopOverlay: HTMLElement;
  private readonly shopHint: HTMLElement;
  private readonly shopCanvas: HTMLCanvasElement;
  private readonly shopPreview: ShopPreview;
  private readonly shopLoading: HTMLElement;
  private readonly shopFlash: HTMLElement;
  private readonly shopName: HTMLElement;
  private readonly shopStyle: HTMLElement;
  private readonly shopDesc: HTMLElement;
  private readonly shopStats: HTMLElement;
  private readonly shopPrice: HTMLElement;
  private readonly shopBalance: HTMLElement;
  private readonly shopStoryNote: HTMLElement;
  private readonly shopActionBtn: HTMLButtonElement;
  private readonly shopStrip: HTMLElement;
  private shopSelectedIdx = 0;
  private shopDisplayBalance = 0;
  private shopLastSnapshot: GameSnapshot | null = null;
  private shopOpen = false;
  private shopPadCooldown = 0;
  private shopKeyBound: (e: KeyboardEvent) => void;
  private shopLastCharId = '';
  private shopBalanceAnimId: number | null = null;

  private readonly storyOverlay: HTMLElement;
  private readonly storyList: HTMLElement;

  private readonly dialogueOverlay: HTMLElement;
  private readonly dlgTitle: HTMLElement;
  private readonly dlgLines: HTMLElement;

  private readonly rewardOverlay: HTMLElement;
  private readonly rewardTitle: HTMLElement;
  private readonly rewardBody: HTMLElement;

  private readonly settingsOverlay: HTMLElement;
  private readonly setMuteBtn: HTMLButtonElement;
  private readonly setFpsBtn: HTMLButtonElement;
  private readonly setSkipIntroBtn: HTMLButtonElement;
  private readonly setCamSelect: HTMLSelectElement;
  private readonly setDiffSelect: HTMLSelectElement;
  private readonly volMaster: HTMLInputElement;
  private readonly volMusic: HTMLInputElement;
  private readonly volSfx: HTMLInputElement;

  private readonly debugPanel: HTMLElement;
  private readonly dbgLogEl: HTMLElement;
  private readonly dbgReaction: HTMLInputElement;
  private readonly dbgBlock: HTMLInputElement;
  private readonly dbgAggr: HTMLInputElement;
  private readonly dbgVals: HTMLElement;

  private readonly pauseOverlay: HTMLElement;
  private readonly matchOverlay: HTMLElement;
  private readonly matchWinnerEl: HTMLElement;

  private readonly padBadge: HTMLElement;
  private readonly telemetryEl: HTMLElement;
  private readonly hitboxBtn: HTMLButtonElement;
  private readonly wireBtn: HTMLButtonElement;
  private readonly skelBtn: HTMLButtonElement;
  private readonly aiDbgBtn: HTMLButtonElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;

  private p1TrailHp = 100;
  private p2TrailHp = 100;
  private lastAnnouncement = '';
  private lastIntroCaption = '';
  private lastQfKey = '';
  private lastShopKey = '';
  private lastStoryKey = '';
  private lastDlgKey = '';
  private lastRewardKey = '';

  constructor(root: HTMLElement, actions: HudActions) {
    this.root = root;
    this.actions = actions;

    this.root.innerHTML = `
      <div class="wallet-bar hidden">
        <span class="wallet-coin">₹</span>
        <span class="wallet-amount">0</span>
        <span class="wallet-label">${ECONOMY_CONFIG.currencyName.toUpperCase()}</span>
      </div>

      <div class="daily-toast hidden"></div>
      <div class="asset-error-toast hidden"></div>

      <!-- PRESS ANY KEY (AUDIO UNLOCK) -->
      <div class="press-start-overlay">
        <div class="press-card">
          ${buildGraffitiLogoSvg('press-s-logo')}
          <div class="graffiti-wordmark">${BRAND.title}</div>
          <div class="eyebrow">${BRAND.tagline}</div>
          <div class="press-prompt">PRESS ANY KEY OR CLICK TO START</div>
        </div>
      </div>

      <!-- CINEMATIC INTRO OVERLAY -->
      <div class="intro-overlay hidden">
        <div class="letterbox top"></div>
        <div class="letterbox bottom"></div>
        <div class="intro-vignette"></div>
        <div class="intro-caption-wrap">
          <div class="intro-caption"></div>
          <div class="intro-sub"></div>
        </div>
        <div class="intro-logo-slam hidden">
          ${buildGraffitiLogoSvg('intro-s-logo')}
          <div class="graffiti-wordmark big">${BRAND.title}</div>
        </div>
        <div class="intro-perf hidden">LOW-FPS SAFE MODE</div>
        <button class="intro-skip">SKIP INTRO · ANY KEY</button>
      </div>

      <!-- BATTLE HUD -->
      <div class="battle-hud hidden">
        <div class="top-bar">
          <div class="fighter-hud p1">
            <div class="name-row">
              <span class="fighter-name p1-name">Remy</span>
              <div class="round-pips p1-pips"><span class="pip"></span><span class="pip"></span></div>
            </div>
            <div class="hp-frame skew-left">
              <div class="hp-trail p1-trail"></div>
              <div class="hp-fill p1-fill"></div>
            </div>
            <div class="combo-badge p1-combo"></div>
          </div>

          <div class="timer-cluster">
            <div class="round-tag">ROUND 1</div>
            <div class="timer-box"><span class="timer-num">99</span></div>
          </div>

          <div class="fighter-hud p2">
            <div class="name-row">
              <div class="round-pips p2-pips"><span class="pip"></span><span class="pip"></span></div>
              <span class="fighter-name p2-name">Mukil</span>
            </div>
            <div class="hp-frame p2-hp-frame skew-right">
              <div class="hp-trail p2-trail"></div>
              <div class="hp-fill p2-fill"></div>
            </div>
            <div class="combo-badge p2-combo"></div>
          </div>
        </div>

        <div class="sub-bar">
          <div class="telemetry-badge">60 FPS · 0 TRIS</div>
          <div class="utility-bar">
            <span class="pad-badge hidden">GAMEPAD</span>
            <button class="util-btn btn-cam" title="Cycle Camera Preset (C)">C: DYNAMIC</button>
            <button class="util-btn btn-hitbox" title="Toggle Hitboxes (H)">H: BOX</button>
            <button class="util-btn btn-wire" title="Toggle Wireframe (V)">V: WIRE</button>
            <button class="util-btn btn-skel" title="Toggle Skeleton (B)">B: BONES</button>
            <button class="util-btn btn-ai-dbg" title="Toggle AI Tuning Panel (T)">T: AI</button>
            <button class="util-btn btn-mute" title="Mute Audio (M)">M: SFX</button>
            <button class="util-btn btn-pause" title="Pause (Esc)">PAUSE</button>
          </div>
        </div>

        <div class="key-strip">
          <span><b>P1</b> A/D Move · W Jump · S Crouch · J/K/L Strike · Back/Space Block</span>
          <span class="sep">|</span>
          <span><b>P2</b> ←/→ Move · ↑ Jump · ↓ Crouch · , / . / / Strike</span>
        </div>
      </div>

      <!-- LIVE CPU DIFFICULTY DEBUG PANEL (T) -->
      <div class="debug-panel hidden">
        <div class="dbg-head">
          <span>CPU TUNING (T)</span>
          <button class="util-btn btn-dbg-close">X</button>
        </div>
        <div class="dbg-vals"></div>
        <label>Reaction ms <input type="range" class="dbg-reaction" min="100" max="650" step="10" /></label>
        <label>Block % <input type="range" class="dbg-block" min="0" max="85" step="5" /></label>
        <label>Aggression % <input type="range" class="dbg-aggr" min="10" max="95" step="5" /></label>
        <div class="dbg-log-title">DECISION LOG</div>
        <div class="dbg-log"></div>
      </div>

      <div class="announcer hidden">
        <div class="announce-main"></div>
        <div class="announce-sub"></div>
      </div>

      <!-- MAIN MENU -->
      <div class="title-overlay hidden">
        <div class="title-card">
          <div class="brand-lockup">
            ${buildGraffitiLogoSvg('menu-s-logo')}
            <div>
              <div class="eyebrow">${BRAND.tagline}</div>
              <h1 class="graffiti-wordmark menu-wordmark">${BRAND.title}</h1>
            </div>
          </div>

          <div class="menu-stack">
            <button class="cta-btn btn-menu-continue hidden">CONTINUE STORY</button>
            <button class="menu-btn btn-menu-story">CHAPTER SELECT</button>
            <button class="menu-btn btn-menu-quick">QUICK FIGHT</button>
            <div class="menu-sub-row">
              <button class="ghost-btn btn-menu-practice-dummy">PRACTICE: STAND</button>
              <button class="ghost-btn btn-menu-practice-cpu">PRACTICE: CPU</button>
            </div>
            <div class="menu-sub-row">
              <button class="ghost-btn btn-menu-shop">SHOP</button>
              <button class="ghost-btn btn-menu-settings">SETTINGS</button>
            </div>
            <div class="menu-sub-row">
              <button class="ghost-btn btn-menu-intro">REPLAY INTRO</button>
              <button class="ghost-btn btn-menu-newgame">NEW GAME</button>
            </div>
          </div>

          <div class="controls-mini">
            <div><kbd>A</kbd><kbd>D</kbd> Move &amp; Block</div>
            <div><kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> Strike</div>
            <div><kbd>C</kbd> Cam <kbd>H</kbd> Box <kbd>T</kbd> AI</div>
          </div>
        </div>
      </div>

      <!-- QUICK FIGHT SELECT -->
      <div class="modal-overlay qf-overlay hidden">
        <div class="wide-card">
          <div class="eyebrow">QUICK FIGHT · SELECT FIGHTERS</div>
          <h2 class="modal-title small-title">CHOOSE YOUR SINGLES</h2>

          <div class="qf-mode-row">
            <button class="mode-btn qf-cpu-btn active">VS CPU</button>
            <button class="mode-btn qf-2p-btn">2P LOCAL</button>
            <button class="mode-btn qf-rnd-btn">RANDOM OPPONENT</button>
          </div>

          <div class="roster-grid">
            <div class="roster-col">
              <div class="col-label p1-label">YOUR FIGHTER (P1)</div>
              <div class="roster-list qf-p1-list"></div>
            </div>
            <div class="roster-col">
              <div class="col-label p2-label">OPPONENT (P2)</div>
              <div class="roster-list qf-p2-list"></div>
            </div>
          </div>

          <div class="card-footer">
            <button class="ghost-btn btn-qf-back">MENU</button>
            <button class="ghost-btn btn-qf-shop">OPEN SHOP</button>
            <button class="cta-btn btn-qf-fight">FIGHT!</button>
          </div>
        </div>
      </div>

      <!-- SHOP: LIVE 3D CHARACTER PREVIEW -->
      <div class="modal-overlay shop-overlay hidden">
        <div class="shop-shell">
          <div class="shop-top-header">
            <div class="shop-title-group">
              <div class="eyebrow">ROSTER SHOP · ${BRAND.title}</div>
              <div class="shop-name-row">
                <h2 class="shop-char-name">REMY</h2>
                <span class="shop-style-pill">Balanced Boxer</span>
              </div>
              <p class="shop-char-desc"></p>
            </div>
            <button class="ghost-btn btn-shop-back">MENU</button>
          </div>

          <div class="shop-hint hidden">
            Unlock your first fighter! Win 3–4 Quick Fights (~80–110 ${ECONOMY_CONFIG.currencyName} each) to afford Mukil (₹300).
          </div>

          <div class="shop-stage-wrap">
            <button class="shop-arrow shop-prev" aria-label="Previous character">◀</button>
            <div class="shop-viewport">
              <canvas id="shop-canvas"></canvas>
              <div class="shop-flash hidden"></div>
              <div class="shop-loading hidden">
                <div class="spinner"></div>
                <span>LOADING 3D MODEL...</span>
              </div>
              <div class="shop-move-bar">
                <button class="util-btn btn-prev-punch">PUNCH (J)</button>
                <button class="util-btn btn-prev-kick">KICK (K)</button>
              </div>
              <div class="shop-hint-drag">Drag to rotate · Scroll / pinch to zoom</div>
            </div>
            <button class="shop-arrow shop-next" aria-label="Next character">▶</button>
          </div>

          <div class="shop-lower">
            <div class="shop-stats"></div>
            <div class="shop-buy-bar">
              <div class="shop-money-col">
                <div class="shop-price">₹0</div>
                <div class="shop-balance">Balance: ₹0 ${ECONOMY_CONFIG.currencyName}</div>
                <div class="shop-story-note"></div>
              </div>
              <div class="shop-cta-col">
                <button class="cta-btn shop-action-btn">BUY</button>
                <button class="ghost-btn btn-shop-quick">QUICK FIGHT</button>
              </div>
            </div>
          </div>

          <div class="shop-strip"></div>
        </div>
      </div>

      <!-- STORY SELECT -->
      <div class="modal-overlay story-overlay hidden">
        <div class="wide-card">
          <div class="eyebrow">STORY MODE · 5 CHAPTERS</div>
          <h2 class="modal-title small-title">ROAD TO BLOCK B KING</h2>
          <div class="story-list"></div>
          <div class="card-footer">
            <button class="ghost-btn btn-story-back">MENU</button>
          </div>
        </div>
      </div>

      <!-- DIALOGUE -->
      <div class="dialogue-overlay hidden">
        <div class="dialogue-box">
          <div class="eyebrow dlg-title">Chapter 1</div>
          <div class="dlg-lines"></div>
          <div class="dlg-actions">
            <button class="cta-btn btn-dlg-next">CONTINUE</button>
          </div>
        </div>
      </div>

      <!-- REWARD SCREEN -->
      <div class="modal-overlay reward-overlay hidden">
        <div class="modal-card reward-card">
          <div class="eyebrow">MATCH COMPLETE</div>
          <h2 class="modal-title reward-title">VICTORY</h2>
          <div class="reward-body"></div>
          <div class="card-footer">
            <button class="ghost-btn btn-rw-menu">MENU</button>
            <button class="ghost-btn btn-rw-shop">SHOP</button>
            <button class="cta-btn btn-rw-rematch">REMATCH</button>
          </div>
        </div>
      </div>

      <!-- SETTINGS -->
      <div class="modal-overlay settings-overlay hidden">
        <div class="modal-card settings-card">
          <div class="eyebrow">PREFERENCES</div>
          <h2 class="modal-title small-title">SETTINGS</h2>
          <div class="settings-list">
            <div class="setting-row">
              <span>Master Volume</span>
              <input type="range" class="vol-master" min="0" max="1" step="0.05" />
            </div>
            <div class="setting-row">
              <span>Music Volume</span>
              <input type="range" class="vol-music" min="0" max="1" step="0.05" />
            </div>
            <div class="setting-row">
              <span>SFX Volume</span>
              <input type="range" class="vol-sfx" min="0" max="1" step="0.05" />
            </div>
            <div class="setting-row">
              <span>Mute All Audio</span>
              <button class="util-btn set-mute-btn">ON</button>
            </div>
            <div class="setting-row">
              <span>CPU Difficulty</span>
              <select class="cam-select set-diff">
                <option value="easy">Easy</option>
                <option value="normal">Normal</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div class="setting-row">
              <span>Default Camera</span>
              <select class="cam-select set-cam">
                <option value="dynamic">Dynamic</option>
                <option value="side">Side 2.5D</option>
                <option value="closeup">Close-Up</option>
                <option value="low">Low Angle</option>
                <option value="wide">Wide</option>
              </select>
            </div>
            <div class="setting-row">
              <span>Skip Intro Next Time</span>
              <button class="util-btn set-skip-intro">OFF</button>
            </div>
            <div class="setting-row">
              <span>FPS &amp; Triangle Counter</span>
              <button class="util-btn set-fps-btn">ON</button>
            </div>
            <div class="setting-row">
              <span>Reset Saved Progress</span>
              <button class="util-btn danger-btn btn-reset-save">RESET</button>
            </div>
          </div>
          <div class="card-footer">
            <button class="cta-btn btn-set-back">DONE</button>
          </div>
        </div>
      </div>

      <!-- PAUSE -->
      <div class="modal-overlay pause-overlay hidden">
        <div class="modal-card">
          <div class="eyebrow">MATCH PAUSED</div>
          <h2 class="modal-title">TIMEOUT</h2>
          <div class="modal-actions">
            <button class="cta-btn btn-resume">RESUME</button>
            <button class="ghost-btn btn-restart">RESTART MATCH</button>
            <button class="ghost-btn btn-menu">MAIN MENU</button>
          </div>
        </div>
      </div>

      <!-- PRACTICE END -->
      <div class="modal-overlay match-overlay hidden">
        <div class="modal-card">
          <div class="eyebrow">FINAL RESULT</div>
          <h2 class="modal-title match-winner">Remy WINS</h2>
          <div class="modal-actions">
            <button class="cta-btn btn-rematch">REMATCH (R)</button>
            <button class="ghost-btn btn-match-menu">MAIN MENU</button>
          </div>
        </div>
      </div>
    `;

    // Refs
    this.pressStartOverlay = root.querySelector('.press-start-overlay')!;
    this.introOverlay = root.querySelector('.intro-overlay')!;
    this.introCaptionEl = root.querySelector('.intro-caption')!;
    this.introSubEl = root.querySelector('.intro-sub')!;
    this.introLogoEl = root.querySelector('.intro-logo-slam')!;
    this.introPerfTag = root.querySelector('.intro-perf')!;

    this.battleHud = root.querySelector('.battle-hud')!;
    this.p1Fill = root.querySelector('.p1-fill')!;
    this.p1Trail = root.querySelector('.p1-trail')!;
    this.p2Fill = root.querySelector('.p2-fill')!;
    this.p2Trail = root.querySelector('.p2-trail')!;
    this.p2HpFrame = root.querySelector('.p2-hp-frame')!;
    this.p1Name = root.querySelector('.p1-name')!;
    this.p2Name = root.querySelector('.p2-name')!;
    this.p1Pips = Array.from(root.querySelectorAll('.p1-pips .pip'));
    this.p2Pips = Array.from(root.querySelectorAll('.p2-pips .pip'));
    this.p1Combo = root.querySelector('.p1-combo')!;
    this.p2Combo = root.querySelector('.p2-combo')!;
    this.timerEl = root.querySelector('.timer-num')!;
    this.roundTag = root.querySelector('.round-tag')!;
    this.announcer = root.querySelector('.announcer')!;
    this.announceMain = root.querySelector('.announce-main')!;
    this.announceSub = root.querySelector('.announce-sub')!;

    this.walletBar = root.querySelector('.wallet-bar')!;
    this.walletAmount = root.querySelector('.wallet-amount')!;
    this.dailyToast = root.querySelector('.daily-toast')!;
    this.errorToast = root.querySelector('.asset-error-toast')!;

    this.titleOverlay = root.querySelector('.title-overlay')!;
    this.continueBtn = root.querySelector('.btn-menu-continue')!;
    this.newGameBtn = root.querySelector('.btn-menu-newgame')!;

    this.quickFightOverlay = root.querySelector('.qf-overlay')!;
    this.qfP1List = root.querySelector('.qf-p1-list')!;
    this.qfP2List = root.querySelector('.qf-p2-list')!;
    this.qfRandomBtn = root.querySelector('.qf-rnd-btn')!;
    this.qf2pBtn = root.querySelector('.qf-2p-btn')!;
    this.qfCpuBtn = root.querySelector('.qf-cpu-btn')!;

    this.shopOverlay = root.querySelector('.shop-overlay')!;
    this.shopHint = root.querySelector('.shop-hint')!;
    this.shopCanvas = root.querySelector('#shop-canvas')!;
    this.shopLoading = root.querySelector('.shop-loading')!;
    this.shopFlash = root.querySelector('.shop-flash')!;
    this.shopName = root.querySelector('.shop-char-name')!;
    this.shopStyle = root.querySelector('.shop-style-pill')!;
    this.shopDesc = root.querySelector('.shop-char-desc')!;
    this.shopStats = root.querySelector('.shop-stats')!;
    this.shopPrice = root.querySelector('.shop-price')!;
    this.shopBalance = root.querySelector('.shop-balance')!;
    this.shopStoryNote = root.querySelector('.shop-story-note')!;
    this.shopActionBtn = root.querySelector('.shop-action-btn')!;
    this.shopStrip = root.querySelector('.shop-strip')!;

    this.shopPreview = new ShopPreview(this.shopCanvas, {
      onLoadingChange: (loading) => {
        this.shopLoading.classList.toggle('hidden', !loading);
      },
      onMovePlayed: () => {
        this.actions.onMenuHover();
      },
    });

    this.shopKeyBound = (e: KeyboardEvent) => {
      if (!this.shopOpen) return;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.stepShopSelection(-1);
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.stepShopSelection(1);
      else if (e.code === 'KeyJ' || e.code === 'Digit1') this.shopPreview.playPreviewMove('punch');
      else if (e.code === 'KeyK' || e.code === 'Digit2') this.shopPreview.playPreviewMove('kick');
    };
    window.addEventListener('keydown', this.shopKeyBound);

    root.querySelector('.shop-prev')!.addEventListener('click', () => this.stepShopSelection(-1));
    root.querySelector('.shop-next')!.addEventListener('click', () => this.stepShopSelection(1));
    root.querySelector('.btn-prev-punch')!.addEventListener('click', () => this.shopPreview.playPreviewMove('punch'));
    root.querySelector('.btn-prev-kick')!.addEventListener('click', () => this.shopPreview.playPreviewMove('kick'));
    this.shopActionBtn.addEventListener('click', () => this.handleShopAction());

    this.storyOverlay = root.querySelector('.story-overlay')!;
    this.storyList = root.querySelector('.story-list')!;

    this.dialogueOverlay = root.querySelector('.dialogue-overlay')!;
    this.dlgTitle = root.querySelector('.dlg-title')!;
    this.dlgLines = root.querySelector('.dlg-lines')!;

    this.rewardOverlay = root.querySelector('.reward-overlay')!;
    this.rewardTitle = root.querySelector('.reward-title')!;
    this.rewardBody = root.querySelector('.reward-body')!;

    this.settingsOverlay = root.querySelector('.settings-overlay')!;
    this.setMuteBtn = root.querySelector('.set-mute-btn')!;
    this.setFpsBtn = root.querySelector('.set-fps-btn')!;
    this.setSkipIntroBtn = root.querySelector('.set-skip-intro')!;
    this.setCamSelect = root.querySelector('.set-cam')!;
    this.setDiffSelect = root.querySelector('.set-diff')!;
    this.volMaster = root.querySelector('.vol-master')!;
    this.volMusic = root.querySelector('.vol-music')!;
    this.volSfx = root.querySelector('.vol-sfx')!;

    this.debugPanel = root.querySelector('.debug-panel')!;
    this.dbgLogEl = root.querySelector('.dbg-log')!;
    this.dbgReaction = root.querySelector('.dbg-reaction')!;
    this.dbgBlock = root.querySelector('.dbg-block')!;
    this.dbgAggr = root.querySelector('.dbg-aggr')!;
    this.dbgVals = root.querySelector('.dbg-vals')!;

    this.pauseOverlay = root.querySelector('.pause-overlay')!;
    this.matchOverlay = root.querySelector('.match-overlay')!;
    this.matchWinnerEl = root.querySelector('.match-winner')!;

    this.padBadge = root.querySelector('.pad-badge')!;
    this.telemetryEl = root.querySelector('.telemetry-badge')!;
    this.hitboxBtn = root.querySelector('.btn-hitbox')!;
    this.wireBtn = root.querySelector('.btn-wire')!;
    this.skelBtn = root.querySelector('.btn-skel')!;
    this.aiDbgBtn = root.querySelector('.btn-ai-dbg')!;
    this.camBtn = root.querySelector('.btn-cam')!;
    this.muteBtn = root.querySelector('.btn-mute')!;

    // Subtle hover sounds across menu buttons
    root.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('pointerenter', () => this.actions.onMenuHover());
    });

    // Press start & Intro
    this.pressStartOverlay.addEventListener('click', () => this.actions.onPressStart());
    this.introOverlay.addEventListener('click', () => this.actions.onSkipIntro());

    // Menu buttons
    this.continueBtn.addEventListener('click', () => this.actions.onContinueStory());
    root.querySelector('.btn-menu-story')!.addEventListener('click', () => this.actions.onOpenStorySelect());
    root.querySelector('.btn-menu-quick')!.addEventListener('click', () => this.actions.onOpenQuickFight());
    root.querySelector('.btn-menu-practice-dummy')!.addEventListener('click', () => this.actions.onOpenPractice('dummy'));
    root.querySelector('.btn-menu-practice-cpu')!.addEventListener('click', () => this.actions.onOpenPractice('cpu'));
    root.querySelector('.btn-menu-shop')!.addEventListener('click', () => this.actions.onOpenShop());
    root.querySelector('.btn-menu-settings')!.addEventListener('click', () => this.actions.onOpenSettings());
    root.querySelector('.btn-menu-intro')!.addEventListener('click', () => this.actions.onReplayIntro());
    this.newGameBtn.addEventListener('click', () => {
      if (window.confirm('Erase all story progress, unlocks, and Chillar to start a New Game?')) {
        this.actions.onNewGame();
      }
    });

    // Quick Fight
    this.qfCpuBtn.addEventListener('click', () => this.actions.onModeChange('cpu'));
    this.qf2pBtn.addEventListener('click', () => this.actions.onModeChange('2p'));
    this.qfRandomBtn.addEventListener('click', () => this.actions.onToggleRandomOpponent(true));
    root.querySelector('.btn-qf-back')!.addEventListener('click', () => this.actions.onGoToTitle());
    root.querySelector('.btn-qf-shop')!.addEventListener('click', () => this.actions.onOpenShop());
    root.querySelector('.btn-qf-fight')!.addEventListener('click', () => this.actions.onStartQuickFight());

    // Shop / Story / Dialogue / Reward
    root.querySelector('.btn-shop-back')!.addEventListener('click', () => this.actions.onGoToTitle());
    root.querySelector('.btn-shop-quick')!.addEventListener('click', () => this.actions.onOpenQuickFight());
    root.querySelector('.btn-story-back')!.addEventListener('click', () => this.actions.onGoToTitle());
    root.querySelector('.btn-dlg-next')!.addEventListener('click', () => this.actions.onAdvanceDialogue());
    root.querySelector('.btn-rw-menu')!.addEventListener('click', () => this.actions.onGoToTitle());
    root.querySelector('.btn-rw-shop')!.addEventListener('click', () => this.actions.onOpenShop());
    root.querySelector('.btn-rw-rematch')!.addEventListener('click', () => this.actions.onRematch());

    // Settings
    this.volMaster.addEventListener('input', () =>
      this.actions.onSetVolume('master', Number(this.volMaster.value)),
    );
    this.volMusic.addEventListener('input', () =>
      this.actions.onSetVolume('music', Number(this.volMusic.value)),
    );
    this.volSfx.addEventListener('input', () =>
      this.actions.onSetVolume('sfx', Number(this.volSfx.value)),
    );
    this.setMuteBtn.addEventListener('click', () => this.actions.onToggleMute());
    this.setFpsBtn.addEventListener('click', () => this.actions.onToggleFps());
    this.setSkipIntroBtn.addEventListener('click', () => this.actions.onToggleSkipIntro());
    this.setDiffSelect.addEventListener('change', () =>
      this.actions.onSetDifficulty(this.setDiffSelect.value as DifficultySetting),
    );
    this.setCamSelect.addEventListener('change', () =>
      this.actions.onSetCameraPreset(this.setCamSelect.value as CameraPreset),
    );
    root.querySelector('.btn-reset-save')!.addEventListener('click', () => {
      if (window.confirm('Reset all Chillar, unlocks, and story progress?')) {
        this.actions.onResetSave();
      }
    });
    root.querySelector('.btn-set-back')!.addEventListener('click', () => this.actions.onGoToTitle());

    // Debug AI Tuning Panel
    root.querySelector('.btn-dbg-close')!.addEventListener('click', () => this.actions.onToggleDebugPanel());
    this.dbgReaction.addEventListener('input', () =>
      this.actions.onUpdateCpuTuning({ reactionDelayMs: Number(this.dbgReaction.value) }),
    );
    this.dbgBlock.addEventListener('input', () =>
      this.actions.onUpdateCpuTuning({ blockChance: Number(this.dbgBlock.value) / 100 }),
    );
    this.dbgAggr.addEventListener('input', () =>
      this.actions.onUpdateCpuTuning({ aggression: Number(this.dbgAggr.value) / 100 }),
    );

    // Battle / Pause / Match
    root.querySelector('.btn-pause')!.addEventListener('click', () => this.actions.onTogglePause());
    root.querySelector('.btn-resume')!.addEventListener('click', () => this.actions.onTogglePause());
    root.querySelector('.btn-restart')!.addEventListener('click', () => this.actions.onRematch());
    root.querySelector('.btn-rematch')!.addEventListener('click', () => this.actions.onRematch());
    root.querySelector('.btn-menu')!.addEventListener('click', () => this.actions.onGoToTitle());
    root.querySelector('.btn-match-menu')!.addEventListener('click', () => this.actions.onGoToTitle());

    this.camBtn.addEventListener('click', () => this.actions.onCycleCamera());
    this.hitboxBtn.addEventListener('click', () => this.actions.onToggleHitboxes());
    this.wireBtn.addEventListener('click', () => this.actions.onToggleWireframe());
    this.skelBtn.addEventListener('click', () => this.actions.onToggleSkeleton());
    this.aiDbgBtn.addEventListener('click', () => this.actions.onToggleDebugPanel());
    this.muteBtn.addEventListener('click', () => this.actions.onToggleMute());
  }

  private renderQuickFight(s: GameSnapshot): void {
    this.qfCpuBtn.classList.toggle('active', s.controlMode === 'cpu');
    this.qf2pBtn.classList.toggle('active', s.controlMode === '2p');
    this.qfRandomBtn.classList.toggle('active', s.randomOpponentEnabled);

    const key = `${s.selectedCharacters[0]}|${s.selectedCharacters[1]}|${s.randomOpponentEnabled}|${s.chillar}|${s.roster
      .map((r) => `${r.id}:${r.unlocked}`)
      .join(',')}`;
    if (key === this.lastQfKey) return;
    this.lastQfKey = key;

    const buildList = (playerId: 0 | 1, container: HTMLElement) => {
      container.innerHTML = '';
      for (const r of s.roster) {
        const isLockedForP1 = playerId === 0 && !r.unlocked;
        const isSelected =
          playerId === 0
            ? r.id === s.selectedCharacters[0]
            : !s.randomOpponentEnabled && r.id === s.selectedCharacters[1];

        const btn = document.createElement('button');
        btn.className = `roster-item ${isSelected ? 'selected' : ''} ${isLockedForP1 ? 'locked' : ''}`;
        const badgeText = isLockedForP1
          ? `₹${r.price}`
          : r.starter
            ? 'STARTER'
            : playerId === 0
              ? 'OWNED'
              : 'PICK';
        btn.innerHTML = `
          <span class="swatch" style="background: linear-gradient(135deg, ${r.shirtHex} 0%, ${r.pantsHex} 60%, ${r.accentHex} 100%)"></span>
          <span class="roster-info">
            <strong>${r.name}</strong>
            <small>${r.tagline}</small>
          </span>
          <span class="asset-badge ${isLockedForP1 ? 'price' : 'loaded'}">${badgeText}</span>
        `;
        btn.addEventListener('click', () => {
          if (isLockedForP1) this.actions.onOpenShop();
          else this.actions.onSelectCharacter(playerId, r.id);
        });
        container.appendChild(btn);
      }
    };

    buildList(0, this.qfP1List);
    buildList(1, this.qfP2List);
  }

  private stepShopSelection(delta: number): void {
    const s = this.shopLastSnapshot;
    if (!s || s.roster.length === 0) return;
    this.shopSelectedIdx = (this.shopSelectedIdx + delta + s.roster.length) % s.roster.length;
    this.actions.onMenuHover();
    this.lastShopKey = '';
    this.renderShop(s);
  }

  private handleShopAction(): void {
    const s = this.shopLastSnapshot;
    if (!s) return;
    const r = s.roster[this.shopSelectedIdx];
    if (!r) return;

    if (r.unlocked) {
      this.actions.onSelectCharacter(0, r.id);
      this.lastShopKey = '';
      return;
    }
    if (s.chillar >= r.price) {
      const prevBal = s.chillar;
      this.actions.onBuyCharacter(r.id);
      // Reveal flash + strike pose + smooth Chillar balance tick-down
      this.shopPreview.triggerUnlockReveal();
      this.shopFlash.classList.remove('hidden', 'boom');
      void this.shopFlash.offsetWidth;
      this.shopFlash.classList.add('boom');
      setTimeout(() => this.shopFlash.classList.add('hidden'), 520);
      this.animateBalance(prevBal, prevBal - r.price);
    }
  }

  private animateBalance(from: number, to: number): void {
    if (this.shopBalanceAnimId !== null) cancelAnimationFrame(this.shopBalanceAnimId);
    const start = performance.now();
    const dur = 620;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      this.shopDisplayBalance = Math.round(from + (to - from) * ease);
      this.shopBalance.textContent = `Balance: ₹${this.shopDisplayBalance.toLocaleString()} ${ECONOMY_CONFIG.currencyName}`;
      if (t < 1) {
        this.shopBalanceAnimId = requestAnimationFrame(step);
      } else {
        this.shopBalanceAnimId = null;
      }
    };
    this.shopBalanceAnimId = requestAnimationFrame(step);
  }

  private pollShopGamepad(): void {
    if (!this.shopOpen || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const now = performance.now();
    if (now < this.shopPadCooldown) return;
    const pad = navigator.getGamepads()[0];
    if (!pad?.connected) return;
    const axisX = pad.axes[0] ?? 0;
    if (pad.buttons[14]?.pressed || axisX < -0.6) {
      this.shopPadCooldown = now + 260;
      this.stepShopSelection(-1);
    } else if (pad.buttons[15]?.pressed || axisX > 0.6) {
      this.shopPadCooldown = now + 260;
      this.stepShopSelection(1);
    } else if (pad.buttons[2]?.pressed) {
      this.shopPadCooldown = now + 320;
      this.shopPreview.playPreviewMove('punch');
    } else if (pad.buttons[3]?.pressed) {
      this.shopPadCooldown = now + 320;
      this.shopPreview.playPreviewMove('kick');
    }
  }

  private renderShop(s: GameSnapshot): void {
    this.shopLastSnapshot = s;
    this.pollShopGamepad();
    this.shopHint.classList.toggle('hidden', !s.isNewPlayer);

    if (this.shopSelectedIdx >= s.roster.length) this.shopSelectedIdx = 0;
    const r = s.roster[this.shopSelectedIdx];
    const key = `${r.id}|${r.unlocked}|${s.chillar}|${s.selectedCharacters[0]}|${s.roster.map((x) => `${x.id}:${x.unlocked}`).join(',')}`;
    if (key === this.lastShopKey) return;
    this.lastShopKey = key;

    // Header above model
    this.shopName.textContent = r.name.toUpperCase();
    this.shopStyle.textContent = r.fightingStyle;
    this.shopDesc.textContent = r.description;

    // Open/update standalone 3D turntable preview
    this.shopPreview.open(r.id, !r.unlocked);

    // Animate horizontal stat bars filling smoothly on character switch
    const charChanged = r.id !== this.shopLastCharId;
    this.shopLastCharId = r.id;
    const statsList = [
      { label: 'SPEED', val: r.stats.speed },
      { label: 'POWER', val: r.stats.power },
      { label: 'DEFENSE', val: r.stats.defense },
      { label: 'HEALTH', val: r.stats.health },
    ];
    this.shopStats.innerHTML = statsList
      .map(
        (st) => `
        <div class="sbar-row">
          <span class="sbar-label">${st.label}</span>
          <div class="sbar-track"><i class="sbar-fill" style="width:${charChanged ? 0 : st.val * 10}%" data-target="${st.val * 10}"></i></div>
          <span class="sbar-num">${st.val}/10</span>
        </div>`,
      )
      .join('');
    if (charChanged) {
      requestAnimationFrame(() => {
        this.shopStats.querySelectorAll<HTMLElement>('.sbar-fill').forEach((el) => {
          el.style.width = `${el.dataset.target}%`;
        });
      });
    }

    // Price, balance & action button states
    const isEquipped = s.selectedCharacters[0] === r.id;
    this.shopPrice.textContent = r.starter ? 'STARTER · FREE' : `₹${r.price.toLocaleString()} ${ECONOMY_CONFIG.currencyName}`;
    if (this.shopBalanceAnimId === null) {
      this.shopDisplayBalance = s.chillar;
      this.shopBalance.textContent = `Balance: ₹${s.chillar.toLocaleString()} ${ECONOMY_CONFIG.currencyName}`;
    }
    this.shopStoryNote.textContent = r.storyUnlockChapter
      ? `Also unlocks in Story Chapter ${r.storyUnlockChapter}`
      : '';

    if (r.unlocked) {
      this.shopActionBtn.disabled = isEquipped;
      this.shopActionBtn.textContent = isEquipped ? 'EQUIPPED' : 'SELECT';
      this.shopActionBtn.className = `cta-btn shop-action-btn ${isEquipped ? 'equipped' : 'owned-select'}`;
    } else if (s.chillar >= r.price) {
      this.shopActionBtn.disabled = false;
      this.shopActionBtn.textContent = `BUY · ₹${r.price.toLocaleString()}`;
      this.shopActionBtn.className = 'cta-btn shop-action-btn';
    } else {
      const need = r.price - s.chillar;
      this.shopActionBtn.disabled = true;
      this.shopActionBtn.textContent = `NEED ₹${need.toLocaleString()} MORE`;
      this.shopActionBtn.className = 'cta-btn shop-action-btn disabled-btn';
    }

    // Scrollable thumbnail strip with lock & owned tick
    this.shopStrip.innerHTML = '';
    s.roster.forEach((entry, idx) => {
      const thumb = document.createElement('button');
      thumb.className = `shop-thumb ${idx === this.shopSelectedIdx ? 'active' : ''} ${entry.unlocked ? 'owned' : 'locked'}`;
      thumb.innerHTML = `
        <span class="swatch" style="background: linear-gradient(135deg, ${entry.shirtHex} 0%, ${entry.pantsHex} 60%, ${entry.accentHex} 100%)"></span>
        <span class="thumb-name">${entry.name}</span>
        <span class="thumb-mark">${entry.unlocked ? '✓' : '🔒'}</span>
      `;
      thumb.addEventListener('click', () => {
        this.shopSelectedIdx = idx;
        this.actions.onMenuHover();
        this.lastShopKey = '';
        this.renderShop(s);
      });
      this.shopStrip.appendChild(thumb);
    });
  }

  private renderStory(s: GameSnapshot): void {
    const key = s.storyChapters
      .map((c) => `${c.chapter}:${c.unlocked}:${c.completed}:${c.stars}:${c.bestTime ?? ''}`)
      .join(',');
    if (key === this.lastStoryKey) return;
    this.lastStoryKey = key;

    this.storyList.innerHTML = '';
    for (const ch of s.storyChapters) {
      const btn = document.createElement('button');
      btn.className = `story-item ${ch.completed ? 'completed' : ch.isCurrent ? 'current' : ch.unlocked ? 'open' : 'locked'}`;
      btn.disabled = !ch.unlocked;
      const unlockTag = ch.unlockCharacterName ? ` · Unlocks ${ch.unlockCharacterName}` : '';
      const starsStr = ch.completed ? '★'.repeat(ch.stars) + '☆'.repeat(3 - ch.stars) : '';
      const timeStr = ch.bestTime !== null ? ` · Best ${ch.bestTime}s` : '';
      const status = ch.completed ? 'REPLAY' : ch.isCurrent ? 'CONTINUE' : ch.unlocked ? 'PLAY' : 'LOCKED';
      btn.innerHTML = `
        <div class="story-num">CH ${ch.chapter}</div>
        <div class="story-meta">
          <strong>${ch.title} ${starsStr ? `<span class="stars">${starsStr}</span>` : ''}</strong>
          <small>${ch.stageName} · vs ${ch.opponentName} · +₹${ch.chillarReward}${unlockTag}${timeStr}</small>
        </div>
        <span class="asset-badge ${ch.completed ? 'loaded' : ch.unlocked ? 'price' : 'fallback'}">${status}</span>
      `;
      btn.addEventListener('click', () => this.actions.onStartStoryChapter(ch.chapter));
      this.storyList.appendChild(btn);
    }
  }

  render(s: GameSnapshot): void {
    const [f0, f1] = s.fighters;
    const p = s.phase;

    const isPressStart = p === 'pressStart';
    const isIntro = p === 'intro';
    const isBattle = p === 'roundIntro' || p === 'fighting' || p === 'roundOver' || p === 'matchOver';

    this.pressStartOverlay.classList.toggle('hidden', !isPressStart);
    this.introOverlay.classList.toggle('hidden', !isIntro);
    this.battleHud.classList.toggle('hidden', !isBattle);
    this.walletBar.classList.toggle('hidden', isPressStart || isIntro || (isBattle && !s.paused));
    this.walletAmount.textContent = s.chillar.toLocaleString();

    if (isIntro) {
      if (s.introCaption !== this.lastIntroCaption) {
        this.lastIntroCaption = s.introCaption;
        this.introCaptionEl.classList.remove('pop');
        void this.introCaptionEl.offsetWidth;
        this.introCaptionEl.classList.add('pop');
      }
      this.introCaptionEl.textContent = s.introCaption;
      this.introSubEl.textContent = s.introSubCaption;
      this.introLogoEl.classList.toggle('hidden', !s.introLogoSlam);
      this.introPerfTag.classList.toggle('hidden', !s.introSimplified);
    }

    this.dailyToast.classList.toggle('hidden', !s.dailyRewardToast || isPressStart || isIntro);
    if (s.dailyRewardToast) this.dailyToast.textContent = s.dailyRewardToast;

    this.errorToast.classList.toggle('hidden', !s.assetError);
    if (s.assetError) this.errorToast.textContent = s.assetError;

    this.titleOverlay.classList.toggle('hidden', p !== 'title');
    this.continueBtn.classList.toggle('hidden', !s.hasStoryProgress);
    if (s.hasStoryProgress) {
      this.continueBtn.textContent = `CONTINUE (CH ${s.currentChapter})`;
    }

    this.quickFightOverlay.classList.toggle('hidden', p !== 'quickFight');
    this.shopOverlay.classList.toggle('hidden', p !== 'shop');
    this.storyOverlay.classList.toggle('hidden', p !== 'storySelect');
    this.dialogueOverlay.classList.toggle('hidden', p !== 'dialoguePre' && p !== 'dialoguePost');
    this.rewardOverlay.classList.toggle('hidden', p !== 'reward');
    this.settingsOverlay.classList.toggle('hidden', p !== 'settings');
    this.pauseOverlay.classList.toggle('hidden', !s.paused || !isBattle);
    this.matchOverlay.classList.toggle('hidden', p !== 'matchOver' || s.gameMode !== 'practice');

    if (p === 'quickFight') this.renderQuickFight(s);
    if (p === 'shop') {
      if (!this.shopOpen) {
        this.shopOpen = true;
        this.lastShopKey = '';
      }
      this.renderShop(s);
    } else if (this.shopOpen) {
      this.shopOpen = false;
      this.shopPreview.close();
    }
    if (p === 'storySelect') this.renderStory(s);

    if ((p === 'dialoguePre' || p === 'dialoguePost') && s.dialogue) {
      const dlgKey = `${s.dialogue.title}|${s.dialogue.isPost}`;
      if (dlgKey !== this.lastDlgKey) {
        this.lastDlgKey = dlgKey;
        this.dlgTitle.textContent = s.dialogue.title;
        this.dlgLines.innerHTML = s.dialogue.lines
          .map((l) => `<p><b>${l.speaker}:</b> ${l.text}</p>`)
          .join('');
      }
    }

    if (p === 'reward' && s.lastReward) {
      const r = s.lastReward;
      const rwKey = `${r.won}|${r.total}|${r.unlockedCharacterName ?? ''}|${s.chillar}`;
      if (rwKey !== this.lastRewardKey) {
        this.lastRewardKey = rwKey;
        this.rewardTitle.textContent = r.won ? 'VICTORY!' : 'DEFEAT';
        this.rewardBody.innerHTML = `
          <div class="rw-row"><span>Rounds Won (${r.roundsWon})</span><b>+₹${r.roundWinChillar}</b></div>
          ${r.perfectRounds > 0 ? `<div class="rw-row"><span>Perfect Round Bonus (${r.perfectRounds})</span><b>+₹${r.perfectChillar}</b></div>` : ''}
          ${r.comboCount > 0 ? `<div class="rw-row"><span>Combo Bonus (${r.comboCount})</span><b>+₹${r.comboChillar}</b></div>` : ''}
          ${r.storyBonus > 0 ? `<div class="rw-row"><span>Story Reward</span><b>+₹${r.storyBonus}</b></div>` : ''}
          ${r.unlockedCharacterName ? `<div class="rw-unlock">NEW FIGHTER UNLOCKED: ${r.unlockedCharacterName.toUpperCase()}</div>` : ''}
          <div class="rw-total"><span>Total Earned</span><b>+₹${r.total} ${ECONOMY_CONFIG.currencyName}</b></div>
          <div class="rw-balance">Balance: ₹${s.chillar.toLocaleString()} ${ECONOMY_CONFIG.currencyName}</div>
        `;
      }
    }

    if (p === 'settings') {
      this.volMaster.value = String(s.masterVolume);
      this.volMusic.value = String(s.musicVolume);
      this.volSfx.value = String(s.sfxVolume);
      this.setMuteBtn.textContent = s.muted ? 'MUTED' : 'ON';
      this.setFpsBtn.textContent = s.showFps ? 'ON' : 'OFF';
      this.setSkipIntroBtn.textContent = s.skipIntro ? 'ON' : 'OFF';
      this.setCamSelect.value = s.cameraPreset;
      this.setDiffSelect.value = s.difficulty;
    }

    // Live CPU Debug Tuning Panel
    this.debugPanel.classList.toggle('hidden', !s.debugPanelOpen);
    if (s.debugPanelOpen) {
      this.dbgReaction.value = String(s.cpuTuning.reactionDelayMs);
      this.dbgBlock.value = String(Math.round(s.cpuTuning.blockChance * 100));
      this.dbgAggr.value = String(Math.round(s.cpuTuning.aggression * 100));
      this.dbgVals.textContent =
        `Delay ${s.cpuTuning.reactionDelayMs}ms · Blk ${Math.round(s.cpuTuning.blockChance * 100)}% · ` +
        `Agg ${Math.round(s.cpuTuning.aggression * 100)}% · Combo ${s.cpuTuning.maxComboLength} · ` +
        `HP ${s.cpuTuning.healthMultiplier}x · DMG ${s.cpuTuning.damageMultiplier}x`;
      this.dbgLogEl.innerHTML = s.cpuLog.map((l) => `<div>${l}</div>`).join('');
    }

    // Live Battle HUD
    this.p1Name.textContent = f0.name;
    this.p2Name.textContent =
      s.controlMode === 'dummy'
        ? `${f1.name} (DUMMY)`
        : s.controlMode === 'cpu'
          ? `${f1.name} (CPU)`
          : f1.name;

    this.p2HpFrame.classList.toggle('boss-frame', s.isBossFight);
    this.p2HpFrame.classList.toggle('boss-phase2', s.bossPhase2);

    const p1Pct = (f0.hp / f0.maxHp) * 100;
    const p2Pct = (f1.hp / f1.maxHp) * 100;
    this.p1TrailHp = p1Pct > this.p1TrailHp ? p1Pct : this.p1TrailHp + (p1Pct - this.p1TrailHp) * 0.14;
    this.p2TrailHp = p2Pct > this.p2TrailHp ? p2Pct : this.p2TrailHp + (p2Pct - this.p2TrailHp) * 0.14;

    this.p1Fill.style.width = `${p1Pct.toFixed(1)}%`;
    this.p1Trail.style.width = `${this.p1TrailHp.toFixed(1)}%`;
    this.p2Fill.style.width = `${p2Pct.toFixed(1)}%`;
    this.p2Trail.style.width = `${this.p2TrailHp.toFixed(1)}%`;
    this.p1Fill.classList.toggle('low', p1Pct <= 25);
    this.p2Fill.classList.toggle('low', p2Pct <= 25);

    this.p1Pips.forEach((el, i) => el.classList.toggle('won', i < f0.roundsWon));
    this.p2Pips.forEach((el, i) => el.classList.toggle('won', i < f1.roundsWon));

    this.p1Combo.textContent = f1.comboCount >= 2 ? `${f1.comboCount} HIT` : '';
    this.p2Combo.textContent = f0.comboCount >= 2 ? `${f0.comboCount} HIT` : '';

    this.roundTag.textContent =
      s.gameMode === 'practice'
        ? 'PRACTICE'
        : s.bossPhase2
          ? 'PHASE 2'
          : s.round >= 3
            ? 'FINAL ROUND'
            : `ROUND ${s.round}`;
    this.timerEl.textContent = String(s.timerSeconds).padStart(2, '0');
    this.timerEl.classList.toggle('urgent', s.timerSeconds <= 10 && p === 'fighting');

    const showAnnounce = isBattle && p !== 'matchOver' && s.announcement.length > 0;
    this.announcer.classList.toggle('hidden', !showAnnounce);
    if (showAnnounce) {
      if (s.announcement !== this.lastAnnouncement) {
        this.lastAnnouncement = s.announcement;
        this.announceMain.classList.remove('pop');
        void this.announceMain.offsetWidth;
        this.announceMain.classList.add('pop');
      }
      this.announceMain.textContent = s.announcement;
      this.announceSub.textContent = s.subAnnouncement;
    } else {
      this.lastAnnouncement = '';
    }

    if (p === 'matchOver' && s.winnerId !== null) {
      this.matchWinnerEl.textContent = `${s.fighters[s.winnerId].name} WINS`;
    }

    this.camBtn.textContent = `C: ${CAMERA_LABELS[s.cameraPreset] ?? s.cameraPreset.toUpperCase()}`;
    this.hitboxBtn.classList.toggle('active', s.showHitboxes);
    this.wireBtn.classList.toggle('active', s.showWireframe);
    this.skelBtn.classList.toggle('active', s.showSkeleton);
    this.aiDbgBtn.classList.toggle('active', s.debugPanelOpen);
    this.muteBtn.classList.toggle('active', s.muted);
    this.muteBtn.textContent = s.muted ? 'M: MUTED' : 'M: SFX';
    this.padBadge.classList.toggle('hidden', !(s.gamepadConnected[0] || s.gamepadConnected[1]));

    this.telemetryEl.classList.toggle('hidden', !s.showFps);
    if (s.showFps) {
      const p1Src = f0.telemetry.source.toUpperCase();
      const p2Src = f1.telemetry.source.toUpperCase();
      this.telemetryEl.textContent = `${s.fps} FPS · ${s.totalTriangles.toLocaleString()} TRIS · P1:${p1Src} P2:${p2Src}`;
    }
  }
}
