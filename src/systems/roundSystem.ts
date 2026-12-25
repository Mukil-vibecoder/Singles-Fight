import {
  FIXED_FPS,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  type RoundEvent,
  type RoundPhase,
} from './types.ts';

export const ROUND_INTRO_FRAMES = Math.round(FIXED_FPS * 1.9); // ~1.9s ("ROUND 1" -> "FIGHT!")
export const ROUND_FIGHT_BANNER_FRAMES = Math.round(FIXED_FPS * 0.6);
export const ROUND_OVER_FRAMES = Math.round(FIXED_FPS * 2.4);

export interface RoundStepOutcome {
  resetPositions: boolean;
  events: RoundEvent[];
}

/**
 * Manages best-of-3 rounds, 99-second timer, KO / time-over / draw resolution, and match resets.
 */
export class RoundSystem {
  phase: RoundPhase = 'title';
  round = 1;
  timerFrames: number = ROUND_TIME_SECONDS * FIXED_FPS;
  phaseFrame = 0;
  roundsWon: [number, number] = [0, 0];
  roundWinnerId: 0 | 1 | null = null;
  matchWinnerId: 0 | 1 | null = null;
  announcement = '';
  subAnnouncement = '';
  private lastReason: 'ko' | 'timeOver' | 'draw' | null = null;

  get timerSeconds(): number {
    return Math.ceil(Math.max(0, this.timerFrames) / FIXED_FPS);
  }

  get canFight(): boolean {
    return this.phase === 'fighting';
  }

  startMatch(): RoundEvent[] {
    this.round = 1;
    this.roundsWon = [0, 0];
    this.roundWinnerId = null;
    this.matchWinnerId = null;
    this.lastReason = null;
    this.beginRound();
    return [{ type: 'roundStart', round: this.round, winnerId: null }];
  }

  setPhase(next: RoundPhase): void {
    this.phase = next;
    this.phaseFrame = 0;
    this.announcement = '';
    this.subAnnouncement = '';
  }

  openCharSelect(): void {
    this.setPhase('charSelect');
  }

  returnToTitle(): void {
    this.phase = 'title';
    this.round = 1;
    this.roundsWon = [0, 0];
    this.roundWinnerId = null;
    this.matchWinnerId = null;
    this.timerFrames = ROUND_TIME_SECONDS * FIXED_FPS;
    this.phaseFrame = 0;
    this.announcement = '';
    this.subAnnouncement = '';
    this.lastReason = null;
  }

  private beginRound(): void {
    this.phase = 'roundIntro';
    this.phaseFrame = 0;
    this.timerFrames = ROUND_TIME_SECONDS * FIXED_FPS;
    this.roundWinnerId = null;
    this.lastReason = null;
    const isMatchPoint =
      this.roundsWon[0] === ROUNDS_TO_WIN - 1 || this.roundsWon[1] === ROUNDS_TO_WIN - 1;
    this.announcement = this.round >= 3 ? 'FINAL ROUND' : `ROUND ${this.round}`;
    this.subAnnouncement = isMatchPoint && this.round < 3 ? 'MATCH POINT' : 'SINGLES';
  }

  step(hp0: number, hp1: number, names: [string, string]): RoundStepOutcome {
    const events: RoundEvent[] = [];
    let resetPositions = false;
    this.phaseFrame += 1;

    switch (this.phase) {
      case 'pressStart':
      case 'intro':
      case 'title':
      case 'charSelect':
      case 'quickFight':
      case 'storySelect':
      case 'shop':
      case 'settings':
      case 'dialoguePre':
      case 'dialoguePost':
      case 'matchOver':
      case 'reward':
        break;

      case 'roundIntro': {
        if (this.phaseFrame === Math.round(ROUND_INTRO_FRAMES * 0.62)) {
          this.announcement = 'FIGHT!';
          this.subAnnouncement = '';
          events.push({ type: 'fight', round: this.round, winnerId: null });
        }
        if (this.phaseFrame >= ROUND_INTRO_FRAMES) {
          this.phase = 'fighting';
          this.phaseFrame = 0;
          this.announcement = '';
          this.subAnnouncement = '';
        }
        break;
      }

      case 'fighting': {
        // Keep brief "FIGHT!" clear after intro completes
        if (this.phaseFrame <= ROUND_FIGHT_BANNER_FRAMES && this.phaseFrame === 1) {
          this.announcement = '';
        }

        // Check KO first
        const ko0 = hp0 <= 0;
        const ko1 = hp1 <= 0;
        if (ko0 || ko1) {
          this.phase = 'roundOver';
          this.phaseFrame = 0;
          if (ko0 && ko1) {
            this.roundWinnerId = null;
            this.lastReason = 'draw';
            this.announcement = 'DOUBLE K.O.';
            this.subAnnouncement = 'NO CONTEST';
            events.push({ type: 'draw', round: this.round, winnerId: null });
          } else {
            const winner: 0 | 1 = ko1 ? 0 : 1;
            this.roundWinnerId = winner;
            this.roundsWon[winner] += 1;
            this.lastReason = 'ko';
            this.announcement = 'K.O.';
            this.subAnnouncement = `${names[winner]} TAKES ROUND ${this.round}`;
            events.push({ type: 'ko', round: this.round, winnerId: winner });
          }
          break;
        }

        // Tick 99s timer
        if (this.timerFrames > 0) {
          this.timerFrames -= 1;
        }
        if (this.timerFrames <= 0) {
          this.phase = 'roundOver';
          this.phaseFrame = 0;
          if (hp0 === hp1) {
            this.roundWinnerId = null;
            this.lastReason = 'draw';
            this.announcement = 'TIME OVER';
            this.subAnnouncement = 'DRAW';
            events.push({ type: 'draw', round: this.round, winnerId: null });
          } else {
            const winner: 0 | 1 = hp0 > hp1 ? 0 : 1;
            this.roundWinnerId = winner;
            this.roundsWon[winner] += 1;
            this.lastReason = 'timeOver';
            this.announcement = 'TIME OVER';
            this.subAnnouncement = `${names[winner]} WINS ON HEALTH`;
            events.push({ type: 'timeOver', round: this.round, winnerId: winner });
          }
        }
        break;
      }

      case 'roundOver': {
        if (this.phaseFrame >= ROUND_OVER_FRAMES) {
          if (this.roundsWon[0] >= ROUNDS_TO_WIN || this.roundsWon[1] >= ROUNDS_TO_WIN) {
            const winner: 0 | 1 = this.roundsWon[0] >= ROUNDS_TO_WIN ? 0 : 1;
            this.phase = 'matchOver';
            this.phaseFrame = 0;
            this.matchWinnerId = winner;
            this.announcement = `${names[winner]} WINS`;
            this.subAnnouncement =
              this.lastReason === 'ko' ? 'SCHOOLYARD CHAMPION' : 'DECISION VICTORY';
            events.push({ type: 'matchWin', round: this.round, winnerId: winner });
          } else {
            // Draws replay the same round number (up to clean continuation)
            if (this.lastReason !== 'draw') {
              this.round += 1;
            }
            resetPositions = true;
            this.beginRound();
            events.push({ type: 'roundStart', round: this.round, winnerId: null });
          }
        }
        break;
      }
    }

    return { resetPositions, events };
  }
}
