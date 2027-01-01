import { useEffect, useRef, useState } from 'react';
import { BackHandler, View, ScrollView, StyleSheet } from 'react-native';
import { Text } from './Text';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../theme';
import { useCountUp, DURATION, EASE, FONT, PressableScale, celebrate, haptic, TYPE } from '../ui';
import { useAppStore } from '../stores/appStore';
import { exForLog, PART_LABEL } from '../data/exercises';
import { fmtVolume, fmtSetDetail, fmtSets, isTimed, weekDates } from '../utils/stats';
import { daysSinceFirst, prsBeaten, weekHitToday } from '../utils/rateMoment';
import { localDate } from '../services/workoutService';
import { useScreenSize } from '../ui/screenSize';
import { t as tx, fmtDate } from '../i18n';
import { useAuthStore } from '../stores/authStore';
import { calcBodyStats } from '../utils/body';
import { proteinLeft } from '../utils/leftAsk';
import { eatenOn } from '../utils/todayEaten';
import { healthHeart, type HealthHeart } from '../services/health';
import { askRating } from '../services/rating';
import { signalNudge } from '../services/subNudge';
import { flushPendingLogs } from '../services/sync';
import { LOG_HOLD, LOG_REFUSED, LOG_STILL } from '../data/sorry';
import { withDeadline } from '../utils/deadline';
import { yearWorkout } from '../utils/year2027';
import { carefulNow } from '../services/nudgeLedger';
import { trained, weekGoalOf } from '../utils/pt';
import { LOGS_KEEP } from '../services/session';
import { CARDIO_DAY_IDX } from '../data/cardio';
import { useCardioRec, useDayCardio } from '../hooks/useCardio';
import { CardioRow } from './CardioRow';
import { canResume } from '../utils/resumeDone';

/** 큰 숫자 칸용 — '35분 12초'는 칸 폭을 넘어 두 줄로 꺾인다. 1분 넘으면 분만 */
const fmtStatTime = (sec: number): string => (sec >= 60 ? tx('{v}분', { v: Math.round(sec / 60) }) : tx('{sec}초', { sec }));

/** 운동 완료 직후 오버레이 — 그날의 결과와 기록 갱신을 보여준다 */
export default function SessionSummary() {
  const summary = useAppStore((st) => st.summary);
  // 완료 화면을 닫을 때 : 기분 좋게 끝낸 날이면 스토어 별점 창(먼저 묻지 않는다, services/rating.ts · 때는 utils/rateMoment.ts)
  const was = useRef(summary);
  // 이 완료 화면에 '서버에 못 올렸어요' 경고가 한 번이라도 떴나. 그 자리에서 다시 올려 성공했어도 그날은 부탁하지 않는다
  const warned = useRef(false);
  useEffect(() => {
    const prev = was.current;
    was.current = summary;
    if (summary) { if (!summary.saved) warned.current = true; return; }
    const hadWarn = warned.current;
    warned.current = false;
    if (!prev?.saved || hadWarn) return;
    const st = useAppStore.getState();
    // '이어서 하기'로 닫았다 — 아직 끝난 운동이 아니다
    if (st.session) return;
    const lifted = st.logs.filter(trained);
    // 이 운동보다 먼저 적은 기록(나눠 담은 조각은 끝난 시각 뒤라 빠진다)
    const t0 = Date.parse(prev.endedAt ?? '');
    const earlier = st.logs.filter((l) => Date.parse(l.createdAt) < t0);
    void askRating({
      workouts: lifted.length,
      saved: prev.saved,
      setsDone: prev.totalSets,
      setsLeft: prev.left ?? null,
      prs: prsBeaten(prev.prIds, new Set(earlier.flatMap((l) => l.exercises.map((x) => x.id)))),
      weekHit: weekHitToday(lifted.map((l) => l.date), weekDates(), st.plan?.days.length ? weekGoalOf(st.plan.days.length, st.ptWeek) : 0, localDate(new Date())),
      joinedDays: daysSinceFirst(Date.now(), [useAuthStore.getState().user?.createdAt, ...st.logs.map((l) => l.createdAt)]),
    }).then(() => {
      // 별점이 먼저다. 별점 창을 부른 날은 구독 안내 창이 스스로 비킨다(utils/subNudge.ts)
      const did = new Set(earlier.flatMap((l) => l.exercises.map((x) => x.id)));
      const top = prev.exercises.find((x) => prev.prIds.includes(x.id) && did.has(x.id) && x.best);
      if (top?.best) signalNudge({ kind: 'record', exId: top.id, best: top.best });
    });
  }, [summary]);
  // 내용은 요약이 생길 때 새로 올라온다(등장 모션 · 숫자 올라오기 · 폭죽이 그때 한 번)
  return summary ? <SummaryBody /> : null;
}

/**
 * 서버에 못 올린 운동 — 그 자리에서 '지금 다시 올리기'(12/21 7회차 A · U7). 예전엔 "연결되면 다시 시도해주세요"라고만 하고
 * 누를 곳이 없었다(다시 올리기는 앱을 다시 열거나 돌아올 때만 저절로). 기록은 이미 기기 대기열에 있어 잃을 일은 없다.
 * 올라가면 이 칸이 사라진다. 기다림은 20초까지(오프라인에서 끝없이 돌지 않게).
 */
function UnsavedNote() {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function retry() {
    const sum = useAppStore.getState().summary;
    if (!uid || !sum || busy) return;
    setBusy(true);
    setNote(null);
    await withDeadline(flushPendingLogs(uid), 20_000);
    setBusy(false);
    const st = useAppStore.getState();
    // 나눠 담은 조각(createdAt +1ms…)까지 이 운동으로 본다
    const t0 = Date.parse(sum.endedAt ?? '');
    const mine = st.pendingLogs.filter((l) => {
      if (l.userId !== uid) return false;
      if (l.createdAt === sum.endedAt) return true;
      const d = Date.parse(l.createdAt) - t0;
      return Number.isFinite(d) && d >= 1 && d <= 64;
    });
    if (!mine.length) {
      haptic.success();
      if (st.summary === sum) st.setSummary({ ...sum, saved: true });
      return;
    }
    const refused = mine.some((l) => l.createdAt in (st.pendingRejects ?? {}));
    setNote(refused
      ? tx(LOG_REFUSED)
      : tx(LOG_STILL));
  }
  return (
    <View style={s.warn}>
      <Text style={s.warnTxt}>{LOG_HOLD}</Text>
      {note ? <Text style={[s.warnTxt, { marginTop: 6, color: colors.mid }]} accessibilityLiveRegion="polite">{note}</Text> : null}
      <PressableScale style={s.warnBtn} onPress={() => { void retry(); }} disabled={busy} accessibilityRole="button"
        accessibilityLabel={tx('지금 다시 올리기')}>
        <Text style={s.warnBtnTxt}>{busy ? tx('올리는 중…') : tx('지금 다시 올리기')}</Text>
      </PressableScale>
    </View>
  );
}

/**
 * '운동 후 식단 보기' 아래 한 마디 — 오늘 남은 단백질(12/28). 오늘 · 식단 탭과 같은 목표 · 같은 기록에서 센다.
 * 오늘 적은 끼니가 있을 때만: 안 적은 날의 '120g 남음'은 사실이 아닐 수 있다.
 */
function useProteinLeft(): number | null {
  const uid = useAuthStore((st) => st.user?.uid);
  const meals = useAppStore((st) => st.meals);
  const profile = useAppStore((st) => st.profile);
  const weights = useAppStore((st) => st.weights);
  const project = useAppStore((st) => st.project);
  const eaten = eatenOn(meals, uid, localDate());
  const goal = eaten ? calcBodyStats(profile, weights, project) : null;
  const left = eaten && goal ? proteinLeft(goal, eaten.p) : 0;
  return left >= 5 ? left : null;
}

/** 1월에만 : 올해의 첫 운동이면 한 줄(12/29). 새해를 앞두고 가입한 사람의 첫 운동에도. 위기 · 먹는 문제를 말한 지 얼마 안 된 사람에게는 쉰다 */
function useYearLine(endedAt?: string, sets?: number): string | null {
  const [line] = useState(() => {
    const u = useAuthStore.getState().user;
    if (!u || !endedAt || !sets || carefulNow()) return null;
    const k = yearWorkout({ logs: useAppStore.getState().logs, uid: u.uid, endedAt, joined: localDate(new Date(u.createdAt ?? 0)), keep: LOGS_KEEP });
    return k === 'first' ? tx('2027년의 1번이에요.') : k === 'early' ? tx('2027년을 남들보다 먼저 시작하셨네요.') : null;
  });
  return line;
}

function SummaryBody() {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW } = useScreenSize();
  const summary = useAppStore((st) => st.summary);
  const setSummary = useAppStore((st) => st.setSummary);
  // 등장: 바탕이 먼저 덮이고, 내용이 아래에서 살짝 올라온다. 저장됐으면 제목 근처에서 폭죽(+ success 진동)
  const bg = useSharedValue(0);
  const rise = useSharedValue(0);
  useEffect(() => {
    bg.value = withTiming(1, { duration: DURATION.fast });
    rise.value = withDelay(80, withTiming(1, { duration: DURATION.slow, easing: EASE.out }));
    const t = setTimeout(() => { if (summary?.saved) celebrate({ x: winW / 2, y: insets.top + 110 }); }, 260);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const heart = useWorkoutHeart(summary?.heartEnd ?? summary?.endedAt, summary?.durationSec);
  const protein = useProteinLeft();
  /** 이 화면이 뜬 때 — '운동 완료'를 두 번 누르면 뜨자마자 '확인'이 눌려 결과를 못 봤다(12/31) */
  const shownAt = useRef(0);
  useEffect(() => { shownAt.current = Date.now(); }, [summary?.endedAt]);
  const yearLine = useYearLine(summary?.endedAt, summary?.totalSets);
  // 안드로이드 뒤로 버튼 = 확인. 듣는 곳이 없어 앱이 내려가거나 탭 아래 화면으로 넘어가고, 돌아오면 이 화면이 그대로 떠 있었다(12/25)
  // 알림으로 연 화면이 위에 떠 있으면 그 화면이 뒤로 가기를 받는다(운동 화면과 같은 규칙)
  const onTabs = usePathname().startsWith('/tabs');
  useEffect(() => {
    if (!onTabs) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setSummary(null); return true; });
    return () => sub.remove();
  }, [setSummary, onTabs]);
  const bgAnim = useAnimatedStyle(() => ({ opacity: bg.value }));
  const riseAnim = useAnimatedStyle(() => ({ opacity: rise.value, transform: [{ translateY: (1 - rise.value) * 28 }] }));

  if (!summary) return null;

  const done = summary.exercises.filter((x) => x.sets > 0);
  const skipped = summary.exercises.length - done.length;

  return (
    <Animated.View style={[s.root, { paddingTop: insets.top + 24 }, bgAnim]}>
      <Animated.View style={[{ flex: 1 }, riseAnim]}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.topRow}>
          <Text style={s.eyebrow}>{tx('{toLocaleDateString} · 운동 완료', { toLocaleDateString: fmtDate(summary.date ? `${summary.date}T12:00:00` : new Date(), { month: 'long', day: 'numeric', weekday: 'long' }) })}</Text>
        </View>
        <Text style={s.title}>{tx('{dayName} 끝.', { dayName: summary.dayName })}</Text>
        {yearLine ? <Text noTr style={s.year}>{yearLine}</Text> : null}

        {!summary.saved && <UnsavedNote />}

        <View style={s.statRow}>
          <Stat value={summary.totalSets} format={String} unit="세트" />
          <Stat value={summary.totalVolume} format={fmtVolume} unit="총 볼륨" />
          <Stat value={summary.durationSec} format={fmtStatTime} unit="소요 시간" />
        </View>
        {heart ? (
          <Text style={s.heart}>{tx('운동 중 심박 평균 {avg} · 최고 {max} bpm', { avg: heart.avg, max: heart.max })}</Text>
        ) : null}

        {summary.prIds.length > 0 && (
          <PressableScale style={s.prBox} accessibilityRole="button" accessibilityLabel={tx('개인 기록 보기')}
            onPress={() => { setSummary(null); router.push('/history/records'); }}>
            <Text style={s.prTitle}>{tx('개인 최고 기록 {length}건', { length: summary.prIds.length })} ›</Text>
            {summary.prIds.map((id) => {
              const ex = summary.exercises.find((x) => x.id === id);
              return (
                <Text key={id} style={s.prLine}>
                  {exForLog(id)?.n ?? id}
                  {ex?.best ? <Text style={s.prVal}>  {fmtSetDetail(ex.best, isTimed(id))}</Text> : null}
                </Text>
              );
            })}
          </PressableScale>
        )}

        <Text style={s.section}>종목별 기록</Text>
        {done.map((x, i) => {
          const e = exForLog(x.id);
          const isPr = summary.prIds.includes(x.id);
          return (
            <View key={`${x.id}-${i}`} style={s.exRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.exName}>
                  {e?.n ?? x.id}
                  {isPr ? <Text style={s.prTag}>  최고</Text> : null}
                </Text>
                <Text style={s.exMeta}>{tx('{v} · {sets}세트 {v2}', { v: e ? PART_LABEL[e.part] : '', sets: x.sets, v2: x.volume > 0 ? tx(' · 볼륨 {fmtVolume}', { fmtVolume: fmtVolume(x.volume) }) : '' })}</Text>
              </View>
              <Text style={s.exSets} numberOfLines={2}>
                {fmtSets(x.id, x.detail ?? [])}
              </Text>
            </View>
          );
        })}

        {skipped > 0 && (
          <Text style={s.skipped}>{tx('건너뛴 종목 {skipped}개', { skipped })}</Text>
        )}
        <Resume left={summary.left ?? 0} />
        <ThenCardio dayIdx={summary.dayIdx} onGo={() => setSummary(null)} />
      </ScrollView>

      {/* 방금 끝낸 사람이 할 일은 확인하고 닫기 — 채운 버튼은 그것 하나(12/25). 개인 기록은 위 상자를 누르면, 지난 기록은 오늘 · 내 몸 탭에 있다 */}
      <View style={[s.foot, { paddingBottom: insets.bottom + 20 }]}>
        <PressableScale style={[s.ghost, protein !== null && s.ghostTwo]} accessibilityRole="button"
          onPress={() => { setSummary(null); router.push('/tabs/diet'); }}>
          <Text style={s.ghostTxt}>운동 후 식단 보기</Text>
          {protein !== null ? <Text style={s.ghostSub}>{tx('단백질 {p}g 남음', { p: protein })}</Text> : null}
        </PressableScale>
        <PressableScale style={s.primary} accessibilityRole="button"
          onPress={() => { if (Date.now() - shownAt.current > 700) setSummary(null); }}>
          <Text style={s.primaryTxt}>확인</Text>
        </PressableScale>
      </View>
      </Animated.View>
    </Animated.View>
  );
}

/** 실수로 끝냈을 때 돌아갈 길(2027-01-01). 다시 끝내면 같은 기록에 더해진다 */
function Resume({ left }: { left: number }) {
  useThemeMode();
  const ok = useAppStore((st) => canResume(st.lastDone, st.logs, Date.now()));
  if (!ok) return null;
  return (
    <PressableScale style={s.resume} accessibilityRole="button" onPress={() => useAppStore.getState().resumeDone()}>
      <Text style={s.resumeTxt}>{left > 0 ? tx('이어서 하기 · {n}세트 남음', { n: left }) : tx('운동으로 돌아가기')}</Text>
    </PressableScale>
  );
}

/** 그날 루틴에 넣어 둔 유산소가 남았으면 이어서 할 길(2027-01-01). 오늘 이미 유산소를 했으면 없다 */
function ThenCardio({ dayIdx, onGo }: { dayIdx?: number; onGo: () => void }) {
  useThemeMode();
  const router = useRouter();
  const rec = useCardioRec();
  const rows = useDayCardio(dayIdx ?? -1, rec);
  const did = useAppStore((st) => st.logs.some((l) => l.dayIdx === CARDIO_DAY_IDX && l.date === localDate()));
  if (!rows.length || did) return null;
  return (
    <View>
      <Text style={s.section}>이어서 유산소</Text>
      {rows.map((x, i) => (
        <CardioRow key={x.id} c={x.c} steps={x.fit.steps} line={i > 0} onPress={() => { onGo(); router.push(`/routine/cardio/${x.id}` as never); }}
          right={<Text style={s.goTxt}>하러 가기 ›</Text>} />
      ))}
    </View>
  );
}

/**
 * 워치를 차고 했으면 건강 앱에 그 시간의 심박이 있다(건강 앱 연동을 켠 사람만).
 * 워치 → 휴대폰 동기화가 늦을 수 있어 없으면 20초 뒤 한 번 더 본다.
 */
function useWorkoutHeart(endedAt?: string, durationSec?: number): HealthHeart | null {
  const uid = useAuthStore((st) => st.user?.uid);
  const [heart, setHeart] = useState<HealthHeart | null>(null);
  useEffect(() => {
    const end = endedAt ? new Date(endedAt) : null;
    if (!uid || !end || !Number.isFinite(end.getTime()) || !durationSec) return;
    const start = new Date(end.getTime() - durationSec * 1000);
    let alive = true;
    const look = () => healthHeart(uid, start, end).then((h) => { if (alive && h) setHeart(h); return h; });
    let retry: ReturnType<typeof setTimeout> | undefined;
    look().then((h) => { if (!h && alive) retry = setTimeout(look, 20_000); });
    return () => { alive = false; clearTimeout(retry); };
  }, [uid, endedAt, durationSec]);
  return heart;
}

/** 숫자만 크게, 단위(분 · t)는 작게 — 단위까지 34 로 그리면 320 폭에서 '35 / 분'으로 꺾였다(12/25) */
function Stat({ value, format, unit }: { value: number; format: (v: number) => string; unit: string }) {
  useThemeMode();
  const v = useCountUp(value);
  return (
    <View style={s.stat}>
      <Text noTr style={s.statVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {format(v).split(/([\d.,]+)/).map((x, i) => (/\d/.test(x) ? x : x ? <Text key={i} noTr style={s.statPart}>{x}</Text> : null))}
      </Text>
      <Text style={s.statUnit}>{unit}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  heart: { fontSize: 12.5, color: colors.muted, marginTop: 10 },
  root: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, zIndex: 50,
  },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  eyebrow: { fontSize: 12, fontWeight: '600', color: colors.muted },
  title: { fontSize: 42, fontWeight: '800', color: colors.ink, letterSpacing: -1.6, lineHeight: 48, marginTop: 4 },
  year: { fontSize: 21, lineHeight: 29, fontWeight: '800', color: colors.ink, letterSpacing: -0.4, marginTop: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },

  warn: {
    backgroundColor: colors.wrongBg, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: colors.wrongLine, marginTop: 16,
  },
  warnTxt: { fontSize: 12.5, color: colors.ink, lineHeight: 19 },
  warnBtn: {
    alignSelf: 'flex-start', minHeight: 44, marginTop: 10, paddingHorizontal: 16, borderRadius: 22,
    borderWidth: 1, borderColor: colors.wrongLine, alignItems: 'center', justifyContent: 'center',
  },
  warnBtnTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },

  statRow: { flexDirection: 'row', gap: 8, marginTop: 22 },
  stat: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.tileLine,
  },
  statVal: { fontFamily: FONT.num, fontSize: 34, lineHeight: 36, color: colors.ink },
  statPart: { fontSize: 15, lineHeight: 18, fontWeight: '600', color: colors.mid },
  statUnit: { fontSize: 10, color: colors.muted, marginTop: 5 },

  prBox: {
    backgroundColor: colors.panel2, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: colors.ink, marginTop: 12,
  },
  prTitle: { fontSize: 12.5, fontWeight: '800', color: colors.ink, marginBottom: 8, letterSpacing: 0.3 },
  prLine: { fontSize: 14, color: colors.ink, lineHeight: 23 },
  prVal: { color: colors.ink, fontWeight: '800' },

  section: { ...TYPE.label, color: colors.muted, marginTop: 26, marginBottom: 12 },
  exRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  exName: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  prTag: { fontSize: 10, fontWeight: '800', color: colors.mid },
  exMeta: { fontSize: 11, color: colors.muted, marginTop: 3 },
  exSets: { fontSize: 11.5, color: colors.mid, textAlign: 'right', maxWidth: 130 },
  resume: {
    minHeight: 48, marginTop: 14, borderRadius: 24, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
  },
  resumeTxt: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  goTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  skipped: { fontSize: 12, color: colors.muted, marginTop: 6, textAlign: 'center' },

  foot: {
    flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  ghost: {
    flex: 1, borderWidth: 1, borderColor: colors.line2, borderRadius: 26,
    paddingVertical: 15, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center',
  },
  ghostTxt: { color: colors.mid, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  // 두 줄이어도 옆 '확인'과 같은 높이
  ghostTwo: { paddingVertical: 8 },
  ghostSub: { color: colors.muted, fontSize: 11, marginTop: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  primary: {
    flex: 1, backgroundColor: colors.red, borderRadius: 26,
    paddingVertical: 15, alignItems: 'center', justifyContent: 'center',
  },
  primaryTxt: { color: colors.onRed, fontSize: 15, fontWeight: '700' },
}));
