import { prescription } from '../utils/prescription';
import { normalizeStoredAnalysis } from '../utils/bodyAnalysis';
import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  UserProfile, Plan, ExerciseSession, WorkoutLog, WeightRecord, MealRecord,
  DietPlan, LoggedExercise, SetDetail, SetRecord, SessionSummary, User,
  BodyAnalysis, BodyProject, Checkin,
} from '../types';
import { exById } from '../data/exercises';
import type { Joint } from '../data/joints';
import { mergeRest, nudgePlan, prefsOf, rememberedRest, restFor, validRest, withRest, withoutRest, withoutUser, REST_FALLBACK, type RestByUser } from '../utils/restPref';
import { recRest } from '../utils/restRule';
import { LOGS_KEEP } from '../utils/merge';
import type { SetOn } from '../utils/setPhase';
import { pickDayOf, type PickedDay } from '../utils/todayDay';
import { normPtWeek } from '../utils/pt';
import { NO_CARE, afterWorkout, careDay, fitCtx, fitSession, minsFor, onboardCare, todayOf, withCare, withData, type Care, type SessionFit, type Today } from '../utils/todayFit';
import { NO_BOOK, normBook, type CoachBook } from '../utils/coachBook';
import { canResume, reopen } from '../utils/resumeDone';
import { markCounted, type Counted } from '../utils/logUpload';
import { onlyIds, onlyOf, type TodayOnly } from '../utils/todayOnly';
import { NO_LOG, normLog, whyOf, type CareLog, type WhyCut } from '../utils/careLog';
import { hurtAfter } from '../utils/careFollow';
import { putMeal, savedMeals } from '../utils/mealMerge';
import { LOG_MAX_EX, MAX_SETS_PER_EX } from '../utils/logSplit';
import { markReject, normMarks, unmark, type RejectMarks } from '../utils/pendingHold';
import { withOpenWeight, withSuggestOff } from '../utils/progression';
import { localDate } from '../services/workoutService';
import { bestSet, isTimed } from '../utils/stats';
import { normMine, type CardioMine } from '../utils/cardioFit';
import type { CardioVals } from '../data/cardio';
import { loggedEx } from '../utils/logMake';
import { forget, leave, type LeftHere } from '../utils/leftHere';
import { applySalvage, mergeLateHydration, salvagePersisted } from '../utils/storeRecovery';
import type { CoachMessage, CoachQuota } from '../services/aiService';
import type { CoachMoved } from '../utils/coachEx';
import type { InbodyDraft } from './onboardDraft';

/** 종목 id → 이 사람의 권장 휴식(초, restRule.ts). 표에 없는 종목이면 기본값 */
const recRestOf = (id: string, p: UserProfile | null): number => {
  const e = exById(id);
  return e ? recRest(e, (p?.level ?? 2) as 1 | 2 | 3) : REST_FALLBACK;
};
/** 시간을 맞춘 운동 중이면 휴식을 바꿔도 이번 운동에서만 쓴다 — 급한 날의 짧은 휴식이 평소 휴식으로 기억되지 않게 */
const onlyToday = (s: SessionState, id: string): boolean => !!s.fit && (s.fit.until != null || typeof s.fit.rest?.[id] === 'number');

/** 처음 가입 질문의 답 — 몇 번째 질문까지 왔는지(idx)와 함께 */
export interface OnboardSave {
  at: number;
  idx: number;
  /** 답하던 질문(12/16 채팅 온보딩부터) — 질문 순서가 바뀌어도 같은 질문에서 이어 간다 */
  key?: string;
  profile: UserProfile;
  waist: string;
  inbody: InbodyDraft;
  /** 지금 몸을 어떻게 넣었는지(12/21) — '줄자가 없어요'가 이어 하기에서 사라져 결과 화면 '내 몸 맞추기'가 안 나왔다 */
  bodyWay?: 'inbody' | 'waist' | 'none' | null;
  /** 아픈 곳 · 한 번에 쓸 수 있는 시간(12/25) — 온보딩이 끝날 때 운동 조절(care)로 옮긴다 */
  pain?: Joint[];
  mins?: number | null;
  /** PT 받는 요일(1/1) */
  ptWeek?: (number | null)[] | null;
  /** 성별을 첫 실행 인트로에서 이미 골랐다(12/26) — 앱이 꺼졌다 켜져도 다시 묻지 않게 */
  sexKnown?: boolean;
}

export interface SessionState {
  dayIdx: number;
  dayName: string;
  exIdx: number;
  data: ExerciseSession[];
  startedAt: number;
  /** epoch ms — 마지막 입력 시각. 앱이 죽어 있던 시간을 운동 시간에서 빼는 데 쓴다 */
  lastActiveAt?: number;
  /** epoch ms — 휴식 종료 시각. 타임스탬프 기반이라 백그라운드에서도 정확 */
  restEndsAt: number | null;
  /**
   * 지금(마지막) 휴식이 어느 종목의 몇 초짜리인지(12/21) — ±15초를 누르면 이 종목의 휴식으로 기억한다.
   * 옛 저장본에는 없다(그때는 지금 보는 종목으로 본다).
   */
  restOf?: { id: string; sec: number; start?: number } | null;
  /**
   * '완료'를 처음 누른 시각(ISO, 12/21) — 기록의 createdAt(= 문서 id)으로 쓴다. 저장 중 앱이 꺼져
   * 복구된 세션을 다시 완료해도 같은 문서를 덮어써 같은 운동이 두 번 기록되지 않는다.
   */
  finishingAt?: string;
  /**
   * 증량 제안을 닫았거나 적용한 종목 id(12/21) — 이번 운동에서는 그 종목에 다시 띄우지 않는다.
   * 기기에만 있다(운동 기록 · 서버 문서에는 들어가지 않는다). 옛 저장본에는 없다.
   */
  suggestOff?: string[];
  /** '운동 조절'로 걸어 둔 것(12/25, utils/todayFit.ts) — 아픈 곳 · 시간 · 가볍게와 바꾸기 전 목록. 기기에만. 안 걸었으면 없다 */
  fit?: SessionFit;
  /** [세트 시작]을 누른 세트(12/26, utils/setPhase.ts) — 'N세트 하는 중' 표시에 쓴다. 기기에만. 옛 저장본에는 없다 */
  setOn?: SetOn | null;
  /** 이어서 하는 운동 — 먼저 끝냈을 때 세운 최고 기록(종목 id). 기기에만 */
  prIds?: string[];
}

/** 중단된 세션을 복구할 최대 시간 — 이보다 오래되면 기록만 남기고 닫는다 */
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
/** 마지막 입력 후 이 시간이 지나면 운동이 끝난 것으로 본다(운동 시간 계산용) */
const IDLE_CUTOFF_MS = 10 * 60 * 1000;
/** 입력 상한 — 오타(99999kg)가 통계를 망가뜨리지 않게 */
const MAX_INPUT = 1000;
/** 코치 대화 보관 상한 — 서버는 최근 20턴만 쓰고, 무한히 쌓이면 persist 가 느려진다 */
const CHAT_KEEP = 40;

export interface SyncMarks {
  logsFullAt: number;
  weightsFullAt: number;
  /** 내 변화 프로젝트(분석 · 프로젝트 · 체크인)를 서버에서 마지막으로 받은 시각 — 저장본에 없으면 0 */
  bodyAt?: number;
  /**
   * 식사 기록(meals)을 서버에서 마지막으로 읽는 데 성공한 시각(12/21) — 식단 탭이 5분 안에는 다시 읽지 않는다(utils/mealRefetch.ts).
   * 저장본에 없으면 읽은 적이 없는 것. 로그아웃 · 계정 전환 때 기록과 함께 비워진다(NO_SYNC).
   */
  mealsAt?: number;
}

const NO_SYNC: SyncMarks = { logsFullAt: 0, weightsFullAt: 0, bodyAt: 0, mealsAt: 0 };

/** 서버에 못 올린 식사 기록 작업(12/21) — save = 저장, del = 지우기. 문서 id 는 stableDocId(userId, createdAt) */
export interface PendingMeal { op: 'save' | 'del'; m: MealRecord }

interface AppState {
  /** 기기에 저장된 데이터의 소유자 — 다른 계정으로 로그인하면 폐기한다 */
  ownerUid: string | null;
  /** 마지막으로 서버에서 받은 사용자 문서 — 오프라인 재시작 시 온보딩 여부·프로필을 복원한다 */
  cachedUser: User | null;
  /**
   * 내가 맞춘 휴식(12/21) — 계정 uid → 종목 id → 초. 운동 중 ±15초로 바꾼 값을 기억해 다음 세트 · 다음 운동에서 그 값으로 시작한다.
   * 기기에만 둔다(서버 문서에 쓰지 않는다). 계정별로 나눠 두어 로그아웃 · 계정 바뀜에도 지우지 않는다 — 남의 값은 읽지 않는다(prefsOf).
   */
  restByUser: RestByUser;
  /**
   * 운동 조절(12/25) — 아픈 곳(끌 때까지) · 쓸 수 있는 시간 · 가볍게(고른 날만). 기기에만 둔다(서버 문서에 쓰지 않는다).
   * 몸 상태라 로그아웃 · 계정 바뀜에는 프로필과 같이 비운다.
   */
  care: Care;
  /** 오늘 하기로 고른 날 — 오늘 · 운동 · 코치가 같이 본다. 읽을 때는 useTodayDay(언제 풀리는지는 utils/todayDay.ts). 기기에만 둔다 */
  pickedDay: PickedDay | null;
  /** 오늘만 바꾼 운동(12/29) — 저장된 루틴은 그대로. 읽을 때는 todayIds(언제 풀리는지는 utils/todayOnly.ts). 기기에만 둔다 */
  todayOnly: TodayOnly | null;
  /** 방금 끝낸 운동(2027-01-01) — 실수로 끝내도 그 기록을 이어 적게. 쓸 수 있는지는 utils/resumeDone.ts. 기기에만 둔다 */
  lastDone: SessionState | null;
  /** 통계에 센 기록과 그때의 볼륨(utils/logUpload.ts) — 대기열과 같이 로그아웃해도 남긴다 */
  counted: Counted;
  /** 코치에게 한 말에서 모아 둔 것 · 코치가 이미 물어본 것(12/29, utils/coachBook.ts). 기기에만 둔다 */
  coachBook: CoachBook;
  /** 챙긴 일 — 바꾼 까닭 · 이어받을 일(12/30, utils/careLog.ts). 기기에만 둔다 */
  careLog: CareLog;
  /** 추천 대신 하기로 고른 유산소의 id(1/1, utils/cardioRec.ts). null = 추천 그대로. 기기에만 둔다 */
  cardioPick: string | null;
  /** 유산소마다 회원이 바꿔 둔 기구 값(1/1, utils/cardioFit.ts). 기기에만 : 하고 나면 값은 기록에도 남는다 */
  cardioVals: Record<string, CardioMine>;
  /** PT 받는 요일 · 시각(일~토 7칸, utils/pt.ts). null = PT 를 안 받는다. 기기에만 */
  ptWeek: (number | null)[] | null;
  /** PT 에서 한 부위를 피해 다음 차례를 고르나 — 구독 상태에서 온다(app/tabs/_layout.tsx). 저장하지 않는다 */
  ptSmart: boolean;

  profile: UserProfile | null;
  plan: Plan | null;
  /**
   * 기기에서 고친 플랜이 아직 서버에 확인되지 않았으면 그 고친 시각(ISO, 12/21). 오프라인에서 고친 루틴이
   * 다음 실행에 서버의 옛 플랜으로 덮여 되돌아갔다 — 이 표시가 있으면 서버본이 더 새것일 때만 받는다(sync.ts).
   */
  planDirtyAt: string | null;

  session: SessionState | null;
  /** 운동 완료 직후 요약 */
  summary: SessionSummary | null;
  /** 서버 저장에 실패해 재시도를 기다리는 로그 — 기기에 함께 보존된다 */
  pendingLogs: Omit<WorkoutLog, 'id'>[];
  /**
   * 서버가 거절한(권한 · 형식) 대기 기록의 거절 횟수 — createdAt 열쇠(12/21 7회차 A · 통9, utils/pendingHold.ts).
   * 기록 객체에 칸을 더하지 않는다(그 객체가 그대로 서버 문서가 된다). 옛 저장본엔 없다 → 빈 표. 기기에만.
   */
  pendingRejects: RejectMarks;

  logs: WorkoutLog[];
  weights: WeightRecord[];
  /** 먹은 것(12/15) — 기록 시각 새것부터. 식단 탭이 30일치를 읽어 둔다(utils/mealMerge.ts) */
  meals: MealRecord[];
  /** 서버에 못 올린 식사 저장 · 지우기(12/21) — 운동 pendingLogs 와 같은 방식, 기기에 보존(mealSync.ts) */
  pendingMeals: PendingMeal[];

  diet: DietPlan | null;
  dietLoading: boolean;

  chat: CoachMessage[];
  chatBusy: boolean;
  /**
   * 서버가 마지막으로 알려 준 코치 남은 횟수와 그 한국 날짜(12/21) — 기기에 남겨 앱을 다시 켜도 '다 쓴 상태'가 보이게.
   * 표시용일 뿐 차단은 서버가 한다. 날이 바뀌면 화면이 무시한다(coach.tsx). 저장본에 없으면 null(옛 저장본 그대로).
   */
  coachQuota: { q: CoachQuota; day: string; plan?: string } | null;

  /** 내 변화 프로젝트 — 마지막 분석(O6 결과). 거절해도 남아 홈 카드에서 다시 본다 */
  analysis: BodyAnalysis | null;
  /** 결제 후 진행 중인 프로젝트 (서버가 만든 문서의 기기 사본) */
  project: BodyProject | null;
  /** 이 프로젝트의 체크인 — 최신이 앞 */
  checkins: Checkin[];

  /** 처음 가입 질문에 답하던 것 — 도중에 앱이 꺼져도 이어서 하게(끝나면 null) */
  onboardSave: OnboardSave | null;

  /**
   * 마지막으로 기록·체중을 "통째로" 받은 시각(epoch ms). 그 사이에는 기기 캐시보다 새 것만 받는다
   * (session.ts). 다른 기기에서 늦게 올라온 옛 날짜 기록은 통째로 받을 때 맞춰진다.
   */
  syncMarks: SyncMarks;

  setOwner: (uid: string | null) => void;
  setCachedUser: (u: User | null) => void;
  setProfile: (p: UserProfile | null) => void;
  setPlan: (plan: Plan | null) => void;
  /** 기기에서 플랜을 바꿨다 — 화면에 바로 반영하고 '아직 서버에 없음' 표시를 남긴다 */
  setPlanLocal: (plan: Plan, at: string) => void;
  /** 그 시각의 수정이 서버에 확인됐다 — 그 뒤에 또 고쳤으면(at 이 다르면) 표시를 남긴다 */
  clearPlanDirty: (at?: string) => void;
  /** '완료'를 처음 누른 시각을 세션에 남긴다(이미 있으면 그대로) — buildLog 가 createdAt 으로 쓴다 */
  markFinishing: () => void;

  /** 진행 중인 세션이 있으면 false 를 돌려준다(덮어쓰지 않는다). replace=true 면 덮어쓴다 */
  startSession: (dayIdx: number, replace?: boolean) => boolean;
  /** 오늘만 바꾼 운동(utils/todayOnly.ts) */
  setTodayOnly: (t: TodayOnly | null) => void;
  /** 코치 수첩을 고친다(utils/coachBook.ts) */
  editBook: (fn: (b: CoachBook) => CoachBook) => void;
  /** 챙긴 일을 고친다(utils/careLog.ts) */
  editLog: (fn: (l: CareLog) => CareLog) => void;
  /** 유산소를 바꾼다. null 이면 추천으로 */
  pickCardio: (id: string | null) => void;
  /** 기구 값을 바꿔 둔다. null 이면 지운다 */
  setCardioVals: (id: string, steps: CardioVals[] | null) => void;
  setPtWeek: (week: (number | null)[] | null) => void;
  setPtSmart: (on: boolean) => void;
  /** 오늘 할 날을 바꾼다. null 이면 다음 차례로 */
  pickDay: (idx: number | null) => void;
  /** 플랜 밖 운동 한 번(부위 집중 루틴 '지금 한 번만 하기') — 기록의 dayIdx 는 −1, 다음 차례 계산에서 건너뛴다 */
  startCustom: (name: string, ids: readonly string[], replace?: boolean) => boolean;
  /**
   * 운동 조절 — 고른 것만 넘긴다. 운동 전이면 다음에 시작할 운동에, 운동 중이면 남은 세트에 바로 적용한다(끝낸 세트는 그대로).
   * 운동 중에 고른 시간은 '지금부터 N분'이고 이번 운동에만 쓴다.
   * why = 줄인 까닭(코치에게 고른 답). 안 주면 회원이 직접 고른 것으로 적는다
   */
  applyToday: (patch: Partial<Today>, why?: { cut?: WhyCut; days?: number }) => void;
  /** 온보딩에서 고른 아픈 곳 · 한 번에 쓸 수 있는 시간 — 운동 조절과 같은 자리(care)에, 끌 때까지 */
  applyOnboard: (pick: { pain: readonly Joint[]; mins: number | null }) => void;
  setVal: (si: number, field: 'w' | 'r', v: string) => void;
  toggleSet: (si: number) => void;
  addSet: () => void;
  removeSet: (si: number) => void;
  /**
   * 증량 제안 [적용](12/21) — 지금 종목의 아직 완료하지 않은 세트 무게만 kg 으로 바꾼다(완료한 세트 · 횟수는 그대로).
   * 이번 운동에서는 그 종목에 제안을 다시 띄우지 않는다
   */
  applyWeight: (kg: number, from?: number) => void;
  /** 증량 제안 닫기 — 이번 운동에서는 이 종목에 다시 띄우지 않는다(세트는 건드리지 않는다) */
  hideSuggest: (exId: string) => void;
  startRest: (sec: number) => void;
  stopRest: () => void;
  /** 이 종목의 si 번째 세트를 시작한다 — 쉬는 시간은 끝난다 */
  beginSet: (si: number) => void;
  /** 진행 중인 휴식에 ±초 — left 는 화면에 보이는 남은 초. 남은 시간을 바꾸고, 그 종목의 휴식으로 기억한다 */
  /** once — 이번 휴식만(알림의 [+30초]). 다음 세트의 휴식으로 기억하지 않는다 */
  nudgeRest: (delta: number, left: number, once?: boolean) => void;
  /** 이 종목의 휴식을 권장값으로 되돌린다(기억을 지운다) */
  resetRest: (exId: string) => void;
  /** 이 계정이 기억해 둔 휴식을 기기에서 통째로 지운다 — 계정 삭제가 끝났을 때만(로그아웃 · 계정 전환에는 남긴다) */
  forgetRestOf: (uid: string) => void;
  /** 로그아웃한 계정이 이 기기에 두고 간 설정(utils/leftHere.ts) */
  leftHere: LeftHere<LeftSettings>;
  goToEx: (exIdx: number) => void;
  moveEx: (delta: number) => void;
  /** at: 몇 번째 종목을 바꾸나. 안 주면 지금 보는 종목. 다른 종목을 바꾸면 보던 종목은 그대로 둔다(12/28 코치가 권한 바꾸기) */
  swapExercise: (newId: string, at?: number) => void;
  /** stay: 보던 종목에 그대로 있는다(12/28 코치가 권한 넣기). 안 주면 새 종목으로 간다 */
  appendExercise: (newId: string, stay?: boolean, sets?: number) => boolean;
  /** 코치 버튼으로 하는 중인 운동에 넣은(out 이 있으면 바꾼) 종목을 되돌린다(12/28). 그 종목에 이미 적은 것이 있으면 그대로 두고 false */
  undoCoachEx: (ins: readonly string[], out?: string, was?: readonly SetRecord[]) => boolean;
  /** 운동 중 종목 순서 바꾸기 — from 번째를 to 자리로. 지금 하던 종목은 그대로 지금 종목으로 남는다 */
  reorderEx: (from: number, to: number) => void;
  /** 저장할 로그를 만들어 반환. 세션은 아직 지우지 않는다 */
  buildLog: (userId: string) => Omit<WorkoutLog, 'id'> | null;
  /** 저장이 끝난 뒤 세션을 닫는다 */
  /** prIds = 이번에 세운 최고 기록 — 이어서 다시 끝낼 때 완료 화면에 함께 보인다 */
  closeSession: (prIds?: string[]) => void;
  setCounted: (createdAt: string, volume: number) => void;
  /** 방금 끝낸 운동을 다시 연다 — 다시 끝내면 같은 기록을 덮어쓴다 */
  resumeDone: () => boolean;
  clearSession: () => void;
  setSummary: (s: SessionSummary | null) => void;
  pruneSession: () => void;

  queuePending: (log: Omit<WorkoutLog, 'id'>) => void;
  dropPending: (createdAt: string) => void;
  /** 서버가 이 기록을 거절했다(실행마다 한 번) — HOLD_AFTER 번이면 보류(자동 재시도에서 빠짐) */
  markRejected: (createdAt: string) => void;
  /** 사용자가 확인하고 누른 '기기에서 지우기'만 부른다 — 대기열 · 거절 표시 · 목록의 기기 사본(local-)을 지운다 */
  discardPending: (createdAts: string[]) => void;

  addLog: (log: WorkoutLog) => void;
  setLogs: (logs: WorkoutLog[]) => void;
  addWeight: (w: WeightRecord) => void;
  setWeights: (ws: WeightRecord[]) => void;
  addMeal: (m: MealRecord) => void;
  removeMeal: (createdAt: string) => void;
  setMeals: (ms: MealRecord[]) => void;
  /** 같은 기록(createdAt)의 이전 대기는 새 것으로 바꾼다 — 저장 대기 중에 지우면 지우기만 남는다 */
  queueMealOp: (op: PendingMeal) => void;
  dropMealOp: (createdAt: string) => void;
  /** 이 작업(객체 그대로)이 아직 대기열에 있을 때만 뺀다 — 올리는 사이 같은 끼니가 '지우기'로 바뀌었으면 그 지우기는 남긴다(12/21 통합 검수 2 S3-1) */
  dropMealJob: (job: PendingMeal) => void;

  setSyncMark: (key: keyof SyncMarks, at: number) => void;

  setDiet: (d: DietPlan | null) => void;
  setDietLoading: (v: boolean) => void;

  addChat: (msg: CoachMessage) => void;
  /** 코치 식단 카드를 식단에 담았다(12/28) — 그 말풍선에 기록의 createdAt 을 남긴다 */
  markCoachMeal: (msg: CoachMessage, logged: string) => void;
  /** 코치의 '다음 행동'을 버튼으로 반영했다(12/28) — 그 말풍선에 무엇을 했는지 남긴다. null 이면 되돌렸다 */
  markCoachMove: (msg: CoachMessage, moved: CoachMoved | null) => void;
  clearChat: () => void;
  setChatBusy: (v: boolean) => void;
  setCoachQuota: (v: { q: CoachQuota; day: string; plan?: string } | null) => void;

  setAnalysis: (a: BodyAnalysis | null) => void;
  setProject: (p: BodyProject | null) => void;
  setCheckins: (list: Checkin[]) => void;
  setOnboardSave: (s: OnboardSave | null) => void;

  resetAll: () => void;
}

/** 입력 문자열 → 숫자. '62,5' 도 받고, 음수·과대값은 잘라낸다 */
const num = (v: string): number => {
  const n = parseFloat(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_INPUT, n);
};

/** 세션 → 저장용 로그. buildLog 와 TTL 정리가 같이 쓴다 */
function logFromSession(s: SessionState, userId: string): Omit<WorkoutLog, 'id'> {
  const exercises: LoggedExercise[] = s.data.map((x) => {
    // 무게·횟수가 모두 비어 있는 세트는 기록으로 치지 않는다
    const done = x.sets.filter((t) => t.done && (num(t.w) > 0 || num(t.r) > 0));
    const detail: SetDetail[] = done.map((t) => ({ w: num(t.w), r: num(t.r) }));
    return loggedEx(x.id, detail);
  });

  // 앱이 죽어 있던 시간은 운동 시간에 넣지 않는다 — 마지막 입력 + 10분에서 끊는다
  const end = Math.min(Date.now(), (s.lastActiveAt ?? s.startedAt) + IDLE_CUTOFF_MS);
  return {
    userId,
    // 자정 넘겨 끝난 운동은 시작한 날의 기록이다
    date: localDate(new Date(s.startedAt)),
    dayIdx: s.dayIdx,
    dayName: s.dayName,
    exercises,
    totalSets: exercises.reduce((a, x) => a + x.sets, 0),
    totalVolume: exercises.reduce((a, x) => a + x.volume, 0),
    durationSec: Math.max(0, Math.round((end - s.startedAt) / 1000)),
    // 완료를 한 번 눌렀으면 그 시각 — 다시 완료해도 같은 문서(stableDocId)라 중복 기록이 안 생긴다(12/21)
    createdAt: s.finishingAt ?? new Date().toISOString(),
  };
}

// ─── 기기 저장본 복원 실패 대비(12/21 시스템 검수 3 · 통합 검수 2 S2-1 · S2-2) ─────────────
// zustand persist 는 복원 중 오류(읽기 · JSON · migrate · 복원 콜백)가 나면 끝 신호를 안 보낸다 → 로고에서 영원히 멈췄다.
// 깨진 저장본은 지우지 않고 BROKEN_KEY 로 옮겨 두고(문의 때 꺼내 볼 수 있게), 기기에만 있는 것을 꺼내 살린 뒤 새로 연다.
//
// 쓰기 막기(S2-1): 복원이 끝나기(또는 오류 뒤 살리기가 끝나기) 전에는 저장본에 쓰지 않는다. 예전엔 6초 포기 뒤
// 앱이 빈 상태로 set 할 때마다 그 빈 상태(대기열 · 세션 없음)를 저장본 위에 바로 써, 그 틈에 앱이 죽으면 대기열이 영구 유실됐다.
// 막혀 있던 쓰기는 풀릴 때 '그때 값'이 아니라 '지금 상태'를 쓴다(늦은 복원 합치기 결과가 들어간다).
// 복원이 끝내 안 끝나면(저장소가 아예 멈춤) 그 실행 동안은 저장하지 않는다 — 멀쩡할지 모르는 저장본을 빈 상태로 덮는 것보다 낫다.
const STORE_KEY = 'mt-app-store';
const BROKEN_KEY = `${STORE_KEY}.broken`;
const STORE_VERSION = 3;
/** 이만큼 지나도 복원이 안 끝나면 지금 상태로 연다(마지막 안전망) */
const HYDRATION_LIMIT_MS = 6_000;
let hydrationGaveUp = false;
const gaveUpListeners = new Set<() => void>();
/** 깨진 원본을 옮기는 동안 새 상태로 덮어쓰지 않게 쓰기를 잠깐 막는다 */
let writeGate: Promise<unknown> = Promise.resolve();
/** 저장본을 읽어 합친 뒤(또는 오류 뒤 살리기를 끝낸 뒤)에만 쓴다 */
let hydrationSettled = false;
let settleHydration: () => void = () => {};
const hydrationSettledP = new Promise<void>((resolve) => {
  settleHydration = () => {
    hydrationSettled = true;
    resolve();
  };
});
/** 첫 복원 합치기가 끝났는가 — 포기 뒤 늦게 끝난 첫 복원만 합치기로(웹 다른 창 다시 읽기는 기본 병합) */
let firstMergeDone = false;
/**
 * 저장본 버전이 달라 migrate 를 거쳤다(12/21 통합 검수 S2-1) — persist 는 이때 합친 상태를 **한 번 쓰고 그 쓰기를 기다린 다음에야**
 * 복원 끝 신호(onRehydrateStorage)를 보낸다. 그 쓰기까지 '복원이 끝날 때까지' 기다리게 하면 서로 기다려 영영 안 끝난다
 * (로고 6초 + 그 실행 내내 기기 저장이 안 됨). 그래서 합치기 뒤의 그 첫 쓰기 한 번은 기다리지 않고 바로 쓴다.
 */
let migrateWritePending = false;
/** 복원 오류 때 한 번은 다시 읽어 본다(일시 입출력 오류) */
let hydrationRetried = false;

function keepBroken(raw: string): Promise<void> {
  return AsyncStorage.setItem(BROKEN_KEY, raw).catch(() => {});
}

/** createJSONStorage 와 같되, JSON 이 깨졌으면 원본을 옮겨 두고 '저장본 없음'으로 연다 */
function safeJSONStorage<S>(): PersistStorage<S> {
  return {
    getItem: async (name) => {
      const raw = await AsyncStorage.getItem(name);
      if (raw == null) return null;
      try {
        return JSON.parse(raw) as StorageValue<S>;
      } catch (e) {
        console.warn('[appStore] 기기 저장본을 읽지 못해 옮겨 두고 새로 엽니다', e);
        await keepBroken(raw);
        return null;
      }
    },
    setItem: async (name, value) => {
      if (!hydrationSettled && migrateWritePending && firstMergeDone) {
        // migrate 뒤 persist 가 합친 상태를 쓰는 것 — 저장본과 이미 합쳐진 값이라 바로 써도 된다(위 migrateWritePending 설명)
        migrateWritePending = false;
      } else if (!hydrationSettled) {
        await hydrationSettledP;
        // 기다린 사이 상태가 바뀌었다(늦은 복원 합치기 포함) — 그때 값이 아니라 지금 값을 쓴다
        value = { state: partializeState(useAppStore.getState()), version: STORE_VERSION } as unknown as StorageValue<S>;
      }
      await writeGate.catch(() => {});
      await AsyncStorage.setItem(name, JSON.stringify(value));
    },
    removeItem: (name) => AsyncStorage.removeItem(name),
  };
}

function giveUpHydration() {
  if (hydrationGaveUp) return;
  hydrationGaveUp = true;
  [...gaveUpListeners].forEach((l) => l());
  gaveUpListeners.clear();
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 저장본 다시 읽기 간격 — 못 읽으면 쓰기를 막은 채 이만큼 기다렸다 다시(마지막 간격으로 계속, 약 5분까지) */
const SALVAGE_RETRY_MS = [0, 1_000, 3_000, 15_000];
const SALVAGE_MAX_TRIES = 22;

/**
 * 복원이 오류로 끝났다 — 한 번은 다시 읽어 보고(일시 오류), 그래도 안 되면 원본을 옮겨 두고 기기에만 있는 것을 살린 뒤 연다.
 * 저장본을 아예 못 읽으면(읽기 자체가 실패) 쓰기를 막은 채 다시 읽어 본다 — 읽기 전에 새 상태로 덮으면 전부 잃는다.
 */
function onHydrationError(e: unknown) {
  console.warn('[appStore] 기기 저장본 복원 실패', e);
  if (!hydrationRetried) {
    hydrationRetried = true;
    setTimeout(() => { void useAppStore.persist.rehydrate().catch(() => onHydrationError(e)); }, 300);
    return;
  }
  const salvage = (async () => {
    // getItem 이 던지면 '저장본 없음'(null)과 구별한다 — 없음이면 쓸 것이 없고, 실패면 덮으면 안 된다
    let raw: string | null | undefined;
    for (let i = 0; i < SALVAGE_MAX_TRIES && raw === undefined; i++) {
      await sleep(SALVAGE_RETRY_MS[Math.min(i, SALVAGE_RETRY_MS.length - 1)]);
      raw = await AsyncStorage.getItem(STORE_KEY).catch(() => undefined);
      // 첫 번째 실패 뒤엔 앱을 열어 둔다(쓰기는 계속 막힌다) — 로고에서 멈추지 않게
      if (raw === undefined && i === 0) giveUpHydration();
    }
    if (raw === undefined) {
      console.warn('[appStore] 기기 저장본을 끝내 읽지 못해 이번 실행은 저장하지 않습니다');
      return false;
    }
    if (raw == null) return true;
    await keepBroken(raw);
    const s = salvagePersisted(raw);
    if (!s) return true; // JSON 이 깨졌다 — 원본은 BROKEN_KEY 에 남아 있다
    try {
      useAppStore.setState((cur) => applySalvage(cur, s));
    } catch (err) {
      console.warn('[appStore] 살린 기록을 넣지 못했습니다', err);
    }
    // 살린 세션 · 몸 계산이 옛 형식이면 여기서 걸러진다(onRehydrateStorage 와 같은 처리)
    try {
      useAppStore.getState().pruneSession();
    } catch {
      useAppStore.setState({ session: null });
    }
    try {
      const a = useAppStore.getState().analysis;
      if (a) useAppStore.getState().setAnalysis(a);
    } catch {
      useAppStore.setState({ analysis: null });
    }
    return true;
  })();
  writeGate = salvage;
  void salvage.then((ok) => { if (ok) settleHydration(); }).finally(giveUpHydration);
}

/** 기기에 남길 칸 — 유실되면 안 되는 것(session/pendingLogs)과, 오프라인 재시작 때 화면을 채울 캐시 */
/** 서버에 없는 내 설정 — 로그아웃해도 이 기기에 남긴다. 대화(chat)는 넣지 않는다 */
type LeftSettings = Pick<AppState, 'diet' | 'care' | 'coachBook' | 'careLog' | 'cardioPick' | 'cardioVals' | 'ptWeek'>;
const settingsOf = (s: AppState): LeftSettings => ({ diet: s.diet, care: s.care, coachBook: s.coachBook, careLog: s.careLog, cardioPick: s.cardioPick, cardioVals: s.cardioVals, ptWeek: s.ptWeek });

function partializeState(s: AppState) {
  const kept = savedMeals(s.meals, s.syncMarks.mealsAt);
  return {
    ownerUid: s.ownerUid,
    cachedUser: s.cachedUser,
    // 내가 맞춘 휴식 — 계정별(uid 열쇠)이라 로그아웃 · 계정 바뀜에도 남긴다
    restByUser: s.restByUser,
    leftHere: s.leftHere,
    care: s.care,
    pickedDay: s.pickedDay,
    todayOnly: s.todayOnly,
    lastDone: s.lastDone,
    counted: s.counted,
    coachBook: s.coachBook,
    careLog: s.careLog,
    cardioPick: s.cardioPick,
    cardioVals: s.cardioVals,
    ptWeek: s.ptWeek,
    profile: s.profile,
    plan: s.plan,
    planDirtyAt: s.planDirtyAt,
    logs: s.logs.slice(0, LOGS_KEEP),
    weights: s.weights.slice(0, 30),
    // 다시 켰을 때 서버를 읽기 전까지 보일 만큼만. 잘라 냈으면 '읽은 시각'도 비워 바로 다시 읽는다(12/25 — 지난 날이 '기록 없음'이 됐다)
    meals: kept.meals,
    // 식사 대기열은 기록마다 userId 가 있어 로그아웃 · 계정 바뀜에도 남긴다(pendingLogs 와 같다)
    pendingMeals: s.pendingMeals,
    session: s.session,
    pendingLogs: s.pendingLogs,
    pendingRejects: s.pendingRejects,
    diet: s.diet,
    chat: s.chat,
    coachQuota: s.coachQuota,
    syncMarks: { ...s.syncMarks, mealsAt: kept.mealsAt },
    analysis: s.analysis,
    project: s.project,
    checkins: s.checkins,
    onboardSave: s.onboardSave,
  };
}

/** 새 운동 — 오늘 고른 것(아픈 곳 · 시간 · 가볍게)을 얹어 시작한다. 저장된 루틴은 그대로다(utils/todayFit.ts) */
function startFitted(st: AppState, s: Pick<SessionState, 'dayIdx' | 'dayName' | 'exIdx' | 'data'>): SessionState {
  const now = Date.now();
  const session: SessionState = { ...s, startedAt: now, lastActiveAt: now, restEndsAt: null };
  const care = todayOf(st.care, careDay());
  const t: Today = { ...care, mins: minsFor(s.data.map((d) => d.id), care.mins) };
  const ctx = fitCtx(st.profile, prefsOf(st.restByUser, st.ownerUid));
  return fitSession(session, ctx, t, t.mins != null ? now + t.mins * 60_000 : null, now);
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      ownerUid: null,
      cachedUser: null,
      restByUser: {},
      leftHere: {},
      care: NO_CARE,
      pickedDay: null,
      todayOnly: null,
      lastDone: null,
      counted: {},
      coachBook: NO_BOOK,
      careLog: NO_LOG,
      cardioPick: null,
      cardioVals: {},
      ptWeek: null,
      ptSmart: false,
      profile: null,
      plan: null,
      planDirtyAt: null,
      session: null,
      summary: null,
      pendingLogs: [],
      pendingRejects: {},
      logs: [],
      weights: [],
      meals: [],
      pendingMeals: [],
      diet: null,
      dietLoading: false,
      chat: [],
      chatBusy: false,
      coachQuota: null,
      analysis: null,
      project: null,
      checkins: [],
      onboardSave: null,
      syncMarks: NO_SYNC,

      setOwner: (uid) => {
        // 다른 계정이 로그인하면 기기에 남은 이전 사용자 데이터를 폐기한다.
        // pendingLogs 는 로그마다 userId 가 있어 남겨 둔다 — 그 계정이 다시 로그인하면 올라간다.
        // restByUser(내가 맞춘 휴식)도 uid 열쇠라 남긴다 — 새 계정은 자기 칸만 읽는다.
        if (uid && get().ownerUid && get().ownerUid !== uid) {
          set({
            leftHere: leave(get().leftHere, get().ownerUid, settingsOf(get())),
            cachedUser: null, profile: null, care: NO_CARE, pickedDay: null, todayOnly: null, coachBook: NO_BOOK, careLog: NO_LOG, cardioPick: null, cardioVals: {}, ptWeek: null, plan: null, planDirtyAt: null, logs: [], weights: [], meals: [],
            session: null, lastDone: null, summary: null, diet: null, chat: [], coachQuota: null, syncMarks: NO_SYNC,
            analysis: null, project: null, checkins: [], onboardSave: null,
          });
        }
        // 이 기기에서 로그아웃했던 계정이 다시 들어왔다 — 두고 간 설정을 돌려준다
        const mine = uid && get().ownerUid !== uid ? get().leftHere?.[uid] : undefined;
        set({
          ownerUid: uid,
          ...(mine && uid ? { diet: mine.diet ?? null, care: mine.care ?? NO_CARE, coachBook: normBook(mine.coachBook), careLog: normLog(mine.careLog), cardioPick: mine.cardioPick ?? null, cardioVals: normMine(mine.cardioVals), ptWeek: normPtWeek(mine.ptWeek), leftHere: forget(get().leftHere, uid) } : {}),
        });
      },
      setCachedUser: (u) => set({ cachedUser: u }),

      setProfile: (p) => set({ profile: p }),
      setPlan: (plan) => set({ plan }),
      setPlanLocal: (plan, at) => set({ plan, planDirtyAt: at }),
      clearPlanDirty: (at) => set((s) => (at === undefined || s.planDirtyAt === at ? { planDirtyAt: null } : {})),
      markFinishing: () => {
        const s = get().session;
        if (!s || s.finishingAt) return;
        set({ session: { ...s, finishingAt: new Date().toISOString() } });
      },

      startSession: (dayIdx, replace = false) => {
        const { plan, session, profile } = get();
        if (session && !replace) return false;
        const lv = (profile?.level ?? 2) as 1 | 2 | 3;
        const day = plan?.days[dayIdx];
        if (!day || !day.ids.length) return false;
        // 오늘만 바꾼 운동이 있으면 그것까지 — 목록에 보이는 그대로 시작한다(12/29)
        const data: ExerciseSession[] = onlyIds(day.ids, dayIdx, onlyOf(get().todayOnly, { plan, logs: get().logs, today: careDay() }))
          .filter((id) => !!exById(id))
          .map((id) => {
            const ex = exById(id);
            const count = ex ? prescription(ex, lv, day.sets).sets : 3;
            return { id, sets: Array.from({ length: count }, () => ({ w: '', r: '', done: false })) };
          });
        if (!data.length) return false;
        set({ summary: null, session: startFitted(get(), { dayIdx, dayName: day.name, exIdx: 0, data }) });
        return true;
      },

      setTodayOnly: (todayOnly) => set({ todayOnly }),
      editBook: (fn) => set((s) => ({ coachBook: fn(normBook(s.coachBook)) })),
      editLog: (fn) => set((s) => ({ careLog: fn(normLog(s.careLog)) })),
      pickCardio: (id) => set({ cardioPick: id }),
      setCardioVals: (id, steps) => set((s) => {
        const { [id]: _old, ...rest } = s.cardioVals;
        return { cardioVals: steps ? { ...rest, [id]: { steps, at: new Date().toISOString() } } : rest };
      }),
      setPtWeek: (week) => set({ ptWeek: normPtWeek(week) }),
      setPtSmart: (on) => { if (get().ptSmart !== on) set({ ptSmart: on }); },

      pickDay: (idx) => set((s) => ({ pickedDay: pickDayOf(idx, s.plan, s.logs, careDay(), s.ptSmart) })),

      startCustom: (name, ids, replace = false) => {
        const { session, profile } = get();
        if (session && !replace) return false;
        const lv = (profile?.level ?? 2) as 1 | 2 | 3;
        const data: ExerciseSession[] = [...new Set(ids)]
          .filter((id) => !!exById(id))
          .map((id) => ({ id, sets: Array.from({ length: prescription(exById(id)!, lv).sets }, () => ({ w: '', r: '', done: false })) }));
        if (!data.length) return false;
        set({ summary: null, session: startFitted(get(), { dayIdx: -1, dayName: name.slice(0, 40), exIdx: 0, data }) });
        return true;
      },

      applyOnboard: (pick) => set((st) => ({ care: onboardCare(st.care, pick) })),

      applyToday: (patch, why) => {
        const { care, session: s, profile } = get();
        const day = careDay();
        const log = normLog(get().careLog);
        // 아프다고 한 곳은 나았다고 할 때까지 이어서 챙긴다(utils/careFollow.ts)
        const hurt = patch.pain ? hurtAfter(log.hurt, todayOf(care, day).pain, patch.pain, day) : log.hurt;
        if (!s) {
          const next = withCare(care, patch, day);
          set({ care: next, careLog: { ...log, hurt, why: whyOf(log.why, care, next, day, { ...why, hurt: log.hurt }) } });
          return;
        }
        // 운동 중에 고른 시간은 이번 운동에만 — 오늘 또 시작할 운동까지 짧아지지 않게
        const { mins, ...rest } = patch;
        const now = Date.now();
        const t: Today = {
          pain: rest.pain ?? s.fit?.pain ?? [],
          light: rest.light ?? s.fit?.light ?? false,
          mins: mins === undefined ? s.fit?.mins ?? null : mins,
        };
        const until = mins === undefined ? s.fit?.until ?? null : mins == null ? null : now + mins * 60_000;
        const ctx = fitCtx(profile, prefsOf(get().restByUser, get().ownerUid));
        set({ care: withCare(care, rest, day), careLog: { ...log, hurt }, session: { ...fitSession(s, ctx, t, until, now), lastActiveAt: now } });
      },

      setVal: (si, field, v) => {
        const s = get().session;
        if (!s) return;
        const data = s.data.map((ex, ei) =>
          ei === s.exIdx
            ? { ...ex, sets: ex.sets.map((st, i) => (i === si ? { ...st, [field]: v } : st)) }
            : ex
        );
        set({ session: { ...s, data, lastActiveAt: Date.now() } });
      },

      toggleSet: (si) => {
        const s = get().session;
        if (!s) return;
        const justDone = !s.data[s.exIdx].sets[si].done;
        const data = s.data.map((ex, ei) =>
          ei === s.exIdx
            ? { ...ex, sets: ex.sets.map((st, i) => (i === si ? { ...st, done: !st.done } : st)) }
            : ex
        );
        // 휴식 — 이 종목에 내가 맞춰 둔 값이 있으면 그 값, 없으면 권장값(12/21)
        const exId = s.data[s.exIdx].id;
        // 오늘만 짧게 잡은 휴식(시간 맞추기)이 있으면 그것이 먼저(12/25)
        const restSec = s.fit?.rest?.[exId] ?? restFor(prefsOf(get().restByUser, get().ownerUid), exId, recRestOf(exId, get().profile));
        // 체크를 풀 때는 진행 중인 휴식을 건드리지 않는다
        set({
          session: {
            ...s, data, lastActiveAt: Date.now(),
            restEndsAt: justDone ? Date.now() + restSec * 1000 : s.restEndsAt,
            restOf: justDone ? { id: exId, sec: restSec, start: restSec } : s.restOf,
            setOn: null,
          },
        });
      },

      addSet: () => {
        const s = get().session;
        // 한 종목 세트 상한(12/21) — 서버 기록 규칙(세트 합 500)을 나눠 담기로도 못 맞추는 일이 없게. 안내는 화면이
        if (!s || (s.data[s.exIdx]?.sets.length ?? 0) >= MAX_SETS_PER_EX) return;
        const data = s.data.map((ex, ei) =>
          ei === s.exIdx ? { ...ex, sets: [...ex.sets, { w: '', r: '', done: false }] } : ex
        );
        set({ session: withData(s, data) });
      },

      removeSet: (si) => {
        const s = get().session;
        if (!s) return;
        const data = s.data.map((ex, ei) =>
          ei === s.exIdx && ex.sets.length > 1
            ? { ...ex, sets: ex.sets.filter((_, i) => i !== si) }
            : ex
        );
        set({ session: withData(s, data) });
      },

      applyWeight: (kg, from) => {
        const s = get().session;
        const cur = s?.data[s.exIdx];
        if (!s || !cur) return;
        const data = s.data.map((ex, ei) => (ei === s.exIdx ? { ...ex, sets: withOpenWeight(ex.sets, kg, from) } : ex));
        set({ session: { ...s, data, lastActiveAt: Date.now(), suggestOff: withSuggestOff(s.suggestOff, cur.id) } });
      },

      hideSuggest: (exId) => {
        const s = get().session;
        if (!s) return;
        set({ session: { ...s, suggestOff: withSuggestOff(s.suggestOff, exId) } });
      },

      startRest: (sec) => {
        const s = get().session;
        if (!s) return;
        set({ session: { ...s, restEndsAt: Date.now() + sec * 1000 } });
      },

      stopRest: () => {
        const s = get().session;
        if (!s) return;
        set({ session: { ...s, restEndsAt: null } });
      },

      // 세트 시작(12/26) — 쉬는 중이면 쉬는 시간을 끝내고 그 세트를 '하는 중'으로
      beginSet: (si) => {
        const s = get().session;
        const ex = s?.data[s.exIdx];
        if (!s || !ex?.sets[si] || ex.sets[si].done) return;
        const now = Date.now();
        set({ session: { ...s, restEndsAt: null, lastActiveAt: now, setOn: { ex: ex.id, si, at: now } } });
      },

      // ±15초(12/21) — 남은 시간은 예전과 똑같이 바뀌고(남은 시간보다 많이 줄이면 건너뛰기), 바꾼 길이를 그 종목의 휴식으로 기억한다
      nudgeRest: (delta, left, once) => {
        const s = get().session;
        if (!s) return;
        const uid = get().ownerUid;
        // 이 휴식을 시작한 종목 — 옛 저장본에서 이어 온 세션(restOf 없음 · 모양이 다름)은 지금 보는 종목으로 본다
        const of = s.restOf && typeof s.restOf.id === 'string' && validRest(s.restOf.sec) ? s.restOf : null;
        const id = of?.id ?? s.data[s.exIdx]?.id;
        const base = id ? recRestOf(id, get().profile) : REST_FALLBACK;
        const today = !!id && onlyToday(s, id);
        const keepToday = (sec: number) => (today && s.fit && id ? { fit: { ...s.fit, rest: { ...s.fit.rest, [id]: sec } } } : {});
        const planned = of?.sec ?? (id ? restFor(prefsOf(get().restByUser, uid), id, base) : base);
        const plan = nudgePlan(left, planned, delta);
        // 건너뛰기와 같다 — 이번 휴식에서 줄여 온 것은 '건너뛰려던 것'으로 보고, 기억을 이 휴식이 시작할 때 값으로 되돌린다
        if (!plan) {
          const start = of && validRest(of.start) ? of.start : null;
          set({
            session: { ...s, restEndsAt: null, ...(start != null ? keepToday(start) : {}) },
            ...(id && uid && !today && start != null ? { restByUser: withRest(get().restByUser, uid, id, start, base) } : {}),
          });
          return;
        }
        // 알림에는 '이 종목의 휴식을 바꿨다'는 말도 되돌리기도 없다 — 한 번 누른 30초가 그 종목에 계속 남지 않게(12/25)
        if (once) { set({ session: { ...s, restEndsAt: Date.now() + plan.left * 1000 } }); return; }
        set({
          session: { ...s, restEndsAt: Date.now() + plan.left * 1000, ...(id ? { restOf: { id, sec: plan.planned, start: of?.start ?? planned } } : {}), ...keepToday(plan.planned) },
          // 기억은 권장값의 절반까지만 내려간다(rememberedRest) — 이번 휴식의 남은 시간은 위에서 그대로 줄었다
          ...(id && uid && !today ? { restByUser: withRest(get().restByUser, uid, id, rememberedRest(plan.planned, base), base) } : {}),
        });
      },

      resetRest: (exId) => {
        const uid = get().ownerUid;
        const s = get().session;
        // 오늘만 짧게 잡은 것도 같이 되돌린다
        if (s?.fit?.rest && exId in s.fit.rest) {
          const { [exId]: _, ...rest } = s.fit.rest;
          set({ session: { ...s, fit: { ...s.fit, rest } } });
        }
        if (!uid) return;
        set({ restByUser: withoutRest(get().restByUser, uid, exId) });
      },

      forgetRestOf: (uid) => {
        if (!uid) return;
        // 지운 계정이 두고 간 설정도 지운다. 이어서 불리는 resetAll 이 다시 남기지 않게 주인도 비운다
        set((s) => ({ restByUser: withoutUser(s.restByUser, uid), leftHere: forget(s.leftHere, uid), ownerUid: s.ownerUid === uid ? null : s.ownerUid }));
      },

      goToEx: (exIdx) => {
        const s = get().session;
        if (!s) return;
        const idx = Math.max(0, Math.min(s.data.length - 1, exIdx));
        // 다른 종목으로 가면 하던 세트 표시는 내린다 — 돌아왔을 때 몇 분째 '하는 중'으로 보이지 않게
        set({ session: { ...s, exIdx: idx, ...(idx !== s.exIdx && s.setOn ? { setOn: null } : {}) } });
      },

      moveEx: (delta) => get().goToEx((get().session?.exIdx ?? 0) + delta),

      swapExercise: (newId, at) => {
        const s = get().session;
        const target = exById(newId);
        const pos = at ?? s?.exIdx ?? -1;
        if (!s || !target || !s.data[pos]) return;
        if (s.data.some((x, i) => x.id === newId && i !== pos)) return; // 중복 방지
        const cur = s.data[pos];
        // 이미 끝낸 세트는 원래 종목의 기록으로 남기고, 남은 세트만 새 종목으로 잇는다
        // (12/14 검수: 2세트를 하고 바꾸면 그 2세트가 말없이 지워졌다)
        const done = cur.sets.filter((st) => st.done);
        const rxSets = prescription(target, (get().profile?.level ?? 2) as 1 | 2 | 3).sets;
        const total = cur.sets.length || rxSets;
        // 다른 부위로 바꾸면(12/18 다른 계열 교체) 남은 세트가 아니라 새 종목의 세트 수로 시작한다
        const otherPart = exById(cur.id)?.part !== target.part;
        const next: ExerciseSession = {
          id: newId,
          sets: Array.from({ length: otherPart ? rxSets : Math.max(1, total - done.length) }, () => ({ w: '', r: '', done: false })),
        };
        const data = s.data.flatMap((ex, ei) => (ei !== pos ? [ex] : done.length ? [{ ...ex, sets: done }, next] : [next]));
        // 끝낸 세트가 남아 한 칸 늘면, 바꾼 종목을 보던 사람은 새 종목으로 · 그 뒤를 보던 사람은 보던 종목 그대로
        set({ session: withData(s, data, { exIdx: done.length && pos <= s.exIdx ? s.exIdx + 1 : s.exIdx }) });
      },

      appendExercise: (newId, stay, sets) => {
        const s = get().session;
        const target = exById(newId);
        if (!s || !target) return false;
        if (s.data.some((x) => x.id === newId)) return false; // 이미 있는 종목
        if (s.data.length >= LOG_MAX_EX) return false; // 12/21 기록 한 건 종목 상한(서버 규칙 30) — 안내는 화면이
        const data = [
          ...s.data,
          { id: newId, sets: Array.from({ length: sets ?? prescription(target, (get().profile?.level ?? 2) as 1 | 2 | 3).sets }, () => ({ w: '', r: '', done: false })) },
        ];
        set({ session: withData(s, data, { exIdx: stay ? s.exIdx : data.length - 1 }) });
        return true;
      },

      undoCoachEx: (ins, out, was) => {
        const s = get().session;
        const mine = s?.data.filter((x) => ins.includes(x.id)) ?? [];
        if (!s || !mine.length || mine.some((x) => x.sets.some((st) => st.done || st.w || st.r))) return false;
        const seen = s.data[s.exIdx]?.id;
        const kept = out ? s.data.findIndex((x) => x.id === out) : -1;
        if (out && kept < 0) {
          // 끝낸 세트 없이 통째로 바뀐 것 — 같은 자리에 바꾸기 전 세트 그대로(세트 수 · 적어 둔 무게)
          const data = s.data.map((x) => (x.id === mine[0].id ? { id: out, sets: was?.length ? was.map((st) => ({ ...st })) : x.sets } : x));
          set({ session: withData(s, data, { exIdx: s.exIdx }) });
          return true;
        }
        // 끝낸 세트는 원래 종목에 남아 있다 — 바꾸기 전에 남아 있던 세트를 거기로 돌려준다(새 종목의 세트 수가 아니라)
        const left = was?.filter((st) => !st.done).map((st) => ({ ...st })) ?? mine[0].sets;
        const data = s.data.filter((x) => !ins.includes(x.id))
          .map((x) => (x.id === out ? { ...x, sets: [...x.sets, ...left] } : x));
        if (!data.length) return false;
        const at = data.findIndex((x) => x.id === (ins.includes(seen ?? '') ? out : seen));
        set({ session: withData(s, data, { exIdx: at >= 0 ? at : Math.min(s.exIdx, data.length - 1) }) });
        return true;
      },

      reorderEx: (from, to) => {
        const s = get().session;
        if (!s || from === to || from < 0 || to < 0 || from >= s.data.length || to >= s.data.length) return;
        const curItem = s.data[s.exIdx];
        const data = [...s.data];
        const [x] = data.splice(from, 1);
        data.splice(to, 0, x);
        set({ session: withData(s, data, { exIdx: Math.max(0, data.indexOf(curItem)) }) });
      },

      buildLog: (userId) => {
        const s = get().session;
        return s ? logFromSession(s, userId) : null;
      },

      // 오늘 운동이 끝났다 — 시간 · 가볍게는 여기까지(다음 운동이 짧아져 있지 않게). 아픈 곳 · 늘 같은 시간은 회원이 끌 때까지 남는다
      setCounted: (createdAt, volume) => set((st) => ({ counted: markCounted(st.counted, createdAt, volume) })),
      closeSession: (prIds) => set((st) => ({ session: null, lastDone: st.session?.finishingAt ? { ...st.session, prIds } : st.lastDone, care: afterWorkout(st.care, careDay(st.session?.startedAt), localDate(new Date(st.session?.startedAt ?? Date.now()))) })),
      clearSession: () => set({ session: null, summary: null }),
      resumeDone: () => {
        const { session, lastDone, logs } = get();
        const now = Date.now();
        if (session || !lastDone || !canResume(lastDone, logs, now)) return false;
        const log = logs.find((l) => l.createdAt === lastDone.finishingAt);
        set({ summary: null, session: reopen(lastDone, log?.durationSec ?? 0, now) });
        return true;
      },
      setSummary: (summary) => set({ summary }),

      pruneSession: () => {
        const s = get().session;
        if (!s || Date.now() - s.startedAt <= SESSION_TTL_MS) return;
        // 입력한 세트가 있으면 버리지 않고 저장 대기열로 옮긴다 (다음 실행에서 서버로 올라간다)
        const uid = get().ownerUid;
        const log = uid ? logFromSession(s, uid) : null;
        if (log && log.totalSets > 0) {
          // 같은 시각(완료 저장 중 앱이 꺼져 이미 대기열에 있는 기록)이면 바꿔 넣는다 — 두 번 들어가면 stats 가 두 번 더해졌다(12/21 통합 검수 2 S3-3)
          set((st) => ({ session: null, pendingLogs: [...st.pendingLogs.filter((l) => l.createdAt !== log.createdAt), log],
            // 끝내기를 잊고 간 운동도 끝난 운동이다 — 가볍게 한 날을 적어 두지 않으면 낮춘 무게가 다음 운동의 기본값이 된다(12/25)
            care: afterWorkout(st.care, careDay(s.startedAt), log.date) }));
        } else {
          set({ session: null });
        }
      },

      queuePending: (log) =>
        set((s) => (
          // 같은 시각(= 같은 문서)이면 새 내용으로 바꾼다(12/21) — 복구된 세션을 더 하고 다시 완료하면 늘어난 세트가 올라가게
          s.pendingLogs.some((l) => l.createdAt === log.createdAt)
            ? { pendingLogs: s.pendingLogs.map((l) => (l.createdAt === log.createdAt ? log : l)) }
            : { pendingLogs: [...s.pendingLogs, log] }
        )),
      dropPending: (createdAt) =>
        set((s) => ({
          pendingLogs: s.pendingLogs.filter((l) => l.createdAt !== createdAt),
          ...(createdAt in normMarks(s.pendingRejects) ? { pendingRejects: unmark(s.pendingRejects, [createdAt]) } : {}),
        })),
      markRejected: (createdAt) => set((s) => ({ pendingRejects: markReject(s.pendingRejects, createdAt, new Date().toISOString()) })),
      discardPending: (createdAts) => {
        const gone = new Set(createdAts);
        set((s) => ({
          pendingLogs: s.pendingLogs.filter((l) => !gone.has(l.createdAt)),
          pendingRejects: unmark(s.pendingRejects, createdAts),
          // 서버에 있는 기록(진짜 id)은 건드리지 않는다 — 기기 사본만
          logs: s.logs.filter((l) => !(gone.has(l.createdAt) && l.id === `local-${l.createdAt}`)),
        }));
      },

      addLog: (log) =>
        set((s) => {
          const rest = s.logs.filter((l) => l.createdAt !== log.createdAt);
          // 꽉 찬 기기에 가장 오래된 것보다 더 옛 기록은 두지 않는다 — 그 사이가 빈 채로 '다 있는 것'처럼 보인다(서버에는 있다)
          if (rest.length >= LOGS_KEEP && log.createdAt < rest[rest.length - 1].createdAt) return {};
          const logs = [log, ...rest];
          // 지난 날에 적은 운동은 제자리에 — 맨 앞에 두면 '지난 기록' · 다음 운동이 그것을 가장 최근으로 본다(2027-01-02)
          return { logs: rest[0] && rest[0].createdAt > log.createdAt ? logs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) : logs };
        }),
      setLogs: (logs) => set({ logs }),
      addWeight: (w) =>
        set((s) => ({ weights: [w, ...s.weights.filter((x) => !w.createdAt || x.createdAt !== w.createdAt)] })),
      setWeights: (ws) => set({ weights: ws }),
      addMeal: (m) => set((s) => ({ meals: putMeal(s.meals, m) })),
      removeMeal: (createdAt) => set((s) => ({ meals: s.meals.filter((x) => x.createdAt !== createdAt) })),
      setMeals: (ms) => set({ meals: ms }),
      queueMealOp: (op) => set((s) => ({
        pendingMeals: [...s.pendingMeals.filter((x) => x.m.createdAt !== op.m.createdAt), op],
      })),
      dropMealOp: (createdAt) => set((s) => ({ pendingMeals: s.pendingMeals.filter((x) => x.m.createdAt !== createdAt) })),
      dropMealJob: (job) => set((s) => ({ pendingMeals: s.pendingMeals.filter((x) => x !== job) })),
      setSyncMark: (key, at) => set((s) => ({ syncMarks: { ...s.syncMarks, [key]: at } })),

      setDiet: (d) => set({ diet: d }),
      setDietLoading: (v) => set({ dietLoading: v }),

      addChat: (msg) => set((s) => {
        // 운동 중에 물은 말이면 답이 운동을 끝낸 뒤에 와도 그 운동 이야기다(12/28) — 저장된 루틴을 바꾸는 버튼이 되지 않게
        const asked = msg.next ? [...s.chat].reverse().find((m) => m.role === 'user')?.during : undefined;
        const during = msg.role === 'user' || msg.next ? s.session?.startedAt ?? asked : undefined;
        return { chat: [...s.chat, { at: Date.now(), ...(during ? { during } : {}), ...msg }].slice(-CHAT_KEEP) };
      }),
      markCoachMeal: (msg, logged) => set((s) => ({ chat: s.chat.map((m) => (m === msg ? { ...m, logged } : m)) })),
      markCoachMove: (msg, moved) => set((s) => ({ chat: s.chat.map((m) => (m === msg ? { ...m, moved: moved ?? undefined } : m)) })),
      // 대화를 지우면 거기서 모아 둔 것도 지운다 — 지운 말로 '반영할까요?' 가 뜨지 않게
      // 하루에 몇 번 말했는지 · 아프다고 누른 답 · 조심해야 하는 때는 남긴다 — 지울 때마다 다시 말을 걸지 않게
      clearChat: () => set((s) => { const b = normBook(s.coachBook); return { chat: [], coachBook: { ...NO_BOOK, day: b.day, autos: b.autos, hints: b.hints, talk: b.talk } }; }),
      setChatBusy: (v) => set({ chatBusy: v }),
      setCoachQuota: (coachQuota) => set({ coachQuota }),

      // 예전 엔진으로 저장된 분석(허리 범위 검사 전)은 지금 엔진 값으로 — 화면마다 몸 숫자가 달라지지 않게(검수 1-1)
      setAnalysis: (a) => set({ analysis: a ? normalizeStoredAnalysis(a) : a }),
      setProject: (p) => set((s) => ({
        project: p,
        // 다른 프로젝트로 바뀌면 이전 체크인은 화면에 남기지 않는다
        checkins: p && s.project?.id === p.id ? s.checkins : [],
      })),
      // 12건에서 자르면 12개월 넘는 프로젝트의 13번째부터 기록 · 그래프가 빠졌다(12/21 검수 S1-2 — 체크인 날짜는 이제 개수와 무관)
      setCheckins: (list) => set({ checkins: list.slice(0, 40) }),
      setOnboardSave: (onboardSave) => set({ onboardSave }),

      // 로그아웃. pendingLogs 는 userId 가 붙어 있으니 남긴다 — 다시 로그인하면 올라간다.
      // restByUser(내가 맞춘 휴식)도 uid 열쇠라 남긴다 — 같은 계정으로 다시 들어오면 그대로, 다른 계정은 자기 칸만 읽는다.
      resetAll: () =>
        set({
          leftHere: leave(get().leftHere, get().ownerUid, settingsOf(get())),
          ownerUid: null, cachedUser: null, profile: null, care: NO_CARE, pickedDay: null, todayOnly: null, coachBook: NO_BOOK, careLog: NO_LOG, cardioPick: null, cardioVals: {}, ptWeek: null, plan: null, planDirtyAt: null,
          session: null, lastDone: null, summary: null,
          logs: [], weights: [], meals: [],
          diet: null, dietLoading: false,
          chat: [], chatBusy: false, coachQuota: null,
          analysis: null, project: null, checkins: [], onboardSave: null,
          syncMarks: NO_SYNC,
        }),
    }),
    {
      name: STORE_KEY,
      storage: safeJSONStorage(),
      // 유실되면 안 되는 것(session/pendingLogs)과, 오프라인 재시작 때 화면을 채울
      // 캐시(cachedUser/profile/plan/logs/weights)를 기기에 남긴다.
      // 캐시는 서버 응답이 오면 덮어쓴다 — 원본은 언제나 서버다.
      partialize: partializeState,
      version: STORE_VERSION,
      // 12/21 통합 검수 2 S2-1 — 6초 포기 뒤 늦게 끝난 첫 복원은 그 사이 상태와 합친다(대기열 · 플랜 표시 · 세션을 덮지 않게)
      merge: (persisted, current) => {
        const late = hydrationGaveUp && !firstMergeDone;
        firstMergeDone = true;
        // 코치 수첩이 깨졌거나 칸이 모자라면 코치 탭이 오류 화면으로 멈췄다(12/29) — 불러올 때 모양을 바로잡는다
        if (!late) { const all = { ...current, ...(persisted as Partial<AppState>) }; return { ...all, coachBook: normBook(all.coachBook), careLog: normLog(all.careLog), cardioVals: normMine(all.cardioVals) }; }
        const { state, droppedSession } = mergeLateHydration(persisted as Partial<AppState> | undefined, current);
        state.coachBook = normBook(state.coachBook);
        state.careLog = normLog(state.careLog);
        state.cardioVals = normMine(state.cardioVals);
        // 내가 맞춘 휴식은 계정 · 종목마다 합친다(그 사이 바꾼 값이 이긴다) — 앞 계정의 저장본이어도 그 계정 칸은 남긴다
        state.restByUser = mergeRest((persisted as Partial<AppState> | undefined)?.restByUser, current.restByUser);
        state.leftHere = { ...(persisted as Partial<AppState> | undefined)?.leftHere, ...current.leftHere };
        // 거절 횟수도 기록마다 합친다(그 사이 센 것이 이긴다) — 줄어들면 몇 번 더 다시 올릴 뿐이라 안전한 쪽
        state.pendingRejects = { ...normMarks((persisted as Partial<AppState> | undefined)?.pendingRejects), ...normMarks(current.pendingRejects) };
        // 저장본의 진행 중 운동이 그 사이 시작한 운동에 밀렸다 — 입력한 세트가 있으면 기록 대기열로(pruneSession 과 같은 처리)
        const uid = state.ownerUid;
        if (droppedSession && uid) {
          try {
            const log = logFromSession(droppedSession, uid);
            if (log.totalSets > 0 && !state.pendingLogs.some((l) => l.createdAt === log.createdAt)) {
              state.pendingLogs = [...state.pendingLogs, log];
            }
          } catch { /* 옛 형식 세션 — 원본은 저장본에 그대로 있다가 다음 쓰기에 바뀐다 */ }
        }
        console.warn('[appStore] 늦게 끝난 복원을 지금 상태와 합쳤습니다');
        return state;
      },
      migrate: (persisted, version) => {
        migrateWritePending = true;
        // v1 에는 ownerUid·pendingLogs 가 없었다 — 소유자 불명이므로 폐기한다
        if (version < 2) return { ownerUid: null, session: null, pendingLogs: [], diet: null, chat: [] };
        // v2 → v3: 캐시 필드가 추가됐을 뿐이라 그대로 쓴다.
        // syncMarks 처럼 나중에 더한 칸은 저장본에 없으면 초기값이 남는다(persist 의 얕은 병합) — 버전을 올리지 않았다.
        return persisted as never;
      },
      onRehydrateStorage: () => (state, error) => {
        if (error || !state) { onHydrationError(error); return; }
        // 12/21 여기서 예외가 나면 persist 가 끝 신호를 안 보내 로고에서 멈췄다 — 막고, 문제 칸만 비운다(원본은 BROKEN_KEY 로)
        try {
          state.pruneSession();
        } catch (e) {
          console.warn('[appStore] 저장된 운동 세션을 열지 못했습니다', e);
          writeGate = AsyncStorage.getItem(STORE_KEY).then((raw) => (raw ? keepBroken(raw) : undefined)).catch(() => {});
          useAppStore.setState({ session: null });
        }
        try {
          if (state.analysis) state.setAnalysis(state.analysis);
        } catch (e) {
          // 옛 형식 분석(input 없음 등) — 버리고 서버에서 다시 받게 한다(syncBody 가 bodyAt=0 이면 다시 읽는다)
          console.warn('[appStore] 저장된 몸 계산을 열지 못했습니다', e);
          writeGate = AsyncStorage.getItem(STORE_KEY).then((raw) => (raw ? keepBroken(raw) : undefined)).catch(() => {});
          useAppStore.setState((s) => ({ analysis: null, syncMarks: { ...s.syncMarks, bodyAt: 0 } }));
        }
        // 저장본을 읽어 합쳤다 — 이제부터 쓴다(막혀 있던 쓰기는 지금 상태로 한 번에 들어간다)
        settleHydration();
      },
    }
  )
);

/**
 * 웹: 같은 주소를 연 다른 창(탭)이 저장본을 바꾸면 이 창도 그걸로 다시 읽는다.
 * 안 그러면 옛 상태를 들고 있던 창이 무엇이든 하나 바꾸는 순간 저장본 전체를 옛것으로 덮어써,
 * 새로고침하면 방금 만든 프로젝트가 옛 프로젝트로 돌아간다(12/1 클라이언트 검수).
 * storage 이벤트는 다른 창에서, 값이 실제로 바뀔 때만 온다 — 서로 주고받으며 도는 일은 없다.
 */
if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORE_KEY && e.newValue) void useAppStore.persist.rehydrate();
  });
}

/** 복원이 끝났거나, 실패해서 포기하고 새로 열었다 — 홈 · 운동 탭이 스켈레톤에 갇히지 않게(12/21) */
export const hasHydrated = () => useAppStore.persist.hasHydrated() || hydrationGaveUp;

/**
 * 이 계정이 종목마다 맞춰 둔 휴식(구독) — '약 N분'(sessionMinutes)을 휴식 타이머와 같은 값으로 세려고(12/22).
 * 두 값을 따로 구독하고 렌더 중에 고른다(선택자에서 새 객체를 만들면 매번 다시 그린다).
 */
export function useRestPrefs() {
  const all = useAppStore((s) => s.restByUser);
  const uid = useAppStore((s) => s.ownerUid);
  return prefsOf(all, uid);
}

/**
 * persist 복원이 끝날 때까지 기다린다 — onAuthChange 가 저장된 세션·대기열을 읽기 전에 호출.
 * 12/21 복원이 오류로 끝나거나(끝 신호 없음) HYDRATION_LIMIT_MS 를 넘으면 기다리지 않는다 — 로고에서 멈추지 않게.
 */
export function waitForHydration(): Promise<void> {
  if (hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    let unsub: () => void = () => {};
    let tm: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return;
      done = true;
      unsub();
      gaveUpListeners.delete(finish);
      if (tm) clearTimeout(tm);
      resolve();
    };
    unsub = useAppStore.persist.onFinishHydration(finish);
    gaveUpListeners.add(finish);
    tm = setTimeout(() => {
      console.warn('[appStore] 기기 저장본 복원이 늦어 지금 상태로 엽니다');
      giveUpHydration();
      finish();
    }, HYDRATION_LIMIT_MS);
  });
}
