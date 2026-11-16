// 보스 (F-11) — 4분에 등장, 돌진·탄막 2패턴, 패턴 전 바닥 경고 표시
import * as THREE from 'three';
import { BOSS } from '../config/balance.js';

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (let i = -64; i < 128; i += 16) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 8, 0); g.lineTo(i + 72, 64); g.lineTo(i + 64, 64);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Boss {
  constructor(game, assets) {
    this.game = game;
    const gltf = assets.gltfs.robot;
    this.root = new THREE.Group();
    this.model = gltf.scene;
    const box = new THREE.Box3().setFromObject(this.model);
    const h = box.max.y - box.min.y;
    this.model.scale.multiplyScalar(4.2 / h);
    this.model.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
    });
    this.root.add(this.model);
    this.root.visible = false;
    game.scene.add(this.root);
    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = (n) => gltf.animations.find((a) => a.name === n);
    this.actions = {
      run: this.mixer.clipAction(clip('Running')),
      idle: this.mixer.clipAction(clip('Idle')),
      punch: this.mixer.clipAction(clip('Punch')),
      jump: this.mixer.clipAction(clip('Jump')),
      death: this.mixer.clipAction(clip('Death')),
    };
    for (const k of ['death', 'punch', 'jump']) {
      this.actions[k].setLoop(THREE.LoopOnce);
      this.actions[k].clampWhenFinished = true;
    }

    // 바닥 경고 표시
    const tex = stripeTexture();
    this.teleMat = new THREE.MeshBasicMaterial({ color: game.palette.telegraph, map: tex, transparent: true, opacity: 0.5, depthWrite: false });
    this.tex = tex;
    const lane = new THREE.PlaneGeometry(1, 1);
    lane.translate(0, 0.5, 0);
    lane.rotateX(-Math.PI / 2);
    this.lane = new THREE.Mesh(lane, this.teleMat);
    this.lane.position.y = 0.06;
    this.circle = new THREE.Mesh(new THREE.RingGeometry(1.5, 1, 48), this.teleMat);
    this.circle.rotation.x = -Math.PI / 2;
    this.circle.position.y = 0.06;
    this.lane.visible = this.circle.visible = false;
    game.scene.add(this.lane, this.circle);
    this.reset();
  }

  setPalette(p) {
    this.teleMat.color.set(p.telegraph);
  }

  reset() {
    this.active = false;
    this.dead = false;
    this.spawned = false;
    this.root.visible = false;
    this.lane.visible = this.circle.visible = false;
    this.mixer.stopAllAction();
    this.current = null;
  }

  spawn(px, pz) {
    const a = Math.random() * Math.PI * 2;
    this.pos = { x: px + Math.sin(a) * 16, z: pz + Math.cos(a) * 16 };
    this.game.world.resolve(this.pos, BOSS.radius);
    this.hp = this.maxHp = BOSS.hp;
    this.radius = BOSS.radius;
    this.state = 'chase';
    this.timer = 2.5;
    this.nextPattern = 'charge';
    this.facing = 0;
    this.flash = 0;
    this.active = true;
    this.spawned = true;
    this.root.visible = true;
    this._play('run');
  }

  _play(name) {
    if (this.current === name) return;
    const next = this.actions[name];
    next.reset().play();
    if (this.current) this.actions[this.current].crossFadeTo(next, 0.2, false);
    this.current = name;
  }

  overlaps(x, z, r) {
    return this.active && !this.dead && (x - this.pos.x) ** 2 + (z - this.pos.z) ** 2 < (r + this.radius) ** 2;
  }

  damage(n) {
    if (!this.active || this.dead) return false;
    this.hp -= n;
    this.flash = 0.08;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.state = 'dying';
      this.timer = 2.2;
      this.lane.visible = this.circle.visible = false;
      this._play('death');
      return true;
    }
    return false;
  }

  update(dt) {
    if (!this.active) return;
    const g = this.game;
    const p = g.player;
    this.tex.offset.x = (this.tex.offset.x + dt) % 1;
    if (this.flash > 0) this.flash -= dt;
    this.timer -= dt;

    if (this.state === 'dying') {
      if (this.timer <= 0) {
        this.active = false;
        this.root.visible = false;
      }
      return;
    }

    const dx = p.pos.x - this.pos.x;
    const dz = p.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;

    switch (this.state) {
      case 'chase': {
        this.facing = Math.atan2(dx, dz);
        this.pos.x += (dx / d) * BOSS.speed * dt;
        this.pos.z += (dz / d) * BOSS.speed * dt;
        this._play('run');
        if (this.timer <= 0) {
          this.state = this.nextPattern === 'charge' ? 'teleCharge' : 'teleBarrage';
          this.nextPattern = this.nextPattern === 'charge' ? 'barrage' : 'charge';
          this.timer = BOSS.telegraph;
          this.dir = { x: dx / d, z: dz / d };
          this.facing = Math.atan2(dx, dz);
          this._play('idle');
          g.audio.play('ui', { volume: 0.7, rate: 0.6 });
        }
        break;
      }
      case 'teleCharge': {
        const len = 18;
        this.lane.visible = true;
        this.lane.position.set(this.pos.x, 0.06, this.pos.z);
        this.lane.rotation.y = Math.atan2(this.dir.x, this.dir.z);
        this.lane.scale.set(this.radius * 2, 1, len);
        this.teleMat.opacity = 0.35 + 0.25 * Math.sin(this.timer * 20);
        if (this.timer <= 0) {
          this.lane.visible = false;
          this.state = 'charge';
          this.timer = len / BOSS.chargeSpeed;
          this._play('jump');
        }
        break;
      }
      case 'charge': {
        this.pos.x += this.dir.x * BOSS.chargeSpeed * dt;
        this.pos.z += this.dir.z * BOSS.chargeSpeed * dt;
        if (this.timer <= 0) {
          this.state = 'chase';
          this.timer = 3;
          g.shake(0.35);
        }
        break;
      }
      case 'teleBarrage': {
        this.circle.visible = true;
        this.circle.position.set(this.pos.x, 0.06, this.pos.z);
        const k = 1 - this.timer / BOSS.telegraph;
        this.circle.scale.setScalar(2 + k * 8);
        this.teleMat.opacity = 0.35 + 0.25 * Math.sin(this.timer * 20);
        if (this.timer <= 0) {
          this.circle.visible = false;
          this.state = 'barrage';
          this.wave = 0;
          this.timer = 0;
          this._play('punch');
        }
        break;
      }
      case 'barrage': {
        if (this.timer <= 0) {
          const n = 16;
          const off = this.wave * (Math.PI / n);
          for (let k = 0; k < n; k++) {
            const a = off + (k / n) * Math.PI * 2;
            g.bossBullets.fire(this.pos.x, this.pos.z, Math.sin(a), Math.cos(a), 8.5, BOSS.bulletDamage, 3);
          }
          g.audio.play('boom', { volume: 0.5, rate: 0.7 });
          this.wave++;
          this.timer = 0.45;
          if (this.wave >= 3) {
            this.state = 'chase';
            this.timer = 3;
          }
        }
        break;
      }
    }
    g.world.resolve(this.pos, this.radius);

    // 접촉 피해
    if (d < this.radius + p.radius + 0.1) g.damagePlayer(BOSS.contactDamage);
  }

  render(dt) {
    if (!this.active) return;
    this.mixer.update(dt);
    this.root.position.set(this.pos.x, 0, this.pos.z);
    let d = this.facing - this.model.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.model.rotation.y += d * Math.min(1, dt * 10);
    const s = this.flash > 0 ? 1.06 : 1;
    this.root.scale.setScalar(s);
  }
}
