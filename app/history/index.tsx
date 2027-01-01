/**
 * 내 기록(2027-01-01 대표 "운동 기록 · 식단 기록을 한눈에, 깔끔하게") — 달력 한 장에 운동한 날과 식단을 적은 날, 아래에 고른 날의 기록.
 * 처음에는 최근 5주, 화살표로 앞 달을 넘긴다.
 * 예전에는 운동은 끝없이 이어지는 카드 목록, 식단은 식단 탭에서 하루씩만 볼 수 있었다.
 *  · 기기에는 운동 60건 · 식단 한 달쯤만 있다. 그 앞 달을 보면 서버에서 이어 읽는다(한 번 읽은 달은 다시 읽지 않는다)
 *  · 식단은 여기서 고치지 않는다. 고칠 수 있는 날(30일 안)이면 식단 탭의 그날로 보낸다
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, LayoutAnimation, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { Body, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { DayCell, DayLegend } from '../../src/components/history/DayCell';
import { LogDetail, logLine } from '../../src/components/history/LogDetail';
import { DOW } from '../../src/components/history/RecordsCard';
import { WeekParts } from '../../src/components/history/WeekParts';
import { colors, themed, useThemeMode } from '../../src/theme';
import { FONT, PressableScale, PRESS_SCALE } from '../../src/ui';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { useToday } from '../../src/hooks/useToday';
import { holdForEdit, logsVersion } from '../../src/services/editLog';
import { LOGS_KEEP } from '../../src/services/session';
import { getWorkoutLogsBefore, localDate } from '../../src/services/workoutService';
import { getMealsBetween } from '../../src/services/mealService';
import { MEAL_BACK_DAYS } from '../../src/utils/mealMerge';
import { countIn, dayBook, mealRows, monthWeeks, needsOlder, nextView, prevView, recentWeeks, weightOn, type View as Span } from '../../src/utils/dayBook';
import { mergeByCreatedAt } from '../../src/utils/merge';
import { isHeld } from '../../src/utils/pendingHold';
import { fmtDateKo, fmtVolume, totalSets, totalVolume } from '../../src/utils/stats';
import { fmtDate, getLang, t, tr } from '../../src/i18n';
import type { MealRecord, WorkoutLog } from '../../src/types';

const open1 = () => LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

export default function HistoryScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack();
  const { d } = useLocalSearchParams<{ d?: string }>();
  const today = useToday();
  const uid = useAuthStore((st) => st.user?.uid);
  const createdAt = useAuthStore((st) => st.user?.createdAt);
  const stats = useAuthStore((st) => st.user?.stats);
  const mine = useAppStore((st) => st.logs);
  const allMeals = useAppStore((st) => st.meals);
  const weights = useAppStore((st) => st.weights);
  // 서버가 여러 번 거절해 보류된 기록(12/21 통9) — '동기화 대기'가 아니라 '올리지 못함'(설정에서 다시 시도 · 지우기)
  const rejects = useAppStore((st) => st.pendingRejects);

  const [day, setDay] = useState(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : today);
  /** 무엇을 보고 있나 — null 은 최근 5주, 아니면 그달(YYYY-MM) */
  const [span, setSpan] = useState<Span>(day >= recentWeeks(today)[0][0] ? null : day.slice(0, 7));
  const weeks = useMemo(() => (span ? monthWeeks(span) : recentWeeks(today)), [span, today]);
  const from = span ? `${span}-01` : weeks[0][0]!;
  const [openId, setOpenId] = useState<string | null>(null);
  const [week, setWeek] = useState(false);

  // ─── 앞 달 이어 읽기 ───
  const [older, setOlder] = useState<WorkoutLog[]>([]);
  const [oldMeals, setOldMeals] = useState<MealRecord[]>([]);
  const [load, setLoad] = useState<'idle' | 'busy' | 'fail'>('idle');
  const [again, setAgain] = useState(0);
  const ended = useRef(false);
  const gotMeals = useRef(new Set<string>());
  // 연결 없이 적은 옛 운동은 기기 60건 밖이라 대기열에만 있다
  const waiting = useAppStore((st) => st.pendingLogs);
  const logs = useMemo(() => {
    const have = new Set(mine.map((l) => l.createdAt));
    const extra = waiting.filter((l) => l.userId === uid && !have.has(l.createdAt)).map((l) => ({ ...l, id: `local-${l.createdAt}` }));
    return older.length || extra.length ? mergeByCreatedAt(mine, [...extra, ...older], Infinity).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) : mine;
  }, [mine, older, waiting, uid]);
  /** 이날부터는 기기 것이 맞다(식단 탭이 서버와 맞춘다). 그 앞은 여기서 읽는다 */
  const cut = useMemo(() => localDate(new Date(Date.now() - MEAL_BACK_DAYS * 86_400_000)), [today]); // eslint-disable-line react-hooks/exhaustive-deps
  const logsRef = useRef(logs);
  logsRef.current = logs;

  // 지난 운동을 적거나 가져오거나 고치고 돌아오면 그날을 보이고, 이어 읽어 둔 옛 기록은 새로 읽는다
  const ver = useRef(logsVersion());
  useFocusEffect(useCallback(() => {
    if (ver.current === logsVersion()) return;
    ver.current = logsVersion();
    ended.current = false;
    setOlder([]);
    setAgain((n) => n + 1);
  }, []));
  useEffect(() => {
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today) return;
    setDay(d); setOpenId(null);
    setSpan(d >= recentWeeks(today)[0][0] ? null : d.slice(0, 7));
  }, [d, today]);

  useEffect(() => {
    if (!uid) return;
    let on = true;
    const needMeals = from < cut && !gotMeals.current.has(from);
    const needLogs = () => !ended.current && needsOlder(from, logsRef.current[logsRef.current.length - 1]?.date, logsRef.current.length >= LOGS_KEEP);
    if (!needMeals && !needLogs()) { setLoad('idle'); return; }
    setLoad('busy');
    void (async () => {
      try {
        if (needMeals) {
          const end = span ? monthWeeks(span).flat().filter(Boolean).pop()! : cut;
          const until = new Date(`${end < cut ? end : cut}T00:00:00`);
          until.setDate(until.getDate() + 1);
          const got = await getMealsBetween(uid, new Date(`${from}T00:00:00`).toISOString(), until.toISOString());
          if (!on) return;
          gotMeals.current.add(from);
          setOldMeals((xs) => { const have = new Set(xs.map((m) => m.createdAt)); return [...xs, ...got.filter((m) => !have.has(m.createdAt))]; });
        }
        let list = logsRef.current;
        while (!ended.current && needsOlder(from, list[list.length - 1]?.date, list.length >= LOGS_KEEP)) {
          const r = await getWorkoutLogsBefore(uid, list[list.length - 1].createdAt);
          if (!on) return;
          list = [...list, ...r.logs];
          ended.current = r.end;
        }
        if (list !== logsRef.current) setOlder(list);
        setLoad('idle');
      } catch { if (on) setLoad('fail'); }
    })();
    return () => { on = false; };
  }, [uid, span, from, again, cut]);

  const meals = useMemo(() => {
    const own = allMeals.filter((m) => m.userId === uid);
    const have = new Set(own.map((m) => m.createdAt));
    return [...own, ...oldMeals.filter((m) => m.date < cut && !have.has(m.createdAt))];
  }, [allMeals, oldMeals, uid, cut]);
  const book = useMemo(() => dayBook(logs, meals), [logs, meals]);

  // 가입한 달보다 앞으로는 가지 않는다. 그 앞 날짜로 적은 기록이 있으면 그 달까지
  const first = [localDate(new Date(createdAt ?? Date.now())), logs[logs.length - 1]?.date, meals.reduce<string | undefined>((a, m) => (!a || m.date < a ? m.date : a), undefined)]
    .filter((x): x is string => !!x).sort()[0].slice(0, 7);

  const canBack = prevView(span, today) >= first;
  function go(to: Span) {
    setSpan(to);
    setOpenId(null);
    // 그달에서 가장 최근에 적은 날을 바로 보인다 — 빈 날을 먼저 보이지 않게
    const last = to ? [...book.work, ...book.meal].filter((x) => x.startsWith(to)).sort().pop() : null;
    setDay(to ? last ?? `${to}-01` : today);
  }
  const write = () => router.push(`/history/add?d=${day}` as never);
  const pick = (x: string) => { setDay(x); setOpenId(null); };
  const toggle = (id: string) => { open1(); setOpenId(openId === id ? null : id); };

  const dayLogs = logs.filter((l) => l.date === day);
  const rows = mealRows(meals.filter((m) => m.date === day));
  const kcal = rows.reduce((a, r) => a + r.kcal, 0);
  const protein = Math.round(rows.reduce((a, r) => a + r.p, 0));
  const kg = weightOn(weights, day);
  const canWrite = day >= cut;
  const total = Math.max(stats?.totalLogs ?? 0, mine.length);
  const cells = weeks.flat();

  return (
    <Screen>
      <TopBar title="내 기록" onBack={goBack} right={(
        <PressableScale onPress={() => router.push('/history/records')} hitSlop={14} accessibilityRole="button">
          <Text style={s.link}>개인 기록 ›</Text>
        </PressableScale>
      )} />
      <Body>
        <View style={s.card}>
          <View style={s.nav}>
            <PressableScale style={s.arrow} onPress={() => go(prevView(span, today))} disabled={!canBack} accessibilityRole="button" accessibilityLabel={t('이전 기록')}>
              <Ionicons name="chevron-back" size={20} color={colors.ink} />
            </PressableScale>
            <Text style={s.month} accessibilityRole="header">{span ? fmtDate(new Date(`${span}-01T00:00:00`), { year: 'numeric', month: 'long' }) : '최근 5주'}</Text>
            <PressableScale style={s.arrow} onPress={() => go(nextView(span, today))} disabled={!span} accessibilityRole="button" accessibilityLabel={t('다음 기록')}>
              <Ionicons name="chevron-forward" size={20} color={colors.ink} />
            </PressableScale>
          </View>
          <View style={s.week}>{DOW.map((x) => <Text noTr key={x} style={s.dow} maxFontSizeMultiplier={1.2}>{tr(x)}</Text>)}</View>
          {weeks.map((w, i) => (
            <View key={i} style={s.week}>
              {w.map((x, k) => {
                if (!x) return <View key={k} style={s.slot} />;
                const on = { work: book.work.has(x), meal: book.meal.has(x) };
                return (
                  <PressableScale key={k} haptic="select" scaleTo={PRESS_SCALE.small} dimDisabled={false} style={s.slot} disabled={x > today} onPress={() => pick(x)} accessibilityRole="button"
                    accessibilityState={{ selected: x === day, disabled: x > today }}
                    accessibilityLabel={[fmtDateKo(x), on.work ? t('운동') : '', on.meal ? t('식단') : ''].filter(Boolean).join(', ')}>
                    <DayCell n={Number(x.slice(8))} {...on} today={x === today} picked={x === day} future={x > today} />
                  </PressableScale>
                );
              })}
            </View>
          ))}
          <View style={s.foot}>
            <DayLegend work={t('운동 {n}일', { n: countIn(book.work, cells) })} meal={t('식단 {n}일', { n: countIn(book.meal, cells) })} />
            {load === 'busy' ? <ActivityIndicator size="small" color={colors.muted} /> : load === 'fail' ? (
              <PressableScale onPress={() => setAgain((n) => n + 1)} hitSlop={12} accessibilityRole="button"><Text style={s.link}>다시 불러오기</Text></PressableScale>
            ) : null}
          </View>
        </View>

        <Text style={s.day} accessibilityRole="header">{day === today ? t('{date} 오늘', { date: fmtDateKo(day) }) : fmtDateKo(day)}</Text>
        <View style={s.card}>
          {dayLogs.length ? dayLogs.map((l, i) => {
            const id = l.id ?? l.createdAt;
            const line = logLine(l);
            return (
              <View key={id}>
                <Row k={i ? '' : '운동'} title={line.title} main={line.main} sub={line.sub} open={openId === id} onPress={() => toggle(id)}
                  note={l.id?.startsWith('local-') ? (isHeld(rejects, l.createdAt) ? '올리지 못함' : '동기화 대기') : undefined} />
                {openId === id ? <View style={under()}><LogDetail log={l} onEdit={l.src ? () => { holdForEdit(l); router.push(`/history/add?at=${encodeURIComponent(l.createdAt)}` as never); } : undefined} /></View> : null}
              </View>
            );
          }) : <Row k="운동" none={day === today ? '아직 안 했어요' : '기록 없음'} go="적기 ›" onPress={write} />}
          <View style={s.line} />
          {rows.length ? (
            <>
              <Row k="식단" title={t('{n}kcal', { n: kcal.toLocaleString() })} main={t('단백질 {p}g', { p: protein })} open={openId === 'meal'} onPress={() => toggle('meal')} />
              {openId === 'meal' ? (
                <View style={under()}>
                  {rows.map((r) => (
                    <View key={r.t} style={s.meal}>
                      <Text style={s.mealT}>{r.t}</Text>
                      <Text style={s.mealN}>{r.names.map((n) => tr(n)).join(', ')}</Text>
                      <Text style={s.mealK}>{t('{n}kcal', { n: r.kcal.toLocaleString() })}</Text>
                    </View>
                  ))}
                  {canWrite ? <PressableScale style={s.go} onPress={() => router.navigate(`/tabs/diet?d=${day}` as never)} accessibilityRole="button"><Text style={s.goTxt}>식단 고치기 ›</Text></PressableScale> : null}
                </View>
              ) : null}
            </>
          ) : <Row k="식단" none={day === today ? '아직 안 적었어요' : '기록 없음'} go={canWrite ? '적기 ›' : undefined} onPress={canWrite ? () => router.navigate(`/tabs/diet?d=${day}` as never) : undefined} />}
          {kg != null ? <><View style={s.line} /><Row k="체중" title={`${kg}kg`} /></> : null}
        </View>

        {!span && totalSets(mine, { weekOnly: true }) > 0 ? (
          <View style={s.card}>
            <PressableScale scaleTo={PRESS_SCALE.card} style={s.fold} onPress={() => { open1(); setWeek((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: week }}>
              <Text style={s.foldTxt}>이번 주 부위별 세트</Text>
              <Ionicons name={week ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </PressableScale>
            {week ? <WeekParts /> : null}
          </View>
        ) : null}
        <View style={s.card}>
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.fold} onPress={() => router.push('/history/import' as never)} accessibilityRole="button">
            <Text style={s.foldTxt}>다른 앱 기록 가져오기</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </PressableScale>
        </View>
        {total > 0 ? <Text style={s.total}>{t('지금까지 운동 {n}번 · 들어 올린 무게 {vol}', { n: total, vol: fmtVolume(Math.max(stats?.totalVolume ?? 0, totalVolume(mine))) })}</Text> : null}
      </Body>
    </Screen>
  );
}

/** 왼쪽 이름 칸 너비 — 영어 'Workout'이 두 줄로 꺾이지 않게 */
const KEY_W: Record<string, number> = { en: 52 };
const under = () => ({ marginLeft: (KEY_W[getLang()] ?? 34) + 10 });

/** 하루 기록 한 줄 — 왼쪽은 무엇, 가운데는 이름, 오른쪽은 숫자. 누르면 아래로 펼친다 */
function Row({ k, title, main, sub, none, go, open, note, onPress }: {
  k: string; title?: string; main?: string; sub?: string; none?: string; go?: string; open?: boolean; note?: string; onPress?: () => void;
}) {
  useThemeMode();
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} dimDisabled={false} style={s.row} disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityState={open === undefined ? undefined : { expanded: open }}>
      <Text style={[s.k, { width: KEY_W[getLang()] ?? 34 }]} numberOfLines={1}>{k}</Text>
      <View style={{ flex: 1 }}>
        <Text style={none ? s.none : s.title} numberOfLines={2} adjustsFontSizeToFit={!none} minimumFontScale={0.8}>{none ?? title}</Text>
        {note ? <Text style={s.note}>{note}</Text> : null}
      </View>
      {main ? <Text style={s.main}>{main}{sub ? <Text style={s.sub}>{`  ${sub}`}</Text> : null}</Text> : null}
      {go ? <Text style={s.goTxt}>{go}</Text> : open === undefined ? null : <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  link: { fontSize: 13, color: colors.mid, fontWeight: '600' },
  card: { backgroundColor: colors.panel, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16, paddingVertical: 4, marginBottom: 12 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginHorizontal: -8 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { fontSize: 17, fontWeight: '800', color: colors.ink },
  week: { flexDirection: 'row' },
  dow: { flex: 1, textAlign: 'center', fontSize: 12, color: colors.muted, marginBottom: 4 },
  slot: { flex: 1, alignItems: 'center' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginTop: 4, borderTopWidth: 1, borderTopColor: colors.line },
  day: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 10, marginBottom: 10, marginLeft: 4 },
  line: { height: 1, backgroundColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 10 },
  k: { fontSize: 13, fontWeight: '600', color: colors.muted },
  title: { fontSize: 15.5, fontWeight: '700', color: colors.ink },
  none: { fontSize: 14, color: colors.muted },
  note: { fontSize: 12, color: colors.muted, marginTop: 2 },
  // 좁은 폰 · 영어에서는 '13 sets' 아래로 '58 min' 이 내려간다
  main: { maxWidth: '40%', textAlign: 'right', fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 13, fontWeight: '400', color: colors.muted },
  meal: { flexDirection: 'row', gap: 10, paddingBottom: 12 },
  mealT: { width: 30, fontSize: 13, color: colors.muted, lineHeight: 19 },
  mealN: { flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 19 },
  mealK: { fontFamily: FONT.num, fontSize: 15, lineHeight: 19, color: colors.mid, fontVariant: ['tabular-nums'] },
  go: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 6 },
  goTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  fold: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  foldTxt: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.ink },
  total: { fontSize: 12.5, color: colors.muted, textAlign: 'center', marginTop: 4 },
}));
