/** 서버가 코치에게 시키는 '다음 행동' 문장 꼴을 앱의 버튼이 그대로 읽는가(12/28) — 한쪽만 바뀌면 버튼이 조용히 사라진다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachMoveCtx } from '../coachEx';
import { ALL_EX } from '../../data/exercises';
import type { Plan } from '../../types';

const id = (n: string) => { const e = ALL_EX.find((x) => x.n === n); assert.ok(e, `없는 종목: ${n}`); return e.id; };
const day = (name: string, ...ex: string[]) => ({ id: name, name, focus: '', ids: ex.map(id) });
const PLAN = { planSrc: 'AI', days: [
  day('A 상체', '벤치프레스', '시티드 케이블로우', '랫풀다운'),
  day('B 하체', '바벨 스쿼트', '레그프레스', '레그컬'),
  day('C 상체', '오버헤드 프레스', '시티드 케이블로우'),
  day('D 하체', '데드리프트', '레그프레스'),
] } as unknown as Plan;
const ctx = (today: number): CoachMoveCtx => ({ plan: PLAN, today, now: null, place: 'gym', pain: [], show: (s) => s });

test('시킨 꼴 그대로 오면 그 날의 그 종목에 버튼이 붙는다', () => {
  for (const today of [0, 1, 2, 3]) {
    assert.deepEqual(coachMove('다음 B 하체 날 레그프레스 대신 고블릿 스쿼트', ctx(today)),
      { kind: 'swap', where: 'plan', day: 1, out: id('레그프레스'), in: id('고블릿 스쿼트') }, `오늘 ${today}`);
    assert.deepEqual(coachMove('다음 A 상체 날 시티드 케이블로우 대신 덤벨로우 3세트 × 8~12회', ctx(today)),
      { kind: 'swap', where: 'plan', day: 0, out: id('시티드 케이블로우'), in: id('덤벨로우') }, `오늘 ${today}`);
    const add = coachMove('다음 B 하체 날에 런지 3세트 × 8~12회 추가', ctx(today));
    assert.ok(add && add.kind === 'add' && add.day === 1 && add.ins.length === 1, `오늘 ${today}: ${JSON.stringify(add)}`);
  }
});

test('서버 지시문에 적힌 보기 문장도 모두 읽힌다', () => {
  const src = readFileSync('functions/src/coach/prompt.ts', 'utf8');
  const rule = src.split('\n').find((l) => l.includes('next 는') && l.includes('꼴로 쓴다'));
  if (!rule) return; // 이 꼴을 시키기 전의 서버 코드
  const says = [...rule.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(says.length >= 2, rule);
  for (const s of says) assert.ok(coachMove(s, ctx(0)), `버튼이 안 붙는 문장: ${s}`);
});
