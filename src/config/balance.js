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

// 적 4종 — hp는 라운드·라운드 내 경과 시간에 따라 hpScale()로 배수 적용
export const ENEMIES = {
  grunt:   { hp: 10, speed: 2.7, damage: 8,  radius: 0.42, xp: 1, scale: 1.45 },
  bat:     { hp: 6,  speed: 4.3, damage: 5,  radius: 0.38, xp: 1, scale: 1.25, fly: true },
  brute:   { hp: 42, speed: 1.8, damage: 16, radius: 0.7,  xp: 4, scale: 2.3 },
  // 원거리형: 일정 거리를 유지하며 느린 탄을 쏜다 (2라운드부터)
  spitter: { hp: 18, speed: 2.4, damage: 6,  radius: 0.5,  xp: 2, scale: 1.75, fly: true, keep: 8.5, fireEvery: 3.2, bulletSpeed: 7, bulletDamage: 6 },
};

export const MAX_ENEMIES = 420;

// ───────────────────────── 라운드 (검토 의견 1~4) ─────────────────────────
// 라운드 = 보스 제단까지 이동 → 보스 처치. 목표 플레이 시간 2~3분.
export const ROUND = {
  bossForceAt: 90,       // 이 시간(초) 안에 제단에 못 가면 보스가 플레이어에게 온다
  altarRadius: 4,        // 제단에 이만큼 가까워지면 보스 등장
  clearHeal: 0.35,       // 라운드 클리어 시 최대 체력 대비 회복량
};

/** 라운드별 맵·적·보스 설정. r은 1부터. */
export function roundConfig(r) {
  const k = r - 1;
  return {
    travel: Math.min(42 + k * 5, 62),              // 시작점 ↔ 보스 제단 거리
    obstacles: Math.min(28 + k * 8, 72),
    hazards: Math.min(3 + k * 2, 13),
    barriers: Math.min(k, 3),                      // 경로를 가로막는 기둥 벽 (틈으로 우회)
    enemyBase: 16 + k * 10,                        // 라운드 시작 시 동시 적 수
    enemyGrow: 1.0 + k * 0.3,                     // 초당 증가량
    enemyCap: Math.min(140 + k * 50, 320),
    hpScale: 1 + k * 0.35,
    speedScale: Math.min(1 + k * 0.05, 1.3),
    mix: {
      bat: Math.min(0.12 + k * 0.07, 0.35),
      brute: k >= 1 ? Math.min(0.06 + (k - 1) * 0.04, 0.2) : 0,
      spitter: k >= 1 ? Math.min(0.08 + (k - 1) * 0.05, 0.22) : 0,
    },
    bruteDash: k >= 2,                             // 3라운드부터 브루트가 예고 후 돌진
    boss: {
      hp: Math.round(1200 * (1 + k * 1.25)),
      speed: Math.min(2.4 + k * 0.25, 3.6),
      telegraph: Math.max(0.7, 1.1 - k * 0.1),
      // 라운드가 오를수록 패턴이 늘어난다
      patterns: k === 0 ? ['charge', 'barrage'] : k === 1 ? ['charge', 'barrage', 'summon'] : ['double', 'barrage', 'summon', 'spiral'],
      barrageWaves: Math.min(2 + k, 5),
      bullets: Math.min(14 + k * 2, 24),
      rest: Math.max(1.6, 3 - k * 0.35),           // 패턴 사이 추격 시간
    },
  };
}

export function hpScale(r, tRound) {
  return roundConfig(r).hpScale * (1 + tRound / 200);
}

// ───────────────────────── 점수 (검토 의견 5·6) ─────────────────────────
// 순위: 최고 도달 라운드 우선, 같은 라운드면 점수순
export const SCORE = {
  kill: { grunt: 10, bat: 10, brute: 40, spitter: 25 },
  bossPerRound: 1000,    // 보스 처치: 1000 × 라운드
  fastClear: 150,        // 이 시간(초)보다 빨리 깨면
  fastPerSec: 10,        //   남은 1초당 10점 × 라운드
  noHitBonus: 300,       // 라운드 동안 피격 0회면 300 × 라운드
};

// 레벨 L → L+1에 필요한 경험치
export function xpToNext(level) {
  return Math.floor(4 + (level - 1) * 2 + 0.08 * level * level);
}

export const DROPS = { heal: 0.012, magnet: 0.004, healAmount: 30 };

export const BOSS = {
  radius: 1.5,
  contactDamage: 18,
  chargeSpeed: 22,
  bulletDamage: 10,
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
