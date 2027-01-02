import { fillOf } from '../utils/aim';
import { daySets, MAX_PLAN_SETS, prescription, repsText, rxText } from '../utils/prescription';
import { setDaySets } from '../utils/planEdit';
import { saySorry } from '../utils/sorry';
import { Ionicons } from '@expo/vector-icons';
import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  View, TextInput, StyleSheet, ScrollView, FlatList,
  Vibration, Platform, ActivityIndicator, KeyboardAvoidingView, PanResponder, BackHandler, AppState, PixelRatio,
} from 'react-native';
import { Text } from './Text';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Extrapolation, cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../theme';
import { FONT, PressableScale, PRESS_SCALE, SPRING, haptic } from '../ui';
import { showAlert } from '../utils/alert';
import { cardioFor, cardioOnly, exFind, exLike, exSame, exSearch } from '../utils/exSearch';
import { findCardio } from '../utils/routineSearch';
import { cardioChoices } from '../utils/cardioRec';
import { withText } from '../data/cardio';
import { CardioRow } from './CardioRow';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { kitOf } from '../data/equipment';
import { exById, Exercise, isNoLoad, isOneSide, ofPart, Part, partChips, PART_LABEL } from '../data/exercises';
import { rirFor } from '../data/coaching';
import { formByExId } from '../data/formCheck';
import { aliasNote, byMedia, mediaRank } from '../data/mediaAlias';
import { commitPlan, persistLog } from '../services/sync';
import { useCountdown, useElapsed } from '../hooks/useCountdown';
import { bestSet, fmtClock, fmtSetDetail, fmtSets, lastSetsOf, personalBest, prIdsIn, setScore } from '../utils/stats';
import { isSuggestOff, longGap, offerToday, repFloor, repTarget, stepFor, suggestNext, suggestStep } from '../utils/progression';
import { exerciseHistory, HISTORY_MIN } from '../utils/exHistory';
import type { SetDetail } from '../types';
import ExerciseMedia, { VideoPendingNote } from './ExerciseMedia';
import { useExerciseList, useMediaItems, useMediaKind } from '../stores/mediaStore';
import ExHistoryPanel from './ExHistoryPanel';
import { TodaySheet } from './TodaySheet';
import { askNoGear, canSayNoGear } from '../services/noGear';
import { todayWords } from '../utils/tunePlan';
import {
  cancelRestAlert, cancelRestNudge, clearWorkoutNotice, NOTICE_MORE_SEC, onWorkoutAction, restBell, scheduleRestAlert, showWorkoutNotice, type WorkoutAction,
} from '../services/reminders';
import { screenAwake, useRestAwake } from '../services/restAwake';
import { liveEnd, liveShow, liveWatchOn } from '../services/liveActivity';
import { stopwatchTake } from '../services/stopwatch';
import { stopwatchState, tapsToDo } from '../utils/stopwatchState';
import { restCountdownOn } from '../services/restCountdown';
import { awakeUntil } from '../utils/restAwake';
import { clockAt, mainStep, moreRest, nextSet, restRingFits, setLine, tooSoon } from '../utils/workoutNotice';
import { ProgressRing } from '../ui/ProgressRing';
import { useScreenSize } from '../ui/screenSize';
import { plural, t as tx, tr } from '../i18n';
import { LOG_MAX_EX, MAX_SETS_PER_EX } from '../utils/logSplit';
import { prefsOf, restFor, REST_FALLBACK, REST_STEP } from '../utils/restPref';
import { lighterKg, lighterSets } from '../utils/careFollow';
import { ThenLine } from './ThenLine';
import { careDay, fitCtx, healedOf, substitute, lateMin, lightDaysOf, pickOrder, timeLeft } from '../utils/todayFit';
import { hurts, hurtsWhere, jointWords } from '../data/joints';
import { sessionBackAction } from '../utils/sessionBack';
import { nextCell, oddWeight, PAD_MIN_MEDIA, padMediaSize, padPress, padStep, padSteps, padTidy, setHint, wheelSpec, type PadKey, planGate, repsOpen, asksWeight } from '../utils/setPad';
import { SetPad } from './session/SetPad';
import { SetWheel } from './session/SetWheel';
import { SessionMini } from './session/SessionMini';
import { CHEER_SEC, noticeTime, onAt, padAct, setPhase, type SetPhase } from '../utils/setPhase';
import { dockSession, undockSession, useSessionDocked } from '../stores/sessionDock';
import { usePathname, useRouter } from 'expo-router';

/** 휴식 종료 알림 — 네이티브는 진동, 웹은 지원 브라우저에서만 */
function buzz() {
  if (Platform.OS !== 'web') {
    Vibration.vibrate([0, 220, 120, 220]);
    return;
  }
  const nav = (globalThis as { navigator?: { vibrate?: (p: number[]) => void } }).navigator;
  try { nav?.vibrate?.([220, 120, 220]); } catch { /* unsupported */ }
}

/** 세트 칸 글자 → 숫자('62,5' 도 받음, 음수 · 이상값은 0) — 저장(appStore num)과 같은 읽기 */
function toNum(v: string): number {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 접었을 때 영상 줄의 높이 · 작은 영상 칸 */
const COMPACT_H = 72;
const THUMB = 56;

/**
 * 영상은 화면 폭 1:1 이 기본 — 다만 아래에 지난 기록 + 세트 2줄은 늘 보이게 남은 높이로 줄인다.
 * 476 = 머리줄 68 + 종목 탭 76 + 휴식칸 · 이전/다음 · 여백 156 + 지난 기록 · 세트 2줄 168 + 여유 8.
 * 굴림자가 뜨면(wheel) 종목 탭 · 이전/다음 줄 자리에 들어가니 영상은 거의 그대로 — 세트 줄이 3개 보이게 60 만 더 준다.
 * 숫자판이 뜨면(keys) 숫자판 · 세트 2줄을 뺀 자리만큼(padMediaSize) — 너무 좁으면 부르는 쪽이 영상을 접는다.
 */
function mediaSizeFor(winW: number, winH: number, insetV: number, mode: 'keys' | 'wheel' | null) {
  const roomH = winH - insetV - 476 - (mode === 'wheel' ? 60 : 0);
  return mode === 'keys'
    ? padMediaSize(winW, winH, insetV)
    : Math.round(Math.max(180, Math.min(winW - 32, 480, roomH)));
}

/** 웹 키보드 이벤트에서 쓰는 것만 */
interface WebKey { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; preventDefault: () => void }

/** 세트 완료 ✓ — 누르면 눌렸다 튕기고, 완료되는 순간 톡 튀어나온다 */
function SetCheck({ done, now, label, onPress, onLongPress }: {
  done: boolean; now: boolean; label: string; onPress: () => void; onLongPress: () => void;
}) {
  useThemeMode();
  const pop = useSharedValue(1);
  const was = useRef(done);
  useEffect(() => {
    if (done && !was.current) pop.value = withSequence(withTiming(0.72, { duration: 70 }), withSpring(1, SPRING.pop));
    was.current = done;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <PressableScale haptic={false} scaleTo={PRESS_SCALE.small}
      onPress={onPress} onLongPress={onLongPress}
      accessibilityRole="checkbox" accessibilityState={{ checked: done }}
      accessibilityLabel={label} accessibilityHint={tx('길게 누르면 세트를 삭제합니다')}>
      <Animated.View style={[s.ck, done && s.ckDone, now && s.ckNow, anim]}>
        {/* 지금 할 세트는 '완료' 글자로(12/23) — 체크 모양만으로는 눌러야 하는 칸인 줄 몰랐다 */}
        {now && !done
          ? <Text style={s.ckNowTxt} maxFontSizeMultiplier={1.2}>완료</Text>
          : done
            ? <Ionicons name="checkmark" size={18} color={(StyleSheet.flatten([s.ckTxt, s.ckTxtDone])?.color as string)} />
            : <View style={s.ckDot} />}
      </Animated.View>
    </PressableScale>
  );
}

/**
 * 머리줄의 'n / N · 경과 시간' — 1초마다 다시 그리는 건 이 한 줄뿐(12/21 시스템 검수 9: 운동 화면 전체가 1초마다 다시 그려졌다)
 */
function ElapsedClock({ startedAt, idx, count }: { startedAt: number; idx: number; count: number }) {
  useThemeMode();
  const elapsed = useElapsed(startedAt);
  return (
    <Text style={s.headerProgress} maxFontSizeMultiplier={1.3}>
      {idx + 1} / {count} · {fmtClock(elapsed)}
    </Text>
  );
}

/**
 * 남은 휴식(초)과 이번 휴식의 전체 길이 — 시계는 맨 아래 SessionPlayer 에서 한 번만 돌고, 이 값을 읽는 두 곳
 * (휴식 칸 RestBox · 숫자판 위 한 줄 PadRestBar)만 1초마다 다시 그린다(12/21 시스템 검수 9 — 휴식 중엔 화면 전체가 다시 그려졌다)
 */
const RestCtx = createContext<{ rest: number; total: number; phase: SetPhase; since: number | null; rested: boolean; pressed: boolean }>({
  rest: 0, total: 0, phase: 'ready', since: null, rested: false, pressed: false,
});
/** 쉬는 중 · 세트 차례 · 하는 중만 — 바뀔 때만 알리니 본문(SessionBody)이 읽어도 1초마다 다시 그리지 않는다 */
const PhaseCtx = createContext<SetPhase>('ready');

/**
 * 세트를 하는 중(12/26 대표: "실제 세트를 하고 있는 중이라는 표시가 없어서 헷갈려") — 'N세트 하는 중'과 흐른 시간.
 * [시작]을 눌러 들어왔으면 오른쪽에 잠깐 '힘내요!'가 튀어나온다. 1초마다 이 칸만 다시 그린다.
 */
function DoingLeft({ no, since }: { no: number; since: number }) {
  useThemeMode();
  const sec = useElapsed(since);
  return (
    <View style={s.restLeft} accessible accessibilityLabel={tx('{v}세트 하는 중', { v: no })}>
      <View>
        <View style={s.doingRow}>
          <View style={s.doingDot} />
          <Text noTr style={s.doingLabel} numberOfLines={1} maxFontSizeMultiplier={1.2}>{tx('{v}세트 하는 중', { v: no })}</Text>
        </View>
        <Text style={s.restTime} maxFontSizeMultiplier={1.2}>{fmtClock(sec)}</Text>
      </View>
    </View>
  );
}
function Cheer({ since, last, children }: { since: number; last: boolean; children: ReactNode }) {
  useThemeMode();
  const sec = useElapsed(since);
  const pop = useSharedValue(0.7);
  useEffect(() => { pop.value = 0.7; pop.value = withSpring(1, SPRING.bounce); }, [since]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  if (sec >= CHEER_SEC) return <>{children}</>;
  return (
    <Animated.View style={[s.cheer, anim]}>
      {last ? <Text style={s.cheerSub} numberOfLines={1} maxFontSizeMultiplier={1.2}>마지막 세트예요</Text> : null}
      <Text style={s.cheerTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>힘내요!</Text>
    </Animated.View>
  );
}

/** 휴식 칸 — 쉬는 동안은 원형 타이머 · 남은 시간 · ±15초 · 건너뛰기, 아닐 땐 세트 수와 휴식 안내. 그림은 예전 그대로 */
function RestBox({ completedSets, setCount, nextNo, exId, baseRest, myRest, today, nextLabel, onNudge, onSkip, onReset }: {
  completedSets: number; setCount: number;
  /** 지금 할 세트의 번호(1 부터). 다 끝냈으면 0 */
  nextNo: number; exId: string; baseRest: number; myRest: number;
  /** 운동 조절로 오늘만 짧게 잡은 휴식인가 — 내가 맞춰 둔 휴식과 말이 다르다 */
  today: boolean;
  /** 쉬는 동안 시간 위에 뜨는 한 줄 — '다음 2세트' · 세트를 다 끝냈으면 '다음 종목'(12/24) */
  nextLabel: string;
  onNudge: (delta: number, left: number) => void; onSkip: () => void; onReset: (exId: string) => void;
}) {
  useThemeMode();
  const { rest, total, phase, since, rested, pressed } = useContext(RestCtx);
  const { width: winW } = useScreenSize();
  const doing = phase === 'doing' && since !== null && nextNo > 0;
  // 좁은 폰(360 이하 · 폴드 커버 화면) · 글자 크게 설정에서는 고리를 뺀다 — 고리까지 넣으면 '건너뛰기'가 칸 밖으로 나간다(12/24 대표 폰)
  const ring = restRingFits(winW, PixelRatio.getFontScale());
  // 320 폭(작은 폰)에서는 버튼 여백도 줄인다 — 글자가 '−15…' 로 잘렸다(12/24 독립 검수)
  const skipBtn = winW < 350 ? [s.skipBtn, s.skipBtnTight] : s.skipBtn;
  const skipTxt = winW < 350 ? [s.skipTxt, s.skipTxtTight] : s.skipTxt;
  // 쉬고 있지 않을 때 오른쪽 — 이 종목의 휴식 길이
  const hint = myRest !== baseRest ? (
    // ±15초로 맞춰 둔 종목 — 지금 값과 권장값을 같이 보이고, 누르면 권장값으로 돌아간다. 칸 높이는 그대로(68)
    <PressableScale haptic="select" style={s.restMine} onPress={() => onReset(exId)} accessibilityRole="button"
      accessibilityLabel={tx('휴식을 권장 {v}초로 되돌리기', { v: baseRest })}>
      <Text style={s.restHint} numberOfLines={1}>{today ? tx('오늘은 휴식 {v}초', { v: myRest }) : tx('내가 맞춘 휴식 {v}초', { v: myRest })}</Text>
      <Text style={s.restBack} numberOfLines={1}>{tx('권장 {v}초로 되돌리기', { v: baseRest })}</Text>
    </PressableScale>
  ) : (
    // 긴 문장을 한 마디로(12/25 빼기 점검) — 한 세트 하면 바로 보이는 일이다
    <Text style={s.restHint}>{tx('휴식 {v}초', { v: baseRest })}</Text>
  );
  return (
    <View style={[s.restBox, rest > 0 && s.restBoxOn, doing && s.restBoxDoing]}>
      {rest > 0 ? (
        <>
          <View style={s.restLeft}>
            {ring ? (
              <View style={s.ringWrap}>
                <ProgressRing size={52} stroke={5} color={colors.ink} progress={total ? rest / total : 0} animate={false} />
              </View>
            ) : null}
            <View>
              <Text noTr style={s.restLabel} numberOfLines={1}>{nextLabel}</Text>
              <Text style={s.restTime} maxFontSizeMultiplier={1.2}>{fmtClock(rest)}</Text>
            </View>
          </View>
          <View style={s.restBtns}>
            <PressableScale style={skipBtn} onPress={() => onNudge(-REST_STEP, rest)} accessibilityRole="button" accessibilityLabel={tx('휴식 15초 줄이기')}>
              <Text style={skipTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>−15초</Text>
            </PressableScale>
            <PressableScale style={skipBtn} onPress={() => onNudge(REST_STEP, rest)} accessibilityRole="button" accessibilityLabel={tx('휴식 15초 늘리기')}>
              <Text style={skipTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>+15초</Text>
            </PressableScale>
            <PressableScale style={skipBtn} onPress={onSkip} accessibilityRole="button" accessibilityLabel={tx('휴식 건너뛰기')}>
              <Text style={skipTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>건너뛰기</Text>
            </PressableScale>
          </View>
        </>
      ) : (
        <>
          {doing ? <DoingLeft no={nextNo} since={since} /> : rested && nextNo > 0 ? (
            // 쉬는 시간이 막 끝났다 — 아래 빨간 버튼 'N세트 시작'과 짝
            <View style={s.restLeft}>
              <View>
                <Text style={s.restLabel} maxFontSizeMultiplier={1.2}>휴식 끝</Text>
                <Text noTr style={s.readyTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>{tx('{v}세트 할 차례예요', { v: nextNo })}</Text>
              </View>
            </View>
          ) : (
            <View style={s.restLeft}>
              <Text style={s.restLabel}>세트</Text>
              <Text style={s.restTime} maxFontSizeMultiplier={1.2}>{completedSets}/{setCount}</Text>
            </View>
          )}
          {doing && pressed ? <Cheer since={since} last={nextNo === setCount && setCount > 1}>{hint}</Cheer> : hint}
        </>
      )}
    </View>
  );
}

/**
 * 숫자판이 떠 있을 때 세트 목록 위에 고정되는 한 줄(12/23 대표 — 입력하는 동안 휴식 타이머가 안 보여 뒤로 가기를 눌러야 했다).
 * 쉬는 중이면 남은 시간 + (+15초 · 건너뛰기), 아니면 세트 수. 목록을 스크롤해도 늘 보이고, 높이가 같아 세트 줄이 밀리지 않는다.
 */
function PadRestBar({ completedSets, setCount, nextLabel, onNudge, onSkip }: {
  completedSets: number; setCount: number; nextLabel: string; onNudge: (delta: number, left: number) => void; onSkip: () => void;
}) {
  useThemeMode();
  const { rest, total } = useContext(RestCtx);
  // 좁은 폰(350 미만)은 고리를 뺀다 — '다음 1세트'가 "다음…" 으로 잘렸다(12/24 화면 검사, 320 폭). 남은 시간은 숫자로 본다
  const { width: winW } = useScreenSize();
  return (
    <View style={[s.padRest, rest > 0 && s.padRestOn]}>
      {rest > 0 ? (
        <>
          {winW >= 350 ? (
            <View style={s.padRestRing}>
              <ProgressRing size={28} stroke={3.5} color={colors.ink} progress={total ? rest / total : 0} animate={false} />
            </View>
          ) : null}
          <Text noTr style={s.padRestTime} maxFontSizeMultiplier={1.2}
            accessibilityLabel={[fmtClock(rest), nextLabel].join(' · ')}>{fmtClock(rest)}</Text>
          <Text noTr style={s.padRestLabel} numberOfLines={1}>{nextLabel}</Text>
          <PressableScale style={s.padRestBtn} hitSlop={6} onPress={() => onNudge(REST_STEP, rest)} accessibilityRole="button" accessibilityLabel={tx('휴식 15초 늘리기')}>
            <Text style={s.skipTxt} numberOfLines={1} maxFontSizeMultiplier={1.15}>+15초</Text>
          </PressableScale>
          <PressableScale style={s.padRestBtn} hitSlop={6} onPress={onSkip} accessibilityRole="button" accessibilityLabel={tx('휴식 건너뛰기')}>
            <Text style={s.skipTxt} numberOfLines={1} maxFontSizeMultiplier={1.15}>건너뛰기</Text>
          </PressableScale>
        </>
      ) : (
        <Text style={s.kbName} numberOfLines={1}>{tx('세트 {a}/{b}', { a: completedSets, b: setCount })}</Text>
      )}
    </View>
  );
}

/**
 * 아래 큰 버튼(12/24) — 세트마다 누르는 버튼을 엄지가 닿는 자리에 하나로 둔다. 윗줄은 할 일, 아랫줄은 기록될 값.
 * 하는 일은 지금 상태를 따라간다(12/26, utils/setPhase.ts):
 *  · 쉬는 중 → 'N세트 시작'(테두리만 — 누르면 쉬는 시간이 끝난다)  · 세트 차례 → 'N세트 시작'(빨강)  · 하는 중 → '세트 완료'(빨강)
 * 빨강 = 지금 할 일. 남은 휴식은 RestCtx 에서 읽어 이 버튼만 다시 그린다.
 */
function MainSetBtn({ no, title, sub, line, check, onPress, onStart }: {
  no: number; title: string; sub: string; /** 이번 세트에 할 값('80kg × 10회') */ line: string; check: boolean; onPress: () => void; onStart: () => void;
}) {
  useThemeMode();
  const { rest, phase } = useContext(RestCtx);
  const wait = rest > 0;
  const start = phase !== 'doing';
  const head = start ? tx('{v}세트 시작', { v: no }) : title;
  const foot = !start ? sub : wait ? tx('휴식 끝내기') : line;
  const icon = start ? 'play' : check ? 'checkmark' : null;
  return (
    <PressableScale haptic={false} style={[s.navBtn, s.navMain, wait ? s.navNext : s.navSolid]} onPress={start ? onStart : onPress}
      accessibilityRole="button" accessibilityLabel={foot ? `${head} · ${foot}` : head}>
      <View style={s.navLine}>
        {icon ? <Ionicons name={icon} size={start ? 16 : 18} color={wait ? colors.ink : colors.onRed} /> : null}
        <Text noTr style={wait ? s.navNextTxt : s.navSolidTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>{head}</Text>
      </View>
      {foot ? <Text noTr style={[s.navSub, !wait && s.navSubOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{foot}</Text> : null}
    </PressableScale>
  );
}

/** 운동 화면 본문 — 1초마다 바뀌는 값(경과 시간 · 남은 휴식)은 여기서 읽지 않는다. 그래서 세트 표 · 종목 탭 · 지난 기록은 값이 바뀔 때만 다시 그린다 */
const SessionBody = memo(function SessionBody() {
  useThemeMode();
  const router = useRouter();
  const phase = useContext(PhaseCtx);
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useScreenSize();
  const user = useAuthStore((s) => s.user);
  const session = useAppStore((s) => s.session);
  const profile = useAppStore((s) => s.profile);
  const lv = (profile?.level ?? 2) as 1 | 2 | 3;
  const allLogs = useAppStore((s) => s.logs);
  // 이어서 하는 중이면 먼저 저장한 이 운동은 뺀다 — 오늘 한 세트가 '지난 기록'으로 보이지 않게(utils/resumeDone.ts)
  const ownAt = useAppStore((s) => s.session?.finishingAt);
  const logs = useMemo(() => (ownAt ? allLogs.filter((l) => l.createdAt !== ownAt) : allLogs), [allLogs, ownAt]);
  const care = useAppStore((s) => s.care);
  const careLog = useAppStore((s) => s.careLog);
  const setVal = useAppStore((s) => s.setVal);
  const toggleSet = useAppStore((s) => s.toggleSet);
  const addSet = useAppStore((s) => s.addSet);
  const removeSet = useAppStore((s) => s.removeSet);
  // 증량 제안(12/21) — [적용]은 아직 안 한 세트의 무게만 바꾸고, 닫으면 이번 운동에서는 그 종목에 다시 안 뜬다
  const hideSuggest = useAppStore((s) => s.hideSuggest);
  const goToEx = useAppStore((s) => s.goToEx);
  const moveEx = useAppStore((s) => s.moveEx);
  const stopRest = useAppStore((s) => s.stopRest);
  const beginSet = useAppStore((s) => s.beginSet);
  // 잠깐 접어 두기(12/26) — 접으면 이 화면은 아래로 내려가 있고 타이머 · 알림은 그대로 돈다(stores/sessionDock.ts)
  const docked = useSessionDocked();
  const dockedRef = useRef(docked);
  dockedRef.current = docked;
  // 휴식 ±15초는 그 종목의 휴식으로 기억한다(12/21) — 기기에만, 계정별로
  const nudgeRest = useAppStore((s) => s.nudgeRest);
  const resetRest = useAppStore((s) => s.resetRest);
  const restByUser = useAppStore((s) => s.restByUser);
  const ownerUid = useAppStore((s) => s.ownerUid);
  const buildLog = useAppStore((s) => s.buildLog);
  const closeSession = useAppStore((s) => s.closeSession);
  const clearSession = useAppStore((s) => s.clearSession);
  const setSummary = useAppStore((s) => s.setSummary);
  const swapExercise = useAppStore((s) => s.swapExercise);
  const appendExercise = useAppStore((s) => s.appendExercise);
  const reorderEx = useAppStore((s) => s.reorderEx);
  const markFinishing = useAppStore((s) => s.markFinishing);

  const [picker, setPicker] = useState<'swap' | 'add' | null>(null);
  const [saving, setSaving] = useState(false);
  // 같은 순간 두 번 눌린 '저장하고 끝내기' — saving(상태)은 같은 틱의 두 번째 호출을 못 막아 서버 합계가 두 번 올랐다(12/21 전수 테스트 S2-7)
  const finishingRef = useRef(false);
  // 아래 큰 버튼으로 세트를 기록한 시각 — 연달아 눌려 다음 세트까지 기록되지 않게(tooSoon)
  const mainAt = useRef(0);
  // 고른 칸(12/23) — 기본은 굴림자(SetWheel), keys = 숫자판(SetPad)으로 바꿔 직접 치는 중.
  // fresh = 막 고른 칸: 첫 숫자가 있던 값을 갈아끼운다(src/utils/setPad.ts)
  const [padCell, setPadCell] = useState<{ si: number; f: 'w' | 'r'; fresh: boolean; keys: boolean } | null>(null);
  // ✓ 한 순간 개인 기록이면 그 세트 아래 한 줄(12/21 UX: Hevy Live PR) — 이미 들고 있는 기록으로만 비교, 서버 호출 없음
  const [livePr, setLivePr] = useState<{ ex: string; si: number; prev: SetDetail; now: SetDetail } | null>(null);
  const prTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** '이 무게 맞아요'라고 답한 것(종목:무게). 같은 무게를 또 묻지 않는다 */
  const heavyOk = useRef(new Set<string>());
  useEffect(() => () => { if (prTimer.current) clearTimeout(prTimer.current); }, []);
  // 종목별 지난 기록(12/21) — '지난 기록' 줄을 누르면 최근 6일이 펼쳐진다. 기기에 있는 기록(logs)만 쓴다.
  // 펼친 종목의 id 를 들고 있어, 다른 종목으로 넘어가면 접힌 채로 시작한다
  const [histOpen, setHistOpen] = useState<string | null>(null);
  const curExId = session?.data[session.exIdx]?.id ?? '';
  const history = useMemo(() => exerciseHistory(logs, curExId), [logs, curExId]);
  const upBeforeHist = useRef<boolean | null>(null);
  // 칸을 고른 동안(sel) 종목 탭 · 이전/다음 줄 자리에 굴림자가 뜬다 — 영상 · 큰 휴식 칸은 그대로(12/23 — 시스템 키보드는 쓰지 않는다).
  // 숫자판으로 바꾸면(kb) 영상 · 휴식 칸을 줄여 세트 줄과 숫자판에 자리를 준다
  const sel = !!padCell;
  const kb = !!padCell && padCell.keys;
  // 다른 종목으로 넘어가면 숫자판을 닫는다
  useEffect(() => { setPadCell(null); }, [curExId]);
  // 누른 세트 줄이 키패드 위에 보이게 — 줄마다 세트 목록 안 위치를 기억해 두고 그 줄로 스크롤한다
  const setsRef = useRef<ScrollViewInstance>(null);
  const rowY = useRef<Record<number, number>>({});

  /**
   * 시트 올리기 — 손가락을 따라 움직이고, 놓으면 가까운 자리(영상 펼침 0 · 세트 칸 올림 1)로 스프링처럼 붙는다.
   *  · 끌 수 있는 자리: 영상, 손잡이, 휴식 칸(시트 윗부분 전체). 손잡이는 눌러도 오르내린다.
   *  · 빠르게 튕기면 그 방향으로, 천천히 놓으면 절반을 넘었는지로 정한다. 끝을 넘겨 끌면 고무줄처럼 덜 따라온다.
   *  · 영상은 접히는 동안 계속 재생되며 왼쪽 위 작은 칸으로 줄어든다(같은 플레이어 — 다시 받지 않는다).
   * 웹(마우스 · 터치)도 같은 코드.
   */
  const pos = useSharedValue(0);
  const posJs = useRef(0); // JS 쪽 사본 — 끌기 시작 위치 · 놓을 때 판단
  const dragFrom = useRef(0);
  const movedAt = useRef(0);
  const travel = useRef(1); // 다 올렸을 때 시트 윗변이 움직이는 거리(px)
  const [up, setUp] = useState(false);
  const upRef = useRef(false);
  const settle = useRef((to: 0 | 1, velocity = 0, quiet = false) => {
    posJs.current = to;
    pos.value = withSpring(to, { ...SPRING.snap, velocity });
    if (upRef.current !== (to === 1)) {
      upRef.current = to === 1;
      if (!quiet) haptic.select();
      setUp(to === 1);
    }
  }).current;
  const sheetPan = useMemo(() => {
    const vertical = (g: { dx: number; dy: number }) => Math.abs(g.dy) > 5 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2;
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => vertical(g),
      // 휴식 칸의 버튼 · 영상 위에서 시작해도 세로로 끌면 시트가 가져간다(누르기는 그대로 버튼에게)
      onMoveShouldSetPanResponderCapture: (_e, g) => vertical(g),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        cancelAnimation(pos);
        dragFrom.current = Math.max(0, Math.min(1, posJs.current));
      },
      onPanResponderMove: (_e, g) => {
        const raw = dragFrom.current - g.dy / travel.current;
        const v = raw < 0 ? raw * 0.22 : raw > 1 ? 1 + (raw - 1) * 0.22 : raw;
        posJs.current = v;
        pos.value = v;
        movedAt.current = Date.now();
      },
      onPanResponderRelease: (_e, g) => {
        // 멈췄다 놓으면 자리로, 튕기듯 놓으면(끈 방향과 같은 쪽일 때만) 속도로 정한다
        const vy = Date.now() - movedAt.current > 90 ? 0 : g.vy;
        const to = vy < -0.35 && g.dy < 0 ? 1 : vy > 0.35 && g.dy > 0 ? 0 : posJs.current > 0.5 ? 1 : 0;
        settle(to, (-vy * 1000) / travel.current);
      },
      onPanResponderTerminate: () => settle(posJs.current > 0.5 ? 1 : 0),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 운동을 시작하면(접어 뒀다 돌아오면) 화면이 아래에서 올라오고, 접으면 아래로 내려간다
  const enter = useSharedValue(0);
  useEffect(() => {
    enter.value = docked ? withTiming(0, { duration: 220 }) : withSpring(1, SPRING.snap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docked]);
  const rootAnim = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - enter.value) * winH }] }));

  // 영상이 없는 종목(12/26) — 사진만 있으면 이름 위에 "영상 준비 중입니다", 사진도 없으면(words) 그 자리에 자세 글을 보여 준다
  const kind = useMediaKind(session?.data[session.exIdx]?.id ?? '');
  const lent = aliasNote(session?.data[session.exIdx]?.id ?? '', useMediaItems());
  const pending = kind === 'photo';
  const words = kind === 'none';
  // 영상 칸의 크기 — 아래 본문과 같은 계산(훅은 조건문 위에 있어야 해서 여기서 미리)
  const rawMedia = mediaSizeFor(winW, winH, insets.top + insets.bottom, kb ? 'keys' : sel ? 'wheel' : null);
  // 숫자판이 떴는데 영상 자리가 너무 좁으면(작은 폰) 영상을 작은 칸으로 접는다 — 아래 effect.
  // 자세 글만 있는 종목은 언제나 이름 줄로 접는다 — 줄어든 칸에 볼 것이 없어 빈 칸만 남았다(12/26 독립 검수)
  const padSmall = kb && (words || rawMedia < PAD_MIN_MEDIA);
  const mediaSize = Math.max(PAD_MIN_MEDIA, rawMedia);
  // 영상이 작으면(작은 폰 320x640 에서 180 쯤) 겹친 칸에 '종목 교체' 버튼까지 두면 제목 자리가 65 뿐이라 잘렸다 — 버튼을 영상 오른쪽 위로 올린다
  const metaTight = mediaSize < 220;
  travel.current = Math.max(1, mediaSize - COMPACT_H);
  const thumbK = THUMB / mediaSize;
  // 글로 안내하는 종목은 정사각형일 까닭이 없다 — 글이 들어가게 폭을 넓힌다
  const wordsW = Math.min(winW - 32, 520);
  const boxAnim = useAnimatedStyle(() => ({
    // 끝을 조금 넘겨도(고무줄) 높이는 따라가게 — 영상 · 글자는 0~1 안에서만 움직인다
    height: mediaSize + (COMPACT_H - mediaSize) * pos.value,
  }), [mediaSize]);
  const vidAnim = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, pos.value));
    return {
      borderRadius: interpolate(t, [0, 1], [20, 12 / thumbK]),
      transform: [
        { translateX: (16 + THUMB / 2 - winW / 2) * t },
        { translateY: (8 + THUMB / 2 - mediaSize / 2) * t },
        { scale: 1 + (thumbK - 1) * t },
      ],
    };
  }, [mediaSize, winW, thumbK]);
  const metaAnim = useAnimatedStyle(() => ({ opacity: interpolate(pos.value, [0, 0.35], [1, 0], Extrapolation.CLAMP) }));
  const compactAnim = useAnimatedStyle(() => ({
    opacity: interpolate(pos.value, [0.55, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(pos.value, [0.55, 1], [8, 0], Extrapolation.CLAMP) }],
  }));
  const grabAnim = useAnimatedStyle(() => ({
    // 손잡이 막대 — 끄는 동안 살짝 넓어진다
    transform: [{ scaleX: interpolate(Math.abs(pos.value - Math.round(pos.value)), [0, 0.5], [1, 1.35], Extrapolation.CLAMP) }],
  }));

  /**
   * 숫자판이 뜨면 종목 줄 · 휴식 칸 · 이전/다음을 숨기고(아래 kb 분기) 영상을 줄인다 — 영상은 계속 보인다.
   * 화면이 작아 영상 자리가 PAD_MIN_MEDIA 보다 좁으면 시트를 올려 영상을 왼쪽 작은 칸으로 접고, 숫자판이 닫히면 원래 자리로.
   */
  const upBeforeKb = useRef<boolean | null>(null);
  useEffect(() => {
    if (padSmall) {
      if (upBeforeKb.current === null) upBeforeKb.current = upRef.current;
      settle(1, 0, true);
    } else if (!kb && upBeforeKb.current !== null) {
      if (!upBeforeKb.current) settle(0, 0, true);
      upBeforeKb.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb, padSmall]);
  const showRow = (si: number) => {
    // 숫자판이 뜨며 칸 크기가 바뀐 다음 프레임에 맞춘다
    setTimeout(() => setsRef.current?.scrollTo({ y: Math.max(0, (rowY.current[si] ?? 0) - 36), animated: true }), 60);
  };
  // 종목이 바뀌면 세트 목록을 그 종목의 '다음에 할 줄'로 — 앞 종목에서 내려 둔 스크롤이 남아, 큰 버튼은 '1세트 기록하기'인데
  // 1세트 줄이 가려져 있었다(12/24 독립 검수)
  useEffect(() => {
    const ex = useAppStore.getState().session?.data.find((d) => d.id === curExId);
    const n = ex ? ex.sets.findIndex((x) => !x.done) : 0;
    const t = setTimeout(() => setsRef.current?.scrollTo({ y: n > 0 ? Math.max(0, (rowY.current[n] ?? 0) - 36) : 0, animated: false }), 80);
    return () => clearTimeout(t);
  }, [curExId]);
  // 숫자판 동작은 렌더마다 최신 함수로 — 뒤로 가기 · 웹 키보드가 부른다
  const padApi = useRef<{ key: (k: PadKey) => void; next: () => void; done: () => void; close: () => void }>({
    key: () => {}, next: () => {}, done: () => {}, close: () => {},
  });
  // 웹(브라우저 · 테스트)에서는 진짜 키보드의 숫자 · Backspace · Tab(다음) · Enter(세트 완료) · Esc(닫기)도 받는다
  useEffect(() => {
    if (Platform.OS !== 'web' || !sel) return;
    const g = globalThis as unknown as {
      addEventListener?: (t: string, f: (ev: WebKey) => void) => void;
      removeEventListener?: (t: string, f: (ev: WebKey) => void) => void;
    };
    const onKey = (ev: WebKey) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const k = ev.key === ',' ? '.' : ev.key;
      if (/^[0-9.]$/.test(k)) padApi.current.key(k as PadKey);
      else if (k === 'Backspace') padApi.current.key('back');
      else if (k === 'Tab') padApi.current.next();
      else if (k === 'Enter') padApi.current.done();
      else if (k === 'Escape') padApi.current.close();
      else return;
      ev.preventDefault();
    };
    g.addEventListener?.('keydown', onKey);
    return () => g.removeEventListener?.('keydown', onKey);
  }, [sel]);

  // 휴식 끝 알림 — 쉬는 동안 다른 앱(유튜브 · 넷플릭스 · 웹)을 보고 있어도 끝나는 순간 위에 뜨고 떤다(12/20).
  // 휴식 시각이 바뀔 때마다(시작 · ±15초 · 건너뛰기) 다시 예약하고, 운동이 끝나면 지운다
  const restEndsAt = session?.restEndsAt ?? null;
  const restNext = (() => {
    if (!session || !restEndsAt) return '';
    const ex = session.data[session.exIdx];
    const left = ex ? ex.sets.findIndex((st) => !st.done) : -1;
    const name = ex ? tr(exById(ex.id)?.n ?? '') : '';
    if (left >= 0) return tx('다음: {name} {v}세트', { name, v: left + 1 });
    return session.exIdx === session.data.length - 1 ? tx('마지막 종목 끝') : tx('다음 종목으로 넘어가요');
  })();
  // 알림에 쓰는 다음 세트 한 줄과 '버튼 한 번으로 기록되는가' — 아래(값을 아는 자리)에서 렌더마다 채운다
  const noticeRef = useRef({ body: '', oneTap: false });
  /** 이번 휴식을 시작한 때 — 스톱워치 알림의 줄어드는 선이 쓴다. +30초로 늘려도 그대로다 */
  const restFrom = useRef<number | null>(null);
  const prevRestEnd = useRef<number | null>(null);
  useEffect(() => {
    if (restEndsAt && !(prevRestEnd.current && prevRestEnd.current > Date.now())) restFrom.current = Date.now();
    if (restEndsAt && restEndsAt > Date.now()) void scheduleRestAlert(restEndsAt, noticeRef.current.body || restNext, noticeRef.current.oneTap);
    else {
      // 휴식이 제 시간에 끝나 지워진 것이면 '3분 무응답' 알림은 남긴다 — 건너뛰기로 지운 것이면 같이 지운다
      const ended = !!prevRestEnd.current && prevRestEnd.current <= Date.now() + 1500;
      void cancelRestAlert({ keepNudge: ended });
    }
    prevRestEnd.current = restEndsAt;
    // 글자는 휴식이 시작될 때의 것이면 된다 — 세트 입력마다 다시 예약하지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restEndsAt]);
  useEffect(() => () => { void cancelRestAlert(); }, []);

  // 상단바에서 운동 이어 가기(12/23 대표) — 앱을 떠나면 알림 목록에 '운동 중' 한 줄을 조용히 띄우고(돌아오면 지운다),
  // 알림의 버튼([세트 완료] · [+30초] · [건너뛰기])을 듣는다. 하는 일은 아래 liveRef · actRef 에(값을 아는 자리)
  const liveRef = useRef<() => void>(() => {});
  const actRef = useRef<(a: WorkoutAction) => void>(() => {});
  useEffect(() => onWorkoutAction((a) => actRef.current(a), undockSession), []);
  // 앱이 꺼져 있는 동안 스톱워치 알림(services/stopwatch)에서 눌린 버튼을 되살린다(12/28). 무게 · 횟수의 흐린 값은 지난 기록을 읽은 뒤에
  // 채워지니, [세트 완료]는 기록할 수 있게 될 때까지 3초만 기다린다. 그래도 값이 없으면 회원이 직접 적는다
  // 바로 아래 effect 의 clearWorkoutNotice 보다 앞에 둔다(부품은 지울 때 적어 둔 버튼도 버린다)
  useEffect(() => {
    let left = 10;
    let at = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let gone = false;
    const record = () => {
      if (gone) return;
      if (!noticeRef.current.oneTap) { if (left-- > 0) timer = setTimeout(record, 300); return; }
      const before = useAppStore.getState().session?.restEndsAt ?? null;
      actRef.current('done');
      // 휴식은 앱을 연 때가 아니라 버튼을 누른 때부터
      const s = useAppStore.getState().session;
      if (s?.restEndsAt && s.restEndsAt !== before) useAppStore.setState({ session: { ...s, restEndsAt: s.restEndsAt - (Date.now() - at) } });
    };
    void stopwatchTake().then((t) => {
      if (gone) return;
      const todo = tapsToDo(t, Date.now(), String(useAppStore.getState().session?.startedAt ?? ''));
      at = todo.at;
      if (todo.done) record();
      else if (todo.restEndsAt) useAppStore.getState().startRest(Math.round((todo.restEndsAt - Date.now()) / 1000));
      else if (todo.skip) {
        actRef.current('skip');
        const s = useAppStore.getState().session;
        if (s?.setOn) useAppStore.setState({ session: { ...s, setOn: { ...s.setOn, at } } });
      }
    });
    return () => { gone = true; if (timer) clearTimeout(timer); };
  }, []);
  useEffect(() => {
    // 폰이 앱을 내렸다 다시 띄우면 '돌아왔다'는 신호 없이 이 화면이 바로 뜬다. 알림 목록에 남아 있던 한 줄을 여기서 지운다(12/26 에뮬레이터)
    if (AppState.currentState !== 'background') void clearWorkoutNotice();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') { liveRef.current(); islandRef.current(); }
      else if (st === 'active') { void clearWorkoutNotice(); void cancelRestNudge(); }
    });
    return () => { sub.remove(); void clearWorkoutNotice(); };
  }, []);
  // 아이폰 잠금 화면 · 다이내믹 아일랜드(12/25) — 운동 화면이 뜨면 띄우고, 휴식 · 세트가 바뀔 때마다 고치고, 떠나면 지운다.
  // 글자는 아래(값을 아는 자리)에서 렌더마다 채운다. 부품이 없는 빌드 · 안드로이드에서는 아무 일도 없다(services/liveActivity)
  const islandRef = useRef<() => void>(() => {});
  const setsDone = session ? session.data.reduce((n, ex) => n + ex.sets.filter((st) => st.done).length, 0) : 0;
  const setsAll = session ? session.data.reduce((n, ex) => n + ex.sets.length, 0) : 0;
  const liveOn = !!session;
  const exAt = session?.exIdx ?? -1;
  useEffect(() => {
    if (liveOn) islandRef.current();
  }, [liveOn, restEndsAt, setsDone, setsAll, exAt, session?.setOn?.at]);
  useEffect(() => () => liveEnd(), []);
  // 쉬는 동안 화면 켜 두기(12/24) — 세트를 기록해 휴식이 시작되면 켜고, 휴식이 끝난 뒤 1분까지 둔다(src/utils/restAwake.ts).
  // 운동을 끝내거나 화면을 떠나면 끈다. 이른 반환(if (!session) return null)보다 앞에 둔다(훅 순서)
  const restAwakeOn = useRestAwake();
  const awakeTo = useRef(0);
  const awakePrevEnd = useRef<number | null>(null);
  const awakeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasSession = !!session;
  useEffect(() => {
    if (awakeTimer.current) { clearTimeout(awakeTimer.current); awakeTimer.current = null; }
    const now = Date.now();
    if (!hasSession || !restAwakeOn) {
      awakeTo.current = 0;
      awakePrevEnd.current = null;
      screenAwake(false);
      return;
    }
    awakeTo.current = awakeUntil(awakeTo.current, restEndsAt, awakePrevEnd.current, now);
    awakePrevEnd.current = restEndsAt;
    const left = awakeTo.current - now;
    if (left <= 0) { screenAwake(false); return; }
    screenAwake(true);
    awakeTimer.current = setTimeout(() => { awakeTimer.current = null; screenAwake(false); }, left);
  }, [hasSession, restAwakeOn, restEndsAt]);
  useEffect(() => () => {
    if (awakeTimer.current) clearTimeout(awakeTimer.current);
    screenAwake(false);
  }, []);
  // 앱이 뒤에 있는 동안 상태가 바뀌면(알림의 [세트 완료] · [+30초] · [건너뛰기]) 알림 목록의 한 줄을 새 상태로 바꾼다.
  // effect 로 한다: 다시 그린 뒤라 liveRef 가 새 값을 알고, 타이머가 필요 없다 — 안드로이드는 앱이 뒤에 있으면
  // setTimeout 이 돌지 않아, 알림에서 [세트 완료]를 누르면 한 줄이 사라진 채 돌아오지 않았다(12/24 에뮬레이터)
  const liveKey = session
    ? `${session.exIdx}:${session.data[session.exIdx]?.sets.filter((x) => x.done).length ?? 0}:${restEndsAt ?? 0}`
    : '';
  useEffect(() => {
    if (liveKey && AppState.currentState !== 'active') liveRef.current();
  }, [liveKey]);

  // 안드로이드 뒤로 가기는 고르기 시트부터 닫는다(12/21 — 시트가 아니라 탭 이동 · 앱 나가기가 됐다)
  useEffect(() => {
    if (!picker) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setPicker(null); return true; });
    return () => sub.remove();
  }, [picker]);
  // 시트가 없을 때의 뒤로 가기 = 왼쪽 위 ⌄ 와 같다(12/26). 예전(12/22 실기기 S2)에는 묻지 않고 화면이 빠져 세션이 숨은 채 타이머가 흘렀다 —
  // 이제는 탭 바 위에 '운동 중' 한 줄이 남는다.
  // 시트 쪽 리스너가 나중에 붙어 먼저 불리므로 시트가 열려 있으면 그쪽이 받는다. 접는 함수는 렌더마다 최신으로(hideRef)
  const hideRef = useRef<() => void>(() => {});
  const backState = useRef({ picker: false, pad: false, saving: false });
  backState.current = { picker: !!picker, pad: sel, saving };
  // 탭 화면 위에 다른 화면(알림으로 연 설정 등)이 떠 있으면 그 화면이 뒤로 가기를 받게 — 운동 나가기 창을 띄우지 않는다(12/22 검수 S3-1)
  const pathname = usePathname();
  const onTabs = useRef(true);
  onTabs.current = pathname.startsWith('/tabs');
  useEffect(() => {
    if (!session) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!onTabs.current || dockedRef.current) return false;
      const act = sessionBackAction(backState.current);
      if (act === 'closePicker') setPicker(null);
      else if (act === 'closePad') padApi.current.close();
      else if (act === 'dock') hideRef.current();
      return true;
    });
    return () => sub.remove();
  }, [!!session]); // eslint-disable-line react-hooks/exhaustive-deps

  // 맨몸 종목에 무게 칸을 연 것 · 운동 조절 시트 — 이른 반환보다 앞에 둔다(훅 순서)
  const [plusW, setPlusW] = useState<Record<string, boolean>>({});
  /** 이번 운동에서 세트를 직접 늘리거나 줄인 종목 → 그 전에 루틴에 있던 세트 수 */
  const [setsMine, setSetsMine] = useState<Record<string, number>>({});
  const plan = useAppStore((s) => s.plan);
  const uid = user?.uid;
  const [tune, setTune] = useState(false);
  const [metaH, setMetaH] = useState(0);

  if (!session) return null;

  const cur = session.data[session.exIdx];
  const e = cur ? exById(cur.id) : undefined;
  if (!cur) return null;

  const isLast = session.exIdx === session.data.length - 1;
  const doneAll = session.data.every((x) => x.sets.every((t) => t.done));
  const completedSets = cur.sets.filter((t) => t.done).length;
  const anyRecorded = session.data.some((x) => x.sets.some((t) => t.done));
  // 가볍게 한 날의 낮춘 무게는 기본값으로 쓰지 않는다(그 전 기록이 있으면)
  const last = lastSetsOf(logs, cur.id, lightDaysOf(care));
  // 버겁다고 한 종목을 오늘 가볍게 하기로 했으면 빈 칸에 흐리게 보이는 무게만 그만큼 낮다. '지난 기록' 줄은 사실 그대로(12/30)
  const lighter = lighterKg(careLog, cur.id, careDay());
  const lastSets = last && lighter ? lighterSets(last.detail, lighter) : last?.detail;
  const usedKey = session.data.map((x) => x.id).join(',');
  // 루틴에 회원이 정해 둔 세트 수가 있으면 그것이 이 종목의 계획이다(1/2)
  const planDay = plan?.days[session.dayIdx];
  const inPlan = planDay && planDay.name === session.dayName && planDay.ids.includes(cur.id) ? planDay : undefined;
  const rx = e ? prescription(e, lv, daySets(inPlan)) : null;
  /** 오늘 늘리거나 줄인 세트 수를 루틴에도 남길까 — 직접 바꾼 종목에서만 묻는다(가볍게 · 시간 맞추기로 줄어든 것은 오늘만이다) */
  const keepSets = e && uid && planDay && planDay.name === session.dayName && planDay.ids.includes(cur.id) && setsMine[cur.id] !== undefined
    ? (cur.sets.length === rx!.sets ? (setsMine[cur.id] === rx!.sets ? null : 'done' as const) : cur.sets.length <= MAX_PLAN_SETS ? 'ask' as const : null) : null;
  const putSets = (n: number) => {
    if (!uid || !e) return;
    haptic.success();
    void commitPlan(uid, (p) => setDaySets(p, session.dayIdx, e.id, n, prescription(e, lv, inPlan?.auto).sets)).then((r) => { if (r === 'rejected') saySorry('plan'); });
  };
  // 위에 보이는 처방 — 세트 수는 지금 있는 칸 수(운동 조절 · 세트 추가로 달라진다), 가볍게 하는 날은 여유를 1회 더
  const shown = rx ? { ...rx, sets: cur.sets.length, rir: rx.rir + (session.fit?.light ? 1 : 0) } : null;
  // 이 종목의 휴식 — 권장값(baseRest)과 지금 쓰는 값(myRest: 오늘만 짧게 잡은 것 → 내가 맞춰 둔 것). 다르면 되돌리기를 보인다
  const baseRest = rx?.rest ?? REST_FALLBACK;
  const todayRest = session.fit?.rest?.[cur.id];
  const myRest = todayRest ?? restFor(prefsOf(restByUser, ownerUid), cur.id, baseRest);
  // 정한 시간보다 늦어지면 그 말만 — 누르면 남은 시간에 맞춘 목록이 떠 있다. 시간이 다 지났으면 '40분 안에'는 내린다
  const late = session.fit ? lateMin(session, fitCtx(profile, prefsOf(restByUser, ownerUid)), Date.now()) : 0;
  const tuned = late ? tx('{n}분 늦어요 · 줄이기', { n: late })
    : session.fit ? todayWords({ ...session.fit, mins: timeLeft(session.fit, Date.now()) != null ? session.fit.mins : null }, true) : '';
  // 무게 올리기 — 지난번 이 종목을 같은 무게로, 모든 세트에서 목표 횟수까지 채웠을 때만(src/utils/progression.ts).
  // 걸음은 기구로(머신 · 케이블 5kg, 그 밖 2.5kg), 지난번에 계획한 세트 수만큼 했을 때만, 올림 폭이 지난 무게의 12.5% 안일 때만.
  // 앱이 이번 주에 한 세트 늘린 것 때문에 '덜 했다'고 보지 않게, 처음 정한 수와 지금 수 중 적은 쪽을 본다.
  // 시간에 맞춰 세트를 줄여 하는 사람은 그 줄인 만큼 채웠으면 된다 — 늘 40분인 사람에게 영영 안 오르지 않게(12/25)
  const planSets = e && rx ? Math.min(rx.sets, prescription(e, lv, inPlan?.sets).sets) : 0;
  const sugSets = session.fit?.mins != null ? Math.min(planSets, cur.sets.length) : planSets;
  const sug = rx && last ? suggestNext(last.detail, rx.reps, { step: suggestStep(e?.eq), minSets: sugSets }) : null;
  // 가볍게 하기로 한 날 · 막 나은 곳에 힘이 실리는 종목 · 오래 쉬었다 온 종목은 올리지 않는다(12/25)
  const calm = !!session.fit?.light || hurts(cur.id, healedOf(care, careDay())) || (!!last && longGap(last.date, careDay()));
  const upOk = !!sug && !calm && !lighter && !isSuggestOff(session.suggestOff, cur.id);
  // 칸에 미리 들어가 있는 값(1/3) — 루틴에 정해 둔 무게 · 횟수, 없으면 지난번 그대로(다 채웠으면 한 단계 올려서). src/utils/aim.ts
  const fill = fillOf({ aim: lighter ? null : inPlan?.aim?.[cur.id], last: lastSets, lastDate: last?.date, up: upOk ? sug : null, n: cur.sets.length });
  const refs = fill.refs;
  // 올려 둔 것은 말해 준다 — [60kg로] 를 누르면 지난번 무게로 돌아간다
  const showUp = upOk && fill.from === 'up' && offerToday(sug!, cur.sets);
  // 맨몸 종목(푸시업 · 딥스 · 플랭크 …)은 무게 칸을 숨긴다 — 횟수만 적으면 된다(12/23). 중량을 달고 하면 '+ 중량 추가'로 연다.
  // 지난 기록이나 이번 세트에 무게가 있으면 처음부터 보인다
  // 맨몸으로도 되는 종목(글루트 브릿지 …)은 무게를 달 기구가 없는 사람에게도 숨긴다(12/31)
  const bwOnly = !!e && (isNoLoad(e) || (!!profile && e.eq.includes('bw') && !e.eq.some((q) => q !== 'bw' && kitOf(profile).has(q))));
  const hasW = cur.sets.some((x) => x.w.trim()) || !!last?.detail.some((x) => x.w > 0) || !!refs?.some((x) => x.w > 0);
  const showW = !bwOnly || hasW || !!plusW[cur.id];
  // 빈 칸에 흐리게 보이는 값 — 화면 · ✓ · 숫자판 걸음이 같은 함수(setHint)를 쓴다
  // 처음 하는 종목의 횟수 칸에는 계획의 낮은 쪽 횟수를 깔아 둔다 — 굴림자가 0 에서 시작하지 않게(12/24 에뮬레이터).
  // 지난번 그대로 깔린 종목에는 쓰지 않는다. 무게를 올렸거나 무게만 정해 둔 날은 횟수가 달라지므로 계획의 낮은 쪽부터다
  const planR = fill.from === 'last' ? 0 : repFloor(rx?.reps);
  const hintOf = (si: number, f: 'w' | 'r') => setHint(cur.sets, refs, si, f, planR).v;
  // 버티는 종목(플랭크 '30-60초')은 횟수 대신 초
  const timed = !!(rx && repTarget(rx.reps)?.timed);
  // 한쪽씩 하는 종목 — 횟수 칸 이름에 '한쪽'을 붙인다(양쪽을 더해 적어야 하나 헷갈리지 않게)
  const oneSide = isOneSide(cur.id);
  const tips = words ? formByExId(cur.id)?.c ?? [] : [];
  // 지금 할 세트(아직 안 한 첫 세트)와 거기 기록될 값 — 아래 큰 버튼 · 휴식 칸 · 알림이 같이 쓴다
  const nxt = nextSet(cur.sets, refs, showW, planR);
  // 무게 없이 해 온 종목(맨몸 런지 · 밴드)은 큰 버튼이 세트마다 무게 굴림자를 띄우지 않는다(src/utils/setPad.ts asksWeight)
  // [시작]을 누른 세트 — 잠금 화면 · 알림 글자에 쓴다
  const doingNo = nxt && onAt(session.setOn, cur.id, nxt.si) ? nxt.si + 1 : 0;
  const step = mainStep(nxt, asksWeight(showW && !bwOnly, cur.sets, refs));
  const unit = timed ? tx('초') : tx('회');
  const nextEx = isLast ? undefined : exById(session.data[session.exIdx + 1]?.id ?? '');
  // 쉬는 동안 시간 위의 한 줄 — 세트가 남았으면 그 세트, 다 끝냈으면 다음 종목(예전엔 마지막 세트 뒤에도 '다음 3세트'였다)
  const nextLabel = nxt ? tx('다음 {v}세트', { v: nxt.si + 1 }) : isLast ? tx('마지막 종목 끝') : tx('다음 종목');
  // 지난 기록 펼치기 — 기록이 2일 이상일 때만 누를 수 있다(그보다 적으면 예전 한 줄 그대로)
  // 시간 종목(플랭크 등)은 초를 '회'로 읽게 되어 펼치지 않는다 — 예전 한 줄 그대로
  const canHist = history.length >= HISTORY_MIN && !(rx && repTarget(rx.reps)?.timed);
  const histShown = canHist && histOpen === cur.id;
  /** 펼칠 때 시트를 올려 자리를 만들고(영상은 작은 칸으로), 접으면 펼치기 전 자리로 돌아간다 — 키패드와 같은 방식 */
  function toggleHist() {
    if (histShown) {
      setHistOpen(null);
      if (upBeforeHist.current === false) settle(0, 0, true);
      upBeforeHist.current = null;
      return;
    }
    upBeforeHist.current = upRef.current;
    settle(1, 0, true);
    setHistOpen(cur.id);
  }

  /**
   * ✓ — 빈 칸은 지난 기록(placeholder)으로 채우고 완료한다.
   * placeholder 만 보고 ✓ 를 누르면 예전엔 세트가 조용히 버려졌다(저장 시 빈 세트 제외).
   */
  /** 종목 칸을 길게 누르면 순서 바꾸기(12/20) — 앞으로 · 뒤로 한 칸(안드로이드 알림 창은 버튼이 셋까지라 둘만) */
  function askMove(i: number) {
    if (!session) return;
    const n = session.data.length;
    const name = tr(exById(session.data[i].id)?.n ?? '');
    haptic.select();
    const opts: { text: string; style?: 'cancel'; onPress?: () => void }[] = [];
    if (i > 0) opts.push({ text: '앞으로 한 칸', onPress: () => reorderEx(i, i - 1) });
    if (i < n - 1) opts.push({ text: '뒤로 한 칸', onPress: () => reorderEx(i, i + 1) });
    if (!opts.length) return;
    opts.push({ text: '취소', style: 'cancel' });
    showAlert(tx('{name} 순서 바꾸기', { name }), '이번 운동에서만 바뀌어요. 루틴 순서는 운동 탭 › 편집에서 바꿔요.', opts);
  }

  /** seen = 굴림자 · 숫자판의 횟수 칸에서 [세트 완료]를 눌렀다 — 계획에서 깔아 둔 횟수도 본 숫자라 기록한다 */
  function handleToggle(si: number, seen = false): boolean {
    const st = cur.sets[si];
    if (!st.done) {
      // 빈 칸은 화면에 흐리게 보이던 값(지난 기록 · 오늘 앞 세트, setHint)으로 채운다 — 보인 숫자 그대로 기록된다.
      // placeholder 만 보고 ✓ 를 누르면 예전엔 세트가 조용히 버려졌다(저장 시 빈 세트 제외)
      let w = padTidy(st.w);
      let r = padTidy(st.r);
      if (w !== st.w) setVal(si, 'w', w);
      if (r !== st.r) setVal(si, 'r', r);
      if (!w && showW) { w = hintOf(si, 'w'); if (w) setVal(si, 'w', w); }
      if (!r) {
        const h = setHint(cur.sets, refs, si, 'r', planR);
        // 계획에서 깔아 둔 횟수는 내가 한 숫자가 아니다 — 굴림자에서 보고 누르기 전에는 기록하지 않고 칸을 연다:
        // 무게를 쓰는 종목인데 무게가 비었으면 무게부터, 아니면 횟수(그 숫자에서 시작한다). src/utils/setPad.ts planGate
        const gate = planGate(!!h.plan, !!w, showW && !bwOnly, seen);
        if (gate !== 'record') { openCell(si, gate); return false; }
        r = h.v;
        if (r) setVal(si, 'r', r);
      }
      if (!w && !r) {
        haptic.error();
        showAlert('세트 입력', '무게 또는 횟수를 입력한 뒤 완료할 수 있습니다.');
        return false;
      }
      // 0 을 하나 더 친 무게는 저장하면 고칠 길이 없다. 한 번만 묻고, 맞다고 한 무게는 이 운동에서 다시 묻지 않는다(12/30)
      const heavy = Math.max(0, personalBest(logs, cur.id, user?.stats)?.w ?? 0, ...cur.sets.filter((s0, i) => i !== si && s0.done).map((s0) => toNum(s0.w)));
      const said = `${cur.id}:${toNum(w)}`;
      if (oddWeight(toNum(w), heavy) && !heavyOk.current.has(said)) {
        haptic.error();
        showAlert(tx('{w}kg 맞으세요?', { w: toNum(w) }), heavy > 0 ? tx('지금까지 가장 무거운 건 {best}kg이에요. 저장한 뒤에는 고칠 수 없어요.', { best: heavy }) : '저장한 뒤에는 고칠 수 없어요.', [
          { text: '맞아요', onPress: () => { heavyOk.current.add(said); if (handleToggle(si, seen)) setPadCell(null); } },
          { text: '고칠게요', main: true, onPress: () => openCell(si, 'w') },
        ]);
        return false;
      }
      // 개인 기록 — 지난 기록(이 기기 로그 + 서버 요약 stats.pr)과 이번 운동에서 앞서 끝낸 세트 중 최고를 넘으면.
      // 처음 하는 종목은 비교 대상이 없으니 띄우지 않는다
      const nowSet: SetDetail = { w: toNum(w), r: toNum(r) };
      const hist = personalBest(logs, cur.id, user?.stats);
      const before = hist
        ? bestSet([hist, ...cur.sets.filter((t, i) => i !== si && t.done).map((t) => ({ w: toNum(t.w), r: toNum(t.r) }))], timed)
        : undefined;
      if (before && setScore(nowSet, timed) > setScore(before, timed)) {
        haptic.success();
        setLivePr({ ex: cur.id, si, prev: before, now: nowSet });
        if (prTimer.current) clearTimeout(prTimer.current);
        prTimer.current = setTimeout(() => setLivePr(null), 4000);
      } else {
        haptic.set();
      }
    } else {
      if (livePr && livePr.ex === cur.id && livePr.si === si) setLivePr(null);
      haptic.tap();
    }
    toggleSet(si);
    // 방금 끝낸 세트 다음에 할 줄이 보이게 — 다음 줄의 '완료'가 아래 버튼 뒤에 가려졌다(12/24 화면 걸어 보기)
    if (!st.done) {
      const n = cur.sets.findIndex((x, i) => i !== si && !x.done);
      if (n >= 0) showRow(n);
    }
    return true;
  }

  /** 세트 수를 직접 바꿨다 — 바꾸기 전 계획을 적어 둔다(되돌리기) */
  function touchSets() {
    if (rx) setSetsMine((m) => (m[cur.id] === undefined ? { ...m, [cur.id]: rx.sets } : m));
    // 새 세트와 그 아래 '다음에도 N세트로'가 화면 밖에 있지 않게
    setTimeout(() => setsRef.current?.scrollToEnd({ animated: true }), 80);
  }

  /** before = 지우기 직전에 할 일(굴림자 닫기) — 지운 뒤에 닫으면 옛 번호로 다음 세트의 칸을 건드린다 */
  function handleRemove(si: number, before?: () => void) {
    const st = cur.sets[si];
    if (cur.sets.length <= 1) return;
    const gone = () => { touchSets(); removeSet(si); };
    if (!st.w.trim() && !st.r.trim() && !st.done) { before?.(); gone(); return; }
    showAlert('세트 삭제', tx('{v}세트를 삭제할까요?', { v: si + 1 }), [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => { before?.(); gone(); } },
    ]);
  }

  // 상한(12/21) — 서버가 기록 한 건에 종목 30 · 세트 500까지만 받는다. 넘기면 그날 기록이 통째로 거절됐다
  function onAddSet() {
    if (cur.sets.length >= MAX_SETS_PER_EX) {
      showAlert('세트 추가', tx('한 종목에 세트는 {v}개까지 넣을 수 있어요.', { v: MAX_SETS_PER_EX }));
      return;
    }
    touchSets();
    addSet();
  }

  /**
   * 숫자판(12/23) — 칸을 누르면 뜨고, [세트 완료]를 누르면 그 세트를 기록하고 닫힌다(휴식이 바로 시작된다).
   * 계산은 src/utils/setPad.ts. 칸을 떠날 때 값을 정리한다('62.' → '62').
   */
  function tidyCell(c: { si: number; f: 'w' | 'r' } | null) {
    const st = c ? cur.sets[c.si] : null;
    if (!c || !st) return;
    const v = padTidy(st[c.f]);
    if (v !== st[c.f]) setVal(c.si, c.f, v);
  }
  function openCell(si: number, f: 'w' | 'r') {
    tidyCell(padCell);
    // 숫자판으로 치던 중이면 다음 칸도 숫자판, 아니면 굴림자
    setPadCell({ si, f, fresh: true, keys: padCell?.keys ?? false });
    showRow(si);
  }
  function closePad() {
    tidyCell(padCell);
    setPadCell(null);
  }
  function padKey(k: PadKey) {
    const c = padCell;
    const st = c ? cur.sets[c.si] : null;
    if (!c || !st) return;
    const next = padPress(st[c.f], k, c.f, c.fresh);
    if (next !== st[c.f]) setVal(c.si, c.f, next);
    // 받지 않는 키(횟수 칸의 소수점)는 '막 고른 칸' 상태를 그대로 둔다. 굴림자가 떠 있을 때 친 숫자(웹 키보드)는 숫자판으로 바꾼다
    const used = !(k === '.' && c.f === 'r');
    if ((c.fresh && used) || !c.keys) setPadCell({ ...c, fresh: used ? false : c.fresh, keys: true });
  }
  /** 굴림자 — 가운데 온 눈금의 값을 그대로 넣는다(0 은 빈 칸) */
  function wheelSet(v: number) {
    const c = padCell;
    if (!c || !cur.sets[c.si]) return;
    setVal(c.si, c.f, v > 0 ? String(v) : '');
    if (!c.fresh) setPadCell({ ...c, fresh: true });
  }
  /** 굴림자 → 숫자판(직접 입력) */
  function showKeys() {
    const c = padCell;
    if (c) setPadCell({ ...c, keys: true, fresh: true });
  }
  /** 걸음(±) — 칸이 비었으면 흐리게 보이는 값에서 시작한다. 걸음 뒤에 숫자를 치면 새로 쓴다(fresh 그대로) */
  function padStepBy(d: number) {
    const c = padCell;
    const st = c ? cur.sets[c.si] : null;
    if (!c || !st) return;
    setVal(c.si, c.f, padStep(st[c.f], hintOf(c.si, c.f), d, c.f));
  }
  function padNext() {
    const c = padCell;
    if (!c) return;
    tidyCell(c);
    const n = nextCell(c.si, c.f, cur.sets.length, showW);
    if (!n) { setPadCell(null); return; }
    setPadCell({ ...n, fresh: true, keys: c.keys });
    showRow(n.si);
  }
  function padDone() {
    const c = padCell;
    const st = c ? cur.sets[c.si] : null;
    if (!c || !st) { setPadCell(null); return; }
    // 하는 일은 지금 상태를 따라간다(utils/setPhase padAct, 12/31): 시작 전이면 'N세트 시작', 쉬는 중 · 다른 세트 · 끝낸 세트면 닫기만
    const act = padAct({ phase, setDone: st.done, mine: nxt?.si === c.si });
    if (act === 'ok') { closePad(); return; }
    if (act === 'start') { closePad(); startSet(); return; }
    // 하는 중 — ✓ 와 같은 길(빈 칸 채우기 · 최고 기록 · 휴식 시작)
    // 무게 칸에서 눌렀는데 횟수가 계획에서 깔아 둔 값뿐이면 횟수 칸으로 넘어간다 — 그 숫자를 보고 기록하게
    if (c.f === 'w' && !padTidy(st.r) && setHint(cur.sets, refs, c.si, 'r', planR).plan) { padNext(); return; }
    if (handleToggle(c.si, c.f === 'r')) setPadCell(null);
  }
  padApi.current = { key: padKey, next: padNext, done: padDone, close: closePad };

  /** 아래 큰 버튼 — 값이 비었으면 그 칸의 굴림자를 열고, 있으면 ✓ 와 같은 길로 기록한다(src/utils/workoutNotice.ts mainStep) */
  /** 세트 시작 — 쉬는 중이면 쉬는 시간을 끝낸다. 바로 이어 눌린 것이 '세트 완료'가 되지 않게 시각을 남긴다(tooSoon) */
  function startSet() {
    if (!nxt) return;
    beginSet(nxt.si);
    mainAt.current = Date.now();
    haptic.success();
  }
  /**
   * 알림의 [휴식 끝내기] — 거기에는 시작 버튼이 따로 없어, 할 세트가 남았으면 그 세트를 시작한 것으로 본다.
   * 화면의 [건너뛰기]는 쉬는 시간만 끝낸다(12/31): 바로 아래에 'N세트 시작'이 있어, 누르기 전에는 '세트 완료'로 바뀌지 않는다
   */
  function skipRest() {
    if (nxt) startSet();
    else stopRest();
  }

  function mainPress() {
    if (step.kind === 'next') return;
    const now = Date.now();
    if (tooSoon(mainAt.current, now)) return;
    if (step.kind === 'enter') { openCell(step.si, step.f); return; }
    if (handleToggle(step.si)) mainAt.current = now;
  }

  // ── 상단바(알림)에서 운동 이어 가기(12/23) — 위 effect 가 부른다. 렌더마다 최신 값으로 ──
  {
    noticeRef.current = {
      body: nxt
        ? [tx('다음: {name} {v}세트', { name: tr(e?.n ?? ''), v: nxt.si + 1 }), setLine(nxt.w, nxt.r, unit)].filter(Boolean).join(' · ')
        : isLast ? tx('마지막 종목 끝') : tx('다음 종목으로 넘어가요'),
      oneTap: !!nxt?.oneTap,
    };
    // 끝나는 시각은 오전/오후를 붙여서 — "00:10:08에 끝나요"는 타이머처럼 읽힌다(workoutNotice.clockAt)
    // 남은 시간이 알림에서 스스로 줄어드는 빌드(안드로이드, services/restCountdown)에서는 시각을 적지 않는다(12/25 대표: "얼마나 남았는지를 알아야")
    const restTitle = (ends: number) => {
      if (restCountdownOn()) return tx('휴식 중');
      const c = clockAt(ends);
      return c.pm ? tx('휴식 중 · 오후 {t}에 끝나요', { t: c.t }) : tx('휴식 중 · 오전 {t}에 끝나요', { t: c.t });
    };
    // 큰 숫자 스톱워치(안드로이드 services/stopwatch · 아이폰 services/liveActivity)에 맡길 것 — 세 상태의 글자를 한꺼번에.
    // 앱이 멈춰 있어도 휴식이 끝나면 '3세트 차례'로 바뀌고, 안드로이드는 버튼을 눌러도 바로 바뀐다
    const watchOf = (now: number) => {
      const ends = useAppStore.getState().session?.restEndsAt ?? null;
      const v = nxt ? nxt.si + 1 : 0;
      return stopwatchState({
        restEndsAt: ends, startedAt: restFrom.current,
        at: nxt ? noticeTime({ restEndsAt: ends, on: doingNo ? session.setOn?.at ?? null : null, now }) : null,
      }, now, {
        id: String(session.startedAt), ...restBell(),
        rest: nxt ? tx('휴식 · 다음 {v}세트', { v }) : tx('휴식 중'),
        turn: nxt ? tx('{v}세트 차례', { v }) : isLast ? '' : tx('다음 종목 차례'),
        doing: nxt ? tx('{v}세트 하는 중', { v }) : tx('운동 중'),
        idle: nxt ? tx('{v}세트 차례', { v }) : tx('운동 중'),
        name: nxt ? tr(e?.n ?? '') : isLast ? tx('마지막 종목 끝') : tx('다음 종목으로 넘어가요'),
        detail: nxt ? setLine(nxt.w, nxt.r, unit) : '',
        more: tx('+30초'), skip: tx('휴식 끝내기'), done: tx('세트 완료'), later: tx('앱을 열면 기록돼요'),
        oneTap: !!nxt?.oneTap, canStart: !!nxt,
      });
    };
    islandRef.current = () => {
      liveShow({
        watch: watchOf(Date.now()),
        restEndsAt: useAppStore.getState().session?.restEndsAt ?? null,
        restTitle: tx('휴식 중'), setTitle: doingNo ? tx('{v}세트 하는 중', { v: doingNo }) : tx('운동 중'),
        body: noticeRef.current.body, done: setsDone, total: setsAll,
      });
    };
    liveRef.current = () => {
      const ends = useAppStore.getState().session?.restEndsAt ?? null;
      const now = Date.now();
      const resting = !!ends && ends > now;
      // 화면과 같은 규칙으로(utils/setPhase noticeTime) — [시작]을 눌렀으면 그때부터, 안 눌렀으면 휴식이 끝난 때부터
      const at = nxt ? noticeTime({ restEndsAt: ends, on: doingNo ? session.setOn?.at ?? null : null, now }) : null;
      void showWorkoutNotice({
        kind: resting ? 'rest' : 'set',
        title: liveWatchOn() ? tx('운동 중') : resting && ends ? restTitle(ends) : at?.doing && nxt ? tx('{v}세트 하는 중', { v: nxt.si + 1 }) : nxt ? tx('운동 중 · 다음 세트 차례') : tx('운동 중'),
        endsAt: resting ? ends : null,
        since: resting ? null : at?.since ?? null,
        body: noticeRef.current.body,
        oneTap: noticeRef.current.oneTap,
        // 휴식이 끝나면 알림 한 줄이 이 제목으로 바뀌고 시간이 0:00 부터 올라간다(다음 안드로이드 빌드부터). 더 할 것이 없으면 그냥 사라진다
        nextTitle: nxt ? tx('{v}세트 차례', { v: nxt.si + 1 }) : isLast ? null : tx('다음 종목 차례'),
        watch: watchOf(now),
      });
    };
    actRef.current = (a) => {
      if (a === 'done') {
        // 화면의 ✓ 와 같은 길 — 흐리게 보이던 값으로 채워 기록하고 휴식을 시작한다
        if (nxt && nxt.oneTap) handleToggle(nxt.si);
      } else if (a === 'more') {
        const more = moreRest(useAppStore.getState().session?.restEndsAt, Date.now());
        if (more === 'start') useAppStore.getState().startRest(NOTICE_MORE_SEC);
        else nudgeRest(NOTICE_MORE_SEC, more.left, true);
      } else {
        skipRest();
      }
      // 알림 목록의 한 줄은 위 liveKey effect 가 새 상태로 바꾼다(다시 그려진 뒤에)
    };
  }

  async function handleFinish() {
    if (!user || saving || finishingRef.current) return;
    const draft = buildLog(user.uid);
    if (!draft) return;

    // 기록이 하나도 없으면 로그를 남기지 않고 그냥 닫는다
    if (draft.totalSets === 0) {
      showAlert('운동 취소', '기록된 세트가 없습니다. 이 운동을 저장하지 않고 닫을까요?', [
        { text: '계속하기', style: 'cancel' },
        { text: '저장 없이 닫기', style: 'destructive', onPress: () => clearSession() },
      ]);
      return;
    }

    // 완료 시각을 세션에 먼저 남긴다(기기에 저장됨) — 저장 중 앱이 꺼져 복구된 세션을 다시 완료해도
    // 같은 createdAt = 같은 문서(stableDocId)라 같은 운동이 두 번 기록되지 않는다(12/21 검수 5)
    finishingRef.current = true;
    markFinishing();
    const log = buildLog(user.uid) ?? draft;
    setSaving(true);
    // 이어서 하던 운동이면 먼저 끝냈을 때 세운 최고 기록도 같이(이미 통계에 있어 다시는 '최고'로 안 잡힌다)
    const prIds = [...(session?.prIds ?? []).filter((id) => log.exercises.some((x) => x.id === id && x.best)), ...prIdsIn(log, logs, user.stats)];
    const again = !!ownAt;
    // 오프라인이면 8초 안에 돌아온다 — 기기에 보관되고 다음 기회에 올라간다
    let saved: Awaited<ReturnType<typeof persistLog>>;
    try { saved = await persistLog(user.uid, log); } finally { finishingRef.current = false; }
    setSaving(false);
    closeSession([...new Set(prIds)]);
    setSummary({
      dayName: log.dayName,
      totalSets: log.totalSets,
      totalVolume: log.totalVolume,
      durationSec: log.durationSec,
      exercises: log.exercises,
      prIds: [...new Set(prIds)],
      saved,
      endedAt: log.createdAt,
      ...(again ? { heartEnd: new Date().toISOString() } : {}),
      date: log.date,
      dayIdx: log.dayIdx,
      left: (session?.data ?? []).reduce((n, x) => n + x.sets.filter((t) => !t.done).length, 0),
    });
  }

  /**
   * 나가는 길은 둘(12/26 대표: "저장하고 끝내기 말고 잠깐 쉬는 건 안 되나 … 다른 탭을 보고 오고 싶을 수 있잖아"):
   *  · 왼쪽 위 ⌄ · 안드로이드 뒤로 가기 = 잠깐 접어 두기(hide). 묻지 않는다 — 잃는 것이 없고 탭 바 위 한 줄로 돌아온다
   *  · 오른쪽 위 [끝내기] · 마지막 종목의 큰 버튼 = 끝내기(askFinish). 저장하지 않고 나가기도 여기 있다
   * 예전엔 왼쪽이 ✕(나가기)라 '계속하기 · 저장하지 않고 나가기 · 저장하고 끝내기'만 있었고, 잠깐 다녀올 길이 없었다.
   */
  function hide() {
    closePad();
    setPicker(null);
    dockSession();
  }
  hideRef.current = hide;

  // [끝내기]는 손이 쉽게 닿는 자리다 — 세트가 남았으면 한 번 묻는다(15세트 중 3세트만 하고 눌러도 바로 저장 · 종료됐다, 11/27 화면 점검)
  function askFinish() {
    if (!anyRecorded) {
      showAlert('운동 종료', '기록된 세트가 없습니다. 저장하지 않고 닫을까요?', [
        { text: '계속하기', style: 'cancel' },
        { text: '닫기', style: 'destructive', onPress: () => clearSession() },
      ]);
      return;
    }
    const left = (session?.data ?? []).reduce((n, x) => n + x.sets.filter((t) => !t.done).length, 0);
    if (left === 0) { void handleFinish(); return; }
    const n = (session?.data ?? []).reduce((a, x) => a + x.sets.filter((t) => t.done).length, 0);
    // 순서: 저장이 맨 끝 — 앱 안 대화상자는 끝 버튼을 주 버튼으로 그린다. '저장하지 않고 나가기'는 한 번 더 묻는다(askDiscard)
    showAlert('여기까지 하고 끝낼까요?', plural('아직 {n}세트가 남았어요. 완료한 세트는 저장돼요.', '{n} set left. Completed sets will be saved.', '{n} sets left. Completed sets will be saved.', left), [
      { text: '계속하기', style: 'cancel' },
      { text: '저장하지 않고 나가기', style: 'destructive', onPress: () => askDiscard(n) },
      { text: '저장하고 끝내기', onPress: () => { void handleFinish(); } },
    ]);
  }

  /** 저장하지 않고 나가기 — 한 번 더 묻는다. 기본(취소)은 운동 화면에 남는 것 */
  function askDiscard(n: number) {
    // 이어서 하던 운동이면 먼저 저장한 기록은 남는다
    const kept = !!ownAt && allLogs.some((l) => l.createdAt === ownAt);
    showAlert('저장하지 않고 나갈까요?', kept ? tx('먼저 저장한 기록은 그대로 남고, 이어서 한 것만 빠져요.') : tx('완료한 {n}세트가 기록되지 않아요. 되돌릴 수 없어요.', { n }), [
      { text: '취소', style: 'cancel' },
      { text: '저장하지 않고 나가기', style: 'destructive', onPress: () => clearSession() },
    ]);
  }

  // '지난 기록' 한 줄 — 누를 수 있을 때(기록 2일 이상)도, 아닐 때도 같은 글자
  const lastLine = last ? (
    <Text style={s.lastTxt} numberOfLines={1}>
      지난 기록 <Text style={s.lastDate}>{last.date.slice(5)}</Text>{'  '}
      <Text style={s.lastSets}>{fmtSets(cur.id, last.detail)}</Text>
    </Text>
  ) : (
    <Text style={s.lastEmpty} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
      {/* '흐린 숫자는 계획 값 · 한 만큼 맞춰 주세요' 설명은 뺐다(12/25 빼기 점검) — 흐린 숫자 옆의 '계획' 꼬리표가 같은 말을 한다(s.setPlan) */}
      이 종목의 첫 기록입니다
    </Text>
  );

  return (
    <Animated.View style={[s.root, rootAnim]} pointerEvents={docked ? 'none' : 'auto'}
      accessibilityElementsHidden={docked} importantForAccessibility={docked ? 'no-hide-descendants' : 'auto'} aria-hidden={docked}>
      {/* 저장하는 동안(최대 8초)은 입력을 막는다 — 로그는 이미 만들어져 그 사이 친 세트는 버려졌다(12/21) */}
      <KeyboardAvoidingView style={{ flex: 1 }} enabled={!docked} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents={saving ? 'none' : 'auto'}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <PressableScale
          style={s.closeBtn}
          onPress={hide}
          disabled={saving}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={tx('운동 잠깐 접어 두기')}
        >
          <Ionicons name="chevron-down" size={22} color={colors.ink} />
        </PressableScale>
        {/* 가운데 = 운동 조절(12/25) — 시간이 모자라거나 아픈 곳이 생겼을 때. 걸어 둔 것이 있으면 그것을 보여 준다 */}
        <PressableScale haptic="select" style={s.headerCenter} onPress={() => setTune(true)} disabled={saving} dimDisabled={false}
          accessibilityRole="button" accessibilityLabel={[tx('운동 조절'), tuned || tx('시간 · 아픈 곳 · 컨디션')].join(' · ')}>
          <Text style={s.headerDay} maxFontSizeMultiplier={1.3} numberOfLines={1}>{session.dayName}</Text>
          <ElapsedClock startedAt={session.startedAt} idx={session.exIdx} count={session.data.length} />
          <View style={s.headerTune}>
            <Ionicons name="options-outline" size={12} color={colors.ink} />
            <Text noTr style={s.headerTuneTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>{tuned || tx('운동 조절')}</Text>
          </View>
        </PressableScale>
        {/* 마지막 종목이 아니어도 언제든 끝낼 수 있게 — 예전엔 ✕ 가 유일한 완료 경로였다 */}
        <PressableScale
          style={s.finishBtn}
          onPress={askFinish}
          disabled={saving}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={tx('운동 끝내기')}
        >
          {saving ? <ActivityIndicator color={colors.ink} size="small" /> : <Text style={s.finishTxt}>끝내기</Text>}
        </PressableScale>
      </View>

      {/* 영상은 1:1 로 위에 고정, 자동 재생 — 아래 세트 기록만 스크롤된다(10/31 피드백 4절). 종목 탭을 누르면 영상이 바뀐다.
          시트를 올리면 같은 영상이 왼쪽 작은 칸으로 줄고, 옆에 종목 이름 한 줄이 나온다 */}
      <Animated.View style={[s.mediaArea, boxAnim]} {...sheetPan.panHandlers}>
        <Animated.View style={words ? [s.mediaVid, { left: (winW - wordsW) / 2, width: wordsW, height: mediaSize }, metaAnim]
          : [s.mediaVid, { left: (winW - mediaSize) / 2, width: mediaSize, height: mediaSize }, vidAnim]}>
          <ExerciseMedia key={cur.id} exId={cur.id} autoPlay={!docked} ownNote rounded={20} dim={0.15} style={{ width: words ? wordsW : mediaSize, height: mediaSize }} />
          {/* 영상도 사진도 없는 종목 — 빈 칸 대신 올바른 수행 글. 칸에 다 들어가는 줄만 보인다(글이 가운데서 잘리지 않게, s.guideTips) */}
          {words ? (
            <View style={s.guide} pointerEvents="none">
              <VideoPendingNote style={s.guideNote} />
              <View style={[s.guideTips, { height: Math.max(0, mediaSize - metaH - 44) }]}>
                {tips.map((c, i) => (
                  <View key={i} style={s.guideTip}>
                    <Ionicons name="checkmark" size={14} color={colors.mid} style={{ marginTop: 3 }} />
                    <Text style={s.guideTxt} maxFontSizeMultiplier={1.3}>{c}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {/* 종목 이름 · 처방은 영상 아래쪽에 겹쳐 — 세트 칸에 자리를 더 준다 */}
          {!kb || words ? (
            <Animated.View style={[s.mediaMeta, words && s.mediaMetaWords, metaAnim]} pointerEvents={up ? 'none' : 'box-none'} onLayout={(ev) => setMetaH(Math.round(ev.nativeEvent.layout.height))}>
              <View style={{ flex: 1 }} pointerEvents="none">
                {pending ? <VideoPendingNote style={s.exPending} /> : null}
                {/* 남의 영상을 빌려 쓰는 종목 — 무엇이 다른지 이름 위에(12/31: 무릎 푸시업인데 무릎을 든 영상만 보고 따라 하다 못 했다) */}
                {lent ? <Text style={s.exAlias} maxFontSizeMultiplier={1.3}>{tx(lent)}</Text> : null}
                <Text style={s.exName} numberOfLines={2}>{e?.n ?? ''}</Text>
                {/* 글자를 크게 쓰는 폰(1.3배)은 두 줄로는 '세트마다 2회 여유'가 … 로 잘렸다(12/24 에뮬레이터) → 세 줄까지.
                    작은 칸 + 준비 중 문구면 이 줄이 '종목 교체' 버튼과 겹쳐서(320폭 1.3배) 뺀다 — 세트 · 횟수는 바로 아래 칸에 있다(12/26) */}
                {(pending || words) && metaTight ? null : <Text style={s.exPart} numberOfLines={3}>{!e || !shown ? '' : e.part === 'warm'
                  ? tx('{PART_LABEL} · {rxText} · 편안한 범위까지', { PART_LABEL: PART_LABEL[e.part], rxText: rxText(shown) })
                  : timed || rirFor(e).form
                  ? tx('{PART_LABEL} · {rxText} · 자세가 무너지기 전까지', { PART_LABEL: PART_LABEL[e.part], rxText: rxText(shown) })
                  : tx('{PART_LABEL} · {rxText} · {rir}번 더 할 힘 남기기', { PART_LABEL: PART_LABEL[e.part], rxText: rxText(shown), rir: shown.rir }).replace(/\d번 더 할 힘 남기기/, (x) => x.replace(/ /g, '\u00a0'))}</Text>}
              </View>
              {metaTight || kb ? null : (
                <PressableScale onPress={() => setPicker('swap')} hitSlop={10} accessibilityLabel={tx('종목 교체')} style={s.swapBtn}>
                  <Text style={s.swapLink}>종목 교체</Text>
                </PressableScale>
              )}
            </Animated.View>
          ) : null}
          {!kb && metaTight ? (
            <Animated.View style={[s.swapTop, metaAnim]} pointerEvents={up ? 'none' : 'box-none'}>
              <PressableScale onPress={() => setPicker('swap')} hitSlop={10} accessibilityLabel={tx('종목 교체')} style={[s.swapBtn, s.swapBtnOnVideo]}>
                <Text style={s.swapLink}>종목 교체</Text>
              </PressableScale>
            </Animated.View>
          ) : null}
        </Animated.View>
        <Animated.View style={[s.compact, words && s.compactWords, compactAnim]} pointerEvents={up ? 'auto' : 'none'}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.compactName} numberOfLines={2}>{e?.n ?? ''}</Text>
            <Text style={s.compactSub} numberOfLines={1}>{e && shown ? `${PART_LABEL[e.part]} · ${rxText(shown)}` : ''}</Text>
          </View>
          <PressableScale onPress={() => { if (kb && words) closePad(); settle(0); }} hitSlop={10} accessibilityLabel={words ? tx('자세 다시 펼치기') : pending ? tx('사진 다시 펼치기') : tx('영상 다시 펼치기')} style={s.compactBtn}>
            <Text style={s.compactBtnTxt}>{words ? '자세 보기' : pending ? '사진 보기' : '영상 보기'}</Text>
          </PressableScale>
        </Animated.View>
      </Animated.View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[s.filmScroll, sel && s.gone]}
        contentContainerStyle={s.filmContent}
      >
        {session.data.map((ex, i) => {
          const info = exById(ex.id);
          const done = ex.sets.every((t) => t.done);
          const active = i === session.exIdx;
          return (
            <PressableScale haptic="select"
              key={`${ex.id}-${i}`}
              style={[s.filmCell, active && s.filmCellActive, done && !active && s.filmCellDone]}
              onPress={() => goToEx(i)}
              onLongPress={() => askMove(i)}
              delayLongPress={350}
              accessibilityRole="button"
              accessibilityLabel={tx('{v}번 {v2}{v3}', { v: i + 1, v2: info?.n ?? '', v3: done ? ', 완료' : '' })}
              accessibilityState={{ selected: active }}
            >
              <Text style={[s.filmNum, active && s.filmNumActive]}>{i + 1}</Text>
              <Text style={[s.filmName, active && s.filmNameActive]} numberOfLines={2}>
                {info?.n ?? ''}
              </Text>
              {done && <Ionicons name="checkmark" size={13} color={colors.mid} style={{ marginTop: 4 }} />}
            </PressableScale>
          );
        })}
        <PressableScale style={[s.filmCell, s.filmAdd]} onPress={() => {
          if (session.data.length >= LOG_MAX_EX) {
            showAlert('종목 추가', tx('한 번 운동에 종목은 {v}개까지 넣을 수 있어요.', { v: LOG_MAX_EX }));
            return;
          }
          setPicker('add');
        }} accessibilityRole="button" accessibilityLabel={tx('종목 추가')}>
          <Text style={s.filmAddTxt}>＋</Text>
          <Text style={s.filmAddLabel}>종목 추가</Text>
        </PressableScale>
      </ScrollView>

      <View style={[s.sheet, kb && s.sheetKb, { paddingBottom: Math.max(insets.bottom, 12) + (kb ? 0 : 4) }]}>
        {/* 끄는 자리 — 손잡이 + 휴식 칸. 세로로 끌면 시트가 따라오고, 손잡이는 눌러도 오르내린다 */}
        <View {...sheetPan.panHandlers} style={[s.dragZone, kb && s.gone]}>
          <PressableScale haptic={false} scaleTo={1} style={s.grabZone} onPress={() => settle(up ? 0 : 1)}
            accessibilityLabel={up ? tx('세트 칸 내리기, 영상 펼치기') : tx('세트 칸 올리기, 영상 접기')}>
            <Animated.View style={[s.grab, grabAnim]} />
          </PressableScale>

        {/* 휴식 슬롯은 항상 같은 높이로 자리를 잡는다 — 마운트/언마운트되면 방금 누른 ✓ 가 손가락 아래서 밀린다 */}
        <RestBox completedSets={completedSets} setCount={cur.sets.length} nextNo={nxt ? nxt.si + 1 : 0} exId={cur.id} baseRest={baseRest} myRest={myRest} today={todayRest !== undefined}
          nextLabel={nextLabel} onNudge={nudgeRest} onSkip={stopRest} onReset={resetRest} />
        </View>

        {/* 숫자판이 떠 있을 땐 큰 휴식 칸 대신 한 줄 — 목록 밖에 고정이라 입력하는 동안에도 남은 휴식이 늘 보인다 */}
        {kb ? <PadRestBar completedSets={completedSets} setCount={cur.sets.length} nextLabel={nextLabel} onNudge={nudgeRest} onSkip={stopRest} /> : null}

        <ScrollView
          ref={setsRef}
          style={s.setsScroll}
          contentContainerStyle={s.setsContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {canHist && !kb ? (
            // 지난 기록이 2일 이상이면 이 줄을 눌러 최근 기록(막대 + 날짜별 한 줄)을 아래에 펼친다(12/21).
            // 줄 높이는 예전과 같고(38), 누르는 자리는 아래 여백까지(hitSlop) 44pt 를 넘긴다
            <PressableScale haptic="select" scaleTo={PRESS_SCALE.card} style={s.lastRow} hitSlop={{ top: 4, bottom: 8 }}
              onPress={toggleHist} accessibilityRole="button" accessibilityState={{ expanded: histShown }}
              accessibilityHint={histShown ? tx('지난 기록 접기') : tx('지난 기록 보기')}>
              {lastLine}
              <Ionicons name={histShown ? 'chevron-up' : 'chevron-down'} size={16} color={colors.mid} />
            </PressableScale>
          ) : (
            <View style={s.lastRow}>{lastLine}</View>
          )}
          {histShown && !kb ? <ExHistoryPanel days={history} /> : null}
          {/* 무게를 한 단계 올려 둔 날(1/3) — 왜 다른 숫자가 들어가 있는지와 되돌리는 길. 키패드가 떠 있을 땐 자리가 없어 숨긴다 */}
          {sug && showUp && !kb ? (
            <View style={s.sugBox}>
              <Text style={s.sugTxt}>
                {tx('지난번 {w}kg × {r}회를 모두 채워서 {next}kg으로 올려 뒀어요', { w: sug.from, r: sug.reps, next: sug.to })}
              </Text>
              <PressableScale haptic="select" style={s.sugBtn} onPress={() => hideSuggest(cur.id)}
                accessibilityRole="button" accessibilityLabel={tx('무게를 지난번 {w}kg으로 되돌리기', { w: sug.from })}>
                <Text noTr style={s.sugBtnTxt}>{tx('{w}kg 그대로', { w: sug.from })}</Text>
              </PressableScale>
            </View>
          ) : null}
          {/* '세트 기록 · 완료 칸을 길게 눌러 삭제' 안내 줄은 뺐다(12/25 빼기 점검) — 칸 이름 줄이 같은 일을 하고,
              지우기는 목록 아래 '− 마지막 세트 삭제'로 보인다(에뮬레이터에서 확인). 길게 누르기는 그대로 된다 */}
          {/* 칸 이름 — 어디에 무엇을 넣는지 보이게(12/23). 숫자를 안 넣고 '완료'만 눌러도 된다 */}
          <View style={s.colHead}>
            <Text style={[s.colTxt, s.colNum]}> </Text>
            {showW ? <><Text style={[s.colTxt, s.colFlex]}>무게(kg)</Text><Text style={s.setX}> </Text></> : null}
            <Text style={[s.colTxt, s.colFlex]}>{timed ? (oneSide ? '한쪽 시간(초)' : '시간(초)') : oneSide ? '한쪽 횟수' : '횟수'}</Text>
            <Text style={[s.colTxt, s.colCk]}>완료</Text>
          </View>
          {cur.sets.map((st, si) => {
            // 빈 칸에 흐리게 보이는 값(지난 기록 · 오늘 앞 세트) — ✓ 만 누르면 그 값으로 완료(setHint)
            const wHint = st.done ? { v: '', today: false } : setHint(cur.sets, refs, si, 'w');
            const rHint = st.done ? { v: '', today: false } : setHint(cur.sets, refs, si, 'r', planR);
            const onW = !!padCell && padCell.si === si && padCell.f === 'w';
            const onR = !!padCell && padCell.si === si && padCell.f === 'r';
            // 지금 할 세트(아직 안 한 첫 줄) 하나만 빨강 — 끝낸 줄은 흰 체크
            const now = si === cur.sets.findIndex((x) => !x.done);
            const isLastRow = si === cur.sets.length - 1;
            // 계획에서 깔아 둔 횟수 — 숫자 옆에 '계획'이라고 붙인다(내가 한 숫자가 아니다)
            const rPlan = !st.r && !!rHint.plan;
            const prHere = livePr && livePr.ex === cur.id && livePr.si === si && st.done ? livePr : null;
            return (
              <View key={si} onLayout={(ev) => { rowY.current[si] = ev.nativeEvent.layout.y; }}>
              <View style={[s.setRow, now && s.setRowNow]}>
                <Text style={[s.setNum, st.done && s.setNumDone, now && s.setNumNow]} maxFontSizeMultiplier={1.3}>{si + 1}</Text>
                {showW ? (
                  <>
                  <PressableScale haptic="select" scaleTo={1} dimDisabled={false}
                    style={[s.setInput, st.done && s.setInputDone, onW && s.setInputOn]}
                    onPress={() => openCell(si, 'w')}
                    accessibilityRole="button" accessibilityLabel={tx('{v}세트 무게', { v: si + 1 })}
                    accessibilityValue={{ text: st.w || wHint.v }} accessibilityState={{ selected: onW }}>
                    <Text noTr style={[s.setVal, st.done && s.setValDone, !st.w && (wHint.today ? s.setValToday : s.setValHint)]}
                      numberOfLines={1} maxFontSizeMultiplier={1.3}>{st.w || wHint.v || 'kg'}</Text>
                  </PressableScale>
                  <Text style={s.setX}>×</Text>
                  </>
                ) : null}
                <PressableScale haptic="select" scaleTo={1} dimDisabled={false}
                  style={[s.setInput, st.done && s.setInputDone, onR && s.setInputOn]}
                  onPress={() => openCell(si, 'r')}
                  accessibilityRole="button" accessibilityLabel={timed ? tx('{v}세트 시간(초)', { v: si + 1 }) : tx('{v}세트 횟수', { v: si + 1 })}
                  accessibilityValue={{ text: st.r || rHint.v }} accessibilityState={{ selected: onR }}>
                  <Text noTr style={[s.setVal, st.done && s.setValDone, !st.r && (rHint.today ? s.setValToday : s.setValHint)]}
                    numberOfLines={1} maxFontSizeMultiplier={1.3}>{st.r || rHint.v || (timed ? tx('초') : tx('회'))}{rPlan ? <Text noTr style={s.setPlan}>{' '}{tx('계획')}</Text> : null}</Text>
                </PressableScale>
                <SetCheck done={st.done} now={now} label={tx('{v}세트 완료', { v: si + 1 })} onPress={() => handleToggle(si)} onLongPress={() => handleRemove(si)} />
              </View>
              {/* 개인 기록 — 숫자 비교만(폭죽 · 빨강 없음), 4초 뒤 사라진다 */}
              {prHere ? (
                <Text style={s.prLine} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3}>
                  {tx('최고 기록 · {a} → {b}', { a: fmtSetDetail(prHere.prev, timed), b: fmtSetDetail(prHere.now, timed) })}
                </Text>
              ) : null}
              </View>
            );
          })}
          {/* 세트 추가 · 지우기 — 지우기는 길게 누르기에만 있어 찾기 어려웠다(12/21). 맨 아래 세트를 지우고,
              값이 있거나 완료한 세트면 길게 누르기와 같은 확인 창을 거친다(handleRemove). 세트가 하나뿐이면 안 보인다 */}
          {/* 숫자판이 떠 있을 땐 숨긴다 — 세트 줄에 자리를 준다 */}
          <View style={[s.setTools, kb && s.gone]}>
            <PressableScale style={s.addSet} onPress={onAddSet} accessibilityRole="button">
              <Text style={s.addSetTxt}>+ 세트 추가</Text>
            </PressableScale>
            {bwOnly && !showW ? (
              <PressableScale style={s.addSet} onPress={() => setPlusW((m) => ({ ...m, [cur.id]: true }))} accessibilityRole="button">
                <Text style={s.addSetTxt}>+ 중량 추가</Text>
              </PressableScale>
            ) : null}
            {cur.sets.length > 1 ? (
              <PressableScale style={s.delSet} onPress={() => handleRemove(cur.sets.length - 1)}
                accessibilityRole="button" accessibilityLabel={tx('마지막 세트 삭제')}>
                <Text style={s.addSetTxt}>− 세트 빼기</Text>
              </PressableScale>
            ) : null}
          </View>
          {/* 1/2 회원 의견 "세트 수를 직접 정하고 싶다" — 오늘 바꾼 수를 다음에도 쓸지 그 자리에서 묻는다 */}
          {keepSets && !kb ? (
            <View style={s.keepSets}>
              <Text style={s.keepTxt} accessibilityLiveRegion="polite">{keepSets === 'ask' ? tx('루틴에는 {n}세트로 되어 있어요', { n: rx!.sets }) : tx('다음부터 {n}세트로 시작해요', { n: rx!.sets })}</Text>
              <PressableScale hitSlop={10} accessibilityRole="button" onPress={() => putSets(keepSets === 'ask' ? cur.sets.length : setsMine[cur.id])}>
                <Text style={keepSets === 'ask' ? s.keepGo : s.keepUndo}>{keepSets === 'ask' ? tx('다음에도 {n}세트로', { n: cur.sets.length }) : tx('되돌리기')}</Text>
              </PressableScale>
            </View>
          ) : null}
        </ScrollView>

        {/* 고른 칸의 값 맞추기(12/23) — 이전/다음 줄 자리에 뜬다. 기본은 굴림자(영상 · 휴식 칸 그대로), [숫자로 입력]을 누르면 숫자판 */}
        {padCell && cur.sets[padCell.si] ? (
          padCell.keys ? (
            <SetPad field={padCell.f} steps={padSteps(padCell.f, timed, stepFor(e?.eq))}
              setDone={cur.sets[padCell.si].done} act={padAct({ phase, setDone: cur.sets[padCell.si].done, mine: nxt?.si === padCell.si })} no={padCell.si + 1}
              lastCell={!nextCell(padCell.si, padCell.f, cur.sets.length, showW)}
              nextFirst={padCell.f === 'w' && repsOpen(cur.sets, refs, padCell.si, planR)}
              onKey={padKey} onStep={padStepBy} onNext={padNext} onDone={padDone} onClose={closePad} />
          ) : (
            <SetWheel cellKey={`${cur.id}:${padCell.si}:${padCell.f}`}
              label={padCell.f === 'w' ? tx('{v}세트 무게', { v: padCell.si + 1 }) : timed ? tx('{v}세트 시간(초)', { v: padCell.si + 1 }) : tx('{v}세트 횟수', { v: padCell.si + 1 })}
              unit={padCell.f === 'w' ? 'kg' : timed ? tx('초') : tx('회')}
              value={toNum(cur.sets[padCell.si][padCell.f] || hintOf(padCell.si, padCell.f))}
              spec={wheelSpec(padCell.f, timed, e?.eq)}
              setDone={cur.sets[padCell.si].done} act={padAct({ phase, setDone: cur.sets[padCell.si].done, mine: nxt?.si === padCell.si })} no={padCell.si + 1}
              lastCell={!nextCell(padCell.si, padCell.f, cur.sets.length, showW)}
              nextFirst={padCell.f === 'w' && repsOpen(cur.sets, refs, padCell.si, planR)}
              onChange={wheelSet} onKeys={showKeys} onNext={padNext} onDone={padDone} onClose={closePad}
              onRemove={cur.sets.length > 1 ? () => handleRemove(padCell.si, closePad) : undefined} />
          )
        ) : null}

        {/* 아래 줄(12/24) — 가운데 큰 자리는 세트마다 누르는 '세트 완료'. 이전 · 다음 종목은 양옆 작은 화살표(종목 탭으로도 옮긴다).
            세트를 다 끝내면 큰 버튼이 '다음 종목'(마지막 종목이면 '운동 완료')으로 바뀐다 */}
        {step.kind === 'next' && !sel ? <ThenLine ex={cur.id} sets={cur.sets} timed={timed} tight={metaTight} /> : null}
        <View style={[s.navRow, sel && s.gone]}>
          <PressableScale
            style={s.navArrow}
            disabled={session.exIdx === 0}
            onPress={() => moveEx(-1)}
            accessibilityRole="button"
            accessibilityLabel={tx('이전 종목')}
            accessibilityState={{ disabled: session.exIdx === 0 }}
          >
            <Ionicons name="chevron-back" size={22} color={colors.mid} />
          </PressableScale>
          {step.kind !== 'next' ? (
            <MainSetBtn
              // 윗줄(할 일)은 늘 '세트 완료' — 번호를 윗줄에 두면 누른 직후 '2세트 완료'가 '2세트를 끝냈다'로 읽힌다. 몇 세트 · 무엇이 기록되는지는 아랫줄
              title={step.kind === 'done' ? tx('세트 완료') : tx('{v}세트 기록하기', { v: step.si + 1 })}
              sub={step.kind === 'done' && nxt ? [tx('{n}세트', { n: step.si + 1 }), setLine(nxt.w, nxt.r, unit)].filter(Boolean).join(' · ') : ''}
              no={step.si + 1}
              line={nxt ? setLine(nxt.w, nxt.r, unit) : ''}
              check={step.kind === 'done'}
              onPress={mainPress}
              onStart={startSet}
            />
          ) : isLast ? (
            // 위 '끝내기'와 같은 길(askFinish)
            <PressableScale style={[s.navBtn, s.navSolid]} onPress={askFinish} disabled={saving}
              accessibilityRole="button" accessibilityLabel={tx('운동 완료')}>
              {saving ? (
                <ActivityIndicator color={colors.onRed} />
              ) : (
                <Text style={s.navSolidTxt}>운동 완료</Text>
              )}
            </PressableScale>
          ) : (
            <PressableScale style={[s.navBtn, s.navMain, s.navSolid]} onPress={() => moveEx(1)} accessibilityRole="button" accessibilityLabel={tx('다음 종목')}>
              <View style={s.navLine}>
                <Text style={s.navSolidTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>다음 종목</Text>
                <Ionicons name="arrow-forward" size={18} color={colors.onRed} />
              </View>
              {nextEx ? <Text style={[s.navSub, s.navSubOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{nextEx.n}</Text> : null}
            </PressableScale>
          )}
          {step.kind !== 'next' && !isLast ? (
            <PressableScale style={s.navArrow} onPress={() => moveEx(1)} accessibilityRole="button" accessibilityLabel={tx('다음 종목')}>
              <Ionicons name="chevron-forward" size={22} color={colors.mid} />
            </PressableScale>
          ) : null}
        </View>
      </View>
      </KeyboardAvoidingView>

      {picker && (
        <ExercisePicker
          mode={picker}
          currentId={cur.id}
          usedKey={usedKey}
          place={profile?.env ?? 'gym'}
          onClose={() => setPicker(null)}
          // 유산소는 세트가 없어 이 화면에 끼우지 않고 유산소 화면을 위에 연다. 하던 운동은 아래에 그대로 있다
          // 기구가 없어서 바꾸는 사람 — 이번 운동만 바꾸면 다음 주에 또 나온다(1/2 회원 의견)
          onNoGear={picker === 'swap' && canSayNoGear(cur.id) ? () => askNoGear(cur.id, (r) => {
            const now = useAppStore.getState();
            const used = now.session?.data.map((x) => x.id) ?? [];
            const to = r.swaps.find((x) => x.from === cur.id && x.to && !used.includes(x.to))?.to
              ?? substitute(cur.id, fitCtx(now.profile), now.session?.fit?.pain ?? [], used.filter((x) => x !== cur.id));
            if (to && now.session?.data[now.session.exIdx]?.id === cur.id) swapExercise(to);
            setPicker(null);
          }) : undefined}
          onCardio={picker === 'add' ? (id) => { setPicker(null); router.push(`/routine/cardio/${id}` as never); } : undefined}
          onPick={(id) => {
            if (picker === 'swap') swapExercise(id);
            else appendExercise(id);
            setPicker(null);
          }}
        />
      )}
      {tune ? <TodaySheet onClose={() => setTune(false)} /> : null}
    </Animated.View>
  );
});

/**
 * 운동 화면 — 휴식 시계(남은 초)는 여기서만 돈다. 1초마다 다시 그려지는 건 이 껍데기와 RestCtx 를 읽는 두 곳뿐이고,
 * 본문(SessionBody)은 memo 라 따라 그려지지 않는다. 시계 · 마지막 3초 톡 · 끝나는 순간 진동은 예전 코드 그대로 옮겼다
 */
export default function SessionPlayer() {
  const restEndsAt = useAppStore((s) => s.session?.restEndsAt ?? null);
  const rest = useCountdown(restEndsAt);
  const wasResting = useRef(false);
  // 원형 휴식 타이머의 전체 길이 — 휴식이 시작될 때(+15초로 늘리면 그만큼) 잡는다
  const restTotal = useRef(0);
  if (rest > 0 && (!wasResting.current || rest > restTotal.current)) restTotal.current = rest;

  // 휴식이 끝나는 순간 알린다
  useEffect(() => {
    if (rest > 0) {
      wasResting.current = true;
      if (rest <= 3) haptic.select(); // 마지막 3초
      return;
    }
    if (wasResting.current) {
      wasResting.current = false;
      buzz();
    }
  }, [rest]);

  const total = restTotal.current;
  // 쉬는 중 · 세트 차례 · 하는 중(12/26, utils/setPhase.ts)
  const docked = useSessionDocked();
  const on = useAppStore((s) => {
    const ex = s.session?.data[s.session.exIdx];
    return ex ? onAt(s.session?.setOn, ex.id, ex.sets.findIndex((x) => !x.done)) : null;
  });
  const { phase, since, rested } = setPhase({ restEndsAt, on, now: Date.now() });
  const pressed = on !== null;
  const value = useMemo(() => ({ rest, total, phase: rest > 0 ? 'rest' as const : phase, since, rested, pressed }), [rest, total, phase, since, rested, pressed]);
  return (
    <RestCtx.Provider value={value}>
      <PhaseCtx.Provider value={value.phase}><SessionBody /></PhaseCtx.Provider>
      {docked ? <SessionMini rest={rest} total={total} phase={value.phase} since={since} rested={rested} /> : null}
    </RestCtx.Provider>
  );
}

// ─── 종목 선택 시트 ─────────────────────────────────────────────────────────
export function ExercisePicker({
  mode, currentId, usedKey, place, onClose, onPick, sub, part: first, onCardio, cardioUsed = '', onNoGear,
}: {
  mode: 'swap' | 'add';
  currentId: string;
  /** 세션에 있는 종목 id 를 ','로 이은 문자열 — 배열을 넘기면 매 렌더 새 참조라 메모가 무효다 */
  usedKey: string;
  place: 'gym' | 'home';
  onClose: () => void;
  onPick: (id: string) => void;
  /** 머리 아래 한 줄(없으면 운동 화면 문구) — 루틴 탭은 '이 요일에 추가됩니다' */
  sub?: string;
  /** 이 부위를 골라 둔 채로 연다(내 몸의 '가슴 종목 넣기') */
  part?: Part;
  /** 유산소도 고를 수 있게(2027-01-01 대표: "종목 추가에는 안 보이나 봐") — 주면 '유산소' 칸이 생긴다. 교체에는 없다 */
  onCardio?: (id: string) => void;
  /** 이미 들어 있는 유산소 id 를 ','로 */
  cardioUsed?: string;
  /** '이 기구가 없어요' — 교체에서 지금 종목의 기구를 뺀다 */
  onNoGear?: () => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const profile = useAppStore((st) => st.profile);
  // 아픈 곳 — 운동 중에 고른 것이 먼저, 없으면 켜 둔 것
  const pain = useAppStore((st) => st.session?.fit?.pain ?? st.care.pain);
  const cur = exById(currentId);
  const all = useExerciseList();
  // 부위 칸 — 교체는 지금 부위로 시작하고, 다른 부위(다른 계열)로 바로 넘어갈 수 있다(12/18 선웅 님 노션). 추가는 전체로 시작
  const [part, setPart] = useState<Part | 'all' | 'cardio'>(first ?? (mode === 'swap' && cur ? cur.part : 'all'));
  // 지금 부위(교체) · 골라 온 부위(내 몸에서)는 '전체' 바로 뒤에 — 골라져 있는 칸이 화면 밖에 있지 않게
  const lead = cur?.part ?? first;
  const [q, setQ] = useState('');

  // 고른 부위에 없으면 전체 → 집에서 하는 사람이면 헬스장 종목까지 → 그래도 없으면 가까운 종목. 어디서 찾았는지 한 줄로 말한다.
  // 교체는 지금 부위로 시작해서, '스쿼트'를 치면 가슴 안에서만 찾고 이유 없이 '없습니다'가 나왔다(12/24)
  const media = useMediaItems();
  const { list, note, none } = useMemo(() => {
    const used = new Set(usedKey.split(',').filter(Boolean));
    // 이미 세션에 들어있는 종목은 제외 — 중복되면 기록이 뭉개진다
    const free = all.filter((x) => (mode === 'swap' ? x.id !== currentId : true) && !used.has(x.id));
    const mine = free.filter((x) => x.pl.includes(place));
    const here = part === 'all' || part === 'cardio' ? mine : ofPart(mine, part);
    if (q.trim()) {
      const found = exSearch(q, [here, mine, free]);
      const n = found.list.length;
      const run = tx('유산소는 운동 탭의 루틴에 따로 있어요.');
      // 이미 들어 있어서 뺀 종목을 찾는 중이면 그렇다고 — '없습니다'는 앱에 없는 종목처럼 읽혔고, 이름을 그대로 쳤는데 다른 종목만 나오기도 했다
      const gone = [currentId, ...used].flatMap((id) => exById(id) ?? []);
      const had = gone.find((x) => exSame(q, x)) ?? (!n || found.near ? exFind(q, gone)[0] : undefined);
      const already = had ? tx('{n} · 이미 이 목록에 있어요', { n: had.n }) : '';
      // 찾은 것 아래에 비슷한 운동(1/2) — 내 장소의 종목에서, 아픈 곳에 힘이 실리거나 내 기구로 못 하는 것은 맨 뒤.
      // 이미 들어 있어서 결과에서 빠진 종목이면 그 종목과 비슷한 것으로
      const near = (hits: Exercise[]): (Exercise | null | 'like')[] => {
        const ref = had ?? hits[0];
        const like = ref && !cardioOnly(q) ? byMedia(media, pickOrder(exLike(q, hits, mine, undefined, ref), ref.id, fitCtx(profile), pain)) : [];
        return like.length ? ['like', ...like] : [];
      };
      if (!n || found.near) {
        if (had) { const like = near([]); return { list: like, note: like.length ? already : '', none: already }; }
        if (cardioOnly(q) || (!n && cardioFor(q))) return { list: [], note: '', none: run };
      }
      return {
        list: [...found.list, ...(n ? near(found.list) : [])] as (Exercise | null | 'like')[],
        note: !n ? '' : already || (cardioOnly(q) ? run : found.near ? tx('같은 이름은 없어서 가까운 종목을 찾았어요')
          : found.at === 2 ? tx('집에서 하는 종목에는 없어서 전체에서 찾았어요')
          : found.at === 1 && part !== 'all' && part !== 'cardio' ? tx('{part}에는 없어서 전체에서 찾았어요', { part: PART_LABEL[part] }) : ''),
        none: '',
      };
    }
    // 바꿀 만한 것부터(12/25) — 같은 움직임이 위, 아픈 곳에 힘이 실리거나 내 기구로 못 하는 것은 맨 뒤.
    // 그 안에서 영상 있는 종목이 먼저, 글로 안내하는 종목은 머리말(null) 아래에(12/26)
    const l = byMedia(media, pickOrder(here, mode === 'swap' && part === cur?.part ? currentId : null, fitCtx(profile), pain));
    const cut = l.findIndex((x) => mediaRank(media, x.id) === 2);
    return { list: (cut > 0 ? [...l.slice(0, cut), null, ...l.slice(cut)] : l) as (Exercise | null | 'like')[], note: '', none: '' };
  }, [place, part, q, usedKey, mode, currentId, cur?.part, profile, pain, all, media]);
  // 유산소 — 칸을 골랐거나 '러닝머신' · '천국의 계단'처럼 유산소를 찾는 말이면. 아픈 곳이 있는 동안은 뛰거나 오르지 않는 것만
  const vals = useAppStore((st) => st.cardioVals);
  const cardio = useMemo(() => {
    if (!onCardio) return [];
    const said = q.trim();
    if (said ? !(cardioOnly(said) || part === 'cardio' || (none && cardioFor(said))) : part !== 'cardio') return [];
    const ok = cardioChoices(pain);
    const hit = said ? findCardio(ok, said, cardioFor(said)) : ok;
    const used = cardioUsed.split(',');
    return hit.map((c) => ({ c, used: used.includes(c.id), steps: vals[c.id] ? withText(c.machine, vals[c.id].steps) : c.steps }));
  }, [onCardio, q, part, pain, vals, cardioUsed, none]);
  const onlyCardio = part === 'cardio' || (cardio.length > 0 && !!none);

  return (
    <View style={[p.root, { paddingTop: insets.top + 16 }]}>
      <View style={p.head}>
        <View style={{ flex: 1 }}>
          <Text style={p.title}>{mode === 'swap' ? '종목 교체' : '종목 추가'}</Text>
          <Text style={p.sub}>
            {sub ?? (mode === 'swap' && cur ? tx('{n} → 다른 종목으로', { n: cur.n }) : '세션 맨 뒤에 추가됩니다')}
          </Text>
        </View>
        <PressableScale style={p.close} onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={tx('닫기')}>
          <Ionicons name="close" size={18} color={colors.mid} />
        </PressableScale>
      </View>

      {onNoGear ? (
        <PressableScale style={p.noGear} onPress={onNoGear} accessibilityRole="button">
          <Text style={p.noGearTxt}>이 기구가 없어요</Text>
          <Text style={p.noGearSub}>앞으로 루틴에서도 빼기 ›</Text>
        </PressableScale>
      ) : null}

      <TextInput
        style={p.search}
        placeholder={tx('종목 검색')}
        placeholderTextColor={colors.muted}
        value={q}
        onChangeText={setQ}
        autoCorrect={false}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={p.filterScroll} contentContainerStyle={p.filterRow} keyboardShouldPersistTaps="handled">
        {(['all', ...(onCardio ? ['cardio'] : []), ...(lead ? [lead] : []), ...partChips(all).filter((x) => x !== lead)] as (Part | 'all' | 'cardio')[]).map((k) => {
          const on = part === k;
          const label = k === 'all' ? tx('전체') : k === 'cardio' ? tx('유산소') : k === cur?.part && mode === 'swap' ? tx('{PART_LABEL} (지금)', { PART_LABEL: PART_LABEL[k] }) : PART_LABEL[k];
          return (
            <PressableScale key={k} haptic="select" style={[p.chip, on && p.chipOn]} onPress={() => setPart(k)}
              accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[p.chipTxt, on && p.chipTxtOn]}>{label}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      <FlatList
        data={onlyCardio ? [] : list}
        keyExtractor={(x) => (x === 'like' ? x : x?.id ?? 'head')}
        contentContainerStyle={p.listInner}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={cardio.length || note ? (
          <View>
            {cardio.map(({ c, used, steps }, i) => (
              <CardioRow key={c.id} c={c} steps={steps} line={i > 0} onPress={used ? undefined : () => onCardio?.(c.id)}
                right={<Text style={[p.pick, used && p.had]}>{used ? '들어 있음' : '선택'}</Text>} />
            ))}
            {cardio.length ? <Text style={p.wide}>{sub ? '시간 · 경사 · 속도는 고른 뒤에 바꿀 수 있어요.' : '고르면 유산소 화면이 열려요. 하던 운동은 그대로 있어요.'}</Text> : null}
            {note && !onlyCardio ? <Text style={p.wide}>{note}</Text> : null}
          </View>
        ) : undefined}
        ListEmptyComponent={cardio.length ? undefined : <Text style={p.empty}>{none || '조건에 맞는 종목이 없습니다.'}</Text>}
        renderItem={({ item }) => (item && item !== 'like'
          ? <PickerRow ex={item} hurt={jointWords(hurtsWhere(item.id, pain))} onPick={() => onPick(item.id)} />
          : <Text style={p.group} accessibilityRole="header">{item === 'like' ? '비슷한 운동' : '글로 안내하는 종목'}</Text>)}
      />
    </View>
  );
}

function PickerRow({ ex, hurt, onPick }: { ex: Exercise; hurt: string; onPick: () => void }) {
  useThemeMode();
  return (
    <PressableScale style={p.row} scaleTo={PRESS_SCALE.card} onPress={onPick}>
      <ExerciseMedia exId={ex.id} rounded={10} style={p.thumb} dim={0.3} prefetch />
      <View style={{ flex: 1 }}>
        <Text style={p.name}>{ex.n}</Text>
        <Text style={p.meta}>{PART_LABEL[ex.part]} · {ex.g} · {repsText(ex.r)}{isOneSide(ex.id) ? [' · ', '한쪽씩'] : null}</Text>
        {hurt ? <Text style={p.hurt}>{tx('{j}에 힘이 실려요', { j: hurt })}</Text> : null}
      </View>
      <Text style={p.pick}>선택</Text>
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  root: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, zIndex: 40, flexDirection: 'column',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 8,
  },
  closeBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center',
  },
  closeTxt: { fontSize: 16, color: colors.mid },
  headerCenter: { alignItems: 'center', flex: 1 },
  headerDay: { fontSize: 13, fontWeight: '700', color: colors.ink },
  headerProgress: { fontSize: 11, color: colors.muted, marginTop: 2, fontVariant: ['tabular-nums'] },
  headerTune: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, maxWidth: '100%', paddingHorizontal: 6 },
  headerTuneTxt: { fontSize: 11.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  finishBtn: {
    minWidth: 56, height: 44, borderRadius: 22, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2,
    alignItems: 'center', justifyContent: 'center',
  },
  finishTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },

  mediaArea: {
    flexShrink: 0, overflow: 'hidden',
    ...Platform.select({ web: { touchAction: 'none', userSelect: 'none' } as object, default: {} }),
  },
  mediaVid: { position: 'absolute', top: 0, overflow: 'hidden' },
  mediaMeta: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 10,
    paddingHorizontal: 14, paddingTop: 28, paddingBottom: 12, borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
    backgroundColor: colors.mediaDim,
  },
  exName: { fontSize: 19, fontWeight: '800', color: colors.onMedia, letterSpacing: -0.3 },
  exPart: { fontSize: 12, color: colors.onMediaSub, marginTop: 3 },
  exPending: { fontSize: 12, marginBottom: 3 },
  exAlias: { fontSize: 12, fontWeight: '700', color: colors.onMedia, marginBottom: 3 },
  // 영상도 사진도 없는 종목 — 자세 글(위) + 이름 · 처방(아래, 영상 위에 겹치던 것과 같은 자리)
  guide: { position: 'absolute', left: 14, right: 14, top: 14 },
  guideNote: { color: colors.muted, fontSize: 12 },
  // 세로로 넘치면 옆 칸으로 넘겨 가린다 — 들어가는 글만 통째로 보인다
  guideTips: { marginTop: 10, flexDirection: 'column', flexWrap: 'wrap', overflow: 'hidden' },
  guideTip: { width: '100%', flexDirection: 'row', gap: 8, paddingBottom: 8 },
  guideTxt: { flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 20, color: colors.ink },
  mediaMetaWords: { paddingTop: 12 },
  // 테두리는 약하게(12/25) — 영상 위에서 세트 버튼만큼 세 보였다. 글자는 그대로
  swapBtn: { borderWidth: 1, borderColor: colors.mediaBadgeLine, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  swapTop: { position: 'absolute', top: 10, right: 10 },
  swapBtnOnVideo: { backgroundColor: colors.mediaDim },
  kbName: { fontSize: 13, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  // 지난 기록 줄 — 기록이 2일 이상이면 오른쪽에 펼침 화살표가 붙고, 누르면 바로 아래에 ExHistoryPanel 이 펼쳐진다
  lastRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.panel2, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1, borderColor: colors.line,
  },
  lastTxt: { flex: 1, minWidth: 0, fontSize: 12, color: colors.muted, textAlign: 'center' },
  lastDate: { color: colors.mid },
  lastSets: { color: colors.ink, fontWeight: '700' },
  lastEmpty: { flex: 1, fontSize: 12, color: colors.muted, textAlign: 'center' },
  // 증량 제안 — 글 한 줄(길면 두 줄) + [적용] + 닫기. 빨강은 쓰지 않는다(지금 할 세트 · 큰 버튼에만)
  sugBox: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.panel2, borderRadius: 12, borderWidth: 1, borderColor: colors.line2,
    paddingLeft: 14, paddingRight: 6, paddingVertical: 4,
  },
  sugTxt: { flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 18, color: colors.ink, paddingVertical: 4 },
  sugBtn: {
    minHeight: 44, minWidth: 56, paddingHorizontal: 14, borderRadius: 22,
    borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center',
  },
  sugBtnTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },

  // 가로 스크롤러: ScrollView 기본값이 flexShrink:1 이라 형제에 눌려 잘린다
  filmScroll: { flexGrow: 0, flexShrink: 0 },
  filmContent: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  // 폭은 글자에 맞춘다(80~108) — 80 고정이면 긴 낱말이 가운데서 잘렸다("체스트서포티 / 드 로우", 12/24 독립 검수)
  filmCell: {
    minWidth: 80, maxWidth: 108, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 8,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line,
    alignItems: 'center',
  },
  filmCellActive: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  filmCellDone: { opacity: 0.5 },
  filmNum: { fontSize: 10, fontWeight: '700', color: colors.muted, letterSpacing: 0.5, marginBottom: 4 },
  filmNumActive: { color: colors.ink },
  filmName: { fontSize: 10, color: colors.muted, textAlign: 'center', lineHeight: 13 },
  filmNameActive: { color: colors.ink },
  filmCheck: { fontSize: 11, color: colors.mid, marginTop: 4 },
  filmAdd: { borderStyle: 'dashed', justifyContent: 'center' },
  filmAddTxt: { fontSize: 17, color: colors.muted, marginBottom: 2 },
  filmAddLabel: { fontSize: 10, color: colors.muted },

  sheet: {
    backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.line2,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 16, paddingTop: 8, flex: 1, minHeight: 200,
  },
  // 끄는 자리 — 손잡이 + 휴식 칸(시트 폭 전체). 보이는 막대는 작다
  dragZone: {
    marginTop: -8, marginHorizontal: -16, paddingHorizontal: 16,
    ...Platform.select({ web: { cursor: 'grab', userSelect: 'none', touchAction: 'none' } as object, default: {} }),
  },
  grabZone: { height: 32, alignItems: 'center', justifyContent: 'center' },
  grab: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line2 },
  compact: { position: 'absolute', left: 16 + THUMB + 12, right: 16, top: 8, height: THUMB, flexDirection: 'row', alignItems: 'center', gap: 12 },
  compactWords: { left: 16 },
  compactName: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  compactSub: { fontSize: 12.5, color: colors.mid, marginTop: 2 },
  compactBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line2, justifyContent: 'center' },
  compactBtnTxt: { fontSize: 13, fontWeight: '600', color: colors.ink },
  swapLink: { fontSize: 12, color: colors.onMedia, fontWeight: '700' },

  restBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.panel2, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12, minHeight: 68, gap: 8,
  },
  restBoxOn: { backgroundColor: colors.panel3 },
  // 세트를 하는 중 — '지금' 표시와 같은 흰 테두리(폭은 안쪽으로, 높이 그대로)
  restBoxDoing: { borderWidth: 1.5, borderColor: colors.ink, paddingHorizontal: 10.5 },
  doingRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.red },
  doingLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  readyTxt: { fontSize: 17, fontWeight: '700', color: colors.ink, marginTop: 2 },
  cheer: { flexShrink: 1, alignItems: 'flex-end' },
  cheerSub: { fontSize: 12, color: colors.mid, marginBottom: 2 },
  cheerTxt: { fontSize: 20, fontWeight: '800', color: colors.ink },
  restLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  ringWrap: { width: 52, height: 52 },
  restLabel: { fontSize: 12, color: colors.muted },
  // 1초마다 바뀌는 숫자 — 고정폭 숫자로 폭이 흔들리지 않게(12/21 UX 5-3, 폰트에 tnum 이 있는지는 기기 확인)
  restTime: { fontFamily: FONT.num, fontSize: 30, lineHeight: 32, color: colors.ink, fontVariant: ['tabular-nums'] },
  restHint: { fontSize: 11, color: colors.muted, flexShrink: 1, textAlign: 'right' },
  // 내가 맞춘 휴식 + 되돌리기 — 두 줄을 한 번에 누른다(44pt), 칸 높이(68)를 넘지 않는다
  restMine: { flexShrink: 1, minHeight: 44, justifyContent: 'center', alignItems: 'flex-end', paddingLeft: 8 },
  restBack: { fontSize: 12, fontWeight: '600', color: colors.ink, marginTop: 3, textDecorationLine: 'underline' },
  // 남는 폭을 다 쓰고 오른쪽에 붙는다. 모자라면 버튼이 줄어든다(minWidth 0) — 예전엔 버튼이 못 줄어 칸 밖으로 나갔다
  restBtns: { flexDirection: 'row', gap: 5, flex: 1, minWidth: 0, justifyContent: 'flex-end' },
  skipBtn: {
    borderWidth: 1, borderColor: colors.line2, borderRadius: 22, minHeight: 44,
    paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 1, minWidth: 0,
  },
  skipBtnTight: { paddingHorizontal: 6 },
  skipTxtTight: { fontSize: 12 },
  skipTxt: { fontSize: 13, fontWeight: '600', color: colors.ink },
  // 숫자판 위 휴식 줄 — 쉬든 안 쉬든 같은 높이(40)
  padRest: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, marginBottom: 6, paddingHorizontal: 4 },
  padRestOn: { backgroundColor: colors.panel3, borderRadius: 14, paddingHorizontal: 10 },
  padRestRing: { width: 28, height: 28 },
  padRestTime: { fontFamily: FONT.num, fontSize: 22, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  padRestLabel: { flex: 1, minWidth: 0, fontSize: 12, color: colors.muted },
  padRestBtn: {
    borderWidth: 1, borderColor: colors.line2, borderRadius: 16, height: 32,
    paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center',
  },

  setsScroll: { flex: 1 },
  gone: { display: 'none' },
  sheetKb: { minHeight: 0 },
  setsContainer: { gap: 8, paddingBottom: 12 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingVertical: 2 },
  setRowNow: { backgroundColor: colors.panel2 },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  colTxt: { fontSize: 11, fontWeight: '700', color: colors.muted, textAlign: 'center' },
  colNum: { width: 18, textAlign: 'right' },
  colFlex: { flex: 1 },
  colCk: { width: 56 },
  ckNowTxt: { fontSize: 13, fontWeight: '800', color: colors.ink },
  setNumNow: { color: colors.ink, fontWeight: '700' },
  // 지금 할 세트 = 굵은 테두리 + 체크(끝낸 세트는 꽉 찬 흰색) — 빨강은 큰 버튼에만(검수 3)
  ckNow: { backgroundColor: 'transparent', borderColor: colors.ink, borderWidth: 2 },
  ckTxtNow: { color: colors.ink, fontWeight: '700' },
  setNum: { fontSize: 11, color: colors.muted, width: 18, textAlign: 'right', flexShrink: 0 },
  setNumDone: { color: colors.ink },
  // 무게 · 횟수 칸 — 누르면 숫자판이 뜬다(입력칸이 아니라 버튼, 12/23)
  setInput: {
    flex: 1, minWidth: 0, minHeight: 44, backgroundColor: colors.panel2,
    borderWidth: 1, borderColor: colors.line2,
    borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center',
  },
  // 완료한 세트는 흐리게가 아니라 '확정' 으로 보이게 — 값은 여전히 읽혀야 한다
  setInputDone: { borderColor: colors.line, backgroundColor: colors.panel },
  // 숫자판이 고치고 있는 칸
  setInputOn: { borderColor: colors.ink, borderWidth: 2 },
  // 굴림자 · 숫자판과 같은 숫자 글꼴(12/26) — 적는 곳과 적힌 곳의 숫자 모양이 달랐다
  setVal: { fontFamily: FONT.num, fontSize: 21, lineHeight: 24, color: colors.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
  setValDone: { color: colors.mid },
  setPlan: { fontSize: 10.5, fontWeight: '700', color: colors.muted },
  // 빈 칸의 흐린 값 — 지난 기록은 흐리게, 오늘 앞 세트에서 이어진 값은 조금 진하게
  // 미리 들어가 있는 값(1/3) — ✓ 만 누르면 이대로 기록된다. 안 들어간 것처럼 보이지 않게 한 단계 진하게
  setValHint: { fontFamily: FONT.numSemi, color: colors.muted },
  setValToday: { color: colors.mid, fontWeight: '500' },
  setX: { fontSize: 12, color: colors.muted },
  ck: {
    width: 56, height: 44, borderRadius: 10,
    borderWidth: 1, borderColor: colors.line2,
    backgroundColor: colors.panel3,
    alignItems: 'center', justifyContent: 'center',
  },
  ckDone: { backgroundColor: colors.ink, borderColor: colors.ink },
  ckTxt: { fontSize: 16, color: colors.muted },
  ckDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: colors.muted },
  ckTxtDone: { color: colors.bg, fontWeight: '700' },
  setTools: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  keepSets: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 40, paddingHorizontal: 4 },
  keepTxt: { flexShrink: 1, fontSize: 12.5, color: colors.mid },
  keepGo: { fontSize: 13, fontWeight: '700', color: colors.ink, textDecorationLine: 'underline' },
  keepUndo: { fontSize: 13, color: colors.mid },
  // 작은 회색 글이라 세트를 늘릴 수 있는지 몰랐다(1/2 회원 의견) — 테두리 있는 버튼으로
  addSet: { flex: 1, paddingVertical: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.line2 },
  prLine: { fontSize: 12, fontWeight: '700', color: colors.ink, textAlign: 'right', paddingRight: 64, marginTop: 4 },
  addSetTxt: { fontSize: 13.5, color: colors.ink, fontWeight: '700' },
  // 지우기는 오른쪽 끝에 제 폭만큼만 — '+ 세트 추가'가 줄의 대부분을 그대로 쓴다(예전 자리의 오른쪽 절반을 잘못 누르지 않게)
  delSet: { paddingVertical: 10, paddingHorizontal: 16, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.line2 },

  navRow: { flexDirection: 'row', gap: 10, marginTop: 4, alignItems: 'center' },
  navBtn: { flex: 1, borderRadius: 27, minHeight: 54, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  // 두 줄(할 일 + 기록될 값)이 들어가도 높이는 54 그대로
  navMain: { paddingVertical: 6, paddingHorizontal: 12, gap: 1 },
  navLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navSub: { fontSize: 12, fontWeight: '600', color: colors.mid, fontVariant: ['tabular-nums'] },
  navSubOn: { color: colors.onRed, opacity: 0.86 },
  navArrow: {
    width: 54, height: 54, borderRadius: 27, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  navGhost: { borderWidth: 1, borderColor: colors.line2 },
  navGhostTxt: { color: colors.mid, fontSize: 14, fontWeight: '700' },
  navSolid: { backgroundColor: colors.red },
  navNext: { borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2 },
  navNextTxt: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  navSolidTxt: { color: colors.onRed, fontSize: 16, fontWeight: '700' },
}));

const p = themed(() => StyleSheet.create({
  root: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, zIndex: 60,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12, color: colors.muted, marginTop: 3 },
  close: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center',
  },
  closeTxt: { fontSize: 15, color: colors.mid },
  noGear: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44, marginTop: 10, marginBottom: -4, marginHorizontal: 20 },
  noGearTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  noGearSub: { fontSize: 12.5, color: colors.mid },
  search: {
    marginHorizontal: 20, marginTop: 14,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11,
    fontSize: 14, color: colors.ink,
  },
  filterScroll: { flexGrow: 0, flexShrink: 0, marginTop: 12 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20 },
  chip: {
    backgroundColor: colors.panel2, borderRadius: 20,
    paddingHorizontal: 14, paddingVertical: 8,
    borderWidth: 1, borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 12, fontWeight: '600', color: colors.muted },
  chipTxtOn: { color: colors.bg },
  listInner: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40 },
  wide: { fontSize: 13, color: colors.mid, paddingBottom: 10 },
  group: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 10, marginBottom: 10 },
  empty: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 30 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 14, padding: 10,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  thumb: { width: 48, height: 48 },
  name: { fontSize: 14, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 11, color: colors.muted, marginTop: 2 },
  hurt: { fontSize: 11.5, color: colors.mid, marginTop: 3 },
  pick: { fontSize: 12, color: colors.mid, fontWeight: '700' },
  had: { color: colors.muted },
}));
