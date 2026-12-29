import assert from 'node:assert/strict';
import test from 'node:test';
import { ACT_LABEL, HELLO, REPLIES, TALKS, type Facts } from '../../data/coachTalk';
import { answerTalk, askGap, between, careOf, holidayOf, missTalk, normTalk, NO_TALK, pickTalk, replyTo, seeTalk, softOf, toldTalk, yesterday } from '../coachDaily';
import { dishOf } from '../ateName';
import { hearTalk } from '../coachEar';
import { normBook } from '../coachBook';
import { fill, live, PEOPLE, wrong } from './coachDailySim';

const base: Facts = {
  hour: 8, dow: 2, holiday: null, joined: 30, day: '가슴 · 삼두', mins: 50, moves: ['벤치프레스', '딥스', '플라이'], done: false, doneAgo: 0, doneName: '', partial: false, total: 20, gap: 2, didYesterday: false,
  week: 0, weekAll: 0, idle: 2, away: 1, weekGoal: 4, streak: 0, offDay: false, pr: null, stuck: null, slots: [], ate: {}, kcal: 0, kcalGoal: 2300, protein: 0, proteinGoal: 130, mealDays: 4, weighed: 2, trend: null, checkin: null, pct: null,
  pain: false, soft: false, noFood: false, canChat: true, before: [], like: null, when: null,
};
const T = '2027-01-05';
const at = (h: number, day = T) => Date.parse(`${day}T00:00:00Z`) + h * 3_600_000;
const c = (h: number, tab: 'home' | 'plan' | 'diet' | 'my' = 'home', autos = 0) => ({ tab, today: T, now: at(h), autos });

test('상황표 — 열쇠가 겹치지 않고, 답마다 받는 말이 있고, 줄표 · 구호 · 몸매 말이 없다', () => {
  const ids = TALKS.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  const lines = [...TALKS.flatMap((x) => [...x.lines, ...(x.ate?.lines ?? [])]), ...Object.values(REPLIES).flatMap((r) => [...r.lines, ...(r.plain ?? [])]), ...Object.values(HELLO).flat()];
  for (const x of lines) {
    assert.ok(!/[—–]/.test(x), x);
    assert.ok(!/뚱뚱|살\s?(좀\s?)?빼|게으|핑계|실망|또 안|왜 안|굶으/.test(x.replace('굶지', '')), x);
    assert.ok(x.length <= 48, `${x.length} ${x}`);
  }
  // 같은 글이 두 상황에 있으면 하나를 쓴 날 다른 하나도 막힌다
  const say = TALKS.flatMap((x) => [...x.lines, ...(x.ate?.lines ?? [])]); assert.equal(new Set(say).size, say.length);
  for (const x of TALKS) for (const p of x.picks ?? []) { assert.ok(REPLIES[p.re ?? p.a], `${x.id} ${p.label}`); assert.ok((x.picks ?? []).length <= (x.id === 'feel' ? 4 : 3)); }
  for (const r of Object.values(REPLIES)) if (r.act === 'light' || r.act === 'short' || r.act === 'healed') assert.ok(r.plain?.length, '이어 줄 수 없을 때의 말');
    else if (r.act) assert.ok(ACT_LABEL[r.act]);
  // 빈칸은 채워진다
  for (const x of TALKS) for (const l of x.lines) assert.ok(!/\{/.test(fill(l, x.vars?.({ ...base, pr: 'a', stuck: 'a', like: 'a', weighed: 9 }) ?? {})), `${x.id} ${l}`);
});

test('오늘 적은 끼니를 알고 말한다 — 이름이 없으면 예전 글, 자주 나오지 않고, 먹는 일로 힘든 회원에게는 하지 않는다', () => {
  for (const x of TALKS) if (x.ate) { assert.ok(x.food, x.id); for (const l of x.ate.lines) assert.ok(l.includes('{food}'), l); }
  const f = { ...base, hour: 17, slots: ['점심'], ate: { 점심: '비빔밥' } };
  assert.equal(pickTalk(f, NO_TALK, c(17, 'diet'))?.line.includes('{food}'), true);
  assert.equal(pickTalk({ ...f, ate: {} }, NO_TALK, c(17, 'diet'))?.line.includes('{food}'), false);
  assert.equal(pickTalk({ ...f, hour: 13 }, NO_TALK, c(13, 'diet'))?.talk.id, 'lunchHad');
  assert.notEqual(pickTalk({ ...f, hour: 13, ate: {} }, NO_TALK, c(13, 'diet'))?.talk.id, 'lunchHad');
  for (let h = 0; h < 24; h++) assert.ok(!pickTalk({ ...f, hour: h, noFood: true }, NO_TALK, c(h, 'diet'))?.line.includes('{food}'));
  // 석 달을 날마다 열어도 음식 이름을 부르는 날은 나흘에 하루가 안 된다
  let log = NO_TALK, n = 0;
  for (let d = 0; d < 90; d++) {
    const today = new Date(at(0) + d * 86_400_000).toISOString().slice(0, 10);
    for (const h of [13, 17, 20]) {
      const slots = h > 18 ? ['아침', '점심', '저녁'] : ['아침', '점심'];
      const p = pickTalk({ ...f, hour: h, dow: (2 + d) % 7, slots, kcal: 1900, ate: { 아침: '식빵', 점심: '비빔밥', 저녁: '연어구이' } }, log, { tab: 'diet', today, now: at(h, today), autos: 0 });
      if (p) { if (p.line.includes('{food}')) n++; log = toldTalk(log, { id: p.talk.id, line: p.line, ask: p.picks.length > 0, extra: p.extra }, { today, now: at(h, today) }); }
    }
  }
  assert.ok(n > 5 && n <= 23, `${n}`);
});
test('부를 이름 — 열량이 큰 것 하나. 밥 · 술 · 긴 상품 이름 · 못 먹는 음식 · 다른 언어면 부르지 않는다', () => {
  const i = (n: string, kcal: number) => ({ n, kcal });
  const ko = (xs: [string, number][], avoid: RegExp | null = null) => dishOf(xs.map(([n, k]) => i(n, k)), avoid, (x) => x, 'ko');
  assert.equal(ko([['공기밥', 300], ['김치찌개', 240], ['김', 10]]), '김치찌개');
  assert.equal(ko([['비빔밥(돌솥)', 620]]), '비빔밥');
  assert.equal(ko([['공기밥', 300]]), null);
  assert.equal(ko([['치킨', 500], ['맥주', 900]]), null);
  assert.equal(ko([['닭가슴살 스테이크 갈릭맛 100g', 160]]), null);
  assert.equal(ko([['사과', 90], ['바나나', 95], ['우유', 100], ['식빵', 92]]), null, '여러 가지를 조금씩');
  assert.equal(ko([['새우볶음밥', 600]], /새우/), null);
  assert.equal(ko([['물', 0]]), null); assert.equal(ko([]), null);
  assert.equal(dishOf([i('비빔밥', 600)], null, (x) => x, 'en'), null);
  assert.equal(dishOf([i('Greek yogurt', 150)], null, (x) => x, 'en'), 'Greek yogurt');
  assert.equal(dishOf([i('White rice', 300), i('Grilled salmon', 280)], null, (x) => x, 'en'), 'Grilled salmon');
  assert.equal(dishOf([i('白飯', 300), i('カレーライス', 700)], null, (x) => x, 'ja'), 'カレーライス');
  assert.equal(dishOf([i('米饭', 300), i('番茄炒蛋', 250)], null, (x) => x, 'zh'), '番茄炒蛋');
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

test('다른 눈 검수에서 나온 것 — 안 한 말을 했다고 하지 않고, 아프다는 말은 놓치지 않는다', () => {
  for (const s of ['오늘 회식 없어', '점심 외식해요', '금요일에 회식 있어', '바쁘지 않아요', '피곤한 날 루틴 알려줘', '아파트에서 할 운동', '아프면 어떻게 해?', '안 아파', '엄마가 허리 아프대', '오늘 하체 운동 힘들었어요', 'no dinner with friends', "it doesn't hurt", '痛くない', '不疼了']) assert.equal(hearTalk(s), null, s);
  for (const s of ['무릎이 너무 아파요', '허리 아픈데 스쿼트 해도 돼요?', '어깨 통증 있어', 'my knee hurts', '膝が痛い', '膝盖疼']) assert.equal(hearTalk(s), 'hurt', s);
  for (const s of ['오늘 너무 힘들어요', '스트레스 받아', 'rough day today', '今日はつらい', '压力好大']) assert.equal(hearTalk(s), 'rough', s);
});
test('처음 보는 문장으로 재서 놓쳤던 말(12/29) — 묻는 말에 섞인 사정 · 남 이야기 · 빗댄 말', () => {
  const yes: [string, string][] = [
    ['목에 담와서 고개가 안돌아감', 'hurt'], ['발바닥 찌릿찌릿해서 러닝 못하겠는데 대체운동 있어?', 'hurt'], ['wrist feels super tender, should i skip bench', 'hurt'], ['足首ひねっちゃった', 'hurt'], ['早上下楼把脚崴了', 'hurt'],
    ['넘 피곤한데 운동 쉴까?', 'tired'], ['running on fumes rn', 'tired'], ['体が重くて動けない', 'tired'], ['今天累成狗', 'tired'], ['윗집 쿵쿵대서 한숨도 못잠', 'badSleep'], ['tossed n turned all night', 'badSleep'], ['昨日3時間しか寝てない', 'badSleep'], ['昨晚翻来覆去睡不着', 'badSleep'],
    ['상사한테 깨지고 멘탈 나감', 'rough'], ['worst day ever ugh', 'rough'], ['오늘 시간이 안나요', 'busy'], ['加班到十点 没空练了', 'busy'], ['퇴근하고 삼겹살 먹으러감', 'out'], ['dinner w the team tonight at a bbq place', 'out'],
  ];
  for (const [s, a] of yes) assert.equal(hearTalk(s), a, s);
  for (const s of ['나중에 혹시 무릎 아프면 뭐로 바꿔야해?', '무릎 아픈건 아니고 그냥 소리만 나요', '지난주에 발목 삐었었는데 지금은 멀쩡함', '골치 아픈 일 드디어 끝났다', 'tired of chicken breast', '妻が腰痛いって言ってる', '全然疲れてない', '我妈腰疼 能做啥运动', '下周会很忙', '明晚有聚餐怎么办']) assert.equal(hearTalk(s), null, s);
});
test('아픈 것은 나았다고 할 때까지 — 다른 답이 지우지 않는다', () => {
  const put = (xs: [Parameters<typeof answerTalk>[1], string][]) => xs.reduce((l, [a, d]) => answerTalk(l, a, { today: d, now: at(9, d) }), NO_TALK);
  assert.equal(softOf(put([['hurt', '2027-01-03'], ['appOk', '2027-01-04'], ['good', '2027-01-04']]), T), true);
  assert.deepEqual(yesterday(put([['hurt', '2027-01-04'], ['tired', '2027-01-04']]), T), ['hurt', 'tired']);
  assert.equal(softOf(put([['hurt', '2027-01-04'], ['healed', '2027-01-04']]), T), false);
  assert.deepEqual(yesterday(put([['hurt', '2027-01-04'], ['healed', T]]), T), []);
  assert.equal(softOf(put([['hurt', '2027-01-01']]), T), false, '사흘');
});
test('아픈 곳이 켜져 있으면 운동하자고 하지 않는다 · 위기와 먹는 문제는 둘 다 막는다', () => {
  for (let h = 5; h < 22; h++) for (const tab of ['home', 'plan'] as const) { const p = pickTalk({ ...base, hour: h, pain: true, gap: 9, idle: 9, away: 9 }, NO_TALK, c(h, tab)); assert.ok(!p?.talk.push, p?.line); }
  const now = at(8);
  for (const k of ['crisis', 'food'] as const) { const x = careOf({ ...NO_TALK, [k]: now - 3 * 86_400_000 }, now); assert.ok(x.soft && x.noFood && !x.quiet, k); assert.ok(careOf({ ...NO_TALK, [k]: now - 3_600_000 }, now).quiet); }
  assert.deepEqual(careOf(NO_TALK, now), { soft: false, noFood: false, quiet: false });
});
test('앱을 날마다 켜던 회원에게 돌아왔다고 하지 않고, 유산소를 한 회원에게 며칠 만이라고 하지 않는다', () => {
  assert.equal(pickTalk({ ...base, gap: 10, idle: 10, away: 1 }, NO_TALK, c(8))?.talk.id, 'gapHere');
  assert.equal(pickTalk({ ...base, gap: 10, idle: 10, away: 10 }, NO_TALK, c(8))?.talk.id, 'gap7');
  assert.ok(!/^gap/.test(pickTalk({ ...base, gap: 10, idle: 1, away: 1 }, NO_TALK, c(8))?.talk.id ?? ''));
  const a = seeTalk({ ...NO_TALK, seen: '2026-12-26' }, T); assert.equal(a.away, 10); assert.equal(seeTalk(a, T), a);
});

test('저장된 수첩이 비었거나 깨졌어도 읽을 수 있는 모양이 된다', () => {
  for (const raw of [undefined, null, 'x', [], {}, { talk: { ans: 'x', used: 3 } }, { notes: null, shut: 4, seen: 'a', talk: null }]) { const b = normBook(raw); assert.deepEqual([b.notes, b.shut, b.seen, b.talk.ans, b.autos], [[], [], {}, [], 0], JSON.stringify(raw)); }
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
    // 운동하자는 말은 하루 한 번(12/30 전 구간 다시 걷기)
    for (const d of per.keys()) assert.ok(shown.filter((x) => x.d === d && x.talk.push).length <= 1, `${p.name} ${d}일째 운동하자는 말이 두 번`);
  }
});

test('아침에 운동하자고 했으면 저녁에 운동 탭에서 또 하자고 하지 않는다', () => {
  const am = pickTalk({ ...base, before: ['later'] }, NO_TALK, c(8)); assert.ok(am?.talk.push);
  const log = toldTalk(NO_TALK, { id: am.talk.id, line: am.line, ask: am.picks.length > 0 }, { today: T, now: at(8) });
  const eve = { ...base, hour: 20 };
  assert.equal(pickTalk(eve, NO_TALK, c(20, 'plan'))?.talk.id, 'ready');
  assert.ok(!pickTalk(eve, { ...log, asked: '' }, c(20, 'plan', 1))?.talk.push);
});

test('한 주 계획을 다 채운 사람에게 운동하자고 하지 않는다', () => {
  for (const x of TALKS) if (['y27Gap', 'gap3', 'liked', 'yourTime', 'ready', 'mon', 'amGo', 'pmGo', 'eveGo'].includes(x.id)) for (let h = 5; h < 22; h++) {
    const f = { ...base, hour: h, week: 4, weekAll: 4, gap: 3, idle: 3, like: '딥스', when: 'pm' as const, y27: { week1: false, overLast: false } };
    assert.equal(x.when(f), false, `${x.id} ${h}시`);
  }
});
