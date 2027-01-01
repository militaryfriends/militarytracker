/**
 * 결석 알림 — 운동을 3일 넘게 빼먹으면 정해 둔 운동 시간에 부른다(로컬 알림, 서버 · 푸시 키 없음).
 *  · 언제 · 무슨 말인지는 utils/nudge.ts (3 · 4 · 5 · 7 · 10 · 14일째, 쉴수록 세진다).
 *  · 새 기록이 생기거나 설정(세기 · 시간)을 바꾸면 전부 지우고 다시 예약한다.
 *  · 권한은 첫 운동을 마친 뒤에 묻는다(앱을 켜자마자 묻지 않는다).
 *  · 설정은 기기에 저장한다(AsyncStorage 'mt-nudge') — 알림이 울리는 곳이 이 기기라서.
 * expo-notifications 는 네이티브 모듈 — 1.0.0 이전 빌드 · 웹에서는 아무것도 하지 않는다.
 */
import { useLayoutEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import {
  NUDGE_DEFAULT, firstName, isNudgeHour, isNudgeLevel, isWeekHours, nudgeLevelFor, nudgePlan, nudgeTimes, workoutNotice, workoutTimes,
  type Nudge, type NudgeHour, type NudgeLevel,
} from '../utils/nudge';
import { comebackLines, newMemo, parseMemo, type QuoteMemo } from '../utils/comebackLines';
import { keepWords } from '../utils/keepWords';
import { subNotices } from '../utils/subNotice';
import type { Subscription } from '../types';
import { getLang, tr } from '../i18n';
import { checkinNotices } from '../utils/checkinNotice';
import { showAlert } from '../utils/alert';
import { hasNativePart } from '../utils/nativeBuild';
import {
  REST_DROP_KEY, REST_ENDS_KEY, REST_NEXT_KEY, SET_SINCE_KEY, STATUS_TIME_KEY, restCountdownOn, setCountOn, startRestCountdown, startSetCount, statusTimeOn, stopRestCountdown,
} from './restCountdown';
import { onStopwatchTap, stopwatchClear, stopwatchOn, stopwatchShow } from './stopwatch';
import type { StopwatchState } from '../utils/stopwatchState';
import PALETTE from '../theme/palette.json';
import { BACK_NOTICE } from '../data/careTalk';
import { ptAskTimes } from '../utils/pt';
import { afterRest, backAt, missFrom, timesBack, type Rest } from '../utils/restDays';

type N = typeof import('expo-notifications');
let mod: N | null | undefined;
function notifications(): N | null {
  if (mod !== undefined) return mod;
  if (Platform.OS === 'web') return (mod = null);
  try {
    mod = require('expo-notifications') as N;
    mod.setNotificationHandler({
      // 휴식 끝 알림은 앱을 보고 있을 때는 띄우지 않는다 — 화면 안에서 진동 · 휴식 칸이 알려 준다(아래 scheduleRestAlert)
      handleNotification: async (nt) => {
        const tag = (nt.request.content.data as { tag?: string } | undefined)?.tag;
        // 운동 중 표시(아래 showWorkoutNotice)도 앱을 보고 있을 때는 띄우지 않는다.
        // '보고 있을 때'는 AppState 로 가린다 — 앱을 막 떠난 직후(안드로이드는 0.7초쯤)에는 알림 쪽이 아직
        // '앱이 앞에 있다'고 보고 여기로 묻는데, 그때 숨기면 나가자마자 띄우는 '휴식 중' 한 줄이 통째로 사라진다
        // (12/24 에뮬레이터: 쉬는 중에 홈으로 나가도 알림 목록에 아무것도 없었다)
        const hide = (tag === REST_TAG || tag === LIVE_TAG) && AppState.currentState === 'active';
        return { shouldShowBanner: !hide, shouldShowList: !hide, shouldPlaySound: false, shouldSetBadge: false };
      },
    });
  } catch {
    mod = null;
  }
  return mod;
}


// ─── 안드로이드 채널 · 권한 (2026-12-03 대표 폰 검수) ─────────────────────────
// 1) 채널 중요도가 DEFAULT 면 화면 위에 안 뜨고 알림창을 내려야만 보인다 → HIGH(헤즈업).
//    안드로이드는 한 번 만든 채널의 중요도를 앱이 못 바꾼다 → 새 이름(-v2)으로 만들고 옛 채널은 지운다.
// 2) 안드로이드 13+ 는 채널이 하나라도 있어야 알림 권한 창이 뜬다 → 권한을 묻기 전에 채널부터 만든다.
export const CH_REMIND = 'reminders-v2';
export const CH_SUB = 'subscription-v2';
/** 휴식 끝 — 화면 위에 뜨고(HIGH) 길게 두 번 떤다 */
export const CH_REST = 'rest-v1';
/**
 * 휴식 끝 전용 소리(12/25 대표: "알림 소리도 일단 나중에 꺼도 되니까 한 번 넣어보고") — 책상을 두 번 두드리고 한 번 치는 1초짜리.
 * 소리 파일은 빌드에 들어 있어야 한다(app.json expo-notifications `sounds`) → 그 빌드에서만 쓴다(hasNativePart).
 * 끄려면 REST_SOUND_ON 을 false 로 바꿔 업데이트한다 — 기본 알림음으로 돌아간다.
 */
export const REST_SOUND_ON = true;
export const REST_SOUND = 'rest_end.wav';
/** 전용 소리를 쓰는 채널 — 안드로이드는 한 번 만든 채널의 소리를 앱이 못 바꿔서 새 이름으로 만든다 */
export const CH_REST_SOUND = 'rest-v2';
const restSound = (): boolean => REST_SOUND_ON && hasNativePart('restSound');
const restChannel = (): string => (restSound() ? CH_REST_SOUND : CH_REST);
/** 운동 알림(휴식 끝 · 운동 중 표시)의 아이콘 · 버튼 글자 색 — 안드로이드. 앱의 포인트 색 */
const NOTICE_COLOR = PALETTE.dark.red;
let channelsReady = false;
async function ensureChannels(n: N): Promise<void> {
  if (Platform.OS !== 'android' || channelsReady) return;
  await n.setNotificationChannelAsync(CH_REMIND, {
    name: tr('운동 알림'), importance: n.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200],
  });
  await n.setNotificationChannelAsync(CH_SUB, { name: tr('구독 알림'), importance: n.AndroidImportance.HIGH });
  // 전용 소리가 든 빌드면 새 채널(rest-v2)만, 아니면 옛 채널(rest-v1)만 둔다 — 설정의 알림 목록에 같은 이름이 둘 보이지 않게
  const withSound = restSound();
  await n.setNotificationChannelAsync(withSound ? CH_REST_SOUND : CH_REST, {
    name: tr('휴식 끝 알림'), importance: n.AndroidImportance.HIGH, vibrationPattern: [0, 450, 180, 450], sound: withSound ? REST_SOUND : 'default',
    lockscreenVisibility: n.AndroidNotificationVisibility.PUBLIC,
  });
  await n.deleteNotificationChannelAsync(withSound ? CH_REST : CH_REST_SOUND).catch(() => {});
  // 운동 중 표시 — 소리 · 떨림 · 화면 위 배너는 없다. 중요도는 DEFAULT(12/24 에뮬레이터): LOW 는 알림창의 '무음' 묶음 아래에
  // 접힌 채로 깔려서 [+30초] [휴식 끝내기] 버튼이 화살표를 눌러야 나왔다. DEFAULT + 소리 없음이면 위쪽 묶음에 올라와 펼쳐진 채로 보인다.
  // 채널 중요도는 만든 뒤에 못 바꿔서 이름을 v2 로 새로 만들고 옛 채널은 지운다.
  await n.setNotificationChannelAsync(CH_LIVE, {
    name: tr('운동 중 표시'), importance: n.AndroidImportance.DEFAULT,
    sound: null, enableVibrate: false, showBadge: false,
    lockscreenVisibility: n.AndroidNotificationVisibility.PUBLIC,
  });
  await n.deleteNotificationChannelAsync('workout-live-v1').catch(() => {});
  await n.deleteNotificationChannelAsync('reminders').catch(() => {});
  await n.deleteNotificationChannelAsync('subscription').catch(() => {});
  channelsReady = true;
}

export type NotifPerm = 'granted' | 'denied' | 'unsupported';
/** ask=true 면 아직 물을 수 있을 때 권한 창을 띄운다(사용자가 설정에서 직접 켰을 때만) */
async function ensurePerm(n: N, ask: boolean): Promise<NotifPerm> {
  await ensureChannels(n);
  let perm = await n.getPermissionsAsync();
  if (perm.status !== 'granted' && ask && perm.canAskAgain !== false) perm = await n.requestPermissionsAsync();
  return perm.status === 'granted' ? 'granted' : 'denied';
}

/** 지금 알림 권한 — 설정 화면에서 '알림이 꺼져 있어요' 안내에 쓴다 */
export async function notifPermission(): Promise<NotifPerm> {
  const n = notifications();
  if (!n) return 'unsupported';
  try { return await ensurePerm(n, false); } catch { return 'unsupported'; }
}

export type PushAddress = { token: string } | { why: 'unsupported' | 'denied' | 'failed' };
/**
 * 서버가 이 폰에 알림을 보낼 주소 — 관리자의 '새 의견 알림'에만 쓴다(12/31, feedbackPush.ts). 회원 알림은 전부 폰이 스스로 예약한다.
 * 아이폰은 Expo 주소(지금까지의 빌드로도 된다. 푸시 권한 · 애플 푸시 키가 이미 있다).
 * 안드로이드는 구글(FCM) 주소를 그대로 쓴다: 우리 서버가 같은 Firebase 라 따로 열쇠를 만들지 않고 바로 보낼 수 있다.
 * google-services.json 이 든 1.1.5 (28) 빌드부터라, 그 전 빌드에서는 부르지 않는다(부르면 Firebase 가 없다는 오류가 난다).
 */
export async function pushToken(ask: boolean): Promise<PushAddress> {
  const n = notifications();
  if (!n || (Platform.OS === 'android' && !hasNativePart('androidPush'))) return { why: 'unsupported' };
  try {
    if (await ensurePerm(n, ask) !== 'granted') return { why: 'denied' };
    if (Platform.OS === 'android') {
      const { data } = await n.getDevicePushTokenAsync();
      return typeof data === 'string' && data ? { token: data } : { why: 'failed' };
    }
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const { data } = await n.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return data ? { token: data } : { why: 'failed' };
  } catch {
    return { why: 'failed' };
  }
}

// ─── 설정(세기 · 시간) ──────────────────────────────────────────────────────
/** sub = 구독 알림(무료 체험 · 구독이 끝나기 전) 켬/끔 — 기본 켬. checkin = 4주 체크인 날 알림 켬/끔 — 기본 켬 */
/**
 * week = 요일별 운동 시간(일~토 7칸, 시 또는 null=쉬는 날). null 이면 매일 같은 시간(hour).
 * remind = 정해 둔 요일 · 시간에 '운동 시간' 알림 — 요일별로 정했을 때만 쓴다. 기본 끔
 */
export interface NudgePrefs { level: NudgeLevel; hour: NudgeHour; sub: boolean; week: (number | null)[] | null; remind: boolean; checkin: boolean; /** PT 가 끝날 때쯤 한 부위를 묻는다(1/1) — 기본 켬. PT 요일을 정한 사람에게만 */ ptAsk: boolean }
const KEY = 'mt-nudge';
let prefs: NudgePrefs = { ...NUDGE_DEFAULT, sub: true, week: null, remind: false, checkin: true, ptAsk: true };
const listeners = new Set<(p: NudgePrefs) => void>();

export function getNudgePrefs(): NudgePrefs {
  return prefs;
}

export function setNudgePrefs(next: Partial<NudgePrefs>, remember = true) {
  const merged = { ...prefs, ...next };
  if (JSON.stringify(merged) === JSON.stringify(prefs)) return;
  prefs = merged;
  [...listeners].forEach((l) => l(prefs));
  if (remember) AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
}

export async function restoreNudgePrefs(): Promise<void> {
  void loadQuotes();
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    const v = JSON.parse(raw) as { level?: unknown; hour?: unknown; sub?: unknown; week?: unknown; remind?: unknown; checkin?: unknown; ptAsk?: unknown };
    setNudgePrefs({
      ...(isNudgeLevel(v.level) ? { level: v.level } : {}),
      ...(isNudgeHour(v.hour) ? { hour: v.hour } : {}),
      ...(typeof v.sub === 'boolean' ? { sub: v.sub } : {}),
      ...(isWeekHours(v.week) ? { week: v.week } : {}),
      ...(typeof v.remind === 'boolean' ? { remind: v.remind } : {}),
      ...(typeof v.checkin === 'boolean' ? { checkin: v.checkin } : {}),
      ...(typeof v.ptAsk === 'boolean' ? { ptAsk: v.ptAsk } : {}),
    }, false);
  } catch {
    /* 기본값 */
  }
}

export function useNudgePrefs(): NudgePrefs {
  const [p, setP] = useState(prefs);
  useLayoutEffect(() => {
    const l = (v: NudgePrefs) => setP(v);
    listeners.add(l);
    setP(prefs);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return p;
}

/** 이 기기에서 알림이 울릴 수 있는지 — 웹은 못 울린다(설정 화면 안내용) */
export const canNudge = (): boolean => notifications() !== null;

// ─── 한마디(12/26) ──────────────────────────────────────────────────────────
// 결석 알림 본문은 한마디 모음에서 고른다(utils/comebackLines.ts). 이미 받은 문장은 이 기기에 적어 두고 다 돌기 전에는 다시 보내지 않는다.
const QUOTES_KEY = 'mt-quotes';
let quoteMemo: QuoteMemo | null = null;
let quoteLoad: Promise<void> | null = null;
/** 마지막으로 예약한 시각 — 미리 보기도 같은 요일의 말을 고르게 */
let booked: ReturnType<typeof nudgeTimes> = [];
/** 저장된 기억을 한 번만 읽는다 — 앱을 켤 때와 첫 예약이 겹쳐도 두 번 읽어 서로 덮지 않게 */
async function loadQuotes(): Promise<QuoteMemo> {
  quoteLoad ??= AsyncStorage.getItem(QUOTES_KEY).catch(() => null).then((raw) => { quoteMemo = parseMemo(raw); });
  await quoteLoad;
  return quoteMemo ?? newMemo();
}

/** 설정 화면의 '어떤 알림이 오는지' — 한국어는 다음에 나갈 한마디로 보여 준다(고르기만 하고 적지 않는다) */
export function nudgePreview(level: NudgeLevel, hurt: boolean, home: boolean): Nudge[] {
  const lv = nudgeLevelFor(level, hurt);
  const plan = nudgePlan(lv);
  if (lv === 'off' || getLang() !== 'ko') return plan;
  const now = Date.now();
  // 예약된 알림은 그 날짜로, 이미 지났거나 아직 예약이 없으면 오늘 운동한 것으로 친 날짜로
  const times = plan.map(({ days }) => {
    const at = new Date(now + days * 86_400_000);
    at.setHours(prefs.hour, 0, 0, 0);
    return booked.find((x) => x.days === days) ?? { days, at };
  });
  return comebackLines({ plan, level: lv, times, hurt, home, memo: quoteMemo ?? { ...newMemo(), seed: 'mt' }, now }).plan;
}

// ─── 쉬어 가기(12/30) ────────────────────────────────────────────────────────
/** 회원이 쉬겠다고 한 동안(쉬고 와서 아직 운동하지 않은 것까지) — 이 사이에는 운동 알림을 예약하지 않는다. 구독 알림은 그대로다(utils/restDays.ts). 기기에 적는 곳은 appStore.careLog */
let resting: Rest | null = null;
export const setResting = (r: Rest | null): void => { resting = r; };
const BACK_TAG = 'rest-back';
/** 다시 시작하는 날 아침에 한 번. 결석 알림을 꺼 둔 사람은 부르지 않는다. 권한은 여기서 묻지 않는다 */
export function scheduleBack(): Promise<void> { return serial(BACK_TAG, scheduleBackNow); }
async function scheduleBackNow(): Promise<void> {
  const n = notifications();
  if (!n) return;
  try {
    if (await ensurePerm(n, false) !== 'granted') return;
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === BACK_TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    if (!resting || prefs.level === 'off') return;
    const at = backAt(resting);
    if (at.getTime() <= Date.now()) return;
    await n.scheduleNotificationAsync({
      content: { title: keepWords(tr(BACK_NOTICE.title)), body: keepWords(tr(BACK_NOTICE.body)), data: { tag: BACK_TAG, url: '/tabs/home' } },
      trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: at, channelId: CH_REMIND },
    });
  } catch (e) {
    if (__DEV__) console.warn('[reminders:back]', e);
  }
}

// ─── 예약 ───────────────────────────────────────────────────────────────────
const TAG = 'comeback';

/**
 * 같은 종류(태그) 예약은 한 줄로 — 12/21 설정 화면과 탭 레이아웃이 동시에 '지우고 7일 치 예약'을 돌려
 * 둘 다 '예약된 것 없음'을 보고 같은 알림이 두 벌 예약됐다. 앞 실행이 끝난 뒤에 다음 실행이 지우고 다시 단다.
 */
const chains = new Map<string, Promise<unknown>>();
function serial<T>(tag: string, run: () => Promise<T>): Promise<T> {
  const next = (chains.get(tag) ?? Promise.resolve()).catch(() => {}).then(run);
  chains.set(tag, next);
  return next;
}

/**
 * 마지막 운동 기준으로 결석 알림을 다시 예약한다. 세기가 '끔'이면 예약된 것을 지우기만 한다.
 * dayName: 다음에 할 운동 이름(첫 알림에 넣는다). home: 집에서 운동하는 사람(헬스장 이야기를 뺀다).
 */
export function scheduleComeback(lastWorkoutIso: string | null, askPermission: boolean, dayName?: string, hurt = false, home = false): Promise<void> {
  return serial(TAG, () => scheduleComebackNow(lastWorkoutIso, askPermission, dayName, hurt, home));
}
async function scheduleComebackNow(lastWorkoutIso: string | null, askPermission: boolean, dayName?: string, hurt = false, home = false): Promise<void> {
  const n = notifications();
  if (!n || !lastWorkoutIso) return;
  try {
    if (await ensurePerm(n, askPermission && prefs.level !== 'off') !== 'granted') return;
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    let plan = nudgePlan(nudgeLevelFor(prefs.level, hurt), dayName);
    // 쉬겠다고 말하고 쉰 사람에게 매운말은 하지 않는다
    const level = resting && prefs.level === 'hot' ? 'mild' : prefs.level;
    if (level !== prefs.level) plan = nudgePlan(level, dayName);
    if (!plan.length) return;
    const now = Date.now();
    // 쉬겠다고 한 날은 결석으로 치지 않는다 — 돌아온 날부터 다시 센다(12/30)
    const times = nudgeTimes(missFrom(lastWorkoutIso, resting), prefs.hour, now, prefs.week);
    booked = times;
    // 한마디는 한국어만 — 다른 언어는 nudge.ts 의 글이 사전을 거쳐 그대로 나간다
    if (getLang() === 'ko') {
      const said = comebackLines({ plan, level: level === 'hot' ? 'hot' : 'mild', times, dayName, hurt, home, memo: await loadQuotes(), now });
      plan = said.plan;
      quoteMemo = said.memo;
      await AsyncStorage.setItem(QUOTES_KEY, JSON.stringify(said.memo)).catch(() => {});
    }
    for (const { days, at } of times) {
      const p = plan.find((x) => x.days === days);
      if (!p) continue;
      await n.scheduleNotificationAsync({
        // 알림 글자는 OS 가 그린다 — 단어 중간 줄바꿈을 여기서 막는다(src/components/Text 와 같은 방법)
        content: { title: keepWords(tr(p.title)), body: keepWords(tr(p.body)), data: { tag: TAG, url: '/tabs/home' } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: at, channelId: CH_REMIND },
      });
    }
  } catch (e) {
    if (__DEV__) console.warn('[reminders]', e);
  }
}

// ─── 운동 시간 알림(요일별) ──────────────────────────────────────────────────
const WORKOUT_TAG = 'workout-time';

/**
 * 요일별로 정한 운동 시간에 부른다 — 오늘부터 7일 치를 예약하고, 앱을 열거나 운동을 기록할 때마다 다시 예약한다.
 * 꺼져 있거나 요일별 시간을 안 정했으면 예약된 것을 지우기만 한다.
 * askPermission: 설정에서 사용자가 직접 켰을 때만 true.
 * todayName: 오늘 할 날의 이름(12/28) — 하체로 바꿔 둔 날에도 '오늘 차례는 가슴'이라고 불렀다. 첫 알림이 오늘 것일 때만 쓴다.
 */
export function scheduleWorkoutTimes(lastWorkoutIso: string | null, dayName?: string, askPermission = false, todayName = dayName): Promise<void> {
  return serial(WORKOUT_TAG, () => scheduleWorkoutTimesNow(lastWorkoutIso, dayName, askPermission, todayName));
}
async function scheduleWorkoutTimesNow(lastWorkoutIso: string | null, dayName: string | undefined, askPermission: boolean, todayName: string | undefined): Promise<void> {
  const n = notifications();
  if (!n) return;
  try {
    const on = prefs.remind && !!prefs.week;
    if (await ensurePerm(n, askPermission && on) !== 'granted') return;
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === WORKOUT_TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    if (!on || !prefs.week) return;
    const { week } = prefs;
    const times = timesBack((last) => workoutTimes(week, last), lastWorkoutIso, resting);
    for (let i = 0; i < times.length; i++) {
      const p = workoutNotice(i === 0 ? firstName(times[0], dayName, todayName) : undefined);
      await n.scheduleNotificationAsync({
        content: { title: keepWords(tr(p.title)), body: keepWords(tr(p.body)), data: { tag: WORKOUT_TAG, url: '/tabs/home' } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: times[i], channelId: CH_REMIND },
      });
    }
  } catch (e) {
    if (__DEV__) console.warn('[reminders:workout]', e);
  }
}

// ─── PT 끝나고 묻기(2027-01-01) ──────────────────────────────────────────────
const PT_TAG = 'pt-ask';
/**
 * PT 시작 1시간 뒤에 한 번 묻는다 — 오늘부터 7일 치. 누르면 PT 기록 화면. 이미 적은 날 · 쉬겠다고 한 동안에는 부르지 않는다.
 * askPermission: 요일을 직접 고르거나 알림을 켤 때만 true.
 */
export function schedulePtAsk(week: (number | null)[] | null, loggedDates: readonly string[], askPermission = false): Promise<void> {
  return serial(PT_TAG, () => schedulePtAskNow(week, loggedDates, askPermission));
}
async function schedulePtAskNow(week: (number | null)[] | null, loggedDates: readonly string[], askPermission: boolean): Promise<void> {
  const n = notifications();
  if (!n) return;
  try {
    const on = prefs.ptAsk && !!week;
    if (await ensurePerm(n, askPermission && on) !== 'granted') return;
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === PT_TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    if (!on) return;
    for (const at of timesBack(() => ptAskTimes(week, loggedDates), null, resting)) {
      await n.scheduleNotificationAsync({
        content: { title: keepWords(tr('오늘 PT 어떠셨어요?')), body: keepWords(tr('운동한 부위만 눌러 두세요. 이번 주 횟수에 같이 세 드려요.')), data: { tag: PT_TAG, url: '/pt' } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: at, channelId: CH_REMIND },
      });
    }
  } catch (e) {
    if (__DEV__) console.warn('[reminders:pt]', e);
  }
}

/**
 * 알림 미리 보기 — 5초 뒤(12/23: 10초는 길다) 운동 시간 알림 문구를 한 번 울린다(2026-12-03 대표: 시간 단위라 오는지 바로 확인이 안 됨).
 * 권한을 묻고, 거절이면 false. 앱을 켜 둔 채로도 위에 뜬다(_layout 의 알림 핸들러).
 */
export async function previewNotice(dayName?: string): Promise<'ok' | 'denied' | 'unsupported'> {
  const n = notifications();
  if (!n) return 'unsupported';
  try {
    if (await ensurePerm(n, true) !== 'granted') return 'denied';
    const p = workoutNotice(dayName);
    await n.scheduleNotificationAsync({
      content: { title: keepWords(tr(p.title)), body: keepWords(tr(p.body)), data: { tag: 'preview', url: '/tabs/home' } },
      trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CH_REMIND },
    });
    return 'ok';
  } catch (e) {
    if (__DEV__) console.warn('[reminders:preview]', e);
    return 'unsupported';
  }
}

// ─── 구독 알림 ───────────────────────────────────────────────────────────────
const SUB_TAG = 'sub';

/**
 * 무료 체험 · 해지 예약이 끝나기 전 알림을 다시 예약한다(utils/subNotice.ts).
 * 권한은 여기서 묻지 않는다 — 결석 알림 흐름(첫 운동 뒤)이나 설정에서 켤 때 묻는다.
 * askPermission: 설정에서 사용자가 직접 켰을 때만 true.
 */
export function scheduleSubNotices(sub: Subscription | null | undefined, askPermission = false): Promise<void> {
  return serial(SUB_TAG, () => scheduleSubNoticesNow(sub, askPermission));
}
async function scheduleSubNoticesNow(sub: Subscription | null | undefined, askPermission = false): Promise<void> {
  const n = notifications();
  if (!n) return;
  try {
    if (await ensurePerm(n, askPermission && prefs.sub) !== 'granted') return;
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === SUB_TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    if (!prefs.sub) return;
    for (const p of subNotices(sub)) {
      await n.scheduleNotificationAsync({
        content: { title: keepWords(tr(p.title)), body: keepWords(tr(p.body)), data: { tag: SUB_TAG, url: '/profile/settings' } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: CH_SUB },
      });
    }
  } catch (e) {
    if (__DEV__) console.warn('[reminders:sub]', e);
  }
}

// ─── 4주 체크인 날 알림(12/24) ───────────────────────────────────────────────
const CHECKIN_TAG = 'checkin';

/**
 * 체크인 날과 사흘 뒤, 운동하기로 한 시간에 한 번씩 예약한다(utils/checkinNotice.ts). 누르면 체크인 화면으로 간다.
 * dueIn = 다음 체크인까지 남은 날(components/body/progress.ts checkinDueIn) — null 이면 예약된 것을 지우기만 한다.
 * 권한은 여기서 묻지 않는다. askPermission: 설정에서 사용자가 직접 켰을 때만 true.
 */
export function scheduleCheckinNotices(dueIn: number | null, askPermission = false): Promise<void> {
  return serial(CHECKIN_TAG, () => scheduleCheckinNoticesNow(dueIn, askPermission));
}
async function scheduleCheckinNoticesNow(dueIn: number | null, askPermission: boolean): Promise<void> {
  const n = notifications();
  if (!n) return;
  try {
    if (await ensurePerm(n, askPermission && prefs.checkin) !== 'granted') return;
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === CHECKIN_TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    if (!prefs.checkin || dueIn === null) return;
    for (const p of afterRest(checkinNotices(dueIn, true, prefs.hour, new Date(), prefs.week), resting, (x) => x.at)) {
      await n.scheduleNotificationAsync({
        content: { title: keepWords(tr(p.title)), body: keepWords(tr(p.body)), data: { tag: CHECKIN_TAG, url: '/project/checkin' } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: CH_REMIND },
      });
    }
  } catch (e) {
    if (__DEV__) console.warn('[reminders:checkin]', e);
  }
}

// ─── 허리 재기 알림(온보딩 '줄자가 없어요', 12/15) ────────────────────────────
const WAIST_TAG = 'waist';

/**
 * 내일 아침 8시에 한 번 — "아침 공복에 허리를 재 보세요". 사용자가 버튼을 눌렀을 때만(권한도 그때 묻는다).
 * 같은 알림이 이미 있으면 바꿔 단다.
 */
export function scheduleWaistReminder(): Promise<'ok' | 'denied' | 'unsupported'> {
  return serial(WAIST_TAG, scheduleWaistReminderNow);
}
async function scheduleWaistReminderNow(): Promise<'ok' | 'denied' | 'unsupported'> {
  const n = notifications();
  if (!n) return 'unsupported';
  try {
    if (await ensurePerm(n, true) !== 'granted') return 'denied';
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => (x.content.data as { tag?: string } | undefined)?.tag === WAIST_TAG)
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier)));
    const at = new Date();
    at.setDate(at.getDate() + 1);
    at.setHours(8, 0, 0, 0);
    await n.scheduleNotificationAsync({
      content: {
        title: keepWords(tr('아침 공복, 허리 잴 시간이에요')),
        body: keepWords(tr('배꼽 높이에서 숨을 내쉬고 재요. 내 몸 › 내 정보 › 허리둘레에 넣으면 숫자가 더 정확해져요.')),
        data: { tag: WAIST_TAG, url: '/profile/edit' },
      },
      trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: at, channelId: CH_REMIND },
    });
    return 'ok';
  } catch (e) {
    if (__DEV__) console.warn('[reminders]', e);
    return 'unsupported';
  }
}


// ─── 계정이 떠날 때(7차 새4) ─────────────────────────────────────────────────
/**
 * 로그아웃 · 계정 삭제 · 세션 만료 — 이 계정 때문에 예약해 둔 알림(결석 · 운동 시간 · 구독 마감 · 허리 · 미리보기 · 휴식 끝)을 지운다.
 * 예전엔 로그아웃해도 남아, 나간 사람(또는 같은 폰의 다음 사람)에게 "3일째 쉬었어요" · 구독 마감 알림이 울렸다.
 * 설정(세기 · 시간)은 기기에 그대로 둔다 — 다시 로그인하면 첫 기록 · 구독 확인 때 다시 예약된다(scheduleComeback 등).
 * 태그 없는 알림(이 앱이 단 것이 아닌 것)은 건드리지 않는다.
 */
export async function cancelAccountNotices(): Promise<void> {
  // 휴식 끝 태그는 아래에서 선언된다 — 모듈을 읽을 때가 아니라 부를 때 모은다
  const tags = new Set<string>([TAG, WORKOUT_TAG, SUB_TAG, WAIST_TAG, CHECKIN_TAG, PT_TAG, BACK_TAG, 'preview', REST_TAG]);
  restSeq++;
  const n = notifications();
  if (!n) return;
  try {
    const all = await n.getAllScheduledNotificationsAsync();
    await Promise.all(all
      .filter((x) => tags.has(String((x.content.data as { tag?: string } | undefined)?.tag ?? '')))
      .map((x) => n.cancelScheduledNotificationAsync(x.identifier).catch(() => {})));
  } catch (e) {
    if (__DEV__) console.warn('[reminders]', e);
  }
}

// ─── 휴식 끝 알림(12/20 대표) ────────────────────────────────────────────────
// 쉬는 동안 유튜브 · 넷플릭스 · 웹을 보다가도 바로 다음 세트를 시작하게 — 휴식이 끝나는 시각에 로컬 알림을 예약한다.
// 앱을 보고 있으면 띄우지 않는다(핸들러). 휴식을 줄이거나 늘리거나 건너뛰면 다시 예약 · 취소한다.
// 권한은 처음 휴식이 시작될 때 한 번 묻는다(그때가 왜 필요한지 가장 잘 보이는 때). 거절하면 다시 묻지 않는다.
const REST_TAG = 'rest-end';
const REST_ID = 'mt-rest-end';
const REST_ASKED = 'mt-rest-notif-asked';
// 휴식이 끝난 뒤에도 반응이 없으면(다음 세트 기록 · 앱으로 돌아오기) 한 번 더 알린다(12/23 통화: "3분 정도 반응 없으면")
const NUDGE_ID = 'mt-rest-nudge';
export const REST_NUDGE_SEC = 180;
let restSeq = 0;
/** 앱이 꺼진 동안 스톱워치 부품이 직접 '휴식 끝'을 알릴 때 쓰는 통로와 제목 — 아래 scheduleRestAlert 와 같은 것 */
export function restBell(): { bell: string; bellTitle: string } {
  return { bell: Platform.OS === 'android' ? restChannel() : '', bellTitle: tr('휴식 끝, 다음 세트 시작!') };
}

/** keepNudge — 휴식이 제 시간에 끝나 지우는 것이면 '3분 무응답' 알림은 남긴다(건너뛰기 · 운동 종료면 같이 지운다) */
export async function cancelRestAlert(o?: { keepNudge?: boolean }): Promise<void> {
  restSeq++;
  const n = notifications();
  if (!n) return;
  await n.cancelScheduledNotificationAsync(REST_ID).catch(() => {});
  await n.dismissNotificationAsync(REST_ID).catch(() => {});
  if (!o?.keepNudge) await dropNudge(n);
}

async function dropNudge(n: N): Promise<void> {
  await n.cancelScheduledNotificationAsync(NUDGE_ID).catch(() => {});
  await n.dismissNotificationAsync(NUDGE_ID).catch(() => {});
}

/** 앱으로 돌아왔다 — '3분 무응답' 알림은 필요 없다 */
export async function cancelRestNudge(): Promise<void> {
  const n = notifications();
  if (n) await dropNudge(n);
}

/**
 * endsAt(epoch ms)에 '휴식 끝' 알림. body = 다음에 할 것(예: '다음: 벤치프레스 3세트 · 80kg × 10회').
 * 알림에 버튼이 붙는다(12/23): oneTap 이면 [세트 완료] [+30초], 아니면 [+30초]만 — 아래 '상단바에서 운동 이어 가기'
 */
export async function scheduleRestAlert(endsAt: number, body: string, oneTap = false): Promise<void> {
  const seq = ++restSeq;
  const n = notifications();
  if (!n) return;
  try {
    await n.cancelScheduledNotificationAsync(REST_ID).catch(() => {});
    await n.dismissNotificationAsync(REST_ID).catch(() => {});
    await dropNudge(n);
    const seconds = Math.round((endsAt - Date.now()) / 1000);
    if (seconds < 3) return;
    await ensureChannels(n);
    let perm = await n.getPermissionsAsync();
    if (perm.status !== 'granted' && perm.canAskAgain !== false && !(await AsyncStorage.getItem(REST_ASKED))) {
      await AsyncStorage.setItem(REST_ASKED, '1').catch(() => {});
      perm = await n.requestPermissionsAsync();
    }
    if (perm.status === 'granted') void offerExactAlarm(() => { if (seq === restSeq) void scheduleRestAlert(endsAt, body, oneTap); });
    if (perm.status !== 'granted' || seq !== restSeq) return; // 묻는 사이에 휴식이 바뀌었으면 새 예약에 맡긴다
    const cats = await ensureCategories(n);
    if (seq !== restSeq) return;
    const left = Math.round((endsAt - Date.now()) / 1000);
    if (left < 2) return;
    await n.scheduleNotificationAsync({
      identifier: REST_ID,
      content: {
        title: keepWords(tr('휴식 끝, 다음 세트 시작!')),
        body: keepWords(body),
        sound: restSound() ? REST_SOUND : 'default',
        data: { tag: REST_TAG },
        ...(cats ? { categoryIdentifier: oneTap ? CAT_SET : CAT_MORE } : {}),
        ...(Platform.OS === 'android'
          ? { vibrate: [0, 450, 180, 450], priority: n.AndroidNotificationPriority.MAX, color: NOTICE_COLOR }
          // 권한이 든 빌드에서는 집중 모드 · 알림 요약 중에도 바로 뜬다 — 쉬는 시간은 지나면 소용없는 알림이라
          : { interruptionLevel: hasNativePart('timeSensitive') ? ('timeSensitive' as const) : ('active' as const) }),
      },
      trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: left, channelId: restChannel() },
    });
    if (seq !== restSeq) return;
    // 3분 무응답 — 다음 세트를 기록하거나(새 휴식이 다시 예약한다) 앱으로 돌아오면 지워진다
    await n.scheduleNotificationAsync({
      identifier: NUDGE_ID,
      content: {
        title: keepWords(tr('휴식이 끝나고 3분이 지났어요')),
        body: keepWords(body),
        sound: 'default',
        data: { tag: REST_TAG },
        ...(cats ? { categoryIdentifier: oneTap ? CAT_SET : CAT_MORE } : {}),
        ...(Platform.OS === 'android' ? { priority: n.AndroidNotificationPriority.HIGH, color: NOTICE_COLOR } : { interruptionLevel: 'active' as const }),
      },
      trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: left + REST_NUDGE_SEC, channelId: restChannel() },
    });
  } catch (e) {
    if (__DEV__) console.warn('[reminders:rest]', e);
  }
}

// ─── 휴식 알림을 제시간에(안드로이드, 12/25) ─────────────────────────────────
// 안드로이드 12+ 는 '정한 시각에 울리기'를 허락받지 못한 앱의 예약 알림을 늦게 울린다(에뮬레이터에서 다른 앱을 볼 때 30~61초). 켜는 길은 둘:
//  · ask     — 권한 선언(SCHEDULE_EXACT_ALARM)이 든 1.1.4 빌드부터. 폰 설정의 '알람 및 리마인더' 스위치 하나.
//  · battery — 선언이 없는 옛 빌드(스토어 1.1.2 · 테스터 1.1.3). 앱 배터리를 '제한 없음'으로 두면 그 권한 없이도 제시간에 울린다
//              (AlarmManager.canScheduleExactAlarms 문서 · 12/25 에뮬레이터에서 0초). 두 번 눌러야 하는 길이라 쉬는 동안 앱을 나가 본 사람에게만 권한다.
// 저절로 허용되는 USE_EXACT_ALARM 은 알람 · 캘린더 앱용이라 쓰지 않는다(Play 정책).
const EXACT_ASKED = 'mt-exact-alarm-asked';
/** 쉬는 동안 다른 앱을 보거나 화면을 껐다 — 알림이 늦게 울렸을 사람 */
let leftInRest = false;

export type ExactAlarm = 'granted' | 'ask' | 'battery' | 'na';
/** granted = 제시간에 울린다(안드로이드 12 미만 포함) · ask · battery = 켤 수 있는 길(위) · na = iOS · 웹 */
export async function exactAlarmState(): Promise<ExactAlarm> {
  if (Platform.OS !== 'android') return 'na';
  const n = notifications();
  if (!n) return 'na';
  try {
    const r = await n.getExactAlarmPermissionsAsync();
    return r.granted ? 'granted' : r.canAskAgain ? 'ask' : 'battery';
  } catch {
    return 'na';
  }
}

/** 폰 설정을 연다(ask = '알람 및 리마인더' 스위치 · battery = 앱 정보) — 돌아왔을 때 제시간에 울리게 됐으면 true */
export async function askExactAlarm(): Promise<boolean> {
  const n = notifications();
  if (!n || Platform.OS !== 'android') return false;
  try {
    if ((await exactAlarmState()) !== 'battery') return (await n.requestExactAlarmPermissionsAsync()).granted;
    const back = new Promise<void>((done) => {
      const sub = AppState.addEventListener('change', (st) => { if (st === 'active') { sub.remove(); done(); } });
    });
    await Linking.openSettings();
    await back;
    return (await exactAlarmState()) === 'granted';
  } catch {
    return false;
  }
}

/** 휴식이 시작될 때 한 번만 권한다 — 나중엔 설정 › 알림에서 켤 수 있다. 앱을 보고 있을 때만 */
async function offerExactAlarm(again: () => void): Promise<void> {
  if (Platform.OS !== 'android' || AppState.currentState !== 'active') return;
  const way = await exactAlarmState();
  if (way !== 'ask' && (way !== 'battery' || !leftInRest)) return;
  // 길마다 한 번 — 옛 빌드에서 '나중에'를 누른 사람에게도, 스위치 하나로 되는 새 빌드에서는 다시 한 번 묻는다
  const asked = way === 'ask' ? EXACT_ASKED : `${EXACT_ASKED}-battery`;
  if (await AsyncStorage.getItem(asked).catch(() => '1')) return;
  await AsyncStorage.setItem(asked, '1').catch(() => {});
  showAlert('휴식 알림을 제시간에 울릴까요?', way === 'ask'
    ? "폰이 화면을 끄면 휴식 끝 알림이 늦게 올 수 있어요. 다음 화면에서 '알람 및 리마인더'를 켜면 제시간에 울려요."
    : "다른 앱을 보는 동안에는 휴식 끝 알림이 1분쯤 늦을 수 있어요. 다음 화면에서 '배터리'를 누르고 '제한 없음'을 고르면 제시간에 울려요.", [
    { text: '나중에', style: 'cancel' },
    { text: '켜러 가기', onPress: () => { void askExactAlarm().then((ok) => { if (ok) again(); }); } },
  ]);
}

// ─── 상단바에서 운동 이어 가기(12/23 대표) ───────────────────────────────────
// "유튜브 보면서도 바로 알림 오거나 체크" — 알림에 버튼을 달아, 앱을 열지 않고 세트를 기록하고 휴식을 늘린다.
//  · '휴식 끝' 알림: [세트 완료] [+30초]
//  · 앱을 떠나 있는 동안 알림 목록에 조용히 떠 있는 '운동 중' 한 줄(소리 · 배너 없음):
//      쉬는 중 → 휴식이 끝나는 시각 + [+30초] [건너뛰기] / 세트 차례 → 다음 세트 + [세트 완료]
//    [세트 완료]를 누르면 그 세트가 기록되고 다음 휴식이 시작된다 — 이렇게 한 종목을 알림에서 끝낼 수 있다.
// 초 단위로 줄어드는 · 올라가는 시간은 코드만으로는 못 만든다. 부품이 든 빌드에서만 나온다:
//  · 안드로이드 services/restCountdown — 알림창의 한 줄(1.1.4 의 빌드 26 부터), 상태 표시줄 · 잠금 화면(안드로이드 16, 그다음 빌드부터)
//  · 아이폰 services/liveActivity — 잠금 화면 · 다이내믹 아일랜드
// 버튼은 앱을 앞으로 가져오지 않는다. 운동 화면(SessionPlayer)이 떠 있는 동안 onWorkoutAction 으로 듣는다.
// 실기기에서 아직 확인하지 못했다(12/23): 앱이 뒤에 있을 때 버튼이 듣는 쪽에 닿는지 — 아이폰 · 안드로이드 둘 다 봐야 한다.
export type WorkoutAction = 'done' | 'more' | 'skip';
const ACT_DONE = 'mt-set-done';
const ACT_MORE = 'mt-rest-more';
const ACT_SKIP = 'mt-rest-skip';
const ACT: Record<string, WorkoutAction> = { [ACT_DONE]: 'done', [ACT_MORE]: 'more', [ACT_SKIP]: 'skip' };
const CAT_SET = 'mt-set-v1'; // [세트 완료] [+30초]
const CAT_REST = 'mt-rest-v1'; // [+30초] [건너뛰기]
const CAT_MORE = 'mt-more-v1'; // [+30초] — 값이 없어 버튼 한 번으로 기록할 수 없는 세트
const LIVE_TAG = 'workout-live';
const LIVE_ID = 'mt-workout-live';
/** 운동 중 표시 채널(안드로이드) — 조용히 */
export const CH_LIVE = 'workout-live-v2';
/** 알림 버튼 [+30초] */
export const NOTICE_MORE_SEC = 30;
/** 쉬는 중에만 붙는 버튼의 글자 — 휴식이 끝나면 부품이 이 글자의 버튼을 뺀다 */
const skipLabel = () => tr('휴식 끝내기');
let catsFor = '';
async function ensureCategories(n: N): Promise<boolean> {
  // 버튼 글자는 등록할 때 정해진다 — 앱 언어가 바뀌면 다시 등록한다
  const key = tr('세트 완료');
  if (catsFor === key) return true;
  try {
    const bg = { opensAppToForeground: false };
    const done = { identifier: ACT_DONE, buttonTitle: key, options: bg };
    const more = { identifier: ACT_MORE, buttonTitle: tr('+30초'), options: bg };
    const skip = { identifier: ACT_SKIP, buttonTitle: skipLabel(), options: bg };
    await n.setNotificationCategoryAsync(CAT_SET, [done, more]);
    await n.setNotificationCategoryAsync(CAT_REST, [more, skip]);
    await n.setNotificationCategoryAsync(CAT_MORE, [more]);
    catsFor = key;
    return true;
  } catch (e) {
    if (__DEV__) console.warn('[reminders:cats]', e);
    return false;
  }
}

/**
 * 앱을 떠나 있는 동안 알림 목록에 떠 있는 '운동 중' 한 줄 — 소리 · 배너 없이.
 * kind 'rest' = 쉬는 중([+30초] [휴식 끝내기]), 'set' = 다음 세트 차례(oneTap 이면 [세트 완료] [+30초])
 * endsAt — 쉬는 중이면 휴식이 끝나는 시각. 부품이 든 안드로이드 빌드에서는 남은 시간이 알림에서 스스로 줄고,
 * 끝나는 순간 '3세트 차례'와 끝난 뒤 흐른 시간으로 바뀐다(12/28, services/restCountdown). 쉬는 동안 폰을 잠그고 바로 세트를 시작해도 시간이 보이게.
 * 옛 부품이 든 빌드 26 에서는 예전처럼 사라진다.
 * 부품이 없는 안드로이드 빌드(1.1.2 · 1.1.3 · 1.1.4)에서는 끝나는 시각에 이 한 줄을 '다음 세트 차례'로 바꿔 끼울 것을 폰에 맡겨 둔다(아래 swapAtRestEnd).
 */
let liveSeq = 0;
/**
 * 휴식이 끝나는 시각에 '휴식 중 · 오전 2:16:18에 끝나요' 한 줄을 '다음 세트 차례'로 바꿔 끼운다(12/26 에뮬레이터).
 * 화면을 끄면 폰이 앱을 얼려 두어, 그 시각에 한 줄을 고쳐 줄 코드가 돌지 않는다. 끝난 휴식의 시각이 알림 목록에 그대로 남았다.
 * 같은 이름(LIVE_ID)으로 예약해 두면 폰이 그 시각에 앞의 한 줄을 덮어쓴다. 소리 · 배너 없는 채널이라 조용히 바뀐다.
 * 안드로이드만: 아이폰은 같은 이름의 예약이 떠 있는 한 줄을 어떻게 다루는지 실기기에서 보지 못했다.
 */
async function swapAtRestEnd(n: N, endsAt: number, body: string, cat: string | null): Promise<void> {
  const left = Math.round((endsAt - Date.now()) / 1000);
  if (left < 2) return;
  await n.scheduleNotificationAsync({
    identifier: LIVE_ID,
    content: {
      title: keepWords(tr('운동 중 · 다음 세트 차례')),
      body: keepWords(body),
      sound: false,
      data: { tag: LIVE_TAG },
      ...(cat ? { categoryIdentifier: cat } : {}),
      priority: n.AndroidNotificationPriority.DEFAULT, color: NOTICE_COLOR, subtitle: keepWords(tr('운동 중')),
    },
    trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: left, channelId: CH_LIVE },
  });
}
/** 맡겨 둔 바꿔 끼우기를 거둔다. 한 줄을 새로 띄우거나 지울 때마다 */
async function dropSwap(n: N): Promise<void> {
  await n.cancelScheduledNotificationAsync(LIVE_ID).catch(() => {});
}
export async function showWorkoutNotice(o: {
  title: string; body: string; kind: 'rest' | 'set'; oneTap: boolean; endsAt?: number | null;
  /** 큰 숫자 스톱워치(services/stopwatch)가 든 안드로이드 빌드(27)에서 쓰는 것 — 그 빌드에서는 다른 값 대신 이것만 쓴다 */
  watch?: StopwatchState;
  /** 세트를 시작한 시각 — 하는 중일 때만. 부품이 있으면 흐른 시간이 올라간다 */
  since?: number | null;
  /**
   * 쉬는 중일 때만: 휴식이 끝난 뒤의 제목(예: '3세트 차례' · '다음 종목 차례'). 안 주면 '다음 세트 차례'.
   * 다음에 할 것이 없으면(마지막 종목의 마지막 세트 뒤) null — 끝나는 순간 예전처럼 사라진다
   */
  nextTitle?: string | null;
}): Promise<void> {
  if (o.kind === 'rest') leftInRest = true;
  const seq = ++liveSeq;
  if (o.watch && stopwatchOn()) return showStopwatch(o.watch, seq);
  const count = o.kind === 'rest' && !!o.endsAt && restCountdownOn();
  const up = o.kind === 'set' && !!o.since && setCountOn();
  // 앞의 것을 세는 일부터 그만둔다(쉬는 중이면 아래에서 새로 얹는다). 안 그러면 앞의 휴식이 막 끝나는 순간에 [+30초]를 눌렀을 때
  // 부품이 앞 휴식의 '세트 차례'를 지금 올리는 새 한 줄 위에 덮어 쓸 수 있다(12/28)
  stopRestCountdown();
  const n = notifications();
  if (!n) return;
  try {
    // 여기서는 권한을 묻지 않는다 — 첫 휴식 때 한 번 묻는다(scheduleRestAlert)
    const perm = await n.getPermissionsAsync();
    if (perm.status !== 'granted') return;
    await ensureChannels(n);
    const cats = await ensureCategories(n);
    const cat = o.kind === 'rest' ? CAT_REST : o.oneTap ? CAT_SET : null;
    // 앞의 휴식에 맡겨 둔 바꿔 끼우기부터 거둔다(휴식을 늘렸거나 건너뛰었거나 세트를 기록했다)
    await dropSwap(n);
    if (seq !== liveSeq) return;
    await n.scheduleNotificationAsync({
      identifier: LIVE_ID,
      content: {
        title: keepWords(o.title),
        body: keepWords(o.body),
        sound: false,
        // 끝나는 시각은 글자로 넣는다 — 부품이 이 값이 같은 알림에만 카운트다운을 얹는다(앞의 알림을 새 알림으로 착각하지 않게)
        data: {
          tag: LIVE_TAG, ...(count ? { [REST_ENDS_KEY]: String(o.endsAt) } : {}), ...(up ? { [SET_SINCE_KEY]: String(o.since) } : {}),
          // 휴식이 끝나는 순간에는 앱이 얼려져 있기 쉽다 — 바꿔 쓸 제목과 뺄 버튼을 미리 맡긴다(12/28)
          ...(count && o.nextTitle !== null ? { [REST_NEXT_KEY]: keepWords(o.nextTitle || tr('다음 세트 차례')), [REST_DROP_KEY]: skipLabel() } : {}),
          // 시간이 있는 한 줄이면 상태 표시줄 · 잠금 화면에도 띄워 달라고 부탁한다(안드로이드 16, 12/28)
          ...((count || up) && statusTimeOn() ? { [STATUS_TIME_KEY]: '1' } : {}),
        },
        ...(cats && cat ? { categoryIdentifier: cat } : {}),
        // 안드로이드: 앱 이름 옆에 '운동 중', 아이콘 · 버튼 글자는 포인트 색 — 알림 목록에서 다른 알림과 한눈에 갈리게(12/25)
        ...(Platform.OS === 'android'
          ? { priority: n.AndroidNotificationPriority.DEFAULT, color: NOTICE_COLOR, subtitle: keepWords(tr('운동 중')) }
          : { interruptionLevel: 'passive' as const }),
      },
      trigger: Platform.OS === 'android' ? { channelId: CH_LIVE } : null,
    });
    // 그 사이 다른 한 줄을 띄웠거나 지웠으면(liveSeq) 얹지 않는다
    if (count && o.endsAt && seq === liveSeq) startRestCountdown(LIVE_ID, o.endsAt);
    if (up && o.since && seq === liveSeq) startSetCount(LIVE_ID, o.since);
    // 스스로 줄어드는 부품이 없으면 끝나는 시각에 바꿔 끼울 것을 맡긴다(부품이 있으면 그쪽이 끝나는 순간 한 줄을 바꾼다)
    if (o.kind === 'rest' && o.endsAt && !count && Platform.OS === 'android' && seq === liveSeq) {
      await swapAtRestEnd(n, o.endsAt, o.body, cats && o.oneTap ? CAT_SET : null);
      // 맡기는 사이에 한 줄을 지웠으면(앱으로 돌아왔다) 맡긴 것도 거둔다. 새 한 줄을 띄운 것이면 그쪽이 다시 맡긴다
      if (seq !== liveSeq) await dropSwap(n);
    }
  } catch (e) {
    if (__DEV__) console.warn('[reminders:live]', e);
  }
}

/** 스톱워치 알림 — 권한과 채널은 여기서 챙기고, 띄우기부터 버튼까지는 부품이 맡는다 */
async function showStopwatch(w: StopwatchState, seq: number): Promise<void> {
  const n = notifications();
  if (!n) return;
  try {
    if ((await n.getPermissionsAsync()).status !== 'granted') return;
    await ensureChannels(n);
    if (seq !== liveSeq) return; // 그 사이 앱으로 돌아왔거나 새로 띄웠다
    await stopwatchShow(w, CH_LIVE); // 모두 한 줄짜리 글이라 단어 잇기(keepWords)가 필요 없다
  } catch (e) {
    if (__DEV__) console.warn('[reminders:stopwatch]', e);
  }
}

export async function clearWorkoutNotice(): Promise<void> {
  liveSeq++;
  stopRestCountdown();
  stopwatchClear();
  const n = notifications();
  if (!n) return;
  await dropSwap(n);
  await n.dismissNotificationAsync(LIVE_ID).catch(() => {});
}

/**
 * 운동이 없는데 알림 목록에 남은 운동 알림을 치운다. 탭 화면이 뜰 때 한 번(12/26).
 * 폰이 앱을 내렸다 다시 띄우면 운동 화면이 사라질 때 하던 뒷정리가 돌지 않아, 끝난 운동의 '휴식 중' 한 줄이 남았다.
 * 운동이 이어지는 중이면 부르지 않는다(운동 화면이 뜨면서 제 것을 정리한다).
 */
export async function clearStaleWorkoutNotices(): Promise<void> {
  await clearWorkoutNotice();
  await cancelRestAlert();
}

/**
 * 알림 버튼을 눌렀을 때 — 운동 화면이 떠 있는 동안만 듣는다. 돌려준 함수로 끊는다.
 * onOpen = 버튼이 아니라 운동 알림(휴식 끝 · 운동 중) 자체를 눌러 앱을 열었다 — 접어 둔 운동 화면을 다시 편다(12/26)
 */
export function onWorkoutAction(run: (a: WorkoutAction) => void, onOpen?: () => void): () => void {
  const n = notifications();
  if (!n) return () => {};
  const off = onStopwatchTap((what) => {
    if (what === 'open') onOpen?.();
    else if (what === 'done' || what === 'more' || what === 'skip') run(what);
  });
  const sub = n.addNotificationResponseReceivedListener((r) => {
    const a = ACT[r.actionIdentifier];
    if (a) { run(a); return; }
    const tag = (r.notification.request.content.data as { tag?: unknown } | undefined)?.tag;
    if (tag === REST_TAG || tag === LIVE_TAG) onOpen?.();
  });
  return () => { sub.remove(); off(); };
}

// ─── 알림을 눌러 열기(12/21 시스템 검수 7) ────────────────────────────────────
// 예약할 때 data.url 을 넣었지만 받는 곳이 없어, '무료 체험이 곧 끝나요'를 눌러도 설정이 아니라 마지막 화면이 열렸다.
const TAP_ROUTES = ['/tabs/home', '/pt', '/profile/settings', '/profile/edit', '/profile/feedback-admin', '/project/checkin'];
type Response = import('expo-notifications').NotificationResponse;

/** 알림을 눌렀을 때(앱이 꺼져 있다 켜진 경우 포함) 허용한 화면이면 go(url). 돌려준 함수로 끊는다 */
export function onNotificationTap(go: (url: string) => void): () => void {
  const n = notifications();
  if (!n) return () => {};
  const handle = (r: Response | null) => {
    if (!r) return;
    const url = (r.notification.request.content.data as { url?: unknown } | undefined)?.url;
    // 같은 응답을 두 번 처리하지 않게 — 꺼진 앱을 연 응답은 마지막 응답으로 남아 있다
    try { n.clearLastNotificationResponse(); } catch { /* 옛 빌드 */ }
    if (typeof url === 'string' && TAP_ROUTES.includes(url)) go(url);
  };
  const sub = n.addNotificationResponseReceivedListener(handle);
  try { handle(n.getLastNotificationResponse()); } catch { /* 옛 빌드 */ }
  return () => sub.remove();
}
