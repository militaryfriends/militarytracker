import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EX, type Exercise } from '../../data/exercises';
import { dayNumber, doneIds, partsToday, pickTip, type Tip, type TipMemory } from '../guidePick';

const ex = (...names: string[]): Exercise[] => names.map((n) => {
  const hit = EX.find((e) => e.n === n);
  assert.ok(hit, `없는 종목 ${n}`);
  return hit;
});
const tip = (ig: string, title: string, tags: string[], keys: string[] = [], at = '2026-12-01T09:00:00.000Z'): Tip => ({ ig, title, tags, keys, at });
/** 최신 먼저 */
const LIST: Tip[] = [
  tip('potato', '삶은 감자 두 개, 근육까지 갈까요?', ['상식'], ['삶은감자'], '2026-12-20T09:00:00.000Z'),
  tip('bench', '벤치프레스, 바를 잡기 전에 절반이 결정됩니다.', ['가슴', '삼두'], ['벤치프레스'], '2026-12-19T09:00:00.000Z'),
  tip('squat', '스쿼트, 어디까지 앉아야 할까요?', ['하체'], ['스쿼트'], '2026-12-18T09:00:00.000Z'),
  tip('tib', '벽에 발끝 들기 30일', ['하체', '맨몸'], [], '2026-12-17T09:00:00.000Z'),
  tip('home', '기구 없이 전신', ['맨몸', '전신'], [], '2026-12-16T09:00:00.000Z'),
  tip('creatine', '크레아틴을 매일 먹으면 무슨 일이 일어날까요?', ['상식'], ['크레아틴', '보충제'], '2026-12-15T09:00:00.000Z'),
];
const NONE: TipMemory = { shown: {}, opened: {} };
const D = new Date(2026, 11, 30, 9); // 수요일 아침
const plus = (days: number, hour = 9): Date => new Date(2026, 11, 30 + days, hour);
const id = (exs: Exercise[], memory: TipMemory = NONE, now = D, phase?: 'cut' | 'gain', list = LIST) => pickTip(list, exs, phase, memory, now)?.guide.ig;

test('오늘의 팁: 오늘 종목을 다룬 편 → 오늘 부위 편 → 정보형', () => {
  const list = [tip('chest', '가슴은 각도입니다', ['가슴'], [], '2026-12-25T09:00:00.000Z'), ...LIST];
  // 부위 편이 더 새것이어도 종목이 먼저
  assert.deepEqual(pickTip(list, ex('딥스 (가슴)', '벤치프레스'), undefined, NONE, D), { guide: LIST[1], move: '벤치프레스' });
  // 벤치프레스가 없는 가슴 날에는 가슴 편
  assert.deepEqual(pickTip(list, ex('딥스 (가슴)'), undefined, NONE, D), { guide: list[0], part: '가슴' });
  // 맞는 편이 없는 날에는 정보형 — 다른 부위 편을 억지로 붙이지 않는다
  assert.deepEqual(pickTip(LIST, ex('페이스풀 (어깨)'), undefined, NONE, D), { guide: LIST[0] });
  // 운동이 없는 날도 정보형
  assert.deepEqual(pickTip(LIST, [], undefined, NONE, D), { guide: LIST[0] });
  assert.equal(pickTip([], ex('벤치프레스'), undefined, NONE, D), null);
});

test('오늘의 팁: 종목 이름 — 가장 가까운 이름으로, 괄호는 빼고, 띄어쓰기는 상관없다', () => {
  assert.equal(pickTip(LIST, ex('불가리안 스플릿 스쿼트', '바벨 스쿼트'), undefined, NONE, D)?.move, '바벨 스쿼트');
  assert.equal(pickTip(LIST, ex('인클라인 벤치프레스'), undefined, NONE, D)?.move, '인클라인 벤치프레스');
  const face = [tip('face', '페이스풀, 얼굴로 당기지 마세요.', ['어깨'], ['페이스풀'])];
  assert.equal(pickTip(face, ex('페이스풀 (어깨)'), undefined, NONE, D)?.move, '페이스풀');
  const split = [tip('split', '스플릿', ['하체'], ['불가리안스플릿스쿼트'])];
  assert.equal(pickTip(split, ex('불가리안 스플릿 스쿼트'), undefined, NONE, D)?.move, '불가리안 스플릿 스쿼트');
});

test('오늘의 팁: 부위는 오늘 종목에서 읽는다 — 전부 맨몸이면 맨몸, 가슴 · 등 · 하체가 다 있으면 전신', () => {
  assert.deepEqual(partsToday(ex('벤치프레스', '바벨 스쿼트')), ['가슴', '하체']);
  assert.deepEqual(partsToday(ex('푸시업', '플랭크')), ['가슴', '코어', '맨몸']);
  assert.ok(partsToday(ex('벤치프레스', '바벨로우', '바벨 스쿼트')).includes('전신'));
  assert.deepEqual(partsToday([]), []);
});

test('오늘의 팁: 종목은 편마다 맨 먼저 적힌 것 하나로 본다', () => {
  const smith = [tip('smith', '이 스미스는 쑥쑥 올라가고 옆 스미스는 안 올라가요', ['상식'], ['스미스머신', '벤치프레스'])];
  assert.equal(pickTip(smith, ex('스미스머신 벤치프레스'), undefined, NONE, D)?.move, '스미스머신 벤치프레스');
  // 바벨로 하는 사람에게는 '오늘 할 벤치프레스'가 아니라 정보형으로
  assert.deepEqual(pickTip(smith, ex('벤치프레스'), undefined, NONE, D), { guide: smith[0] });
  // 앞의 낱말이 종목이 아니면 다음 낱말을 본다
  const arm = [tip('arm', '옆에선 팔이 큰데, 앞에서 보면 얇다면?', ['이두'], ['상완근', '팔운동', '해머컬'])];
  assert.equal(pickTip(arm, ex('해머컬'), undefined, NONE, D)?.move, '해머컬');
});

test('오늘의 팁: 줄여 적은 종목은 부위까지 맞아야 붙는다', () => {
  const move = (title: string, tags: string[], key: string, ...names: string[]) =>
    pickTip([tip('x', title, tags, [key])], ex(...names), undefined, NONE, D)?.move;
  assert.equal(move('벤치 100kg 가는 길', ['가슴'], '벤치', '벤치딥스', '벤치프레스'), '벤치프레스');
  assert.equal(move('벤치 100kg 가는 길', ['가슴'], '벤치', '벤치딥스'), undefined);
  assert.equal(move('데드리프트, 허리가 먼저 아프다면', ['등'], '데드', '데드버그', '플랭크'), undefined);
  // 이름을 다 적었거나 부위를 안 적은 편은 그대로 붙는다
  assert.equal(move('벤치딥스 내려가는 깊이', ['가슴'], '벤치딥스', '벤치딥스'), '벤치딥스');
  assert.equal(move('똑같이 100kg 스쿼트', ['상식'], '스쿼트', '바벨 스쿼트'), '바벨 스쿼트');
});

test('오늘의 팁: 해시태그 없이 올린 편은 제목에 나온 종목으로 맞춘다', () => {
  const picked = (title: string, ...names: string[]) => pickTip([tip('x', title, ['상식'])], ex(...names), undefined, NONE, D);
  assert.equal(picked('벤치 프레스, 바를 잡기 전에 절반이 결정됩니다.', '벤치프레스')?.move, '벤치프레스');
  assert.equal(picked('똑같이 100kg 스쿼트, 키 큰 사람이 더 힘들까요?', '바벨 스쿼트')?.move, '바벨 스쿼트');
  // 그 종목이 없는 날에는 부위로
  assert.equal(picked('똑같이 100kg 스쿼트, 키 큰 사람이 더 힘들까요?', '레그컬')?.part, '하체');
  // 다른 말에 묻은 글자는 종목이 아니다
  for (const title of ['다리가 왜 이런지 아세요?', '굿모닝, 일어나자마자 물 한 잔', '초보에서 스텝업하는 법']) {
    assert.deepEqual(picked(title, '런지', '스텝업'), { guide: tip('x', title, ['상식']) }, title);
  }
  assert.equal(picked('딥 스쿼트, 무릎에 나쁠까요?', '딥스 (가슴)', '바벨 스쿼트')?.move, '바벨 스쿼트');
});

test('오늘의 팁: 하루 동안 같은 편, 본 편은 되풀이하지 않고 정보형으로 — 다 봤을 때만 오래된 편으로', () => {
  const bench = ex('벤치프레스');
  const n = dayNumber(D);
  assert.equal(id(bench), 'bench');
  const shown: Record<string, number> = { bench: n };
  assert.equal(id(bench, { shown, opened: {} }, plus(0, 23)), 'bench');
  assert.equal(id(bench, { shown, opened: {} }, plus(1)), 'potato');
  shown.potato = n + 1;
  assert.equal(id(bench, { shown, opened: {} }, plus(1, 22)), 'potato');
  // 한참 뒤에도 처음 보는 편이 먼저다
  assert.equal(id(bench, { shown, opened: {} }, plus(40)), 'creatine');
  shown.creatine = n + 40;
  assert.equal(id(bench, { shown, opened: {} }, plus(41)), 'bench');
});

test('오늘의 팁: 열어 본 편은 그날만 남고 다시 권하지 않는다', () => {
  const bench = ex('벤치프레스');
  const n = dayNumber(D);
  assert.equal(id(bench, { shown: { bench: n }, opened: { bench: true } }, plus(0, 20)), 'bench');
  assert.equal(id(bench, { shown: { bench: n, potato: n + 1, creatine: n + 2 }, opened: { bench: true } }, plus(30)), 'potato');
});

test('오늘의 팁: 방금 올린 릴스가 오늘 운동에 맞으면 바로 바뀐다 — 안 맞으면 보던 편 그대로', () => {
  const memory: TipMemory = { shown: { bench: dayNumber(D) }, opened: {} };
  const at = new Date(D.getTime() + 3600_000).toISOString();
  const later = plus(0, 12);
  const fresh = [tip('new', '벤치프레스 발 위치', ['가슴'], ['벤치프레스'], at), ...LIST];
  assert.equal(id(ex('벤치프레스'), memory, later, undefined, fresh), 'new');
  // 바뀐 뒤에도 그날은 그대로
  assert.equal(id(ex('벤치프레스'), { ...memory, shown: { ...memory.shown, new: dayNumber(D) } }, plus(0, 22), undefined, fresh), 'new');
  const legs = [tip('new', '런지 무릎', ['하체'], ['런지'], at), ...LIST];
  assert.equal(id(ex('벤치프레스'), memory, later, undefined, legs), 'bench');
});

test('오늘의 팁: 하루에 두 편을 올려도 왔다 갔다 하지 않는다', () => {
  const at = (hour: number) => new Date(2026, 11, 30, hour).toISOString();
  const one = [tip('noon', '벤치프레스 발 위치', ['가슴'], ['벤치프레스'], at(12)), ...LIST];
  const two = [tip('six', '벤치프레스 손목', ['가슴'], ['벤치프레스'], at(18)), ...one];
  const bench = ex('벤치프레스');
  const shown: Record<string, number> = { noon: dayNumber(D) };
  assert.equal(id(bench, { shown, opened: {} }, plus(0, 13), undefined, one), 'noon');
  assert.equal(id(bench, { shown, opened: {} }, plus(0, 19), undefined, two), 'six');
  shown.six = dayNumber(D);
  assert.equal(id(bench, { shown, opened: {} }, plus(0, 20), undefined, two), 'six');
  // 처음 연 것이 두 편 다 올라온 뒤라면 — 새 편을 본 다음 앞의 편으로 되돌아가지 않는다
  assert.equal(id(bench, { shown: { six: dayNumber(D) }, opened: {} }, plus(0, 21), undefined, two), 'six');
});

test('오늘의 팁: 팁 모음에서 이미 열어 본 편은 새 편으로 권하지 않는다', () => {
  assert.equal(id(ex('벤치프레스'), { shown: {}, opened: { bench: true } }), 'potato');
});

test('오늘의 팁: 목표와 어긋나는 편 · 요일이 다른 편은 안 고른다', () => {
  const list = [
    tip('gain', '먹어도 안 찌는 멸치라면', ['상식'], ['멸치탈출', '벌크업']),
    tip('cut', '지방 빼는 상식 4개 전부 틀렸습니다.', ['상식'], ['지방연소', '다이어트']),
    tip('both', '벌크업과 다이어트를 같이 할 수 있을까', ['상식']),
  ];
  assert.equal(id([], NONE, D, undefined, list), 'gain');
  assert.equal(id([], NONE, D, 'cut', list), 'cut');
  assert.equal(id([], NONE, D, 'gain', list.slice(1)), 'both');

  const monday = [tip('monday', '월요일 가슴날인데, 벤치프레스에 자리가 없다면?', ['가슴']), ...LIST.filter((g) => g.ig !== 'bench')];
  assert.equal(id(ex('벤치프레스'), NONE, D, undefined, monday), 'potato'); // 수요일
  assert.equal(id(ex('벤치프레스'), NONE, plus(5), undefined, monday), 'monday'); // 1월 4일 월요일
});

test('오늘의 팁: 집에서 하는 날에는 헬스장 기구 이야기를 안 권한다 — 그 종목을 하는 사람은 빼고', () => {
  const list = [
    tip('press', '레그프레스 원판 100kg, 한쪽에만 꽂으면?', ['하체'], ['레그프레스']),
    tip('cable', '케이블 머신은 왜 다를까', ['상식'], ['케이블']),
    ...LIST,
  ];
  const seen: TipMemory = { shown: { squat: dayNumber(D) - 1 }, opened: {} };
  assert.equal(id(ex('바벨 스쿼트'), seen, D, undefined, list), 'press');
  assert.equal(id(ex('맨몸 스쿼트'), seen, D, undefined, list), 'tib');
  assert.equal(id(ex('플랭크'), NONE, D, undefined, list.slice(0, 3)), 'potato');
  // 덤벨 벤치프레스는 집에서도 한다
  assert.equal(id(ex('덤벨 벤치프레스'), NONE, D, undefined, list), 'bench');
});

test('오늘의 팁: 다 봤으면 안 열어 본 편 중 나온 지 가장 오래된 것 — 빈자리가 생기지 않는다', () => {
  const n = dayNumber(D);
  const shown = { potato: n - 3, bench: n - 6, squat: n - 1, tib: n - 2, home: n - 4, creatine: n - 5 };
  assert.equal(id(ex('벤치프레스'), { shown, opened: {} }), 'bench');
  assert.equal(id(ex('벤치프레스'), { shown, opened: { bench: true } }), 'creatine');
  const opened = Object.fromEntries(LIST.map((g) => [g.ig, true as const]));
  assert.equal(id(ex('벤치프레스'), { shown, opened }), 'bench');
});

test('오늘의 팁: 두 달 내내 돌려도 이틀 연속 같은 편이 없다 — 한 편만 끝까지 안 눌러도', () => {
  const days = [['벤치프레스', '딥스 (가슴)'], ['바벨로우'], ['바벨 스쿼트']].map((n) => ex(...n));
  for (const never of ['', ...LIST.map((g) => g.ig)]) {
    const memory: TipMemory = { shown: {}, opened: {} };
    let before = '';
    for (let i = 0; i < 60; i++) {
      const ig = id(days[i % 3], memory, plus(i))!;
      assert.notEqual(ig, before, `${never} ${i}일째`);
      memory.shown[ig] = dayNumber(plus(i));
      if (never && ig !== never) memory.opened[ig] = true;
      before = ig;
    }
  }
});

test('오늘의 팁: 종목 이름의 부위와 영상 부위 낱말이 어긋나지 않는다', () => {
  const words = new Set(EX.flatMap((e) => partsToday([e])));
  assert.deepEqual([...words].sort(), ['가슴', '등', '맨몸', '삼두', '어깨', '이두', '코어', '하체'].sort());
});

test('오늘 한 종목: 건너뛴 종목(0세트)과 다른 날 기록은 빼고 센다', () => {
  const ex = (id: string, sets: number) => ({ id, sets, volume: 0 });
  const logs = [
    { date: '2026-12-25', exercises: [ex('bench', 0), ex('latraise', 3)] },
    { date: '2026-12-25', exercises: [ex('squat', 4)] },
    { date: '2026-12-24', exercises: [ex('deadlift', 5)] },
  ];
  assert.deepEqual(doneIds(logs, '2026-12-25'), ['latraise', 'squat']);
  assert.deepEqual(doneIds(logs, '2026-12-26'), []);
});

test('날짜: 달력 하루마다 1씩 는다', () => {
  assert.equal(dayNumber(new Date(2026, 10, 29)) - dayNumber(new Date(2026, 10, 28, 23, 59)), 1);
});
