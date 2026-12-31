import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { MESS_UNITS, cleanMenu, lastDay, messItem, newerMess, parseMess, type MessSaved } from '../../../functions/src/messPure';
import { messSum, parseMessAnswer } from '../mess';
import { toMealItems } from '../eatGuide';

// 서버 묶음에서 음식표를 읽는 자리(functions/lib → ../data)
(globalThis as { __dirname?: string }).__dirname = resolve('functions/src');

const cal = (n: number) => `${n}kcal`;
const row = (dates: string, b = '', bc = '', l = '', lc = '', d = '', dc = '', x = '', xc = '') => ({ dates, brst: b, brst_cal: bc, lunc: l, lunc_cal: lc, dinr: d, dinr_cal: dc, adspcfd: x, adspcfd_cal: xc, sum_cal: '3406.74kcal' });

test('메뉴 이름 다듬기 — 알레르기 번호 · 조달 표기를 떼고 맛은 남긴다', () => {
  assert.equal(cleanMenu('쇠고기미역국(05)(06)(16)'), '쇠고기미역국');
  assert.equal(cleanMenu('우유(백색우유(200ML,연간))(02)'), '백색우유');
  assert.equal(cleanMenu('가공우유(딸기맛)'), '가공우유(딸기맛)');
  assert.equal(cleanMenu('배추김치(다수공급자)'), '배추김치');
  assert.equal(cleanMenu('해태에이치티비,갈아만든배,238ml'), '갈아만든배');
  assert.equal(cleanMenu('감귤(M)'), '감귤');
  assert.equal(cleanMenu('0'), '');
  assert.equal(cleanMenu(null), '');
});

test('공개 시트 → 날짜별 메뉴 — 기간 밖 · 열량 없는 줄 · 겹치는 줄은 뺀다', () => {
  const out = parseMess({ DATA: [
    row('2026-12-25', '쌀밥', cal(360), '오므라이스(01)(02)', '484.8kcal', '쌀밥', cal(360)),
    row('2026-12-25', '쌀밥', cal(360), '배추김치(09)', cal(14), '깍두기', '0kcal'),
    row('2026-12-26(토)', '밥', cal(363)),
    row('2026-11-01', '밥', cal(363)),
    row('', '밥', cal(363)),
  ] }, '2026-12-24', '2026-12-31');
  assert.deepEqual(out, {
    '2026-12-25': { b: [['쌀밥', 360]], l: [['오므라이스', 485], ['배추김치', 14]], d: [['쌀밥', 360]] },
    '2026-12-26': { b: [['밥', 363]] },
  });
  assert.deepEqual(parseMess('x', '2026-12-24', '2026-12-31'), {});
});

test('성분 붙이기 — 열량은 식단표 값 그대로, 나머지는 추정 표시', () => {
  const rice = messItem(['쌀밥', 360]);
  assert.equal(rice.kcal, 360);
  assert.ok(rice.p! > 5 && rice.p! < 10, `쌀밥 단백질 ${rice.p}`);
  assert.deepEqual([...(rice.xe ?? [])].sort(), Object.keys(rice.x ?? {}).sort());
  // 이름 끝의 '버섯볶음'이 아니라 고기볶음으로
  assert.ok(messItem(['우삼겹버섯볶음', 288]).p! > 15);
  assert.ok(messItem(['돈육마늘간장볶음', 553]).p! > 25);
  assert.equal(messItem(['블랙타이거치즈새우', 200]).p, undefined);
  // 기름진 국 — 열량만으로 되짚으면 한 그릇이 2kg 이 된다(고치기 전 91g · 64g)
  assert.ok(messItem(['꼬리곰탕', 715]).p! < 40);
  assert.ok(messItem(['육개장', 500]).p! < 30);
  assert.equal(messItem(['꼬리곰탕', 715]).kcal, 715);
});

test('앱 — 서버 답을 거르고, 기록은 1인분 단위로 적힌다', () => {
  assert.equal(parseMessAnswer({ enabled: false }), null);
  assert.equal(parseMessAnswer({ enabled: true }), null);
  const d = parseMessAnswer({ enabled: true, units: MESS_UNITS, until: '2026-12-31', day: { l: [{ n: '오므라이스', kcal: 485, p: 18.2, x: { c: 57.6, na: 1214 }, xe: ['c', 'na'] }, { n: '이상한 줄', kcal: 99999 }, messItem(['블랙타이거치즈새우', 200])] } })!;
  assert.equal(d.units.length, MESS_UNITS.length);
  assert.ok(!d.units.some((u) => u.id === 'OA-9553'), '끼니마다 한 줄뿐인 부대는 없다');
  assert.equal(d.meals.l!.length, 2);
  assert.equal(d.meals.b, undefined);
  const sum = messSum(d.meals.l!);
  assert.equal(sum.kcal, 685);
  assert.equal(sum.miss, 1);
  const [rec] = toMealItems([{ it: d.meals.l![0], q: 0.5 }]);
  assert.deepEqual([rec.n, rec.q, rec.u, rec.kcal], ['오므라이스', 0.5, '인분', 243]);
  assert.ok(rec.x?.na != null && rec.xe?.includes('na'), '나트륨은 추정 표시와 함께');
});

test('배포에 든 식단 — 고를 수 있는 부대가 모두 있고, 세 끼가 있고, 성분이 붙는다(12/25: 서버에서는 국방부 사이트가 열리지 않는다)', () => {
  const all = JSON.parse(readFileSync('functions/data/mess.json', 'utf8')) as Record<string, MessSaved>;
  assert.deepEqual(Object.keys(all).sort(), MESS_UNITS.map(([id]) => id).sort());
  for (const [id, name] of MESS_UNITS) {
    assert.ok(all[id].at > Date.parse('2026-12-25'), name);
    const days = Object.entries(all[id].days);
    // 월말에 받으면 다음 달 것을 아직 안 올린 부대는 지난 여드레와 오늘뿐이다(12/31). 그런 부대가 절반을 넘으면 받기가 잘못된 것이다
    assert.ok(days.length >= 7, name);
    const full = days.filter(([, m]) => m.b?.length && m.l?.length && m.d?.length);
    assert.ok(full.length / days.length > 0.8, `${name} 세 끼 있는 날 ${full.length}/${days.length}`);
    for (const [, m] of days) for (const list of Object.values(m)) for (const [n, kcal] of list ?? []) assert.ok(n && kcal > 0 && kcal <= 3000, `${name} ${n} ${kcal}`);
  }
  assert.ok(MESS_UNITS.filter(([id]) => Object.keys(all[id].days).length >= 10).length > MESS_UNITS.length / 2);
  // 서버 코드가 다시 사이트를 부르지 않는다
  assert.doesNotMatch(readFileSync('functions/src/mess.ts', 'utf8'), /fetch\(/);
});

test('배포에 든 것과 Firestore 에 넣은 것 중 새로 받은 쪽을 쓴다', () => {
  const base: MessSaved = { at: 100, days: { '2026-12-31': { b: [['밥', 360]] } } };
  const days = { '2027-01-31': { b: [['쌀밥', 360]] } };
  assert.equal(newerMess(base, undefined), base);
  assert.equal(newerMess(base, { at: 50, json: JSON.stringify(days) }), base);
  assert.deepEqual(newerMess(base, { at: 200, json: JSON.stringify(days) }), { at: 200, days });
  assert.equal(newerMess(base, { at: 200, json: '{깨짐' }), base);
  assert.equal(newerMess(base, { at: 200, json: '{}' }), base);
  assert.equal(newerMess(undefined, undefined), null);
  assert.equal(lastDay({ at: 1, days: { '2027-01-02': {}, '2026-12-31': {} } }), '2027-01-02');
  assert.equal(lastDay(null), '');
});
