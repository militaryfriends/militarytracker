/**
 * 온보딩 입력 중인 값. 처음 가입 질문(mode 'first')의 답은 기기에도 남겨(appStore.onboardSave) 앱이 꺼져도 이어서 한다(12/14).
 * 화면이 나뉘어 있어서(O1~O5 · O6 분석 · O7 비교) 한곳에 모아 둔다.
 * O7 의 "허리둘레를 넣으면 더 정확해져요" 는 resume='body' 로 O3 에 돌아간다.
 */
import { create } from 'zustand';
import type { Plan, UserProfile } from '../types';
import type { Joint } from '../data/joints';
import type { GoalPick } from '../utils/bodyAnalysis';
import type { CarryBody } from '../utils/bodyComp';
import { localDate } from '../services/workoutService';
import { useAppStore, type OnboardSave } from './appStore';

export type StepKey = 'health' | 'basic' | 'sex' | 'age' | 'height' | 'weight' | 'body' | 'level' | 'place' | 'equip' | 'days' | 'pain' | 'food' | 'focus' | 'tone';

/** 현재 체형 단계에서 고른 길(12/15 — 카드 3장): 인바디 · 허리 재기 · 둘 다 없음(키 · 체중으로 시작, 결과에서 그림으로 맞추기). keep = 지난 체크인에서 이어서(다시 하기에서 판정받은 체크인이 있을 때만) */
export type BodyWay = 'inbody' | 'waist' | 'none' | 'keep';

export interface InbodyDraft {
  on: boolean;
  bf: string;
  smm: string;
  /** YYYY-MM-DD */
  date: string;
}

export const DEFAULT_PROFILE: UserProfile = {
  sex: 'male', age: '', height: '', weight: '',
  goal: 'muscle', env: 'gym', days: 3, level: 1,
  food: 'convenience', allergy: '',
};

/**
 * 다시 하기 · 다시 계산(저장된 프로필로 채운 흐름)이 처음 채운 값 — 사용자가 그대로 넘기면 예전 값으로 계산되는 것을 막는 데 쓴다(12/22 실기기 S2).
 * 몸 치수(허리)는 체중 · 성별이 바뀌면 비우고 예전 값을 알려 준다, 기구 · 빼고 싶은 음식은 그대로 두고 '지난번 값'이라고 알려 준다.
 */
export interface PrevValues {
  sex: UserProfile['sex'];
  weight: string;
  waist: string;
  equip: string[] | null;
  allergy: string;
}

export interface DraftCarry extends CarryBody { sex: 'male' | 'female'; heightCm: number }

interface DraftState {
  profile: UserProfile;
  waist: string;
  inbody: InbodyDraft;
  /** 현재 체형 단계 카드 — null 이면 아직 안 고름. 'none' 이면 결과 화면에서 내 몸 맞추기를 펼쳐 둔다 */
  bodyWay: BodyWay | null;
  /** O2 선택 — null 이면 아직 */
  pick: GoalPick | null;
  /** "체형보다 운동 습관이 먼저예요" — O3 · O6~O8 을 건너뛰고 기존 루틴 선택으로 */
  habit: boolean;
  /** 흐름 화면이 열릴 때 이 단계로 (한 번 쓰고 지운다) */
  resume: StepKey | null;
  /** 흐름을 이미 채웠는지 — 다시 열 때 프로필로 덮어쓰지 않게 */
  seeded: boolean;
  /** O6 "맞춤 루틴" 단계에서 만든 무료 자동 구성 플랜 — 거절하면 이걸로 시작한다 */
  localPlan: Plan | null;
  /** 마이 탭 "온보딩 처음부터 다시 하기" — 가입한 사용자지만 거절해도 처음 가입처럼 루틴을 새로 정한다 */
  restart: boolean;
  /** 저장된 프로필로 채웠을 때의 값(처음 가입이면 null) */
  prev: PrevValues | null;
  /** 체중 · 성별이 바뀌어 비운 예전 허리 값 — 허리 칸 아래에 '예전 값'으로 보인다 */
  oldWaist: string | null;
  /** 지난 체크인에서 이어 온 지금 몸 — 홈 · 내 몸 탭에 보이는 바로 그 숫자. 성별 · 키가 그때와 다르면 쓰지 않는다 */
  carry: DraftCarry | null;
  /**
   * 아픈 곳 · 한 번에 쓸 수 있는 시간(분, null = 넉넉해요) — 처음 가입 때만 묻는다(12/25).
   * 프로필(서버)에는 넣지 않는다 — 질문이 끝나면 운동 조절이 쓰는 자리(appStore.care, 기기에만)로 옮긴다.
   */
  pain: Joint[];
  mins: number | null;
  /** PT 받는 요일(1/1, utils/pt.ts) — 질문이 끝나면 appStore.ptWeek 로 옮긴다. null = 안 받는다 */
  ptWeek: (number | null)[] | null;
  /** 성별을 첫 실행 인트로에서 이미 골랐다 — 기본 정보 질문이 다시 묻지 않는다(12/26). 모르면(예: '이미 계정이 있어요') false 라 묻는다 */
  sexKnown: boolean;

  patch: (p: Partial<Omit<DraftState, 'patch' | 'reset' | 'setProfile'>>) => void;
  setProfile: <K extends keyof UserProfile>(k: K, v: UserProfile[K]) => void;
  reset: (seed?: Partial<Pick<DraftState, 'profile' | 'waist' | 'pick' | 'restart' | 'resume' | 'bodyWay' | 'prev' | 'pain' | 'mins' | 'ptWeek' | 'sexKnown' | 'carry'>>) => void;
}

const empty = () => ({
  profile: DEFAULT_PROFILE,
  waist: '',
  inbody: { on: false, bf: '', smm: '', date: localDate() },
  bodyWay: null,
  pick: null,
  habit: false,
  resume: null,
  seeded: false,
  localPlan: null,
  restart: false,
  prev: null as PrevValues | null,
  oldWaist: null as string | null,
  carry: null as DraftCarry | null,
  pain: [] as Joint[],
  mins: null as number | null,
  ptWeek: null as (number | null)[] | null,
  sexKnown: false,
});

export const useOnboardDraft = create<DraftState>()((set) => ({
  ...empty(),
  patch: (p) => set(p),
  setProfile: (k, v) => set((s) => ({ profile: { ...s.profile, [k]: v } })),
  reset: (seed) => {
    set({ ...empty(), ...seed, seeded: true });
    // 씨앗 없이 비우는 것 = 온보딩이 끝났다
    if (!seed) useAppStore.getState().setOnboardSave(null);
  },
}));

/** 기기에 남긴 답(appStore.onboardSave)으로 초안을 채운다 — 저장하는 칸이 늘면 여기도 함께 고친다(시험이 빠진 칸을 잡는다) */
export function fillDraft(saved: OnboardSave, resume: StepKey | null = null): void {
  const d = useOnboardDraft.getState();
  d.reset({ profile: { ...DEFAULT_PROFILE, ...saved.profile }, waist: saved.waist, resume, pain: saved.pain ?? [], mins: saved.mins ?? null, ptWeek: saved.ptWeek ?? null, sexKnown: saved.sexKnown ?? false });
  d.patch({ inbody: saved.inbody, bodyWay: saved.bodyWay ?? null });
}

/** 로그아웃 — 답하던 것을 비운다. 메모리에만 있어 그대로 두면, 같은 폰에서 바로 다음에 가입하는 사람에게 앞사람의 몸 숫자가 채워져 보인다(12/28) */
export function forgetDraft(): void {
  const d = useOnboardDraft.getState();
  d.reset();
  d.patch({ seeded: false });
}

/**
 * 가입하던 사람이 계산까지 마친 뒤 앱이 다시 켜지면(코드푸시 적용 · 앱을 껐다 켬) 질문 화면을 거치지 않고 목표 몸 화면으로 바로 온다.
 * 초안은 메모리에만 있어 비어 있고, 그대로 시작하면 빼고 싶은 음식 · 가진 기구 · 신경 쓰이는 부위가 '없음'으로 저장됐다(12/26).
 * 온보딩을 마친 사람은 저장된 프로필이 맞는 값이라 부르지 않는다.
 */
export function reviveDraft(): void {
  const saved = useAppStore.getState().onboardSave;
  if (saved && !useOnboardDraft.getState().seeded) fillDraft(saved);
}
