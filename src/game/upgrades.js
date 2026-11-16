// 레벨업 카드 생성 (F-08)
import { WEAPONS, PASSIVES } from '../config/balance.js';

export function rollCards(game, n = 3) {
  const pool = [];
  const w = game.weapons;
  const ownedCount = Object.keys(w.owned).length;
  for (const id of Object.keys(WEAPONS)) {
    const lv = w.level(id);
    if (lv === 0 && ownedCount < 3) {
      pool.push({ kind: 'weapon', id, level: 1, weight: 2.2, title: WEAPONS[id].name, icon: WEAPONS[id].icon, tag: '새 무기', desc: WEAPONS[id].desc[0] });
    } else if (lv > 0 && lv < 3) {
      pool.push({ kind: 'weapon', id, level: lv + 1, weight: 1.6, title: WEAPONS[id].name, icon: WEAPONS[id].icon, tag: `Lv ${lv} → ${lv + 1}`, desc: WEAPONS[id].desc[lv] });
    }
  }
  for (const [id, def] of Object.entries(PASSIVES)) {
    const lv = game.passives[id] || 0;
    if (lv < def.max) pool.push({ kind: 'passive', id, level: lv + 1, weight: 1, title: def.name, icon: def.icon, tag: `Lv ${lv} → ${lv + 1}`, desc: def.desc });
  }
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, c) => s + c.weight, 0);
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < pool.length; idx++) { r -= pool[idx].weight; if (r <= 0) break; }
    out.push(pool.splice(Math.min(idx, pool.length - 1), 1)[0]);
  }
  while (out.length < n) out.push({ kind: 'heal', id: 'heal', title: '응급 치료', icon: '✚', tag: '회복', desc: 'HP 40 회복' });
  return out;
}

export function applyCard(game, card) {
  if (card.kind === 'weapon') {
    game.weapons.owned[card.id] = card.level;
    if (card.id === 'nova' && card.level === 1) game.weapons.cd.nova = 0.5;
  } else if (card.kind === 'passive') {
    game.passives[card.id] = card.level;
    game.recalcMods();
    if (card.id === 'vital') game.player.heal(20);
  } else {
    game.player.heal(40);
  }
}
