/**
 * 다시 계산할 때 지난 체크인에서 이어 간다(12/29) — 13%까지 와서 100%를 채운 사람이 '다음 몸 시작하기'를 누르면
 * 키 · 체중 식으로 돌아가 체지방 19%라고 했다. 홈에서 보던 숫자와 다음 화면의 숫자가 같아야 한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeBody, type AnalysisInput } from '../bodyAnalysis';
import { estimateBodyComp, updateComp } from '../bodyComp';
import { buildAnalysisInput, carryOf, draftAccuracy } from '../../components/onboard/draftInput';
import type { DraftCarry } from '../../stores/onboardDraft';
import type { UserProfile } from '../../types';

// 서버도 이어 온 몸을 읽어야 카드와 시작한 프로젝트가 같은 몸이다
test('배선: 다시 하기가 홈의 지금 몸을 넘기고, 서버가 그것을 읽는다', () => {
  const read = (f: string) => readFileSync(f, 'utf8');
  const flow = read('src/components/onboard/OnboardFlow.tsx');
  assert.match(flow, /at\?\.latest\s*\n\s*\? \{ sex: pj\.input\.sex[^}]*at\.nowComp\.bfPct/);
  assert.match(flow, /carry && !resume \? \{ bodyWay: 'keep' as const \}/);
  assert.match(read('functions/src/bodyProject.ts'), /carryFits\(kg, weightKg\)\) out\.from = /);
  // 100% 를 채운 프로젝트를 '그만둠'으로 닫지 않는다
  assert.match(read('functions/src/index.ts'), /status: d\.get\('reachedAt'\) \? 'done' : 'abandoned'/);
});

const base: AnalysisInput = { sex: 'male', age: 29, heightCm: 174, weightKg: 72.1, level: 1, days: 3, env: 'gym', food: 'convenience' };
const from = { bfPct: 13.44, weightKg: 72.1, accuracy: 'basic' as const };
const profile: UserProfile = { sex: 'male', age: '29', height: '174', weight: '72.1', goal: 'muscle', env: 'gym', days: 3, level: 1, food: 'convenience', allergy: '' };
const inbody = { on: false, bf: '', smm: '', date: '2028-01-20' };
const carry: DraftCarry = { ...from, sex: 'male', heightCm: 174 };
const draft = (p: Partial<UserProfile> = {}) => ({ profile: { ...profile, ...p }, waist: '', inbody, bodyWay: 'keep' as const, carry });

test('이어 가면 체지방이 그대로다(키 · 체중 식은 19%)', () => {
  assert.ok(estimateBodyComp(base).bfPct > 18);
  assert.ok(Math.abs(analyzeBody({ ...base, from }).comp.bfPct - 13.44) < 1e-5);
});

test('그사이 체중이 달라졌으면 체크인과 같은 식으로 나눈다', () => {
  const fmKg = (72.1 * 13.44) / 100;
  const want = updateComp({ bfPct: 13.44, fmKg, ffmKg: 72.1 - fmKg, nffmi: 0, src: 'weight', accuracy: 'basic' }, 174, 74);
  assert.deepEqual(estimateBodyComp({ ...base, weightKg: 74, from }), want);
});

test('새로 잰 허리 · 인바디가 있으면 그것이 먼저다', () => {
  assert.equal(estimateBodyComp({ ...base, waistCm: 80, from }).src, 'rfm');
  assert.equal(estimateBodyComp({ ...base, inbody: { bfPct: 15, smmKg: 34, date: '2028-01-20' }, from }).bfPct, 15);
});

test('이어서를 골랐을 때만, 남아 있던 옛 허리는 쓰지 않는다', () => {
  assert.deepEqual(buildAnalysisInput({ ...draft(), waist: '92' }).from, from);
  assert.equal(buildAnalysisInput({ ...draft(), waist: '92' }).waistCm, undefined);
  assert.equal(buildAnalysisInput({ ...draft(), bodyWay: 'none' }).from, undefined);
  assert.equal(draftAccuracy({ ...draft(), carry: { ...carry, accuracy: 'high' } }), 'high');
});

test('성별 · 키가 다르거나 체중이 5kg 넘게 벌어지면 잇지 않는다', () => {
  assert.deepEqual(carryOf(draft()), from);
  assert.equal(carryOf(draft({ height: '180' })), null);
  assert.equal(carryOf(draft({ sex: 'female' })), null);
  assert.equal(carryOf(draft({ weight: '78' })), null);
  assert.equal(buildAnalysisInput(draft({ weight: '78' })).from, undefined);
});
