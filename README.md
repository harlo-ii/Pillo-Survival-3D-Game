# Pillo Survival 3D

▶ 플레이: https://harlo-ii.github.io/Pillo-Survival-3D-Game/ (GitHub Pages 배포 후)

위에서 내려다보는 3D 맵에서 **보스 제단까지 이동해 보스를 쓰러뜨리고 라운드를 이어 가는** 웹 서바이벌 게임. 공격은 자동이고, 젬을 모아 레벨업하며 카드로 빌드를 키운다. 라운드가 오를수록 맵 배치·적 조합·보스 패턴이 바뀌고 어려워진다.

> v1(스테이지 3종 버전)은 `v1-survival` 브랜치에 보관되어 있다.

`HTML · CSS · JavaScript (ES Modules)` · `Three.js r187` · `Vite` · 에셋 전부 CC0 (Kenney, Quaternius)

## 실행

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/ 정적 빌드
npm run preview    # 빌드 결과 확인
npm run lint
npm run build:artifact   # 에셋을 번들에 포함한 단일 페이지 빌드 → dist-artifact/
```

URL 옵션: `?debug` 성능 패널을 켠 채 시작 · `?naive` 최적화를 끈 비교 모드

## 조작

| 키 | 동작 |
|---|---|
| WASD / 방향키 | 이동 (공격은 자동) |
| Esc / P | 일시정지 |
| 1 · 2 · 3 | 레벨업 카드 선택 (클릭도 가능) |
| F3 / ` | 성능 디버그 패널 |

메뉴는 방향키 + Enter만으로 전부 조작할 수 있고, 이동·일시정지 키는 설정에서 바꿀 수 있다. 터치 기기에서는 가상 조이스틱이 뜬다.

## v2: 필로 검토 의견 반영 (2026-11-20 의견)

| # | 검토 의견 | 반영 내용 | 구현 위치 |
|---|---|---|---|
| 1 | 보스 처치 → 다음 라운드 | 라운드 = 보스 제단 이동 → 보스 처치. 처치하면 정산 화면(클리어 시간·보너스·다음 목표)을 보여 주고 다음 라운드로. 레벨·무기 유지, 체력 35% 회복 | `game/game.js` `_roundClear`·`nextRound`, `ui/ui.js` `_showRoundClear` |
| 2 | 라운드가 오를수록 난이도 상승 | 체력만이 아니라 **조합·공격 방식·패턴**이 바뀜: 2R부터 원거리형 적(탄 발사)·브루트 등장, 3R부터 브루트가 예고 후 돌진, 보스는 돌진·탄막 → +졸개 소환 → 2연속 돌진·회전 탄막. 경고 시간도 짧아짐 | `config/balance.js` `roundConfig`, `game/enemies.js`, `game/boss.js` |
| 3 | 라운드당 2~3분 | 제단 도착 시 보스 등장, 90초 안에 못 가면 보스가 직접 찾아옴. 자동 플레이 봇 기준 라운드당 약 45초~2분 30초 | `ROUND.bossForceAt` |
| 4 | 맵·이동 방향 안내 | 플레이어 중심 **미니맵**(목표 ★/보스, 적, 장애물, 위험 지대) + 목표가 화면 밖이면 가장자리 **방향 화살표**와 거리. 라운드마다 시작점·제단 위치, 장애물·위험 지대, **경로 차단벽**(틈으로 우회) 배치가 바뀜 | `ui/navigator.js`, `game/world.js` `layout()` |
| 5 | 로그인·개인 기록·점수 저장 | Google 로그인(Firebase Auth) + Firestore에 최고 도달 라운드·최고 점수 저장. 시작 화면에 내 기록·순위, 게임 종료 시 이번 결과와 개인 최고를 함께 표시 | `services/backend.js`, `ui/ui.js` |
| 6 | 로그인 이용자 순위표 | 닉네임·최고 라운드·점수·내 순위. 상위 20명 + 목록 밖이어도 내 순위를 별도 표시. **라운드 우선, 같은 라운드면 점수순** | `ui/ui.js` `_showLeaderboard`, `firestore.indexes.json` |

### 점수 기준

| 항목 | 점수 |
|---|---|
| 적 처치 | 그런트·박쥐 10, 원거리형 25, 브루트 40 |
| 보스 처치 | 1,000 × 라운드 |
| 빠른 클리어 | 150초보다 빨리 처치하면 남은 1초당 10 × 라운드 |
| 무피격 | 라운드 동안 한 번도 안 맞으면 300 × 라운드 |

### Firebase 설정 (로그인·순위표)

설정이 비어 있으면 **로컬 모드**로 동작한다(닉네임만 정하고 이 브라우저 안에서 기록·순위 저장). 전체 순위를 쓰려면:

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트 생성 → **웹 앱 추가** → 표시되는 `firebaseConfig` 값 복사
2. **Authentication** → 시작하기 → 로그인 방법에서 **Google** 사용 설정 → 설정 › 승인된 도메인에 `harlo-ii.github.io` 추가
3. **Firestore Database** → 데이터베이스 만들기 (프로덕션 모드)
4. 규칙·색인 배포: `npm i -g firebase-tools && firebase login && firebase use --add` 후 `firebase deploy --only firestore` (또는 콘솔에 `firestore.rules`를 붙여 넣고, 첫 순위표 조회 때 뜨는 색인 생성 링크를 누름)
5. 설정값 넣기 — 둘 중 하나
   - 로컬 개발: 프로젝트 루트에 `.env.local` 만들고 `VITE_FIREBASE_API_KEY=...` 등 6개 입력 (키 이름은 `src/config/firebase.js` 참고)
   - 배포: GitHub 저장소 Settings › Secrets and variables › Actions › **Variables**에 같은 이름으로 6개 추가하고, `deploy.yml`의 `npm run build` 단계에 `env:`로 넘김

웹 설정값은 공개돼도 되는 식별자라 비밀이 아니다. 기록 위조 방지는 `firestore.rules`(본인 문서만 수정, 기록은 나빠질 수 없음)까지만 되어 있고, 점수 자체는 클라이언트가 계산하므로 완전한 부정 방지는 아니다.

## 기능 구현 현황 (v1 명세)

| ID | 기능 | 우선순위 | 상태 | 구현 위치 |
|---|---|---|---|---|
| F-01 | 플레이어 이동·카메라 추적 | Must | ✅ | `game/player.js`, `core/input.js` (대각선 정규화, 맵 경계 클램프) |
| F-02 | 자동 공격 | Must | ✅ | `game/weapons.js` — 사거리 안에 적이 없으면 발사 안 함 |
| F-03 | 적 스폰·추적 (3종) | Must | ✅ | `game/enemies.js` — 5분에 300마리 (`targetEnemyCount`) |
| F-04 | 충돌 판정·공간 그리드 | Must | ✅ | `game/grid.js` — 적 분리, 투사체는 선분-원 판정으로 통과 누락 방지 |
| F-05 | 체력·피격 | Must | ✅ | 무적 0.8초 + 깜빡임, 피격 비네트 |
| F-06 | 아이템 수집 | Must | ✅ | `game/pickups.js` — 젬 3단계, 회복, 자석 |
| F-07 | 장애물·위험 지대 | Must | ✅ | `game/world.js` — 기둥·석상·나무 46개, 빗금 위험 지대 7곳 |
| F-08 | 레벨업 카드 | Must | ✅ | `game/upgrades.js` — 키보드 1·2·3 / 마우스 |
| F-09 | 무기 추가 (총 3종 × 3레벨) | Should | ✅ | 에너지 볼트, 회전 오브, 범위 폭발 |
| F-10 | 미션 시스템 | Must | ✅ | v2에서 라운드제로 교체 (보스 제단 → 보스 처치) |
| F-11 | 보스 | Should | ✅ | `game/boss.js` — 라운드마다 제단에서 등장, 패턴 5종, 바닥 경고 표시 |
| F-12 | HUD | Must | ✅ | HTML 오버레이, 화면 가장자리에만 배치 |
| F-13 | 메뉴 화면 | Must | ✅ | 시작·일시정지·게임오버·클리어, 키보드 전용 조작 |
| F-14 | 결과 통계 시각화 | Should | ✅ | `ui/charts.js` — SVG 직접 구현 (무기별 피해 막대, 10초 단위 처치 곡선) |
| F-15 | 설정·접근성 | Should | ✅ | 색약 팔레트(Okabe-Ito), 흔들림 끄기, 피격 효과 끄기, 키 리매핑, 볼륨·음소거 |
| F-16 | 사운드 | Could | ✅ | Kenney 효과음 + Web Audio 합성 BGM |
| F-17 | 최고 기록 저장 | Should | ✅ | v2: Firebase(로그인) 또는 LocalStorage(로컬 모드)에 최고 라운드·점수 |
| F-18 | 성능 최적화 | Must | ✅ | InstancedMesh, 오브젝트 풀, SoA Typed Array, 공간 그리드 |
| F-19 | 디버그 성능 패널 | Should | ✅ | FPS·draw call·삼각형·개체 수·충돌 검사 수·update ms, 전후 벤치마크 |
| F-20 | 웹 배포 | Must | ⏳ | `.github/workflows/deploy.yml` 준비됨 — 저장소 push만 남음 |
| F-21 | 모바일 조작 | Could | ✅ (보너스) | `ui/joystick.js` |

## 구조

```
src/
  main.js              에셋 로딩 → 게임·UI 조립 → 루프 시작
  config/balance.js    밸런스 시트 (적 스탯, 스폰 곡선, 경험치 곡선, 무기 수치)
  core/  loop.js       고정 timestep(1/60) 게임 루프
         input.js      액션 단위 입력 + 리매핑
         audio.js      효과음 + 합성 BGM
         assets.js     GLTF 로딩, 인스턴싱용 지오메트리 굽기
         storage.js    LocalStorage 래퍼
  game/  game.js       상태 머신, 스폰, 데미지 라우팅, 미션, 통계
         world.js player.js enemies.js projectiles.js pickups.js weapons.js boss.js particles.js grid.js upgrades.js palette.js
  ui/    ui.js charts.js debug.js joystick.js
```

### 기술 결정

- **고정 timestep**: 물리·충돌은 1/60초 고정 스텝, 렌더는 화면 주사율대로. 프레임이 튀어도 판정이 일정하다.
- **SoA + 오브젝트 풀**: 적·투사체·아이템을 `Float32Array`로 보관하고 free list로 재사용 → 플레이 중 GC 할당 거의 없음.
- **InstancedMesh**: Kenney GLB를 로드 시 한 개의 지오메트리로 구워(`assets.js`의 `bake`) 적 타입당 draw call 1회. 피격 깜빡임은 `instanceColor`로 처리.
- **공간 그리드**: 매 스텝 카운팅 정렬로 재구성(할당 없음). 적끼리 분리·투사체·오브·폭발 판정이 모두 그리드 질의를 쓴다.
- **연속 충돌**: 투사체는 이전→현재 위치 선분과 원의 최소 거리로 판정해 빠른 탄이 적을 건너뛰지 않는다.
- **차트 라이브러리 없이 SVG 직접 생성**: 번들 크기를 늘리지 않고, `<title>`로 스크린리더용 요약을 넣었다.

## 성능 측정 (F-18, F-19)

`?naive`는 같은 게임을 **적마다 개별 Mesh + 개별 Material, O(n²) 충돌, 매번 생성/파괴**로 돌리는 비교 모드다.
디버그 패널(F3)의 **"300마리 벤치마크 (10초)"** 를 두 모드에서 각각 누르면 결과표가 LocalStorage에 쌓인다.

헤드리스 Chrome(소프트웨어 렌더링)에서 적 300마리 기준으로 잰 CPU 쪽 수치:

| 항목 | 최적화 전 (`?naive`) | 최적화 후 | 차이 |
|---|---|---|---|
| 적 충돌 검사 / step | 89,700 | 약 4,700 | **약 19배 감소** |
| `update()` 시간 / step | 0.25 ~ 0.84 ms | 0.11 ~ 0.27 ms | 약 2~3배 빠름 |
| draw call (그림자 패스 포함) | 160 ~ 170 | 34 | 약 5배 감소 |

> 실제 FPS는 GPU에 좌우되므로 소프트웨어 렌더링 환경 수치는 의미가 없다. **목표(평균 55fps 이상)는 실기기에서 벤치마크 버튼으로 측정해 아래 표를 채울 것.**

| 기기 / 브라우저 | 최적화 전 FPS | 최적화 후 FPS | 1% low |
|---|---|---|---|
| (측정 예정) | | | |

## 밸런스 (WBS 1.3, 6.3)

수치는 전부 `src/config/balance.js` 한 곳에 있다(`roundConfig(r)`가 라운드별 맵·적·보스 설정). `tools/round_sim.py`의 자동 플레이 봇(목표로 이동, 적·탄·위험 지대 회피, 보스 돌진 옆으로 피하기)으로 16판 돌린 결과(v2):

- 라운드 시간: 1R 약 55초~2분 45초, 2R 약 45초~1분 10초, 3R 약 1분 20초 (보스 제단까지 이동은 2R부터 차단벽 때문에 7~30초)
- 도달 라운드: 봇은 대부분 2~3R, 가장 잘한 판 5R. 사람은 봇보다 탄을 잘 피하므로 더 멀리 갈 것으로 예상
- 피해 원인: 2R부터 원거리형 적의 탄이 가장 큼 → 의도대로 "회피와 이동 판단"이 중요해짐
- 확인 필요: 1R 보스 체력(1,200), 원거리형 적 비율, 빠른 클리어 보너스 크기 → 플레이테스트로 조정

## 남은 작업 (WBS)

- [ ] 6.2 실기기에서 최적화 전후 벤치마크 → 위 표 채우기
- [ ] 6.3 3명 이상 플레이테스트 → `balance.js` 조정
- [ ] 7.1 Settings › Pages › Source를 GitHub Actions로 설정 (또는 Vercel에서 import, 빌드 명령 `npm run build`, 출력 `dist`)
- [ ] 7.2 README에 플레이 GIF 추가
- [ ] 7.3 시연 영상·발표 자료

에셋 출처는 [ASSETS.md](ASSETS.md) 참고.
