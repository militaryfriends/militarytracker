/**
 * 운동 기록 숫자판(12/23) — 시스템 키보드 대신 화면 안 숫자판. 계산(src/utils/setPad.ts)만 시험한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PAD_MIN_MEDIA, nextCell, padMediaSize, padPress, padStep, padSteps, padTidy, setHint, wheelIdx, wheelMove, wheelSpec, wheelVal,
  type PadKey, type PadSet,
} from '../setPad';
import { sessionBackAction } from '../sessionBack';

const type = (start: string, keys: string, field: 'w' | 'r', fresh = true): string => {
  let v = start;
  let f = fresh;
  for (const k of keys.split('')) {
    const key = (k === '<' ? 'back' : k) as PadKey;
    v = padPress(v, key, field, f);
    if (!(key === '.' && field === 'r')) f = false;
  }
  return v;
};

test('숫자 누르기 — 막 고른 칸은 첫 숫자가 있던 값을 갈아끼운다', () => {
  assert.equal(type('80', '75', 'w'), '75');
  assert.equal(type('80', '5', 'w', false), '805');
  assert.equal(type('', '100', 'w'), '100');
  assert.equal(type('12', '8', 'r'), '8');
});

test('소수점 — 무게만, 한 번만, 소수 둘째 자리까지', () => {
  assert.equal(type('', '62.5', 'w'), '62.5');
  assert.equal(type('', '.5', 'w'), '0.5');
  assert.equal(type('', '1.2.5', 'w'), '1.25');
  assert.equal(type('', '1.255', 'w'), '1.25');
  assert.equal(type('', '1.5', 'r'), '15');
  // 횟수 칸의 소수점은 '막 고른 칸' 상태를 쓰지 않는다 — 다음 숫자가 여전히 갈아끼운다
  assert.equal(type('10', '.8', 'r'), '8');
  assert.equal(padPress('62,5', '5', 'w', false), '62.55');
});

test('자릿수 — 무게 정수 3자리 · 횟수 3자리, 앞의 0 은 갈아끼운다', () => {
  assert.equal(type('', '1234', 'w'), '123');
  assert.equal(type('', '1234', 'r'), '123');
  assert.equal(type('', '05', 'w'), '5');
  assert.equal(type('', '0.5', 'w'), '0.5');
});

test('지우기 — 막 고른 칸은 통째로, 치던 중이면 한 글자', () => {
  assert.equal(padPress('80', 'back', 'w', true), '');
  assert.equal(padPress('80', 'back', 'w', false), '8');
  assert.equal(type('', '62.5<<', 'w'), '62');
  assert.equal(padPress('', 'back', 'r', false), '');
});

test('칸 정리 — 끝의 점 · 0 을 지우고, 0 은 빈 칸', () => {
  assert.equal(padTidy('62.'), '62');
  assert.equal(padTidy('62.50'), '62.5');
  assert.equal(padTidy('0'), '');
  assert.equal(padTidy('0.'), '');
  assert.equal(padTidy(''), '');
  assert.equal(padTidy(' 80 '), '80');
  assert.equal(padTidy('62,5'), '62.5');
});

test('걸음(±) — 빈 칸은 흐린 값에서 시작, 0 아래로 안 내려간다', () => {
  assert.equal(padStep('80', '', 2.5, 'w'), '82.5');
  assert.equal(padStep('', '80', -5, 'w'), '75');
  assert.equal(padStep('', '', 2.5, 'w'), '2.5');
  assert.equal(padStep('2.5', '', -5, 'w'), '');
  assert.equal(padStep('10', '', 1, 'r'), '11');
  assert.equal(padStep('', '12', -1, 'r'), '11');
  assert.equal(padStep('999', '', 5, 'w'), '999.99');
  assert.equal(padStep('999', '', 1, 'r'), '999');
  // 0.1 + 0.2 같은 끝자리 오차가 남지 않는다
  assert.equal(padStep('62.5', '', 2.5, 'w'), '65');
  assert.equal(padStep('1.25', '', 1.25, 'w'), '2.5');
});

test('걸음 버튼 — 무게는 기구 걸음과 두 배, 횟수 ±1, 버티는 종목 ±5 · ±10초', () => {
  assert.deepEqual(padSteps('w', false, 2.5), [-5, -2.5, 2.5, 5]);
  assert.deepEqual(padSteps('w', false, 5), [-10, -5, 5, 10]);
  assert.deepEqual(padSteps('r', false, 2.5), [-1, 1]);
  assert.deepEqual(padSteps('r', true, 2.5), [-10, -5, 5, 10]);
});

test('[다음] — 무게 → 횟수 → 다음 세트 첫 칸, 마지막 횟수면 닫는다', () => {
  assert.deepEqual(nextCell(0, 'w', 3, true), { si: 0, f: 'r' });
  assert.deepEqual(nextCell(0, 'r', 3, true), { si: 1, f: 'w' });
  assert.deepEqual(nextCell(0, 'r', 3, false), { si: 1, f: 'r' });
  assert.equal(nextCell(2, 'r', 3, true), null);
});

const S = (w = '', r = '', done = false): PadSet => ({ w, r, done });

test('흐린 값 — 지난 기록 그대로(오늘 아무것도 안 바꿨을 때)', () => {
  const refs = [{ w: 80, r: 10 }, { w: 80, r: 9 }, { w: 80, r: 8 }];
  const sets = [S(), S(), S()];
  assert.deepEqual(setHint(sets, refs, 0, 'w'), { v: '80', today: false });
  assert.deepEqual(setHint(sets, refs, 2, 'r'), { v: '8', today: false });
  // 지난번과 같은 무게로 끝낸 세트는 뒤를 바꾸지 않는다
  assert.deepEqual(setHint([S('80', '10', true), S(), S()], refs, 1, 'w'), { v: '80', today: false });
});

test('흐린 값 — 오늘 앞 세트 무게를 바꾸면 남은 세트가 따라온다("1세트를 85로 하면 남은 세트도 85")', () => {
  const refs = [{ w: 80, r: 10 }, { w: 80, r: 9 }, { w: 80, r: 8 }];
  const sets = [S('85'), S(), S()];
  assert.deepEqual(setHint(sets, refs, 1, 'w'), { v: '85', today: true });
  assert.deepEqual(setHint(sets, refs, 2, 'w'), { v: '85', today: true });
  // 횟수는 따라오지 않는다 — 지난번 그 세트의 횟수
  assert.deepEqual(setHint([S('85', '12'), S(), S()], refs, 1, 'r'), { v: '9', today: false });
  // 중간에 낮추면 그 뒤는 낮춘 무게(가장 가까운 앞 세트)
  const mid = [S('85', '10', true), S('85', '9', true), S('70'), S()];
  assert.deepEqual(setHint(mid, [...refs, { w: 80, r: 8 }], 3, 'w'), { v: '70', today: true });
  // 치는 중('8' → '85')에도 그때그때 값을 따른다 — 따로 기억하는 상태가 없다
  assert.deepEqual(setHint([S('8'), S(), S()], refs, 1, 'w'), { v: '8', today: true });
});

test('흐린 값 — 지난번 세트마다 무게가 달랐던 종목(피라미드)은 잇지 않는다', () => {
  const refs = [{ w: 60, r: 12 }, { w: 70, r: 10 }, { w: 80, r: 8 }];
  const sets = [S('65'), S(), S()];
  assert.deepEqual(setHint(sets, refs, 1, 'w'), { v: '70', today: false });
  assert.deepEqual(setHint(sets, refs, 2, 'w'), { v: '80', today: false });
});

test('흐린 값 — 지난 기록이 없으면(처음 하는 종목 · 추가한 세트) 오늘 앞 세트를 이어받는다', () => {
  assert.deepEqual(setHint([S(), S()], null, 0, 'w'), { v: '', today: false });
  assert.deepEqual(setHint([S('40', '12', true), S()], null, 1, 'w'), { v: '40', today: true });
  assert.deepEqual(setHint([S('40', '12', true), S()], undefined, 1, 'r'), { v: '12', today: true });
  // 지난번 3세트였는데 오늘 4세트째를 추가했다
  const refs = [{ w: 80, r: 10 }, { w: 80, r: 9 }, { w: 80, r: 8 }];
  const four = [S('80', '10', true), S('80', '9', true), S('80', '8', true), S()];
  assert.deepEqual(setHint(four, refs, 3, 'w'), { v: '80', today: true });
  assert.deepEqual(setHint(four, refs, 3, 'r'), { v: '8', today: true });
  // 맨몸 종목(무게 0)의 지난 기록은 무게 힌트가 없다
  assert.deepEqual(setHint([S(), S()], [{ w: 0, r: 15 }, { w: 0, r: 12 }], 1, 'w'), { v: '', today: false });
  assert.deepEqual(setHint([S(), S()], [{ w: 0, r: 15 }, { w: 0, r: 12 }], 1, 'r'), { v: '12', today: false });
});

test('숫자판이 떴을 때 영상 — 보통 폰은 보이고, 작은 폰만 접는다', () => {
  // iPhone 15(393×852, 위 59 · 아래 34) · 갤럭시(360×780, 위 24 · 아래 24) · iPhone SE(375×667, 위 20)
  assert.ok(padMediaSize(393, 852, 93) >= 180, String(padMediaSize(393, 852, 93)));
  assert.ok(padMediaSize(360, 780, 48) >= PAD_MIN_MEDIA, String(padMediaSize(360, 780, 48)));
  assert.ok(padMediaSize(375, 667, 20) < PAD_MIN_MEDIA, String(padMediaSize(375, 667, 20)));
  // 큰 화면에서도 폭 · 높이의 26% 를 넘지 않는다
  assert.ok(padMediaSize(430, 932, 93) <= Math.round(932 * 0.26));
});

test('안드로이드 뒤로 가기 — 고르기 시트 → 숫자판 → 저장 중 → 나가기 확인 순서', () => {
  assert.equal(sessionBackAction({ picker: true, pad: true, saving: false }), 'closePicker');
  assert.equal(sessionBackAction({ picker: false, pad: true, saving: false }), 'closePad');
  assert.equal(sessionBackAction({ picker: false, pad: true, saving: true }), 'closePad');
  assert.equal(sessionBackAction({ picker: false, pad: false, saving: true }), 'ignore');
  assert.equal(sessionBackAction({ picker: false, saving: false }), 'askClose');
});

test('굴림자 눈금 — 종목 기구와 칸에 맞춘 걸음', () => {
  // 바벨 · 머신 · 케이블: 2.5kg 씩 400kg 까지, 10kg 마다 숫자
  for (const eq of [['bb'], ['mc'], ['cb', 'mc'], ['bb', 'db'], ['sm'], undefined, []]) {
    const sp = wheelSpec('w', false, eq);
    assert.equal(sp.step, 2.5);
    assert.equal(wheelVal(sp.count - 1, sp), '400');
    assert.equal(sp.major * sp.step, 10);
  }
  // 덤벨만: 0.5kg 씩 100kg 까지(7.5 · 12.5kg 가 눈금에 있다), 5kg 마다 숫자
  const db = wheelSpec('w', false, ['db']);
  assert.equal(db.step, 0.5);
  assert.equal(wheelVal(db.count - 1, db), '100');
  assert.equal(wheelVal(wheelIdx(12.5, db), db), '12.5');
  assert.equal(wheelVal(wheelIdx(7, db), db), '7');
  // 횟수 1회씩 100회, 버티기 5초씩 10분
  const r = wheelSpec('r', false, ['bb']);
  assert.deepEqual([r.step, wheelVal(r.count - 1, r)], [1, '100']);
  const t = wheelSpec('r', true, ['bw']);
  assert.deepEqual([t.step, wheelVal(t.count - 1, t), t.major * t.step], [5, '600', 30]);
});

test('굴림자 눈금 번호 ↔ 값 — 눈금 사이 값은 가까운 눈금, 범위 밖은 끝 눈금, 끝자리 오차 없음', () => {
  const sp = wheelSpec('w', false, ['bb']);
  assert.equal(wheelIdx(80, sp), 32);
  assert.equal(wheelVal(32, sp), '80');
  assert.equal(wheelVal(25, sp), '62.5');
  assert.equal(wheelIdx(77, sp), 31); // 77 → 가장 가까운 77.5 눈금(굴리기 전에는 값을 바꾸지 않는다 — SetWheel)
  assert.equal(wheelIdx(0, sp), 0);
  assert.equal(wheelIdx(-5, sp), 0);
  assert.equal(wheelIdx(999, sp), sp.count - 1);
  assert.equal(wheelIdx(NaN, sp), 0);
  assert.equal(wheelVal(-3, sp), '0');
  const db = wheelSpec('w', false, ['db']);
  for (let i = 0; i < db.count; i++) assert.match(wheelVal(i, db), /^\d+(\.5)?$/);
});

test('굴림자 끌기 — 눈금 사이에서 떨려도 숫자가 앞뒤로 바뀌지 않고, 멈춘 값은 그 눈금이다(12/26 아이폰)', () => {
  const sp = wheelSpec('r', false, null);
  // 11.5 근처의 떨림: 한 번도 안 바뀐다 / 이미 12 로 넘어갔으면 12 그대로
  for (const start of [11, 12]) {
    let at = start;
    for (const p of [11.48, 11.52, 11.46, 11.55, 11.49, 11.51]) { at = wheelMove(p, at, sp); assert.equal(at, start); }
  }
  // 천천히 · 빠르게 굴려도 눈금에 멈추면 그 값
  for (const step of [0.03, 0.4, 2.7]) {
    let at = 11;
    for (let p = 11; p < 30; p += step) { const n = wheelMove(p, at, sp); assert.ok(n >= at); at = n; }
    assert.equal(wheelMove(30, at, sp), 30);
  }
  // 끝을 넘겨 당겨도 범위 안, 이상한 값은 무시
  assert.equal(wheelMove(-2.4, 3, sp), 0);
  assert.equal(wheelMove(sp.count + 5, 90, sp), sp.count - 1);
  assert.equal(wheelMove(NaN, 7, sp), 7);
});

test('굴림자는 끄는 중에 화면이 자리를 되돌리지 않는다 — contentOffset 은 처음 값 하나로 고정', () => {
  const w = readFileSync('src/components/session/SetWheel.tsx', 'utf8');
  assert.match(w, /const \[startX\] = useState\(idx0 \* WHEEL_TICK\);/);
  assert.match(w, /contentOffset=\{\{ x: startX, y: 0 \}\}/);
  assert.equal(w.split('contentOffset={').length - 1, 1);
  assert.doesNotMatch(w, /animated: true/);
  // 밖에서 바뀐 값은 끄는 중이 아닐 때만 따라간다
  assert.match(w, /if \(dragging\.current \|\| want\.current === at\.current\) return;/);
});

test('운동 화면은 세트 칸에 시스템 키보드를 쓰지 않는다 — 입력칸(TextInput)은 종목 찾기 하나뿐', () => {
  const src = readFileSync('src/components/SessionPlayer.tsx', 'utf8');
  assert.equal((src.match(/<TextInput\b/g) ?? []).length, 1);
  assert.doesNotMatch(src, /keyboardType=/);
  assert.match(src, /<SetPad\b/);
  // 기본은 굴림자, 숫자판은 [숫자로 입력] 뒤에
  assert.match(src, /<SetWheel\b/);
  assert.match(src, /padCell\.keys \? \(\s*<SetPad/);
});
