// 식사 가이드의 집밥 · 자취 · 편의점 재료와, 식약처 '외식' 줄에 없는 메뉴(술 · 치킨 · 피자)의 나머지 영양 성분을 뽑는다. (2026-12-25)
//   cd functions && npm run build && cd .. && node scripts/food-db/eatguide/staple_nut.js
// 값은 서버 음식표 곁표(foodNut)에서 — 사진 기록과 같은 값이 나온다. 상품 표시라 무기질 · 비타민이 없는 재료는
// 같은 음식의 국가표준식품성분표 값(micro_refs.json)으로 채우고 어림(e)으로 적는다. 결과 staple_nut.json 은 micro.py 가 읽는다.
const fs = require('fs');
const path = require('path');
const FN = path.join(__dirname, '../../../functions/lib/');
const { findFood } = require(FN + 'foodDb');
const { foodNut, NUT_KEYS } = require(FN + 'foodNut');
const refs = JSON.parse(fs.readFileSync(path.join(__dirname, 'micro_refs.json'), 'utf8'));
const guide = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../src/data/eatGuide.json'), 'utf8'));

// 가이드 이름 → 빈칸을 채울 같은 음식(100g 값 그대로). 맞는 것이 없으면(참치캔 · 단백질바 · 시리얼 · 소시지) 비워 둔다.
const FILL = {
  쌀밥: '흰쌀밥', 즉석밥: '흰쌀밥', 식빵: '식빵', 오트밀: '오트밀', 훈제란: '삶은달걀', 두부: '두부', 조미김: '조미김', 그릭요거트: '호상요거트', 견과류: '견과',
  우유: '우유', 저지방우유: '저지방우유', 두유: '두유', 아메리카노: '아메리카노', 콜라: '탄산음료', 제로콜라: '제로콜라', 군고구마: '군고구마',
  후라이드치킨: '닭튀김', 양념치킨: '닭튀김', 소주: '소주', 맥주: '맥주', 막걸리: '막걸리',
};
const sig = (v) => Number(v.toPrecision(4));
const out = {};
function add(name, table) {
  const d = findFood(table);
  const a = d && foodNut(d);
  const v = {}, e = [];
  for (const k of NUT_KEYS) if (a && a.v[k] != null) { v[k] = sig(a.v[k]); if (a.est && a.est.includes(k)) e.push(k); }
  const r = refs[FILL[name]];
  if (r) for (const k of NUT_KEYS) if (v[k] == null && r[k] != null) { v[k] = r[k]; e.push(k); }
  if (v.fb != null && v.c != null && v.fb > v.c) v.fb = v.c;
  out[name] = { v, ...(e.length ? { e } : {}) };
}
for (const s of Object.values(guide.staples)) add(s[0], s[0]);
for (const n of ['후라이드치킨', '양념치킨', '피자', '소주', '맥주', '막걸리']) add(n, n);
fs.writeFileSync(path.join(__dirname, 'staple_nut.json'), '{\n' + Object.entries(out).map(([k, x]) => `${JSON.stringify(k)}:${JSON.stringify(x)}`).join(',\n') + '\n}\n');
console.log(Object.keys(out).length, '개 ·', Object.values(out).filter((x) => x.v.ca == null).length, '개는 무기질 없음:', Object.entries(out).filter(([, x]) => x.v.ca == null).map(([k]) => k).join(', '));
