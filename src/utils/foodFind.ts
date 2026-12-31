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
  [/후렌치/g, '프렌치'], // i18n-skip
  [/프라이/g, '후라이'], // i18n-skip — 프라이드 · 계란프라이 · 감자프라이
  [/달걀/g, '계란'], // i18n-skip
  [/순댓국/g, '순대국'], // i18n-skip
  [/닭도리탕/g, '닭볶음탕'], // i18n-skip
  [/쭈꾸미/g, '주꾸미'], // i18n-skip
  [/셰이크/g, '쉐이크'], // i18n-skip
  [/오뎅/g, '어묵'], // i18n-skip
  [/셋트/g, '세트'], // i18n-skip
  [/감튀/g, '감자튀김'], // i18n-skip
  [/삼김/g, '삼각김밥'], // i18n-skip
  [/bbq/g, '비비큐'], // i18n-skip
  [/메가(?:mgc)?커피/g, '메가mgc커피'], // i18n-skip
];

/** 위의 말이 하나라도 들었나 */
const ANY = new RegExp(SAME.map(([re]) => re.source).join('|'));

/** 견주는 글자 — 띄어쓰기 · 대소문자를 없애고, 다르게 적는 말을 하나로 */
export function findKey(x: string): string {
  let s = x.replace(/\s+/g, '').toLowerCase();
  if (!ANY.test(s)) return s; // 바꿀 말이 없으면 거기서 끝 — 이름 대부분이 그렇다. 2만 줄의 찾기 표를 만드는 시간이 이 함수에서 갈린다(12/26)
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

/**
 * 찾기 — 붙여 쓴 글자가 통째로 들어 있거나, 띄어 쓴 낱말이 각각 들어 있으면 찾는다.
 * 이름이 똑같은 것 → 그 말로 시작하는 것 → 나머지 순서. 자르는 것(limit)은 순서를 정한 다음이다 —
 * 전에는 표 순서로 60개를 먼저 잘라서, 뒤쪽 브랜드의 똑같은 이름이 아예 안 보일 수 있었다.
 */
export function findFoods<T extends FoodIndexRow>(index: T[], query: string, limit = 60): T[] {
  const words = query.trim().split(/\s+/).map(findKey).filter(Boolean);
  // 붙여 쓴 글자 전체로도 한 번 맞춘다('메가 커피' → '메가커피')
  const k = findKey(query);
  if (k.length < 2) return [];
  const tier: [T[], T[], T[]] = [[], [], []];
  for (const x of index) {
    if (!(x.nk.includes(k) || (words.length > 1 && words.every((w) => x.nk.includes(w))))) continue;
    tier[x.name === k || x.nk === k ? 0 : x.name.startsWith(k) ? 1 : 2].push(x);
  }
  return [...tier[0], ...tier[1], ...tier[2]].slice(0, limit);
}
