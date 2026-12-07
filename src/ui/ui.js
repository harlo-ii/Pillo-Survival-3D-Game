// HTML 오버레이 UI — HUD(F-12), 메뉴(F-13), 레벨업 카드(F-08), 결과 차트(F-14), 설정(F-15),
// 라운드 클리어(검토 1), 내 기록·순위표·닉네임(검토 5·6)
import { WEAPONS, ROUND } from '../config/balance.js';
import { ACTIONS, keyLabel } from '../core/input.js';
import { load, save } from '../core/storage.js';
import { fmtTime } from '../game/game.js';
import { PALETTES } from '../game/palette.js';
import { barChart, lineChart } from './charts.js';
import { NICK_RULE } from '../services/backend.js';

const $ = (id) => document.getElementById(id);

export const DEFAULT_SETTINGS = { colorblind: false, shake: true, damageFx: true, master: 0.8, sfx: 0.8, bgm: 0.5, muted: false };
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Math.round(n || 0).toLocaleString('ko-KR');

export class UI {
  constructor({ game, input, audio, onSettings, backend }) {
    this.game = game;
    this.backend = backend;
    this.input = input;
    this.audio = audio;
    this.onSettings = onSettings;
    this.settings = load('settings', DEFAULT_SETTINGS);
    this.stack = [];
    document.body.classList.toggle('cb', this.settings.colorblind);

    this._bindButtons();
    this._bindKeys();
    this._bindSettings();
    this._bindNickname();
    backend.onUser(() => { if (this.current === 'screen-start') this._fillAccount(); });

    game.on('state', (s) => this._onState(s));
    game.on('levelup', (cards) => this._showCards(cards));
    game.on('gameover', (sum) => this._showResult(sum));
    game.on('roundclear', (info) => this._showRoundClear(info));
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
    if (s === 'menu') { this._fillAccount(); this.show('screen-start'); }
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
        case 'start': this.audio.unlock(); g.start(); break;
        case 'leaderboard': this._showLeaderboard(); break;
        case 'login': this._login(); break;
        case 'logout': this.backend.signOut(); break;
        case 'nickname': this._openNickname(); break;
        case 'next-round': g.nextRound(); break;
        case 'help': this._fillHelp(); this.show('screen-help', { push: true }); break;
        case 'back': this.back(); break;
        case 'resume': g.resume(); break;
        case 'restart': g.start(); break;
        case 'menu': g.toMenu(); break;
        case 'reset-keys': this.input.resetBindings(); this._fillKeymap(); this._fillHelp(); break;
      }
    });
  }

  _bindKeys() {
    this.input.onKey((e) => {
      const g = this.game;
      // 레벨업 카드: 1~3
      if (g.state === 'roundclear' && (e.code === 'Enter' || e.code === 'Space') && performance.now() > (this.roundLock || 0)) {
        e.preventDefault?.();
        g.nextRound();
        return;
      }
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

  // ───────── 시작 화면: 내 기록·순위 (검토 5·6) ─────────
  async _fillAccount() {
    const be = this.backend;
    const u = be.user;
    $('account-mode').textContent = be.mode === 'firebase' ? 'Google 로그인' : '로컬 모드';
    const body = $('account-body');
    const act = $('account-actions');
    if (!u) {
      body.innerHTML = `<p class="muted">${be.mode === 'firebase' ? '로그인하면 최고 기록이 저장되고 순위표에 올라갑니다.' : '닉네임을 정하면 이 브라우저에 기록이 저장되고 순위표에 올라갑니다.'}</p>`;
      act.innerHTML = `<button data-action="login" class="primary-outline">${be.mode === 'firebase' ? 'Google로 로그인' : '닉네임 정하기'}</button>`;
      return;
    }
    if (!u.nickname) {
      body.innerHTML = '<p class="muted">순위표에 쓸 닉네임을 정해 주세요.</p>';
      act.innerHTML = '<button data-action="nickname" class="primary-outline">닉네임 정하기</button><button data-action="logout">로그아웃</button>';
      return;
    }
    body.innerHTML = `<div class="who"><b>${esc(u.nickname)}</b></div><div class="stat-row"><div><span class="v" id="acc-round">…</span><span class="k">최고 라운드</span></div><div><span class="v" id="acc-score">…</span><span class="k">최고 점수</span></div><div><span class="v" id="acc-rank">…</span><span class="k">내 순위</span></div></div>`;
    act.innerHTML = `<button data-action="nickname">닉네임 변경</button><button data-action="logout">${be.mode === 'firebase' ? '로그아웃' : '다른 이름으로'}</button>`;
    try {
      const [rec, rank] = await Promise.all([be.getMyRecord(), be.getMyRank()]);
      if (!$('acc-round')) return;
      $('acc-round').textContent = rec?.bestRound ? `R${rec.bestRound}` : '—';
      $('acc-score').textContent = rec?.bestRound ? num(rec.bestScore) : '—';
      $('acc-rank').textContent = rank ? `${rank.rank}위` : '—';
      if (rank) $('acc-rank').title = `전체 ${rank.total}명 중`;
    } catch (e) {
      console.warn(e);
      if ($('acc-rank')) $('acc-rank').textContent = '오류';
    }
  }

  async _login() {
    try {
      const r = await this.backend.signIn();
      if (r?.needNickname) this._openNickname();
      else this._fillAccount();
    } catch (e) {
      console.warn(e);
      this.toast(e?.code === 'auth/popup-closed-by-user' ? '로그인을 취소했어요' : '로그인에 실패했어요');
    }
  }

  _openNickname() {
    $('nick-input').value = this.backend.user?.nickname || '';
    $('nick-error').textContent = '';
    this.show('screen-nickname', { push: true });
    requestAnimationFrame(() => $('nick-input').focus());
  }

  _bindNickname() {
    $('nick-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('nick-input').value.trim();
      if (!NICK_RULE.test(name)) {
        $('nick-error').textContent = '2~12자, 한글·영문·숫자·공백·_- 만 쓸 수 있어요.';
        return;
      }
      try {
        await this.backend.setNickname(name);
        this.back();
        this._fillAccount();
        if (this.pendingSubmit) { const s = this.pendingSubmit; this.pendingSubmit = null; this._submitRun(s); }
      } catch (err) {
        console.warn(err);
        $('nick-error').textContent = '저장하지 못했어요. 잠시 후 다시 시도해 주세요.';
      }
    });
  }

  // ───────── 순위표 (검토 6) ─────────
  async _showLeaderboard() {
    this.show('screen-leaderboard', { push: true });
    const be = this.backend;
    $('lb-table').innerHTML = '<tr><td class="muted">불러오는 중…</td></tr>';
    $('lb-me').innerHTML = '';
    $('lb-note').textContent = be.mode === 'firebase' ? '로그인한 플레이어 전체 순위' : '로컬 모드: 이 브라우저에서 플레이한 기록만 표시됩니다. (Firebase 연결 시 전체 순위)';
    try {
      const [top, rank, me] = await Promise.all([be.getTop(20), be.getMyRank(), be.getMyRecord()]);
      const uid = be.user?.uid;
      const rows = top.map((r, i) => `<tr class="${r.uid === uid ? 'mine' : ''}"><td class="rk">${i + 1}</td><td class="nm">${esc(r.nickname)}</td><td>R${r.bestRound}</td><td class="sc">${num(r.bestScore)}</td></tr>`).join('');
      $('lb-table').innerHTML = `<tr><th>순위</th><th>닉네임</th><th>최고 라운드</th><th>점수</th></tr>${rows || '<tr><td colspan="4" class="muted">아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!</td></tr>'}`;
      if (be.user?.nickname && me?.bestRound) {
        $('lb-me').innerHTML = `<span class="lbl">내 순위</span><b>${rank ? `${rank.rank}위` : '—'}</b><span>${esc(be.user.nickname)}</span><span>R${me.bestRound}</span><span>${num(me.bestScore)}점</span>${rank ? `<span class="muted">/ 전체 ${rank.total}명</span>` : ''}`;
      } else {
        $('lb-me').innerHTML = `<span class="muted">${be.user ? '아직 내 기록이 없어요.' : '로그인하면 내 순위를 볼 수 있어요.'}</span>`;
      }
    } catch (e) {
      console.warn(e);
      $('lb-table').innerHTML = '<tr><td class="muted">순위를 불러오지 못했어요. (Firestore 색인이 아직 만들어지는 중일 수 있어요)</td></tr>';
    }
  }

  _fillHelp() {
    const b = this.input.bindings;
    $('help-move').textContent = `${['up', 'left', 'down', 'right'].map((a) => keyLabel(b[a][0])).join('')} / ${['up', 'left', 'down', 'right'].map((a) => keyLabel(b[a][1])).join('')}`;
    $('help-pause').textContent = b.pause.filter(Boolean).map(keyLabel).join(' / ');
  }

  _fillBuild() {
    const g = this.game;
    const ws = Object.entries(g.weapons.owned).map(([k, v]) => `${WEAPONS[k].icon} ${WEAPONS[k].name} Lv${v}`).join(' · ');
    const ps = g.summary().passives.join(' · ') || '없음';
    $('pause-build').innerHTML = `<div>ROUND ${g.round} · 점수 ${num(g.score)}</div><div>무기: ${ws}</div><div>패시브: ${ps}</div>`;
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

  // ───────── 라운드 클리어 (검토 1·2) ─────────
  _showRoundClear(info) {
    $('round-eyebrow').textContent = `ROUND ${info.round} CLEAR`;
    $('round-title').textContent = `라운드 ${info.round} 클리어!`;
    const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
    $('round-breakdown').innerHTML =
      row('클리어 시간', fmtTime(info.time)) +
      row('보스 처치', `+${num(info.bossPts)}`) +
      row('빠른 클리어', info.fast ? `+${num(info.fast)}` : '—') +
      row('무피격', info.noHit ? `+${num(info.noHit)}` : `${info.hits}회 피격`) +
      `<tr class="total"><td>현재 점수</td><td>${num(info.score)}</td></tr>`;
    const n = info.next;
    const next = info.round + 1;
    $('round-next').textContent = `ROUND ${next} — 화살표를 따라 보스 제단으로`;
    const items = [];
    const names = { charge: '돌진', double: '2연속 돌진', barrage: '원형 탄막', summon: '졸개 소환', spiral: '회전 탄막' };
    items.push(`보스 패턴: ${n.boss.patterns.map((p) => names[p]).join(' · ')}`);
    if (n.mix.spitter > 0) items.push('원거리형 적이 탄을 쏩니다 — 주황 탄을 피하세요');
    if (n.bruteDash) items.push('브루트가 노랗게 깜빡인 뒤 돌진합니다');
    if (n.barriers) items.push(`경로를 막는 기둥 벽 ${n.barriers}줄 — 틈을 찾아 우회`);
    items.push(`체력 ${Math.round(ROUND.clearHeal * 100)}% 회복, 레벨·무기는 유지`);
    $('round-next-list').innerHTML = items.map((t) => `<li>${t}</li>`).join('');
    this.show('screen-round');
    this.roundLock = performance.now() + 600; // 이동 키 연타로 바로 넘어가지 않게
  }

  // ───────── 결과 (검토 5: 이번 결과 + 개인 최고 기록) ─────────
  _showResult(sum) {
    $('result-title').textContent = `게임 오버 — ROUND ${sum.round} 도달`;
    $('result-sub').textContent = sum.cleared ? `${sum.cleared}개 라운드를 클리어했어요.` : '첫 보스를 쓰러뜨리면 다음 라운드로 넘어갑니다.';
    const kpi = (v, k) => `<div class="kpi"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    $('result-kpis').innerHTML = kpi(`R${sum.round}`, '도달 라운드') + kpi(num(sum.score), '점수') + kpi(fmtTime(sum.time), '플레이 시간') + kpi(num(sum.kills), '처치 수');

    const pal = PALETTES[this.settings.colorblind ? 'colorblind' : 'default'].chart;
    const dmg = $('chart-damage');
    dmg.innerHTML = '';
    dmg.appendChild(barChart(
      Object.keys(WEAPONS).map((k, i) => ({ label: WEAPONS[k].name, value: sum.stats.damage[k] || 0, color: pal[i] })),
      { title: '무기별 피해량' },
    ));
    const kc = $('chart-kills');
    kc.innerHTML = '';
    let acc = 0;
    const markers = sum.roundLog.map((r) => { acc += r.time; return { time: acc, label: `R${r.round}` }; });
    kc.appendChild(lineChart(sum.stats.killsByBucket, { color: pal[1], title: '시간대별 처치 수', markers }));
    $('result-record').textContent = '';
    $('result-best').innerHTML = '<span class="muted">기록 저장 중…</span>';
    this.show('screen-result');
    this._submitRun(sum);
  }

  async _submitRun(sum) {
    const be = this.backend;
    const box = $('result-best');
    if (!be.user?.nickname) {
      this.pendingSubmit = sum;
      box.innerHTML = `<span class="muted">${be.mode === 'firebase' ? '로그인하면' : '닉네임을 정하면'} 이번 기록을 저장하고 순위에 올릴 수 있어요.</span> <button data-action="${be.user ? 'nickname' : 'login'}" class="primary-outline small">${be.mode === 'firebase' && !be.user ? 'Google로 로그인' : '닉네임 정하기'}</button>`;
      return;
    }
    try {
      const res = await be.submitRun({ round: sum.round, score: Math.round(sum.score) });
      const rank = await be.getMyRank();
      const b = res.record;
      box.innerHTML = `<div class="best-col"><span class="k">이번 결과</span><b>R${sum.round} · ${num(sum.score)}점</b></div>` +
        `<div class="best-col"><span class="k">개인 최고</span><b>R${b.bestRound} · ${num(b.bestScore)}점</b></div>` +
        `<div class="best-col"><span class="k">내 순위</span><b>${rank ? `${rank.rank}위 / ${rank.total}명` : '—'}</b></div>`;
      $('result-record').textContent = res.isNewBest ? '★ 개인 최고 기록 갱신!' : '';
    } catch (e) {
      console.warn(e);
      box.innerHTML = '<span class="muted">기록을 저장하지 못했어요. 네트워크를 확인해 주세요.</span>';
    }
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
    $('hud-time').textContent = fmtTime(g.roundTime);
    $('hud-kills').textContent = g.kills.toLocaleString('ko-KR');
    $('hud-score').textContent = num(g.score);
    const o = g.objective();
    $('hud-round').textContent = `ROUND ${g.round}`;
    $('hud-mission').style.width = Math.max(0, Math.min(1, o.progress)) * 100 + '%';
    $('hud-mission-text').textContent = o.label;
    $('hud-mission-sub').textContent = o.sub || '';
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
