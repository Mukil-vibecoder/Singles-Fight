import { ECONOMY_CONFIG } from '../config/economy.ts';
import { getRosterCharacter, getStarterCharacterIds } from '../config/roster.ts';
import { STORY_CHAPTERS } from '../config/story.ts';
import type { DifficultySetting } from '../config/difficulty.ts';
import type { CameraPreset } from './types.ts';

export const SAVE_STORAGE_KEY = 'singles_fight_save_v1';
export const SAVE_SCHEMA_VERSION = 2;
export const SAVE_VERSION = SAVE_SCHEMA_VERSION; // legacy export alias

export interface ChapterProgress {
  completed: boolean;
  bestTime: number | null; // seconds elapsed to win
  stars: number; // 0..3
  rewardClaimed: boolean;
}

export interface SavedSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  cameraPreset: CameraPreset;
  showFps: boolean;
  skipIntro: boolean;
  difficulty: DifficultySetting;
}

export interface SaveData {
  schemaVersion: number;
  version: number; // kept in sync with schemaVersion
  chillar: number;
  unlockedCharacterIds: string[];
  highestChapterCompleted: number; // 0..5
  currentChapter: number; // next unfinished chapter (1..5)
  chapters: Record<number, ChapterProgress>;
  completedChapters: number[]; // convenience mirror synced with chapters
  lastDailyLoginDate: string | null;
  totalWins: number;
  totalMatches: number;
  settings: SavedSettings;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Clean SaveService interface so a cloud DB backend can replace LocalStorageSaveService later.
 */
export interface SaveService {
  load(): SaveData;
  save(data: SaveData): boolean;
  reset(): SaveData;
}

export function getTodayDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultChapters(): Record<number, ChapterProgress> {
  const map: Record<number, ChapterProgress> = {};
  for (const ch of STORY_CHAPTERS) {
    map[ch.chapter] = {
      completed: false,
      bestTime: null,
      stars: 0,
      rewardClaimed: false,
    };
  }
  return map;
}

export function createDefaultSave(): SaveData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    version: SAVE_SCHEMA_VERSION,
    chillar: ECONOMY_CONFIG.startingChillar,
    unlockedCharacterIds: getStarterCharacterIds(),
    highestChapterCompleted: 0,
    currentChapter: 1,
    chapters: createDefaultChapters(),
    completedChapters: [],
    lastDailyLoginDate: null,
    totalWins: 0,
    totalMatches: 0,
    settings: {
      muted: false,
      masterVolume: 0.85,
      musicVolume: 0.45,
      sfxVolume: 0.85,
      cameraPreset: 'dynamic',
      showFps: true,
      skipIntro: false,
      difficulty: 'normal',
    },
  };
}

function clamp01(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
}

function sanitizeSave(raw: unknown): SaveData {
  const base = createDefaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<SaveData>;

  const chillar =
    typeof obj.chillar === 'number' && Number.isFinite(obj.chillar) && obj.chillar >= 0
      ? Math.floor(obj.chillar)
      : base.chillar;

  const starters = getStarterCharacterIds();
  const unlockedSet = new Set<string>(starters);
  if (Array.isArray(obj.unlockedCharacterIds)) {
    for (const id of obj.unlockedCharacterIds) {
      if (typeof id === 'string') unlockedSet.add(id);
    }
  }

  // Merge v2 per-chapter records and migrate v1 completedChapters array
  const chapters = createDefaultChapters();
  if (obj.chapters && typeof obj.chapters === 'object') {
    for (const ch of STORY_CHAPTERS) {
      const rec = (obj.chapters as Record<string, Partial<ChapterProgress>>)[ch.chapter];
      if (!rec) continue;
      chapters[ch.chapter] = {
        completed: Boolean(rec.completed),
        bestTime:
          typeof rec.bestTime === 'number' && Number.isFinite(rec.bestTime) && rec.bestTime > 0
            ? Math.round(rec.bestTime * 10) / 10
            : null,
        stars:
          typeof rec.stars === 'number' && Number.isFinite(rec.stars)
            ? Math.max(0, Math.min(3, Math.floor(rec.stars)))
            : 0,
        rewardClaimed: Boolean(rec.rewardClaimed),
      };
    }
  }
  if (Array.isArray(obj.completedChapters)) {
    for (const n of obj.completedChapters) {
      if (typeof n === 'number' && chapters[n]) {
        chapters[n].completed = true;
        chapters[n].rewardClaimed = true;
        if (chapters[n].stars === 0) chapters[n].stars = 1;
      }
    }
  }

  const completedList: number[] = [];
  let highest = 0;
  for (const ch of STORY_CHAPTERS) {
    if (chapters[ch.chapter].completed) {
      completedList.push(ch.chapter);
      highest = Math.max(highest, ch.chapter);
    }
  }
  const currentChapter = Math.min(STORY_CHAPTERS.length, highest + 1);

  const validPresets: CameraPreset[] = ['dynamic', 'side', 'closeup', 'low', 'wide'];
  const preset =
    obj.settings?.cameraPreset && validPresets.includes(obj.settings.cameraPreset)
      ? obj.settings.cameraPreset
      : base.settings.cameraPreset;

  const validDiff: DifficultySetting[] = ['easy', 'normal', 'hard'];
  const difficulty =
    obj.settings?.difficulty && validDiff.includes(obj.settings.difficulty)
      ? obj.settings.difficulty
      : base.settings.difficulty;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    version: SAVE_SCHEMA_VERSION,
    chillar,
    unlockedCharacterIds: Array.from(unlockedSet),
    highestChapterCompleted: highest,
    currentChapter,
    chapters,
    completedChapters: completedList,
    lastDailyLoginDate:
      typeof obj.lastDailyLoginDate === 'string' ? obj.lastDailyLoginDate : null,
    totalWins:
      typeof obj.totalWins === 'number' && obj.totalWins >= 0 ? Math.floor(obj.totalWins) : 0,
    totalMatches:
      typeof obj.totalMatches === 'number' && obj.totalMatches >= 0
        ? Math.floor(obj.totalMatches)
        : 0,
    settings: {
      muted: Boolean(obj.settings?.muted),
      masterVolume: clamp01(obj.settings?.masterVolume, base.settings.masterVolume),
      musicVolume: clamp01(obj.settings?.musicVolume, base.settings.musicVolume),
      sfxVolume: clamp01(obj.settings?.sfxVolume, base.settings.sfxVolume),
      cameraPreset: preset,
      showFps: obj.settings?.showFps !== undefined ? Boolean(obj.settings.showFps) : true,
      skipIntro: Boolean(obj.settings?.skipIntro),
      difficulty,
    },
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * LocalStorage implementation of SaveService with try/catch safety & persistent storage request.
 */
export class LocalStorageSaveService implements SaveService {
  private readonly storage: StorageLike | null;

  constructor(storage?: StorageLike | null) {
    this.storage = storage !== undefined ? storage : getDefaultStorage();
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => {});
      }
    } catch {
      // ignore unsupported environments
    }
  }

  load(): SaveData {
    if (!this.storage) return createDefaultSave();
    try {
      const raw = this.storage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as unknown;
      return sanitizeSave(parsed);
    } catch (err) {
      console.warn('[SaveService] Failed to read save, falling back to defaults:', err);
      return createDefaultSave();
    }
  }

  save(data: SaveData): boolean {
    if (!this.storage) return false;
    try {
      data.schemaVersion = SAVE_SCHEMA_VERSION;
      data.version = SAVE_SCHEMA_VERSION;
      this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      console.warn('[SaveService] Failed to write save:', err);
      return false;
    }
  }

  reset(): SaveData {
    const fresh = createDefaultSave();
    this.save(fresh);
    return fresh;
  }
}

/**
 * Game-facing save coordinator powered by any SaveService implementation.
 */
export class SaveSystem {
  private readonly service: SaveService;
  data: SaveData;

  constructor(serviceOrStorage?: SaveService | StorageLike | null) {
    if (serviceOrStorage && 'load' in serviceOrStorage && 'save' in serviceOrStorage && 'reset' in serviceOrStorage) {
      this.service = serviceOrStorage;
    } else {
      this.service = new LocalStorageSaveService(serviceOrStorage);
    }
    this.data = this.service.load();
  }

  load(): SaveData {
    this.data = this.service.load();
    return this.data;
  }

  save(): boolean {
    return this.service.save(this.data);
  }

  hasStoryProgress(): boolean {
    return this.data.highestChapterCompleted > 0 || this.data.completedChapters.length > 0;
  }

  isUnlocked(characterId: string): boolean {
    const ch = getRosterCharacter(characterId);
    if (ch.starter || ch.price === 0) return true;
    return this.data.unlockedCharacterIds.includes(characterId);
  }

  isNewPlayer(): boolean {
    const starters = new Set(getStarterCharacterIds());
    return this.data.unlockedCharacterIds.every((id) => starters.has(id));
  }

  addChillar(amount: number): number {
    this.data.chillar += Math.max(0, Math.floor(amount));
    this.save();
    return this.data.chillar;
  }

  unlockCharacter(characterId: string): boolean {
    if (this.data.unlockedCharacterIds.includes(characterId)) return false;
    this.data.unlockedCharacterIds.push(characterId);
    this.save();
    return true;
  }

  buyCharacter(characterId: string): {
    ok: boolean;
    reason?: 'owned' | 'insufficient';
    remaining: number;
  } {
    if (this.isUnlocked(characterId)) {
      return { ok: false, reason: 'owned', remaining: this.data.chillar };
    }
    const cfg = getRosterCharacter(characterId);
    if (this.data.chillar < cfg.price) {
      return { ok: false, reason: 'insufficient', remaining: this.data.chillar };
    }
    this.data.chillar -= cfg.price;
    this.data.unlockedCharacterIds.push(characterId);
    this.save();
    return { ok: true, remaining: this.data.chillar };
  }

  /**
   * Records chapter completion immediately, returning whether this was a first-time clear.
   * Replays preserve best time & highest stars without re-claiming first-clear rewards.
   */
  completeChapter(
    chapter: number,
    options?: {
      unlockCharacterId?: string;
      elapsedSeconds?: number;
      stars?: number;
    },
  ): { firstClear: boolean } {
    const existing = this.data.chapters[chapter] ?? {
      completed: false,
      bestTime: null,
      stars: 0,
      rewardClaimed: false,
    };
    const firstClear = !existing.rewardClaimed;

    existing.completed = true;
    existing.rewardClaimed = true;
    if (options?.elapsedSeconds && options.elapsedSeconds > 0) {
      existing.bestTime =
        existing.bestTime === null
          ? Math.round(options.elapsedSeconds * 10) / 10
          : Math.min(existing.bestTime, Math.round(options.elapsedSeconds * 10) / 10);
    }
    existing.stars = Math.max(existing.stars, Math.max(1, Math.min(3, options?.stars ?? 1)));
    this.data.chapters[chapter] = existing;

    if (!this.data.completedChapters.includes(chapter)) {
      this.data.completedChapters.push(chapter);
      this.data.completedChapters.sort((a, b) => a - b);
    }
    this.data.highestChapterCompleted = Math.max(this.data.highestChapterCompleted, chapter);
    this.data.currentChapter = Math.min(
      STORY_CHAPTERS.length,
      this.data.highestChapterCompleted + 1,
    );

    if (
      firstClear &&
      options?.unlockCharacterId &&
      !this.data.unlockedCharacterIds.includes(options.unlockCharacterId)
    ) {
      this.data.unlockedCharacterIds.push(options.unlockCharacterId);
    }

    this.save();
    return { firstClear };
  }

  isChapterUnlocked(chapter: number): boolean {
    if (chapter <= 1) return true;
    return this.data.chapters[chapter - 1]?.completed === true;
  }

  claimDailyLogin(todayKey: string = getTodayDateKey()): number {
    if (this.data.lastDailyLoginDate === todayKey) return 0;
    this.data.lastDailyLoginDate = todayKey;
    this.data.chillar += ECONOMY_CONFIG.dailyLoginReward;
    this.save();
    return ECONOMY_CONFIG.dailyLoginReward;
  }

  resetAll(): void {
    this.data = this.service.reset();
  }
}
