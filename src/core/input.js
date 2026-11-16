// 입력 관리자 (WBS 2.3) — 키 리매핑 가능한 액션 단위 입력
import { load, save } from './storage.js';

export const ACTIONS = {
  up: '위로 이동',
  down: '아래로 이동',
  left: '왼쪽 이동',
  right: '오른쪽 이동',
  pause: '일시정지',
};

const DEFAULT_BINDINGS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  pause: ['Escape', 'KeyP'],
};

export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift' };
  return map[code] || code;
}

export class Input {
  constructor() {
    this.down = new Set();
    this.bindings = load('bindings', DEFAULT_BINDINGS);
    this.listeners = new Set();
    this.capture = null; // 리매핑 중이면 다음 키를 가로챈다
    this.joy = { x: 0, z: 0 };

    window.addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault();
        const cb = this.capture;
        this.capture = null;
        cb(e.code);
        return;
      }
      if (e.code.startsWith('Arrow') || e.code === 'Space') {
        // 메뉴의 포커스 이동은 허용하되 페이지 스크롤은 막는다
        if (!(document.activeElement && document.activeElement.closest('.screen'))) e.preventDefault();
      }
      if (!e.repeat) for (const l of this.listeners) l(e);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  onKey(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  isAction(action, code) {
    return this.bindings[action]?.includes(code);
  }

  pressed(action) {
    const keys = this.bindings[action];
    return keys ? keys.some((k) => this.down.has(k)) : false;
  }

  // 정규화된 이동 벡터 (대각선 속도 동일 — F-01)
  moveVector() {
    let x = (this.pressed('right') ? 1 : 0) - (this.pressed('left') ? 1 : 0);
    let z = (this.pressed('down') ? 1 : 0) - (this.pressed('up') ? 1 : 0);
    x += this.joy.x;
    z += this.joy.z;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    return { x, z };
  }

  rebind(action, slot, code) {
    // 다른 액션에 같은 키가 있으면 제거해서 충돌을 막는다
    for (const a of Object.keys(this.bindings)) {
      this.bindings[a] = this.bindings[a].map((k) => (k === code ? null : k));
    }
    this.bindings[action][slot] = code;
    save('bindings', this.bindings);
  }

  resetBindings() {
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    save('bindings', this.bindings);
  }
}
