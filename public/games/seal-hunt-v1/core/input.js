// core/input.js
export function attachPointer(canvas, onMove, onDown, onUp) {
  const rectOf = () => canvas.getBoundingClientRect();
  const getPoint = (e) => {
    const r = rectOf();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // enable unified pointer events
  canvas.style.touchAction = 'none';

  // Follow one contact. Lifting a second finger must not cancel steering.
  let activeId = null;
  const down = (e) => {
    if (activeId !== null || e.button !== 0) return;
    activeId = e.pointerId;
    if (e.isTrusted) canvas.setPointerCapture(activeId);
    onDown(getPoint(e));
  };
  const move = (e) => {
    if (e.pointerId === activeId) onMove(getPoint(e));
  };
  const release = () => {
    if (activeId === null) return;
    const id = activeId;
    activeId = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    onUp();
  };
  const up = (e) => { if (e.pointerId === activeId) release(); };

  canvas.addEventListener('pointerdown', down, { passive: true });
  canvas.addEventListener('pointermove', move, { passive: true });
  canvas.addEventListener('lostpointercapture', up, { passive: true });
  window.addEventListener('pointerup', up, { passive: true });
  window.addEventListener('pointercancel', up, { passive: true });
  return release;
}

// ————————————————————————————————————————————————
// Keyboard input (normalized to up/down/left/right booleans)
// Exports a small controller with .state and .destroy()

export const DEFAULT_KEYS = {
  left:  ['ArrowLeft', 'a', 'A'],
  right: ['ArrowRight','d', 'D'],
  up:    ['ArrowUp',   'w', 'W'],
  down:  ['ArrowDown', 's', 'S'],
};

function _matches(key, list){ return list.includes(key); }

export function attachKeyboard(target = window, keymap = DEFAULT_KEYS) {
  const state = { left:false, right:false, up:false, down:false };
  const set = (key, val) => {
    if (_matches(key, keymap.left))  state.left  = val;
    if (_matches(key, keymap.right)) state.right = val;
    if (_matches(key, keymap.up))    state.up    = val;
    if (_matches(key, keymap.down))  state.down  = val;
  };

  const key = (e) => /^Key[WASD]$/.test(e.code) ? e.code[3] : e.key;
  const onKeyDown = (e) => { if (!e.metaKey && !e.altKey && !e.ctrlKey) set(key(e), true); };
  const onKeyUp   = (e) => { set(key(e), false); };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup',   onKeyUp);

  return {
    state, keymap,
    reset(){
      state.left = state.right = state.up = state.down = false;
    },
    destroy(){
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup',   onKeyUp);
    }
  };
}