/**
 * 첫 실행 인트로(app/intro.tsx)를 이 기기에서 봤는지 · 인트로 끝에서 고른 몸(성별).
 * 기기에만 둔다(AsyncStorage 'mt-intro-v1'). 고른 성별은 가입 뒤 온보딩이 이어받고 지운다 — 온보딩은 성별을 다시 묻지 않는다(12/26, onboardDraft.sexKnown).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { Sex } from '../utils/bodyComp';

const KEY = 'mt-intro-v1';

interface IntroState {
  /** null = 아직 읽지 않음(라우팅 가드는 기다린다) */
  seen: boolean | null;
  sex: Sex | null;
}

export const useIntroStore = create<IntroState>(() => ({ seen: null, sex: null }));

const isSex = (v: unknown): v is Sex => v === 'male' || v === 'female';

export async function restoreIntro(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as { seen?: unknown; sex?: unknown }) : null;
    useIntroStore.setState({ seen: v?.seen === true, sex: isSex(v?.sex) ? v.sex : null });
  } catch {
    // 저장소를 못 읽으면 인트로를 건너뛴다 — 매번 다시 보이는 것보다 낫다
    useIntroStore.setState({ seen: true, sex: null });
  }
}

function save(s: IntroState) {
  AsyncStorage.setItem(KEY, JSON.stringify({ seen: s.seen === true, sex: s.sex })).catch(() => {});
}

/** 인트로 끝 — 고른 몸(없으면 null: '이미 계정이 있어요') */
export function finishIntro(sex: Sex | null): void {
  const next = { seen: true, sex };
  useIntroStore.setState(next);
  save(next);
}

/** 고르기로 되돌아왔다. 잘못 고른 몸을 지운다. 새로 고를 때까지는 '모름' */
export function reopenIntro(): void {
  finishIntro(null);
}

/** 온보딩이 시작할 때 한 번 읽고 지운다 */
export function takeIntroSex(): Sex | null {
  const { sex } = useIntroStore.getState();
  if (sex) finishIntro(null);
  return sex;
}
