import {
  ARENA_MAX_X,
  ARENA_MIN_X,
  ATTACK_DATA,
  FIXED_DT,
  GRAVITY,
  GROUND_FRICTION,
  JUMP_VELOCITY,
  WALK_BACK_SPEED,
  WALK_FORWARD_SPEED,
  isAttackState,
  type AttackData,
  type AttackType,
  type Box2D,
  type BufferAction,
  type Facing,
  type FighterState,
} from './types.ts';
import type { PlayerFrameInput } from './inputSystem.ts';

export interface FighterSimData {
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
  hasHitCurrentAttack: boolean;
  currentAttackBlocked: boolean;
  comboCount: number;
  hitFlash: number;
}

export interface StepResult {
  startedAttack: AttackType | null;
  jumped: boolean;
  landed: boolean;
}

export function transitionState(f: FighterSimData, next: FighterState): void {
  f.state = next;
  f.stateFrame = 0;
  if (isAttackState(next)) {
    f.hasHitCurrentAttack = false;
    f.currentAttackBlocked = false;
  }
}

export function getActiveAttackData(f: FighterSimData): AttackData | null {
  if (!isAttackState(f.state)) return null;
  return ATTACK_DATA[f.state];
}

export function isAttackHitboxActive(f: FighterSimData): boolean {
  const data = getActiveAttackData(f);
  if (!data) return false;
  return f.stateFrame >= data.startup && f.stateFrame < data.startup + data.active;
}

export function computeHurtbox(f: FighterSimData): Box2D {
  if (f.state === 'ko') {
    return { x: f.x - 0.65, y: 0, w: 1.3, h: 0.35 };
  }
  if (f.state === 'crouch' || (f.state === 'block' && f.isBlockingLow)) {
    return { x: f.x - 0.38, y: f.y, w: 0.76, h: 1.12 };
  }
  if (f.state === 'jump') {
    return { x: f.x - 0.34, y: f.y + 0.14, w: 0.68, h: 1.44 };
  }
  return { x: f.x - 0.34, y: f.y, w: 0.68, h: 1.74 };
}

export function computePushbox(f: FighterSimData): Box2D {
  const isLow = f.state === 'crouch' || (f.state === 'block' && f.isBlockingLow);
  return {
    x: f.x - 0.35,
    y: f.y,
    w: 0.7,
    h: isLow ? 1.05 : 1.62,
  };
}

export function computeHitbox(f: FighterSimData): Box2D | null {
  if (!isAttackHitboxActive(f)) return null;
  const data = ATTACK_DATA[f.state as AttackType];
  const { offsetX, offsetY, w, h } = data.hitbox;
  const x = f.facing === 1 ? f.x + offsetX : f.x - offsetX - w;
  return {
    x,
    y: f.y + offsetY,
    w,
    h,
  };
}

export function canAutoGuard(f: FighterSimData, backHeld: boolean, guardHeld: boolean): boolean {
  if (f.y > 0.01) return false;
  if (f.state === 'block') return true;
  if (!backHeld && !guardHeld) return false;
  return f.state === 'idle' || f.state === 'walk' || f.state === 'crouch';
}

const GROUND_BUFFER_ACTIONS: ReadonlyArray<BufferAction> = [
  'lightPunch',
  'heavyPunch',
  'kick',
  'jump',
];

function applyGroundFriction(f: FighterSimData): void {
  const decel = GROUND_FRICTION * FIXED_DT;
  if (Math.abs(f.vx) <= decel) {
    f.vx = 0;
  } else {
    f.vx -= Math.sign(f.vx) * decel;
  }
}

export function applyHitReaction(
  f: FighterSimData,
  attackerFacing: Facing,
  damage: number,
  stunFrames: number,
  knockbackSpeed: number,
  blocked: boolean,
  isKO: boolean,
): void {
  f.hp = Math.max(0, f.hp - damage);
  f.vx = attackerFacing * knockbackSpeed;
  f.stunFrames = stunFrames;
  f.hitFlash = blocked ? 0.55 : 1.0;

  if (isKO) {
    transitionState(f, 'ko');
    f.vy = f.y > 0 ? Math.max(f.vy, 3.2) : 3.2;
    return;
  }

  if (blocked) {
    f.isBlockingLow = f.state === 'crouch' || (f.state === 'block' && f.isBlockingLow);
    transitionState(f, 'block');
    return;
  }

  transitionState(f, 'hitStun');
}

/**
 * Advances one fighter by a single fixed 60Hz tick.
 */
export function stepFighterState(
  f: FighterSimData,
  input: PlayerFrameInput | null,
  opponentX: number,
  opponentThreatening: boolean,
  allowControl: boolean,
  speedMult = 1.0,
): StepResult {
  const result: StepResult = {
    startedAttack: null,
    jumped: false,
    landed: false,
  };

  f.stateFrame += 1;
  if (f.hitFlash > 0) {
    f.hitFlash = Math.max(0, f.hitFlash - FIXED_DT * 5.2);
  }

  // Auto-face opponent in neutral grounded states
  if (
    f.y <= 0.001 &&
    (f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || f.state === 'block')
  ) {
    if (Math.abs(opponentX - f.x) > 0.02) {
      f.facing = opponentX >= f.x ? 1 : -1;
    }
  }

  const intent = allowControl && input ? input.intent : null;
  const buffer = allowControl && input ? input.buffer : null;

  switch (f.state) {
    case 'ko': {
      applyGroundFriction(f);
      break;
    }

    case 'hitStun': {
      applyGroundFriction(f);
      f.stunFrames -= 1;
      if (f.stunFrames <= 0 && f.y <= 0.001) {
        f.comboCount = 0;
        transitionState(f, 'idle');
      }
      break;
    }

    case 'block': {
      applyGroundFriction(f);
      if (f.stunFrames > 0) {
        f.stunFrames -= 1;
      } else {
        const stillGuarding =
          intent !== null &&
          (intent.guardHeld && (intent.back || opponentThreatening || f.isBlockingLow || intent.down || intent.guardHeld));
        // If actively holding dedicated guard or holding back while threatened, stay in block
        const holdBlock =
          intent !== null &&
          (input?.raw.guard || (intent.back && opponentThreatening));
        if (!holdBlock || !stillGuarding) {
          transitionState(f, intent?.down ? 'crouch' : 'idle');
        } else {
          f.isBlockingLow = intent.down;
        }
      }
      break;
    }

    case 'lightPunch':
    case 'heavyPunch':
    case 'kick': {
      const data = ATTACK_DATA[f.state];
      // Brief forward lunge during late startup & active frames for punchy reach
      if (f.stateFrame >= Math.max(1, data.startup - 2) && f.stateFrame < data.startup + data.active) {
        f.vx = f.facing * data.lungeSpeed;
      } else {
        applyGroundFriction(f);
      }

      // Cancel window: allow chaining lightPunch -> heavyPunch / kick after hit or block
      if (f.hasHitCurrentAttack && data.canCancelInto.length > 0 && buffer) {
        const cancelAction = buffer.consume(data.canCancelInto);
        if (cancelAction && (cancelAction === 'heavyPunch' || cancelAction === 'kick')) {
          transitionState(f, cancelAction);
          result.startedAttack = cancelAction;
          break;
        }
      }

      if (f.stateFrame >= data.totalFrames) {
        if (buffer) {
          const nextAction = buffer.consume(GROUND_BUFFER_ACTIONS);
          if (nextAction === 'jump') {
            f.vy = JUMP_VELOCITY;
            f.vx = intent
              ? intent.moveX * (intent.forward ? WALK_FORWARD_SPEED : WALK_BACK_SPEED)
              : 0;
            transitionState(f, 'jump');
            result.jumped = true;
            break;
          }
          if (nextAction) {
            transitionState(f, nextAction);
            result.startedAttack = nextAction;
            break;
          }
        }
        transitionState(f, intent?.down ? 'crouch' : 'idle');
      }
      break;
    }

    case 'jump': {
      // Physics handled below; wait for landing
      break;
    }

    case 'crouch': {
      applyGroundFriction(f);
      if (buffer) {
        const action = buffer.consume(GROUND_BUFFER_ACTIONS);
        if (action === 'jump') {
          f.vy = JUMP_VELOCITY;
          f.vx = intent ? intent.moveX * WALK_FORWARD_SPEED * 0.72 : 0;
          transitionState(f, 'jump');
          result.jumped = true;
          break;
        }
        if (action) {
          transitionState(f, action);
          result.startedAttack = action;
          break;
        }
      }
      if (input?.raw.guard) {
        f.isBlockingLow = true;
        transitionState(f, 'block');
      } else if (!intent?.down) {
        transitionState(f, 'idle');
      }
      break;
    }

    case 'idle':
    case 'walk': {
      // Buffered attacks & jump take immediate priority
      if (buffer) {
        const action = buffer.consume(GROUND_BUFFER_ACTIONS);
        if (action === 'jump') {
          f.vy = JUMP_VELOCITY;
          f.vx = intent
            ? intent.moveX * (intent.forward ? WALK_FORWARD_SPEED : WALK_BACK_SPEED)
            : 0;
          transitionState(f, 'jump');
          result.jumped = true;
          break;
        }
        if (action) {
          transitionState(f, action);
          result.startedAttack = action;
          break;
        }
      }

      if (intent?.down) {
        f.isBlockingLow = true;
        transitionState(f, 'crouch');
        break;
      }

      if (input?.raw.guard || (intent?.back && opponentThreatening)) {
        f.isBlockingLow = false;
        transitionState(f, 'block');
        break;
      }

      if (intent && intent.moveX !== 0) {
        const speed = (intent.forward ? WALK_FORWARD_SPEED : WALK_BACK_SPEED) * speedMult;
        f.vx = intent.moveX * speed;
        if (f.state !== 'walk') transitionState(f, 'walk');
      } else {
        applyGroundFriction(f);
        if (f.state !== 'idle') transitionState(f, 'idle');
      }
      break;
    }
  }

  // Integrate velocity & gravity
  f.x += f.vx * FIXED_DT;
  if (f.y > 0 || f.vy !== 0) {
    f.vy += GRAVITY * FIXED_DT;
    f.y += f.vy * FIXED_DT;
    if (f.y <= 0) {
      f.y = 0;
      const wasJumping = f.state === 'jump';
      f.vy = 0;
      if (wasJumping) {
        f.vx *= 0.35;
        transitionState(f, intent?.down ? 'crouch' : 'idle');
        result.landed = true;
      } else if (f.state === 'ko') {
        f.vy = 0;
      }
    }
  }

  // Clamp to bathroom lane walls
  if (f.x < ARENA_MIN_X) {
    f.x = ARENA_MIN_X;
    if (f.vx < 0) f.vx = 0;
  } else if (f.x > ARENA_MAX_X) {
    f.x = ARENA_MAX_X;
    if (f.vx > 0) f.vx = 0;
  }

  return result;
}
