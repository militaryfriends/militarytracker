/**
 * 새해 2027 의 전체 화면 장면들(12/29 대표 승인). 전부 오늘 탭에 왔을 때, 한 번에 하나.
 *  · 첫날 : 가입을 마치고 처음 온 순간, 그날의 두 몸 → 다짐 한 줄. 목표 몸을 고른 두 길(프로젝트 시작 · 무료로 시작)이 모두 오늘 탭에서 만난다
 *  · 흔들릴 때 : 첫날 적은 말을 돌려준다(1월, 한 번)
 *  · 달 닫기 : 달의 마지막 날 칸을 닫아 준다
 * 언제 · 누구에게는 utils/year2027.ts · yearScenes.ts, 저절로 뜨는 것이라 넛지 장부에도 묻는다. 둘러보기와 코치의 인사는 이 장면이 닫힌 뒤에 나온다(popupStore).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { usePathname } from 'expo-router';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { useGuideStore } from '../../stores/guideStore';
import { useLockStore } from '../../stores/lockStore';
import { anyPopup, useAnyPopup, useCover, usePopup } from '../../stores/popupStore';
import { useToday } from '../../hooks/useToday';
import { carefulNow, ledgerNow, loadLedger, wroteNow } from '../../services/nudgeLedger';
import { loadOnce } from '../../services/onceNote';
import { LOGS_KEEP, sawMyDoc } from '../../services/session';
import { getNudgePrefs } from '../../services/reminders';
import { localDate } from '../../services/workoutService';
import { factsNow, nudgedNow } from '../../services/coachTalkNow';
import { askedWhy, loadYear, markYear, setYearComing, useAskVow, useYear } from '../../services/year';
import { holdsAll } from '../../utils/didWell';
import { youngForFastCut } from '../../utils/projection';
import { firstScene, reachMonth, vowStop, YEAR, YEAR_FROM, yearLive, yearOpen, type Vow, type YearPlan, type YearSaved } from '../../utils/year2027';
import { monthIn, sameMonths, type YearMonths } from '../../utils/yearMonths';
import { closeDue, closeLogs, CLOSE_LEAST, daysTo, shakeDue, topRise, weekKept, weightRow, type Close } from '../../utils/yearScenes';
import { normLog } from '../../utils/careLog';
import { lastRest } from '../../utils/restDays';
import { DURATION } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import { useScreenSize } from '../../ui/screenSize';
import type { NowBody } from '../body/nowBody';
import { BodiesScene } from './BodiesScene';
import { CloseScene, type CloseView } from './CloseScene';
import { ShakeScene } from './ShakeScene';
import { useMonths } from './useMonths';
import { useYearBody, type YearBody } from './useYearPlan';
import { VowScene } from './VowScene';
import { trained } from '../../utils/pt';

const AGAIN_MS = 500;
const AGAIN = 24;
/** 다른 창(코치의 말 등)을 닫자마자 전체 화면이 잇달아 뜨지 않게 한 번 쉰다. 첫날 장면은 가입의 이어짐이라 쉬지 않는다 */
const AFTER_MS = 2500;
/** 몸 값이 아직 안 왔을 수 있다 : 이만큼은 기다렸다가 다짐만 묻는다 */
const BODY_WAIT = 6;
/** 달의 마지막 날에는 오늘 운동을 마쳤거나 이 시각이 지나야 닫는다. 닫은 뒤에 한 번 더 하면 적힌 수가 틀린다 */
const CLOSE_HOUR = 20;

type Shown =
  | { scene: 'bodies'; now: NowBody; plan: YearPlan; young: boolean; first: boolean }
  | { scene: 'vow'; young: boolean; big: boolean; first: boolean; /** 회원이 고쳐 쓰려고 열었다 */ edit?: boolean; /** 새해 다짐이 아니라 시작한 이유로 묻는다 */ why?: boolean }
  | { scene: 'shake'; vow: Vow; now: NowBody | null; plan: YearPlan | null }
  | { scene: 'close'; view: CloseView };
type Due = { kind: 'first' } | { kind: 'close'; close: Close } | { kind: 'shake'; vow: Vow };

/** 오늘 이 회원에게 띄울 것이 있나. 몸 값은 아직 안 본다 */
function dueOf(o: { today: string; joined: string; saved: YearSaved; uid: string }): Due | null {
  const { today, joined, saved, uid } = o;
  const st = useAppStore.getState();
  const a = st.analysis?.userId === uid ? st.analysis : null;
  const p = st.project?.userId === uid ? st.project : null;
  const young = youngForFastCut(Number(st.profile?.age ?? a?.input.age ?? p?.input.age));
  if (firstScene({ today, joined, saved, young, careful: false, body: !!(a || p) })) return { kind: 'first' };
  const dates = st.logs.filter((l) => l.userId === uid && trained(l)).map((l) => l.date);
  const doneToday = dates.includes(today);
  const close = closeDue({ today, joined, closed: saved.closed ?? {} });
  // 흔들릴 때 장면을 본 날에는 닫지 않는다. 사흘 안에 다시 온 날 닫는다
  if (close && saved.shake !== today && (close.to < today || doneToday || new Date().getHours() >= CLOSE_HOUR)) return { kind: 'close', close };
  const v = saved.vow;
  const { week } = getNudgePrefs();
  // 며칠 쉬겠다고 한 사람은 흔들리는 것이 아니다 : 쉬는 동안에는 없고, 돌아오는 날부터 다시 센다(12/30 케어와 합치며)
  const rest = lastRest(normLog(st.careLog).rests, st.logs[0]?.createdAt);
  const lastLog = [...dates, ...(rest ? [rest.back] : [])].reduce<string | null>((a, d) => (!a || d > a ? d : a), null);
  const lately = new Set(dates.filter((d) => d < today && daysTo(d, today) <= 7)).size;
  const goal = st.plan?.days.length ?? st.profile?.days ?? 3;
  if (!v || !shakeDue({ today, saved, careful: false, doneToday, lastLog, lately, days: goal, kept: weekKept(dates, today, goal), offDay: !!week && week.some((x) => x !== null) && week[new Date().getDay()] === null })) return null;
  // 적을 때 거른 말이라도 돌려주기 전에 한 번 더 본다
  const height = a?.input.heightCm ?? null;
  return 'text' in v && vowStop(v.text, height) ? null : { kind: 'shake', vow: v };
}

/** 닫아 줄 달의 숫자. 기록이 모자라면 null : 안 했다는 말도 하지 않는다 */
function closeView(c: Close, uid: string, months: YearMonths, mine: YearBody, vow: boolean): CloseView | null {
  const st = useAppStore.getState();
  const all = st.syncMarks.logsFullAt > 0 && holdsAll(st.logs, new Date(`${c.from}T00:00:00`).getTime(), LOGS_KEEP);
  const did = closeLogs(st.logs, uid, c);
  const n = Math.max(all ? did.length : 0, (c.month && months[c.month]?.n) || 0);
  if (n < CLOSE_LEAST) return null;
  const reach = mine.running && mine.plan && !mine.young ? reachMonth(mine.plan) : null;
  return {
    month: c.month, n, rise: all ? topRise(did) : null,
    weight: mine.young || !mine.plan ? null : weightRow(st.weights, uid, c, mine.plan.track[mine.plan.track.length - 1].weightKg),
    months, now: monthIn(c.to) || 12, reach: reach?.year === YEAR ? reach.month : null, vow,
  };
}

export function YearOpen() {
  const path = usePathname();
  const uid = useAuthStore((s) => s.user?.uid);
  const createdAt = useAuthStore((s) => s.user?.createdAt);
  const onboarded = useAuthStore((s) => !!s.user?.onboardingDone);
  const hydrating = useAuthStore((s) => s.hydrating);
  const logs = useAppStore((s) => s.logs);
  const known = useAppStore((s) => s.syncMarks.logsFullAt > 0);
  const saved = useYear(uid);
  const today = useToday();
  const joined = localDate(new Date(createdAt ?? 0));
  const [cur, setCur] = useState<Shown | null>(null);
  const [wake, setWake] = useState(0);
  const months = useMonths(uid);
  // logs 는 dueOf 가 가게에서 바로 읽는다. 바뀌면 다시 보라고 적어 둔다
  const due = useMemo(() => (uid && saved && onboarded && yearLive(today) ? dueOf({ today, joined, saved, uid }) : null), [uid, saved, onboarded, today, joined, logs, wake]);
  const mine = useYearBody(uid, !!due);
  // 다른 창 · 둘러보기가 닫히면 다시 본다
  const others = useAnyPopup();
  const touring = useGuideStore((s) => !!s.tour);
  const shut = useRef(0);
  useEffect(() => (others ? () => { shut.current = Date.now(); } : undefined), [others]);
  usePopup(!!cur);
  useCover(!!cur);

  // 가입하는 동안 미리 읽어 둔다 : 오늘 탭이 보였다가 덮이지 않게
  useEffect(() => {
    if (!uid) return;
    // 시작한 이유(12/30 케어 ⑦)는 새해가 아니어도 읽는다
    void loadYear(uid);
    if (!yearLive(today)) return;
    void loadOnce(uid); void loadLedger(uid);
  }, [uid, today, wake]);
  useEffect(() => {
    const l = AppState.addEventListener('change', (st) => { if (st === 'active') setWake((n) => n + 1); });
    return () => l.remove();
  }, []);

  // 달마다의 수를 적어 둔다 : 기기에는 최근 기록만 있어 연말에는 1월을 다시 못 센다. 서버의 기록을 읽은 뒤에만
  useEffect(() => {
    if (!uid || !saved || hydrating || !known || !monthIn(today) || sameMonths(months, saved.months ?? {})) return;
    markYear(uid, { months });
  }, [uid, saved, hydrating, known, today, months]);

  // 회원이 다짐을 고쳐 쓰려고 눌렀다. 저절로 뜨는 것이 아니라 장부에 안 묻는다
  const ask = useAskVow();
  const [asked, setAsked] = useState(ask);
  useEffect(() => {
    if (ask === asked) return;
    setAsked(ask);
    if (uid && saved && !cur) setCur({ scene: 'vow', young: mine.young, big: false, first: false, edit: true, why: askedWhy() || !(yearOpen(today) || (today <= `${YEAR}-12-31` && saved.vow && yearOpen(saved.vow.on))) });
  }, [ask, asked, uid, saved, cur, mine.young, today]);

  useEffect(() => {
    if (cur || !uid || !saved || !due || path !== '/tabs/home' || carefulNow()) return;
    const scene = due.kind === 'first' ? firstScene({ today, joined, saved, young: mine.young, careful: false, body: !!mine.now && !!mine.plan }) : null;
    if (due.kind === 'first' && !scene) return;
    let tries = 0;
    let more = false;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => { more = false; look(); setYearComing(more); };
    const look = () => {
      const st = useAppStore.getState();
      const a = useAuthStore.getState();
      const free = a.user?.uid === uid && !a.hydrating && sawMyDoc(uid) && !!st.plan && !st.session && !st.summary && !anyPopup()
        && !useGuideStore.getState().tour && !useLockStore.getState().locked && !Keyboard.isVisible() && (AppState.currentState ?? 'active') === 'active';
      const late = scene === 'vow' && !saved.open && !mine.young && !(mine.now && mine.plan) && tries < BODY_WAIT;
      if (free && !late) {
        // 결제 이야기가 있는 날 · '먼저 말 걸기'를 끈 사람 · 오늘 이미 셋이 떴으면 쉰다. 아직 못 읽은 것만 기다린다
        const no = ledgerNow('cheer');
        if (no && no !== 'unknown') return;
        if (!no) {
          // 보이는 순간 적는다. 그리다 앱이 멈춰도 켤 때마다 다시 뜨지 않는다. 달 닫기만 축하다 : 나머지는 하루 셋에만 세고, 그날의 축하 한 자리는 남긴다
          if (due.kind === 'close') {
            const view = closeView(due.close, uid, months, mine, !!saved.vow);
            if (!view) return;
            markYear(uid, { closed: { ...saved.closed, [due.close.tag]: today } });
            wroteNow('cheer');
            setCur({ scene: 'close', view });
          } else if (due.kind === 'shake') {
            // 아프다 · 피곤하다고 한 사람에게는 10분도 권하지 않는다. 그 말을 이어받는 물음(careTalk)이 먼저다
            const f = factsNow();
            if (nudgedNow() || !f || f.soft || f.pain || f.hurtDay || f.restBack || f.resting) return;
            markYear(uid, { shake: today });
            wroteNow('talk');
            setCur({ scene: 'shake', vow: due.vow, now: mine.now, plan: mine.running && !mine.young ? mine.plan : null });
          } else {
            const first = !st.logs.some((l) => l.userId === uid && trained(l));
            markYear(uid, scene === 'bodies' ? { open: today } : { asked: today });
            wroteNow('talk');
            setCur(scene === 'bodies' && mine.now && mine.plan ? { scene, now: mine.now, plan: mine.plan, young: mine.young, first } : { scene: 'vow', young: mine.young, big: false, first });
          }
          return;
        }
      }
      if (++tries < AGAIN) { more = true; timer = setTimeout(step, AGAIN_MS); }
    };
    const rest = due.kind === 'first' ? 0 : shut.current + AFTER_MS - Date.now();
    // 쉬는 동안에도 곧 뜬다고 알려 둔다 : 그 사이에 코치가 먼저 말을 걸지 않게
    if (rest > 0) { setYearComing(true); timer = setTimeout(step, rest); } else step();
    return () => { clearTimeout(timer); setYearComing(false); };
  }, [cur, uid, saved, due, path, today, joined, mine, months, wake, others, touring]);

  // 알림을 눌러 다른 화면으로 갔거나 계정이 바뀌면 거둔다
  useEffect(() => () => setCur(null), [uid, path]);

  if (!cur || !uid) return null;
  return <Stage key={uid} cur={cur} uid={uid} vow={saved?.vow ?? null} onScene={setCur} />;
}

function Stage({ cur, uid, vow, onScene }: { cur: Shown; uid: string; vow: Vow | null; onScene: (s: Shown | null) => void }) {
  useThemeMode();
  const size = useScreenSize();
  const height = useAppStore((s) => (s.analysis?.userId === uid ? s.analysis.input.heightCm : null));
  const today = localDate();
  const close = () => onScene(null);
  // 둘러보러 나간 사람에게는 다짐 화면도 띄우지 않는다. 적고 싶으면 내 몸 탭에서 적는다
  const leave = () => { if (cur.scene === 'bodies') markYear(uid, { asked: today }); close(); };
  const back = cur.scene !== 'vow';
  useEffect(() => {
    if (!back) return;
    const b = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => b.remove();
  });
  return (
    <Animated.View entering={FadeIn.duration(DURATION.fast)} exiting={FadeOut.duration(DURATION.base)} style={s.root} accessibilityViewIsModal>
      <View style={[s.frame, { width: size.width, height: size.height }]}>
        {cur.scene === 'bodies' ? (
          <BodiesScene now={cur.now} plan={cur.plan} size={size} onLeave={leave}
            onDone={() => { markYear(uid, { asked: today }); onScene(vow ? null : { scene: 'vow', young: cur.young, first: cur.first, big: true }); }} />
        ) : cur.scene === 'vow' ? (
          <VowScene today={today} young={cur.young} heightCm={height} first={cur.first} big={cur.big} size={size} edit={cur.edit} why={cur.why} had={vow}
            onVow={(v) => markYear(uid, { vow: v, skip: false })} onSkip={() => markYear(uid, { skip: true })} onDone={close} />
        ) : cur.scene === 'shake' ? (
          <ShakeScene vow={cur.vow} now={cur.now} plan={cur.plan} size={size} onClose={close} />
        ) : <CloseScene view={cur.view} size={size} onClose={close} />}
      </View>
    </Animated.View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  frame: { overflow: 'hidden' },
}));
