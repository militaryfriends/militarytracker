/**
 * 12/24 표기 훑기 — 종목 화면의 강도 설명 · 휴식이 그 사람의 처방과 어긋나던 것.
 *  · 위 줄은 '세트마다 3회 여유'(입문)인데 설명 글은 '2회 정도 남기세요'로 고정이었다
 *  · 입문에게 '마지막 세트는 한계까지 밀어도 좋습니다'는 위 줄과 반대 말이었다
 *  · '세트간 휴식'은 권장값만 보였다 — 운동 화면 타이머는 내가 맞춘 값으로 시작한다
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rirFor } from '../../data/coaching';
import { EX } from '../../data/exercises';
import { prescription } from '../prescription';

const heavy = EX.find((e) => e.rest >= 120 && !e.r.includes('초'))!;
const iso = EX.find((e) => e.rest < 120 && e.ppl !== 'core' && !e.r.includes('초'))!;
const timed = EX.find((e) => e.r.includes('초'))!;

test('강도 설명의 남길 횟수는 레벨별 처방과 같다(고중량 다관절)', () => {
  assert.ok(heavy && iso && timed);
  for (const lv of [1, 2, 3] as const) {
    const rx = prescription(heavy, lv);
    const note = rirFor(heavy, rx.rir).note;
    assert.match(note, new RegExp(`${rx.rir}회 정도 남기세요`), `레벨 ${lv}`);
  }
  // 값을 안 넘기면 예전 글(2회)
  assert.match(rirFor(heavy).note, /2회 정도 남기세요/);
});

test('고립 종목: 입문(여유 3회)에게는 한계까지 밀라고 하지 않는다', () => {
  const easy = rirFor(iso, prescription(iso, 1).rir).note;
  assert.match(easy, /3회 정도 남기고/);
  assert.doesNotMatch(easy, /한계까지 밀어도/);
  // 중급 · 상급은 마지막 세트를 한계 가까이
  assert.match(rirFor(iso, prescription(iso, 2).rir).note, /마지막 세트는 한계 가까이 가도 좋습니다/);
  assert.match(rirFor(iso, prescription(iso, 3).rir).note, /마지막 세트는 한계 가까이 가도 좋습니다/);
});

test('휴식 2분 미만 종목을 고립 종목이라 부르지 않는다 — 푸시업 · 덤벨로우 같은 다관절도 여기로 온다(12/24 에뮬레이터)', () => {
  for (const e of EX) {
    for (const lv of [1, 2, 3] as const) {
      assert.doesNotMatch(rirFor(e, prescription(e, lv).rir).note, /고립 종목/, e.id);
    }
  }
});

test('시간 종목 설명은 레벨과 상관없이 같다', () => {
  assert.equal(rirFor(timed, 3).note, rirFor(timed, 1).note);
});

test('종목 화면: 설명은 처방의 여유 횟수로, 휴식은 내가 맞춘 값으로', () => {
  const src = readFileSync('app/exercise/[exerciseId].tsx', 'utf8');
  assert.match(src, /rirFor\(e, rx\.rir\)/);
  // 권장값은 처방의 휴식(rx.rest = recRest(e, 수준)) — 수준이 빠지면 입문이 상급만큼 쉰다(12/25)
  assert.match(src, /restFor\(restPrefs, e\.id, rx\.rest\)/);
  // 훅은 '종목을 찾을 수 없습니다' 이른 반환보다 앞에 있어야 한다
  assert.ok(src.indexOf('useRestPrefs()') < src.indexOf('const e = exById('));
});

test('사전: 새 문장이 영어 · 일본어 · 중국어에 있고 {rir} 자리가 맞다', () => {
  const keys = [
    '고중량 다관절 종목이라 실패 직전까지 가지 말고 {rir}회 정도 남기세요. 자세가 무너지는 시점이 곧 한계입니다.',
    '고중량 다관절 종목보다 회복 부담이 적은 종목입니다. 지금은 동작을 익히는 단계라 {rir}회 정도 남기고, 익숙해지면 마지막 세트는 한계 가까이 가도 좋습니다.',
  ];
  for (const lang of ['en', 'ja', 'zh']) {
    const dict = JSON.parse(readFileSync(`src/i18n/${lang}/data.json`, 'utf8')) as Record<string, string>;
    for (const k of keys) {
      assert.ok(typeof dict[k] === 'string' && dict[k].includes('{rir}'), `${lang}: ${k.slice(0, 20)}`);
    }
    assert.equal(dict['고중량 다관절 종목이라 실패 직전까지 가지 말고 2회 정도 남기세요. 자세가 무너지는 시점이 곧 한계입니다.'], undefined, lang);
  }
});

test('종목 화면 숫자 칸: 반복 수는 한 줄(좁은 폰에서 끝 글자만 떨어지지 않게)', () => {
  const src = readFileSync('app/exercise/[exerciseId].tsx', 'utf8');
  assert.match(src, /style=\{s\.specVal\} numberOfLines=\{1\} adjustsFontSizeToFit/);
  assert.match(src, /width < 350 && s\.specTight/);
});
