import * as THREE from 'three';
import {
  CAMERA_PRESET_ORDER,
  FIXED_DT,
  MAX_HEALTH,
  isAttackState,
  type CameraPreset,
  type ControlMode,
  type DebugFlags,
  type DialogueSnapshot,
  type GameMode,
  type GameSnapshot,
  type RewardBreakdownSnapshot,
  type RosterEntrySnapshot,
  type StoryChapterSnapshot,
} from '../systems/types.ts';
import { InputManager } from '../systems/inputSystem.ts';
import { stepFighterState } from '../systems/stateMachine.ts';
import { resolveCombat } from '../systems/combatSystem.ts';
import { RoundSystem } from '../systems/roundSystem.ts';
import { CameraSystem } from '../systems/cameraSystem.ts';
import { AudioManager } from '../audio/AudioManager.ts';
import { SparringAI } from '../systems/sparringAi.ts';
import { SaveSystem } from '../systems/saveSystem.ts';
import { generateRandomOpponent } from '../systems/randomOpponent.ts';
import { ECONOMY_CONFIG, calculateMatchReward } from '../config/economy.ts';
import { ROSTER } from '../config/roster.ts';
import { STORY_CHAPTERS, getStoryChapter } from '../config/story.ts';
import {
  resolveDifficultyConfig,
  type CpuDifficultyConfig,
  type DifficultySetting,
} from '../config/difficulty.ts';
import { Fighter, PLAYER_1_CONFIG, PLAYER_2_CONFIG } from '../entities/fighter.ts';
import { FighterView } from '../entities/fighterView.ts';
import { CharacterLoader, countSceneTriangles } from '../entities/characterLoader.ts';
import { getCharacterConfig } from '../data/characters.ts';
import { buildBathroomArena, type BathroomArena } from './bathroomArena.ts';
import { IntroSequence } from './introSequence.ts';
import { VFXSystem } from './vfxSystem.ts';

export interface GameEngineCallbacks {
  onSnapshot(snapshot: GameSnapshot): void;
}

/**
 * Orchestrates the complete SINGLES experience:
 * - Press-to-start audio unlock -> 16s skippable cinematic intro (auto-simplifies <30 FPS)
 * - AudioManager (master/music/SFX volumes, mute, OGG override + procedural variants)
 * - SaveSystem (SaveService + LocalStorageSaveService, immediate chapter save, visibilitychange/pagehide)
 * - Story Difficulty Progression (Ch 1–5 curves, pattern learning, Ch 5 Boss Phase 2, live tuning panel)
 * - Roster, Quick Fight, Practice, Shop, Random Opponents, Settings, Debug Tools
 */
export class GameEngine {
  private readonly callbacks: GameEngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly arena: BathroomArena;
  private readonly arenaTriangles: number;
  private readonly vfx: VFXSystem;
  private readonly loader: CharacterLoader;
  private readonly intro: IntroSequence;
  private readonly input = new InputManager();
  private readonly rounds = new RoundSystem();
  private readonly camSys = new CameraSystem();
  private readonly audio = new AudioManager();
  private readonly ai = new SparringAI();
  private readonly save = new SaveSystem();

  private readonly fighters: [Fighter, Fighter];
  private readonly views: [FighterView, FighterView];

  private gameMode: GameMode = 'quickFight';
  private controlMode: ControlMode = 'cpu';
  private randomOpponentEnabled = false;
  private selectedStoryChapter = 1;
  private activeDialogue: DialogueSnapshot | null = null;
  private lastReward: RewardBreakdownSnapshot | null = null;
  private opponentLabel = 'Mukil';
  private isBossFight = false;
  private bossPhase2Triggered = false;
  private cpuOverride: Partial<CpuDifficultyConfig> = {};
  private debugPanelOpen = false;

  // Per-match reward & time tracking
  private matchElapsedSec = 0;
  private perfectRoundsWon = 0;
  private totalPlayerDamageTaken = 0;
  private qualifyingCombos = 0;
  private comboAwardedThisBurst = false;
  private matchRewardSettled = false;

  private introCaption = '';
  private introSubCaption = '';
  private introLogoSlam = false;
  private introSimplified = false;

  private paused = false;
  private readonly debug: DebugFlags = {
    showHitboxes: false,
    showWireframe: false,
    showSkeleton: false,
  };
  private showFps = true;
  private hitStopFrames = 0;
  private slowMoFrames = 0;

  private fpsSamples = 0;
  private fpsAccumSec = 0;
  private currentFps = 60;
  private lastPerfLogSec = 0;
  private assetError: string | null = null;
  private assetErrorFrames = 0;
  private dailyRewardToast: string | null = null;
  private dailyToastFrames = 0;

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private accumulator = 0;
  private elapsedSec = 0;
  private snapshotTick = 0;
  private onResizeBound: () => void;
  private onUtilityKeyBound: (e: KeyboardEvent) => void;
  private onPointerUnlockBound: () => void;
  private onVisibilityBound: () => void;
  private onPageHideBound: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: GameEngineCallbacks) {
    this.callbacks = callbacks;

    // Apply persisted settings
    const s = this.save.data.settings;
    this.audio.setVolumes({
      masterVolume: s.masterVolume,
      musicVolume: s.musicVolume,
      sfxVolume: s.sfxVolume,
      muted: s.muted,
    });
    this.camSys.setPreset(s.cameraPreset);
    this.showFps = s.showFps;
    this.selectedStoryChapter = this.save.data.currentChapter;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1f2e2d);
    this.scene.fog = new THREE.FogExp2(0x283835, 0.042);

    this.camera = new THREE.PerspectiveCamera(
      39,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      60,
    );

    this.arena = buildBathroomArena();
    this.scene.add(this.arena.group);
    this.arenaTriangles = countSceneTriangles(this.arena.group);

    this.vfx = new VFXSystem();
    this.scene.add(this.vfx.group);

    this.loader = new CharacterLoader(this.renderer, (path, message) => {
      this.assetError = `Failed to load ${path} (${message})`;
      this.assetErrorFrames = 60 * 8;
      this.emitSnapshot();
    });

    this.intro = new IntroSequence(this.loader);
    this.scene.add(this.intro.group);

    this.fighters = [new Fighter(PLAYER_1_CONFIG), new Fighter(PLAYER_2_CONFIG)];
    this.views = [new FighterView(this.fighters[0]), new FighterView(this.fighters[1])];
    for (const v of this.views) {
      this.scene.add(v.root);
      this.scene.add(v.debugGroup);
    }

    this.onResizeBound = () => this.handleResize();
    this.onVisibilityBound = () => {
      if (document.visibilityState === 'hidden') this.save.save();
    };
    this.onPageHideBound = () => {
      this.save.save();
    };

    this.onUtilityKeyBound = (e: KeyboardEvent) => {
      this.audio.unlock();
      if (e.repeat) return;

      // Press-any-key gate unlocks audio and launches intro (or menu if skipIntro)
      if (this.rounds.phase === 'pressStart') {
        this.beginFromPressStart();
        return;
      }
      // Skip intro with any key
      if (this.rounds.phase === 'intro') {
        this.skipIntro();
        return;
      }

      // Let Shop handle A/D/arrows/J/K/1/2 smoothly instead of gameplay toggles
      if (this.rounds.phase === 'shop') {
        if (e.code === 'Escape') this.goToTitle();
        else if (e.code === 'KeyM') this.toggleMute();
        return;
      }

      if (e.code === 'KeyH') this.toggleHitboxes();
      else if (e.code === 'KeyV') this.toggleWireframe();
      else if (e.code === 'KeyB') this.toggleSkeleton();
      else if (e.code === 'KeyT') this.toggleDebugPanel();
      else if (e.code === 'KeyC') this.cycleCameraPreset();
      else if (e.code === 'KeyM') this.toggleMute();
      else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.rounds.phase === 'fighting' || this.rounds.phase === 'roundIntro') {
          this.togglePause();
        }
      } else if (e.code === 'KeyR') {
        if (this.rounds.phase === 'matchOver' || this.paused) {
          this.rematch();
        }
      }
    };

    this.onPointerUnlockBound = () => {
      this.audio.unlock();
    };
  }

  start(): void {
    this.input.attach();
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onUtilityKeyBound);
    window.addEventListener('pointerdown', this.onPointerUnlockBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
    window.addEventListener('pagehide', this.onPageHideBound);

    // Start at Press Any Key screen (or skip straight to Main Menu if opted in)
    this.rounds.setPhase('pressStart');
    this.setFightersVisible(false);

    const daily = this.save.claimDailyLogin();
    if (daily > 0) {
      this.dailyRewardToast = `Daily Login Bonus: +${daily} ${ECONOMY_CONFIG.currencyName}!`;
      this.dailyToastFrames = 60 * 7;
    }

    this.lastTimeMs = performance.now();
    this.emitSnapshot();
    const tick = (nowMs: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (nowMs - this.lastTimeMs) / 1000;
      this.lastTimeMs = nowMs;
      const dt = Math.min(rawDt, 0.05);

      this.fpsSamples += 1;
      this.fpsAccumSec += rawDt;
      if (this.fpsAccumSec >= 0.5) {
        this.currentFps = Math.round(this.fpsSamples / Math.max(0.001, this.fpsAccumSec));
        this.fpsSamples = 0;
        this.fpsAccumSec = 0;
      }

      if (this.elapsedSec - this.lastPerfLogSec >= 10) {
        this.lastPerfLogSec = this.elapsedSec;
        console.info(
          `[Perf] ${this.currentFps} FPS | Total tris: ${this.getTotalTriangles().toLocaleString()} ` +
            `| Cached models: ${this.loader.getCachedModelCount()}`,
        );
      }

      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.fixedStep();
        this.accumulator -= FIXED_DT;
      }

      this.renderFrame(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    this.save.save();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.detach();
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onUtilityKeyBound);
    window.removeEventListener('pointerdown', this.onPointerUnlockBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    window.removeEventListener('pagehide', this.onPageHideBound);
    this.intro.stop();
    this.audio.stopMenuMusic();
    this.loader.dispose();
    this.arena.dispose();
    this.renderer.dispose();
  }

  private setFightersVisible(visible: boolean): void {
    this.views[0].root.visible = visible;
    this.views[1].root.visible = visible;
  }

  private async syncActiveModels(): Promise<void> {
    const keepPaths = [
      this.fighters[0].character.modelPath,
      this.fighters[1].character.modelPath,
    ];
    await Promise.all([
      this.views[0].loadCharacterModel(this.loader),
      this.views[1].loadCharacterModel(this.loader),
    ]);
    await this.loader.releaseUnusedModels(keepPaths);
    this.emitSnapshot();
  }

  private getTotalTriangles(): number {
    return (
      this.arenaTriangles +
      this.views[0].getTelemetry().triangles +
      this.views[1].getTelemetry().triangles
    );
  }

  // --- Intro & Menu ---
  beginFromPressStart(): void {
    this.audio.unlock();
    this.audio.play('menuClick');
    if (this.save.data.settings.skipIntro) {
      this.goToTitle();
    } else {
      this.replayIntro();
    }
  }

  replayIntro(): void {
    this.audio.unlock();
    this.paused = false;
    this.setFightersVisible(false);
    this.arena.setMood('golden');
    this.intro.start();
    this.rounds.setPhase('intro');
    this.emitSnapshot();
  }

  skipIntro(): void {
    this.intro.stop();
    this.audio.play('menuClick');
    this.goToTitle();
  }

  goToTitle(): void {
    this.paused = false;
    this.activeDialogue = null;
    this.isBossFight = false;
    this.bossPhase2Triggered = false;
    this.arena.setMood('afternoon');
    this.setFightersVisible(true);
    this.fighters[0].maxHpOverride = MAX_HEALTH;
    this.fighters[1].maxHpOverride = MAX_HEALTH;
    this.fighters[0].resetForMatch();
    this.fighters[1].resetForMatch();
    this.rounds.returnToTitle();
    this.audio.startMenuMusic();
    void this.syncActiveModels();
    this.emitSnapshot();
  }

  continueStory(): void {
    this.audio.play('menuClick');
    this.startStoryChapter(this.save.data.currentChapter);
  }

  openQuickFight(): void {
    this.audio.play('menuClick');
    this.gameMode = 'quickFight';
    this.paused = false;
    this.activeDialogue = null;
    this.arena.setMood('afternoon');
    if (this.controlMode === 'dummy') this.controlMode = 'cpu';
    this.rounds.setPhase('quickFight');
    this.emitSnapshot();
  }

  openStorySelect(): void {
    this.audio.play('menuClick');
    this.gameMode = 'story';
    this.paused = false;
    this.activeDialogue = null;
    this.rounds.setPhase('storySelect');
    this.emitSnapshot();
  }

  openShop(): void {
    this.audio.play('menuClick');
    this.paused = false;
    this.activeDialogue = null;
    this.rounds.setPhase('shop');
    this.emitSnapshot();
  }

  openSettings(): void {
    this.audio.play('menuClick');
    this.paused = false;
    this.rounds.setPhase('settings');
    this.emitSnapshot();
  }

  openPractice(dummyMode: 'dummy' | 'cpu'): void {
    this.audio.play('menuClick');
    this.gameMode = 'practice';
    this.controlMode = dummyMode;
    this.isBossFight = false;
    this.fighters[0].maxHpOverride = MAX_HEALTH;
    this.fighters[1].maxHpOverride = MAX_HEALTH;
    this.arena.setMood('afternoon');
    this.setFightersVisible(true);
    this.applyActiveDifficulty(2);
    this.startMatchInternal();
  }

  playMenuHover(): void {
    this.audio.play('menuHover');
  }

  // --- Selection & Shop ---
  setControlMode(mode: ControlMode): void {
    this.audio.play('menuClick');
    this.controlMode = mode;
    this.emitSnapshot();
  }

  selectCharacter(playerId: 0 | 1, characterId: string): void {
    if (playerId === 0 && !this.save.isUnlocked(characterId)) return;
    this.audio.play('menuClick');
    if (playerId === 1) this.randomOpponentEnabled = false;

    const cfg = getCharacterConfig(characterId);
    const sameAsP1 = playerId === 1 && cfg.id === this.fighters[0].character.id;
    const appearance = sameAsP1
      ? generateRandomOpponent(this.fighters[0].palette.shirtColor, { baseCharacterId: cfg.id })
      : undefined;

    this.fighters[playerId].applyCharacter(cfg, {
      customName: sameAsP1 ? `${cfg.displayName} (Rival)` : cfg.displayName,
      appearance,
    });
    if (playerId === 1) this.opponentLabel = this.fighters[1].name;
    void this.syncActiveModels();
    this.emitSnapshot();
  }

  toggleRandomOpponent(enabled: boolean): void {
    this.audio.play('menuClick');
    this.randomOpponentEnabled = enabled;
    if (enabled) {
      const opp = generateRandomOpponent(this.fighters[0].palette.shirtColor);
      this.fighters[1].applyCharacter(getCharacterConfig(opp.baseCharacter.id), {
        customName: `${opp.baseCharacter.displayName} (Rnd)`,
        appearance: opp,
      });
      this.opponentLabel = 'RANDOM';
      void this.syncActiveModels();
    } else {
      this.opponentLabel = this.fighters[1].name;
    }
    this.emitSnapshot();
  }

  buyCharacter(characterId: string): void {
    const res = this.save.buyCharacter(characterId);
    if (res.ok) {
      this.audio.play('purchase');
      const cfg = getCharacterConfig(characterId);
      this.dailyRewardToast = `Unlocked ${cfg.displayName}!`;
      this.dailyToastFrames = 60 * 4;
    }
    this.emitSnapshot();
  }

  // --- Story Mode & Difficulty ---
  private applyActiveDifficulty(chapterNum: number): CpuDifficultyConfig {
    const diff = resolveDifficultyConfig(
      chapterNum,
      this.save.data.settings.difficulty,
      this.cpuOverride,
    );
    this.ai.setDifficulty(diff);
    return diff;
  }

  startStoryChapter(chapterNum: number): void {
    if (!this.save.isChapterUnlocked(chapterNum)) return;
    const ch = getStoryChapter(chapterNum);
    if (!ch) return;

    this.audio.play('menuClick');
    this.gameMode = 'story';
    this.controlMode = 'cpu';
    this.selectedStoryChapter = chapterNum;
    this.arena.setMood(ch.stageMood);
    this.setFightersVisible(true);

    const diff = this.applyActiveDifficulty(chapterNum);
    this.isBossFight = Boolean(diff.isBoss);
    this.bossPhase2Triggered = false;

    if (!this.save.isUnlocked(this.fighters[0].character.id)) {
      this.fighters[0].applyCharacter(getCharacterConfig('remy'));
    }

    const oppCfg = getCharacterConfig(ch.opponentId);
    const appearance = ch.useRandomLook
      ? generateRandomOpponent(this.fighters[0].palette.shirtColor, { baseCharacterId: ch.opponentId })
      : undefined;
    this.fighters[1].applyCharacter(oppCfg, {
      customName: this.isBossFight ? `${oppCfg.displayName} [BOSS]` : oppCfg.displayName,
      appearance,
    });
    // Scale boss/chapter HP & damage multipliers
    this.fighters[0].maxHpOverride = MAX_HEALTH;
    this.fighters[1].maxHpOverride = Math.round(MAX_HEALTH * diff.healthMultiplier);
    this.fighters[1].powerMult = diff.damageMultiplier;
    this.fighters[1].speedMult = diff.speedMultiplier;

    this.opponentLabel = oppCfg.displayName;
    void this.syncActiveModels();

    this.activeDialogue = {
      title: this.isBossFight
        ? `BOSS FIGHT · Chapter ${ch.chapter}: ${ch.title}`
        : `Chapter ${ch.chapter}: ${ch.title}`,
      lines: ch.preFightDialogue,
      isPost: false,
    };
    this.rounds.setPhase('dialoguePre');
    this.emitSnapshot();
  }

  advanceDialogue(): void {
    this.audio.play('menuClick');
    if (this.rounds.phase === 'dialoguePre') {
      this.activeDialogue = null;
      this.startMatchInternal();
      return;
    }
    if (this.rounds.phase === 'dialoguePost') {
      this.activeDialogue = null;
      this.rounds.setPhase('reward');
      this.emitSnapshot();
    }
  }

  startQuickFight(): void {
    this.audio.play('menuClick');
    this.gameMode = 'quickFight';
    this.isBossFight = false;
    this.fighters[0].maxHpOverride = MAX_HEALTH;
    this.fighters[1].maxHpOverride = MAX_HEALTH;
    this.arena.setMood('afternoon');
    this.setFightersVisible(true);
    this.applyActiveDifficulty(3);
    if (this.randomOpponentEnabled) {
      const opp = generateRandomOpponent(this.fighters[0].palette.shirtColor);
      this.fighters[1].applyCharacter(getCharacterConfig(opp.baseCharacter.id), {
        customName: `${opp.baseCharacter.displayName} (Rnd)`,
        appearance: opp,
      });
    }
    void this.syncActiveModels();
    this.startMatchInternal();
  }

  rematch(): void {
    if (this.gameMode === 'story') {
      this.startStoryChapter(this.selectedStoryChapter);
    } else if (this.gameMode === 'practice') {
      this.startMatchInternal();
    } else {
      this.startQuickFight();
    }
  }

  private startMatchInternal(): void {
    this.audio.unlock();
    this.audio.stopMenuMusic();
    this.paused = false;
    this.hitStopFrames = 0;
    this.slowMoFrames = 0;
    this.matchElapsedSec = 0;
    this.perfectRoundsWon = 0;
    this.totalPlayerDamageTaken = 0;
    this.qualifyingCombos = 0;
    this.comboAwardedThisBurst = false;
    this.matchRewardSettled = false;
    this.bossPhase2Triggered = false;
    this.lastReward = null;
    this.input.reset();
    this.ai.reset();
    this.fighters[0].resetForMatch();
    this.fighters[1].resetForMatch();
    this.rounds.startMatch();
    this.camSys.reset();
    this.emitSnapshot();
  }

  // --- Settings & Debug ---
  setCameraPreset(preset: CameraPreset): void {
    this.camSys.setPreset(preset);
    this.save.data.settings.cameraPreset = preset;
    this.save.save();
    this.emitSnapshot();
  }

  cycleCameraPreset(): void {
    const idx = CAMERA_PRESET_ORDER.indexOf(this.camSys.preset);
    this.setCameraPreset(CAMERA_PRESET_ORDER[(idx + 1) % CAMERA_PRESET_ORDER.length]);
  }

  setDifficultySetting(setting: DifficultySetting): void {
    this.save.data.settings.difficulty = setting;
    this.save.save();
    this.applyActiveDifficulty(this.selectedStoryChapter);
    this.emitSnapshot();
  }

  setVolume(channel: 'master' | 'music' | 'sfx', val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    if (channel === 'master') {
      this.save.data.settings.masterVolume = clamped;
      this.audio.setVolumes({ masterVolume: clamped });
    } else if (channel === 'music') {
      this.save.data.settings.musicVolume = clamped;
      this.audio.setVolumes({ musicVolume: clamped });
    } else {
      this.save.data.settings.sfxVolume = clamped;
      this.audio.setVolumes({ sfxVolume: clamped });
    }
    this.save.save();
    this.emitSnapshot();
  }

  toggleSkipIntro(): void {
    this.save.data.settings.skipIntro = !this.save.data.settings.skipIntro;
    this.save.save();
    this.emitSnapshot();
  }

  updateCpuTuning(partial: Partial<CpuDifficultyConfig>): void {
    this.cpuOverride = { ...this.cpuOverride, ...partial };
    this.applyActiveDifficulty(this.selectedStoryChapter);
    this.emitSnapshot();
  }

  toggleDebugPanel(): void {
    this.debugPanelOpen = !this.debugPanelOpen;
    this.emitSnapshot();
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.emitSnapshot();
  }

  toggleHitboxes(): void {
    this.debug.showHitboxes = !this.debug.showHitboxes;
    this.emitSnapshot();
  }

  toggleWireframe(): void {
    this.debug.showWireframe = !this.debug.showWireframe;
    this.emitSnapshot();
  }

  toggleSkeleton(): void {
    this.debug.showSkeleton = !this.debug.showSkeleton;
    this.emitSnapshot();
  }

  toggleFps(): void {
    this.showFps = !this.showFps;
    this.save.data.settings.showFps = this.showFps;
    this.save.save();
    this.emitSnapshot();
  }

  toggleMute(): void {
    const muted = this.audio.toggleMute();
    this.save.data.settings.muted = muted;
    this.save.save();
    this.emitSnapshot();
  }

  resetSaveProgress(): void {
    this.save.resetAll();
    this.selectedStoryChapter = 1;
    this.fighters[0].applyCharacter(getCharacterConfig('remy'));
    this.fighters[1].applyCharacter(getCharacterConfig('mukil'));
    this.dailyRewardToast = 'Progress reset. Remy is your starter fighter!';
    this.dailyToastFrames = 60 * 4;
    void this.syncActiveModels();
    this.emitSnapshot();
  }

  private settleMatchRewards(winnerId: 0 | 1 | null): void {
    if (this.matchRewardSettled || this.gameMode === 'practice') return;
    this.matchRewardSettled = true;

    const p1Won = winnerId === 0;
    this.save.data.totalMatches += 1;
    if (p1Won) this.save.data.totalWins += 1;

    let storyBonus = 0;
    let unlockedCharacterName: string | null = null;

    if (this.gameMode === 'story' && p1Won) {
      const ch = getStoryChapter(this.selectedStoryChapter);
      if (ch) {
        const stars =
          this.totalPlayerDamageTaken === 0
            ? 3
            : this.fighters[1].roundsWon === 0
              ? 2
              : 1;
        // Save IMMEDIATELY before showing reward screen!
        const { firstClear } = this.save.completeChapter(ch.chapter, {
          unlockCharacterId: ch.unlockCharacterId,
          elapsedSeconds: this.matchElapsedSec,
          stars,
        });

        storyBonus = firstClear
          ? ch.chillarReward
          : Math.round(ch.chillarReward * ECONOMY_CONFIG.replayRewardRatio);

        if (firstClear && ch.unlockCharacterId) {
          unlockedCharacterName = getCharacterConfig(ch.unlockCharacterId).displayName;
        }
      }
    }

    const breakdown = calculateMatchReward({
      roundsWon: this.fighters[0].roundsWon,
      perfectRounds: this.perfectRoundsWon,
      qualifyingCombos: this.qualifyingCombos,
      storyBonus,
    });

    if (breakdown.total > 0) {
      this.save.addChillar(breakdown.total);
      this.audio.play('chillarEarned');
    } else {
      this.save.save();
    }

    if (p1Won) this.audio.play('victoryCheer');

    this.lastReward = {
      won: p1Won,
      roundsWon: breakdown.roundsWon,
      roundWinChillar: breakdown.roundWinChillar,
      perfectRounds: breakdown.perfectRounds,
      perfectChillar: breakdown.perfectChillar,
      comboCount: breakdown.comboCount,
      comboChillar: breakdown.comboChillar,
      storyBonus: breakdown.storyBonus,
      total: breakdown.total,
      unlockedCharacterName,
    };
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private fixedStep(): void {
    if (this.paused) return;

    this.elapsedSec += FIXED_DT;
    this.snapshotTick += 1;
    if (this.assetErrorFrames > 0) {
      this.assetErrorFrames -= 1;
      if (this.assetErrorFrames === 0) this.assetError = null;
    }
    if (this.dailyToastFrames > 0) {
      this.dailyToastFrames -= 1;
      if (this.dailyToastFrames === 0) this.dailyRewardToast = null;
    }

    // --- Cinematic Intro Mode ---
    if (this.rounds.phase === 'intro') {
      const introState = this.intro.step(FIXED_DT, this.currentFps);
      this.introCaption = introState.caption;
      this.introSubCaption = introState.subCaption;
      this.introLogoSlam = introState.logoSlam;
      if (introState.simplified && !this.introSimplified) {
        this.introSimplified = true;
        this.renderer.setPixelRatio(1);
      }
      if (introState.beatTriggered) this.audio.play('introBeat');
      if (introState.logoTriggered) this.audio.play('logoSlam');
      if (introState.finished) {
        this.goToTitle();
        return;
      }
      if (this.snapshotTick % 4 === 0) this.emitSnapshot();
      return;
    }

    const [f0, f1] = this.fighters;

    if (this.hitStopFrames > 0) {
      this.hitStopFrames -= 1;
      const camMode = this.rounds.phase === 'roundOver' ? 'ko' : 'fighting';
      this.camSys.step(f0.sim.x, f0.sim.y, f1.sim.x, f1.sim.y, camMode, FIXED_DT * 0.45);
      if (this.snapshotTick % 4 === 0) this.emitSnapshot();
      return;
    }

    if (this.slowMoFrames > 0) {
      this.slowMoFrames -= 1;
      if (this.slowMoFrames % 2 === 0) {
        this.camSys.step(f0.sim.x, f0.sim.y, f1.sim.x, f1.sim.y, 'ko', FIXED_DT * 0.5);
        return;
      }
    }

    if (this.rounds.canFight) {
      this.matchElapsedSec += FIXED_DT;
    }

    const p1Input = this.input.samplePlayer(0, f0.sim.facing);
    let p2Override;
    if (this.controlMode === 'dummy') {
      p2Override = this.ai.sampleDummy();
    } else if (this.controlMode === 'cpu' && this.rounds.canFight) {
      p2Override = this.ai.sampleCpu(f1.sim, f0.sim);
    }
    const p2Input = this.input.samplePlayer(1, f1.sim.facing, p2Override);

    const allowControl = this.rounds.canFight;
    const f0Threat = isAttackState(f1.sim.state) && Math.abs(f1.sim.x - f0.sim.x) < 2.25;
    const f1Threat = isAttackState(f0.sim.state) && Math.abs(f0.sim.x - f1.sim.x) < 2.25;

    const r0 = stepFighterState(f0.sim, p1Input, f1.sim.x, f0Threat, allowControl, f0.speedMult);
    const r1 = stepFighterState(f1.sim, p2Input, f0.sim.x, f1Threat, allowControl, f1.speedMult);

    if (r0.startedAttack || r1.startedAttack) this.audio.play('whoosh');
    if (r0.landed) this.vfx.spawnFloorSplash(f0.sim.x);
    if (r1.landed) this.vfx.spawnFloorSplash(f1.sim.x);

    if (f1.sim.comboCount === 0) this.comboAwardedThisBurst = false;

    if (this.rounds.canFight) {
      const combat = resolveCombat(
        {
          id: 0,
          sim: f0.sim,
          roundsWon: f0.roundsWon,
          backHeld: p1Input.intent.back,
          guardHeld: p1Input.raw.guard,
          powerMult: f0.powerMult,
          defenseMult: f0.defenseMult,
        },
        {
          id: 1,
          sim: f1.sim,
          roundsWon: f1.roundsWon,
          backHeld: p2Input.intent.back,
          guardHeld: p2Input.raw.guard,
          powerMult: f1.powerMult,
          defenseMult: f1.defenseMult,
        },
      );

      if (combat.maxHitStop > 0) this.hitStopFrames = combat.maxHitStop;

      if (!this.comboAwardedThisBurst && f1.sim.comboCount >= ECONOMY_CONFIG.comboThreshold) {
        this.qualifyingCombos += 1;
        this.comboAwardedThisBurst = true;
      }

      // Chapter 5 Boss Phase 2 mood shift below 40% HP
      if (this.isBossFight && this.ai.isBossPhase2() && !this.bossPhase2Triggered) {
        this.bossPhase2Triggered = true;
        this.arena.setMood('finale');
        this.camSys.triggerImpact(f1.sim.x, 1.3, 1.8, 0.45);
        this.audio.play('logoSlam');
      }

      for (const ev of combat.events) {
        if (ev.defenderId === 0) this.totalPlayerDamageTaken += ev.damage;
        this.camSys.triggerImpact(ev.x, ev.y, ev.zoomImpulse, ev.shakeIntensity);

        if (ev.type === 'block') {
          this.vfx.spawnBlock(ev.x, ev.y);
          this.audio.play('block');
        } else if (ev.type === 'ko') {
          this.vfx.spawnHit(ev.x, ev.y, true, true);
          this.audio.play('hitStopImpact');
          this.audio.play('ko');
          this.slowMoFrames = 48;
        } else if (ev.type === 'hit') {
          this.vfx.spawnHit(ev.x, ev.y, ev.attack !== 'lightPunch', false);
          this.audio.play(ev.attack);
          this.audio.play('hitLanded');
          if (ev.attack !== 'lightPunch') this.audio.play('hitStopImpact');
        }
      }
    }

    const roundOutcome = this.rounds.step(f0.sim.hp, f1.sim.hp, [f0.name, f1.name]);
    f0.roundsWon = this.rounds.roundsWon[0];
    f1.roundsWon = this.rounds.roundsWon[1];

    for (const ev of roundOutcome.events) {
      if (ev.type === 'fight') this.audio.play('roundStartBell');
      if (ev.type === 'ko' || ev.type === 'timeOver') {
        this.audio.play('roundEnd');
        if (ev.winnerId === 0 && f0.sim.hp >= f0.sim.maxHp) {
          this.perfectRoundsWon += 1;
        }
      }
      if (ev.type === 'matchWin') {
        this.audio.play('roundEnd');
        this.settleMatchRewards(ev.winnerId);
        if (this.gameMode === 'story' && ev.winnerId === 0) {
          const ch = getStoryChapter(this.selectedStoryChapter);
          if (ch) {
            this.activeDialogue = {
              title: `Victory · Chapter ${ch.chapter}`,
              lines: ch.postFightDialogue,
              isPost: true,
            };
            this.rounds.setPhase('dialoguePost');
          }
        } else if (this.gameMode === 'quickFight' || this.gameMode === 'story') {
          this.rounds.setPhase('reward');
        }
      }
    }

    if (roundOutcome.resetPositions) {
      f0.resetForRound();
      f1.resetForRound();
      this.input.reset();
      this.ai.reset();
      this.hitStopFrames = 0;
      this.slowMoFrames = 0;
      this.comboAwardedThisBurst = false;
    }

    const menuPhases = new Set([
      'pressStart',
      'title',
      'charSelect',
      'quickFight',
      'storySelect',
      'shop',
      'settings',
      'dialoguePre',
      'dialoguePost',
      'reward',
    ]);
    const camMode = menuPhases.has(this.rounds.phase)
      ? 'title'
      : this.rounds.phase === 'roundIntro'
        ? 'intro'
        : this.rounds.phase === 'roundOver'
          ? 'ko'
          : this.rounds.phase === 'matchOver'
            ? 'matchOver'
            : 'fighting';
    this.camSys.step(f0.sim.x, f0.sim.y, f1.sim.x, f1.sim.y, camMode, FIXED_DT);

    if (this.snapshotTick % 6 === 0 || roundOutcome.events.length > 0) {
      this.emitSnapshot();
    }
  }

  private renderFrame(dt: number): void {
    this.arena.update(this.elapsedSec);
    this.vfx.update(dt);

    if (this.rounds.phase === 'intro') {
      const is = this.intro.step(0, this.currentFps);
      const sx = is.shake > 0 ? Math.sin(this.elapsedSec * 90) * is.shake : 0;
      const sy = is.shake > 0 ? Math.cos(this.elapsedSec * 120) * is.shake * 0.7 : 0;
      this.camera.position.set(is.camPos.x + sx, is.camPos.y + sy, is.camPos.z);
      if (Math.abs(this.camera.fov - is.camFov) > 0.01) {
        this.camera.fov = is.camFov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(is.camLook);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const p0Taunt =
      this.rounds.phase === 'roundIntro' ||
      (this.rounds.phase === 'matchOver' && this.rounds.matchWinnerId === 0);
    const p1Taunt =
      this.rounds.phase === 'roundIntro' ||
      (this.rounds.phase === 'matchOver' && this.rounds.matchWinnerId === 1);

    this.views[0].update(this.elapsedSec, this.debug, dt, p0Taunt);
    this.views[1].update(this.elapsedSec, this.debug, dt, p1Taunt);

    const cs = this.camSys.state;
    this.camera.position.set(cs.posX + cs.shakeOffsetX, cs.posY + cs.shakeOffsetY, cs.posZ);
    if (Math.abs(this.camera.fov - cs.fov) > 0.01) {
      this.camera.fov = cs.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(cs.lookX, cs.lookY, cs.lookZ);
    this.camera.rotation.z += cs.roll;

    this.renderer.render(this.scene, this.camera);
  }

  private toHex(n: number): string {
    return `#${n.toString(16).padStart(6, '0')}`;
  }

  private emitSnapshot(): void {
    const [f0, f1] = this.fighters;
    const roster: RosterEntrySnapshot[] = ROSTER.map((c) => ({
      id: c.id,
      name: c.displayName,
      fightingStyle: c.fightingStyle,
      tagline: `SPD ${c.stats.speed} · PWR ${c.stats.power} · DEF ${c.stats.defense}`,
      description: c.description,
      modelPath: c.modelPath,
      accentHex: this.toHex(c.fallbackPalette.accentColor),
      shirtHex: this.toHex(c.fallbackPalette.shirtColor),
      pantsHex: this.toHex(c.fallbackPalette.pantsColor),
      price: c.price,
      starter: c.starter,
      unlocked: this.save.isUnlocked(c.id),
      storyUnlockChapter: c.storyUnlockChapter,
      stats: c.stats,
      source: this.loader.getAvailability(c.modelPath),
    }));

    const storyChapters: StoryChapterSnapshot[] = STORY_CHAPTERS.map((ch) => {
      const rec = this.save.data.chapters[ch.chapter];
      return {
        chapter: ch.chapter,
        title: ch.title,
        stageName: ch.stageName,
        opponentName: getCharacterConfig(ch.opponentId).displayName,
        chillarReward: ch.chillarReward,
        unlockCharacterName: ch.unlockCharacterId
          ? getCharacterConfig(ch.unlockCharacterId).displayName
          : null,
        unlocked: this.save.isChapterUnlocked(ch.chapter),
        completed: Boolean(rec?.completed),
        bestTime: rec?.bestTime ?? null,
        stars: rec?.stars ?? 0,
        isCurrent: ch.chapter === this.save.data.currentChapter && !rec?.completed,
      };
    });

    const curDiff = this.ai.getDifficulty();

    this.callbacks.onSnapshot({
      phase: this.rounds.phase,
      gameMode: this.gameMode,
      controlMode: this.controlMode,
      cameraPreset: this.camSys.preset,
      round: this.rounds.round,
      timerSeconds: this.rounds.timerSeconds,
      announcement: this.rounds.announcement,
      subAnnouncement: this.rounds.subAnnouncement,
      winnerId: this.rounds.matchWinnerId,
      paused: this.paused,
      showHitboxes: this.debug.showHitboxes,
      showWireframe: this.debug.showWireframe,
      showSkeleton: this.debug.showSkeleton,
      showFps: this.showFps,
      skipIntro: this.save.data.settings.skipIntro,
      muted: this.audio.muted,
      masterVolume: this.save.data.settings.masterVolume,
      musicVolume: this.save.data.settings.musicVolume,
      sfxVolume: this.save.data.settings.sfxVolume,
      difficulty: this.save.data.settings.difficulty,
      hasStoryProgress: this.save.hasStoryProgress(),
      highestChapterCompleted: this.save.data.highestChapterCompleted,
      currentChapter: this.save.data.currentChapter,
      isBossFight: this.isBossFight,
      bossPhase2: this.bossPhase2Triggered,
      introCaption: this.introCaption,
      introSubCaption: this.introSubCaption,
      introLogoSlam: this.introLogoSlam,
      introSimplified: this.introSimplified,
      debugPanelOpen: this.debugPanelOpen,
      cpuLog: [...this.ai.decisionLog],
      cpuTuning: {
        reactionDelayMs: curDiff.reactionDelayMs,
        blockChance: curDiff.blockChance,
        aggression: curDiff.aggression,
        maxComboLength: curDiff.maxComboLength,
        healthMultiplier: curDiff.healthMultiplier,
        damageMultiplier: curDiff.damageMultiplier,
        speedMultiplier: curDiff.speedMultiplier,
      },
      fps: this.currentFps,
      totalTriangles: this.getTotalTriangles(),
      assetError: this.assetError,
      chillar: this.save.data.chillar,
      dailyRewardToast: this.dailyRewardToast,
      isNewPlayer: this.save.isNewPlayer(),
      randomOpponentEnabled: this.randomOpponentEnabled,
      opponentLabel: this.opponentLabel,
      selectedCharacters: [f0.character.id, f1.character.id],
      selectedStoryChapter: this.selectedStoryChapter,
      storyChapters,
      dialogue: this.activeDialogue,
      lastReward: this.lastReward,
      totalWins: this.save.data.totalWins,
      totalMatches: this.save.data.totalMatches,
      roster,
      gamepadConnected: this.input.getGamepadConnected(),
      fighters: [
        f0.toSnapshot(0, this.views[0].getTelemetry()),
        f1.toSnapshot(0, this.views[1].getTelemetry()),
      ],
    });
  }
}
