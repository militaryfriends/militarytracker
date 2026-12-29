/** 식단 탭 → 코치: 그날 먹은 것을 글로 적어 주되, 이미 담은 끼니를 또 담자고 묻지 않는다(12/29) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { MealRecord } from '../../types';
import { hear, NO_BOOK, alive, type HearCtx, type MealNote, type Now } from '../coachBook';
import { careKind } from '../coachCare';
import { mealsAsk, ownWords } from '../mealsAsk';

const D = '2026-12-29';
const at = new Date(`${D}T19:30:00`).getTime();
const rec = (sl: string, names: string[], h = 12, date = D): MealRecord => ({ userId: 'u', date, t: sl, createdAt: new Date(`${date}T${String(h).padStart(2, '0')}:00:00`).toISOString(), kcal: names.length * 300, p: names.length * 12, src: 'manual',
  items: names.map((n) => ({ n, q: 1, u: '인분', kcal: 300, p: 12, k1: 300, p1: 12 })) }) as MealRecord;
const c: HearCtx = { plan: null, today: 0, ids: [], place: 'gym', pain: [], show: (x) => x, allergy: '', weight: 73, have: new Set(['bb', 'db']) };
const now = (meals: MealRecord[]): Now => ({ uid: 'u', date: D, care: D, ms: at, plan: null, today: 0, ids: [], done: false, doing: null, meals, allergy: '', have: c.have, env: 'gym', pain: [], weights: [] });
const asked = (text: string, meals: MealRecord[]) => hear(NO_BOOK, text, at, c).fresh.filter((n) => alive(n, now(meals)));

const day = [rec('저녁', ['연어구이'], 18), rec('아침', ['식빵', '계란'], 8), rec('점심', ['비빔밥'])];
test('끼니 차례대로 · 합계 · 묻는 말. 기록이 없으면 null', () => {
  const a = mealsAsk(day, '오늘 620kcal, 단백질 45g 남았어요. 뭘 먹으면 좋을까요?', null)!;
  assert.equal(a.text, '오늘 먹은 것이에요.\n아침: 식빵 1인분, 계란 1인분\n점심: 비빔밥 1인분\n저녁: 연어구이 1인분\n합계 1,200kcal, 단백질 48g\n오늘 620kcal, 단백질 45g 남았어요. 뭘 먹으면 좋을까요?');
  assert.match(mealsAsk(day, null, null)!.text, /이대로 괜찮을까요\?$/);
  assert.match(mealsAsk(day, null, '12월 27일 (일)')!.text, /^12월 27일 \(일\)에 먹은 것이에요\.[^]*이날 식단은 어땠나요\?$/);
  assert.equal(mealsAsk([], null, null), null);
  const many = mealsAsk(['아침', '점심', '저녁', '간식'].map((x) => rec(x, Array.from({ length: 30 }, (_, i) => `아주아주 긴 이름의 음식 ${i} 갈릭 버터 맛 스테이크`))), null, null)!;
  assert.ok(many.text.length <= 800 && /외 \d+개/.test(many.text));
});
test('그대로 보내면 아무것도 새로 듣지 않고, 덧붙인 말만 듣는다', () => {
  const a = mealsAsk(day, null, null)!;
  assert.equal(ownWords(a.text, a), '');
  assert.equal(ownWords('점심에 라면 먹었어', null), '점심에 라면 먹었어');
  assert.equal(ownWords('벤치프레스 알려줘', a), '벤치프레스 알려줘');
  // 오늘 — 줄을 고쳐 더한 음식은 묻는다. 이미 적은 비빔밥은 다시 묻지 않는다
  const more = asked(ownWords(`${a.text}\n간식으로 사과 먹었어`, a), day);
  assert.deepEqual(more.map((n) => [(n as MealNote).slot, (n as MealNote).foods.map((f) => f.n)]), [['간식', ['사과']]]);
  // 지난 날 — 고친 줄도 오늘 먹은 것으로 듣지 않는다
  const old = mealsAsk(day, null, '12월 20일 (일)')!;
  assert.equal(ownWords(old.text.replace('비빔밥 1인분', '비빔밥 1인분, 커피'), old), '');
});
test('실제 음식 이름 전부 — 위기 · 섭식 · 알레르기 말로 잘못 읽히지 않고, 또 담자고 하지 않는다', () => {
  const db = JSON.parse(gunzipSync(readFileSync('functions/data/foodDb.json.gz')).toString('utf8')) as { rep: [string, ...unknown[]][] };
  const names = [...new Set(db.rep.map((x) => x[0]))];
  assert.ok(names.length > 3000, `${names.length}`);
  const bad: string[] = [];
  for (let i = 0; i < names.length; i += 6) {
    const meals = [rec('점심', names.slice(i, i + 3)), rec('저녁', names.slice(i + 3, i + 6), 18)];
    const a = mealsAsk(meals, null, null)!;
    if (careKind(a.text)) bad.push(`${careKind(a.text)}: ${names.slice(i, i + 6).join(', ')}`);
    if (ownWords(a.text, a) || asked(ownWords(a.text, a), meals).length) bad.push(a.text);
  }
  assert.deepEqual(bad, []);
});
