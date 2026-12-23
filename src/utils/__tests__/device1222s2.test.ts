/**
 * 12/22 실기기(에뮬레이터) 테스트 S2 — 엔진 · 표시 판정 단위 시험(mtr jobs/app_device_qa/rounds/r03).
 *  ① 성장기 + 살이 붙기 쉬운 몸의 벌크업은 시작 불가(최대 감량과 같은 방식), 벌크업 문구가 옆 린매스업 카드와 맞게
 *  ② 증량이 작은 이유 문구가 근육 판정과 모순 없게
 *  ③ 관리자 통과일 때 '구독 중이라'를 말하지 않는다
 *  ④ 같은 날 다시 넣은 체중은 앱이 남긴 그날 기록을 고친다
 *  ⑤ 운동 중 뒤로 가기 = 나가기 확인
 *  ⑦ 다시 하기에서 미리 채운 허리 · 기구 · 빼고 싶은 음식
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBody, type AnalysisInput } from '../bodyAnalysis';
import { YOUTH_BULK_REASON, YOUTH_FAST_CUT_REASON, youthBulkBlocked } from '../projection';
import { muscleAmountOf } from '../../components/body/format';
import { PRO_START_ADMIN, PRO_START_SUB, proStartLine } from '../proStartLine';
import { profileWeightToReplace } from '../weightEdit';
import { sessionBackAction } from '../sessionBack';
import { prevKept, staleSeedWaist } from '../../components/onboard/draftInput';
import type { Subscription, UserProfile, WeightRecord } from '../../types';

const today = new Date().toISOString().slice(0, 10);
const B: AnalysisInput = {
  sex: 'male', age: 16, heightCm: 170, weightKg: 85, level: 1, days: 2, env: 'home', food: 'convenience',
  inbody: { bfPct: 33, smmKg: 27, date: today },
};
const card = (i: AnalysisInput, s: string) => analyzeBody(i).projects.find((c) => c.strategy === s)!;

test('① 16세 체지방 33% — 벌크업 · 최대 감량 막힘, 추천은 시작할 수 있는 카드', () => {
  const bulk = card(B, 'bulk');
  assert.equal(bulk.fit.block, true);
  assert.equal(bulk.fit.reason, YOUTH_BULK_REASON);
  assert.equal(card(B, 'cut_fast').fit.block, true);
  assert.equal(card(B, 'cut_fast').fit.reason, YOUTH_FAST_CUT_REASON);
  const rec = analyzeBody(B).projects.find((c) => c.recommended)!;
  assert.ok(!rec.fit.block, rec.strategy);
  // 린매스업(천천히 증량)은 어른과 같은 규칙 — 흐림 + 이유, 시작은 열림
  const lean = card(B, 'leanmass');
  assert.equal(lean.fit.ok, false);
  assert.ok(!lean.fit.block);
  // 같은 몸 25세 — 벌크업은 경고만(어른은 고를 수 있다)
  const adult = card({ ...B, age: 25 }, 'bulk');
  assert.equal(adult.fit.ok, false);
  assert.ok(!adult.fit.block);
});

test('① 벌크업 문구 — 린매스업 카드가 "감량 먼저"인 몸(F4 이상)에서는 린매스업을 권하지 않는다', () => {
  for (const i of [B, { ...B, age: 25 }, { ...B, age: 40, inbody: undefined, weightKg: 100 }]) {
    const cards = analyzeBody(i).projects;
    const lean = cards.find((c) => c.strategy === 'leanmass')!;
    const bulk = cards.find((c) => c.strategy === 'bulk')!;
    if (lean.fit.reason === '지금은 감량 먼저가 빠릅니다') assert.ok(!/린매스업/.test(bulk.fit.reason ?? ''), bulk.fit.reason);
  }
  // r03 B 몸(체지방 33%) 25세 — 두 카드가 같은 말: 감량 먼저
  const ad = analyzeBody({ ...B, age: 25 }).projects;
  assert.equal(ad.find((c) => c.strategy === 'leanmass')!.fit.reason, '지금은 감량 먼저가 빠릅니다');
  assert.equal(ad.find((c) => c.strategy === 'bulk')!.fit.reason, '지금은 살이 더 붙기 쉬워요. 감량을 먼저 권해요');
  // F3(남 17% 근처) 어른 — 린매스업 카드는 열려 있으니 '감량이나 린매스업' 그대로
  const f3 = analyzeBody({ ...B, age: 30, inbody: { bfPct: 18, smmKg: 33, date: today }, weightKg: 75 }).projects;
  assert.ok(f3.find((c) => c.strategy === 'leanmass')!.fit.ok);
  assert.match(f3.find((c) => c.strategy === 'bulk')!.fit.reason ?? '', /린매스업을 권해요/);
});

test('① 성장기 막힘 범위 — 마른 몸 · 저체중 · 18세는 벌크업을 막지 않는다', () => {
  const thin = analyzeBody({ ...B, inbody: undefined, weightKg: 52, heightCm: 175 }).projects.find((c) => c.strategy === 'bulk')!;
  assert.ok(!thin.fit.block, thin.fit.reason);
  assert.equal(youthBulkBlocked('male', analyzeBody({ ...B, age: 18 }).comp, 18, 170), false);
  assert.equal(youthBulkBlocked('male', analyzeBody(B).comp, 16, 170), true);
  assert.equal(card({ ...B, age: 18 }, 'bulk').fit.block ?? false, false);
});

test('② 150cm · 40kg 여성(근육 적은 편 · 상급) — 증량 문구가 "근육이 많은 편"이라고 하지 않는다', () => {
  const D: AnalysisInput = { sex: 'female', age: 22, heightCm: 150, weightKg: 40, waistCm: 60, level: 3, days: 5, env: 'gym', food: 'convenience' };
  const a = analyzeBody(D);
  const amount = muscleAmountOf(a.projects[0].track[0].cell);
  for (const c of a.projects.filter((x) => x.strategy === 'leanmass' || x.strategy === 'bulk')) {
    if (!c.fit.note) continue;
    if (amount === '적은 편' || amount === '보통') assert.ok(!/근육량이 많은/.test(c.fit.note), c.fit.note);
  }
  const lean = a.projects.find((c) => c.strategy === 'leanmass')!;
  assert.match(lean.fit.note ?? '', /운동 경력이 쌓일수록 근육이 천천히 붙어서 \d+개월에 \+[\d.]+kg 정도예요/);
  // 같은 몸 입문자면 증량이 작지 않아 문구가 없다
  assert.equal(analyzeBody({ ...D, level: 1 }).projects.find((c) => c.strategy === 'leanmass')!.fit.note, undefined);
});

test('② 근육이 많은 몸은 예전 문구 그대로(근육량 많은 편 이상일 때만)', () => {
  const M: AnalysisInput = { sex: 'male', age: 30, heightCm: 178, weightKg: 88, level: 3, days: 5, env: 'gym', food: 'self', inbody: { bfPct: 12, smmKg: 44, date: today } };
  const a = analyzeBody(M);
  const lean = a.projects.find((c) => c.strategy === 'leanmass')!;
  assert.match(lean.fit.note ?? '', /이미 근육량이 많은 편이라/);
  assert.ok(['많은 편', '많음', '아주 많음'].includes(muscleAmountOf(a.projects[0].track[0].cell)));
});

test('③ 목표 화면 한 줄 — 관리자 통과면 관리자, 진짜 구독이면 구독(권한 판정은 그대로)', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  const expired = { tier: 'pro', status: 'expired', expiresAt: '2026-12-01T00:00:00Z', source: 'play', productId: 'mt_pro_monthly' } as unknown as Subscription;
  const active = { tier: 'pro', status: 'active', expiresAt: '2027-01-30T00:00:00Z', source: 'play', productId: 'mt_pro_monthly' } as unknown as Subscription;
  assert.equal(proStartLine(expired, true, now), PRO_START_ADMIN);
  assert.equal(proStartLine(null, true, now), PRO_START_ADMIN);
  assert.equal(proStartLine(active, true, now), PRO_START_SUB);
  assert.equal(proStartLine(active, false, now), PRO_START_SUB);
  assert.ok(!/구독/.test(PRO_START_ADMIN));
});

test('④ 같은 날 다시 넣은 체중 — 그날 가장 최근이 앱의 프로필 기록이면 그걸 고친다, 직접 · 건강 앱 기록은 건드리지 않는다', () => {
  const T = '2026-12-22';
  const w = (kg: number, at: string, src?: WeightRecord['src'], date = T, userId = 'u'): WeightRecord =>
    ({ id: `id-${at}`, userId, date, kg, createdAt: `${date}T${at}:00.000Z`, ...(src ? { src } : {}) });
  assert.equal(profileWeightToReplace([], 'u', T), null);
  const p1 = w(58, '05:00', 'profile');
  assert.equal(profileWeightToReplace([p1], 'u', T), p1);
  // 그 뒤에 직접 적은 기록이 있으면 새 기록(직접 기록은 그대로)
  const manual = w(91.8, '06:00');
  assert.equal(profileWeightToReplace([manual, p1], 'u', T), null);
  // 건강 앱 기록이 더 나중이어도 새 기록
  assert.equal(profileWeightToReplace([w(60, '07:00', 'health'), p1], 'u', T), null);
  // 어제 프로필 기록 · 다른 사람 기록은 대상이 아니다
  assert.equal(profileWeightToReplace([w(58, '05:00', 'profile', '2026-12-21')], 'u', T), null);
  assert.equal(profileWeightToReplace([w(58, '05:00', 'profile', T, 'x')], 'u', T), null);
  // r03 재현: 58 → 85 → 92(프로필) · 91.8(직접) · 40 → 84.6 이면 6개가 아니라 3개(프로필 2 + 직접 1)
  let ws: WeightRecord[] = [];
  let clock = 0;
  const enter = (kg: number, src?: 'profile') => {
    const at = `0${clock++}:00`.slice(-5);
    const same = src === 'profile' ? profileWeightToReplace(ws, 'u', T) : null;
    if (same) ws = ws.map((x) => (x.id === same.id ? { ...x, kg } : x));
    else ws = [w(kg, at, src), ...ws];
  };
  enter(58, 'profile'); enter(85, 'profile'); enter(92, 'profile'); enter(91.8); enter(40, 'profile'); enter(84.6, 'profile');
  assert.equal(ws.length, 3);
  assert.deepEqual(ws.map((x) => x.kg).sort((a, b) => a - b), [84.6, 91.8, 92]);
});

test('⑤ 운동 중 뒤로 가기 — 시트면 시트만, 저장 중이면 무시, 아니면 나가기 확인(늘 운동 화면이 받는다)', () => {
  assert.equal(sessionBackAction({ picker: true, saving: false }), 'closePicker');
  assert.equal(sessionBackAction({ picker: false, saving: true }), 'ignore');
  assert.equal(sessionBackAction({ picker: false, saving: false }), 'askClose');
});

test('⑦ 다시 하기 — 체중 · 성별이 바뀌면 미리 채운 허리를 비우고, 기구 · 음식은 지난번 값이라고 알린다', () => {
  const prof = (over: Partial<UserProfile>): UserProfile =>
    ({ sex: 'male', age: '49', height: '163', weight: '84.6', goal: 'cut', env: 'home', days: 3, level: 2, food: 'self', allergy: '', ...over } as UserProfile);
  const prev = { sex: 'male' as const, weight: '84.6', waist: '90', equip: ['db'], allergy: '땅콩, 우유' };
  // 84.6 → 58 인데 허리 90 그대로 → 비운다
  assert.equal(staleSeedWaist({ profile: prof({ weight: '58' }), waist: '90', prev }), true);
  // 체중 그대로(또는 2kg 미만) → 남긴다, 사용자가 허리를 고쳤으면 → 남긴다
  assert.equal(staleSeedWaist({ profile: prof({ weight: '84.6' }), waist: '90', prev }), false);
  assert.equal(staleSeedWaist({ profile: prof({ weight: '83.2' }), waist: '90', prev }), false);
  assert.equal(staleSeedWaist({ profile: prof({ weight: '58' }), waist: '72', prev }), false);
  // 성별이 바뀌면 → 비운다, 처음 가입(prev 없음) → 해당 없음
  assert.equal(staleSeedWaist({ profile: prof({ sex: 'female' }), waist: '90', prev }), true);
  assert.equal(staleSeedWaist({ profile: prof({ weight: '58' }), waist: '90', prev: null }), false);
  // 기구 · 음식은 값을 두고 '지난번 값' 표시만
  assert.equal(prevKept({ profile: prof({ equip: ['db'] }), prev }, 'equip'), true);
  assert.equal(prevKept({ profile: prof({ equip: ['db', 'band'] }), prev }, 'equip'), false);
  assert.equal(prevKept({ profile: prof({ allergy: '땅콩, 우유' }), prev }, 'allergy'), true);
  assert.equal(prevKept({ profile: prof({ allergy: '' }), prev }, 'allergy'), false);
  assert.equal(prevKept({ profile: prof({ allergy: '땅콩' }), prev: { ...prev, allergy: '' } }, 'allergy'), false);
});
