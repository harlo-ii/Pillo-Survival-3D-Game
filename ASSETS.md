# 에셋 목록·출처 (WBS 4.3)

모든 외부 에셋은 **CC0(퍼블릭 도메인)** 이라 출처 표기 의무는 없지만, 포트폴리오 투명성을 위해 기록한다.

| 파일 | 용도 | 출처 | 라이선스 | 
|---|---|---|---|
| `models/arena/character-soldier.glb` | 플레이어 (idle·sprint·die 애니메이션) | Kenney — Starter Kit Basic Scene (Mini Arena) | CC0 |
| `models/arena/column.glb`, `column-damaged.glb`, `statue.glb`, `tree.glb` | 장애물 4종 | Kenney — Mini Arena | CC0 |
| `models/platformer/character.glb` | 적 '그런트'·'브루트' (정적 포즈로 구워 InstancedMesh) | Kenney — Starter Kit 3D Platformer | CC0 |
| `models/fps/enemy-flying.glb` | 적 '박쥐' | Kenney — Starter Kit FPS | CC0 |
| `models/robot/RobotExpressive.glb` | 보스 (Running·Punch·Jump·Death) | Tomás Laulhé (Quaternius), three.js examples 수록본 | CC0 |
| `sounds/blaster.ogg`, `enemy_hurt.ogg`, `enemy_destroy.ogg`, `enemy_attack.ogg`, `weapon_change.ogg` | 발사·타격·처치·피격·레벨업 | Kenney — Starter Kit FPS | CC0 |
| `sounds/coin.ogg`, `break.ogg`, `land.ogg` | 젬 획득·폭발·회복 | Kenney — Starter Kit 3D Platformer | CC0 |
| `sounds/toggle.ogg` | UI 클릭·보스 경고 | Kenney — Starter Kit City Builder | CC0 |
| `sprites/particle.png`, `blob_shadow.png` | 파티클, 캐릭터 그림자 | Kenney — Starter Kit 3D Platformer | CC0 |

직접 제작(코드 생성):
- BGM — Web Audio API 스텝 시퀀서로 실시간 합성 (`src/core/audio.js`)
- 젬(8면체)·회복(하트)·자석 메시, 바닥·위험 지대·경고 줄무늬 텍스처 — 코드로 생성

원본 저장소: github.com/KenneyNL (Starter-Kit-*), github.com/mrdoob/three.js (examples/models/gltf/RobotExpressive)
