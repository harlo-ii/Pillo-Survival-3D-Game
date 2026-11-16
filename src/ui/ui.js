// HTML 오버레이 UI — HUD(F-12), 메뉴(F-13), 레벨업 카드(F-08), 결과 차트(F-14), 설정(F-15), 기록(F-17)
import { MISSIONS, WEAPONS, BOSS } from '../config/balance.js';
import { ACTIONS, keyLabel } from '../core/input.js';
import { load, save } from '../core/storage.js';
import { fmtTime } from '../game/game.js';
import { PALETTES } from '../game/palette.js';
import { barChart, lineChart } from './charts.js';

const $ = (id) => document.getElementById(id);

export const DEFAULT_SETTINGS = { colorblind: false, shake: true, damageFx: true, master: 0.8, sfx: 0.8, bgm: 0.5, muted: false };
const DEFAULT_RECORDS = { longestSurvival: 0, mostKills: 0, highestLevel: 0, runs: 0, clears: {}, bestClearTime: {} };

export class UI {
  constructor({ game, input, audio, onSettings }) {
    this.game = game;
    this.input = input;
    this.audio = audio;
    this.onSettings = onSettings;
    this.settings = load('settings', DEFAULT_SETTINGS);
    this.records = load('records', DEFAULT_RECORDS);
    this.stack = [];
    this.lastMission = 'survive';
    document.body.classList.toggle('cb', this.settings.colorblind);

    this._bindButtons();
    this._bindKeys();
    this._buildStages();
    this._bindSettings();

    game.on('state', (s) => this._onState(s));
    game.on('levelup', (cards) => this._showCards(cards));
    game.on('gameover', (sum) => this._showResult(sum));
    game.on('clear', (sum) => this._showResult(sum));
    game.on('toast', (msg) => this.toast(msg));
    game.on('hurt', () => {
      if (!this.settings.damageFx) return;
      const v = $('hurt-vignette');
      v.classList.add('on');
      requestAnimationFrame(() => requestAnimationFrame(() => v.classList.remove('on')));
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.state === 'playing') game.pause();
    });
  }

  // ───────── 화면 전환 ─────────
  show(id, { push = false, keep = false } = {}) {
    if (push && this.current) this.stack.push(this.current);
    if (!push && !keep) this.stack = [];
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
    this.current = id;
    if (id) {
      const scr = $(id);
      requestAnimationFrame(() => {
        const first = scr.querySelector('.primary, .stage, .card, button, input');
        first?.focus({ preventScroll: true });
      });
    }
  }

  back() {
    const prev = this.stack.pop();
    if (prev) this.show(prev, { keep: true });
    else if (this.game.state === 'paused') this.show('screen-pause');
    else this.show('screen-start');
  }

  hideAll() {
    for (const s of document.querySelectorAll('.screen')) s.hidden = true;
    this.current = null;
    this.stack = [];
  }

  _onState(s) {
    $('hud').hidden = s === 'menu';
    if (s === 'menu') { this._buildStages(); this.show('screen-start'); }
    else if (s === 'playing') this.hideAll();
    else if (s === 'paused') { this._fillBuild(); this.show('screen-pause'); }
  }

  _bindButtons() {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-action]');
      if (!b) return;
      this.audio.unlock();
      this.audio.play('ui', { volume: 0.4 });
      const a = b.dataset.action;
      const g = this.game;
      switch (a) {
        case 'settings': this._fillSettings(); this.show('screen-settings', { push: true }); break;
        case 'records': this._fillRecords(); this.show('screen-records', { push: true }); break;
        case 'help': this._fillHelp(); this.show('screen-help', { push: true }); break;
        case 'back': this.back(); break;
        case 'resume': g.resume(); break;
        case 'restart': g.start(this.lastMission); break;
        case 'menu': g.toMenu(); break;
        case 'reset-keys': this.input.resetBindings(); this._fillKeymap(); this._fillHelp(); break;
      }
    });
  }

  _bindKeys() {
    this.input.onKey((e) => {
      const g = this.game;
      // 레벨업 카드: 1~3
      if (g.state === 'levelup') {
        const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
        if (n != null) { this._pick(n); return; }
      }
      if (this.input.isAction('pause', e.code)) {
        if (g.state === 'playing') { g.pause(); return; }
        if (g.state === 'paused' && this.current === 'screen-pause') { g.resume(); return; }
        if (this.current && this.stack.length) { this.back(); return; }
      }
      // 화살표로 메뉴 포커스 이동 (F-13: 키보드만으로 조작)
      if (this.current && e.code.startsWith('Arrow')) {
        const active = document.activeElement;
        if (active && active.type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return;
        const items = [...$(this.current).querySelectorAll('button, input')].filter((x) => x.offsetParent !== null);
        if (!items.length) return;
        e.preventDefault?.();
        const i = items.indexOf(active);
        const dir = e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : -1;
        items[(i + dir + items.length) % items.length].focus();
      }
    });
  }

  // ───────── 시작 화면 ─────────
  _buildStages() {
    const list = $('stage-list');
    list.innerHTML = '';
    Object.values(MISSIONS).forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'stage' + (this.records.clears[m.id] ? ' cleared' : '');
      const best = this.records.bestClearTime[m.id];
      b.innerHTML = `<span class="n">STAGE ${i + 1}</span><span class="t">${m.name.split('· ')[1]}</span><span class="d">${m.goal}</span><span class="best">${best ? `최단 클리어 ${fmtTime(best)}` : '기록 없음'}</span>`;
      b.addEventListener('click', () => {
        this.audio.unlock(); // 디코딩을 기다리지 않고 바로 시작
        this.lastMission = m.id;
        this.game.start(m.id);
      });
      list.appendChild(b);
    });
  }

  _fillHelp() {
    const b = this.input.bindings;
    $('help-move').textContent = `${['up', 'left', 'down', 'right'].map((a) => keyLabel(b[a][0])).join('')} / ${['up', 'left', 'down', 'right'].map((a) => keyLabel(b[a][1])).join('')}`;
    $('help-pause').textContent = b.pause.filter(Boolean).map(keyLabel).join(' / ');
  }

  _fillBuild() {
    const g = this.game;
    const ws = Object.entries(g.weapons.owned).map(([k, v]) => `${WEAPONS[k].icon} ${WEAPONS[k].name} Lv${v}`).join(' · ');
    const ps = g.summary(false).passives.join(' · ') || '없음';
    $('pause-build').innerHTML = `<div>${g.mission.name} — ${g.mission.goal}</div><div>무기: ${ws}</div><div>패시브: ${ps}</div>`;
  }

  // ───────── 레벨업 ─────────
  _showCards(cards) {
    const box = $('cards');
    box.innerHTML = '';
    cards.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'card';
      b.setAttribute('aria-label', `${i + 1}번: ${c.title} ${c.tag}. ${c.desc}`);
      b.innerHTML = `<span class="key">${i + 1}</span><span class="ic" aria-hidden="true">${c.icon}</span><span class="ti">${c.title}</span><span class="tag">${c.tag}</span><span class="de">${c.desc}</span>`;
      b.addEventListener('click', () => this._pick(i));
      box.appendChild(b);
    });
    this.show('screen-levelup');
    // 이동 키를 누른 채 레벨업되면 의도치 않은 선택을 막기 위해 잠깐 입력을 막는다
    this.cardLock = performance.now() + 250;
  }

  _pick(i) {
    if (performance.now() < (this.cardLock || 0)) return;
    this.audio.play('ui', { volume: 0.6 });
    this.game.chooseCard(i);
  }

  // ───────── 결과 ─────────
  _showResult(sum) {
    const r = this.records;
    r.runs++;
    const newRec = [];
    if (sum.time > r.longestSurvival) { r.longestSurvival = sum.time; newRec.push('최장 생존'); }
    if (sum.kills > r.mostKills) { r.mostKills = sum.kills; newRec.push('최다 처치'); }
    if (sum.level > r.highestLevel) { r.highestLevel = sum.level; newRec.push('최고 레벨'); }
    if (sum.cleared) {
      r.clears[sum.mission.id] = true;
      const prev = r.bestClearTime[sum.mission.id];
      if (!prev || sum.time < prev) { r.bestClearTime[sum.mission.id] = sum.time; newRec.push('최단 클리어'); }
    }
    save('records', r);

    $('result-title').textContent = sum.cleared ? '스테이지 클리어!' : '게임 오버';
    $('result-sub').textContent = `${sum.mission.name} — ${sum.mission.goal}`;
    const kpi = (v, k) => `<div class="kpi"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    $('result-kpis').innerHTML = kpi(fmtTime(sum.time), '생존 시간') + kpi(sum.kills.toLocaleString('ko-KR'), '처치 수') + kpi(`Lv ${sum.level}`, '레벨') + kpi(sum.gems, '젬 수집');

    const pal = PALETTES[this.settings.colorblind ? 'colorblind' : 'default'].chart;
    const dmg = $('chart-damage');
    dmg.innerHTML = '';
    dmg.appendChild(barChart(
      Object.keys(WEAPONS).map((k, i) => ({ label: WEAPONS[k].name, value: sum.stats.damage[k] || 0, color: pal[i] })),
      { title: '무기별 피해량' },
    ));
    const kc = $('chart-kills');
    kc.innerHTML = '';
    const markers = sum.time >= BOSS.spawnAt ? [{ time: BOSS.spawnAt, label: '보스' }] : [];
    kc.appendChild(lineChart(sum.stats.killsByBucket, { color: pal[1], title: '시간대별 처치 수', markers }));
    $('result-record').textContent = newRec.length ? `★ 새 기록: ${newRec.join(', ')}` : '';
    this.show('screen-result');
  }

  _fillRecords() {
    const r = this.records;
    const row = (k, v) => `<div class="r"><span>${k}</span><b>${v}</b></div>`;
    $('records').innerHTML =
      row('최장 생존 시간', fmtTime(r.longestSurvival)) +
      row('최다 처치 수', r.mostKills.toLocaleString('ko-KR')) +
      row('최고 레벨', r.highestLevel ? `Lv ${r.highestLevel}` : '—') +
      Object.values(MISSIONS).map((m) => row(`${m.name} 최단 클리어`, r.bestClearTime[m.id] ? fmtTime(r.bestClearTime[m.id]) : '—')).join('') +
      row('플레이 횟수', r.runs);
  }

  // ───────── 설정 ─────────
  _bindSettings() {
    const s = this.settings;
    const apply = () => {
      save('settings', s);
      document.body.classList.toggle('cb', s.colorblind);
      this.audio.setVolume({ master: s.master, sfx: s.sfx, bgm: s.bgm, muted: s.muted });
      this.onSettings(s);
    };
    for (const k of ['colorblind', 'shake', 'damageFx', 'muted']) {
      const id = { colorblind: 'set-colorblind', shake: 'set-shake', damageFx: 'set-damagefx', muted: 'set-mute' }[k];
      $(id).addEventListener('change', (e) => { s[k] = e.target.checked; apply(); });
    }
    for (const k of ['master', 'sfx', 'bgm']) {
      $('set-' + k).addEventListener('input', (e) => { s[k] = +e.target.value; apply(); });
    }
    this.applySettings = apply;
    apply();
  }

  _fillSettings() {
    const s = this.settings;
    $('set-colorblind').checked = s.colorblind;
    $('set-shake').checked = s.shake;
    $('set-damagefx').checked = s.damageFx;
    $('set-mute').checked = s.muted;
    $('set-master').value = s.master;
    $('set-sfx').value = s.sfx;
    $('set-bgm').value = s.bgm;
    this._fillKeymap();
  }

  _fillKeymap() {
    const box = $('keymap');
    box.innerHTML = '';
    for (const [action, label] of Object.entries(ACTIONS)) {
      const row = document.createElement('div');
      row.className = 'km';
      row.innerHTML = `<span>${label}</span>`;
      [0, 1].forEach((slot) => {
        const b = document.createElement('button');
        b.textContent = keyLabel(this.input.bindings[action][slot]);
        b.setAttribute('aria-label', `${label} 키 ${slot + 1}: ${b.textContent}. 눌러서 변경`);
        b.addEventListener('click', () => {
          b.classList.add('listening');
          b.textContent = '입력…';
          this.input.capture = (code) => {
            this.input.rebind(action, slot, code);
            this._fillKeymap();
            box.querySelectorAll('button')[[...Object.keys(ACTIONS)].indexOf(action) * 2 + slot]?.focus();
          };
        });
        row.appendChild(b);
      });
      box.appendChild(row);
    }
  }

  // ───────── HUD ─────────
  updateHud() {
    const g = this.game;
    if (g.state === 'menu') return;
    const p = g.player;
    const hpPct = (p.hp / p.maxHp) * 100;
    $('hud-hp').style.width = hpPct + '%';
    $('hud-hp-text').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('hud-hp-meter').setAttribute('aria-valuenow', Math.ceil(p.hp));
    $('hud-xp').style.width = (g.xp / g.xpNext) * 100 + '%';
    $('hud-level').textContent = `Lv ${g.level}`;
    $('hud-time').textContent = fmtTime(g.time);
    $('hud-kills').textContent = g.kills.toLocaleString('ko-KR');
    const m = g.missionProgress();
    $('hud-mission-name').textContent = g.mission.name;
    $('hud-mission').style.width = (m.value / m.target) * 100 + '%';
    $('hud-mission-text').textContent = m.label;
    const bossOn = g.boss.active && !g.boss.dead;
    $('hud-boss').hidden = !bossOn;
    if (bossOn) $('hud-boss-fill').style.width = (g.boss.hp / g.boss.maxHp) * 100 + '%';
    const wkey = JSON.stringify(g.weapons.owned);
    if (wkey !== this._wkey) {
      this._wkey = wkey;
      $('hud-weapons').innerHTML = Object.entries(g.weapons.owned).map(([k, v]) => `<div class="w" title="${WEAPONS[k].name}">${WEAPONS[k].icon}<b>${v}</b></div>`).join('');
    }
  }

  toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }
}
