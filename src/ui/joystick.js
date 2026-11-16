// 모바일 가상 조이스틱 (F-21, Could)
export function setupJoystick(input) {
  const el = document.getElementById('joystick');
  const knob = el.querySelector('.knob');
  const touch = matchMedia('(pointer: coarse)').matches;
  if (!touch) return;
  el.hidden = false;
  let id = null;
  const R = 50;
  const set = (e) => {
    const r = el.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dz = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dz);
    if (d > R) { dx = (dx / d) * R; dz = (dz / d) * R; }
    knob.style.transform = `translate(${dx}px, ${dz}px)`;
    input.joy.x = dx / R;
    input.joy.z = dz / R;
  };
  el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); set(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    knob.style.transform = '';
    input.joy.x = input.joy.z = 0;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
