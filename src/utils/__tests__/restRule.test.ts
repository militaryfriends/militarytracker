/**
 * 종목별 권장 휴식(12/23) — src/utils/restRule.ts. 종목 표의 크기 구분은 그대로, 값만 연구 범위로.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EX as EXERCISES, exById } from '../../data/exercises';
import { REC_REST_MAX, REC_REST_MIN, recRest } from '../restRule';
import { prescription } from '../prescription';

const rec = (id: string) => {
  const e = exById(id);
  assert.ok(e, id);
  return recRest(e);
};

test('큰 프리웨이트 다관절 — 2분 30초 ~ 3분', () => {
  assert.equal(rec('deadlift'), 180);
  assert.equal(rec('backsquat'), 180);
  assert.equal(rec('militarypress'), 180);
  assert.equal(rec('bench'), 150);
  assert.equal(rec('bbrow'), 150);
  assert.equal(rec('ohp'), 150);
  assert.equal(rec('pullup'), 150);
});

test('그 밖 프리웨이트 · 맨몸 다관절 — 2분', () => {
  assert.equal(rec('dbbench'), 120);
  assert.equal(rec('dbshoulderpress'), 120);
  assert.equal(rec('bulgarian'), 120);
  assert.equal(rec('dipschest'), 120);
});

test('머신 · 케이블 · 스미스 — 1분 30초 ~ 2분(통화: "머신은 1분~1분 30초", 무거운 하체 머신만 2분)', () => {
  assert.equal(rec('latpull'), 90);
  assert.equal(rec('cablerow'), 90);
  assert.equal(rec('smithbench'), 90);
  assert.equal(rec('smithshoulderpress'), 90);
  assert.equal(rec('legpress'), 120);
  assert.equal(rec('hacksquat'), 120);
  assert.equal(rec('seatedrowmc'), 75);
});

test('단관절 · 가벼운 종목 — 1분 ~ 1분 30초', () => {
  assert.equal(rec('bbcurl'), 90);
  assert.equal(rec('onearmcablecurl'), 75);
  assert.equal(rec('pushup'), 60);
  assert.equal(rec('inclinepushup'), 75);
});

test('모든 종목 — 1~3분 안, 15초 단위, 표 값보다 짧아지지 않는다, 표의 크기 순서를 뒤집지 않는다', () => {
  for (const e of EXERCISES) {
    const v = recRest(e);
    assert.ok(v >= REC_REST_MIN && v <= REC_REST_MAX, `${e.id} ${v}`);
    assert.equal(v % 15, 0, e.id);
    assert.ok(v >= e.rest, `${e.id} ${e.rest} → ${v}`);
    assert.ok(v - e.rest <= 30, `${e.id} ${e.rest} → ${v}`);
  }
  // 같은 기구 묶음 안에서는 표에서 더 크게 본 종목이 더 짧게 쉬지 않는다
  for (const a of EXERCISES) for (const b of EXERCISES) {
    if (a.part === 'abs' || b.part === 'abs' || a.eq.join() !== b.eq.join()) continue;
    if (a.rest > b.rest) assert.ok(recRest(a) >= recRest(b), `${a.id} ${b.id}`);
  }
});

test('복근 · 코어는 표 값 그대로(최소 1분)', () => {
  for (const e of EXERCISES.filter((x) => x.part === 'abs')) assert.equal(recRest(e), Math.max(60, e.rest), e.id);
});

test('평균이 지나치게 늘지 않는다 — 운동 시간 어림이 크게 흔들리지 않게', () => {
  const before = EXERCISES.reduce((a, e) => a + e.rest, 0) / EXERCISES.length;
  const after = EXERCISES.reduce((a, e) => a + recRest(e), 0) / EXERCISES.length;
  assert.ok(after > before, `${before} → ${after}`);
  assert.ok(after - before <= 20, `${before} → ${after}`);
});

test('처방 · 저장소 · 종목 화면이 권장 휴식을 쓴다 — 상급 세트 +1 판정은 표 값 그대로', () => {
  const bench = exById('bench');
  const dbbench = exById('dbbench');
  assert.ok(bench && dbbench);
  assert.equal(prescription(bench, 2).rest, 150);
  // 표 값 120 이상만 상급에서 세트 +1 — 권장 휴식이 2분으로 오른 덤벨 벤치(표 90)는 그대로
  assert.equal(prescription(bench, 3).sets, bench.s + 1);
  assert.equal(prescription(dbbench, 3).sets, dbbench.s);
  const store = readFileSync('src/stores/appStore.ts', 'utf8');
  // 세트 완료로 시작하는 휴식 · ±15초의 기준값 두 곳
  assert.equal((store.match(/recRestOf\(/g) ?? []).length, 2);
  assert.doesNotMatch(store, /exById\([a-zA-Z]+\)\?\.rest/);
  const page = readFileSync('app/exercise/[exerciseId].tsx', 'utf8');
  assert.match(page, /rx\.rest/);
  assert.match(readFileSync('src/utils/prescription.ts', 'utf8'), /rest: recRest\(e, level\)/);
});
