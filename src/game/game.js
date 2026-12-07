// 게임 본체 — 씬·시스템 조립, 상태 관리, 라운드 진행, 스폰, 점수, 통계
import * as THREE from 'three';
import { WORLD, ENEMIES, DROPS, PASSIVES, ROUND, SCORE, roundConfig, hpScale, xpToNext } from '../config/balance.js';
import { PALETTES } from './palette.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Enemies } from './enemies.js';
import { Projectiles, segDist2 } from './projectiles.js';
import { Particles } from './particles.js';
import { Pickups, KIND } from './pickups.js';
import { Weapons } from './weapons.js';
import { Boss } from './boss.js';
import { rollCards, applyCard } from './upgrades.js';

const CAM_OFFSET = new THREE.Vector3(0, 23, 14);

export class Game {
  constructor({ canvas, assets, input, audio, settings, optimized = true }) {
    this.canvas = canvas;
    this.assets = assets;
    this.input = input;
    this.audio = audio;
    this.settings = settings;
    this.optimized = optimized;
    this.palette = PALETTES[settings.colorblind ? 'colorblind' : 'default'];
    this.state = 'menu';
    this.listeners = {};

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1f17);
    this.scene.fog = new THREE.Fog(0x1b1f17, 38, 70);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 200);
    this.camTarget = new THREE.Vector3();
    this.shakeAmt = 0;

    this.world = new World(this.scene, assets, this.palette);
    this.player = new Player(this.scene, assets);
    this.enemies = new Enemies(this.scene, assets, this.palette, optimized);
    this.bolts = new Projectiles(this.scene, 160, this.palette.bolt, 0.16, 2.6);
    this.bossBullets = new Projectiles(this.scene, 260, this.palette.bossBullet, 0.3, 1);
    this.enemyBullets = new Projectiles(this.scene, 120, this.palette.enemyBullet, 0.22, 1);
    this.particles = new Particles(this.scene, assets.sprites.particle);
    this.pickups = new Pickups(this.scene, this.palette);
    this.weapons = new Weapons(this);
    this.boss = new Boss(this, assets);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.runSeed = 1;
    this.reset();
  }

  on(evt, fn) {
    (this.listeners[evt] ||= []).push(fn);
  }

  emit(evt, data) {
    for (const fn of this.listeners[evt] || []) fn(data);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 세로 화면에서는 더 멀리서 보도록
    this.camera.fov = w / h < 1 ? 62 : 45;
    this.camera.updateProjectionMatrix();
  }

  applySettings(settings) {
    this.settings = settings;
    this.palette = PALETTES[settings.colorblind ? 'colorblind' : 'default'];
    this.world.setPalette(this.palette);
    this.enemies.setPalette(this.palette);
    this.pickups.setPalette(this.palette);
    this.weapons.setPalette(this.palette);
    this.boss.setPalette(this.palette);
    this.bolts.setColor(this.palette.bolt);
    this.bossBullets.setColor(this.palette.bossBullet);
    this.enemyBullets.setColor(this.palette.enemyBullet);
  }

  reset() {
    this.time = 0;
    this.round = 1;
    this.roundTime = 0;
    this.roundHits = 0;
    this.score = 0;
    this.roundLog = [];
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.xpNext = xpToNext(1);
    this.pendingLevels = 0;
    this.gemsCollected = 0;
    this.passives = {};
    this.recalcMods();
    this.spawnAcc = 0;
    this.hazardCd = 0;
    this.bossKilled = false;
    this.stats = {
      damage: { bolt: 0, orb: 0, nova: 0 },
      killsByBucket: [], // 10초 단위
      killsByType: { grunt: 0, bat: 0, brute: 0, spitter: 0 },
      damageTaken: 0,
      damageBy: {},
      peakEnemies: 0,
    };
    this.player.reset();
    this.enemies.reset();
    this.bolts.reset();
    this.bossBullets.reset();
    this.enemyBullets.reset();
    this.particles.reset();
    this.pickups.reset();
    this.weapons.reset();
    this.boss.reset();
    this._enterRound(1);
    this.invincible = false;
    this.benchmark = null;
  }

  /** 라운드 배치·위치 초기화 (적·탄·아이템은 비운다) */
  _enterRound(r) {
    this.round = r;
    this.cfg = roundConfig(r);
    this.roundTime = 0;
    this.roundHits = 0;
    this.bossKilled = false;
    this.spawnAcc = 0;
    this.enemies.reset();
    this.bolts.reset();
    this.bossBullets.reset();
    this.enemyBullets.reset();
    this.boss.reset();
    const { start } = this.world.layout(r, this.runSeed);
    this.player.pos.x = start.x;
    this.player.pos.z = start.z;
    this.player.sync();
    this.camTarget.set(start.x, 0, start.z);
  }

  recalcMods() {
    const p = this.passives;
    this.mods = {
      damage: 1 + 0.12 * (p.might || 0),
      cooldown: Math.pow(0.92, p.haste || 0),
    };
    this.player.speed = 6.2 * (1 + 0.08 * (p.swift || 0));
    this.player.maxHp = 100 + 20 * (p.vital || 0);
    this.player.pickupRange = 2.6 * (1 + 0.25 * (p.reach || 0));
  }

  start() {
    this.runSeed = (Math.random() * 1e6) | 0;
    this.reset();
    this.state = 'playing';
    this.audio.startBgm();
    this.emit('state', this.state);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.emit('state', this.state);
  }

  resume() {
    if (this.state !== 'paused' && this.state !== 'levelup') return;
    this.state = 'playing';
    this.emit('state', this.state);
  }

  toMenu() {
    this.reset();
    this.state = 'menu';
    this.audio.stopBgm();
    this.emit('state', this.state);
  }

  shake(amount) {
    if (!this.settings.shake) return;
    this.shakeAmt = Math.min(0.8, this.shakeAmt + amount);
  }

  // ───────────────────────── 업데이트 (고정 스텝) ─────────────────────────
  update(dt) {
    if (this.state !== 'playing') return;
    this.time += dt;
    this.roundTime += dt;
    const t = this.time;

    this.player.update(dt, this.input, this.world);
    this._spawn(dt);
    this.enemies.update(dt, t, this.player, this.world, (i) => this.damagePlayer(this.enemies.dmg[i], 'contact'), {
      bruteDash: this.cfg.bruteDash,
      onShoot: (i, dx, dz) => {
        const sp = ENEMIES.spitter;
        this.enemyBullets.fire(this.enemies.x[i], this.enemies.z[i], dx, dz, sp.bulletSpeed, sp.bulletDamage, 3.5);
      },
    });
    this.stats.peakEnemies = Math.max(this.stats.peakEnemies, this.enemies.count);

    // 보스 제단 도착 → 보스 등장. 너무 오래 걸리면 보스가 플레이어 쪽으로 온다 (검토 의견 3·4)
    if (!this.boss.spawned && !this.benchmark) {
      const g = this.world.goal;
      const reached = Math.hypot(this.player.pos.x - g.x, this.player.pos.z - g.z) < ROUND.altarRadius;
      if (reached || this.roundTime >= ROUND.bossForceAt) {
        let bx = g.x, bz = g.z;
        if (!reached) {
          const a = Math.atan2(g.x - this.player.pos.x, g.z - this.player.pos.z);
          bx = this.player.pos.x + Math.sin(a) * 14;
          bz = this.player.pos.z + Math.cos(a) * 14;
        }
        this.world.setAltarActive(false);
        this.boss.spawn(bx, bz, this.cfg.boss);
        this.bossSpawnTime = this.roundTime;
        this.emit('toast', reached ? `⚠ ROUND ${this.round} 보스 등장! 바닥 경고 표시를 피하세요` : '⚠ 보스가 직접 찾아왔습니다!');
        this.shake(0.4);
      }
    }
    this.boss.update(dt);
    this.weapons.update(dt);

    this.bolts.update(dt, this.world, (x0, z0, x1, z1, b) => this._boltHit(x0, z0, x1, z1, b));
    for (const pool of [this.bossBullets, this.enemyBullets]) {
      pool.update(dt, this.world, (x0, z0, x1, z1, b) => {
        const p = this.player;
        if (p.dead || segDist2(x0, z0, x1, z1, p.pos.x, p.pos.z) >= (p.radius + 0.3) ** 2) return -1;
        this.damagePlayer(pool.damage[b], pool === this.bossBullets ? 'bossBullet' : 'enemyBullet');
        return 1;
      });
    }

    this.pickups.update(dt, this.player, (kind, value) => this._collect(kind, value));

    // 위험 지대 (F-07)
    if (this.world.inHazard(this.player.pos.x, this.player.pos.z)) {
      this.hazardCd -= dt;
      if (this.hazardCd <= 0) {
        this.hazardCd = 0.25;
        this.damagePlayer(WORLD.hazardDps * 0.8, 'hazard');
      }
    } else {
      this.hazardCd = 0;
    }

    this.particles.update(dt);
    this.world.update(dt, t);

    if (this.player.dead && this.state === 'playing') {
      this.state = 'over';
      this.audio.stopBgm();
      this.emit('gameover', this.summary());
      this.emit('state', this.state);
      return;
    }
    // 보스 쓰러짐 연출이 끝나면 라운드 클리어
    if (this.bossKilled && !this.boss.active && this.state === 'playing') {
      this._roundClear();
      return;
    }
    if (this.pendingLevels > 0 && this.state === 'playing') this._openLevelUp();
  }

  _spawn(dt) {
    if (this.benchmark) {
      // 벤치마크: 목표 개체 수를 즉시 유지
      const need = this.benchmark.count - this.enemies.count;
      for (let k = 0; k < need; k++) this._spawnOne(roundConfig(5), 60);
      return;
    }
    const c = this.cfg;
    // 보스전 중에는 잡몹 압박을 조금 줄인다
    const bossOn = this.boss.active ? 0.6 : 1;
    const target = Math.min(c.enemyCap, c.enemyBase + c.enemyGrow * this.roundTime) * bossOn;
    const missing = target - this.enemies.count;
    if (missing <= 0) return;
    this.spawnAcc += dt * Math.max(8, missing * 1.5);
    let n = Math.min(Math.floor(this.spawnAcc), 8);
    this.spawnAcc -= n;
    while (n-- > 0) this._spawnOne(c, this.roundTime);
  }

  _pickType(mix) {
    const r = Math.random();
    if (r < mix.bat) return 'bat';
    if (r < mix.bat + mix.brute) return 'brute';
    if (r < mix.bat + mix.brute + mix.spitter) return 'spitter';
    return 'grunt';
  }

  _spawnOne(cfg, tRound) {
    const type = this._pickType(cfg.mix);
    const p = this.player.pos;
    for (let tries = 0; tries < 8; tries++) {
      const a = Math.random() * Math.PI * 2;
      const d = 24 + Math.random() * 8; // 화면 밖
      let x = p.x + Math.sin(a) * d;
      let z = p.z + Math.cos(a) * d;
      const lim = WORLD.half - 1.5;
      x = Math.max(-lim, Math.min(lim, x));
      z = Math.max(-lim, Math.min(lim, z));
      if (Math.hypot(x - p.x, z - p.z) < 18) continue;
      if (this.world.blocked(x, z, ENEMIES[type].radius)) continue;
      this.enemies.spawn(type, x, z, cfg.hpScale * (1 + tRound / 200), cfg.speedScale);
      return;
    }
  }

  /** 보스 소환 패턴: (x,z) 둘레에 졸개 n마리 */
  summonRing(x, z, n) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const ex = x + Math.sin(a) * 4, ez = z + Math.cos(a) * 4;
      if (this.world.blocked(ex, ez, 0.5)) continue;
      this.enemies.spawn(k % 2 ? 'bat' : 'grunt', ex, ez, hpScale(this.round, this.roundTime), this.cfg.speedScale);
      this.particles.burst(ex, 0.5, ez, this.palette.telegraph, 6, 3, 0.8);
    }
  }

  nearestTarget(x, z, range) {
    const i = this.enemies.nearest(x, z, range);
    let best = i >= 0 ? { x: this.enemies.x[i], z: this.enemies.z[i] } : null;
    if (this.boss.active && !this.boss.dead) {
      // 보스가 사거리 안에 있으면 보스를 우선 조준 (잡몹에 가려 보스전이 늘어지지 않도록)
      const d = (this.boss.pos.x - x) ** 2 + (this.boss.pos.z - z) ** 2;
      if (d < range * range) best = { x: this.boss.pos.x, z: this.boss.pos.z };
    }
    return best;
  }

  _boltHit(x0, z0, x1, z1, b) {
    const dmg = this.bolts.damage[b];
    const hits = this.bolts.hits[b];
    if (this.boss.active && !this.boss.dead && !hits.includes(-2)) {
      if (segDist2(x0, z0, x1, z1, this.boss.pos.x, this.boss.pos.z) < (this.boss.radius + 0.15) ** 2) {
        this.hitBoss(dmg, 'bolt');
        return -2;
      }
    }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const half = Math.hypot(x1 - x0, z1 - z0) / 2;
    const e = this.enemies;
    let found = -1;
    e.forEachNear(mx, mz, half + 1, (i) => {
      if (hits.includes(i)) return false;
      const rr = e.r[i] + 0.15;
      if (segDist2(x0, z0, x1, z1, e.x[i], e.z[i]) < rr * rr) {
        found = i;
        return true;
      }
      return false;
    });
    if (found >= 0) {
      const dx = this.bolts.dx[b], dz = this.bolts.dz[b];
      this.hitEnemy(found, dmg, 'bolt', dx * 2.5, dz * 2.5);
    }
    return found;
  }

  hitEnemy(i, dmg, source, kx = 0, kz = 0) {
    const e = this.enemies;
    if (!e.alive[i]) return;
    const real = Math.min(dmg, e.hp[i]);
    e.hp[i] -= dmg;
    e.flash[i] = 0.08;
    const heavy = e.type[i] === 2 ? 0.35 : 1;
    e.kx[i] += kx * heavy;
    e.kz[i] += kz * heavy;
    this.stats.damage[source] += real;
    this.audio.play('hit', { volume: 0.25 });
    if (e.hp[i] <= 0) {
      const type = e.typeName(i);
      const x = e.x[i], z = e.z[i];
      e.kill(i);
      this.kills++;
      this.stats.killsByType[type]++;
      this.score += SCORE.kill[type] || 10;
      const bucket = Math.floor(this.time / 10);
      while (this.stats.killsByBucket.length <= bucket) this.stats.killsByBucket.push(0);
      this.stats.killsByBucket[bucket]++;
      this.particles.burst(x, 0.6, z, this.palette[type], 7, 4, 0.8);
      this.audio.play('kill', { volume: 0.3 });
      this.pickups.dropGem(x, z, ENEMIES[type].xp);
      const r = Math.random();
      if (r < DROPS.magnet) this.pickups.drop(x, z, KIND.MAGNET);
      else if (r < DROPS.magnet + DROPS.heal) this.pickups.drop(x, z, KIND.HEAL);
    }
  }

  hitBoss(dmg, source) {
    const before = this.boss.hp;
    const died = this.boss.damage(dmg);
    this.stats.damage[source] += Math.min(dmg, before);
    this.particles.burst(this.boss.pos.x, 2, this.boss.pos.z, 0xffffff, 3, 3, 0.7, 0.3);
    this.audio.play('hit', { volume: 0.35, rate: 0.7 });
    if (died) {
      this.bossKilled = true;
      this.kills++;
      this.bossKillTime = this.roundTime;
      this.particles.burst(this.boss.pos.x, 2, this.boss.pos.z, this.palette.nova, 60, 9, 1.4, 1.1);
      this.audio.play('boom', { volume: 1, rate: 0.6 });
      this.shake(0.8);
      for (let k = 0; k < 12; k++) this.pickups.dropGem(this.boss.pos.x + Math.random() * 3 - 1.5, this.boss.pos.z + Math.random() * 3 - 1.5, 12);
      this.pickups.drop(this.boss.pos.x, this.boss.pos.z, KIND.HEAL);
      // 보상: 맵의 젬을 모두 끌어온다 (다음 라운드 시작 때 레벨업이 몰리지 않게)
      this.pickups.magnetAll();
      this.emit('toast', `ROUND ${this.round} 보스 처치!`);
    }
  }

  damagePlayer(n, src = 'other') {
    if (this.invincible) return false;
    const ok = this.player.hurt(n);
    if (ok) {
      this.roundHits++;
      this.stats.damageTaken += n;
      this.stats.damageBy[src] = (this.stats.damageBy[src] || 0) + n;
      this.audio.play('hurt', { volume: 0.6 });
      this.shake(0.25);
      this.particles.burst(this.player.pos.x, 1, this.player.pos.z, 0xff4444, 6, 3, 0.7);
      this.emit('hurt');
    }
    return ok;
  }

  _collect(kind, value) {
    if (kind <= KIND.GEM3) {
      this.gemsCollected++;
      this.xp += value;
      this.audio.play('gem', { volume: 0.25 });
      while (this.xp >= this.xpNext) {
        this.xp -= this.xpNext;
        this.level++;
        this.xpNext = xpToNext(this.level);
        this.pendingLevels++;
      }
    } else if (kind === KIND.HEAL) {
      this.player.heal(DROPS.healAmount);
      this.audio.play('heal', { volume: 0.7 });
      this.particles.burst(this.player.pos.x, 1, this.player.pos.z, this.palette.heal, 12, 2, 0.8);
    } else if (kind === KIND.MAGNET) {
      this.pickups.magnetAll();
      this.audio.play('levelup', { volume: 0.5, rate: 1.4 });
      this.emit('toast', '자석! 모든 젬을 끌어옵니다');
    }
  }

  _openLevelUp() {
    this.pendingLevels--;
    this.state = 'levelup';
    this.cards = rollCards(this);
    this.audio.play('levelup', { volume: 0.8 });
    this.emit('levelup', this.cards);
    this.emit('state', this.state);
  }

  chooseCard(idx) {
    if (this.state !== 'levelup' || !this.cards[idx]) return;
    applyCard(this, this.cards[idx]);
    this.state = 'playing';
    this.emit('state', this.state);
  }

  /** 현재 목표: 제단(이동) → 보스(처치). 미니맵·방향 화살표·HUD가 쓴다. */
  objective() {
    if (this.boss.active && !this.boss.dead) {
      return { kind: 'boss', x: this.boss.pos.x, z: this.boss.pos.z, label: `보스 처치 · HP ${Math.ceil((this.boss.hp / this.boss.maxHp) * 100)}%`, progress: 1 - this.boss.hp / this.boss.maxHp };
    }
    if (!this.boss.spawned) {
      const g = this.world.goal;
      const dist = Math.hypot(this.player.pos.x - g.x, this.player.pos.z - g.z);
      const left = Math.max(0, ROUND.bossForceAt - this.roundTime);
      return { kind: 'altar', x: g.x, z: g.z, dist, label: `보스 제단으로 이동 · ${Math.round(dist)}m`, sub: `${Math.ceil(left)}초 뒤 보스가 직접 옵니다`, progress: 1 - dist / this.cfg.travel };
    }
    return { kind: 'done', label: '보스 처치!', progress: 1 };
  }

  _roundClear() {
    const r = this.round;
    const t = this.bossKillTime ?? this.roundTime;
    const bossPts = SCORE.bossPerRound * r;
    const fast = Math.max(0, Math.round((SCORE.fastClear - t) * SCORE.fastPerSec * r));
    const noHit = this.roundHits === 0 ? SCORE.noHitBonus * r : 0;
    this.score += bossPts + fast + noHit;
    this.roundLog.push({ round: r, time: t, bossAt: this.bossSpawnTime, score: this.score });
    this.state = 'roundclear';
    this.audio.play('levelup', { volume: 1, rate: 0.8 });
    this.emit('roundclear', { round: r, time: t, bossPts, fast, noHit, hits: this.roundHits, score: this.score, next: roundConfig(r + 1) });
    this.emit('state', this.state);
  }

  /** 라운드 클리어 화면에서 다음 라운드로 */
  nextRound() {
    if (this.state !== 'roundclear') return;
    // 남은 젬은 경험치로 정산
    for (let i = 0; i < this.pickups.cap; i++) {
      if (this.pickups.alive[i] && this.pickups.kind[i] <= KIND.GEM3) this._collect(this.pickups.kind[i], this.pickups.value[i]);
    }
    this.pickups.reset();
    this.player.heal(this.player.maxHp * ROUND.clearHeal);
    this._enterRound(this.round + 1);
    this.state = 'playing';
    this.emit('state', this.state);
    this.emit('toast', `ROUND ${this.round} 시작 — 화살표를 따라 보스 제단으로!`);
  }

  summary() {
    return {
      round: this.round,            // 최고 도달 라운드 (순위 1순위)
      cleared: this.round - 1,      // 클리어한 라운드 수
      score: this.score,            // 순위 2순위
      roundLog: this.roundLog.slice(),
      time: this.time,
      kills: this.kills,
      level: this.level,
      gems: this.gemsCollected,
      stats: structuredClone(this.stats),
      weapons: { ...this.weapons.owned },
      passives: Object.entries(this.passives).map(([k, v]) => `${PASSIVES[k].name} ${v}`),
      bossKilled: this.bossKilled,
    };
  }

  // ───────────────────────── 렌더 (매 프레임) ─────────────────────────
  render(frameDt) {
    const t = this.time;
    const animDt = this.state === 'playing' || this.player.dead ? frameDt : 0;
    this.player.render(animDt);
    this.enemies.render(t);
    this.bolts.render();
    this.bossBullets.render();
    this.enemyBullets.render();
    this.pickups.render(performance.now() / 1000);
    this.weapons.render(t);
    this.boss.render(animDt);

    // 카메라 부드러운 추적 (F-01)
    const p = this.player.pos;
    const k = 1 - Math.exp(-frameDt * 6);
    this.camTarget.x += (p.x - this.camTarget.x) * k;
    this.camTarget.z += (p.z - this.camTarget.z) * k;
    const off = this.camera.aspect < 1 ? CAM_OFFSET.clone().multiplyScalar(1.15) : CAM_OFFSET;
    this.camera.position.set(this.camTarget.x + off.x, off.y, this.camTarget.z + off.z);
    if (this.shakeAmt > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt;
      this.camera.position.z += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt = Math.max(0, this.shakeAmt - frameDt * 2.5);
    }
    this.camera.lookAt(this.camTarget.x, 0, this.camTarget.z);
    this.world.sun.position.set(this.camTarget.x + 18, 30, this.camTarget.z + 10);
    this.world.sun.target.position.set(this.camTarget.x, 0, this.camTarget.z);

    this.renderer.render(this.scene, this.camera);
  }
}

export function fmtTime(s) {
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
