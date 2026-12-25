import {
  INPUT_BUFFER_FRAMES,
  createEmptyRawInput,
  type BufferAction,
  type BufferedEntry,
  type Facing,
  type PlayerIntent,
  type RawInputState,
} from './types.ts';

export const GAMEPAD_DEADZONE = 0.35;

/**
 * 6-frame FIFO input buffer that stores edge-triggered actions and drops stale entries.
 */
export class InputBuffer {
  private queue: BufferedEntry[] = [];
  private readonly maxFrames: number;

  constructor(maxFrames: number = INPUT_BUFFER_FRAMES) {
    this.maxFrames = maxFrames;
  }

  push(action: BufferAction): void {
    // Avoid spamming duplicate unconsumed entries of the exact same action
    const existing = this.queue.find((e) => e.action === action);
    if (existing) {
      existing.remainingFrames = this.maxFrames;
      return;
    }
    this.queue.push({ action, remainingFrames: this.maxFrames });
  }

  tick(): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      this.queue[i].remainingFrames -= 1;
      if (this.queue[i].remainingFrames <= 0) {
        this.queue.splice(i, 1);
      }
    }
  }

  consume(allowed?: ReadonlyArray<BufferAction>): BufferAction | null {
    for (let i = 0; i < this.queue.length; i++) {
      const entry = this.queue[i];
      if (!allowed || allowed.includes(entry.action)) {
        this.queue.splice(i, 1);
        return entry.action;
      }
    }
    return null;
  }

  peek(): BufferAction | null {
    return this.queue.length > 0 ? this.queue[0].action : null;
  }

  get length(): number {
    return this.queue.length;
  }

  get entries(): ReadonlyArray<BufferedEntry> {
    return this.queue;
  }

  clear(): void {
    this.queue.length = 0;
  }
}

export interface PlayerFrameInput {
  raw: RawInputState;
  intent: PlayerIntent;
  buffer: InputBuffer;
}

export const P1_KEY_BINDINGS: Record<string, keyof RawInputState> = {
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  Space: 'guard',
  KeyJ: 'lightPunch',
  KeyK: 'heavyPunch',
  KeyL: 'kick',
};

export const P2_KEY_BINDINGS: Record<string, keyof RawInputState> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ShiftRight: 'guard',
  Comma: 'lightPunch',
  Numpad1: 'lightPunch',
  Period: 'heavyPunch',
  Numpad2: 'heavyPunch',
  Slash: 'kick',
  Numpad3: 'kick',
};

export function mergeRawInputs(a: RawInputState, b: RawInputState): RawInputState {
  return {
    left: a.left || b.left,
    right: a.right || b.right,
    up: a.up || b.up,
    down: a.down || b.down,
    guard: a.guard || b.guard,
    lightPunch: a.lightPunch || b.lightPunch,
    heavyPunch: a.heavyPunch || b.heavyPunch,
    kick: a.kick || b.kick,
  };
}

export function pollStandardGamepad(pad: Gamepad | null | undefined): RawInputState {
  const out = createEmptyRawInput();
  if (!pad || !pad.connected) return out;

  const axisX = pad.axes[0] ?? 0;
  const axisY = pad.axes[1] ?? 0;
  const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);

  // D-pad (12=up, 13=down, 14=left, 15=right) OR Left Stick with deadzone
  out.left = btn(14) || axisX < -GAMEPAD_DEADZONE;
  out.right = btn(15) || axisX > GAMEPAD_DEADZONE;
  out.up = btn(12) || axisY < -GAMEPAD_DEADZONE;
  out.down = btn(13) || axisY > GAMEPAD_DEADZONE;

  // Standard layout (Xbox / DualSense):
  // 2 (X/Square) = Light Punch, 3 (Y/Triangle) = Heavy Punch, 0/1 (A/B / Cross/Circle) = Kick
  // 4/5/6/7 (LB/RB/LT/RT) = Guard
  out.lightPunch = btn(2);
  out.heavyPunch = btn(3);
  out.kick = btn(0) || btn(1);
  out.guard = btn(4) || btn(5) || btn(6) || btn(7);

  return out;
}

export function toPlayerIntent(raw: RawInputState, facing: Facing): PlayerIntent {
  const moveX: -1 | 0 | 1 = raw.left === raw.right ? 0 : raw.left ? -1 : 1;
  const forward = moveX === facing;
  const back = moveX === -facing;
  return {
    moveX,
    forward,
    back,
    up: raw.up,
    down: raw.down,
    guardHeld: raw.guard || back,
  };
}

/**
 * Edge detector + 6-frame buffer feeder usable both in browser and headless unit tests.
 */
export class PlayerInputController {
  readonly buffer: InputBuffer;
  private prev: RawInputState = createEmptyRawInput();

  constructor(bufferFrames: number = INPUT_BUFFER_FRAMES) {
    this.buffer = new InputBuffer(bufferFrames);
  }

  sample(raw: RawInputState, facing: Facing): PlayerFrameInput {
    // Decrement existing entries before pushing new edges so newly pressed inputs have full 6 frames
    this.buffer.tick();

    if (raw.lightPunch && !this.prev.lightPunch) this.buffer.push('lightPunch');
    if (raw.heavyPunch && !this.prev.heavyPunch) this.buffer.push('heavyPunch');
    if (raw.kick && !this.prev.kick) this.buffer.push('kick');
    if (raw.up && !this.prev.up) this.buffer.push('jump');

    this.prev = { ...raw };

    return {
      raw,
      intent: toPlayerIntent(raw, facing),
      buffer: this.buffer,
    };
  }

  reset(): void {
    this.prev = createEmptyRawInput();
    this.buffer.clear();
  }
}

/**
 * Browser keyboard + Gamepad API hardware adapter.
 */
export class InputManager {
  private readonly pressedKeys = new Set<string>();
  private readonly controllers: [PlayerInputController, PlayerInputController] = [
    new PlayerInputController(INPUT_BUFFER_FRAMES),
    new PlayerInputController(INPUT_BUFFER_FRAMES),
  ];
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;

  constructor() {
    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      this.pressedKeys.add(e.code);
    };

    this.onKeyUpBound = (e: KeyboardEvent) => {
      this.pressedKeys.delete(e.code);
    };

    this.onBlurBound = () => {
      this.pressedKeys.clear();
    };
  }

  attach(): void {
    window.addEventListener('keydown', this.onKeyDownBound, { passive: false });
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    this.pressedKeys.clear();
  }

  getKeyboardRaw(playerId: 0 | 1): RawInputState {
    const map = playerId === 0 ? P1_KEY_BINDINGS : P2_KEY_BINDINGS;
    const raw = createEmptyRawInput();
    for (const [code, action] of Object.entries(map)) {
      if (this.pressedKeys.has(code)) {
        raw[action] = true;
      }
    }
    return raw;
  }

  getGamepadConnected(): [boolean, boolean] {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return [false, false];
    }
    const pads = navigator.getGamepads();
    return [Boolean(pads[0]?.connected), Boolean(pads[1]?.connected)];
  }

  getRawInput(playerId: 0 | 1): RawInputState {
    const kb = this.getKeyboardRaw(playerId);
    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return kb;
    }
    const pad = navigator.getGamepads()[playerId];
    return mergeRawInputs(kb, pollStandardGamepad(pad));
  }

  samplePlayer(playerId: 0 | 1, facing: Facing, overrideRaw?: RawInputState): PlayerFrameInput {
    const raw = overrideRaw ?? this.getRawInput(playerId);
    return this.controllers[playerId].sample(raw, facing);
  }

  reset(): void {
    this.controllers[0].reset();
    this.controllers[1].reset();
  }
}
