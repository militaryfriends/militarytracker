import assert from 'node:assert/strict';
import test from 'node:test';
import { ACT_LABEL, HELLO, REPLIES, TALKS, type Facts } from '../../data/coachTalk';
import { answerTalk, askGap, between, hearTalk, holidayOf, missTalk, normTalk, NO_TALK, pickTalk, replyTo, softOf, toldTalk, yesterday } from '../coachDaily';
import { normBook } from '../coachBook';
import { fill, live, PEOPLE, wrong } from './coachDailySim';

const base: Facts = {
  hour: 8, dow: 2, holiday: null, joined: 30, day: '가슴 · 삼두', mins: 50, moves: ['벤치프레스', '딥스', '플라이'], done: false, doneAgo: 0, doneName: '', partial: false, total: 20, gap: 2, didYesterday: false,
  week: 0, weekGoal: 4, streak: 0, offDay: false, pr: null, stuck: null, slots: [], kcal: 0, kcalGoal: 2300, protein: 0, proteinGoal: 130, mealDays: 4, weighed: 2, trend: null, checkin: null, pct: null,
  pain: false, soft: false, noFood: false, canChat: true, before: [], like: null, when: null,
};
const T = '2027-01-05';
const at = (h: number, day = T) => Date.parse(`${day}T00:00:00Z`) + h * 3_600_000;
const c = (h: number, tab: 'home' | 'plan' | 'diet' | 'my' = 'home', autos = 0) => ({ tab, today: T, now: at(h), autos });

test('상황표 — 열쇠가 겹치지 않고, 답마다 받는 말이 있고, 줄표 · 구호 · 몸매 말이 없다', () => {
  const ids = TALKS.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  const lines = [...TALKS.flatMap((x) => x.lines), ...Object.values(REPLIES).flatMap((r) => [...r.lines, ...(r.plain ?? [])]), ...Object.values(HELLO).flat()];
  for (const x of lines) {
    assert.ok(!/[—–]/.test(x), x);
    assert.ok(!/뚱뚱|살\s?(좀\s?)?빼|게으|핑계|실망|또 안|왜 안|굶으/.test(x.replace('굶지', '')), x);
    assert.ok(x.length <= 48, `${x.length} ${x}`);
  }
  // 같은 글이 두 상황에 있으면 하나를 쓴 날 다른 하나도 막힌다
  const say = TALKS.flatMap((x) => x.lines); assert.equal(new Set(say).size, say.length);
  for (const x of TALKS) for (const p of x.picks ?? []) { assert.ok(REPLIES[p.re ?? p.a], `${x.id} ${p.label}`); assert.ok((x.picks ?? []).length <= 3); }
  for (const r of Object.values(REPLIES)) if (r.act === 'light' || r.act === 'short' || r.act === 'healed') assert.ok(r.plain?.length, '이어 줄 수 없을 때의 말');
    else if (r.act) assert.ok(ACT_LABEL[r.act]);
  // 빈칸은 채워진다
  for (const x of TALKS) for (const l of x.lines) assert.ok(!/\{/.test(fill(l, x.vars?.({ ...base, pr: 'a', stuck: 'a', like: 'a', weighed: 9 }) ?? {})), `${x.id} ${l}`);
});

test('하루 두 번, 물음 창과 합쳐 세 번까지. 가입한 날은 말하지 않는다', () => {
  assert.equal(pickTalk({ ...base, joined: 0 }, NO_TALK, c(8)), null);
  assert.ok(pickTalk(base, NO_TALK, c(8)));
  assert.equal(pickTalk(base, NO_TALK, c(8, 'home', 3)), null);
  let log = toldTalk(NO_TALK, { id: 'amGo', line: 'x' }, { today: T, now: at(8) });
  assert.equal(pickTalk({ ...base, hour: 9 }, log, c(9)), null, '한 시간 뒤');
  assert.equal(pickTalk({ ...base, hour: 15, dow: 2 }, log, c(15)), null, '둘째는 인사가 아니라 방금 생긴 일만');
  assert.equal(pickTalk({ ...base, hour: 13 }, log, c(13))?.talk.id, 'lunch');
  assert.equal(pickTalk({ ...base, hour: 13 }, { ...log, extra: '2027-01-04' }, c(13)), null, '끼니때 말은 이틀에 한 번쯤');
  assert.equal(pickTalk({ ...base, hour: 13 }, { ...log, asked: T }, c(13)), null, '아침에 물었으면 낮에 또 묻지 않는다');
  assert.ok(!pickTalk(base, { ...NO_TALK, run: 2 }, c(8))?.picks.length, '두 번 물었으면 다음은 그냥 하는 말');
  const done = pickTalk({ ...base, hour: 10, done: true, doneName: '가슴', doneAgo: 0.2 }, log, c(9.5));
  assert.equal(done?.talk.id, 'done', '운동을 끝냈으면 세 시간을 기다리지 않는다');
  log = toldTalk(log, { id: 'done', line: 'y' }, { today: T, now: at(10) });
  assert.equal(pickTalk({ ...base, hour: 19 }, log, c(19, 'diet')), null, '셋째는 없다');
});

test('어제 한 답을 이어 묻고, 뒤집힌 답은 잇지 않는다', () => {
  const y = '2027-01-04';
  let log = answerTalk(NO_TALK, 'tired', { today: y, now: at(9, y) });
  assert.deepEqual(yesterday(log, T), ['tired']);
  assert.ok(softOf(log, T)); assert.ok(!softOf(log, '2027-01-06'));
  assert.equal(pickTalk({ ...base, before: yesterday(log, T), soft: true }, log, c(8))?.talk.id, 'yTired');
  log = answerTalk(log, 'easy', { today: y, now: at(20, y) });
  assert.deepEqual(yesterday(log, T), ['easy']); assert.ok(!softOf(log, T));
  assert.deepEqual(yesterday(log, '2027-01-06'), [], '그제 말은 어제가 아니다');
  const hurt = answerTalk(NO_TALK, 'hurt', { today: y, now: 0 });
  assert.ok(softOf(hurt, '2027-01-07')); assert.ok(!softOf(hurt, '2027-01-08'));
});

test('아프다 · 힘들다고 한 회원에게 부추기지 않고, 먹는 일로 힘든 회원에게 먹는 이야기를 안 한다', () => {
  const seen = new Set<string>();
  for (const tab of ['home', 'plan', 'diet', 'my'] as const) for (let h = 0; h < 24; h++) for (let dow = 0; dow < 7; dow++) for (const gap of [1, 4, 9, 30]) {
    const p = pickTalk({ ...base, hour: h, dow, gap, soft: true, noFood: true, checkin: 0, pct: 40, weighed: 9 }, NO_TALK, c(h, tab));
    if (p) { seen.add(p.talk.id); assert.ok(!p.talk.push && !p.talk.food, p.talk.id); }
  }
  assert.ok(seen.has('soft'));
});

test('답이 없으면 묻는 사이를 벌리고, 답하면 되돌아온다', () => {
  assert.deepEqual([0, 2, 3, 5, 8].map(askGap), [0, 0, 2, 4, 7]);
  let log = toldTalk(NO_TALK, { id: 'feel', line: 'x', ask: true }, { today: '2027-01-04', now: at(8, '2027-01-04') });
  for (let i = 0; i < 3; i++) log = missTalk(log);
  assert.ok(!pickTalk(base, log, c(8))?.picks.length);
  log = answerTalk(log, 'good', { today: '2027-01-04', now: 0 });
  assert.equal(log.miss, 0);
});

test('끼니를 원래 안 먹는다고 하면 두 달 묻지 않는다', () => {
  const log = answerTalk(NO_TALK, 'noMeal', { today: T, now: 0 }, { id: 'breakfast' });
  assert.equal(between(T, log.rest.breakfast), 60);
  for (let d = 0; d < 59; d++) {
    const today = new Date(at(0) + d * 86_400_000).toISOString().slice(0, 10);
    assert.notEqual(pickTalk({ ...base, hour: 9 }, log, { tab: 'diet', today, now: at(9, today), autos: 0 })?.talk.id, 'breakfast');
  }
});

test('받는 말은 늘 있다. 이어 줄 것이 없으면 다른 말로', () => {
  assert.equal(replyTo('tired', NO_TALK, T, true)?.act, 'light');
  const no = replyTo('tired', NO_TALK, T, false);
  assert.ok(no && !no.act && REPLIES.tired.plain!.includes(no.line));
  let log = NO_TALK; for (const x of REPLIES.like.lines) log = { ...log, used: { ...log.used, [x]: T } };
  assert.ok(replyTo('like', log, T, false));
});

test('글로 한 짧은 일상 말 — 알아듣고, 헷갈리면 적지 않는다', () => {
  const yes: [string, string][] = [['오늘 너무 피곤해', 'tired'], ['시간이 없어', 'busy'], ['오늘 회식 있어', 'out'], ['잠을 설쳤어', 'badSleep'], ["I'm so tired today", 'tired'], ['今日は疲れた', 'tired'], ['今天很累', 'tired'], ['没睡好', 'badSleep'], ['飲み会がある', 'out'], ['no time today', 'busy']];
  for (const [s, a] of yes) assert.equal(hearTalk(s), a, s);
  for (const s of ['피곤하지 않아', '남편이 피곤해해', '어제 회식 있었어', '회식 취소됐어', '피곤할 때 운동해도 돼?', '안 피곤해', 'not tired', 'my wife is so tired', '友達が疲れた', '我不累', '벤치프레스 알려줘', '']) assert.equal(hearTalk(s), null, s);
});

test('명절', () => {
  assert.equal(holidayOf('2027-01-01', 'en'), 'newyear'); assert.equal(holidayOf('2026-12-31', 'ja'), 'eve');
  assert.equal(holidayOf('2027-02-07', 'ko'), 'seol'); assert.equal(holidayOf('2027-02-08', 'ko'), 'seol'); assert.equal(holidayOf('2027-02-09', 'ko'), null);
  assert.equal(holidayOf('2027-02-06', 'zh'), 'seol'); assert.equal(holidayOf('2027-02-05', 'zh'), null); assert.equal(holidayOf('2027-02-07', 'en'), null);
  assert.equal(holidayOf('2027-09-15', 'zh'), 'chuseok'); assert.equal(holidayOf('2027-09-16', 'ko'), 'chuseok');
  // 음력 표를 이 컴퓨터의 달력과 맞대 본다(하루까지는 나라마다 다르게 잡힌다)
  const f = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' });
  for (const [d, m, day] of [['2027-02-07', 1, 1], ['2028-01-27', 1, 1], ['2029-02-13', 1, 1], ['2030-02-03', 1, 1], ['2027-09-15', 8, 15], ['2028-10-03', 8, 15], ['2029-09-22', 8, 15], ['2030-09-12', 8, 15]] as const) {
    const p = f.formatToParts(new Date(`${d}T03:00:00Z`));
    assert.deepEqual([p.find((x) => x.type === 'month')?.value, p.find((x) => x.type === 'day')?.value], [String(m), String(day)], d);
  }
});

test('깨진 저장본 · 이 기능 전의 수첩에서도 멈추지 않는다', () => {
  for (const x of [null, 3, 'a', [], { last: 3, ans: 'x', n: 'y' }, { ans: [null, { a: 1 }, { a: 'tired', on: '어제' }] }]) assert.ok(pickTalk(base, normTalk(x), c(8)));
  assert.deepEqual(normBook({ notes: [], shut: [], seen: {}, day: '', autos: 0, hints: 0 }).talk, NO_TALK);
});

test('60일 흉내 — 열 사람, 하루 상한 · 되풀이 · 앞뒤가 안 맞는 말', () => {
  for (const [i, p] of PEOPLE.entries()) for (const [k, from] of ['2026-12-28', '2027-01-20', '2027-08-10', '2027-05-01'].entries()) {
    const { shown, asks } = live(p, k * 100 + i, from);
    const used = new Map<string, number>();
    const per = new Map<number, number>();
    for (const x of shown) {
      assert.deepEqual(wrong(x), [], `${p.name} ${x.date} ${x.hour}시 ${x.talk.id}: ${x.text}`);
      const was = used.get(x.line);
      assert.ok(was === undefined || x.d - was >= 14, `${p.name} ${x.line} ${x.d - (was ?? 0)}일`);
      used.set(x.line, x.d); per.set(x.d, (per.get(x.d) ?? 0) + 1);
    }
    for (const [d, n] of per) assert.ok(n <= 2 && n + asks[d] <= 3);
  }
});
