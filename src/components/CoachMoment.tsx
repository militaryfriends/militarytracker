/**
 * 가입한 날과 끝까지 온 날, 2D 코치의 한마디(12/29 대표 "이런 것들까지 전부"). 화면을 막지 않고 잠깐 나왔다가 물러난다.
 *  · first    가입한 날 첫 운동을 끝내고 오늘 탭에 돌아왔을 때
 *  · finished 프로젝트 기간을 끝까지 채운 뒤 오늘 탭에 왔을 때(내 변화 화면에서 이미 본 사람에게는 말하지 않는다)
 *  · paid     무료가 끝나고 첫 결제가 된 것을 앱이 처음 본 날. 돈 사실이라 '먼저 말 걸기'를 꺼도, 조심할 때도 나온다. 해지하는 곳을 우리가 먼저 말한다
 * 언제인지는 utils/onceNote.ts 의 coachMoment. 그 밖의 날의 인사는 코치 쪽이 맡는다. 돈 이야기 창(OnceNote)이 먼저 뜨게 조금 더 기다린다.
 */
import { useEffect, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useCoachHello } from '../stores/coachHello';
import { useGuideStore } from '../stores/guideStore';
import { useLockStore } from '../stores/lockStore';
import { anyPopup, usePopup } from '../stores/popupStore';
import { ledgerNow, wroteNow } from '../services/nudgeLedger';
import { arrivedTag, loadOnce, markOnce } from '../services/onceNote';
import { sawMyDoc } from '../services/session';
import { localDate } from '../services/workoutService';
import { coachMoment, paidNote } from '../utils/onceNote';
import { normalizeSub } from '../utils/subscription';
import { t } from '../i18n';
import { CoachSay } from './coach/CoachSay';
import { movedOn, projectNow } from './body/progress';
import { useTabSpace } from './TabBar';

const SETTLE_MS = 4500;
/** 매일의 인사가 먼저 떠 있으면(답이 없으면 11초쯤 뒤 물러난다) 기다렸다가 다시 본다 */
const AGAIN_MS = 4000;
const AGAIN = 6;
interface Said { text: string; quote?: string; next: boolean; money?: boolean }

export function CoachMoment() {
  const path = usePathname();
  const router = useRouter();
  const uid = useAuthStore((s) => s.user?.uid);
  const onboarded = useAuthStore((s) => !!s.user?.onboardingDone);
  const logs = useAppStore((s) => s.logs);
  const summary = useAppStore((s) => !!s.summary);
  const rawSub = useAuthStore((s) => s.user?.sub);
  const bottom = useTabSpace() + 8;
  const [said, setSaid] = useState<Said | null>(null);
  const [wake, setWake] = useState(0);
  const on = useCoachHello();
  usePopup(!!said);
  useEffect(() => {
    const l = AppState.addEventListener('change', (st) => { if (st === 'active') setWake((n) => n + 1); });
    return () => l.remove();
  }, []);

  useEffect(() => {
    if (!uid || !onboarded || path !== '/tabs/home' || summary) return;
    let live = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    // 이번에 온 동안 무료 · 구독 · 도착 창이 떴으면 그 창을 닫자마자 또 말을 걸지 않는다. 다음에 왔을 때 한다
    const start = loadOnce(uid);
    const free = () => {
      const st = useAppStore.getState();
      const a = useAuthStore.getState();
      return live && a.user?.uid === uid && !a.hydrating && sawMyDoc(uid) && !st.session && !st.summary && !anyPopup()
        && !useGuideStore.getState().tour && !useLockStore.getState().locked && !Keyboard.isVisible() && (AppState.currentState ?? 'active') === 'active';
    };
    const look = async () => {
      const again = () => { if (live && ++tries < AGAIN) timer = setTimeout(look, AGAIN_MS); };
      if (!free()) { again(); return; }
      const [was, saved] = await Promise.all([start, loadOnce(uid)]);
      if (!was || !saved || was.soon !== saved.soon || was.ended !== saved.ended || was.arrived !== saved.arrived) return;
      if (!free()) { again(); return; }
      const paid = paidNote({ now: Date.now(), sub: normalizeSub(useAuthStore.getState().user?.sub), saved });
      if (paid) {
        void markOnce(uid, { paid });
        wroteNow('money');
        setSaid({ text: t('첫 결제가 됐어요. 믿어 주셔서 고마워요. 이번 달도 제가 옆에 있을게요.'), quote: t('해지는 구독 화면에서 언제든 할 수 있어요.'), next: false, money: true });
        return;
      }
      // 축하는 장부에 묻는다. 막히면 적어 두지도 않는다 : 나중에 다시 볼 수 있게
      if (ledgerNow('cheer')) return;
      const st = useAppStore.getState();
      const p = st.project?.userId === uid && st.project.status === 'active' ? st.project : null;
      const now = p ? projectNow(p, st.checkins, st.weights) : null;
      const mine = st.logs.filter((l) => l.userId === uid);
      const m = coachMoment({
        saved, today: localDate(), joined: localDate(new Date(useAuthStore.getState().user?.createdAt ?? 0)), logDates: mine.map((l) => l.date),
        finished: p && now?.ended && !movedOn(p, true, st.analysis) ? arrivedTag(p) : null,
        quietDays: p ? (Date.now() - Date.parse(now?.latest?.createdAt ?? p.startedAt)) / 86_400_000 : 0,
      });
      if (!m) return;
      void markOnce(uid, { [m.kind]: m.tag });
      wroteNow('cheer');
      if (m.kind === 'first') setSaid({ text: t('첫 운동을 해내셨네요. 오늘은 이걸로 충분해요. 다음 운동 날에 또 봬요!'), next: false });
      else if (p && now) {
        const n = Math.max(1, Math.round((p.months * 30.44) / 7));
        setSaid({
          text: now.reached ? t('{n}주를 끝까지 해내셨네요. 정말 잘하셨어요! 다음 몸도 같이 골라 볼까요?', { n })
            : t('{n}주를 끝까지 오셨네요. 고생 많으셨어요! 지금 몸에서 이어서 가 볼까요?', { n }),
          next: true,
        });
      }
    };
    timer = setTimeout(look, SETTLE_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [uid, onboarded, path, summary, logs, wake, rawSub]);

  // 다른 화면으로 갔거나 계정이 바뀌면 거둔다
  useEffect(() => () => setSaid(null), [uid, path]);
  useEffect(() => { if (!on) setSaid((x) => (x?.money ? x : null)); }, [on]);

  if (!said) return null;
  return (
    <CoachSay text={said.text} quote={said.quote} pose="nod" bottom={bottom} onClose={() => setSaid(null)}
      picks={said.next ? [
        { label: t('나중에'), onPress: () => setSaid(null) },
        { label: t('보러 가기'), onPress: () => { setSaid(null); router.push('/project/checkin'); } },
      ] : undefined} />
  );
}
