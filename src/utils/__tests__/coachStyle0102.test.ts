/* i18n-skip-file */
/** 1/2 회원 의견: 루틴을 자유중량으로 바꿔 달라고 했는데 코치가 말만 하고, "바꿔달라고" 에는 등 종목을 빼라고 답했다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hearStyle, planDays, styleSwaps, STYLE_LABEL, STYLES } from '../coachStyle';
import { applyAsk, changeAsk, hearMove, partMissing, type MoveCtx } from '../coachHearPlan';
import { hear, leftStyle, normBook, NO_BOOK, noteStyle, nextAsk, type Now, type StyleNote } from '../coachBook';
import { applyKit, undoKit } from '../coachKit';
import { fitCtx } from '../todayFit';
import { planKey } from '../todayDay';
import { careDay } from '../todayFit';
import { exById } from '../../data/exercises';
import { patternOf } from '../../data/joints';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';
import type { Plan, UserProfile } from '../../types';

const same = (x: string) => x;
const plan = { planSrc: 'local', createdAt: '2027-01-01', days: [
  { name: '가슴 · 등', focus: '', ids: ['bench', 'chestpressmc', 'pecdeck', 'latpull', 'cablerow', 'cablecrunch', 'pushdown'], sets: { chestpressmc: 5 } },
  { name: '하체', focus: '', ids: ['legpress', 'legext', 'calfraise'] },
] } as unknown as Plan;
const who = (p: Partial<UserProfile> = {}) => fitCtx({ env: 'gym', level: 2, ...p } as UserProfile);
const c: MoveCtx = { plan, today: 0, ids: plan.days[0].ids, place: 'gym', pain: [], show: same };
const h = (q: string, show = same) => { const r = hearStyle(q, show); return r ? [r.style, r.scope ?? '-', r.parts?.join('+'), r.full ? '' : '일부'].filter(Boolean).join(' ') : null; };

test('어느 기구로 바꿔 달라는 말 — 다 알아들은 말과 일부만 알아들은 말', () => {
  const rows: [string, string | null][] = [
    ['자유중량 루틴으로 바꿔줘', 'free plan'], ['자유중량 위주로 바꿔줘', 'free -'], ['루틴 자체를 프리웨이트로 싹 다 바꿔달라고', 'free plan'], ['머신 말고 프리웨이트로 바꿔줘', 'free -'],
    ['머신 말고 다른 걸로 바꿔줘', 'free -'], ['바벨이랑 덤벨로 바꿔줘', 'free -'], ['오늘은 머신으로 할래', 'machine today'], ['전부 머신으로 바꿔주세요', 'machine plan'], ['하체는 머신으로 바꿔줘', 'machine - legs'],
    ['가슴 운동은 덤벨로 바꿔줘', 'db - chest'], ['맨몸 운동으로 바꿔줘', 'body -'], ['내일부터 프리웨이트로 바꿔줘', 'free plan'], ['프리웨이트 루틴 짜줘', 'free plan 일부'],
    ['헬스장 사람 많아서 프리웨이트로 바꾸고 싶은데 괜찮아?', 'free - 일부'],
    ['switch my routine to free weights', 'free plan'], ['ルーティンをフリーウェイトに変えて', 'free plan'], ['把我的训练计划换成自由重量', 'free plan'],
  ];
  assert.deepEqual(rows.map(([q]) => [q, h(q)]), rows);
});
test('바꿔 달라는 말이 아닌 것 · 종목 하나 이야기는 읽지 않는다', () => {
  for (const q of ['머신 바꿔줘', '이거 덤벨로 바꿔줘', '프리웨이트로 바꾸면 더 좋아?', '덤벨 10kg로 바꿔줘', '프리웨이트가 뭐야?', '머신이 좋아 프리웨이트가 좋아?', '프리웨이트로 바꾸지 마', '프리웨이트로 바꿔준 거 별로야',
    '덤벨 벤치프레스로 바꿔줘', '집에 덤벨 있어', 'should I switch to free weights?', "don't switch me to machines"]) assert.equal(h(q), null, q);
});
test('같은 부위 · 같은 움직임 안에서만 바꾸고, 없으면 그대로 둔다', () => {
  const list = styleSwaps(planDays(plan), { style: 'free' }, who(), []);
  const by = Object.fromEntries(list.map((x) => [x.from, x.to]));
  assert.equal(by.bench, undefined);
  assert.equal(by.cablecrunch, undefined, '복근은 건드리지 않는다');
  assert.equal(by.calfraise, undefined, '이미 덤벨로 하는 것');
  assert.equal(exById(by.legpress!)?.n, '바벨 스쿼트');
  assert.equal(by.legext, null);
  for (const x of list) if (x.to) {
    assert.equal(patternOf(x.to), patternOf(x.from), x.from);
    assert.equal(exById(x.to)!.part, exById(x.from)!.part);
    assert.ok(exById(x.to)!.eq.some((k) => ['bb', 'db', 'kb', 'plate', 'bw'].includes(k)));
  }
  // 하루에 같은 종목이 두 번 들어가지 않는다
  const next = applyKit(plan, list);
  for (const d of next.plan.days) assert.equal(new Set(d.ids).size, d.ids.length);
  assert.deepEqual(undoKit(next.plan, next.days), { plan, kept: [] });
  // 처음 하는 사람에게 바벨 스쿼트 · 풀업을 넣지 않는다. 덤벨이 없는 헬스장이면 덤벨 종목도 없다
  for (const x of styleSwaps(planDays(plan), { style: 'free' }, who({ level: 1 }), [])) assert.ok(!x.to || exById(x.to)!.lv === 1);
  for (const x of styleSwaps(planDays(plan), { style: 'db' }, who({ equip: ['mc', 'cb'] as never }), [])) assert.equal(x.to, null);
  // 무릎이 아프면 무릎에 힘이 실리는 것으로 바꾸지 않는다
  const knee = styleSwaps(planDays(plan), { style: 'free' }, who(), ['knee']).find((x) => x.from === 'legpress');
  assert.notEqual(exById(knee?.to ?? '')?.n, '바벨 스쿼트');
  assert.deepEqual(styleSwaps(planDays(plan), { style: 'free', parts: ['legs'] }, who(), []).map((x) => x.day), [1, 1]);
});
test('"바꿔달라고" — 앞에서 한 말을 잇는 말과 아닌 말', () => {
  for (const q of ['바꿔달라고', '바꿔줘', '아니 바꿔달라니까', '바꿔 달라고 했잖아', '루틴 바꿔줘', '그걸로 바꿔줘', '빼달라고', '왜 안 바꿔줘', 'just change it', '変えてよ', '给我换']) assert.equal(changeAsk(q), 'change', q);
  for (const q of ['그렇게 해줘', '네가 말한 대로 해줘', 'do it']) assert.equal(changeAsk(q), 'do', q);
  for (const q of ['더 짧게 바꿔줘', '말투 바꿔줘', '벤치프레스 바꿔줘', '바꿔도 돼?', '식단 바꿔줘', '해줘', '추천해줘', '알려줘']) assert.equal(changeAsk(q), null, q);
  assert.equal(applyAsk('방금 말한 거 반영해달라고'), 'any');
});
test('부위로 빼고 남기기 — 살 이야기 · 아픈 이야기는 읽지 않는다', () => {
  const mv = (q: string) => { const m = hearMove(q, c); return m ? `${m.scope ?? '-'} -${m.drop}` : null; };
  const rows: [string, string | null][] = [
    ['등 운동 빼줘', '- -latpull,cablerow'], ['오늘 등 운동 빼줘', 'today -latpull,cablerow'], ['등이랑 복근 빼줘', '- -latpull,cablerow,cablecrunch'], ['오늘은 가슴만 할래', 'today -latpull,cablerow,cablecrunch,pushdown'],
    ['등은 오늘 안 할래', 'today -latpull,cablerow'], ['팔 운동 빼줘', '- -pushdown'],
    ['가슴 빼고 싶어', null], ['배 빼고 싶어', null], ['다리 빼줘', null], ['등 아파서 빼줘', null], ['어깨 빼줘', null], ['등 운동 추가해줘', null], ['등 운동 빼도 돼?', null], ['하체만 할래', null],
  ];
  assert.deepEqual(rows.map(([q]) => [q, mv(q)]), rows);
});
test('오늘 없는 부위를 빼 달라고 하면 없다고 말한다 — 뺐다고 하지 않는다', () => {
  assert.equal(partMissing('오늘 어깨 운동 빼줘', c), '어깨');
  assert.equal(partMissing('하체 빼줘', c), '하체');
  for (const q of ['등 운동 빼줘', '어깨 아파', '어깨 운동 추가해줘', '가슴만 할래', '어깨 운동 빼도 돼?', '살 빼줘']) assert.equal(partMissing(q, c), null, q);
});

const AT = Date.parse('2027-01-02T19:00:00+09:00');
const now = (p: Partial<Now> = {}): Now => ({
  uid: 'u', date: '2027-01-02', care: careDay(AT), ms: AT, plan, today: 0, ids: plan.days[0].ids, done: false, doing: null, meals: [], allergy: '', have: new Set(), env: 'gym', pain: [], weights: [], fit: who(), ...p,
});
test('수첩 — 창에서 오늘만 · 루틴 전체를 고르고, 운동 중이면 시작하지 않은 종목만', () => {
  const r = hear(NO_BOOK, '자유중량 위주로 바꿔줘', AT, { ...c, allergy: '', have: new Set(), weight: null });
  const n = r.fresh[0] as StyleNote;
  assert.equal(n.kind, 'style');
  assert.deepEqual(leftStyle(n, now())!.where, ['today', 'plan']);
  assert.deepEqual(leftStyle({ ...n, scope: 'plan' }, now())!.where, ['plan', 'today']);
  assert.deepEqual(leftStyle({ ...n, scope: 'today' }, now())!.where, ['today']);
  assert.equal(leftStyle({ ...n, scope: 'today' }, now({ done: true })), null);
  const doing = leftStyle(n, now({ doing: plan.days[0].ids, fresh: ['pecdeck'] }))!;
  assert.deepEqual(doing.where, ['now', 'plan']);
  assert.deepEqual(doing.swaps.now!.map((x) => x.from), ['pecdeck']);
  // 이미 다 바꿨으면 더 묻지 않는다 · 루틴이 새로 짜였으면 묻지 않는다
  assert.equal(leftStyle({ ...n, plan: 'x' }, now()), null);
  const free = applyKit(plan, leftStyle(n, now())!.swaps.plan!).plan;
  assert.equal(leftStyle({ ...n, plan: planKey(free) }, now({ plan: free, ids: free.days[0].ids })), null);
  // 저장했다 읽어도 남고, 운동 탭에 들어가면 한 번 묻는다. 새로 한 말이 앞의 것을 대신한다
  assert.equal(normBook(JSON.parse(JSON.stringify(r.book))).notes.length, 1);
  assert.deepEqual(nextAsk(r.book, 'plan', now(), []), { notes: [n] });
  const two = noteStyle(r.book, { style: 'machine', scope: null }, AT + 1, plan);
  assert.deepEqual(two.book.notes.map((x) => (x as StyleNote).style), ['machine']);
  // 바꿀 것을 계산할 수 없는 곳(옛 부름)에서는 묻지 않는다
  assert.equal(leftStyle(n, now({ fit: undefined })), null);
});
test('알려 주는 예문은 네 언어에서 정말 알아듣는다', () => {
  const src = readFileSync('src/services/coachAnswer.ts', 'utf8');
  const say = /t\('(어떻게 바꿀지[^']+)'\)/.exec(src)![1].replace(/\\n/g, '\n');
  const day = { ...plan, days: [{ name: '가슴', focus: '', ids: ['bench', 'latpull', 'pecdeck'] }] } as unknown as Plan;
  for (const [l, D] of [['ko', null], ['en', EN], ['ja', JA], ['zh', ZH]] as const) {
    const show = (x: string) => D?.[x] ?? x;
    const [a, b, d] = [...show(say).matchAll(/["「“]([^"」”]+)["」”]/g)].map((m) => m[1]);
    const ctx: MoveCtx = { plan: day, today: 0, ids: day.days[0].ids, place: 'gym', pain: [], show };
    assert.ok(hearStyle(a, show)?.full && hearStyle(a, show)!.style === 'free', `${l} ${a}`);
    assert.deepEqual(hearMove(b, ctx)?.swap, [['bench', 'pushup']], `${l} ${b}`);
    assert.deepEqual(hearMove(d, ctx)?.drop, ['latpull'], `${l} ${d}`);
    for (const s of STYLES) assert.ok(show(STYLE_LABEL[s]));
  }
});
test('잇는 곳 — 앱이 먼저 받고, 서버 코치는 바꾼 척하지 않는다', () => {
  const ans = readFileSync('src/services/coachAnswer.ts', 'utf8');
  assert.match(ans, /changeAsk\(own\)\) return changeHere/);
  assert.match(ans, /MEAL\.test\(mine\[0\]/);
  const p = readFileSync('functions/src/coach/prompt.ts', 'utf8');
  assert.match(p, /너는 앱의 루틴을 바꾸지 못한다/);
  assert.match(p, /회원이 말하지 않은 종목이나 부위를 빼라고 하지 않는다/);
  // 서버는 옛 이름만 안다
  assert.match(readFileSync('src/services/coachDo.ts', 'utf8'), /n\.kind === 'style' \? 'move' : n\.kind/);
  // 틀린 답을 보낼 때 무엇을 물었는지도 같이, 화면에 보이게
  const f = readFileSync('app/profile/feedback.tsx', 'utf8');
  assert.match(f, /같이 보내는 내가 한 말/);
});
