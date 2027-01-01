/**
 * 오늘 탭에서 한 번만 알리는 창(12/29) : 무료가 끝나 갈 때 · 해지한 뒤 · 끝난 뒤 · 체중 기록으로 목표 몸에 닿았을 때.
 * 무엇을 언제인지는 utils/onceNote.ts. 앱의 알림 창(showAlert)을 그대로 쓰고, 다른 창 · 운동 · 둘러보기 중이면 기다렸다가 띄운다.
 * 알릴 것이 있으면 오늘 탭에 오자마자 자리를 잡아(popupUp) 코치의 매일 인사보다 먼저 뜬다. 인사는 다음에 왔을 때 한다.
 */
import { useEffect, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useGuideStore } from '../stores/guideStore';
import { useLockStore } from '../stores/lockStore';
import { otherPopup, popupUp } from '../stores/popupStore';
import { getOfferings } from '../services/billingService';
import { didInTrial } from '../services/didNow';
import { ledgerNow, wroteNow } from '../services/nudgeLedger';
import { arrivedTag, loadOnce, markOnce } from '../services/onceNote';
import { sawMyDoc } from '../services/session';
import { PRODUCTS, keepPriceOf } from '../config/entitlements';
import { localDate } from '../services/workoutService';
import { showAlert } from '../utils/alert';
import { withDeadline } from '../utils/deadline';
import { onceMaybe, onceNote, type OnceSaved } from '../utils/onceNote';
import { deadlineLabel } from '../utils/subNotice';
import { isProSub, normalizeSub } from '../utils/subscription';
import { listedProductId } from '../utils/waitlistOffer';
import { celebrate } from '../ui';
import { fmtDate, t } from '../i18n';
import { ArrivedSheet, type Arrived } from './ArrivedSheet';
import { projectNow } from './body/progress';

const SETTLE_MS = 1200;
const AGAIN_MS = 2000;
const AGAIN = 5;
/** 다른 창(코치 인사 등)이 먼저 떠 있으면 물러날 때까지 더 기다린다 */
const AGAIN_BUSY = 12;
const PRICE_WAIT_MS = 2500;

/** 목표 몸에 닿아 있는 내 프로젝트의 지금. 구독이 끝나 멈춘 사람에게는 말하지 않는다 */
function arrivedNow(uid: string) {
  const { project: p, checkins, weights } = useAppStore.getState();
  const u = useAuthStore.getState().user;
  if (!p || p.userId !== uid || p.status !== 'active' || !(u?.role === 'admin' || isProSub(normalizeSub(u?.sub)))) return null;
  const now = projectNow(p, checkins, weights);
  return now.reached ? { p, now, checkins: checkins.filter((c) => c.projectId === p.id && !!c.reportId && c.createdAt > p.startedAt).length } : null;
}

const free = (path: string, uid: string, held: boolean): boolean => {
  const st = useAppStore.getState();
  return path === '/tabs/home' && useAuthStore.getState().user?.uid === uid && !useAuthStore.getState().hydrating
    && !st.session && !st.summary && !otherPopup(held) && !useGuideStore.getState().tour && !useLockStore.getState().locked
    && !Keyboard.isVisible() && (AppState.currentState ?? 'active') === 'active';
};

export function OnceNote() {
  const path = usePathname();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const uid = user?.uid;
  const onboarded = !!user?.onboardingDone;
  const rawSub = user?.sub;
  const weights = useAppStore((s) => s.weights);
  const [wake, setWake] = useState(0);
  const [arrived, setArrived] = useState<Arrived | null>(null);
  useEffect(() => {
    const l = AppState.addEventListener('change', (st) => { if (st === 'active') setWake((n) => n + 1); });
    return () => l.remove();
  }, []);

  // 무료 기간이었다는 것을 적어 둔다 : 끝난 뒤에는 결제된 적이 있는지 구독 정보만으로 알 수 없다
  const sub = normalizeSub(rawSub);
  const trialEnd = sub.status === 'trial' ? sub.expiresAt : null;
  useEffect(() => { if (uid && trialEnd) void markOnce(uid, { trialEnd }); }, [uid, trialEnd]);

  useEffect(() => {
    if (!uid || !onboarded || path !== '/tabs/home') return;
    let live = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    let busy = 0;
    let wait = false;
    // 잡아 둔 자리. 보여 줬거나 알릴 것이 없으면 바로 놓는다
    let seat: (() => void) | null = null;
    const drop = () => { seat?.(); seat = null; };
    const later = () => { if (live && ++tries < AGAIN) timer = setTimeout(look, AGAIN_MS); else drop(); };
    const ask = (saved: OnceSaved) => {
      // 도착 축하와 해지 이유 부탁은 장부에 묻는다. 돈 사실은 묻지 않고 적기만 한다
      const at = ledgerNow('cheer') ? null : arrivedNow(uid);
      return { at, o: { now: Date.now(), sub: normalizeSub(useAuthStore.getState().user?.sub), saved, arrived: at ? arrivedTag(at.p) : null, leave: !ledgerNow('offer') } };
    };
    void loadOnce(uid).then((saved) => { if (live && saved && !otherPopup(false) && onceMaybe(ask(saved).o)) seat = popupUp(); });
    const look = async () => {
      // 다른 창이 떠 있으면 물러날 때까지 기다리고, 닫자마자 또 띄우지 않게 한 번 더 쉰다
      if (otherPopup(!!seat)) { wait = true; if (live && ++busy < AGAIN_BUSY) timer = setTimeout(look, AGAIN_MS); else drop(); return; }
      if (wait) { wait = false; timer = setTimeout(look, AGAIN_MS); return; }
      if (!sawMyDoc(uid) || !free(path, uid, !!seat)) { later(); return; }
      const saved = await loadOnce(uid);
      if (!live) return;
      if (!saved) { drop(); return; }
      const { at, o } = ask(saved);
      const mine = o.sub;
      const note = onceNote(o);
      // 끝난 날은 지났는데 서버가 아직 새 상태를 안 줬다 : 조금 더 기다린다
      if (!note) { if (onceMaybe(o)) later(); else drop(); return; }
      let price: { price: string; yearly?: boolean; krw: boolean } | null = null;
      let keep: ReturnType<typeof keepPriceOf> = null;
      if (note.kind === 'soon') {
        const got = await withDeadline(getOfferings(), PRICE_WAIT_MS);
        const p = got.ok && got.value[0] !== PRODUCTS[0] ? got.value.find((x) => x.id === listedProductId(mine.productId) && !x.unavailable) : undefined;
        if (got.ok) keep = keepPriceOf(mine.productId, got.value, localDate());
        if (p) price = { price: p.price, yearly: p.yearly, krw: p.currency === 'KRW' };
      }
      if (!live) return;
      if (!free(path, uid, !!seat)) { drop(); return; }
      void markOnce(uid, { [note.kind]: note.tag });
      wroteNow(note.kind === 'arrived' ? 'cheer' : note.kind === 'left' ? 'offer' : 'money');
      if (note.kind === 'arrived') {
        celebrate();
        setArrived(at);
      } else if (note.kind === 'soon') {
        const date = fmtDate(new Date(note.endMs), { month: 'long', day: 'numeric' });
        // 회원이 직접 한 것을 기록에서 세어 한 줄. 적게 했거나 다 알지 못하면 줄이 없다
        const did = didInTrial();
        const made = !did ? '' : did.records > 0
          ? t('무료로 쓰시는 동안 운동 {n}번, 새 기록 {r}개를 남기셨어요.', { n: did.workouts, r: did.records })
          : t('무료로 쓰시는 동안 운동을 {n}번 하셨어요.', { n: did.workouts });
        showAlert(t('무료가 {date}에 끝나요', { date }), [
          made && made + '\n',
          price?.krw && mine.source === 'android' ? t(price.yearly ? '계속 쓰겠다고 답하셨을 때만 그 뒤로 1년마다 {price} 결제돼요.' : '계속 쓰겠다고 답하셨을 때만 그 뒤로 매월 {price} 결제돼요.', { price: price.price })
            : price?.krw ? t(price.yearly ? '계속 쓰시면 그 뒤로 1년마다 {price}이에요.' : '계속 쓰시면 그 뒤로 매월 {price}이에요.', { price: price.price })
            // 스토어가 따로 묻지 않는 나라는 가만히 있으면 결제된다
            : price ? t(price.yearly ? '그 뒤로는 1년마다 {price} 자동 결제예요.' : '그 뒤로는 매월 {price} 자동 결제예요.', { price: price.price }) : t('그 뒤로는 자동 결제로 이어져요.'),
          // 구독 화면과 같은 말로 : 여기는 '자동 결제', 저기는 '답하지 않으면 결제 없이 끝나요'라 반대로 읽혔다(12/29 검수)
          price?.krw ? t(mine.source === 'android' ? '그 전에 스토어가 물어봐요. 답하지 않으면 결제 없이 끝나요.' : '결제 전에 스토어가 계속할지 물어봐요.') : '',
          // 끝나게 두면 잃는 것도 같이 말한다: 1월에 시작한 대기자는 무료가 끝나는 날이 값이 오르는 날이다(12/30, 취소 창과 같은 글)
          keep && '\n' + (keep.raised
            ? t('이어 쓰시는 동안은 월 {now}원 그대로고,\n지금 새로 시작하면 월 {price}원이에요.', { now: keep.now, price: keep.price })
            : t('이어 쓰시는 동안은 월 {now}원 그대로고,\n{from}부터 새로 시작하면 월 {price}원이에요.', { now: keep.now, from: fmtDate(`${keep.from}T00:00:00`, { month: 'long', day: 'numeric' }), price: keep.price })) + '\n',
          // 답하지 않으면 끝나는 나라(한국 구글)에서 '안 쓰실 거면 취소하세요'까지 말하면 꼭 취소해야 하는 줄 안다
          t(price?.krw && mine.source === 'android' ? '답하신 뒤에 마음이 바뀌시면 {by}까지 취소하시면 돼요.' : '안 쓰실 거면 {by}까지 취소하시면 결제되지 않아요.', { by: deadlineLabel(new Date(note.cancelBy)) }),
        ].filter(Boolean).join('\n'), [
          { text: '취소하는 곳 보기', onPress: () => router.push('/subscribe') },
          { text: '확인', main: true },
        ]);
      } else if (note.kind === 'left') {
        // 해지를 되돌리라는 말도, 잃는 것도 적지 않는다 : 해지가 됐다는 것과 언제까지 쓰는지만
        showAlert('해지가 예약됐어요', [
          t('{date}까지는 그대로 쓰시면 되고, 더 결제되지 않아요.', { date: fmtDate(new Date(note.endMs), { month: 'long', day: 'numeric' }) }),
          t('어떤 점이 아쉬우셨는지 알려 주시면 운영자가 직접 읽을게요.'),
        ].join('\n\n'), [
          { text: '이유 알려 주기', onPress: () => router.push('/leave-why') },
          { text: '확인', main: true },
        ]);
      } else {
        const running = useAppStore.getState().project?.status === 'active';
        showAlert(note.unpaid ? '무료 기간이 끝났어요' : '구독이 끝났어요', [
          note.unpaid ? t('결제된 돈은 없어요.') : '',
          t('기록은 그대로 있고, 운동 · 식단 기록은 계속 무료예요.'),
          running ? t('맞춤 프로젝트는 멈춰 있고, 다시 구독하시면 이어져요.') : '',
        ].filter(Boolean).join('\n'), [
          { text: '구독 화면 보기', onPress: () => router.push('/subscribe') },
          { text: '무료로 계속 쓰기', main: true },
        ]);
      }
      drop();
    };
    timer = setTimeout(look, SETTLE_MS);
    return () => { live = false; clearTimeout(timer); drop(); };
  }, [uid, onboarded, path, wake, rawSub, weights, router]);

  // 다른 화면으로 갔거나 계정이 바뀌면 거둔다
  useEffect(() => () => setArrived(null), [uid, path]);

  return <ArrivedSheet at={arrived} onClose={() => setArrived(null)} onMore={() => { setArrived(null); router.push('/project/checkin'); }} />;
}
