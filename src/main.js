// 진입점 — 에셋 로딩 → 게임/UI 조립 → 고정 timestep 루프 시작
import { loadAssets } from './core/assets.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { GameLoop } from './core/loop.js';
import { load } from './core/storage.js';
import { Game } from './game/game.js';
import { UI, DEFAULT_SETTINGS } from './ui/ui.js';
import { DebugPanel } from './ui/debug.js';
import { setupJoystick } from './ui/joystick.js';
import { Navigator } from './ui/navigator.js';
import { createBackend } from './services/backend.js';

async function boot() {
  const fill = document.getElementById('loading-fill');
  const [assets, backend] = await Promise.all([
    loadAssets((p) => (fill.style.width = `${Math.round(p * 100)}%`)),
    createBackend(),
  ]);
  const optimized = !new URLSearchParams(location.search).has('naive');
  const input = new Input();
  const audio = new Audio();
  const settings = load('settings', DEFAULT_SETTINGS);
  const game = new Game({ canvas: document.getElementById('game'), assets, input, audio, settings, optimized });
  const ui = new UI({ game, input, audio, backend, onSettings: (s) => game.applySettings(s) });
  const nav = new Navigator(game);
  const debug = new DebugPanel(game, input);
  setupJoystick(input);

  const loop = new GameLoop({
    update: (dt) => {
      const t0 = performance.now();
      game.update(dt);
      debug.step(performance.now() - t0);
    },
    render: (frameDt) => {
      game.render(frameDt);
      ui.updateHud();
      nav.update(frameDt);
      debug.frame(frameDt);
    },
  });
  loop.start();
  document.getElementById('loading').hidden = true;
  game.toMenu();

  window.__game = game; // 디버깅·자동 테스트용
  window.__backend = backend;
  window.__debug = debug;
}

boot().catch((err) => {
  console.error(err);
  document.getElementById('loading-text').textContent = `로딩 실패: ${err.message}`;
});
