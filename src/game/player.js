// 플레이어 (F-01 이동, F-05 체력·피격)
import * as THREE from 'three';
import { PLAYER } from '../config/balance.js';

export class Player {
  constructor(scene, assets) {
    const gltf = assets.gltfs.soldier;
    this.root = new THREE.Group();
    this.model = gltf.scene;
    this.model.scale.setScalar(1.7);
    this.model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    this.root.add(this.model);

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({ map: assets.sprites.shadow, transparent: true, depthWrite: false, opacity: 0.6 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    this.root.add(shadow);

    // 획득 범위 표시 링
    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }),
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.position.y = 0.03;
    this.root.add(this.rangeRing);

    scene.add(this.root);

    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = (n) => gltf.animations.find((a) => a.name === n);
    this.actions = {
      idle: this.mixer.clipAction(clip('idle')),
      walk: this.mixer.clipAction(clip('sprint') || clip('walk')),
      die: this.mixer.clipAction(clip('die')),
    };
    this.actions.die.setLoop(THREE.LoopOnce);
    this.actions.die.clampWhenFinished = true;
    this.reset();
  }

  reset() {
    this.pos = { x: 0, z: 0 };
    this.vel = { x: 0, z: 0 };
    this.facing = 0;
    this.maxHp = PLAYER.maxHp;
    this.hp = this.maxHp;
    this.speed = PLAYER.speed;
    this.radius = PLAYER.radius;
    this.pickupRange = PLAYER.pickupRange;
    this.iframe = 0;
    this.dead = false;
    this.moving = false;
    this.hazardTick = 0;
    this.root.visible = true;
    this.model.visible = true;
    this.mixer.stopAllAction();
    this.current = null;
    this._play('idle');
    this.sync();
  }

  _play(name) {
    if (this.current === name) return;
    const next = this.actions[name];
    const prev = this.current && this.actions[this.current];
    next.reset().play();
    if (prev) prev.crossFadeTo(next, 0.15, false);
    this.current = name;
  }

  update(dt, input, world) {
    if (this.dead) return;
    const mv = input.moveVector();
    this.vel.x = mv.x * this.speed;
    this.vel.z = mv.z * this.speed;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    world.resolve(this.pos, this.radius);
    this.moving = mv.x !== 0 || mv.z !== 0;
    if (this.moving) {
      const target = Math.atan2(mv.x, mv.z);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 14);
    }
    if (this.iframe > 0) this.iframe -= dt;
    this._play(this.moving ? 'walk' : 'idle');
  }

  /** 피해를 주면 true. 무적 중이면 무시(F-05). */
  hurt(amount) {
    if (this.dead || this.iframe > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.iframe = PLAYER.iframes;
    if (this.hp <= 0) {
      this.dead = true;
      this.model.visible = true;
      this._play('die');
    }
    return true;
  }

  heal(n) {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  sync() {
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.model.rotation.y = this.facing;
    this.rangeRing.scale.setScalar(this.pickupRange);
  }

  render(dt) {
    this.mixer.update(dt);
    // 무적 시간 동안 깜빡임 (F-05)
    this.model.visible = this.dead || this.iframe <= 0 || Math.floor(this.iframe * 14) % 2 === 0;
    this.sync();
  }
}
