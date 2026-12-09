/**
 * 패턴 번역 — 엔진(src/utils/projection.ts 등, 서버와 두 벌이라 t() 를 넣지 않는다)이 값을 끼워 만든 한국어 문장.
 * tr() 이 사전에서 통째로 못 찾으면 여기서 찾는다. 잡은 조각({1} …)도 다시 사전에서 바꾼다(목표 몸 이름 등).
 * 엔진 문장을 바꾸면 여기 정규식도 같이 — 안 맞으면 그 문장만 한국어로 보인다.
 */
export const EN_PATTERNS: readonly [RegExp, string][] = [
  // 프로젝트 카드 이름(projection.ts buildProjects)
  [/^(.+) 1단계$/, '{1} · Stage 1'],
  [/^(.+) 도전$/, 'Go for {1}'],
  [/^(.+) 완성$/, '{1} · Complete'],
  [/^(.+) 유지$/, 'Keep {1}'],
  // 카드 설명 · 이유
  [/^이미 근육량이 많은 편이라 (\d+)개월에 \+([\d.]+)kg 정도예요\. 체중 변화는 작아요$/, "You already carry a lot of muscle, so it's about +{2} kg in {1} months. Your weight won't change much"],
  [/^감량 (\d+)개월 → 고정 (\d+)개월$/, 'Cut {1} mo → Hold {2} mo'],
  [/^감량 (\d+)개월$/, 'Cut {1} mo'],
  [/^건강하게 뺄 수 있는 건 약 ([\d.]+)kg\(BMI ([\d.]+)\)까지예요$/, 'You can healthily get down to about {1} kg (BMI {2})'],
  [/^건강하게 뺄 수 있는 건 약 ([\d.]+)kg\(체지방 (\d+)%\)까지예요$/, 'You can healthily get down to about {1} kg (body fat {2}%)'],
  [/^(\d+)개월 안에 현실적으로 갈 수 있는 건 약 ([\d.]+)kg이에요$/, 'Realistically, you can reach about {2} kg within {1} months'],
  [/^(\d+)개월 안에 근육 위주로 늘릴 수 있는 건 약 ([\d.]+)kg이에요$/, 'Within {1} months you can gain about {2} kg, mostly muscle'],
  [/^([\d.]+)kg 만들기$/, 'Reach {1} kg'],
  [/^(\d+)개월 안에$/, 'Within {1} months'],
  [/^(감량|근육 채우기) 먼저 → (감량|근육 채우기) 순서가 가장 빠릅니다$/, '{1} first, then {2} — fastest order'],
  // 유산소 기구 값(src/data/cardio.ts) — '30분 · 속도 6 ↔ 속도 4' 같은 이어 붙인 조각마다
  [/^속도 ([\d.]+)$/, 'Speed {1}'],
  [/^시속 ([\d.]+)$/, '{1} km/h'],
  [/^경사 ([\d.]+)$/, 'Incline {1}'],
  // 이름 (설명) — 목표 방식 표기 등(src/utils/body.ts tagline)
  [/^([^()]+) \(([^()]+)\)$/, '{1} ({2})'],
];
