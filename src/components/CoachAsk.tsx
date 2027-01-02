/**
 * 2D 코치 창(12/29 대표: "ai코치 입력후 사용자가 루틴탭에들어가면-> 팝업-> 회원님이 제게 말씀하신 루틴 오늘의 루틴에 반영할까요?").
 *  · 코치에게 한 말이 식단 · 루틴 · 내 몸에 아직 안 들어갔으면, 그 탭에 들어왔을 때 코치가 무엇을 어디에 넣을지 보여 주고 묻는다.
 *  · 누르기 전에는 아무것도 바뀌지 않는다. 담은 뒤에는 아래 줄에서 바로 되돌린다.
 *  · 물을 것이 없으면 일상 말을 건넨다(인사 · 컨디션 · 끼니 · 운동 앞뒤, services/coachTalkNow.ts). 물음 창이 하루의 첫 말이면 인사를 창 안에 붙여 한 번으로 한다.
 *  · 한 번에 하나. 운동 중 · 둘러보기 · 자판 · 다른 창 · 앱 잠금 중에는 뜨지 않는다. 몇 번까지 묻는지는 utils/coachBook.ts.
 *  · Modal 이 아니라 탭 위에 얹는다(app/tabs/_layout.tsx) — 이 안에서 여는 음식 고치기 시트가 아이폰에서도 그 위에 뜨게.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { CoachAskSheet } from './coach/AskSheet';
import { CoachTalk } from './coach/CoachTalk';
import { useTabSpace } from './TabBar';
import { TodaySheet } from './TodaySheet';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { closeAsk, openAsk, setDone, useCoachAsk } from '../stores/coachAskStore';
import { coachHelloOn, useCoachHello } from '../stores/coachHello';
import { useGuideStore } from '../stores/guideStore';
import { useLockStore } from '../stores/lockStore';
import { anyPopup, useCover, useOtherPopup, usePopup } from '../stores/popupStore';
import { askNowCtx } from '../services/coachDo';
import { quietChat } from '../utils/coachAsk';
import { othersNow } from '../services/coachOthers';
import { helloNow, hushNow, seenNow, talkNow, whyHello, type TalkView } from '../services/coachTalkNow';
import { yearComing } from '../services/year';
import { dayIdsNow, daySetsNow } from '../hooks/useTodayDay';
import { moneySlot, tooSoon, wroteNow } from '../services/nudgeLedger';
import { markShown, nextAsk, type AskTab } from '../utils/coachBook';
import { DURATION, PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';

/** 화면이 다 넘어간 뒤에 뜬다 */
const SETTLE_MS = 600;
/** 다른 창이 떠 있으면 조금 기다렸다 다시 본다 */
const AGAIN_MS = 1500;
const AGAIN = 4;
const YEAR_WAITS = 8;
const DONE_MS = 7000;

const tabOf = (path: string): AskTab | null => (/^\/tabs\/(home|plan|diet|my)$/.exec(path)?.[1] as AskTab | undefined) ?? null;

export function CoachAsk({ path, busy }: { path: string; busy: boolean }) {
  useThemeMode();
  const uid = useAuthStore((s) => s.user?.uid);
  const cur = useCoachAsk((s) => s.cur);
  const done = useCoachAsk((s) => s.done);
  const tabSpace = useTabSpace();
  const insets = useSafeAreaInsets();
  const [talk, setTalk] = useState<TalkView | null>(null);
  const talking = useRef(false);
  talking.current = !!talk;
  const [pain, setPain] = useState<readonly string[] | null>(null);
  const on = useCoachHello();
  const now = useRef({ path, busy });
  now.current = { path, busy };

  const free = useCallback(() => {
    const st = useAppStore.getState();
    return !now.current.busy && !st.session && !st.summary && !anyPopup() && !useGuideStore.getState().tour && !useLockStore.getState().locked
      && !Keyboard.isVisible() && (AppState.currentState ?? 'active') === 'active' && !useCoachAsk.getState().cur;
  }, []);

  // 탭에 들어왔을 때 · 앱으로 돌아왔을 때 한 번 본다
  const tab = tabOf(path);
  const [wake, setWake] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') setWake((n) => n + 1); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!tab || !uid || busy) return;
    let tries = 0;
    let waits = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      // 답을 고르는 중이면 그대로 둔다(다른 앱에 다녀와도 사라지지 않게)
      if (talking.current) return;
      // 새해 장면이 곧 뜬다. 길어야 5초
      if (tab === 'home' && yearComing() && ++waits <= YEAR_WAITS) { timer = setTimeout(look, SETTLE_MS); return; }
      if (!free()) { if (++tries < AGAIN) timer = setTimeout(look, AGAIN_MS); return; }
      const st = useAppStore.getState();
      seenNow();
      if (!coachHelloOn()) return;
      // 조금 전에 위기 · 섭식 이야기를 했으면 아무것도 먼저 꺼내지 않는다
      if (quietChat(st.chat) || hushNow()) return;
      const ctx = askNowCtx();
      // 오늘 결제 이야기가 뜰 것이면 하루 셋에서 한 자리를 비워 둔다(12/29) : 그 말은 막지 않으니 네 번이 된다
      const book = st.coachBook.day === ctx.care ? { ...st.coachBook, autos: st.coachBook.autos + moneySlot() } : st.coachBook;
      // 방금 다른 것이 떴으면 물음 창도 다음에(12/30)
      const pick = tooSoon() ? null : nextAsk(book, tab, ctx, tab === 'diet' || tab === 'my' ? [] : othersNow());
      if (!pick) { setTalk(talkNow(tab)); return; }
      const hello = ('other' in pick && pick.other.kind === 'back' ? whyHello() : undefined) ?? helloNow();
      st.editBook((b) => markShown(b, pick, ctx.care));
      wroteNow('talk', true);
      openAsk({ ...('notes' in pick ? { notes: pick.notes.map((n) => n.id) } : { other: pick.other }), ...(hello ? { hello } : {}) });
    };
    timer = setTimeout(look, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [tab, uid, busy, wake, free]);

  // 다른 화면으로 가거나 계정이 바뀌면 거둔다. 대답한 것으로 치지 않는다
  useEffect(() => () => { closeAsk(); setTalk(null); setPain(null); }, [path, uid, busy]);
  // 다른 창이 뜨거나 끄면 한마디도 거둔다. 넘긴 것으로 세지 않는다
  // 한마디도 창으로 센다 — 구독 안내 · 기간을 다 채운 날의 말(CoachMoment)이 그 위에 겹쳐 뜨지 않게(12/29)
  const mine = !!cur || !!talk;
  const other = useOtherPopup(mine);
  const locked = useLockStore((s) => s.locked);
  useEffect(() => { if (other || cur || !on || locked) setTalk(null); }, [other, cur, on, locked]);
  useEffect(() => { const sub = Keyboard.addListener('keyboardDidShow', () => setTalk(null)); return () => sub.remove(); }, []);
  useEffect(() => () => setDone(null), [uid]);

  usePopup(mine);
  useCover(!!cur);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);

  if (!uid) return null;
  return (
    <>
      {done && !cur && !busy ? (
        <Animated.View key={done.text} entering={FadeInDown.duration(DURATION.base)} exiting={FadeOut.duration(DURATION.fast)}
          // 코치 탭은 아래가 입력칸이라 제목 밑에 띄운다
          style={[s.done, path === '/tabs/coach' ? { top: insets.top + 60 } : { bottom: tabSpace + 8 }]} accessibilityLiveRegion="polite">
          <Text noTr style={s.doneTxt} numberOfLines={2}>{done.text}</Text>
          {done.undo ? (
            <PressableScale hitSlop={14} onPress={() => { setDone(null); void done.undo?.(); }} accessibilityRole="button">
              <Text style={s.undo}>되돌리기</Text>
            </PressableScale>
          ) : null}
        </Animated.View>
      ) : null}
      {talk && !cur && !busy && !done ? <CoachTalk key={talk.id} view={talk} bottom={tabSpace + 8} onClose={() => setTalk(null)} onTune={() => setPain(dayIdsNow())} /> : null}
      {pain && !busy ? <TodaySheet ids={pain} own={daySetsNow()} onClose={() => setPain(null)} /> : null}
      {cur ? <View style={s.root} accessibilityViewIsModal><CoachAskSheet view={cur} /></View> : null}
    </>
  );
}

const s = themed(() => StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' },
  done: {
    position: 'absolute', left: 16, right: 16, maxWidth: 480, alignSelf: 'center', minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16,
    backgroundColor: colors.panel3, paddingHorizontal: 18, paddingVertical: 12,
  },
  doneTxt: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 14, fontWeight: '800', color: colors.ink, textDecorationLine: 'underline' },
}));
