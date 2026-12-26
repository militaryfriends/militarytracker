/**
 * 가입하던 사람이 계산까지 마친 뒤 앱이 다시 켜져도(코드푸시 적용 · 앱을 껐다 켬) 질문에 답한 것이 남는다(12/26).
 * 초안(onboardDraft)은 메모리에만 있어 비고, 다시 켜지면 질문 화면을 거치지 않고 목표 몸 화면으로 바로 온다.
 * 그대로 시작하면 빼고 싶은 음식 · 가진 기구 · 신경 쓰이는 부위가 '없음'으로 저장됐다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { create } from 'zustand';
import { analyzeBody } from '../bodyAnalysis';
import { profileFromAnalysis } from '../../components/body/format';
import type { UserProfile } from '../../types';

const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

type Saved = Record<string, unknown> & { profile: UserProfile };
interface App { onboardSave: Saved | null; profile: UserProfile | null; setOnboardSave: (s: Saved | null) => void }
interface Draft { seeded: boolean; profile: UserProfile; patch: (p: object) => void; reset: (seed?: object) => void; [k: string]: unknown }
interface Mod {
  useOnboardDraft: { getState: () => Draft };
  fillDraft: (s: Saved, resume?: string | null) => void;
  reviveDraft: () => void;
}

/**
 * 앱을 새로 켠 것 — onboardDraft.ts 를 그대로 돌리고 옆 파일(앱 저장소 · 날짜)만 가짜로 준다(진짜는 React Native 를 불러 시험에서 못 연다).
 * 메모리는 비고, 기기에 남긴 것(onboardSave)만 넘어온다.
 */
function boot(kept: Saved | null = null) {
  const app = create<App>()((set) => ({ onboardSave: kept, profile: null, setOnboardSave: (s) => set({ onboardSave: s }) }));
  const js = ts.transpileModule(read('src/stores/onboardDraft.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const near: Record<string, unknown> = {
    zustand: { create }, './appStore': { useAppStore: app }, '../services/workoutService': { localDate: () => '2026-12-26' },
  };
  const module = { exports: {} as Mod };
  new Function('module', 'exports', 'require', js)(module, module.exports, (n: string) => near[n] ?? assert.fail(`모르는 import: ${n}`));
  return { app, ...module.exports, draft: () => module.exports.useOnboardDraft.getState() };
}

const ANSWERS: UserProfile = {
  sex: 'male', age: '27', height: '175', weight: '80', goal: 'muscle', env: 'home', days: 3, level: 1, food: 'home',
  allergy: '땅콩', equip: ['db'], focus: ['chest'],
};
const SAVED: Saved = { at: 1, idx: 9, key: 'tone', profile: ANSWERS, waist: '88', inbody: { on: false, bf: '', smm: '', date: '2026-12-26' }, bodyWay: 'waist' };
const a = analyzeBody({ sex: 'male', age: 27, heightCm: 175, weightKg: 80, waistCm: 88, level: 1, days: 3, env: 'home', food: 'home' });
/** 목표 몸 화면과 시작 화면이 저장할 프로필을 만드는 식 그대로 */
const made = (m: ReturnType<typeof boot>) => profileFromAnalysis(a, m.draft().seeded ? m.draft().profile : m.app.getState().profile, 'cut');

test('계산을 마치고 앱이 다시 켜져도 빼고 싶은 음식 · 기구 · 부위가 그대로 저장된다', () => {
  const m = boot(SAVED);
  assert.equal(m.draft().seeded, false); // 다시 켠 직후 — 초안은 비어 있다
  m.reviveDraft();
  const p = made(m);
  assert.equal(p.allergy, '땅콩');
  assert.deepEqual(p.equip, ['db']);
  assert.deepEqual(p.focus, ['chest']);
  assert.ok(m.app.getState().onboardSave); // 아직 가입 중 — 남긴 답은 지우지 않는다
});

test('다시 켜지지 않았으면(초안이 살아 있으면) 손대지 않는다', () => {
  const m = boot(SAVED);
  m.fillDraft(SAVED);
  m.draft().patch({ profile: { ...ANSWERS, allergy: '새우' } });
  m.reviveDraft();
  assert.equal(made(m).allergy, '새우');
});

test('남긴 답이 없으면 초안은 빈 채로 둔다', () => {
  const m = boot(null);
  m.reviveDraft();
  assert.equal(m.draft().seeded, false);
});

test('가입이 끝나면(씨앗 없이 비우면) 남긴 답도 지운다', () => {
  const m = boot(SAVED);
  m.reviveDraft();
  m.draft().reset();
  assert.equal(m.app.getState().onboardSave, null);
});

test('질문 화면이 기기에 남기는 칸은 빠짐없이 되살린다', () => {
  const lit = /setOnboardSave\(\{ (.+?) \}\);/.exec(read('src/components/onboard/OnboardFlow.tsx'))?.[1];
  assert.ok(lit, 'setOnboardSave 를 못 찾음');
  const keys = lit.split(', ').map((x) => x.split(':')[0].trim()).filter((k) => !['at', 'idx', 'key'].includes(k)); // 자리 · 시각은 답이 아니다
  assert.ok(keys.length >= 4, keys.join());
  // 칸마다 알아볼 수 있는 값을 넣어 두고, 되살린 초안에 그대로 있는지 본다
  const mark = Object.fromEntries(keys.map((k) => [k, k === 'profile' ? ANSWERS : { mark: k }]));
  const m = boot({ ...SAVED, ...mark });
  m.reviveDraft();
  for (const k of keys) {
    if (k === 'profile') assert.equal(m.draft().profile.allergy, '땅콩');
    else assert.deepEqual(m.draft()[k], { mark: k }, `되살리지 않은 칸: ${k}`);
  }
});

test('목표 몸 화면과 시작 화면은 프로필을 만들기 전에 되살린다 — 가입을 마친 사람은 건드리지 않는다', () => {
  const cards = read('app/project/index.tsx');
  assert.match(cards, /const signingUp = !!user && !user\.onboardingDone;\n\s*useEffect\(\(\) => \{ if \(signingUp\) reviveDraft\(\); \}, \[signingUp\]\);/);
  const start = read('app/project/start.tsx');
  const at = start.indexOf('if (!user.onboardingDone) reviveDraft();');
  assert.ok(at > 0 && at < start.indexOf('d.seeded ? d.profile'));
  // 이어서 답하기도 같은 함수로 — 되살리는 칸 목록이 두 벌이 되지 않게
  assert.match(read('src/components/onboard/OnboardFlow.tsx'), /fillDraft\(saved, resume\);/);
});
