/**
 * 코치 말투(12/16) — 존댓말 / 반말 × 짧게 / 자세히. 기기에 저장하고 코치를 부를 때마다 보낸다(서버 coach/tone.ts).
 * 프로필에 넣지 않은 이유: 규칙(validProfile) 배포 없이 코드 푸시만으로 열리게. 기기를 바꾸면 기본 말투로 시작한다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type ToneForm = 'formal' | 'casual';
export type ToneLen = 'short' | 'long';
export interface CoachTone { form: ToneForm; len: ToneLen }

const KEY = 'mt-coach-tone';
export const DEFAULT_TONE: CoachTone = { form: 'formal', len: 'long' };

interface ToneState extends CoachTone { restored: boolean; chosen: boolean }

export const useCoachTone = create<ToneState>(() => ({ ...DEFAULT_TONE, restored: false, chosen: false }));

export async function restoreCoachTone(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<CoachTone>) : null;
    useCoachTone.setState({
      form: v?.form === 'casual' ? 'casual' : 'formal',
      len: v?.len === 'short' ? 'short' : 'long',
      chosen: !!v,
      restored: true,
    });
  } catch {
    useCoachTone.setState({ restored: true });
  }
}

export function setCoachTone(t: CoachTone): void {
  useCoachTone.setState({ ...t, chosen: true });
  AsyncStorage.setItem(KEY, JSON.stringify({ form: t.form, len: t.len })).catch(() => {});
}

export const coachTone = (): CoachTone => {
  const { form, len } = useCoachTone.getState();
  return { form, len };
};

/** 고르는 판 미리보기 — 밤 11시 라면 기록에 대한 한마디(미리 쓴 문장, AI 없음) */
export const TONE_SAMPLE: Record<ToneForm, Record<ToneLen, string>> = {
  formal: {
    short: '회원님, 국물은 남기고 주무세요. 내일 아침 물 한 잔부터요.', // i18n-skip — 한국어 화면에만(반말 · 존댓말 예시)
    long: '회원님, 라면 한 봉이면 오늘 목표를 조금 넘습니다. 국물을 남기면 나트륨이 크게 줄어요. 내일 아침은 단백질 위주로 맞춰 볼게요.', // i18n-skip — 한국어 화면에만(반말 · 존댓말 예시)
  },
  casual: {
    short: '국물은 남기고 자. 내일 아침 물 한 잔부터.', // i18n-skip — 한국어 화면에만(반말 · 존댓말 예시)
    long: '라면 한 봉이면 오늘 목표 살짝 넘어. 국물 남기면 나트륨 확 줄어. 내일 아침은 단백질 위주로 가자.', // i18n-skip — 한국어 화면에만(반말 · 존댓말 예시)
  },
};
