import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allQuotes, type QuoteAt } from '../../data/quotes';
import { notAtHome, pickQuote, quoteShow } from '../quotePick';
import { comebackLines, newMemo, parseMemo, settleMemo, type QuoteMemo } from '../comebackLines';
import { NUDGE_DAYS, lockScreenLines, nudgePlan, nudgeTimes } from '../nudge';
import { useLangStore, type Lang } from '../../i18n';
import { caresFor, careKind } from '../../../functions/src/coach/care';
import { dropLine, hasLine, lineAt, lineBlock, lineFor, LINE_STOP, stopsLine, topicFits, withLine } from '../../../functions/src/coach/line';
import { plain } from '../../../functions/src/coach/plain';
import { finishCoach, type CoachOut } from '../../../functions/src/coach/answer';
import { buildTurn } from '../../../functions/src/coach/prompt';
import { route, routeTurn } from '../../../functions/src/coach/intent';
import type { SignalResult } from '../../../functions/src/coach/signals';

/**
 * 한마디(12/26 대표: "ai 코치가 조금 명언 같은말들 하면 좋을 것 같아 … 이걸 트래커 접속 안하시 뜨는 알림에도 … 최소 1000개").
 * 문장은 src/data/quotes.ts, 고르는 규칙은 src/utils/quotePick.ts, 알림은 src/utils/comebackLines.ts, 코치는 functions/src/coach/line.ts.
 */
const Q = allQuotes();
const of = (at: QuoteAt, lv: 'mild' | 'hot') => Q.filter((q) => q.at === at && q.lv === lv);
/** '합니다 · 입니다 · 습니다' — ㅂ 받침 + 니다. '아니다 · 다니다' 는 평서체라 아니다 */
const polite = (t: string) => [...t.matchAll(/([가-힣])니다/g)].some((m) => (m[1].charCodeAt(0) - 0xac00) % 28 === 17);
const byShow = new Map(Q.map((q) => [quoteShow(q), q]));

/** 상황마다 최소 개수(순한맛, 매운맛) — 검수를 마치고 남은 수의 9할. 몇 줄 빼는 것은 되고, 묶음이 눈에 띄게 줄면 걸린다 */
const LEAST: Record<QuoteAt, [number, number]> = {
  gap3: [66, 63], gap7: [27, 30], gap14: [18, 17], morning: [21, 15], evening: [20, 9], skip: [50, 27], tired: [35, 0], busy: [28, 9],
  bored: [23, 0], doubt: [29, 8], stress: [22, 0], compare: [26, 0], plateau: [36, 0], diet: [32, 0], quit: [27, 6], broken: [26, 0],
  streak: [25, 0], first: [26, 0], after: [27, 0], near: [21, 0], back: [27, 0], hurt: [30, 0], weather: [25, 0], legs: [15, 3],
  cardio: [11, 4], crowd: [15, 0], home: [11, 0], trip: [11, 0], drink: [9, 0], resolve: [8, 5], monday: [5, 4], weekend: [5, 4],
  sick: [9, 0], sore: [8, 0], wash: [7, 0], far: [5, 0], alone: [6, 0], exam: [5, 0], kids: [7, 0], shift: [5, 0],
  full: [4, 0], screen: [6, 0], lost: [6, 0], cut: [7, 0],
};

test('한마디: 1,000개가 넘고 상황마다 넉넉하다', () => {
  assert.ok(Q.length >= 1000, `${Q.length}개`);
  for (const [at, [mild, hot]] of Object.entries(LEAST) as [QuoteAt, [number, number]][]) {
    assert.ok(of(at, 'mild').length >= mild, `${at} 순한맛 ${of(at, 'mild').length} < ${mild}`);
    assert.ok(of(at, 'hot').length >= hot, `${at} 매운맛 ${of(at, 'hot').length} < ${hot}`);
  }
});

test('한마디: id 도 글도 겹치지 않는다', () => {
  assert.equal(new Set(Q.map((q) => q.id)).size, Q.length);
  const seen = new Map<string, string>();
  for (const q of Q) {
    const k = q.text.replace(/[^가-힣0-9]/g, '');
    assert.ok(!seen.has(k), `${q.id} = ${seen.get(k)}: ${q.text}`);
    seen.set(k, q.id);
  }
});

test('한마디: 40자 안, 담백한 평서체 — 느낌표 · 줄표 · 영어 · 부르는 말이 없다', () => {
  for (const q of Q) {
    const at = `${q.id} ${q.text}`;
    assert.ok(q.text.length <= 40, `${q.text.length}자 ${at}`);
    assert.ok(/[가-힣]\.$/.test(q.text), `끝 모양 ${at}`);
    assert.ok(!/[A-Za-z!！?？…~—–―“”"'‘’]/.test(q.text), at);
    assert.ok(!/  | $|^ /.test(q.text), `빈칸 ${at}`);
    assert.ok(!/회원님|당신|그대(?!로)|여러분/.test(q.text), at);
    // 해요체 · 합니다체가 섞이지 않는다. 실존 인물이 임금에게 올린 글처럼 원래 높임말인 인용만 그대로 둔다
    assert.ok(!/요\./.test(q.text) && (q.who || !polite(q.text)), `말투 ${at}`);
  }
});

test('한마디: 해로운 말 · 확인 못 한 숫자가 없다', () => {
  const BAD = /분석|스캔|근손실|kcal|칼로리|%|퍼센트|기적|운명|영혼|전사|불꽃|돼지|뚱뚱|살찐|못생|루저|패배자|한심|게으름뱅이|단식|굶어라|굶으면 빠|참고 (해|하면|들)|아파도 (해|들|하)|쉬면 (진|지는|끝|도태)|디톡스|부작용|무조건|100일이면|\d+일이면|\d+주면/;
  for (const q of Q) assert.ok(!BAD.test(q.text), `${q.id} ${q.text}`);
  // 아픈 사람에게는 밀어붙이지 않는다 — 한 세트라도 하라 · 나가라 · 버티라가 없다
  for (const q of of('hurt', 'mild')) assert.ok(!/한 세트|버티|버텨|나가자|들자|이겨|해내|핑계/.test(q.text), `${q.id} ${q.text}`);
  // 몸이 안 좋은 날 · 근육통도 마찬가지다. 감기나 배탈인 사람에게는 운동 이름도 꺼내지 않는다
  for (const q of [...of('sick', 'mild'), ...of('sore', 'mild')]) assert.ok(!/한 세트|한 종목|버티|버텨|나가자|들자|이겨 내|해내|핑계|참자/.test(q.text), `${q.id} ${q.text}`);
  for (const q of of('sick', 'mild')) assert.ok(!/스쿼트|푸시업|플랭크|런지|덤벨|바벨|걷자|뛰자|해 보자|시작하자|움직이자|일어나자/.test(q.text), `${q.id} ${q.text}`);
  // 피곤한 사람에게도 더 하라고 하지 않는다
  for (const q of of('tired', 'mild')) assert.ok(!/핑계(?!가 아니)|이겨 내|버텨|한계/.test(q.text), `${q.id} ${q.text}`);
  // 식단이 무너진 날 — 굶거나 운동으로 갚으라는 말이 없다
  for (const q of [...of('diet', 'mild'), ...of('cut', 'mild')]) assert.ok(!/태우|태워|빼야|참아|거르면 된|줄이면 된/.test(q.text), `${q.id} ${q.text}`);
  // 아픈 사람 · 지친 사람 · 식단 이야기에는 매운맛이 아예 없다
  for (const at of ['hurt', 'sick', 'sore', 'tired', 'diet', 'cut', 'stress', 'compare', 'plateau', 'kids'] as const) assert.equal(of(at, 'hot').length, 0, at);
});

test('한마디: 실존 인물의 이름은 늘 문장 뒤에, 살아 있는 유명인 · 상표가 없다', () => {
  const who = Q.filter((q) => q.who);
  assert.ok(who.length >= 30, `${who.length}`);
  for (const q of who) {
    assert.ok(quoteShow(q).startsWith('“') && quoteShow(q).endsWith(`” ${q.who}`), q.id);
    assert.ok(!q.text.includes(q.who!), q.id);
    assert.ok(q.who!.length <= 14, q.id);
  }
  for (const q of Q) assert.ok(!/슈왈제네거|조던|코비|호날두|메시|손흥민|김연아|타이슨|무하마드|나이키/.test(`${q.text} ${q.who ?? ''}`), q.id);
});

// ─── 고르기 ───
test('고르기: 묶음이 다 돌기 전에는 같은 문장이 다시 안 나오고, 다 돌면 처음부터 돈다', () => {
  const n = of('skip', 'mild').length;
  let seen: string[] = [];
  const got: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = pickQuote({ at: ['skip'], lv: 'mild', seed: 'a', seen })!;
    got.push(r.q.id); seen = r.seen;
  }
  assert.equal(new Set(got).size, n, '한 바퀴에 겹침이 없다');
  const again = pickQuote({ at: ['skip'], lv: 'mild', seed: 'a', seen })!;
  assert.ok(!got.slice(-5).includes(again.q.id), '방금 본 다섯 개는 바로 다시 나오지 않는다');
  assert.ok(again.seen.length <= 6);
  // 다른 묶음에서 본 것은 잊지 않는다
  const kept = pickQuote({ at: ['skip'], lv: 'mild', seed: 'a', seen: ['다른묶음', ...seen] })!;
  assert.ok(kept.seen.includes('다른묶음'));
});

test('고르기: 사람마다 차례가 다르고, 같은 사람은 늘 같다', () => {
  const first = (seed: string) => pickQuote({ at: ['skip'], lv: 'mild', seed, seen: [] })!.q.id;
  assert.equal(first('u1'), first('u1'));
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => first(`user${i}`))).size >= 15);
});

test('고르기: 집에서 운동하는 사람에게는 헬스장이나 집을 나서는 이야기를 고르지 않는다', () => {
  let seen: string[] = [];
  for (let i = 0; i < 80; i++) {
    const r = pickQuote({ at: ['gap3', 'evening', 'morning'], lv: 'hot', seed: 'home', seen, home: true })!;
    assert.ok(!notAtHome(r.q.text), r.q.text);
    seen = r.seen;
  }
  for (const s of ['벤치는 아직 그 자리다.', '물 마시고, 신발 신고, 나가면 된다.', '레그프레스는 누워서 한다.', '마트 가듯 들렀다 오면 된다.', '나온 사람만 있다.', '빈 봉부터 들자.', '봉이 비었다.']) assert.ok(notAtHome(s), s);
  for (const s of ['덤벨은 집에도 있다.', '이 마음도 지나가는 중이다.', '어제는 지나갔다.', '문틀 철봉에 매달리자.']) assert.ok(!notAtHome(s), s);
  // 빼고 남은 것도 상황마다 넉넉하다
  for (const at of ['gap3', 'gap7', 'gap14', 'morning', 'evening', 'skip'] as const) for (const lv of ['mild', 'hot'] as const) {
    const left = of(at, lv).filter((q) => !notAtHome(q.text)).length;
    assert.ok(left >= LEAST[at][lv === 'mild' ? 0 : 1] * 0.6, `${at} ${lv} ${left}`);
  }
});

// ─── 결석 알림 ───
const LAST = new Date(2026, 10, 27, 21, 30, 0);
const START = new Date(2026, 10, 27, 22, 0, 0).getTime();
const plan1 = (o: { level: 'mild' | 'hot'; hour?: number; dayName?: string; hurt?: boolean; home?: boolean; memo?: QuoteMemo; now?: number; last?: Date }) => {
  const now = o.now ?? START;
  return comebackLines({
    plan: nudgePlan(o.hurt ? 'mild' : o.level, o.dayName), level: o.level, times: nudgeTimes((o.last ?? LAST).toISOString(), o.hour ?? 18, now),
    dayName: o.dayName, hurt: !!o.hurt, home: !!o.home, memo: o.memo ?? { seed: 's1', seen: [], next: [] }, now,
  });
};
const quoteIn = (body: string) => byShow.get(body.split('\n').at(-1)!);

test('결석 알림: 횟수와 제목은 그대로, 본문은 상황에 맞는 한마디 — 잠금화면 석 줄 안', () => {
  for (const level of ['mild', 'hot'] as const) for (const hour of [7, 12, 18, 20]) for (const dayName of [undefined, '레그데이', '하체 · 코어 A', '아주 길게 지은 나만의 하체 루틴 이름']) {
    for (let s = 0; s < 12; s++) {
      const { plan } = plan1({ level, hour, dayName, memo: { seed: `x${s}`, seen: [], next: [] } });
      assert.deepEqual(plan.map((p) => p.days), [...NUDGE_DAYS]);
      assert.deepEqual(plan.map((p) => p.title), nudgePlan(level).map((p) => p.title));
      for (const p of plan) {
        const q = quoteIn(p.body);
        assert.ok(q, `모음에 없는 글: ${p.body}`);
        assert.equal(q.lv, level);
        const wd = nudgeTimes(LAST.toISOString(), hour, START).find((t) => t.days === p.days)!.at.getDay();
        const day = wd === 1 ? ['monday'] : wd === 0 || wd === 6 ? ['weekend'] : [];
        const gap = p.days >= 14 ? ['gap14'] : [p.days >= 7 ? 'gap7' : 'gap3', ...(hour < 11 ? ['morning'] : hour >= 17 ? ['evening'] : []), ...day];
        assert.ok(gap.includes(q.at), `${p.days}일째 ${hour}시 ${wd}요일에 ${q.at}`);
        assert.ok(lockScreenLines(p.body) <= 3, `${lockScreenLines(p.body)}줄: ${p.body}`);
        assert.ok((p.body.match(/오늘/g) ?? []).length <= 2 && !/오늘[^\n]*\n[^\n]*오늘/.test(p.body), p.body);
      }
    }
  }
});

test('결석 알림: 첫 알림에는 오늘 차례를, 마지막 알림에는 마지막이라는 말을 앞에 둔다', () => {
  const m = plan1({ level: 'mild', dayName: '홈 레그' }).plan;
  assert.ok(m[0].body.startsWith('오늘 차례는 홈 레그예요.\n“'), m[0].body);
  assert.ok(m[5].body.startsWith('오늘이 마지막 알림이에요.\n“'), m[5].body);
  for (const p of m.slice(1, 5)) assert.ok(p.body.startsWith('“'), p.body);
  const h = plan1({ level: 'hot', dayName: '등' }).plan;
  assert.ok(h[0].body.startsWith('오늘 차례는 등입니다.\n“'), h[0].body);
  assert.ok(h[5].body.startsWith('더는 부르지 않겠습니다.\n“'), h[5].body);
  assert.ok(plan1({ level: 'mild' }).plan[0].body.startsWith('“'), '운동 이름을 모르면 한마디만');
});

test('결석 알림: 아픈 곳을 켜 둔 사람에게는 매운맛을 골랐어도 쉬어도 된다는 말만', () => {
  for (let s = 0; s < 20; s++) {
    const { plan } = plan1({ level: 'hot', hurt: true, memo: { seed: `h${s}`, seen: [], next: [] } });
    for (const p of plan) {
      assert.equal(quoteIn(p.body)?.at, 'hurt', p.body);
      assert.ok(!/차례|부르지 않겠습니다/.test(p.body), p.body);
    }
  }
});

test('결석 알림: 앱을 열 때마다 다시 예약해도 문장을 헛쓰지 않는다 — 울린 것만 본 것으로', () => {
  let memo: QuoteMemo = { seed: 'k', seen: [], next: [] };
  const first = plan1({ level: 'mild', memo });
  memo = first.memo;
  assert.equal(memo.next.length, 6);
  assert.equal(memo.seen.length, 0);
  // 아직 하나도 안 울렸을 때 다시 예약 → 같은 말 그대로
  const again = plan1({ level: 'mild', memo, now: START + 3_600_000 });
  assert.deepEqual(again.plan.map((p) => p.body), first.plan.map((p) => p.body));
  assert.equal(again.memo.seen.length, 0);
  // 3 · 4일째가 울린 뒤 다시 예약 → 두 개만 본 것이 되고, 남은 넷에 그 둘은 없다
  const day5 = new Date(2026, 11, 2, 9, 0, 0).getTime();
  const later = plan1({ level: 'mild', memo: again.memo, now: day5 });
  assert.equal(later.memo.seen.length, 2);
  assert.deepEqual(later.plan.map((p) => p.days), [5, 7, 10, 14]);
  const rang = new Set(first.plan.slice(0, 2).map((p) => p.body));
  assert.ok(later.plan.every((p) => !rang.has(p.body)));
});

test('결석 알림: 여러 번 쉬었다 와도 다 돌기 전에는 같은 말을 받지 않는다', () => {
  let memo: QuoteMemo = { seed: 'loop', seen: [], next: [] };
  const got: string[] = [];
  let last = new Date(2026, 0, 5, 19, 0, 0);
  // 스무 날씩 쉬기를 여덟 번 — 알림 48개
  for (let i = 0; i < 8; i++) {
    const r = plan1({ level: 'hot', memo, last, now: last.getTime() + 60_000 });
    got.push(...r.plan.map((p) => quoteIn(p.body)!.id));
    memo = r.memo;
    last = new Date(last.getTime() + 20 * 86_400_000);
  }
  assert.equal(got.length, 48);
  assert.equal(new Set(got).size, 48);
});

test('기억: 저장된 글이 깨졌거나 없으면 새로 시작한다', () => {
  for (const raw of [null, undefined, '', '{', '[]', '{"seen":[1]}', 'null']) {
    const m = parseMemo(raw);
    assert.ok(m.seed.length >= 1 && !m.seen.length && !m.next.length, String(raw));
  }
  const ok = parseMemo(JSON.stringify({ seed: 'a', seen: ['x', 3], next: [{ id: 'y', at: 5 }, { id: 1 }] }));
  assert.deepEqual(ok, { seed: 'a', seen: ['x'], next: [{ id: 'y', at: 5 }] });
  assert.deepEqual(settleMemo(ok, 10), { seed: 'a', seen: ['x', 'y'], next: [] });
  assert.deepEqual(settleMemo(ok, 1), { seed: 'a', seen: ['x'], next: [] });
  assert.notEqual(newMemo().seed, '');
});

test('다른 언어: 결석 알림은 지금까지의 글 그대로 — 한국어 문장이 새지 않는다', () => {
  const src = readFileSync('src/services/reminders.ts', 'utf8');
  // 한마디는 한국어일 때만 고른다(예약 · 미리 보기 두 곳)
  assert.equal((src.match(/comebackLines\(\{/g) ?? []).length, 2);
  assert.match(src, /if \(getLang\(\) === 'ko'\) \{\s+const said = comebackLines\(/);
  assert.match(src, /if \(lv === 'off' \|\| getLang\(\) !== 'ko'\) return plan;/);
  const before = useLangStore.getState().lang;
  try {
    for (const lang of ['en', 'ja', 'zh'] as Lang[]) {
      useLangStore.setState({ lang });
      for (const level of ['mild', 'hot'] as const) for (const p of nudgePlan(level, '레그데이')) assert.ok(!/[가-힣]/.test(`${p.title} ${p.body}`), `${lang}: ${p.title} ${p.body}`);
    }
  } finally {
    useLangStore.setState({ lang: before });
  }
});

// ─── 코치 ───
const sig = (o: Partial<SignalResult> & { rest?: number } = {}): SignalResult => ({
  phase: 'cut', signals: [], todayDone: false, progress: null, status: o.rest ? [{ g: 'week', t: `마지막 운동: ${o.rest}일 전` }] : [], ...o,
} as SignalResult);
const at = (question: string, o: { hurt?: boolean; sig?: SignalResult; nearGoal?: boolean; streak?: boolean } = {}) =>
  lineAt({ question, hurt: !!o.hurt, sig: o.sig ?? sig(), nearGoal: !!o.nearGoal, streak: !!o.streak });

test('코치: 회원이 한 말에 맞는 상황을 고른다', () => {
  const rows: [string, QuoteAt][] = [
    ['오늘 운동 하기 싫어요', 'skip'], ['운동이 너무 귀찮아요', 'skip'], ['의욕이 하나도 없어요', 'skip'],
    ['너무 피곤해서 하기 싫어요', 'tired'], ['퇴근하고 지쳐서 못 하겠어요', 'tired'], ['잠을 못 자서 힘들어요', 'tired'],
    ['바빠서 운동할 시간이 없어요', 'busy'], ['야근이 많아서 의욕이 없어요', 'busy'],
    ['맨날 똑같아서 지겨워요', 'bored'], ['운동이 재미없어요', 'bored'], ['요새 운동이 숙제처럼 느껴져요', 'bored'],
    ['저는 자신이 없어요', 'doubt'], ['소질이 없는 것 같아 포기하고 싶어요', 'quit'], ['할 수 있을까 싶고 하기 싫어요', 'doubt'],
    ['회사에서 스트레스 받아서 하기 싫어요', 'stress'], ['집안일 때문에 머리가 너무 복잡해요', 'stress'],
    ['친구는 벌써 5kg 뺐다는데 저는 왜 이럴까요', 'compare'], ['살이 안 빠져서 의욕이 없어요', 'plateau'],
    ['어제 치킨 먹어 버려서 포기하고 싶어요', 'diet'], ['어제 많이 먹어서 다 포기하고 싶어요', 'diet'], ['식단이 무너져서 의욕이 없어요', 'diet'], ['그만두고 싶어요', 'quit'],
    ['연속 기록이 끊겨서 하기 싫어졌어요', 'broken'], ['석 달 만에 다시 시작하려니 힘들어요', 'back'], ['비 와서 나가기 싫어요', 'weather'],
    ['추워서 헬스장 가기 싫어요', 'weather'], ['아침에 운동 가기 싫어요', 'morning'], ['저녁만 되면 하기 싫어요', 'evening'],
    ['두 달 쉬었더니 하기 싫어요', 'back'], ['운동 처음 하는데 너무 힘들어요', 'first'], ['저만 못하는 것 같아 힘들어요', 'compare'],
    ['작심삼일이에요 하기 싫어요', 'resolve'], ['새해 다짐이 벌써 귀찮아졌어요', 'resolve'], ['하체 하기 싫어요', 'legs'], ['스쿼트 진짜 하기 싫다', 'legs'],
    ['유산소 하기 싫어요', 'cardio'], ['뛰는 게 너무 싫어요', 'cardio'], ['헬스장에 사람이 너무 많아서 가기 싫어요', 'crowd'], ['다른 사람 시선이 신경 쓰여서 가기 싫어요', 'crowd'],
    ['집에서 하니까 하기 싫어요', 'home'], ['홈트는 자꾸 귀찮아요', 'home'], ['출장 와서 운동하기 싫어요', 'trip'], ['명절이라 귀찮아요', 'trip'], ['여행 중이라 시간이 없어요', 'trip'],
    ['어제 술 마셔서 하기 싫어요', 'drink'], ['숙취 때문에 너무 힘들어요', 'drink'], ['회식하고 와서 운동하기 싫어요', 'drink'],
    ['월요일이라 하기 싫어요', 'monday'], ['월요병이라 너무 귀찮아요', 'monday'], ['운동 슬럼프라 의욕이 없어요', 'plateau'], ['월요일 아침이라 귀찮아요', 'monday'], ['주말에는 하기 싫어요', 'weekend'], ['일요일이라 귀찮아요', 'weekend'],
    ['감기 걸려서 하기 싫어요', 'sick'], ['몸살 기운이 있어서 하기 싫어요', 'sick'], ['몸이 안 좋아서 하기 싫어요', 'sick'], ['머리가 아파서 하기 싫어요', 'sick'], ['배 아파서 운동 가기 싫어요', 'sick'], ['열이 나서 하기 싫어요', 'sick'],
    ['생리 중이라 하기 싫어요', 'sick'], ['생리통 때문에 하기 싫어요', 'sick'], ['병원 다녀와서 하기 싫어요', 'sick'], ['감기로 며칠 못 했더니 하기 싫어요', 'sick'], ['다쳐서 의욕이 없어요', 'hurt'],
    ['근육통 때문에 하기 싫어요', 'sore'], ['알배겨서 하기 싫어요', 'sore'], ['컨디션이 안 좋아서 하기 싫어요', 'tired'], ['몸이 무거워서 하기 싫어요', 'tired'],
    ['씻기 귀찮아서 하기 싫어요', 'wash'], ['머리 감기 귀찮아서 가기 싫어요', 'wash'], ['옷 갈아입기 귀찮아요', 'wash'], ['짐 싸는 게 귀찮아요', 'wash'], ['땀나는 게 싫어요', 'wash'],
    ['헬스장이 멀어서 가기 싫어요', 'far'], ['가는 게 제일 귀찮아요', 'far'], ['혼자 하니까 하기 싫어요', 'alone'], ['같이 할 사람이 없어서 의욕이 없어요', 'alone'], ['운동 친구가 그만둬서 하기 싫어요', 'alone'],
    ['시험 기간이라 하기 싫어요', 'exam'], ['공부하느라 지쳤어요', 'exam'], ['아이 때문에 시간이 없어요', 'kids'], ['육아하느라 시간이 없어요', 'kids'], ['야간 근무라 하기 싫어요', 'shift'], ['교대 근무라 의욕이 없어요', 'shift'],
    ['밥 먹고 나니 하기 싫어요', 'full'], ['배불러서 하기 싫어요', 'full'], ['배고파서 하기 싫어요', 'cut'], ['다이어트가 너무 힘들어요', 'cut'], ['식단이 지겨워서 하기 싫어요', 'cut'],
    ['게임하고 싶어서 운동 하기 싫어요', 'screen'], ['유튜브 보느라 운동하기 싫어요', 'screen'], ['기구 쓸 줄 몰라서 가기 싫어요', 'lost'], ['뭘 해야 할지 몰라서 의욕이 없어요', 'lost'],
    // 비슷해 보이지만 다른 말
    ['병원에서 일해서 시간이 없어요', 'busy'], ['목표가 너무 멀어서 의욕이 없어요', 'skip'], ['야간에 운동하기 싫어요', 'skip'], ['다이어트 중인데 많이 먹어서 의욕이 없어요', 'diet'], ['다이어트 포기하고 싶어요', 'quit'], ['집에서 혼자 하니까 의욕이 없어요', 'home'],
    ['애초에 하기 싫어요', 'skip'], ['애매하게 피곤하고 귀찮아요', 'tired'], ['머리가 복잡해서 하기 싫어요', 'stress'], ['여행 짐 싸느라 귀찮아요', 'trip'], ['토요일이라 하기 싫어요', 'weekend'],
    ['휴가 다녀왔더니 하기 싫어요', 'back'], ['명절에 많이 먹어서 의욕이 없어요', 'diet'], ['스쿼트 무게가 안 늘어서 하기 싫어요', 'plateau'], ['러닝머신 지겨워요', 'bored'],
    ['비 와서 러닝하기 싫어요', 'weather'], ['집에서 나가기 싫어요', 'skip'], ['아무것도 하기 싫어요', 'stress'], ['그냥 다 귀찮아요', 'stress'], ['기분이 안 좋아서 하기 싫어요', 'stress'], ['일주일 쉬었더니 하기 싫어요', 'back'], ['운동 왜 하는지 모르겠고 하기 싫어요', 'skip'], ['기술이 부족해서 하기 싫어요', 'skip'], ['수술 받고 나서 의욕이 없어요', 'skip'], ['피곤해서 하체 하기 싫어요', 'tired'], ['회식이 많아서 의욕이 없어요', 'skip'], ['술 마시고 싶어서 운동 하기 싫어요', 'skip'],
    ['하나만 해도 힘들어요', 'tired'], ['준비 오래 걸려서 귀찮아요', 'skip'], ['겁나 힘들어요', 'tired'], ['처음엔 좋았는데 지금은 귀찮아요', 'skip'],
    ['3일 연속 야근이라 의욕이 없어요', 'busy'], ['한 달 동안 했는데 변화가 없어서 의욕이 없어요', 'plateau'], ['친구가 같이 가자는데 귀찮아요', 'skip'],
  ];
  for (const [q, want] of rows) assert.equal(at(q), want, q);
});

test('코치: 말에 상황이 없으면 기록으로 고르고, 오늘 이미 운동했으면 더 시키지 않는다', () => {
  assert.equal(at('하기 싫어요', { sig: sig({ rest: 20 }) }), 'back');
  assert.equal(at('하기 싫어요', { sig: sig({ rest: 6 }) }), 'skip');
  assert.equal(at('하기 싫어요', { nearGoal: true }), 'near');
  assert.equal(at('하기 싫어요', { streak: true }), 'streak');
  // 까닭 없이 힘들다고만 하면 쉬어도 된다는 말. 기록이 어떻든 떠밀지 않는다
  assert.equal(at('힘들어요', { nearGoal: true, streak: true, sig: sig({ rest: 20 }) }), 'tired');
  assert.equal(at('힘들어요', { sig: sig({ todayDone: true }) }), 'after');
  assert.equal(at('시간이 없어서 짜증나요', { sig: sig({ todayDone: true }) }), 'after');
  // 아픈 곳이 있으면 무슨 말을 했든 쉬어도 된다는 말
  for (const q of ['하기 싫어요', '시간이 없어요', '포기하고 싶어요', '쓴소리 좀 해주세요']) assert.equal(at(q, { hurt: true }), 'hurt', q);
});

const line = (question: string, o: Partial<Parameters<typeof lineFor>[0]> = {}) => lineFor({
  intent: 'motivation', question, lang: 'ko', hurt: false, careful: false, sig: sig(), nearGoal: false, streak: false, home: false, had: false, seen: [], seed: 'u', ...o,
});

test('코치: 의욕 질문 · 한국어에만, 조심할 이야기 · 우울하다는 말에는 붙이지 않는다', () => {
  assert.ok(line('하기 싫어요'));
  for (const intent of ['diet', 'workout', 'progress', 'app', 'general', 'injury', 'emergency'] as const) assert.equal(line('하기 싫어요', { intent }), null, intent);
  for (const lang of ['en', 'ja', 'zh'] as const) assert.equal(line('하기 싫어요', { lang }), null, lang);
  assert.equal(line('임신 중인데 의욕이 없어요', { careful: true }), null);
  for (const q of ['요즘 우울해서 아무것도 하기 싫어요', '무기력해요', '불안해서 운동도 싫어요', '자꾸 눈물이 나고 힘들어요', '외로워서 다 귀찮아요']) assert.equal(line(q), null, q);
  assert.ok(line('의외로 하기 싫네요'));
});

test('코치: 마음이 무거운 말에는 재치 있는 한 줄을 붙이지 않는다 — 바로 뒤에 하기 싫다고 해도', () => {
  const heavies = [
    '사는 게 너무 힘들어요', '사는 게 지쳤어요', '인생이 너무 힘들어요', '인생 포기하고 싶어요', '살아서 뭐 하나 싶고 다 싫어요', '제가 너무 싫어요', '제 자신이 싫어요', '제 몸이 너무 싫어요', '거울 보기 싫어요',
    '다 그만두고 싶어요', '다 끝내고 싶어요 다 싫어요', '다 포기하고 싶어요', '운동이고 뭐고 다 그만두고 싶어요', '요즘 매일 울어요 힘들어요', '마음이 너무 힘들어요', '너무 괴로워서 다 싫어요', '절망적이에요 의욕이 없어요', '번아웃이 와서 다 귀찮아요',
    '이별해서 의욕이 없어요', '헤어져서 아무것도 하기 싫어요', '가족이 돌아가셔서 의욕이 없어요', '할머니 장례식 다녀와서 힘들어요', '강아지가 무지개다리를 건너서 의욕이 없어요', '회사 잘려서 의욕이 없어요', '시험 떨어져서 다 싫어요',
    '수술 받고 나서 의욕이 없어요', '교통사고가 나서 하기 싫어요', '회사 그만두고 싶어서 다 귀찮아요', '퇴사하고 나서 의욕이 없어요', '학교 때려치우고 싶고 운동도 싫어요',
  ];
  for (const q of heavies) {
    assert.equal(line(q), null, q);
    assert.equal(line('그래서 운동도 하기 싫어요', { before: [q] }), null, `${q} 뒤에`);
  }
  // 비슷한 글자지만 무거운 말이 아닌 것에는 그대로 붙인다
  for (const q of ['겨울이라 하기 싫어요', '상당히 귀찮아요', '서울 출장 와서 하기 싫어요', '유산소 하기 싫어요', '힘들어 죽겠어요', '세상 귀찮아요', '인생 최대 몸무게라 의욕이 없어요', '아무것도 하기 싫어요', '그만두고 싶어요', '어제 많이 먹어서 다 포기하고 싶어요', '운동 다 그만두고 싶어요']) {
    assert.ok(line(q), q);
  }
  // 세 마디가 지나면 다시 붙인다
  assert.ok(line('하기 싫어요', { before: ['우울해요', '걷기는 했어요', '밥도 먹었어요', '오늘 뭐 하죠'] }));
});

/** 의도 분류까지 거쳐 실제로 붙는지 본다 */
const said = (question: string, before: string[] = [], o: Partial<Parameters<typeof lineFor>[0]> = {}) => {
  const r = routeTurn(question, before);
  if (careKind(question) || caresFor({ intent: r.intent, question, data: '', hasDiet: true }).length) return null;
  return line(question, { intent: r.intent, hurt: r.injury, before, ...o });
};

test('코치: 다 알아들은 가벼운 말일 때만 붙인다 — 모르는 사정이 섞이면 쉰다', () => {
  const hard = [
    // 상실 · 가족
    '강아지가 죽어서 하기 싫어요', '고양이가 떠나서 하기 싫어요', '유산하고 나서 하기 싫어요', '아이를 잃고 나서 의욕이 없어요', '할머니가 편찮으셔서 하기 싫어요', '아이가 아파서 하기 싫어요', '간병하느라 지쳤어요', '엄마가 치매라 지쳤어요', '아빠가 쓰러지셔서 하기 싫어요',
    // 사이 · 끊김
    '남자친구랑 연락이 끊겨서 하기 싫어요', '남자친구랑 싸워서 하기 싫어요', '여자친구가 바람피워서 하기 싫어요', '친구한테 손절당해서 하기 싫어요', '남편이 때려서 힘들어요', '집에서 맞아서 힘들어요',
    // 몸 · 여성 건강
    '다이어트하다 생리가 끊겼어요 힘들어요', '생리가 끊겨서 하기 싫어요', '난임 시술 중이라 하기 싫어요', '갱년기라 하기 싫어요', '십자인대가 끊어져서 하기 싫어요', '인대가 끊어졌어요 하기 싫어요', '먹고 토해서 지쳤어요', '안 먹고 운동해서 지쳤어요', '토했어요 운동하기 싫어요', '숨이 차서 유산소 하기 싫어요', '심장이 빨리 뛰어서 유산소 싫어요', '공황 때문에 헬스장 가기 싫어요',
    // 마음
    '버티기 힘들어요', '너무 힘들어서 아무것도 못 하겠어요', '모든 게 귀찮아요', '세상 살기 귀찮아요', '제가 쓸모없는 사람 같아서 하기 싫어요', '제가 뚱뚱해서 하기 싫어요', '돼지 같아서 하기 싫어요', '정신과 다니는데 의욕이 없어요', '약 먹는데도 의욕이 없어요', '사라지고 싶어요', '쉬고 싶어요 영원히',
    // 돈 · 일
    '권고사직 당해서 하기 싫어요', '면접 떨어져서 하기 싫어요', '취업이 안 돼서 하기 싫어요', '가게 접어야 해서 힘들어요', '가게 폐업해서 하기 싫어요', '빚 때문에 힘들어요', '사기당해서 하기 싫어요', '회사에서 괴롭힘당해서 하기 싫어요', '왕따당해서 하기 싫어요', '수능 망해서 하기 싫어요',
    // 그만두기 · 결제
    '구독 그만두고 싶어요', '이 앱 그만두고 싶어요', '결제 포기하고 싶어요', '환불 안 해 줘서 짜증나요', '앱이 자꾸 꺼져서 짜증나요', '회사 그만두고 싶어요', '학교 그만두고 싶어요', '치료 포기하고 싶어요', 'PT 그만두고 싶어요',
    // 헬스장에서 겪은 피해
    '헬스장에서 누가 몰래 찍는 것 같아서 가기 싫어요', '어떤 남자가 자꾸 쳐다보고 따라와서 가기 싫어요', '트레이너가 몸을 만져서 가기 싫어요', '헬스장에서 살쪘다고 놀림받아서 가기 싫어요', '성희롱당해서 헬스장 가기 싫어요',
    // 술 · 중독
    '술을 못 끊겠어요 의욕이 없어요', '매일 술 마셔서 하기 싫어요', '어제 술 먹고 필름 끊겨서 하기 싫어요', '술 마시고 토해서 하기 싫어요', '게임 중독이라 하기 싫어요', '게임을 못 끊겠어요 하기 싫어요',
    // 나이 · 장애
    '장애가 있어서 하기 싫어요', '휠체어 타는데 하기 싫어요', '나이가 많아서 자신이 없어요', '중학생인데 살 빼고 싶은데 하기 싫어요',
    // 시술 · 주사 뒤
    '사랑니 뽑아서 하기 싫어요', '라식하고 와서 하기 싫어요', '헌혈하고 와서 하기 싫어요', '백신 맞고 와서 하기 싫어요', '임플란트 해서 하기 싫어요', '내시경 하고 와서 하기 싫어요', '타투 받아서 하기 싫어요',
    // 몸의 위험 신호
    '근육통이 심하고 소변이 콜라색이에요 하기 싫어요', '더위 먹어서 하기 싫어요', '운동하다 기절해서 하기 싫어요', '눈앞이 하얘져서 하기 싫어요', '식은땀이 나서 하기 싫어요', '가슴이 답답해서 하기 싫어요', '손발이 저려서 하기 싫어요', '탈장이라 하기 싫어요', '하혈해서 하기 싫어요', '과로로 쓰러져서 하기 싫어요', '눈길에 넘어져서 하기 싫어요',
    // 지병 · 약
    '고혈압이라 하기 싫어요', '심장병이 있어서 하기 싫어요', '천식이라 유산소 하기 싫어요', '빈혈이라 하기 싫어요', '위고비 맞고 기운이 없어요', '다이어트약 먹고 잠이 안 와서 힘들어요', '수면제 먹고 자서 힘들어요', '스테로이드 끊고 의욕이 없어요',
    // 출산 · 여성 건강
    '아기 낳은 지 2주인데 하기 싫어요', '출산한 지 한 달인데 하기 싫어요', '수유 중이라 하기 싫어요', '낙태하고 나서 하기 싫어요', '임신 테스트기가 또 한 줄이라 의욕이 없어요', '요실금 때문에 하기 싫어요',
    // 집 · 폭력
    '아빠가 술 마시고 때려서 하기 싫어요', '남편이 술 마시고 안 들어와서 힘들어요', '비가 와서 집이 잠겼어요 하기 싫어요', '집에 불이 나서 하기 싫어요', '성폭행당한 뒤로 의욕이 없어요', '사진이 유포돼서 의욕이 없어요', '아이가 학교폭력을 당해서 의욕이 없어요', '엄마가 집을 나가서 의욕이 없어요',
    // 그리움 · 상실
    '오늘이 엄마 기일이라 하기 싫어요', '제사라서 하기 싫어요', '친구가 죽어서 하기 싫어요', '친구가 자살해서 힘들어요',
    // 우울의 신호
    '며칠째 씻지도 못하고 누워만 있어요 하기 싫어요', '씻는 것도 힘들어요 의욕이 없어요', '침대에서 일어나는 것도 힘들어요', '내일이 안 왔으면 좋겠어요 의욕이 없어요', '사는 낙이 없어요', '밥 먹는 것도 귀찮아요', '이유 없이 눈물 나요 하기 싫어요',
    // 일 · 돈
    '희망퇴직 당해서 의욕이 없어요', '정년퇴직하고 나서 의욕이 없어요', '경찰 조사 받느라 힘들어요', '파산해서 의욕이 없어요', '전세 사기 때문에 의욕이 없어요', '재수하게 돼서 의욕이 없어요',
    // 앱 · 한마디가 싫다
    '명언 그만 보내요 하기 싫어요', '이런 명언 듣기 싫어요', '알림 그만 보내세요 짜증나요', '코치 말투가 기분 나빠요 하기 싫어요', '한마디 하지 마세요 하기 싫어요', '앱 지울래요 의욕이 없어요',
    // 굶기
    '단식 3일째라 힘들어요', '간헐적 단식 중이라 하기 싫어요', '금식 중이라 하기 싫어요', '물만 마시고 버텨서 힘들어요',
  ];
  for (const q of hard) assert.equal(said(q), null, q);
  // 붙어도 되는 것 — 몸이 안 좋은 날에는 쉬라는 말만
  assert.equal(said('코로나 걸려서 하기 싫어요')!.at, 'sick');
  assert.equal(said('잠을 며칠째 못 자서 하기 싫어요')!.at, 'tired');
  // 처음 보는 낱말 하나면 충분히 쉰다
  assert.ok(plain('오늘 진짜 하기 싫네요 ㅠㅠ')); assert.ok(plain('헬스장가기싫어요'));
  for (const q of ['청첩장 받아서 하기 싫어요', '변호사 만나고 와서 하기 싫어요', '아이가 가출해서 하기 싫어요']) assert.ok(!plain(q), q);
});

test('코치: 앞에서 털어놓은 이야기를 기억한다 — 바로 뒤의 하기 싫다에 붙이지 않는다', () => {
  for (const q of ['임신 5개월이에요', '당뇨가 있어요', '이틀째 굶고 있어요', '몸살 났어요', '강아지가 죽었어요', '생리가 끊겼어요', '회사에서 잘렸어요', '먹고 토했어요', '너무 우울해요', '아버지가 항암 치료를 시작하셨어요', '법원에 다녀왔어요']) {
    assert.equal(said('하기 싫어요', [q]), null, q);
    assert.equal(said('하기 싫어요', [q, '네', '고마워요']), null, `${q} 세 마디 전`);
  }
  assert.equal(said('하기 싫어요', ['발목을 삐었어요', '네'])?.at ?? 'hurt', 'hurt');
  // 운동 · 식단 질문이나 인사 뒤에는 그대로 붙인다
  for (const q of ['벤치프레스 자세 알려 주세요', '닭가슴살 말고 뭐 먹어요?', '고마워요', '안녕하세요', '오늘 비가 와요']) assert.ok(said('하기 싫어요', [q]), q);
});

test('코치: 한마디를 그만 보내 달라고 하면 그 뒤로 붙이지 않고, 다시 달라고 하면 붙인다', () => {
  for (const q of ['명언 그만 보내요', '명언 좀 그만해 주세요', '명언 필요 없어요', '한마디 하지 마세요', '이런 명언 듣기 싫어요', '한마디 안 해도 돼요', '동기부여 되는 말 필요 없어요', '명언 오글거려요', '명언은 빼 주세요', '그만 명언']) {
    assert.ok(stopsLine(q), q);
    assert.equal(line(`${q} 하기 싫어요`), null, q);
  }
  for (const q of ['명언 하나 해주세요', '한마디 해주세요 하기 싫어요', '명언 하나 더 해줘', '동기부여가 안 돼요', '힘 나는 말 해주세요', '하기 싫어요', '운동 그만하고 싶어요', '쓴소리 좀 해주세요']) assert.ok(!stopsLine(q), q);
  assert.equal(line('하기 싫어요', { off: true }), null);
  assert.ok(line('명언 하나 해주세요', { off: true }));
  assert.ok(line('쓴소리 좀 해주세요', { off: true }));
  // 모델은 앞 답의 한마디를 못 보니 무슨 말인지 알려 준다
  assert.match(LINE_STOP, /서버가 붙이던 한 줄/); assert.ok(!/—/.test(LINE_STOP));
});

test('코치: 몸이 안 좋다는 사람에게는 쉬라는 말만 — 쓴소리를 청해도, 오늘 운동을 이미 했어도', () => {
  for (const q of ['감기 걸려서 하기 싫어요', '몸살 기운이 있어서 하기 싫어요', '몸이 안 좋아서 하기 싫어요', '배 아파서 운동 가기 싫어요', '생리통 때문에 하기 싫어요', '열이 나는데 쓴소리 좀 해주세요', '근육통 때문에 하기 싫어요']) {
    for (const done of [false, true]) {
      let seen: string[] = [];
      for (let i = 0; i < 12; i++) {
        const l = line(q, { seen, sig: sig({ todayDone: done }) });
        if (!l) break;
        assert.ok(l.at === 'sick' || l.at === 'sore', `${q} → ${l.at}`);
        assert.equal(l.lv, 'mild');
        assert.match(lineBlock(l), /쉬/);
        seen = l.seen;
      }
    }
  }
});

test('코치: 매운맛이 없는 상황에서 쓴소리를 청하면 하기 싫다의 매운맛으로, 지친 까닭이면 그래도 순한맛', () => {
  for (const q of ['혼자 하니까 하기 싫어요 쓴소리 좀 해주세요', '씻기 귀찮아요 쓴소리 좀 해주세요', '비 와서 가기 싫은데 따끔하게 한마디 해주세요']) {
    const l = line(q)!;
    assert.equal(l.lv, 'hot', q); assert.equal(l.at, 'skip', q);
  }
  for (const q of ['육아하느라 시간이 없어요 쓴소리 좀 해주세요', '시험 기간이라 하기 싫어요 쓴소리 좀 해주세요', '다이어트가 힘들어요 쓴소리 좀 해주세요']) assert.equal(line(q)!.lv, 'mild', q);
});

test('코치: 바로 앞 답에 붙였으면 쉬고, 달라고 하면 붙인다. 매운맛은 청했을 때만', () => {
  assert.equal(line('그래도 하기 싫어요', { had: true }), null);
  assert.ok(line('명언 하나 더 해줘', { had: true }));
  assert.equal(line('동기부여가 안 돼요', { had: true }), null);
  assert.equal(line('하기 싫어요')!.lv, 'mild');
  assert.equal(line('하기 싫은데 쓴소리 좀 해주세요')!.lv, 'hot');
  assert.equal(line('피곤한데 쓴소리 좀 해주세요')!.lv, 'mild', '피곤한 사람에게는 그래도 순한 말');
  assert.equal(line('쓴소리 좀 해주세요', { hurt: true })!.at, 'hurt');
});

test('코치: 한 사람에게 같은 문장이 다 돌기 전에는 다시 안 나온다', () => {
  let seen: string[] = [];
  const got: string[] = [];
  for (let i = 0; i < of('skip', 'mild').length; i++) { const l = line('하기 싫어요', { seen })!; got.push(l.id); seen = l.seen; }
  assert.equal(new Set(got).size, got.length);
});

test('코치: 오늘 운동을 마친 사람에게 오늘 한 세트만 하라고 하지 않는다', () => {
  let seen: string[] = [];
  for (let i = 0; i < 20; i++) {
    const l = line('그만두고 싶어요', { sig: sig({ todayDone: true }), seen })!;
    assert.ok(!/오늘|지금|한 세트|한 종목/.test(l.text), l.text);
    seen = l.seen;
  }
});

test('코치: 콕 집은 이야기는 회원도 그 말을 했을 때만 — 출장 간 사람에게 세배, 작심삼일이라는 사람에게 새해 이야기를 하지 않는다', () => {
  const rows: [string, QuoteAt, RegExp][] = [
    ['출장 와서 하기 싫어요', 'trip', /명절|친척|세배|전을|연휴|휴가|여행/], ['명절이라 하기 싫어요', 'trip', /출장|호텔|여행|숙소|시차|휴가/], ['여행 와서 하기 싫어요', 'trip', /명절|세배|친척|출장|연휴/],
    ['작심삼일이라 하기 싫어요', 'resolve', /새해|1월|2월/], ['어제 술 마셔서 하기 싫어요', 'drink', /회식/], ['추석이라 귀찮아요', 'trip', /세배|출장|호텔|여행/],
    ['사람이 너무 많아서 가기 싫어요', 'crowd', /시선|눈치|구석|모자|창피|마주치/], ['쳐다볼까 봐 가기 싫어요', 'crowd', /붐비|다 찼|줄 서|사람 많은|사람이 많은|기다리는/],
    ['생리통 때문에 하기 싫어요', 'sick', /감기|열이|으슬|땀/], ['두통 때문에 하기 싫어요', 'sick', /감기|(^|[“ ])배(가|부터)|열이|으슬|땀/], ['감기라 하기 싫어요', 'sick', /(^|[“ ])배(가|부터)/],
    ['팔에 알이 배겨서 하기 싫어요', 'sore', /다리|계단/], ['옷 갈아입기 귀찮아요', 'wash', /씻|샤워|머리|땀|짐/], ['씻기 귀찮아서 하기 싫어요', 'wash', /갈아입|짐/],
    ['게임하고 싶어서 운동 하기 싫어요', 'screen', /영상|재생|다음 화/], ['유튜브 보느라 운동하기 싫어요', 'screen', /게임|다음 화/], ['야간 근무라 하기 싫어요', 'shift', /교대|근무표/],
    ['교대 근무라 의욕이 없어요', 'shift', /야간|밤에 일/], ['공부하느라 지쳤어요', 'exam', /시험/], ['가는 게 제일 귀찮아요', 'far', /멀리|먼 건/], ['뭘 해야 할지 몰라서 의욕이 없어요', 'lost', /기구|무게를 모르/],
    ['같이 할 친구가 없어서 의욕이 없어요', 'alone', /친구|통화/], ['다이어트가 너무 힘들어요', 'cut', /배고프면|배가 고파|지겨우면/], ['배고파서 하기 싫어요', 'cut', /지겨우면/],
    ['살이 안 빠져서 의욕이 없어요', 'plateau', /(?<!몸)무게|횟수|기록이 (안|서|오르)|종목/], ['스쿼트 무게가 안 늘어서 하기 싫어요', 'plateau', /저울|몸무게|옷이 말/],
    ['저만 못하는 것 같아 힘들어요', 'compare', /친구|같이 시작|사진|화면 속/], ['그만두고 싶어요', 'quit', /그만두는 건|끝내는 건|멈추고 싶으면|여기까지 온|그만둘 이유/],
  ];
  for (const [q, want, no] of rows) {
    const left = of(want, 'mild').filter((x) => topicFits(want, q, quoteShow(x))).length;
    assert.ok(left >= 3, `${q} ${left}개`);
    let seen: string[] = [];
    for (let i = 0; i < left; i++) { const l = line(q, { seen })!; assert.equal(l.at, want, q); assert.ok(!no.test(l.text), `${q} → ${l.text}`); seen = l.seen; }
  }
});

test('코치: 날씨 이야기는 회원이 말한 날씨에 맞는 것만', () => {
  for (const [q, no] of [['추워서 나가기 싫어요', /더[우워위운]|덥|여름|우산|먼지|(^|[“ ])비(는|가|도| 오)|빗소리|장마/], ['너무 더워서 하기 싫어요', /추[우워위운]|춥|겨울|우산|먼지|(^|[“ ])비(는|가|도| 오)|빗소리|장마|눈이/], ['비 와서 가기 싫어요', /더[우워위운]|덥|여름|추[우워위운]|춥|겨울|먼지/], ['미세먼지 때문에 가기 싫어요', /더[우워위운]|덥|추[우워위운]|춥|우산/]] as const) {
    let seen: string[] = [];
    const left = of('weather', 'mild').filter((x) => topicFits('weather', q, quoteShow(x))).length;
    assert.ok(left >= 6, `${q} ${left}개`);
    for (let i = 0; i < left; i++) { const l = line(q, { seen })!; assert.ok(!no.test(l.text), `${q} → ${l.text}`); seen = l.seen; }
  }
});

const out = (reply: string, cheer: string | null = null): CoachOut => ({ reply, meal: null, warning: null, cheer, next: '오늘 스쿼트만 3세트, 15분' });
const fin = (o: CoachOut, extra: object = {}) => finishCoach(o, { intent: 'motivation', focus: null, win: null, cheer: { question: '하기 싫어요' }, lang: 'ko', ...extra });

test('코치 답: 맨 앞 한 줄이 한마디, 늘 같던 응원 문장은 뺀다', () => {
  const l = line('하기 싫어요')!;
  const r = fin(out('오늘은 스쿼트만 3세트, 15분이면 됩니다.'), { line: l.text });
  assert.equal(r.reply, `${l.text}\n오늘은 스쿼트만 3세트, 15분이면 됩니다.`);
  assert.equal(r.cheer, null);
  assert.equal(r.next, '오늘 스쿼트만 3세트, 15분');
  // 한마디가 없으면 지금까지와 같다
  assert.equal(fin(out('그런 날도 있습니다.')).cheer, '어려워서 가치가 있는 겁니다.');
  // 목표가 가까운 사람에게 하는 말은 기록에서 나온 사실이라 남긴다
  assert.equal(fin(out('조금만 더 하면 됩니다.'), { line: l.text, cheer: { question: '힘들어요', nearGoal: true } }).cheer, '목표까지 얼마 안 남았습니다.');
  // 모델이 같은 말을 옮겨 적어도 한 번만 보인다
  assert.equal(fin(out(`${l.text} 오늘은 걷기만 하세요.`), { line: l.text }).reply, `${l.text}\n오늘은 걷기만 하세요.`);
  const who = '“쉬지 않으면 활도 부러진다.” 오비디우스';
  for (const said of ["'쉬지 않으면 활도 부러진다.' 오늘은 걷기만 하세요.", '쉬지 않으면 활도 부러진다. (오비디우스) 오늘은 걷기만 하세요.', '오늘은 걷기만 하세요. “쉬지 않으면 활도 부러진다.” 오비디우스']) {
    assert.equal(withLine(who, said), `${who}\n오늘은 걷기만 하세요.`, said);
  }
});

test('코치 답: 고정 문장만 남은 답 · 조심할 이야기에는 붙이지 않는다', () => {
  const l = line('하기 싫어요')!;
  const fell = '이 질문은 기록을 조금 더 보고 답드리겠습니다. 질문을 조금 더 구체적으로 해 주세요.';
  assert.equal(fin(out(fell), { line: l.text }).reply, fell);
  assert.ok(!fin(out('산책 정도만 하세요.'), { line: l.text, cares: [{ key: 'pregnancy', guide: '', hush: true }] }).reply.startsWith('“'));
});

test('코치: 모델에게는 앞 답의 한마디를 떼고 준다', () => {
  for (const q of Q) {
    const reply = `${quoteShow(q)}\n오늘은 걷기만 하세요.`;
    assert.ok(hasLine(reply), reply);
    assert.equal(dropLine(reply), '오늘은 걷기만 하세요.');
  }
  for (const s of ['오늘은 걷기만 하세요.', "'운동 조절' 에서 무릎을 고르세요.\n그다음은 그대로 하시면 됩니다."]) { assert.ok(!hasLine(s)); assert.equal(dropLine(s), s); }
});

test('코치 프롬프트: 한마디가 있을 때만 안내를 넣고, 피곤하거나 아픈 사람에게는 더 가벼운 행동을 시킨다', () => {
  const turn = (l: string | null) => buildTurn({ intent: 'motivation', injury: false, status: [], focus: null, win: null, data: '', question: '하기 싫어요', step: '오늘 스쿼트만 3세트, 15분', line: l });
  assert.ok(!turn(null).includes('<line>'));
  const l = line('하기 싫어요')!;
  assert.ok(turn(lineBlock(l)).includes(l.text) && turn(lineBlock(l)).includes('가장 작은 행동'));
  assert.match(lineBlock(line('너무 피곤해요')!), /일찍 자기/);
  assert.match(lineBlock(line('하기 싫어요', { hurt: true })!), /아픈 곳을 쓰지 않는/);
  assert.match(lineBlock(line('어제 술 마셔서 하기 싫어요')!), /오늘 운동은 쉬기/);
  assert.match(lineBlock(line('힘들어요', { sig: sig({ todayDone: true }) })!), /더 할 것이 없다/);
});

test('코치: 힘 나는 말을 달라고 하면 의욕 답으로 간다', () => {
  for (const q of ['운동 명언 하나 해줘', '쓴소리 좀 해주세요', '자극되는 말 해주세요', '힘 나는 말 좀 해줘', '팩폭 부탁해요']) assert.equal(route(q).intent, 'motivation', q);
  for (const [q, want] of [['가슴 자극이 안 와요', 'workout'], ['자극 잘 오는 등 운동 알려줘', 'workout'], ['오늘 저녁 뭐 먹지', 'diet']] as const) assert.equal(route(q).intent, want, q);
});
