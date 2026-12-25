import './style.css';
import { BRAND } from './config/brand.ts';
import { GameEngine } from './scenes/gameEngine.ts';
import { GameHud } from './ui/hud.ts';

document.title = `${BRAND.title} — ${BRAND.shortDesc}`;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

let engine!: GameEngine;

const hud = new GameHud(hudRoot, {
  onPressStart: () => engine.beginFromPressStart(),
  onSkipIntro: () => engine.skipIntro(),
  onReplayIntro: () => engine.replayIntro(),
  onGoToTitle: () => engine.goToTitle(),
  onContinueStory: () => engine.continueStory(),
  onNewGame: () => engine.resetSaveProgress(),
  onOpenQuickFight: () => engine.openQuickFight(),
  onOpenStorySelect: () => engine.openStorySelect(),
  onOpenShop: () => engine.openShop(),
  onOpenSettings: () => engine.openSettings(),
  onOpenPractice: (dummyMode) => engine.openPractice(dummyMode),
  onStartQuickFight: () => engine.startQuickFight(),
  onStartStoryChapter: (chapter) => engine.startStoryChapter(chapter),
  onAdvanceDialogue: () => engine.advanceDialogue(),
  onSelectCharacter: (playerId, characterId) => engine.selectCharacter(playerId, characterId),
  onToggleRandomOpponent: (enabled) => engine.toggleRandomOpponent(enabled),
  onBuyCharacter: (characterId) => engine.buyCharacter(characterId),
  onModeChange: (mode) => engine.setControlMode(mode),
  onSetCameraPreset: (preset) => engine.setCameraPreset(preset),
  onSetDifficulty: (setting) => engine.setDifficultySetting(setting),
  onSetVolume: (ch, val) => engine.setVolume(ch, val),
  onToggleSkipIntro: () => engine.toggleSkipIntro(),
  onCycleCamera: () => engine.cycleCameraPreset(),
  onToggleDebugPanel: () => engine.toggleDebugPanel(),
  onUpdateCpuTuning: (partial) => engine.updateCpuTuning(partial),
  onTogglePause: () => engine.togglePause(),
  onToggleHitboxes: () => engine.toggleHitboxes(),
  onToggleWireframe: () => engine.toggleWireframe(),
  onToggleSkeleton: () => engine.toggleSkeleton(),
  onToggleFps: () => engine.toggleFps(),
  onToggleMute: () => engine.toggleMute(),
  onResetSave: () => engine.resetSaveProgress(),
  onRematch: () => engine.rematch(),
  onMenuHover: () => engine.playMenuHover(),
});

engine = new GameEngine(canvas, {
  onSnapshot: (snapshot) => hud.render(snapshot),
});

engine.start();

window.addEventListener('beforeunload', () => engine.dispose());
