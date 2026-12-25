/**
 * 코치 답 아래 '운동 조절' 버튼과 코치가 말하는 결과가 같은가(12/25).
 * 실제 AI 에게 물어보니 버튼은 7종목을 두고 휴식을 줄이는데 코치는 "세 종목만" 이라고 했다 — 이제 앱이 계산한 버튼 결과를 코치에 같이 보낸다.
 * 여기 문장은 그때 실제로 물은 말이다. 앱 계산 → 서버 검증(todayOf) → 코치가 읽는 줄(todayText)까지 이어서 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EX } from '../../data/exercises';
import { JOINTS, type Joint } from '../../data/joints';
import { saidBefore, tuneAsk } from '../coachAsk';
import { coachToday } from '../coachToday';
import { fitCtx, type Today } from '../todayFit';
import { planTune, tuneInfo } from '../tunePlan';
import { todayOf, todayText, tuneLine } from '../../../functions/src/coach/today';

const nm = (id: string) => (EX as { id: string; n: string }[]).find((e) => e.id === id)?.n ?? id;
const UP = ['pushup', 'onearmdbrow', 'dbshoulderpress', 'dbrow', 'dbcurl', 'latraise', 'reversefly'];
const ctx = fitCtx({ env: 'home', equip: ['dumbbell'], level: 3, sex: 'male', height: 175, weight: 74 } as never, {});
const NOW = Date.now();
const NONE: Today = { pain: [], light: false, mins: null };
const run = (q: string, o: { today?: Today; before?: string[]; done?: boolean; ids?: string[] } = {}) => {
  const sent = coachToday({ ids: o.ids ?? UP, today: o.today ?? NONE, ctx, now: NOW, name: nm, done: o.done, ask: tuneAsk(q, NOW, o.before ?? []) });
  const got = todayOf(JSON.parse(JSON.stringify(sent ?? null)));
  return { tune: sent?.tune ?? null, text: todayText(got, 'workout').join('\n'), line: (l: string) => tuneLine(got, l as never) };
};

test('버튼 — 떠야 하는 말에 그 글자로 뜬다', () => {
  const yes: [string, string][] = [
    ['오늘 40분밖에 없어요', '40분 안에'], ['점심시간 30분밖에 없는데 운동 뭐 해요?', '30분 안에'], ['저녁 먹었고 이제 30분밖에 없어요', '30분 안에'],
    ['고관절이 뻐근해요', '고관절 피해서'], ['허리가 뻐근해요', '허리 피해서'], ['오십견 있어요', '어깨 피해서'], ['동생이랑 운동하다가 무릎 다쳤어요', '무릎 피해서'],
    ['잠을 30분밖에 못 잤어요 밥 먹을까요?', '가볍게'],
    ['제가 어제 회식을 해서 술을 좀 마셨고 잠도 네 시간밖에 못 잤거든요 근데 오늘 40분밖에 없고 무릎도 시큰거려요', '40분 안에 · 무릎 피해서 · 가볍게'],
  ];
  for (const [q, label] of yes) assert.equal(run(q).tune?.label ?? null, label, q);
});

test('버튼 — 눌러도 바뀔 것이 없거나 내 이야기가 아니면 뜨지 않는다', () => {
  for (const q of ['60분밖에 없어요', '컨디션 너무 좋아요 더 해도 돼요?', '친구가 무릎이 아프대요 뭐 하면 돼요?', '어깨가 뻐근해요 어제 운동해서요', '하체가 뻐근해요', '오늘 운동 뭐예요?']) {
    assert.equal(run(q).tune, null, q);
  }
  assert.equal(run('40분밖에 없어요', { today: { ...NONE, mins: 40 } }).tune, null, '이미 40분으로 맞춰 둠');
});

test('버튼 — 위기 이야기 바로 뒤에는 뜨지 않는다', () => {
  assert.equal(run('40분밖에 없어요', { before: ['죽고 싶어요'] }).tune, null);
  assert.equal(run('40분밖에 없어요', { before: ['안녕하세요'] }).tune?.label, '40분 안에');
  assert.deepEqual(saidBefore([{ role: 'user', content: '죽고\n싶어요' }, { role: 'assistant', content: '…' }, { role: 'user', content: '40분밖에 없어요' }]), ['죽고 싶어요'], '마지막 질문은 뺀다');
});

test('버튼 — 오늘 운동을 끝낸 뒤: 시간 · 컨디션은 뜨지 않고 아픈 곳만 뜬다', () => {
  assert.equal(run('40분밖에 없어요', { done: true }).tune, null);
  assert.equal(run('컨디션이 안 좋아요', { done: true }).tune, null);
  assert.equal(run('어깨가 아프고 40분밖에 없어요', { done: true }).tune?.label, '어깨 피해서');
});

test('버튼 — 나았다고 하면 그 부위 종목을 다시 넣는다', () => {
  assert.equal(run('어제 무릎 아팠는데 오늘은 괜찮아요', { today: { ...NONE, pain: ['knee'] } }).tune?.label, '무릎 쓰는 종목 다시 넣기');
});

test('코치가 읽는 줄 = 버튼을 눌렀을 때 화면', () => {
  const ask = tuneAsk('오늘 40분밖에 없어요', NOW)!;
  const plan = planTune(ask, { ids: UP, ctx, today: NONE, now: NOW })!;
  const info = tuneInfo(plan, { ctx, name: nm });
  assert.equal(info.list.length, UP.length, '40분이면 종목은 그대로');
  assert.ok(info.after <= 40 && info.after < info.before, `${info.before} → ${info.after}`);
  assert.ok(info.sets.length || info.rest.length, '세트나 휴식이 준다');
  const r = run('오늘 40분밖에 없어요');
  assert.match(r.text, /버튼: .*\[40분 안에\]/);
  assert.match(r.text, new RegExp(`약 ${info.before}분 → ${info.after}분`));
  for (const x of info.sets) assert.ok(r.text.includes(`${x.name} ${x.from}→${x.to}세트`), x.name);
  for (const x of info.rest) assert.ok(r.text.includes(`${x.name} ${x.was}→${x.sec}초`), x.name);
});

test('아픈 곳 — 빠지는 종목이 코치 줄에 그대로 있다. 네 언어 모두 한 줄이 있다', () => {
  const r = run('어깨가 아파요');
  assert.ok(r.tune!.drops.length + r.tune!.swaps.length > 0);
  for (const n of r.tune!.drops) assert.ok(r.text.includes(n), n);
  for (const l of ['ko', 'en', 'ja', 'zh']) assert.ok(r.line(l), l);
  assert.doesNotMatch(r.line('en') ?? '', /[가-힣]{2,}.*(버튼|누르)/, '영어 안내에 한국어 문장이 섞이지 않는다');
});

test('안내 한 줄 — 줄어든 것만 줄인다고 말한다(40분에 맞춘 뒤 목이 아프면 한 종목이 빠지고 나머지 세트 · 휴식은 도로 늘어난다)', () => {
  const r = run('목이 아파요', { today: { ...NONE, mins: 40 } });
  assert.ok(r.tune!.sets.some((x) => x.to > x.from) || r.tune!.rest.some((x) => x.sec > x.was), '이 경우는 늘어난 것이 있어야 시험이 된다');
  assert.ok(!r.tune!.sets.some((x) => x.to < x.from) && !r.tune!.rest.some((x) => x.sec < x.was));
  assert.doesNotMatch(r.line('ko')!, /줄이기/);
  assert.doesNotMatch(r.line('en')!, /shorter|fewer/);
  assert.doesNotMatch(r.line('ja')!, /短縮|減らす/);
  assert.doesNotMatch(r.line('zh')!, /缩短|减少/);
  // 진짜로 줄어들 때는 말한다
  assert.match(run('목이 아프고 오늘 20분밖에 없어요').line('ko')!, /줄이기/);
});

test('저장해 둔 아픈 곳은 코치에 보내지 않는다 — 버튼 글자의 부위는 이번에 한 말에 있는 것뿐이다', () => {
  const KO: Record<Joint, string> = { neck: '목', shoulder: '어깨', elbow: '팔꿈치', wrist: '손목', back: '허리', hip: '고관절', knee: '무릎', ankle: '발목' };
  for (const j of JOINTS) for (const q of ['오늘 40분밖에 없어요', '컨디션이 안 좋아요', '발목이 아파요']) {
    const label = run(q, { today: { ...NONE, pain: [j] } }).tune?.label ?? '';
    assert.ok(q.includes(KO[j]) || !label.includes(KO[j]), `${j} / ${q} → ${label}`);
  }
});

test('버튼 글자가 길어도(외국어 · 여러 곳) 서버에서 잘리지 않는다', () => {
  const label = 'Within 40 min · Avoiding shoulder, lower back · Take it easy';
  const base = run('오늘 40분밖에 없어요').tune!;
  const sent = coachToday({ ids: UP, today: NONE, ctx, now: NOW, name: nm, ask: tuneAsk('오늘 40분밖에 없어요', NOW) })!;
  const got = todayOf(JSON.parse(JSON.stringify({ ...sent, tune: { ...base, label } })));
  assert.ok(todayText(got, 'workout').join('\n').includes(label));
});
