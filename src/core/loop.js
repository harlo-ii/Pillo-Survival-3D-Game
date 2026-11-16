// 고정 timestep 게임 루프 (WBS 2.2)
// update는 항상 1/60초 단위로 호출되고, render는 화면 주사율대로 호출된다.
export class GameLoop {
  constructor({ update, render, step = 1 / 60, maxSteps = 5 }) {
    this.update = update;
    this.render = render;
    this.step = step;
    this.maxSteps = maxSteps;
    this.acc = 0;
    this.last = 0;
    this.running = false;
    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._tick);
  }

  _tick(now) {
    if (!this.running) return;
    let frame = (now - this.last) / 1000;
    this.last = now;
    if (frame > 0.25) frame = 0.25; // 탭 전환 후 복귀 시 폭주 방지
    this.acc += frame;
    let steps = 0;
    while (this.acc >= this.step && steps < this.maxSteps) {
      this.update(this.step);
      this.acc -= this.step;
      steps++;
    }
    if (steps === this.maxSteps) this.acc = 0;
    this.render(frame, this.acc / this.step);
    requestAnimationFrame(this._tick);
  }
}
