// 밸런스 시트 (WBS 1.3) — 수치는 전부 여기서만 조정한다.

export const WORLD = {
  half: 60,            // 맵은 -60 ~ 60 정사각형
  cell: 2.5,           // 공간 그리드 셀 크기
  obstacleCount: 46,
  hazardCount: 7,
  hazardDps: 9,
};

export const PLAYER = {
  maxHp: 100,
  speed: 6.2,
  radius: 0.45,
  iframes: 0.8,        // 피격 후 무적 시간(초)
  pickupRange: 2.6,
};

// 적 3종 — hp/speed/damage/xp는 시간에 따라 scaleAt()로 배수 적용
export const ENEMIES = {
  grunt: { hp: 10, speed: 2.7, damage: 8, radius: 0.42, xp: 1, scale: 1.45, weight: 1.0 },
  bat:   { hp: 6,  speed: 4.3, damage: 5, radius: 0.38, xp: 1, scale: 1.25, weight: 0.0, fly: true },
  brute: { hp: 42, speed: 1.8, damage: 16, radius: 0.7, xp: 4, scale: 2.3, weight: 0.0 },
};

export const MAX_ENEMIES = 420;

// 시간(초) → 동시에 살아있어야 할 적 수. 300초에 300마리.
export function targetEnemyCount(t) {
  const k = Math.min(t / 300, 1);
  return Math.round(18 + 282 * Math.pow(k, 1.25)) + (t > 300 ? Math.floor((t - 300) * 0.5) : 0);
}

// 시간대별 적 구성 비율
export function enemyMix(t) {
  const bat = Math.min(0.35, Math.max(0, (t - 40) / 300));
  const brute = Math.min(0.18, Math.max(0, (t - 100) / 900));
  return { grunt: 1 - bat - brute, bat, brute };
}

export function hpScaleAt(t) {
  return 1 + t / 120; // 5분에 HP 3.5배
}

// 레벨 L → L+1에 필요한 경험치
export function xpToNext(level) {
  return Math.floor(4 + (level - 1) * 2 + 0.08 * level * level);
}

export const DROPS = { heal: 0.012, magnet: 0.004, healAmount: 30 };

export const BOSS = {
  spawnAt: 240,        // 4:00
  hp: 2300,
  speed: 2.4,
  radius: 1.5,
  contactDamage: 18,
  chargeSpeed: 22,
  bulletDamage: 10,
  telegraph: 1.1,      // 바닥 경고 표시 시간
};

// 무기 3종 × 3레벨
export const WEAPONS = {
  bolt: {
    name: '에너지 볼트', icon: '➶',
    desc: ['가장 가까운 적에게 투사체 발사', '발사 간격 -25%, 피해 +4', '2발 동시 발사, 관통 +1'],
    levels: [
      { damage: 10, cooldown: 0.55, count: 1, pierce: 0, speed: 20, range: 14 },
      { damage: 14, cooldown: 0.41, count: 1, pierce: 0, speed: 22, range: 15 },
      { damage: 14, cooldown: 0.41, count: 2, pierce: 1, speed: 24, range: 16 },
    ],
  },
  orb: {
    name: '회전 오브', icon: '◎',
    desc: ['주위를 도는 오브 2개', '오브 3개, 피해 +4', '오브 4개, 반경·속도 증가'],
    levels: [
      { damage: 8,  count: 2, radius: 2.6, speed: 2.6, hitCd: 0.45 },
      { damage: 12, count: 3, radius: 2.8, speed: 2.9, hitCd: 0.4 },
      { damage: 14, count: 4, radius: 3.4, speed: 3.4, hitCd: 0.35 },
    ],
  },
  nova: {
    name: '범위 폭발', icon: '✺',
    desc: ['주기적으로 주변 범위 폭발', '반경 +1.5, 피해 +10', '간격 -30%, 넉백 강화'],
    levels: [
      { damage: 24, cooldown: 3.0, radius: 4.6, knock: 4 },
      { damage: 32, cooldown: 3.0, radius: 5.7, knock: 5 },
      { damage: 36, cooldown: 2.1, radius: 6.2, knock: 8 },
    ],
  },
};

// 패시브 업그레이드 (최대 5단계)
export const PASSIVES = {
  might:  { name: '공격력', icon: '⚔', desc: '모든 피해 +12%', max: 5 },
  haste:  { name: '연사', icon: '⏱', desc: '무기 쿨타임 -8%', max: 5 },
  swift:  { name: '이동 속도', icon: '👟', desc: '이동 속도 +8%', max: 5 },
  vital:  { name: '최대 체력', icon: '❤', desc: '최대 HP +20, 즉시 20 회복', max: 5 },
  reach:  { name: '획득 범위', icon: '🧲', desc: '젬 획득 범위 +25%', max: 5 },
};

export const MISSIONS = {
  survive: { id: 'survive', name: '스테이지 1 · 생존', goal: '5분 동안 살아남기', target: 300 },
  collect: { id: 'collect', name: '스테이지 2 · 수집', goal: '경험치 젬 100개 모으기', target: 100 },
  boss:    { id: 'boss',    name: '스테이지 3 · 보스', goal: '4분에 나타나는 보스 처치', target: 1 },
};
