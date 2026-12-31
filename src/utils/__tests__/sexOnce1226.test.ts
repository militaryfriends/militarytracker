/**
 * 채팅 온보딩은 첫 실행 인트로에서 이미 고른 성별을 다시 묻지 않는다(12/26 테스터: "채팅 전에 물어본 질문을 또 한다").
 * 인트로를 안 거쳤거나('이미 계정이 있어요') 예전 앱이 남긴 답이면 모르는 것이라 묻는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { create } from 'zustand';

const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

/** 화면 없이 저장소 파일만 그대로 돌린다 — 옆 파일은 가짜로 준다(진짜는 React Native 를 불러 시험에서 못 연다) */
function load<T>(file: string, near: Record<string, unknown>): T {
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} as T };
  new Function('module', 'exports', 'require', js)(module, module.exports, (n: string) => near[n] ?? assert.fail(`모르는 import: ${n}`));
  return module.exports;
}

interface Intro { useIntroStore: { getState: () => { seen: boolean | null; sex: string | null } }; finishIntro: (s: string | null) => void; takeIntroSex: () => string | null; restoreIntro: () => Promise<void> }
function intro(kept: Record<string, string> = {}) {
  const AsyncStorage = { getItem: async (k: string) => kept[k] ?? null, setItem: async (k: string, v: string) => { kept[k] = v; } };
  return { kept, ...load<Intro>('src/stores/introStore.ts', { zustand: { create }, '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage } }) };
}

interface Draft { seeded: boolean; sexKnown: boolean; profile: { sex: string }; reset: (s?: object) => void }
interface DraftMod { useOnboardDraft: { getState: () => Draft }; fillDraft: (s: object) => void; DEFAULT_PROFILE: object }
const draft = () => load<DraftMod>('src/stores/onboardDraft.ts', {
  zustand: { create }, './appStore': { useAppStore: create(() => ({ onboardSave: null, setOnboardSave: () => {} })) }, '../services/workoutService': { localDate: () => '2026-12-26' },
});
const SAVED = { at: 1, idx: 0, key: 'basic', profile: { sex: 'female' }, waist: '', inbody: { on: false, bf: '', smm: '', date: '2026-12-26' } };

test('인트로에서 고른 성별은 앱을 껐다 켜도 온보딩까지 간다 — 한 번 읽으면 지운다', async () => {
  const a = intro();
  a.finishIntro('female');
  const b = intro(a.kept); // 앱을 새로 켬
  await b.restoreIntro();
  assert.equal(b.takeIntroSex(), 'female');
  assert.equal(b.takeIntroSex(), null);
});

test("'이미 계정이 있어요'로 지나가면 고른 성별이 없다 — 온보딩이 묻는다", () => {
  const a = intro();
  a.finishIntro(null);
  assert.equal(a.takeIntroSex(), null);
  const d = draft();
  d.useOnboardDraft.getState().reset({});
  assert.equal(d.useOnboardDraft.getState().sexKnown, false);
});

test('답하다 앱이 꺼져도 다시 묻지 않는다 — 예전 앱이 남긴 답은 모르는 것으로 본다', () => {
  const d = draft();
  d.fillDraft({ ...SAVED, sexKnown: true });
  assert.equal(d.useOnboardDraft.getState().sexKnown, true);
  assert.equal(d.useOnboardDraft.getState().profile.sex, 'female');
  d.fillDraft(SAVED);
  assert.equal(d.useOnboardDraft.getState().sexKnown, false);
});

test('화면 — 이어받은 성별이 있을 때만 안 묻고, 건강 앱 값이 그것을 덮지 않는다', () => {
  const flow = read('src/components/onboard/OnboardFlow.tsx');
  assert.match(flow, /introSex \? \{ profile: \{ \.\.\.DEFAULT_PROFILE, sex: introSex \}, sexKnown: true \} : \{\}/);
  assert.match(flow, /if \(hp\.sex && !st\.sexKnown\) st\.setProfile\('sex', hp\.sex\);/);
  assert.match(flow, /<StepBasic [^\n]*sexKnown=\{d\.sexKnown\} \/>/);
  assert.equal(flow.match(/sexKnown: true/g)?.length, 2); // 인트로에서 이어받을 때와 첫 질문에서 되돌아가 다시 고른 때(12/29) — 다시 계산 · 처음부터 다시 하기는 그대로 묻는다
  const basic = read('src/components/onboard/basicSteps.tsx');
  assert.match(basic, /useState\(!sexKnown\)/);
  assert.match(basic, /onPress=\{\(\) => setAskSex\(true\)\}/); // 잘못 눌렀으면 고칠 길이 있다
});
