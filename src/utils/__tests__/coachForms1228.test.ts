/** 서버가 코치에게 시키는 '다음 행동' 문장 꼴을 앱의 버튼이 그대로 읽는가(12/28) — 한쪽만 바뀌면 버튼이 조용히 사라진다 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachMove, type CoachMoveCtx } from '../coachEx';
import { ALL_EX } from '../../data/exercises';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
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

/** 새 서버의 지시문을 그대로 주고 받아 본 답에서 — 뜻은 맞는데 버튼이 없던 꼴(12/28) */
test('AI 가 조금 다르게 적은 답도 읽는다 — 오늘 할 날의 종목 · 갈래만 적은 날 이름 · 오늘 탭 안내', () => {
  const ids = (n: string) => { const e = ALL_EX.find((x) => x.n === n); assert.ok(e, n); return e.id; };
  const d = (name: string, ...ex: string[]) => ({ id: name, name, focus: '', ids: ex.map(ids) });
  const plan = { planSrc: 'AI', days: [d('상체', '스미스머신 벤치프레스', '바벨로우', '풀업'), d('하체', '바벨 스쿼트', '레그익스텐션', '레그컬'), d('상체 B', '덤벨 벤치프레스', '시티드 케이블로우'), d('하체 B', '레그프레스', '불가리안 스플릿 스쿼트')] } as unknown as Plan;
  const by: Record<string, (x: string) => string> = { ko: (x) => x, en: (x) => (EN as Record<string, string>)[x] ?? x, ja: (x) => (JA as Record<string, string>)[x] ?? x, zh: (x) => (ZH as Record<string, string>)[x] ?? x };
  const go = (lang: string, next: string, o: Partial<CoachMoveCtx> = {}) => coachMove(next.replace(/\{([^}]+)\}/g, (_, k) => by[lang](k)), { plan, today: 0, now: null, place: 'gym', pain: [], topic: null, show: by[lang], ...o });
  const swap = (day: number, out: string, into: string) => ({ kind: 'swap', where: 'plan', day, out: ids(out), in: ids(into) });
  // 오늘 할 날의 종목을 '오늘 상체 …' 로 적은 것 — 회원의 말이 오늘 이야기인지는 질문에서 가린다(coachTopic)
  assert.deepEqual(go('ko', '오늘 상체 풀업 자리에 랫풀다운 3세트 × 8~12회'), swap(0, '풀업', '랫풀다운'));
  assert.deepEqual(go('en', "Today's upper body day: swap {바벨로우} for {덤벨로우}, 3 sets × 8–12 reps"), swap(0, '바벨로우', '덤벨로우'));
  assert.deepEqual(go('ja', '今日の上半身の日、{풀업}を{랫풀다운}に替えて3セット × 8〜12回'), swap(0, '풀업', '랫풀다운'));
  assert.deepEqual(go('zh', '今天上半身的{풀업}换成{랫풀다운}，3组 × 8~12次'), swap(0, '풀업', '랫풀다운'));
  // 오늘 할 날이 아닌 이름 · 날 이름이 없는 '오늘' 은 그대로 글만
  assert.equal(go('ko', '오늘 하체 바벨 스쿼트 자리에 고블릿 스쿼트 3세트'), null);
  assert.equal(go('ko', '오늘 풀업 자리에 랫풀다운 3세트'), null);
  assert.equal(go('en', 'Today, swap {바벨로우} for {덤벨로우}, 3 sets'), null);
  // 운동 중이면 지금 운동만 바꾼다. 그 운동이 끝난 뒤에는 버튼이 없다
  assert.deepEqual(go('ko', '오늘 상체 풀업 자리에 랫풀다운 3세트', { now: plan.days[0].ids, during: true }), { ...swap(0, '풀업', '랫풀다운'), where: 'now' });
  assert.equal(go('ko', '오늘 상체 풀업 자리에 랫풀다운 3세트', { during: true }), null);
  // 넣기는 '오늘' 이면 조금 더 하라는 말이다
  assert.equal(go('ko', '오늘 상체에 랫풀다운 3세트 추가'), null);
  // 날 이름을 갈래와 글자로만 적은 것 — 그 글자가 든 날만
  assert.deepEqual(go('ja', '次の脚B日、{불가리안 스플릿 스쿼트}を{런지}に替えて3セット × 8〜12回'), swap(3, '불가리안 스플릿 스쿼트', '런지'));
  assert.deepEqual(go('zh', '下次上半身B日加{페이스풀}，3组 × 12~15次'), { kind: 'add', where: 'plan', day: 2, ins: [ids('페이스풀')] });
  assert.deepEqual(go('zh', '下次腿部日：{레그익스텐션}换成{핵스쿼트}，3组 × 8~12次'), swap(1, '레그익스텐션', '핵스쿼트'));
  assert.equal(go('zh', '下次上半身C日加{페이스풀}，3组'), null);
  // 앞 종목 뒤에
  assert.deepEqual(go('zh', '下次下半身日，{레그컬}后加{시티드 힙 어브덕션 머신} 3组×12〜15次'), { kind: 'add', where: 'plan', day: 1, ins: [ids('시티드 힙 어브덕션 머신')] });
  // 오늘 탭의 '다른 날 하기' 로 안내한 것
  for (const [lang, next] of [['ko', "오늘 탭의 '다른 날 하기' 에서 하체 고르기"], ['ja', '今日タブで「{다른 날 하기}」から下半身の日を選ぶ'], ['zh', '在今天页选择“{다른 날 하기}”，换成{하체}日'], ['en', "In the Today tab, tap '{다른 날 하기}' and choose Legs"]] as const) assert.deepEqual(go(lang, next), { kind: 'day', day: 1 }, next);
});

test('운동 중에 AI 가 이름을 줄여 적거나 끝에 한마디 붙인 답도 읽는다', () => {
  const ids = (n: string) => { const e = ALL_EX.find((x) => x.n === n); assert.ok(e, n); return e.id; };
  const d = (name: string, ...ex: string[]) => ({ id: name, name, focus: '', ids: ex.map(ids) });
  const plan = { planSrc: 'AI', days: [d('상체', '스미스머신 벤치프레스', '바벨로우', '풀업'), d('하체', '바벨 스쿼트', '케이블 크런치'), d('상체 B', '인클라인 덤벨 프레스', '시티드 케이블로우'), d('가슴', '벤치프레스', '푸시업')] } as unknown as Plan;
  const by: Record<string, (x: string) => string> = { ko: (x) => x, en: (x) => (EN as Record<string, string>)[x] ?? x, ja: (x) => (JA as Record<string, string>)[x] ?? x };
  const go = (lang: string, next: string, today: number, run = true, o: Partial<CoachMoveCtx> = {}) => coachMove(next, { plan, today, now: run ? plan.days[today].ids : null, during: run, place: 'gym', pain: [], topic: null, show: by[lang], ...o });
  const now = (day: number, out: string, into: string) => ({ kind: 'swap', where: 'now', day, out: ids(out), in: ids(into) });
  const bench = now(0, '스미스머신 벤치프레스', '체스트프레스 머신');
  assert.deepEqual(go('ko', '스미스머신 벤치 대신 체스트프레스 머신 3세트 × 8~12회', 0), bench);
  assert.deepEqual(go('en', 'Chest press machine instead of Smith bench, 3 sets of 8–12', 0), bench);
  assert.deepEqual(go('en', 'Use the chest press machine for 3 sets of 8–12 instead of Smith bench', 0), bench);
  // '벤치프레스' 라고만 적었고 그날 벤치프레스가 하나뿐이면 그것이다
  assert.deepEqual(go('ja', 'ベンチプレスの代わりにチェストプレスマシンで3セット × 8〜12回', 0), bench);
  assert.equal(go('ko', '벤치프레스 대신 덤벨 벤치프레스 3세트', 1), null);
  // 루틴에 그 이름 그대로인 종목이 있으면 그날이 먼저다. 넣을 것과 뺄 것이 같아지면 버튼이 없다
  assert.deepEqual(go('ko', '벤치프레스 대신 덤벨 벤치프레스 3세트', 0, false), { kind: 'swap', where: 'plan', day: 3, out: ids('벤치프레스'), in: ids('덤벨 벤치프레스') });
  assert.equal(go('ko', '벤치프레스 대신 스미스머신 벤치프레스 3세트', 0), null);
  // 끝에 붙인 '(한쪽씩)' — 다른 말이면 그대로 글만
  assert.deepEqual(go('ko', '오늘 바벨로우 대신 덤벨로우 3세트 × 8~12회 (한쪽씩)', 0), now(0, '바벨로우', '덤벨로우'));
  assert.equal(go('ko', '오늘 바벨로우 대신 덤벨로우 3세트 × 8~12회 (아프면 쉬기)', 0), null);
  // '추가' 라는 말이 없어도 앞 종목과 세트를 적었으면 넣으라는 말이다
  assert.deepEqual(go('ko', '케이블 크런치 뒤에 시티드 힙 어브덕션 머신 3세트 × 10~15회', 1), { kind: 'add', where: 'now', day: 1, ins: [ids('시티드 힙 어브덕션 머신')], sets: 3 });
  assert.equal(go('ko', '케이블 크런치 뒤에 시티드 힙 어브덕션 머신', 1), null);
});
