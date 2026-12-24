/**
 * 골라 담기의 음식 찾기(app/eat.tsx) — 12/24 실제 유저 점검.
 * '김치찌게' · '떡볶기' · '자장면' · 'BBQ 황금올리브' · '메가커피 아메리카노'가 전부 0건이었고,
 * '와퍼'를 치면 진짜 와퍼가 네 번째였다. 화면에 그리는 것만 eat.tsx 에 두고 찾는 규칙은 여기 둔다.
 */

/** 흔히 다르게 적는 말 → 한 가지로. 찾는 말과 표의 이름 양쪽에 똑같이 쓴다(표에도 '치즈케익' · '쥬스' · '소세지'가 섞여 있다) */
const SAME: [RegExp, string][] = [
  [/까스/g, '가스'], // i18n-skip
  [/찌게/g, '찌개'], // i18n-skip
  [/떡(?:볶기|복이|복기|뽁이|뽂이)/g, '떡볶이'], // i18n-skip
  [/자장/g, '짜장'], // i18n-skip
  [/케익/g, '케이크'], // i18n-skip
  [/라테/g, '라떼'], // i18n-skip
  [/쥬스/g, '주스'], // i18n-skip
  [/소세지/g, '소시지'], // i18n-skip
  [/초콜렛|쵸콜렛|쵸콜릿/g, '초콜릿'], // i18n-skip
  [/도너츠|도우넛/g, '도넛'], // i18n-skip
  [/캐러멜|캬라멜/g, '카라멜'], // i18n-skip
  [/마키아토|마키아또|마끼야또/g, '마끼아또'], // i18n-skip
  [/프라이드/g, '후라이드'], // i18n-skip
  [/bbq/g, '비비큐'], // i18n-skip
  [/메가(?:mgc)?커피/g, '메가mgc커피'], // i18n-skip
];

/** 견주는 글자 — 띄어쓰기 · 대소문자를 없애고, 다르게 적는 말을 하나로 */
export function findKey(x: string): string {
  let s = x.replace(/\s+/g, '').toLowerCase();
  for (const [re, to] of SAME) s = s.replace(re, to);
  return s;
}

export interface FoodIndexRow { nk: string; name: string }

/**
 * 재료(계란 · 닭가슴살 …) 한 줄의 찾기 열쇠 — 재료는 화면에 번역된 이름(Egg)으로 보인다.
 * 보이는 이름으로도, 한국어 이름으로도 찾는다(전에는 한국어 이름으로만 찾아져, 영어 화면에서 'egg' 가 0건이었다).
 */
export function stapleKeys(ko: string, shown: string): FoodIndexRow {
  const k = findKey(ko);
  const s = findKey(shown);
  return { nk: s === k ? k : `${k}|${s}`, name: s };
}

/** 한 글자로 된 음식 이름(밥 · 닭 · 빵 · 떡 · 죽 · 김 …)인가 — 완성된 한글 한 글자만. 자음만('ㄱ') · 영문 한 글자는 치는 도중이다 */
export function oneSyllable(query: string): boolean {
  const k = findKey(query);
  return k.length === 1 && /[가-힣]/.test(k);
}

/**
 * 찾기 — 붙여 쓴 글자가 통째로 들어 있거나, 띄어 쓴 낱말이 각각 들어 있으면 찾는다.
 * 이름이 똑같은 것 → 그 말로 시작하는 것 → 나머지 순서. 자르는 것(limit)은 순서를 정한 다음이다 —
 * 전에는 표 순서로 60개를 먼저 잘라서, 뒤쪽 브랜드의 똑같은 이름이 아예 안 보일 수 있었다.
 *
 * 12/25 에뮬레이터에서 스무 개를 쳐 보고 더한 것 둘:
 *  - 한 글자 음식('밥' · '닭')은 "두 글자 이상 적어 주세요"로 막혔다 → 이름이 똑같은 것과 그 글자로 시작하는 것만 보여 준다
 *    (들어 있기만 한 것까지 주면 '밥'에 김밥 · 볶음밥이 다 나온다).
 *  - 낱말을 전부 가진 것이 없으면 0건이었다('엄마표 김치찌개' · '맥도날드 빅맥 세트') → 가장 많은 낱말을 가진 것들을 대신 보여 준다.
 */
export function findFoods<T extends FoodIndexRow>(index: T[], query: string, limit = 60): T[] {
  const words = query.trim().split(/\s+/).map(findKey).filter(Boolean);
  // 붙여 쓴 글자 전체로도 한 번 맞춘다('메가 커피' → '메가커피')
  const k = findKey(query);
  const one = oneSyllable(query);
  if (k.length < 2 && !one) return [];
  const tier: [T[], T[], T[]] = [[], [], []];
  for (const x of index) {
    const same = x.name === k || x.nk === k;
    if (one) {
      if (same) tier[0].push(x);
      else if (x.name.startsWith(k)) tier[1].push(x);
      continue;
    }
    if (!(x.nk.includes(k) || (words.length > 1 && words.every((w) => x.nk.includes(w))))) continue;
    tier[same ? 0 : x.name.startsWith(k) ? 1 : 2].push(x);
  }
  const out = [...tier[0], ...tier[1], ...tier[2]];
  if (out.length || words.length < 2) return out.slice(0, limit);
  // 전부 가진 것이 없다 — 두 글자 이상인 낱말을 가장 많이 가진 것들(하나도 없으면 0건 그대로)
  const ws = words.filter((w) => w.length >= 2);
  let best = 0;
  let part: T[] = [];
  for (const x of index) {
    const n = ws.reduce((a, w) => a + (x.nk.includes(w) ? 1 : 0), 0);
    if (!n || n < best) continue;
    if (n > best) { best = n; part = []; }
    part.push(x);
  }
  // 낱말과 이름이 똑같은 것을 앞에('엄마표 김치찌개' → 김치찌개가 참치김치찌개보다 먼저)
  const exact = (x: T) => (ws.some((w) => x.name === w) ? 0 : 1);
  return part.sort((p, q) => exact(p) - exact(q)).slice(0, limit);
}
