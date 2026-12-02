import type { InputState } from './simulation';

export type KeyboardLayout = 'azerty' | 'qwerty';

export type ControlAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'flip'
  | 'dash'
  | 'hack'
  | 'interact'
  | 'tube'
  | 'freeze'
  | 'slowTime'
  | 'chronoSnap'
  | 'magnetAttract'
  | 'magnetRepel'
  | 'respawn'
  | 'mute'
  | 'map'
  | 'pause';

const KBD_LAYOUT_STORAGE_KEY = 'gravity_protocol_kbd_layout_v1';

export function loadKeyboardLayout(): KeyboardLayout {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(KBD_LAYOUT_STORAGE_KEY);
      if (saved === 'azerty' || saved === 'qwerty') return saved;
    }
  } catch {
    // Ignore storage read errors in headless / restricted contexts
  }
  return 'azerty';
}

export function saveKeyboardLayout(layout: KeyboardLayout): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KBD_LAYOUT_STORAGE_KEY, layout);
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Resolves a DOM KeyboardEvent (code + key) into a semantic game action for either AZERTY (ZQSD / A=Slow)
 * or QWERTY (WASD / Q=Slow). Supports physical AZERTY scan-codes AND logical printed letters seamlessly.
 */
export function resolveKeyboardAction(code: string, key: string, layout: KeyboardLayout): ControlAction | null {
  const k = (key || '').toLowerCase();

  if (code === 'ArrowLeft') return 'left';
  if (code === 'ArrowRight') return 'right';
  if (code === 'ArrowUp') return 'up';
  if (code === 'ArrowDown') return 'down';
  if (code === 'Space') return 'jump';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'dash';
  if (code === 'Tab') return 'map';
  if (code === 'Escape' || code === 'KeyP') return 'pause';

  if (layout === 'azerty') {
    // AZERTY directional cluster: Z (up), Q (left), S (down), D (right), A (Slow Time)
    if (k === 'z' || code === 'KeyW') return 'up';
    if (k === 'q' || (code === 'KeyA' && k !== 'a')) return 'left';
    if (k === 's' || code === 'KeyS') return 'down';
    if (k === 'd' || code === 'KeyD') return 'right';
    if (k === 'a' || (code === 'KeyQ' && k !== 'q')) return 'slowTime';
  } else {
    if (code === 'KeyW') return 'up';
    if (code === 'KeyA') return 'left';
    if (code === 'KeyS') return 'down';
    if (code === 'KeyD') return 'right';
    if (code === 'KeyQ') return 'slowTime';
  }

  if (code === 'KeyF' || k === 'f') return 'flip';
  if (code === 'KeyH' || k === 'h') return 'hack';
  if (code === 'KeyC' || k === 'c') return 'interact';
  if (code === 'KeyG' || k === 'g') return 'tube';
  if (code === 'KeyE' || k === 'e') return 'freeze';
  if (code === 'KeyT' || k === 't') return 'chronoSnap';
  if (code === 'KeyX' || k === 'x') return 'magnetAttract';
  if (code === 'KeyV' || k === 'v') return 'magnetRepel';
  if (code === 'KeyR' || k === 'r') return 'respawn';
  if (code === 'KeyM' || k === 'm') return 'mute';

  return null;
}

export interface GamepadEdgeState {
  jump: boolean;
  dash: boolean;
  flip: boolean;
  hack: boolean;
  interact: boolean;
  tube: boolean;
  freeze: boolean;
  slowTime: boolean;
  chronoSnap: boolean;
  respawn: boolean;
  map: boolean;
  pause: boolean;
}

export interface GamepadPollResult {
  connectedName: string | null;
  held: InputState;
  edges: GamepadEdgeState;
  nextButtons: boolean[];
}

export interface GamepadLike {
  connected: boolean;
  id: string;
  axes: ReadonlyArray<number>;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
}

const EMPTY_EDGES: GamepadEdgeState = {
  jump: false,
  dash: false,
  flip: false,
  hack: false,
  interact: false,
  tube: false,
  freeze: false,
  slowTime: false,
  chronoSnap: false,
  respawn: false,
  map: false,
  pause: false,
};

/**
 * Evaluates a standard W3C Gamepad snapshot against previous frame button states
 * to emit clean held InputState + rising-edge action triggers.
 */
export function evaluateGamepadSnapshot(
  pad: GamepadLike | null | undefined,
  prevButtons: ReadonlyArray<boolean>
): GamepadPollResult {
  if (!pad || !pad.connected) {
    return {
      connectedName: null,
      held: {
        left: false,
        right: false,
        up: false,
        down: false,
        jumpHeld: false,
        dashHeld: false,
        magnetAttract: false,
        magnetRepel: false,
      },
      edges: { ...EMPTY_EDGES },
      nextButtons: [],
    };
  }

  const isDown = (idx: number, analogThreshold = 0.45): boolean => {
    const b = pad.buttons[idx];
    if (!b) return false;
    return Boolean(b.pressed || b.value > analogThreshold);
  };

  const curButtons: boolean[] = [];
  for (let i = 0; i < 16; i++) {
    curButtons.push(isDown(i));
  }
  const justPressed = (idx: number): boolean => Boolean(curButtons[idx] && !prevButtons[idx]);

  const lx = pad.axes[0] ?? 0;
  const ly = pad.axes[1] ?? 0;
  const rx = pad.axes[2] ?? 0;

  const held: InputState = {
    left: lx < -0.24 || curButtons[14],
    right: lx > 0.24 || curButtons[15],
    up: ly < -0.28 || curButtons[12],
    down: ly > 0.28 || curButtons[13],
    jumpHeld: curButtons[0],
    dashHeld: curButtons[7],
    magnetAttract: rx < -0.45,
    magnetRepel: rx > 0.45,
  };

  const edges: GamepadEdgeState = {
    jump: justPressed(0),       // A / Cross
    interact: justPressed(1),   // B / Circle
    flip: justPressed(2),       // X / Square
    tube: justPressed(3),       // Y / Triangle
    freeze: justPressed(4),     // LB / L1
    slowTime: justPressed(5),   // RB / R1
    hack: justPressed(6),       // LT / L2
    dash: justPressed(7),       // RT / R2
    map: justPressed(8),        // View / Select / Share
    pause: justPressed(9),      // Menu / Start / Options
    respawn: justPressed(10),   // L3
    chronoSnap: justPressed(11),// R3
  };

  return {
    connectedName: pad.id || 'Manette Standard',
    held,
    edges,
    nextButtons: curButtons,
  };
}

export function pollBrowserGamepad(prevButtons: ReadonlyArray<boolean>): GamepadPollResult {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return evaluateGamepadSnapshot(null, prevButtons);
  }
  const pads = navigator.getGamepads();
  let activePad: GamepadLike | null = null;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p && p.connected) {
      activePad = p;
      break;
    }
  }
  return evaluateGamepadSnapshot(activePad, prevButtons);
}

export function mergeControlInputs(kbd: InputState, pad: InputState): InputState {
  return {
    left: kbd.left || pad.left,
    right: kbd.right || pad.right,
    up: kbd.up || pad.up,
    down: kbd.down || pad.down,
    jumpHeld: Boolean(kbd.jumpHeld || pad.jumpHeld),
    dashHeld: Boolean(kbd.dashHeld || pad.dashHeld),
    magnetAttract: Boolean(kbd.magnetAttract || pad.magnetAttract),
    magnetRepel: Boolean(kbd.magnetRepel || pad.magnetRepel),
  };
}
