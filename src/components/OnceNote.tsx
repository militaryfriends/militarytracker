/**
 * 오늘 탭에서 한 번만 알리는 창(12/29) : 무료가 끝나 갈 때 · 끝난 뒤 · 체중 기록으로 목표 몸에 닿았을 때.
 * 무엇을 언제인지는 utils/onceNote.ts. 앱의 알림 창(showAlert)을 그대로 쓰고, 다른 창 · 운동 · 둘러보기 중이면 기다렸다가 다음에 띄운다.
 */
import { useEffect, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useGuideStore } from '../stores/guideStore';
import { useLockStore } from '../stores/lockStore';
import { anyPopup } from '../stores/popupStore';
import { getOfferings } from '../services/billingService';
import { didInTrial } from '../services/didNow';
import { ledgerNow, wroteNow } from '../services/nudgeLedger';
import { arrivedTag, loadOnce, markOnce } from '../services/onceNote';
import { sawMyDoc } from '../services/session';
import { PRODUCTS } from '../config/entitlements';
import { showAlert } from '../utils/alert';
import { withDeadline } from '../utils/deadline';
import { onceNote } from '../utils/onceNote';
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
const PRICE_WAIT_MS = 2500;

/** 목표 몸에 닿아 있는 내 프로젝트의 지금. 구독이 끝나 멈춘 사람에게는 말하지 않는다 */
function arrivedNow(uid: string) {
  const { project: p, checkins, weights } = useAppStore.getState();
  const u = useAuthStore.getState().user;
  if (!p || p.userId !== uid || p.status !== 'active' || !(u?.role === 'admin' || isProSub(normalizeSub(u?.sub)))) return null;
  const now = projectNow(p, checkins, weights);
  return now.reached ? { p, now, checkins: checkins.filter((c) => c.projectId === p.id && !!c.reportId && c.createdAt > p.startedAt).length } : null;
}

const free = (path: string, uid: string): boolean => {
  const st = useAppStore.getState();
  return path === '/tabs/home' && useAuthStore.getState().user?.uid === uid && !useAuthStore.getState().hydrating
    && !st.session && !st.summary && !anyPopup() && !useGuideStore.getState().tour && !useLockStore.getState().locked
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
    const later = () => { if (live && ++tries < AGAIN) timer = setTimeout(look, AGAIN_MS); };
    const look = async () => {
      // 다른 창이 떠 있으면 그 창을 닫자마자 또 띄우지 않는다. 다음에 오늘 탭에 왔을 때 다시 본다
      if (anyPopup()) return;
      if (!sawMyDoc(uid) || !free(path, uid)) { later(); return; }
      const saved = await loadOnce(uid);
      if (!saved || !live) return;
      const mine = normalizeSub(useAuthStore.getState().user?.sub);
      // 도착 축하는 장부에 묻는다. 돈 사실은 묻지 않고 적기만 한다
      const at = ledgerNow('cheer') ? null : arrivedNow(uid);
      const note = onceNote({ now: Date.now(), sub: mine, saved, arrived: at ? arrivedTag(at.p) : null });
      if (!note) return;
      let price: { price: string; yearly?: boolean; krw: boolean } | null = null;
      if (note.kind === 'soon') {
        const got = await withDeadline(getOfferings(), PRICE_WAIT_MS);
        const p = got.ok && got.value[0] !== PRODUCTS[0] ? got.value.find((x) => x.id === listedProductId(mine.productId) && !x.unavailable) : undefined;
        if (p) price = { price: p.price, yearly: p.yearly, krw: p.currency === 'KRW' };
      }
      if (!live || !free(path, uid)) return;
      void markOnce(uid, { [note.kind]: note.tag });
      wroteNow(note.kind === 'arrived' ? 'cheer' : 'money');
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
          // 답하지 않으면 끝나는 나라(한국 구글)에서 '안 쓰실 거면 취소하세요'까지 말하면 꼭 취소해야 하는 줄 안다
          t(price?.krw && mine.source === 'android' ? '답하신 뒤에 마음이 바뀌시면 {by}까지 취소하시면 돼요.' : '안 쓰실 거면 {by}까지 취소하시면 결제되지 않아요.', { by: deadlineLabel(new Date(note.cancelBy)) }),
        ].filter(Boolean).join('\n'), [
          { text: '취소하는 곳 보기', onPress: () => router.push('/subscribe') },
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
    };
    timer = setTimeout(look, SETTLE_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [uid, onboarded, path, wake, rawSub, weights, router]);

  // 다른 화면으로 갔거나 계정이 바뀌면 거둔다
  useEffect(() => () => setArrived(null), [uid, path]);

  return <ArrivedSheet at={arrived} onClose={() => setArrived(null)} onMore={() => { setArrived(null); router.push('/project/checkin'); }} />;
}
