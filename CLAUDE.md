# 첫불 (가제) 작업 규칙

최대 4명이 60~90분 동안 문명을 키우고 겨루는 웹 3D 게임. 지금은 싱글 버전을 만든다. 방향과 결정 기록은 `docs/03-game-direction.md`, 지금의 핵심 설계는 `docs/06-core-rework.md`. `docs/05-teams-and-npc.md`의 일꾼과 병사 설계는 더 쓰지 않는다.

## 오리지널 게임 원칙
- 「문명 온라인」에서는 시스템 구조만 참고한다. 다른 게임의 이름, 진영, 캐릭터, 모델, 맵, 음악, 문구, 화면 디자인을 가져오거나 살짝 바꿔 쓰지 않는다.
- 진영은 너울, 모루, 이랑, 서리. 시대는 첫불, 돌터, 큰길. 모두 이 프로젝트에서 만든 것이다.
- 외부 에셋은 사용자 허락 없이 추가하지 않는다. 모델과 소리는 코드로 만든다.

## 구조와 담당 구역
- `src/sim`은 게임 규칙이다. three.js, DOM, `Math.random`, `Date`를 쓰지 않는다. `Math.hypot` 대신 `util.ts`의 `length`를 쓴다.
- 세션별 구역은 `docs/06-core-rework.md`의 '구현 구역' 표를 따른다.
- 다치는 일은 `combat.ts`의 `hurtUnit`, `hurtBuilding`으로만, 능력치는 `stats.ts`에서만 센다. 영토와 전쟁의 법은 `law.ts`에 둔다.
- 일꾼과 병사 NPC를 다시 만들지 않는다. 우리 편 NPC는 금으로 고용한 용병뿐이다.

- 자기 구역 밖의 파일은 고치지 않는다. 꼭 필요하면 최소한만 고치고 마지막 보고에 적는다.
- `src/sim/types.ts`는 공통 규약이다. 있는 필드의 뜻이나 이름을 바꾸지 않고 추가만 한다.
- 상태는 `applyCommand`와 `step`으로만 바꾼다. `GameState`는 JSON으로 저장할 수 있어야 한다. 멀티에서 그대로 서버로 옮긴다.

## 확인
- `npm run check` (타입, 테스트, 빌드)
- 화면 확인은 `.claude/launch.json`의 서버를 쓴다: 본 세션 `game`, 살림 `game-rules`, 모델 `game-art`, 화면 `game-ui`, 전투 `game-combat`, NPC `game-npc`.
- 개발 모드에서 `window.__game.advance(초)`로 시간을 빨리 돌릴 수 있다.
- 사용자에게 보이는 글은 쉬운 한국어로 쓴다.
