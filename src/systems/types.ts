export const FIXED_FPS = 60;
export const FIXED_DT = 1 / FIXED_FPS;

export const ARENA_MIN_X = -5.4;
export const ARENA_MAX_X = 5.4;
export const SPAWN_OFFSET_X = 2.15;

export const MAX_HEALTH = 100;
export const ROUND_TIME_SECONDS = 99;
export const ROUNDS_TO_WIN = 2; // Best of 3

export const INPUT_BUFFER_FRAMES = 6;

export const GRAVITY = -24.0;
export const JUMP_VELOCITY = 9.0;
export const WALK_FORWARD_SPEED = 3.7;
export const WALK_BACK_SPEED = 2.75;
export const GROUND_FRICTION = 22.0;

export const FighterState = {
  Idle: 'idle',
  Walk: 'walk',
  Jump: 'jump',
  Crouch: 'crouch',
  Block: 'block',
  LightPunch: 'lightPunch',
  HeavyPunch: 'heavyPunch',
  Kick: 'kick',
  HitStun: 'hitStun',
  KO: 'ko',
} as const;

export type FighterState = (typeof FighterState)[keyof typeof FighterState];

export type AnimationClipKey = FighterState | 'taunt';

export const AttackType = {
  LightPunch: 'lightPunch',
  HeavyPunch: 'heavyPunch',
  Kick: 'kick',
} as const;

export type AttackType = (typeof AttackType)[keyof typeof AttackType];

export type AttackHeight = 'high' | 'mid' | 'low';

export const BufferAction = {
  LightPunch: 'lightPunch',
  HeavyPunch: 'heavyPunch',
  Kick: 'kick',
  Jump: 'jump',
} as const;

export type BufferAction = (typeof BufferAction)[keyof typeof BufferAction];

export const RoundPhase = {
  PressStart: 'pressStart',
  Intro: 'intro',
  Title: 'title',
  CharSelect: 'charSelect',
  QuickFight: 'quickFight',
  StorySelect: 'storySelect',
  Shop: 'shop',
  Settings: 'settings',
  DialoguePre: 'dialoguePre',
  DialoguePost: 'dialoguePost',
  RoundIntro: 'roundIntro',
  Fighting: 'fighting',
  RoundOver: 'roundOver',
  MatchOver: 'matchOver',
  Reward: 'reward',
} as const;

export type RoundPhase = (typeof RoundPhase)[keyof typeof RoundPhase];

export const GameMode = {
  QuickFight: 'quickFight',
  Story: 'story',
  Practice: 'practice',
} as const;

export type GameMode = (typeof GameMode)[keyof typeof GameMode];

export const ControlMode = {
  Local2P: '2p',
  Cpu: 'cpu',
  Dummy: 'dummy',
} as const;

export type ControlMode = (typeof ControlMode)[keyof typeof ControlMode];

export const CameraPreset = {
  Dynamic: 'dynamic',
  Side25D: 'side',
  CloseUp: 'closeup',
  LowAngle: 'low',
  Wide: 'wide',
} as const;

export type CameraPreset = (typeof CameraPreset)[keyof typeof CameraPreset];

export const CAMERA_PRESET_ORDER: ReadonlyArray<CameraPreset> = [
  'dynamic',
  'side',
  'closeup',
  'low',
  'wide',
];

export type Facing = 1 | -1;

export interface Box2D {
  x: number; // left edge
  y: number; // bottom edge
  w: number;
  h: number;
}

export interface HurtboxSet {
  head: Box2D;
  torso: Box2D;
  legs: Box2D;
}

export interface AttackData {
  type: AttackType;
  startup: number; // frames before active
  active: number; // frames hitbox is live
  recovery: number; // frames after active
  totalFrames: number;
  damage: number;
  chipDamage: number;
  hitStop: number;
  blockHitStop: number;
  hitStun: number;
  blockStun: number;
  knockback: number;
  blockPushback: number;
  lungeSpeed: number;
  height: AttackHeight;
  canCancelInto: AttackType[];
  /** Relative to fighter root (x scaled by facing, y relative to ground). */
  hitbox: { offsetX: number; offsetY: number; w: number; h: number };
  shakeIntensity: number;
  zoomImpulse: number;
}

export const ATTACK_DATA: Record<AttackType, AttackData> = {
  lightPunch: {
    type: 'lightPunch',
    startup: 5,
    active: 4,
    recovery: 8,
    totalFrames: 17,
    damage: 8,
    chipDamage: 1,
    hitStop: 4,
    blockHitStop: 3,
    hitStun: 14,
    blockStun: 8,
    knockback: 2.9,
    blockPushback: 2.1,
    lungeSpeed: 1.3,
    height: 'high',
    canCancelInto: ['heavyPunch', 'kick'],
    hitbox: { offsetX: 0.25, offsetY: 1.16, w: 0.96, h: 0.38 },
    shakeIntensity: 0.14,
    zoomImpulse: 0.45,
  },
  heavyPunch: {
    type: 'heavyPunch',
    startup: 11,
    active: 5,
    recovery: 16,
    totalFrames: 32,
    damage: 18,
    chipDamage: 3,
    hitStop: 9,
    blockHitStop: 6,
    hitStun: 24,
    blockStun: 14,
    knockback: 6.4,
    blockPushback: 3.6,
    lungeSpeed: 2.5,
    height: 'mid',
    canCancelInto: [],
    hitbox: { offsetX: 0.22, offsetY: 1.02, w: 1.18, h: 0.48 },
    shakeIntensity: 0.36,
    zoomImpulse: 1.35,
  },
  kick: {
    type: 'kick',
    startup: 8,
    active: 5,
    recovery: 13,
    totalFrames: 26,
    damage: 13,
    chipDamage: 2,
    hitStop: 7,
    blockHitStop: 5,
    hitStun: 20,
    blockStun: 11,
    knockback: 4.8,
    blockPushback: 2.9,
    lungeSpeed: 1.9,
    height: 'mid',
    canCancelInto: [],
    hitbox: { offsetX: 0.28, offsetY: 0.72, w: 1.28, h: 0.56 },
    shakeIntensity: 0.26,
    zoomImpulse: 0.95,
  },
};

export interface RawInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  guard: boolean;
  lightPunch: boolean;
  heavyPunch: boolean;
  kick: boolean;
}

export interface PlayerIntent {
  moveX: -1 | 0 | 1; // world X direction
  forward: boolean;
  back: boolean;
  up: boolean;
  down: boolean;
  guardHeld: boolean;
}

export interface BufferedEntry {
  action: BufferAction;
  remainingFrames: number;
}

export interface CombatEvent {
  type: 'hit' | 'block' | 'ko' | 'whiff';
  attackerId: 0 | 1;
  defenderId: 0 | 1;
  attack: AttackType;
  x: number;
  y: number;
  damage: number;
  blocked: boolean;
  hitStop: number;
  shakeIntensity: number;
  zoomImpulse: number;
}

export interface RoundEvent {
  type: 'roundStart' | 'fight' | 'ko' | 'timeOver' | 'draw' | 'matchWin';
  round: number;
  winnerId: 0 | 1 | null;
}

export interface DebugFlags {
  showHitboxes: boolean;
  showWireframe: boolean;
  showSkeleton: boolean;
}

export interface FighterTelemetry {
  source: 'loaded' | 'fallback';
  loading: boolean;
  triangles: number;
  bones: number;
  morphs: number;
  activeClip: string;
  modelPath: string;
}

export interface RosterEntrySnapshot {
  id: string;
  name: string;
  fightingStyle: string;
  tagline: string;
  description: string;
  modelPath: string;
  accentHex: string;
  shirtHex: string;
  pantsHex: string;
  price: number;
  starter: boolean;
  unlocked: boolean;
  storyUnlockChapter?: number;
  stats: { speed: number; power: number; defense: number; health: number };
  source: 'loaded' | 'fallback' | 'pending';
}

export interface RewardBreakdownSnapshot {
  won: boolean;
  roundsWon: number;
  roundWinChillar: number;
  perfectRounds: number;
  perfectChillar: number;
  comboCount: number;
  comboChillar: number;
  storyBonus: number;
  total: number;
  unlockedCharacterName: string | null;
}

export interface StoryChapterSnapshot {
  chapter: number;
  title: string;
  stageName: string;
  opponentName: string;
  chillarReward: number;
  unlockCharacterName: string | null;
  unlocked: boolean;
  completed: boolean;
  bestTime: number | null;
  stars: number;
  isCurrent: boolean;
}

export interface DialogueSnapshot {
  title: string;
  lines: ReadonlyArray<{ speaker: string; text: string }>;
  isPost: boolean;
}

export interface FighterSnapshot {
  id: 0 | 1;
  characterId: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Facing;
  hp: number;
  maxHp: number;
  state: FighterState;
  stateFrame: number;
  stunFrames: number;
  isBlockingLow: boolean;
  roundsWon: number;
  comboCount: number;
  hitFlash: number;
  hurtbox: Box2D;
  hitbox: Box2D | null;
  pushbox: Box2D;
  bufferedCount: number;
  telemetry: FighterTelemetry;
}

export interface GameSnapshot {
  phase: RoundPhase;
  gameMode: GameMode;
  controlMode: ControlMode;
  cameraPreset: CameraPreset;
  round: number;
  timerSeconds: number;
  announcement: string;
  subAnnouncement: string;
  winnerId: 0 | 1 | null;
  paused: boolean;
  showHitboxes: boolean;
  showWireframe: boolean;
  showSkeleton: boolean;
  showFps: boolean;
  skipIntro: boolean;
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  difficulty: 'easy' | 'normal' | 'hard';
  hasStoryProgress: boolean;
  highestChapterCompleted: number;
  currentChapter: number;
  isBossFight: boolean;
  bossPhase2: boolean;
  introCaption: string;
  introSubCaption: string;
  introLogoSlam: boolean;
  introSimplified: boolean;
  debugPanelOpen: boolean;
  cpuLog: string[];
  cpuTuning: {
    reactionDelayMs: number;
    blockChance: number;
    aggression: number;
    maxComboLength: number;
    healthMultiplier: number;
    damageMultiplier: number;
    speedMultiplier: number;
  };
  fps: number;
  totalTriangles: number;
  assetError: string | null;
  chillar: number;
  dailyRewardToast: string | null;
  isNewPlayer: boolean;
  randomOpponentEnabled: boolean;
  opponentLabel: string;
  selectedCharacters: [string, string];
  selectedStoryChapter: number;
  storyChapters: StoryChapterSnapshot[];
  dialogue: DialogueSnapshot | null;
  lastReward: RewardBreakdownSnapshot | null;
  totalWins: number;
  totalMatches: number;
  roster: RosterEntrySnapshot[];
  gamepadConnected: [boolean, boolean];
  fighters: [FighterSnapshot, FighterSnapshot];
}

export function createEmptyRawInput(): RawInputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    guard: false,
    lightPunch: false,
    heavyPunch: false,
    kick: false,
  };
}

export function isAttackState(state: FighterState): state is AttackType {
  return state === 'lightPunch' || state === 'heavyPunch' || state === 'kick';
}
