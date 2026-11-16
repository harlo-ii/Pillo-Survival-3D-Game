import { assetBuffer } from './assets.js';

// 사운드 (F-16) — 효과음은 Kenney CC0 .ogg, BGM은 Web Audio로 직접 합성
const SFX_FILES = {
  shoot: 'blaster.ogg',
  hit: 'enemy_hurt.ogg',
  kill: 'enemy_destroy.ogg',
  hurt: 'enemy_attack.ogg',
  gem: 'coin.ogg',
  levelup: 'weapon_change.ogg',
  boom: 'break.ogg',
  heal: 'land.ogg',
  ui: 'toggle.ogg',
};

// 같은 효과음이 한 프레임에 수십 번 겹치지 않도록 최소 간격(초)
const THROTTLE = { shoot: 0.07, hit: 0.05, kill: 0.04, gem: 0.03, boom: 0.1 };

export class Audio {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.last = {};
    this.volume = { master: 0.8, sfx: 0.8, bgm: 0.5, muted: false };
    this.bgmOn = false;
    this._nextNote = 0;
    this._step = 0;
  }

  // 브라우저 정책상 첫 사용자 입력 이후에 AudioContext를 만든다
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.bgmGain = this.ctx.createGain();
    this.sfxGain.connect(this.master);
    this.bgmGain.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.applyVolume();
    await Promise.all(
      Object.entries(SFX_FILES).map(async ([k, f]) => {
        try {
          const arr = await assetBuffer('sounds/' + f);
          this.buffers[k] = await this.ctx.decodeAudioData(arr);
        } catch {
          /* 디코딩 실패 시 그 효과음만 생략 */
        }
      }),
    );
    setInterval(() => this._schedule(), 50);
  }

  setVolume(v) {
    Object.assign(this.volume, v);
    this.applyVolume();
  }

  applyVolume() {
    if (!this.ctx) return;
    const m = this.volume.muted ? 0 : this.volume.master;
    this.master.gain.value = m;
    this.sfxGain.gain.value = this.volume.sfx;
    this.bgmGain.gain.value = this.volume.bgm * 0.35;
  }

  play(name, { volume = 1, rate = 1 } = {}) {
    if (!this.ctx || !this.buffers[name]) return;
    const now = this.ctx.currentTime;
    const gap = THROTTLE[name] || 0;
    if (gap && this.last[name] && now - this.last[name] < gap) return;
    this.last[name] = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this.sfxGain);
    src.start();
  }

  startBgm() {
    if (!this.ctx) return;
    this.bgmOn = true;
    this._nextNote = Math.max(this._nextNote, this.ctx.currentTime + 0.05);
  }

  stopBgm() {
    this.bgmOn = false;
  }

  // 간단한 스텝 시퀀서: A 마이너 펜타토닉 아르페지오 + 베이스, 128 BPM
  _schedule() {
    if (!this.ctx || !this.bgmOn) return;
    const stepDur = 60 / 128 / 2; // 8분음표
    const scale = [0, 3, 5, 7, 10, 12, 15];
    const chords = [0, -4, -7, -2]; // Am - F - D - G 느낌
    while (this._nextNote < this.ctx.currentTime + 0.2) {
      const bar = Math.floor(this._step / 8) % 4;
      const root = 57 + chords[bar];
      const s = this._step % 8;
      const arp = [0, 2, 4, 5, 4, 2, 6, 4][s];
      this._note(root + 12 + scale[arp], this._nextNote, stepDur * 0.9, 'triangle', 0.18);
      if (s % 4 === 0) this._note(root - 12, this._nextNote, stepDur * 3.6, 'sawtooth', 0.12, 600);
      if (s % 2 === 0) this._hat(this._nextNote, s % 4 === 0 ? 0.08 : 0.04);
      this._nextNote += stepDur;
      this._step++;
    }
  }

  _note(midi, t, dur, type, vol, cutoff = 2400) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    o.type = type;
    o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g).connect(this.bgmGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _hat(t, vol) {
    if (!this._noise) {
      const len = this.ctx.sampleRate * 0.05;
      this._noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this._noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(f).connect(g).connect(this.bgmGain);
    src.start(t);
  }
}
