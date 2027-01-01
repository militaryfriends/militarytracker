import { analyzeBody } from '../src/utils/bodyAnalysis';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, TextInput, StyleSheet, ActivityIndicator, Platform, Linking,
} from 'react-native';
import { Text } from '../src/components/Text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { targetPlanOf } from '../src/components/body/TargetPanel';
import { colors, themed, useThemeMode } from '../src/theme';
import { Screen, TopBar, Body, SectionLabel, GhostBtn, PrimaryBtn, useSafeBack } from '../src/components/ui';
import { showAlert } from '../src/utils/alert';
import { askSupport } from '../src/utils/contact';
import { useAuthStore } from '../src/stores/authStore';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { DEFAULT_PRODUCTS, INVITE_CODE_IN_APP, PRODUCTS, TRIAL_DAYS, keepPriceOf, priceRiseOf, NO_CARD_TRIAL, PRO_NAME, LEGAL, COACH_PER_DAY, isMaxProduct, isYearlyProduct, premiumTrialOf, type SubProduct } from '../src/config/entitlements';
import { COFFEE_KRW, yearlyMath } from '../src/utils/pricing';
import { planPick } from '../src/utils/planPick';
import {
  purchase, restore, startTrial, redeemPromo, canPurchase, getOfferings, manageSubscriptionUrl, openManageSubscription,
  startWaitlistOffer, checkOfferUsed, maxWaitFor, bonusTaken, saveBonus, takeEventMonth, openAppleCode, type AppleCode,
  BillingUnavailable, PromoError, EmailUnverified, STORE_BILLING_READY,
} from '../src/services/billingService';
import { resendVerification } from '../src/services/authService';
import { setOfferPage } from '../src/services/session';
import { auth } from '../src/services/firebase';
import { SUB_STATUS_LABEL, fromOtherStore, isProSub, isStoreSub, subPhase } from '../src/utils/subscription';
import { BUY_WAITING, OFFER_LABEL, SIGNUP_ASK_UNTIL, askedBuyKey, byInviteCode, codeNeedsCard, listedProductId, noSignupKey, waitlistOffer } from '../src/utils/waitlistOffer';
import type { MaxWaitDeal } from '../src/utils/maxWait';
import { useFreeOffer } from '../src/services/offerUsed';
import { EVENT_CODE, bonusStep, cancelEndsAt, codeBox, eventOn, iosEvent, linkCode } from '../src/utils/eventBonus';
import { dropCode, heldCode, holdCode } from '../src/services/codeWait';
import { EventBonus } from '../src/components/EventBonus';
import { EventCode } from '../src/components/EventCode';
import type { Subscription } from '../src/types';
import { useAppStore } from '../src/stores/appStore';
import { projectNow } from '../src/components/body/progress';
import { AvatarView } from '../src/components/body/AvatarView';
import { PlanTag } from '../src/components/PlanMark';
import { coordOf } from '../src/components/body/avatar3d/morph';
import { useNowBody } from '../src/components/body/nowBody';
import { nextCardOf } from '../src/components/body/NextBody';
import { kg } from '../src/components/body/format';
import { calcBodyStats } from '../src/utils/body';
import { PressableScale, PRESS_SCALE, TYPE } from '../src/ui';
import { CancelButton } from '../src/components/CancelButton';
import { CancelPeek } from '../src/components/CancelPeek';
import { CoachHead } from '../src/components/CoachHead';
import { PayCoach, type PayAsk } from '../src/components/PayCoach';
import { useScreenSize } from '../src/ui/screenSize';
import { WaitlistPhoneSheet } from '../src/components/WaitlistPhone';
import { useLeave } from '../src/components/LeaveSheet';
import { LeaveWhyRow } from '../src/components/LeaveWhyRow';
import { fmtDate, fmtNum, t } from '../src/i18n';
import { SaveTimeout, localDate } from '../src/services/workoutService';
import { startFree } from '../src/services/freeStart';

type Busy = null | 'buy' | 'trial' | 'promo' | 'restore' | 'waitlist' | 'bonus';

/** 구독하면 열리는 것 — 한 줄씩, 그 사람의 숫자로(검수 3-1). 코치 횟수는 서버 한도(quota.ts)와 같아야 한다 */
/** 맨 아래 약관 링크 — 글자가 12pt 라 위아래로 넉넉히(48dp), 둘이 붙어 있어 옆은 좁게 */
const LEGAL_SLOP = { top: 16, bottom: 16, left: 6, right: 6 };

const PITCH = (days?: number, kcal?: number): [string, string][] => [
  ['매일 할 운동', t('내 몸 · 장소 · 주 {v}일에 맞춘 분할과 세트', { v: days ?? 3 })],
  ['매일 먹을 것', kcal ? t('하루 {n}kcal을 끼니마다 g 단위로', { n: kcal.toLocaleString('ko-KR') }) : '하루 칼로리를 끼니마다 g 단위로'],
  ['물어보면 답하는 코치', t('내 기록을 보고, 하루 {a}번', { a: COACH_PER_DAY.premium })],
  ['4주마다 체크인', '체중을 넣으면 지금 몸이 바뀝니다'],
];

type Col = 'free' | 'premium' | 'max';
/**
 * 요금제 비교표(12/15 클라 요청 — 결제 화면엔 세 개 나란히). 무료 · 프리미엄 · 맥스 칸, 고른 칸이 밝아진다.
 * 칸 값: true = 됨, false = 안 됨, 글자 = 그 값. 코치 횟수는 서버 한도와 같게(COACH_PER_DAY).
 */
const ROWS = (): [string, [boolean | string, boolean | string, boolean | string]][] => [
  ['종목별 자세 영상 · 정석 루틴', [true, true, true]],
  ['운동 · 식단 · 체중 기록', [true, true, true]],
  ['내 변화 프로젝트(예상 몸 · 4주 체크인)', [false, true, true]],
  ['맞춤 운동 플랜 · AI 식단', [false, true, true]],
  ['AI 코치', [false, t('하루 {n}회', { n: COACH_PER_DAY.premium }), t('하루 {n}회', { n: COACH_PER_DAY.max })]],
  ['비타민 · 무기질 상세', [false, true, true]],
  ['워치 · 건강 앱 연동', [false, true, true]],
  ['사진으로 칼로리 추정', [false, false, true]],
];

/** 무료로 쓰는 길도 결제 버튼 바로 아래에 같은 크기로 — 고르는 것은 회원이다(12/29 대표 "우리는 선택지를 준다는 걸 명시") */
function FreeChoice({ onPress, first, busy }: { onPress: () => void; first: boolean; busy: boolean }) {
  useThemeMode();
  return (
    <>
      <PressableScale style={s.freeBtn} onPress={onPress} disabled={busy} dimDisabled={false} accessibilityRole="button">
        {busy ? <ActivityIndicator color={colors.ink} /> : <Text style={s.freeBtnTxt}>{first ? '무료로 시작하기' : '무료로 계속 쓰기'}</Text>}
      </PressableScale>
      <Text style={s.trialNote}>루틴과 운동 · 식단 기록은 무료예요</Text>
    </>
  );
}

function PlanTable({ products, picked, current, onPick, selectable, recommend }: {
  products: SubProduct[];
  picked: string;
  /** 지금 쓰는 요금제 — '지금' 표시. 쓰는 주기와 다른 쪽을 보고 있으면 없다 */
  current: Col | null;
  onPick: (id: string) => void;
  /** 결제할 수 있을 때만 칸을 고를 수 있다 */
  selectable: boolean;
  /** 처음 고르는 사람에게 '강력 추천'을 단다 — 우리가 권하는 것은 더 비싼 맥스가 아니라 프리미엄이다(12/25 대표) */
  recommend: boolean;
}) {
  useThemeMode();
  const prem = products.find((p) => !isMaxProduct(p.id)) ?? PRODUCTS[0];
  const max = products.find((p) => isMaxProduct(p.id)) ?? PRODUCTS[1];
  // 실제로 내는 금액을 크게, 월로 나눈 값은 그 아래 작게(12/25) — '₩13,250/월'을 보고 눌렀는데 ₩159,000 이 나간다고 느끼지 않게.
  // 애플도 청구되는 금액이 가장 잘 보여야 한다고 안내한다(developer.apple.com/app-store/subscriptions)
  const perMonth = (p?: SubProduct) => (p?.yearly && p.currency === 'KRW' && p.amount
    ? t('월 {price}꼴', { price: `₩${fmtNum(Math.floor(p.amount / 12))}` }) : null);
  const cols: { key: Col; name: string; price: string; id?: string; off?: boolean; year?: boolean; month?: string | null }[] = [
    { key: 'free', name: '무료', price: '₩0' },
    { key: 'premium', name: 'PREMIUM', price: prem.price, id: prem.id, off: prem.unavailable, year: prem.yearly, month: perMonth(prem) },
    // 스토어에 없는 맥스는 칸을 만들지 않는다 — '준비 중'인 상품을 가격과 함께 보이면 심사에서 걸린다(Apple 2.1(b)). 이미 맥스를 쓰는 사람에게는 보인다
    ...(max.unavailable && current !== 'max' ? [] : [{ key: 'max' as const, name: 'MAX', price: max.price, id: max.id, off: max.unavailable, year: max.yearly, month: perMonth(max) }]),
  ];
  const hasMax = cols.some((c) => c.key === 'max');
  // 견줄 유료 칸이 둘일 때만. 다른 칸에도 같은 높이의 빈 줄을 두어 이름이 나란하다(보통 빈칸은 한 줄 글자에서 높이가 0이 된다)
  const bestOf = (c: (typeof cols)[number]) => (recommend && hasMax ? (c.key === 'premium' && !!prem.best ? '강력 추천' : '\u00a0') : null);
  const on = (c: (typeof cols)[number]) => !!c.id && c.id === picked;
  const pick = (c: (typeof cols)[number]) => {
    if (!selectable || !c.id || c.off || c.key === current) return;
    onPick(c.id);
  };
  return (
    <View style={s.table} accessibilityRole="none">
      <View style={s.tRow}>
        <View style={s.tLabelCell} />
        {cols.map((c) => (
          <PressableScale key={c.key} haptic="select" dimDisabled={false} disabled={!selectable || !c.id || c.off || c.key === current}
            style={[s.tHead, on(c) && s.tColOn]} onPress={() => pick(c)}
            accessibilityRole="button" accessibilityState={{ selected: on(c), disabled: !c.id || !!c.off }}
            accessibilityLabel={[bestOf(c)?.trim() ? t('강력 추천') : '', t('{name} {price}', { name: c.name, price: c.price })].filter(Boolean).join(', ')}>
            {bestOf(c) ? <Text style={s.tBest} numberOfLines={1} adjustsFontSizeToFit>{bestOf(c)}</Text> : null}
            <View style={s.tMark}>{c.key === 'free' ? <Text style={s.tName}>{c.name}</Text> : <PlanTag plan={c.key} size={10.5} />}</View>
            <Text style={[s.tPrice, on(c) && s.tNameOn]} numberOfLines={1} adjustsFontSizeToFit>{c.price}</Text>
            <Text style={s.tPer}>{c.key === 'free' ? ' ' : c.off ? '준비 중' : c.year ? '/년' : '/월'}</Text>
            {c.month && !c.off ? <Text noTr style={s.tPer}>{c.month}</Text> : null}
            {c.key === current ? <Text style={s.tNow}>지금</Text> : null}
          </PressableScale>
        ))}
      </View>
      {ROWS().filter(([, vals]) => hasMax || vals[0] || vals[1]).map(([label, vals]) => (
        <View key={label} style={s.tRow}>
          <View style={s.tLabelCell}><Text style={s.tLabel}>{label}</Text></View>
          {vals.slice(0, cols.length).map((v, i) => (
            <PressableScale key={i} haptic={false} scaleTo={1} dimDisabled={false} disabled={!selectable || !cols[i].id}
              style={[s.tCell, on(cols[i]) && s.tColOn]} onPress={() => pick(cols[i])} accessibilityRole="text">
              {v === true ? <Text style={[s.tYes, on(cols[i]) && s.tNameOn]}>✓</Text>
                : v === false ? <Text style={s.tNo}>-</Text>
                : <Text style={[s.tVal, on(cols[i]) && s.tNameOn]}>{v}</Text>}
            </PressableScale>
          ))}
        </View>
      ))}
      {hasMax ? <Text style={s.tFoot}>사진 칼로리는 사진으로 어림한 추정값이에요. 먹은 양 · 조리법에 따라 실제와 다를 수 있어요.</Text> : null}
    </View>
  );
}

export default function SubscribeScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack();
  const { f, project, tkg, tm, redo, plan: planQ, code: codeQ } = useLocalSearchParams<{ code?: string; redo?: string; f?: string; project?: string; tkg?: string; tm?: string; plan?: string }>();
  const analysis = useAppStore((st) => st.analysis);
  // O8 에서 고른 프로젝트 — 위에 요약을 보여 주고, 구독이 되면 바로 프로젝트를 시작한다
  // 카드는 입력으로 다시 계산한다(프로젝트 화면 · 서버와 같은 값) — 저장된 옛 분석에도 카드 4장이 있다
  const chosen = useMemo(() => {
    if (f !== 'body_project' || !project || !analysis) return null;
    try {
      // 내 목표(무게 · 기간)로 고른 경우 — 같은 엔진으로 그 목표 카드를 다시 만든다
      if (tkg || tm) {
        const plan = targetPlanOf(analysis, { ...(tkg ? { kg: Number(tkg) } : {}), ...(tm ? { months: Number(tm) } : {}) });
        if (plan) return plan.card.fit?.block ? null : plan.card;
      }
      // 시작할 수 없는 카드(저체중 감량 · 15~17세 최대 감량)는 결제 뒤 바로 시작하지 않는다 — 서버도 거절한다
      const c = analyzeBody(analysis.input).projects.find((p) => p.id === project) ?? null;
      return c?.fit?.block ? null : c;
    } catch {
      return null;
    }
  }, [f, project, tkg, tm, analysis]);
  const startQ = `project=${chosen?.id ?? ''}${tkg ? `&tkg=${tkg}` : ''}${tm ? `&tm=${tm}` : ''}`;
  // 위 3D · 한 줄에 쓸 목표 — 고른 카드 → 진행 중 프로젝트 → 내가 고른(추천) 카드 순(검수 3-1)
  const profile = useAppStore((st) => st.profile);
  const weights = useAppStore((st) => st.weights);
  const bodyProject = useAppStore((st) => st.project);
  const checkins = useAppStore((st) => st.checkins);
  const now = useNowBody();
  const target = useMemo(() => {
    if (chosen) return { name: chosen.name, months: chosen.months, end: chosen.end };
    if (bodyProject && (bodyProject.status === 'active' || bodyProject.status === 'paused')) {
      // 다 끝낸 프로젝트면 다음 몸을 — '72.1kg → 72.1kg, 이 몸까지'가 됐다(12/29)
      const n = projectNow(bodyProject, checkins, weights);
      const nx = n.ended ? nextCardOf(bodyProject, { weightKg: n.nowComp.fmKg + n.nowComp.ffmKg, bfPct: n.nowComp.bfPct }) : null;
      if (nx) return { name: nx.name, months: nx.months, end: nx.end };
      return { name: bodyProject.name, months: bodyProject.months, end: bodyProject.end };
    }
    if (!analysis) return null;
    try {
      const cards = analyzeBody(analysis.input).projects;
      const c = cards.find((x) => x.strategy === profile?.strategy && !x.fit?.block) ?? cards.find((x) => x.recommended) ?? cards[0];
      return c ? { name: c.name, months: c.months, end: c.end } : null;
    } catch {
      return null;
    }
  }, [chosen, bodyProject, analysis, profile?.strategy, checkins, weights]);
  // 방금 고른 카드가 있으면 그 카드의 칼로리 — 앞 화면은 1,780인데 여기서는 지금 프로필로 계산한 2,200이 나왔다(12/29)
  const dayKcal = chosen?.nutrition.kcal ?? calcBodyStats(profile, weights, bodyProject)?.kcal;
  // 멈춘 프로젝트로 돌아온 사람 — '9개월 · 56.6kg → 52.5kg'만 보이면 9개월을 새로 하는 줄 안다(12/24 검수)
  const resumePct = useMemo(() => {
    if (chosen || !bodyProject || (bodyProject.status !== 'active' && bodyProject.status !== 'paused')) return null;
    const n = projectNow(bodyProject, checkins, weights);
    return n.ended || n.pct <= 0 ? null : n.pct;
  }, [chosen, bodyProject, checkins, weights]);
  const patchUser = useAuthStore((s) => s.patchUser);
  const user = useAuthStore((s) => s.user);
  const [leaving, setLeaving] = useState(false);
  /** 결제하지 않고 무료로 — 목표 몸을 고르던 사람은 그 방향으로 프로필을 남기고 오늘 탭으로, 쓰던 사람은 보던 화면으로 */
  async function goFree() {
    if (leaving || busy) return;
    if (f !== 'body_project' || !analysis || !user) { goBack(); return; }
    setLeaving(true);
    try {
      await startFree(analysis, chosen ?? undefined, redo === '1');
      router.replace('/tabs/home');
    } catch (e) {
      showAlert('저장하지 못했어요', e instanceof SaveTimeout ? '인터넷 연결이 끊겨 저장하지 못했어요. 연결되면 다시 시도해 주세요.' : '연결을 확인하고 다시 시도해 주세요.');
    } finally {
      setLeaving(false);
    }
  }
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const { sub, pro, max, plan, left } = useEntitlement();
  // 프리미엄(스토어 구독)에서 맥스로 올리기 — 결제창 · 가격표를 그대로 쓰되 맥스만 고를 수 있다.
  // 다른 스토어에서 산 구독은 여기서 못 올린다(구독이 둘이 되어 돈이 두 번 나간다) — 버튼 대신 까닭을 적는다
  const elsewhere = fromOtherStore(sub, Platform.OS);
  const upgrade = pro && !max && !isAdmin && !elsewhere;
  // 결제 SDK 연결 전엔 가격표·구매·복원·코드 입력을 숨긴다 (심사 거절 사유)
  const storeReady = STORE_BILLING_READY && Platform.OS !== 'web';

  const { width } = useScreenSize();
  const avW = Math.round(Math.min(150, (Math.min(width, 480) - 48) / 2));
  // 요금제는 월간 하나(₩9,900). 스토어 가격을 받으면 그 값으로 바꿔 보여 준다
  const [products, setProducts] = useState<SubProduct[]>([...DEFAULT_PRODUCTS]);
  // 처음 고른 칸: 사진 기록에서 왔거나 ?plan=max · 프리미엄 사용자(올리기)면 맥스, 나머지는 모두 프리미엄 —
  // 14일 무료가 프리미엄에만 있어, 맥스로 열면 큰 버튼에서 무료 체험이 사라진다(12/25)
  const [tier, setTier] = useState<'premium' | 'max'>(
    f === 'photo_meal' || planQ === 'max' || (pro && !max) ? 'max'
      : 'premium',
  );
  // 연간 · 월간(12/16) — 어디서 열든 월간이 먼저 골라져 있다(12/25 대표). 연간은 스스로 고를 때만.
  // 목표 화면이 말하는 'PREMIUM 14일 무료 체험 후 월 9,900원'과도 같다. 연간이 있는 요금제에서만 고르게 한다.
  // 프리미엄을 쓰는 사람은 자기 주기로 연다 — 월간을 내는데 '지금' 칸에 연간 가격이 보였다(12/25)
  // 구독 정보가 화면보다 늦게 오기도 해서(앱을 막 켠 때) 처음 값을 굳히지 않는다 — 사람이 누른 뒤에는 누른 대로
  const [periodTap, setYearlyPick] = useState<boolean | null>(null);
  const yearlyPick = periodTap ?? (pro && isYearlyProduct(sub.productId));
  // 이용 중인 사람에게 할 말은 남은 날보다 날짜로 — 그날 결제되는지, 끝나는지(utils/subscription.ts subPhase)
  const phase = subPhase(sub);
  // 아이폰 — 무료 체험을 이미 쓴 App Store 계정은 대기자 혜택으로 시작할 수 없다. 일반 구독은 할 수 있게 연다(12/25 — 버튼이 하나도 없었다)
  const wl = useFreeOffer(sub, pro);
  // 고를 것이 있는 사람에게만 — 이미 쓰는 사람 · 무료 자격에는 자기 주기의 값만 보이고, 쓰는(받을) 칸이 밝다(12/25)
  const choosing = !wl && (!pro || upgrade);
  // 표의 두 칸 · 살 상품 · [연간 · 월간]을 둘 자리 — 경우가 많이 겹쳐 화면 밖에서 정하고 모두 시험한다(utils/planPick.ts)
  const pick = planPick({ products, store: storeReady, sub, pro, max, upgrade, here: !isAdmin && !elsewhere, choosing, tier, yearly: yearlyPick });
  const { product: pickedProduct, period, toggle } = pick;
  const picked = pickedProduct.id;
  const BuyBtn = upgrade && !period ? GhostBtn : PrimaryBtn;
  const setPicked = (id: string) => {
    setTier(isMaxProduct(id) ? 'max' : 'premium');
    // 연간이 맥스에만 있을 때 프리미엄으로 돌아오면 월간으로 — 고르는 줄이 사라졌는데 맥스 칸에 연간 가격이 남지 않게
    if (!isMaxProduct(id) && toggle !== 'both') setYearlyPick(null);
  };
  // 무료 기간 중인 사람에게도 끝난 뒤 낼 가격을 스토어 값으로 보여 준다(12/25) — 맥스라 살 것이 없어도 상품을 받는다
  const inTrial = pro && sub.status === 'trial';
  useEffect(() => {
    if (!storeReady || (max && !inTrial && !isStoreSub(sub))) return;
    let alive = true;
    getOfferings().then((list) => {
      if (!alive) return;
      setProducts(list);
      // 고른 칸이 스토어에 아직 없으면(맥스 콘솔 등록 전) 살 수 있는 칸으로
      const live = list.filter((p) => !p.yearly && !p.unavailable);
      setTier((cur) => (live.some((p) => isMaxProduct(p.id) === (cur === 'max')) ? cur : live[0] && isMaxProduct(live[0].id) ? 'max' : cur === 'max' && !live.length ? cur : 'premium'));
    }).catch(() => {});
    return () => { alive = false; };
  }, [storeReady, max, inTrial, sub.source]);
  // 12/16 지인 배포: 앱에서도 초대 코드 칸을 연다(INVITE_CODE_IN_APP — 1.1.3 심사 전에 끈다)
  // 2027-01-01 부터 코드는 무료 자격까지만 — 결제 수단을 등록해야 시작된다. 무료를 이미 받은 사람은 더 넣을 것이 없어 칸을 숨긴다
  const codeCard = codeNeedsCard();
  // 2027-01-01 인스타 10만 이벤트: 안드로이드는 앱 안에서도 넣고, 이미 쓰는 사람에게도 보인다.
  // 1/1 저녁 대표: 인스타에서 코드를 보고 손으로 친다. 안드로이드는 이 칸에, 아이폰은 애플의 입력 창에(utils/eventBonus.ts iosEvent)
  const codeOpen = codeBox(sub, { os: Platform.OS, pro, admin: isAdmin }) || (INVITE_CODE_IN_APP && !pro && !(codeCard && sub.waitlist === 'claimed'));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  /** App Store 에서 받은 1개월을 서버에 아직 못 적었다 — 적힐 때까지 [1개월 더 받기]를 다시 보이지 않는다 */
  const [bonusSaving, setBonusSaving] = useState(false);
  const myBonus = bonusStep(sub, Platform.OS);
  const iosDeal = Platform.OS === 'ios' && storeReady ? iosEvent(sub, { pro, admin: isAdmin, used: !wl }) : null;
  /** 아이폰 — 열어 둔 애플 코드 입력 창(화면을 떠날 때 정리한다) */
  const appleCode = useRef<AppleCode | null>(null);
  const [appleOpened, setAppleOpened] = useState(false);
  useEffect(() => () => {
    void appleCode.current?.close().then((next) => { if (next) useAuthStore.getState().patchUser({ sub: next }); });
    appleCode.current = null;
  }, []);
  useEffect(() => {
    const uid = user?.uid;
    if (!uid || myBonus !== 'tap') return;
    let on = true;
    void bonusTaken(uid).then(async (got) => {
      if (!got || !on) return;
      setBonusSaving(true);
      const next = await saveBonus(uid);
      if (next && on) patchUser({ sub: next });
    });
    return () => { on = false; };
  }, [user?.uid, myBonus]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 방금 월간 ↔ 연간을 바꾸기로 한 상품 — 애플은 다음 결제일까지 옛 상품으로 알려 와, 적어 두지 않으면 바꾼 뒤에도 같은 버튼이 또 눌린다 */
  const [asked, setAsked] = useState<string | null>(null);

  // 카드 없는 서버 체험은 스토어 결제가 없을 때(웹 · 키 전)만 — 앱 결제가 열리면 스토어 무료 체험이 대신한다.
  // 2026-11-28 부터는 그것도 닫았다(NO_CARD_TRIAL) — 무료 기간도 결제 수단을 등록해야 시작한다
  const trialAvailable = NO_CARD_TRIAL && TRIAL_DAYS > 0 && !sub.trialUsed && !pro && !storeReady;
  const pickedName = isMaxProduct(pickedProduct.id) ? 'MAX' : 'PREMIUM';
  // 연간 환산 — 원화일 때만(다른 통화면 숫자를 나눠 보이지 않는다)
  const ym = pickedProduct.yearly && pickedProduct.currency === 'KRW' && pickedProduct.amount
    ? yearlyMath(pickedProduct.amount, pick.month[pick.tier].amount ?? 0) : null;
  // 올리기는 체험이 없다(이미 구독 중). 맥스도 없다(12/25 대표) — 콘솔에 옛 체험이 남아 있어도 맥스에 '무료'라고 쓰지 않는다
  const storeTrial = upgrade || isMaxProduct(pickedProduct.id) ? undefined : pickedProduct.trial;
  // 스토어에서 진짜 가격과 무료 여부를 받았다. 무료가 없는 사람에게 '오늘 결제된다'고 말해도 되는 때(12/29 검수: 무료를 이미 쓴 사람이 0원인 줄 안다)
  const priced = products[0] !== PRODUCTS[0];
  // 무료 체험은 프리미엄에만 단다(12/25 대표) — 맥스를 고른 사람에게 그렇게 말하고, 누르면 체험이 있는 프리미엄을 고른다.
  // 스토어가 이 사람에게 체험을 줄 때만 뜬다(이미 쓴 계정이면 값이 없다)
  const trialPremium = pro ? undefined : premiumTrialOf(products, pickedProduct);
  // 대기자 · 초대 코드의 무료 기간은 프리미엄 상품 그대로다 — 무료 뒤 가격도 프리미엄 값
  const premiumProduct = pick.month.premium;
  const manageUrl = manageSubscriptionUrl(sub.source, sub.productId);
  const { leave, sheet: leaveSheet } = useLeave();
  // 사전 신청(대기자) 무료 자격 — 스토어 결제창에서 결제 수단을 등록해야 무료 기간이 시작된다(2026-11-28)
  const offer = pro ? null : waitlistOffer(sub);
  // 이 App Store 계정으로 받을 수 있는지는 화면을 열 때 스토어에 조용히 묻는다 — "오늘은 0원"을 누른 뒤에 안 된다고 하지 않게
  useEffect(() => { if (offer && storeReady) void checkOfferUsed(sub); }, [offer, storeReady]);
  // 같은 말을 하는 '대기자 명단에 있으시네요!' 창이 이 화면 위에 또 뜨지 않게
  useEffect(() => { setOfferPage(true); return () => setOfferPage(false); }, []);
  const wlLabel = wl ? OFFER_LABEL[wl] : '';
  const lit = choosing ? picked : pick.cols[max ? 1 : 0].id;
  // 요금제를 고르기 바로 전에, 더 비싼 맥스가 꼭 필요한지부터 말해 준다(12/25 대표 — '진짜 사용자를 생각하는구나'). 맥스를 살 수 있을 때만.
  // '두 가지면 맥스'라는 말은 표(ROWS)에서 두 칸이 다른 줄과 같아야 한다(planGuide1225.test.ts)
  const guide = !choosing || pick.month.max.unavailable ? null
    : f === 'photo_meal' ? {
      title: '사진 칼로리는 MAX에만 있어요',
      txt: '음식 이름이나 바코드로 적는 건 무료로도 돼요. 사진까지 필요하실 때만 고르시면 돼요.',
    } : {
      title: upgrade ? '지금 쓰시는 PREMIUM이면 충분해요' : 'PREMIUM만 쓰셔도 충분해요',
      txt: t('MAX는 코치에게 하루 {n}번 넘게 묻거나, 사진으로 칼로리를 보고 싶은 분만 고르시면 돼요.', { n: COACH_PER_DAY.premium }),
    };
  // 출시가 → 정한 날부터 오르는 가격을 미리 말한다(12/25 대표). 날짜가 없으면 아무 말도 하지 않는다. 월간 프리미엄을 고른 때만
  const rise = choosing ? priceRiseOf(pickedProduct, localDate()) : null;
  const endDate = sub.expiresAt ? fmtDate(sub.expiresAt, {
    month: 'long', day: 'numeric', ...(new Date(sub.expiresAt).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}),
  }) : '';
  // 무료가 막 끝난 사람은 아직 아무 돈도 안 냈다 — '결제일'이라고 하면 돈이 나간 줄 안다(12/31)
  const checking = inTrial
    ? '무료 기간이 끝났어요. 이어 쓰기로 하셨는지 확인하고 있어요. 그동안 그대로 쓰시면 돼요.'
    : '결제일이 지나 갱신을 확인하고 있어요. 그동안 그대로 쓰시면 돼요.';
  const dayOf = (iso: string) => fmtDate(iso, { month: 'long', day: 'numeric' });
  /** 지금 취소하면 여기까지 — 아이폰에서 더 받은 1개월이 시작 전이면 그 1개월은 오지 않는다 */
  const cancelDate = cancelEndsAt(sub) === sub.expiresAt ? endDate : dayOf(cancelEndsAt(sub)!);
  const phaseText = phase === 'forever' ? '이용 기간에 제한이 없습니다.'
    : phase === 'checking' ? checking
    : phase === 'renews' ? t('다음 결제일은 {date}입니다.', { date: endDate })
    : phase === 'gift' ? t('{date}까지 쓸 수 있습니다. 자동 결제는 없습니다.', { date: endDate })
    : t('{date}까지 쓸 수 있습니다.', { date: endDate });
  // 맥스를 결제하는 사람이 프리미엄으로 내리는 길 — 아이폰은 App Store 구독 화면이 다 하고, 구글은 해지한 뒤 여기서 시작한다(12/25)
  const downHint = phase === 'renews' && isMaxProduct(sub.productId) && !elsewhere
    ? t(sub.source === 'ios'
      ? 'PREMIUM으로 바꾸실 때도 여기서 하시면 돼요. {date}까지는 MAX 그대로예요.'
      : 'PREMIUM으로 바꾸시려면 여기서 해지해 주세요. {date}까지는 MAX 그대로고, 그 뒤 이 화면에서 PREMIUM을 시작하시면 돼요.', { date: endDate })
    : null;
  // 무료 기간 중인 대기자가 MAX 월간으로 올릴 때의 값(12/30 대표, utils/maxWait.ts). 스토어에 그 혜택이 있을 때만 있다
  const [waitDeal, setWaitDeal] = useState<MaxWaitDeal | null>(null);
  /** 결제가 멈췄으면 값을 다시 받는다(값이 뜨기 전에 누른 사람, 12/31) */
  const [dealTry, setDealTry] = useState(0);
  useEffect(() => {
    let on = true;
    setWaitDeal(null);
    if (upgrade && (dealTry > 0 || products[0] !== PRODUCTS[0])) maxWaitFor(sub).then((d) => { if (on) setWaitDeal(d); }, () => {});
    return () => { on = false; };
  }, [upgrade, products, sub, dealTry]);
  const deal = upgrade && !period && isMaxProduct(pickedProduct.id) && !pickedProduct.yearly ? waitDeal : null;
  // 무료 기간이 끝나면 이어질 상품 — 스토어에서 가격을 받았을 때만(못 받으면 목록이 기본값 그대로다)
  const nextProduct = inTrial && products[0] !== PRODUCTS[0]
    ? products.find((p) => p.id === listedProductId(sub.productId) && !p.unavailable) : undefined;
  /** 답하지 않으면 결제 없이 끝나는 곳(한국 구글 플레이) */
  const playAsks = nextProduct?.currency === 'KRW' && sub.source === 'android';
  // 이메일로 확인이 안 되는 사람 — 신청할 때 적은 휴대폰 번호로(12/25 클라이언트)
  const [phoneOpen, setPhoneOpen] = useState(false);
  /** 결제창 바로 앞의 2D 코치 장면(12/31 대표) */
  const [payAsk, setPayAsk] = useState<PayAsk | null>(null);
  // 화면을 떠난 뒤에 결제가 끝나 다른 화면에서 이동 · 알림이 뜨지 않게
  const alive = useRef(true);
  /** 결제창이 '이미 구독 중'이라고 답해 그 구독을 붙였다 — 새로 시작했다고 말하지 않는다 */
  const attached = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  /** 결제 · 복원에서 막힌 사람이 그 자리에서 물어볼 길(12/26 대표). 화면에 보인 안내 글만 메일 본문에 담긴다 */
  function stuck(m: string) {
    showAlert('안내', m, [
      { text: '문의하기', onPress: () => askSupport('밀리터리트래커 결제 문의', m) },
      { text: '확인' },
    ]);
  }

  function fail(e: unknown, fallback: string) {
    if (e instanceof EmailUnverified) {
      showAlert('이메일 인증 필요', t('{message}\n인증 후 앱으로 돌아와 다시 눌러주세요.', { message: e.message }), [
        { text: '닫기', style: 'cancel' },
        {
          text: '인증 메일 다시 보내기',
          onPress: () => resendVerification()
            .then(() => showAlert('발송 완료', '받은 메일함(스팸함 포함)을 확인해주세요.'))
            .catch(() => showAlert('발송 실패', '잠시 후 다시 시도해주세요.')),
        },
      ]);
      return;
    }
    // 코드를 잘못 넣은 것은 다시 넣으면 되는 일이라 문의 버튼을 달지 않는다
    if (e instanceof PromoError) { showAlert('안내', e.message); return; }
    stuck(e instanceof BillingUnavailable ? e.message : fallback);
  }

  /** 무료로 시작하며 고른 목표 카드 — 시작할 수 없는 카드는 빼고 */
  function savedGoal() {
    if (!analysis || !profile?.strategy) return null;
    try {
      const c = analyzeBody(analysis.input).projects.find((p) => p.strategy === profile.strategy);
      return c && !c.fit?.block ? c : null;
    } catch { return null; }
  }

  /** 아이폰 — App Store 확인 창에서 이벤트 1개월을 받는다 */
  async function onBonus(target: Subscription = sub, then?: (s: Subscription) => void) {
    if (busy) return;
    setBusy('bonus');
    let now = target;
    try {
      const r = await takeEventMonth(target);
      if (!alive.current) return;
      if (r) {
        if (!r.saved?.bonusFrom) setBonusSaving(true);
        if (r.saved) { now = r.saved; patchUser({ sub: r.saved }); }
        showAlert('이벤트 1개월을 받으셨어요', now.bonusFrom && Date.parse(now.expiresAt ?? '') > Date.now()
          ? t('{date}까지 결제되지 않아요.', { date: dayOf(now.expiresAt!) }) : '지금 기간이 끝나면 1개월이 이어져요.',
          [{ text: '확인', onPress: () => then?.(now) }]);
        return;
      }
    } catch (e) {
      // 무료를 막 시작하고 이어서 받던 사람은 안내를 닫으면 하던 데로 이어 간다
      if (then) showAlert('안내', e instanceof BillingUnavailable ? e.message : '지금은 받을 수 없어요. 잠시 뒤 다시 눌러 주세요.', [{ text: '확인', onPress: () => then(now) }]);
      else fail(e, '지금은 받을 수 없어요. 잠시 뒤 다시 눌러 주세요.');
      return;
    } finally {
      setBusy(null);
    }
    then?.(now);
  }

  /** 코드 넣기 — 칸에서 · 링크에서. 이벤트 코드면 누구냐에 따라 할 말이 다르다(utils/eventBonus.ts) */
  async function onCode(text: string, direct?: boolean) {
    if (busy) return;
    setBusy('promo');
    let next: Subscription;
    try {
      next = await redeemPromo(text);
    } catch (e) {
      if (alive.current) fail(e, '처리하지 못했습니다. 잠시 후 다시 시도해주세요.');
      return;
    } finally {
      dropCode();
      setBusy(null);
    }
    if (!alive.current) return;
    setCode('');
    const step = bonusStep(next, Platform.OS);
    if (!next.bonusDays || step === 'start') {
      applied(next, "코드가 적용되었습니다. 쓰다가 불편한 점은 설정의 '의견 · 오류 보내기'에 마음껏 남겨 주세요.");
      return;
    }
    patchUser({ sub: next });
    // 아이폰의 [1개월 더 받기]를 누른 사람 — 확인 창을 바로 연다
    if (direct && step === 'tap') { void onBonus(next); return; }
    if (next.bonusFrom) {
      showAlert('이벤트 1개월이 더해졌어요', next.expiresAt ? t('{date}까지 결제되지 않아요.', { date: dayOf(next.expiresAt) }) : undefined);
    } else if (step === 'tap') {
      showAlert('코드가 확인됐어요', 'App Store 확인 창에서 한 번만 누르시면 1개월이 더 무료예요. 오늘은 0원이에요.', [
        { text: '나중에', style: 'cancel' }, { text: '1개월 더 받기', main: true, onPress: () => { void onBonus(next); } },
      ]);
    } else {
      showAlert('코드가 확인됐어요', step === 'resume' ? '구독을 취소해 두셔서 아직 못 더했어요. 스토어에서 구독을 다시 이어 쓰시면 저절로 더해져요.'
        : step === 'iphone' ? '구독을 시작하신 아이폰에서 앱의 구독 화면을 여시면 1개월을 더 받으실 수 있어요.'
        : '1개월을 더하는 중이에요. 조금 뒤 이 화면을 다시 열면 날짜가 바뀌어 있어요.');
    }
  }

  // 링크(/app?code=)로 들어왔거나, 가입 전에 받아 둔 코드가 있으면 이 화면에서 한 번 넣는다
  const coded = useRef(false);
  useEffect(() => {
    if (!user || coded.current) return;
    coded.current = true;
    void (async () => {
      const q = linkCode(codeQ);
      const c = q ?? await heldCode();
      if (!c || !alive.current) return;
      // 묻는 창에서 [신청했어요]를 누르고 나가도 홈이 '이벤트 코드가 있어요'라고 이어 준다
      if (q) holdCode(q);
      void askSignupFirst(() => { void onCode(c); }, c);
    })();
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 아이폰 — 애플의 코드 입력 창. 받아들여지면 그 자리에서 시작된 것으로 이어 간다 */
  async function onAppleCode() {
    if (busy) return;
    setBusy('promo');
    try {
      // '사전 신청하셨나요?' 창이 다 닫힌 뒤에 — 아이폰은 창 둘을 겹쳐 띄우지 못한다
      await new Promise((res) => setTimeout(res, 500));
      await appleCode.current?.close();
      appleCode.current = await openAppleCode((next) => {
        if (!alive.current) { patchUser({ sub: next }); return; }
        setAppleOpened(false);
        applied(next, t('PREMIUM {wlLabel} 무료가 시작됐어요. 오늘 결제된 돈은 없어요. 쓰다가 불편하시면 설정 › 구독 화면의 [취소하기] 버튼을 바로 누르시면 돼요.', { wlLabel: OFFER_LABEL.m1 }));
      });
      if (alive.current) setAppleOpened(true);
      else void appleCode.current.close();
    } catch (e) {
      if (alive.current) fail(e, '지금은 코드 입력 창을 열 수 없어요. 잠시 뒤 다시 눌러 주세요.');
    } finally {
      setBusy(null);
    }
  }
  /** 코드를 넣었는데 화면이 그대로인 사람이 누른다 */
  async function onAppleCheck() {
    if (busy) return;
    setBusy('promo');
    try {
      const next = await appleCode.current?.check(true);
      if (!next && alive.current) showAlert('아직 시작된 구독이 안 보여요', 'App Store 창에서 코드를 끝까지 넣으셨는지 확인해 주세요. 방금 넣으셨다면 1분쯤 뒤 다시 눌러 주세요.');
    } catch (e) {
      if (alive.current) fail(e, '구독 정보를 확인하지 못했습니다. 잠시 후 구매 복원을 눌러주세요.');
    } finally {
      setBusy(null);
    }
  }

  /** 시작한 뒤에 이어서 할 말 — 이벤트 1개월이 남은 사람은 그것부터 권한다 */
  const bonusAsked = useRef(false);
  /** 서버가 돌려준 새 sub 를 반영한다 */
  function applied(next: Subscription, done: string) {
    patchUser({ sub: next });
    if (isProSub(next) && bonusStep(next, Platform.OS) === 'tap' && storeReady && !bonusAsked.current) {
      bonusAsked.current = true;
      const go = (s: Subscription) => applied(s, done);
      showAlert('이벤트 1개월도 받으세요', t('{done}\n\n이벤트 1개월이 남아 있어요. App Store 확인 창에서 한 번 더 누르시면 1개월이 더 무료예요.', { done: t(done) }), [
        { text: '나중에', style: 'cancel', onPress: () => go(next) }, { text: '1개월 더 받기', main: true, onPress: () => { void onBonus(next, go); } },
      ]);
      return;
    }
    // 무료 자격만 확인된 경우(휴대폰 번호 · 2027년부터 초대 코드) — 결제 수단을 등록해야 시작된다. 앱이면 바로 이어서, 웹이면 앱으로 안내
    const w = isProSub(next) ? null : waitlistOffer(next);
    if (w && storeReady) {
      askWaitlist(next);
      return;
    }
    if (w) {
      showAlert(
        byInviteCode(next) ? '초대 코드가 확인됐어요' : '대기자 명단 확인',
        t('{OFFER_LABEL} 무료 혜택이 확인됐어요. iOS·Android 앱의 구독 화면에서 결제 수단을 등록하면 시작되고, 무료가 끝나기 하루 전까지 취소하시면 결제되지 않아요.', { OFFER_LABEL: OFFER_LABEL[w] }),
      );
      return;
    }
    if (chosen) {
      // 결제(체험)되면 바로 맞춤형 프로젝트 진행
      router.replace(`/project/start?${startQ}`);
      return;
    }
    // 무료로 들어가며 목표를 골라 둔 사람 — 결제는 됐는데 홈이 그대로라 시작된 줄 몰랐다. 그 자리에서 이어 준다(12/31, 10명 시뮬레이션)
    const goal = isProSub(next) && !bodyProject ? savedGoal() : null;
    if (goal) {
      showAlert('완료', t('고르신 {name} 목표를 바로 시작할까요? 루틴과 식단을 거기에 맞춰 드려요.', { name: t(goal.name) }), [
        { text: '나중에', style: 'cancel', onPress: () => router.back() },
        { text: '바로 시작하기', main: true, onPress: () => router.replace(`/project/start?project=${goal.id}`) },
      ]);
      return;
    }
    showAlert('완료', done, [{ text: '확인', onPress: () => router.back() }]);
  }

  async function run(kind: Busy, fn: () => Promise<Subscription | null>, done: string | ((next: Subscription) => string), none?: string) {
    if (busy) return;
    setBusy(kind);
    try {
      const next = await fn();
      if (next) {
        applied(next, typeof done === 'string' ? done : done(next));
      } else if (none) {
        // 예전엔 복원 실패가 무반응이었다 — 버튼이 눌리지 않았다고 느낀다
        stuck(none);
      }
    } catch (e) {
      fail(e, '처리하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setBusy(null);
    }
  }

  /**
   * 무료 기간의 [취소하기] — 잃는 것을 사실대로 한 번만 보여 주고 스토어로 보낸다(12/29).
   * 가격 안내(services/manageSub.ts)도 이 한 장에 담는다: 여기서 물은 사람에게 창을 또 띄우지 않는다. 이미 받아 둔 스토어 값만 쓰니 기다리지 않는다.
   * 취소해도 남은 무료 기간은 끊지 않는다: 구글 정기 결제 정책(해지해도 기간 끝까지 제공) · 약관 제4조가 그렇게 약속한다.
   */
  function askCancel() {
    if (!manageUrl) return;
    // 여기서 한 번 물었으니 또 묻지 않는다(12/29) : 바로 스토어로
    const go = () => openManageSubscription(manageUrl);
    if (phase === 'checking' || !endDate) { go(); return; }
    const keep = keepPriceOf(sub.productId, products, localDate());
    showAlert(
      '지금 취소하시겠어요?',
      !keep ? t('{date}이 지나면\nAI 코치 · AI 식단 · 체크인이 멈춰요.\n지금 루틴과 기록은 그대로 남아요.\n\n이 무료 혜택은 다시 받을 수 없고,\n다시 시작하실 땐 그때 가격이 적용돼요.', { date: cancelDate })
        : [
          t('{date}이 지나면\nAI 코치 · AI 식단 · 체크인이 멈춰요.\n지금 루틴과 기록은 그대로 남아요.\n이 무료 혜택은 다시 받을 수 없어요.', { date: cancelDate }),
          keep.raised
            ? t('이어 쓰시는 동안은 월 {now}원 그대로고,\n지금 새로 시작하면 월 {price}원이에요.', { now: keep.now, price: keep.price })
            : t('이어 쓰시는 동안은 월 {now}원 그대로고,\n{from}부터 새로 시작하면 월 {price}원이에요.', { now: keep.now, from: fmtDate(`${keep.from}T00:00:00`, { month: 'long', day: 'numeric' }), price: keep.price }),
        ].join('\n\n'),
      [
        { text: '계속 쓰기', style: 'cancel', even: true },
        { text: '취소하러 가기', onPress: go },
      ],
    );
  }

  /** 무료 기간 중에 맥스로 올리면 남은 무료가 없어지고 되돌릴 수 없다(대기자는 석 달까지) — 결제창 앞에서 한 번 묻는다(12/25) */
  function keepFreeFirst(go: () => void) {
    if (busy) return;
    if (!upgrade || period || !(inTrial || deal) || !left) { go(); return; }
    showAlert(
      t('남은 무료 {n}일이 끝나요', { n: left }),
      deal
        ? t(deal.months === 1
          ? '오늘 {price}, 다음 달부터 월 {after}이 결제돼요.\nPREMIUM으로 쓰시면 {date}까지 무료예요.'
          : '오늘부터 {n}개월은 월 {price}, 그 뒤로는 월 {after}이 결제돼요.\nPREMIUM으로 쓰시면 {date}까지 무료예요.', { n: deal.months, price: deal.price, after: deal.after, date: endDate })
        : t('MAX에는 무료 기간이 없어서 바로 결제가 시작돼요.\nPREMIUM으로 쓰시면 {date}까지 무료예요.', { date: endDate }),
      // 끝에 둔 버튼이 채워져 '권하는 답'으로 읽힌다(alertLayout.ts mainIndex) — 맥스를 권하지 않는다(12/25 대표)
      [{ text: 'MAX로 올리기', onPress: go }, { text: 'PREMIUM으로 계속' }],
    );
  }

  /** 사전 신청했는지 결제창 앞에서 한 번 묻는다(12/29). 첫 실행은 홈보다 이 화면이 먼저라, 모르고 14일 무료를 시작하면 대기자 무료를 놓친다 */
  /** [신청했어요]로 번호를 확인하러 간 사람이 넣으려던 코드. 확인되면 이어서 넣는다 */
  const pendingCode = useRef<string | null>(null);
  async function askSignupFirst(go: () => void, pend?: string) {
    pendingCode.current = pend ?? null;
    const u = auth.currentUser;
    // 홈 안내와 달리 출시 전에도 묻는다. 12월에 14일 무료를 시작해도 놓치는 것은 같다
    if (!u || pro || upgrade || period || sub.waitlist === 'eligible' || sub.waitlist === 'claimed' || Date.now() >= SIGNUP_ASK_UNTIL) { go(); return; }
    const asked = await AsyncStorage.getItem(askedBuyKey(u.uid)).catch(() => null);
    if (asked && asked !== BUY_WAITING) { go(); return; }
    const answer = (v: string) => { AsyncStorage.setItem(askedBuyKey(u.uid), v).catch(() => {}); };
    // 신청했다고 했는데 아직 확인 전이다(메일을 기다리는 중 등). 그대로 결제로 넘기면 아이폰은 되돌릴 수 없다(12/30)
    if (asked) {
      showAlert('사전 신청이 아직 확인되지 않았어요', '신청할 때 적은 이메일이나 번호로 확인하시면 더 길게 무료로 쓰실 수 있어요. 먼저 시작하시면 그 혜택을 못 받으실 수 있어요.', [
        { text: '그냥 시작하기', onPress: () => { answer('1'); go(); } },
        { text: '확인하기', onPress: () => setPhoneOpen(true) },
      ]);
      return;
    }
    showAlert('사전 신청하셨나요?', '신청할 때 적은 이메일이나 번호로 확인하시면 더 길게 무료로 쓰실 수 있어요. 먼저 시작하시면 그 혜택을 못 받으실 수 있어요.', [
      { text: '신청 안 했어요', onPress: () => { answer('1'); AsyncStorage.setItem(noSignupKey(u.uid), '1').catch(() => {}); go(); } },
      { text: '신청했어요', onPress: () => { answer(BUY_WAITING); setPhoneOpen(true); } },
    ]);
  }

  /** 대기자 · 초대 코드로 결제창을 여는 길은 모두 여기를 지난다 — 코치 장면이 먼저 */
  function askWaitlist(target: Subscription = sub) {
    const w = waitlistOffer(target);
    if (busy || !w) return;
    const free = t(OFFER_LABEL[w]);
    setPayAsk({
      hello: byInviteCode(target) ? '초대 코드가 확인됐어요' : '대기자 명단에 있으시네요!', free,
      fine: [
        ...(target.bonusDays ? [t(Platform.OS === 'ios' ? '시작하신 뒤 이벤트 1개월도 이어서 받으실 수 있어요' : '시작하시면 이벤트 1개월이 저절로 더해져요')] : []),
        t('PREMIUM {wlLabel} 무료 뒤 매월 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { wlLabel: OFFER_LABEL[w], price: premiumProduct.price }),
      ].join('\n'),
      go: () => { void onWaitlist(target); },
    });
  }

  /** 14일 무료로 시작하는 사람도 코치 장면이 먼저. 오늘 돈이 나가는 결제에는 0원이라고 말하지 않으니 바로 넘긴다 */
  function coachFirst(go: () => void) {
    if (!storeTrial || upgrade || period) { go(); return; }
    setPayAsk({
      free: storeTrial, go,
      fine: t(pickedProduct.yearly ? '{storeTrial} 무료 뒤 1년마다 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요' : '{storeTrial} 무료 뒤 매월 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { storeTrial, price: pickedProduct.price }),
    });
  }

  /** 무료 시작(대기자 · 초대 코드) — 두 스토어 모두 앱 안에서 결제창이 뜬다. target: 방금 확인된 자격 */
  async function onWaitlist(target: Subscription = sub) {
    if (busy) return;
    setBusy('waitlist');
    try {
      const r = await startWaitlistOffer(target);
      if (!alive.current) return;
      const w = waitlistOffer(target);
      // 무료라는 말은 스토어가 무료 기간으로 적었을 때만 — 바로 결제됐는데 무료라고 하지 않게
      if (r.kind === 'done') applied(r.sub, r.sub.status === 'trial' ? t('PREMIUM {wlLabel} 무료가 시작됐어요. 오늘 결제된 돈은 없어요. 쓰다가 불편하시면 설정 › 구독 화면의 [취소하기] 버튼을 바로 누르시면 돼요.', { wlLabel: w ? OFFER_LABEL[w] : wlLabel }) : '구독이 시작되었습니다.');
      else if (r.kind === 'restored') applied(r.sub, '이미 구독 중인 스토어 계정이라 그 구독을 이 계정으로 불러왔어요.');
      else if (r.kind === 'used') {
        showAlert('안내', "이 App Store 계정은 무료 체험을 이미 쓴 적이 있어 무료로 시작할 수 없습니다. 설정의 '의견 · 오류 보내기'로 알려 주세요.");
      }
    } catch (e) {
      fail(e, '처리하지 못했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setBusy(null);
    }
  }

  /** [이벤트 코드 입력] — 이미 쓰는 사람 · 무료 자격이 있는 사람 · 처음 온 사람이 보는 자리가 다르다. start: 이 코드로 무료가 시작되는 사람 */
  const codeArea = (start: boolean) => {
    const apple = iosDeal === 'apple';
    if (!storeReady || !(apple || codeOpen)) return null;
    return (
      <EventCode
        label={eventOn() ? '이벤트 코드 입력' : '코드 입력'}
        hint={start ? '코드를 받으셨다면 여기서 넣어 주세요' : '코드를 넣으시면 1개월이 더 무료예요'}
        fine={start ? t('PREMIUM {wlLabel} 무료 뒤 매월 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { wlLabel: OFFER_LABEL.m1, price: premiumProduct.price }) : undefined}
        apple={apple} opened={appleOpened} code={code} onCode={setCode} busy={busy === 'promo'} disabled={!!busy}
        onSubmit={() => { void askSignupFirst(() => { void onCode(code); }, code); }}
        onApple={() => { void askSignupFirst(() => { void onAppleCode(); }, EVENT_CODE); }}
        onCheck={() => { void onAppleCheck(); }}
      />
    );
  };

  /** [연간 · 월간] — 표 위(두 요금제 모두)와 표 아래(맥스만)가 같은 모양을 쓴다 */
  const periodRow = (save: string, onPick: (y: boolean) => void) => (
    <View style={s.periodRow} accessibilityRole="radiogroup">
      {([true, false] as const).map((y) => (
        <PressableScale key={String(y)} haptic="select" style={[s.periodBtn, yearlyPick === y && s.periodOn]} onPress={() => onPick(y)}
          accessibilityRole="radio" accessibilityState={{ selected: yearlyPick === y }}>
          <Text style={[s.periodTxt, yearlyPick === y && s.periodTxtOn]}>{y ? '연간' : '월간'}</Text>
          {y && pick.save > 0 ? <Text style={[s.periodSave, yearlyPick === y && s.periodTxtOn]}>{save}</Text> : null}
        </PressableScale>
      ))}
    </View>
  );

  return (
    <Screen>
      <PayCoach ask={payAsk} onClose={() => setPayAsk(null)} />
      <TopBar title={PRO_NAME} onBack={goBack} />
      <Body>
        {/* 검수 3-1 — 맨 위는 지금 몸 vs 목표 몸, 그 사람의 숫자로 */}
        {now && target ? (
          <View style={s.pair}>
            <AvatarView sex={now.sex} cell={now.cell} coord={now.coord} own bfPct={now.bfPct} width={avW} badge="지금" />
            <AvatarView sex={now.sex} cell={target.end.cell} coord={coordOf(now.sex, target.end.bfPct, target.end.nffmi)} width={avW} badge="예상" />
          </View>
        ) : null}
        {/* 멈춘 프로젝트로 돌아온 사람에게는 어디까지 왔는지가 제목(12/24 재검수: 작은 회색 줄이라 안 읽혔다) */}
        <Text style={s.headline}>{resumePct && !pro ? t('{pct}%까지 왔어요. 이어서 가요.', { pct: resumePct }) : '이 몸까지, 가는 길을 엽니다.'}</Text>
        {target && now ? (
          <Text style={s.headSub}>{resumePct && !pro
            ? t('{name} · {kg}kg → {kg2}kg', { name: target.name, kg: kg(now.weightKg), kg2: kg(target.end.weightKg) })
            : t('{name} · {months}개월 · {kg}kg → {kg2}kg', { name: target.name, months: target.months, kg: kg(now.weightKg), kg2: kg(target.end.weightKg) })}</Text>
        ) : null}
        {chosen && pro ? (
          <PrimaryBtn label="맞춤형 프로젝트 바로 시작하기" onPress={() => router.replace(`/project/start?${startQ}`)} style={{ marginTop: 14 }} />
        ) : null}

        {/* 쓰고 있는 사람에게는 이것이 먼저 — 언제까지인지, 언제 얼마가 나가는지, 어디서 끊는지. 표 아래에 있어 안 보였다(12/25) */}
        {pro ? (
          <View style={s.activeBox}>
            {inTrial && !isAdmin ? (
              <>
                <Text style={[s.activeTxt, { marginTop: 0 }]}>{phase === 'checking' ? checking : t('무료 체험 {v}일 남음', { v: left ?? 0 })}</Text>
                {/* 끝난 뒤 무엇이 얼마로 이어지는지(12/25) — 이름까지 적는다 */}
                {/* 한국 구글 플레이는 무료가 끝나기 전에 계속할지 묻고, 답이 없으면 결제 없이 끝낸다(공식 문서). '자동 결제' 밑에 '답하지 않으면 끝나요'를 두니 반대로 읽혔다(12/29) */}
                {nextProduct && phase === 'renews' ? (
                  <Text style={s.activeLine}>
                    {playAsks ? t(nextProduct.yearly ? '계속 쓰겠다고 답하셨을 때만 {date}부터 {name} 1년마다 {price} 결제돼요' : '계속 쓰겠다고 답하셨을 때만 {date}부터 {name} 매월 {price} 결제돼요', { date: endDate, name: isMaxProduct(nextProduct.id) ? 'MAX' : 'PREMIUM', price: nextProduct.price })
                      : nextProduct.yearly
                      ? t('{date}부터 {name} 1년마다 {price} 자동 결제', { date: endDate, name: isMaxProduct(nextProduct.id) ? 'MAX' : 'PREMIUM', price: nextProduct.price })
                      : t('{date}부터 {name} 매월 {price} 자동 결제', { date: endDate, name: isMaxProduct(nextProduct.id) ? 'MAX' : 'PREMIUM', price: nextProduct.price })}
                  </Text>
                ) : null}
                {/* 애플도 한국에서는 묻지만, 답이 없으면 어떻게 되는지는 공식 문서에 없어 말하지 않는다 */}
                {nextProduct?.currency === 'KRW' && phase === 'renews' ? (
                  <Text style={s.activeLine}>{playAsks ? '그 전에 스토어가 물어봐요. 답하지 않으면 결제 없이 끝나요.' : '결제 전에 스토어가 계속할지 물어봐요.'}</Text>
                ) : null}
              </>
            ) : (
              <>
                {isAdmin && !isProSub(sub) ? <Text style={s.activeLabel}>관리자 계정</Text> : (
                  <View style={s.activeTop}>
                    <PlanTag plan={max ? 'max' : 'premium'} size={13} />
                    <Text style={s.activeLabel}>{SUB_STATUS_LABEL[sub.status]}</Text>
                  </View>
                )}
                <Text style={s.activeTxt}>
                  {isAdmin && !isProSub(sub)
                    ? '모든 기능을 제한 없이 사용합니다. 결제 시험은 일반 계정으로 해 주세요.'
                    : phaseText}
                </Text>
                {sub.status === 'canceled' && (
                  <Text style={s.activeLine}>더 결제되지 않아요. 남은 기간은 그대로 쓰시면 돼요.</Text>
                )}
                {sub.status === 'grace' && (
                  <Text style={s.activeLine}>결제가 실패했습니다. 스토어의 결제 수단을 확인해 주세요. 확인되는 동안은 그대로 사용합니다.</Text>
                )}
              </>
            )}
            {/* 무료 기간에는 진짜 버튼으로 — 카드를 등록하기 전에 '불편하시면 바로 취소 버튼'이라고 약속한 그 버튼(12/25 대표).
                전에는 작은 밑줄 글이었다. 글 속 이름([취소하기])과 버튼 이름을 같게 둔다(cardEase1225.test.ts) */}
            {manageUrl && inTrial && !isAdmin ? (
              <>
                <CancelButton kind="free" onPress={askCancel} />
                {phase === 'checking' ? null : <Text style={s.cancelSub}>스토어의 구독 화면에서 취소돼요.</Text>}
              </>
            ) : manageUrl ? (
              // 무료일 때는 큰 버튼인데 돈을 내기 시작하면 작은 밑줄 글이 됐다(12/29 검수) — 해지는 가입만큼 쉬워야 한다. 이미 취소한 사람만 글로
              sub.status === 'canceled' ? (
                <PressableScale onPress={() => leave(manageUrl, sub)} hitSlop={8} accessibilityRole="link">
                  <Text style={s.manageTxt}>구독 관리</Text>
                </PressableScale>
              ) : <CancelButton kind="paid" onPress={() => leave(manageUrl, sub)} />
            ) : null}
            {user && sub.status === 'canceled' ? <LeaveWhyRow uid={user.uid} sub={sub} /> : null}
            {downHint ? <Text style={s.cancelSub}>{downHint}</Text> : null}
          </View>
        ) : null}
        {isAdmin ? null : <EventBonus sub={sub} pro={pro} price={premiumProduct.price} saving={bonusSaving} busy={busy === 'bonus' || (iosDeal === 'claim' && busy === 'promo')} disabled={!!busy || !storeReady}
          claim={iosDeal === 'claim'} onTake={() => { if (iosDeal === 'claim') void onCode(EVENT_CODE, true); else void onBonus(); }} />}
        {pro ? codeArea(false) : null}
        {/* 무료 자격(대기자 · 초대 코드) — 결제 수단을 등록해야 무료 기간이 시작된다(2026-11-28 대표 결정 · 문구) */}
        {wl ? (
          <View>
          {/* 카드를 꺼내는 자리라 걱정을 먼저 덜어 준다 — 둘러보기의 2D 코치가 상자 뒤에서 올라와 한 번 엄지를 들고 가만히 있는다(12/29 대표) */}
          <CoachHead title={byInviteCode(sub) ? '초대 코드가 확인됐어요' : '대기자 명단에 있으시네요!'} />
          <View style={[s.wlBox, { marginTop: 0 }]}>
            <Text style={[s.wlTxt, { marginTop: 0 }]}>{t('결제 수단만 등록하시면\nPREMIUM {wlLabel}이 무료예요. 오늘은 0원!\n\n편하게 써 보시고, 안 맞으시면\n구독 화면에 대문짝만한\n[취소하기] 버튼을 누르시면 돼요.', { wlLabel })}</Text>
            {myBonus === 'start' ? (
              <Text style={[s.wlTxt, { color: colors.ink, fontWeight: '700' }]}>{Platform.OS === 'ios'
                ? '이벤트 1개월까지 모두 2개월이에요.\n시작하신 뒤 [1개월 더 받기]를 한 번 더 눌러 주세요.'
                : '이벤트 1개월까지 모두 2개월이에요.\n시작하시면 1개월이 저절로 더해져요.'}</Text>
            ) : null}
            {!storeReady ? <Text style={s.wlSub}>결제 수단 등록은 iOS·Android 앱에서 할 수 있어요.</Text> : null}
            {storeReady ? (
              <>
                <CancelPeek kind="free" />
                <PrimaryBtn
                  label={t('{wlLabel} 무료 받기', { wlLabel })}
                  loading={busy === 'waitlist'}
                  disabled={!!busy}
                  onPress={() => askWaitlist()}
                  style={{ marginTop: 4 }}
                />
                {/* 무료 기간 뒤 가격 · 자동 결제는 버튼 가까이 꼭 적는다(스토어 심사 — Apple 3.1.2) */}
                <Text style={s.trialNote}>
                  {t('PREMIUM {wlLabel} 무료 뒤 매월 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { wlLabel, price: premiumProduct.price })}
                </Text>
                {iosDeal === 'claim' ? (
                  <GhostBtn label="10만 이벤트 1개월도 받기" loading={busy === 'promo'} disabled={!!busy} onPress={() => { void onCode(EVENT_CODE); }} style={{ marginTop: 14 }} />
                ) : null}
              </>
            ) : null}
          </View>
          {codeArea(false)}
          </View>
        ) : null}

        {/* 자격은 있는데 이 App Store 계정으로는 못 쓰는 사람 — 상자가 말없이 사라지지 않게 까닭을 적고, 아래에 일반 구독을 연다 */}
        {offer && !wl ? (
          <View style={s.wlBox}>
            <Text style={[s.wlTxt, { marginTop: 0 }]}>이 App Store 계정은 무료 체험을 이미 쓴 적이 있어 무료로 시작할 수 없습니다. 설정의 '의견 · 오류 보내기'로 알려 주세요.</Text>
          </View>
        ) : null}
        {offer && !wl ? codeArea(true) : null}

        {/* 무엇이 열리는지 — 아직 안 쓰는 사람에게만 */}
        {pro ? null : (
          <View style={s.pitch}>
            {PITCH(profile?.days ?? analysis?.input.days, dayKcal).map(([t, d]) => (
              <View key={t} style={s.pitchRow}>
                <Text style={s.pitchTitle}>{t}</Text>
                <Text style={s.pitchSub}>{d}</Text>
              </View>
            ))}
          </View>
        )}

        {guide ? (
          <View style={s.guide}>
            <Text style={s.guideTitle}>{guide.title}</Text>
            <Text style={s.guideTxt}>{guide.txt}</Text>
          </View>
        ) : null}
        {/* 요금제 세 칸 나란히(12/15) — 결제할 수 있으면 칸을 눌러 고른다 */}
        {toggle === 'both'
          ? periodRow(t('최대 {n}% 절약', { n: pick.save }), (y) => { setYearlyPick(y); if (upgrade && f !== 'photo_meal') setTier('premium'); })
          : null}
        <PlanTable products={pick.cols} picked={lit} current={isAdmin ? 'max' : pick.away ? null : plan}
          onPick={setPicked} selectable={storeReady && choosing} recommend={choosing && !pro && f !== 'photo_meal'} />
        {toggle === 'max' ? periodRow(t('{n}% 절약', { n: pick.save }), setYearlyPick) : null}
        {ym && (choosing || period) ? (
          <View style={s.yearBox}>
            {/* 하루로 쪼개 싸 보이게 하는 말은 우리가 권하는 PREMIUM에만 — MAX에는 실제 금액과 아끼는 돈만(12/25 대표: MAX를 떠밀지 않는다) */}
            {isMaxProduct(pickedProduct.id) ? null : (
              <Text style={s.dayTxt}>
                {ym.perDay < COFFEE_KRW
                  ? t('{name} 하루 약 {n}원 · 커피 한 잔보다 적어요', { name: pickedName, n: fmtNum(ym.perDay) })
                  : t('{name} 하루 약 {n}원', { name: pickedName, n: fmtNum(ym.perDay) })}
              </Text>
            )}
            <Text style={s.yearSub}>
              {t('연 {price} 한 번 결제 · 월간({m}원 × 12)보다 {save}원 절약', {
                price: pickedProduct.price, m: fmtNum(pick.month[pick.tier].amount ?? 0), save: fmtNum(ym.save),
              })}
            </Text>
          </View>
        ) : null}

        {/* 판 적 없는 가격에 줄을 긋는 대신, 언제 얼마가 되는지와 지금 시작하면 그대로라는 것을 적는다(12/25 대표) */}
        {rise ? (
          // 큰 상자였다 — 결제를 재촉하는 것처럼 보여 작은 한 줄로(12/31 대표 "작게 표시해"). 날짜를 안 정했으면 날짜 없이
          <Text style={s.trialNote}>
            {rise.from
              ? t('지금은 출시가예요. {date}부터 월 {price}원이고, 그 전에 시작하시면 구독하는 동안 계속 월 {now}원이에요.', { date: fmtDate(`${rise.from}T00:00:00`, { month: 'long', day: 'numeric' }), price: rise.price, now: fmtNum(pickedProduct.amount ?? 0) })
              : t('지금은 출시가예요. 나중에 월 {price}원으로 올라도, 지금 시작하시면 구독하는 동안 계속 월 {now}원이에요.', { price: rise.price, now: fmtNum(pickedProduct.amount ?? 0) })}
          </Text>
        ) : null}

        {/* 명단은 로그인한 이메일로 저절로 확인된다. 못 찾은 사람은 그 창에서 번호로 확인한다.
            결제 버튼을 누르면 같은 것을 한 번 묻는다(askSignupFirst). 여기 큰 상자까지 있어 두 번 묻던 것을 한 줄로 줄였다(12/29). 웹은 아래 코드 칸이 번호도 받는다 */}
        {!pro && !offer && sub.waitlist !== 'claimed' && auth.currentUser && Platform.OS !== 'web' ? (
          <PressableScale style={s.phoneLink} onPress={() => setPhoneOpen(true)} accessibilityRole="button">
            <Text style={s.phoneLinkTxt}>사전 신청하셨나요? 무료 혜택 확인하기</Text>
          </PressableScale>
        ) : null}

        {(choosing || period) && storeReady && (
          <>
            {/* 체험 중에 올리면 무료가 거기서 끝난다 — 바로 위에 '무료 체험 12일 남음'이 있어 MAX도 남은 날만큼 무료로 읽혔다(12/25).
                구글 developer.android.com/google/play/billing/subscriptions 'ending access to the free trial' */}
            {period ? (
              sub.status === 'canceled' ? <Text style={s.trialEnds}>{t('바꾸시면 취소가 풀리고, {date}부터 결제돼요.', { date: endDate })}</Text> : null
            ) : deal ? (
              <Text style={s.trialEnds}>{t(deal.months === 1
                ? '사전 신청하신 분은 첫 달 {price}, 그 뒤 월 {after}이에요. 올리면 남은 무료 기간은 끝나고 오늘 결제돼요.'
                : '사전 신청하신 분은 {n}개월 동안 월 {price}, 그 뒤 월 {after}이에요. 올리면 남은 무료 기간은 끝나고 오늘부터 결제돼요.', { n: deal.months, price: deal.price, after: deal.after })}</Text>
            ) : upgrade && inTrial ? (
              <Text style={s.trialEnds}>MAX에는 무료 체험이 없어요. 올리면 남은 무료 기간은 끝나고 결제가 시작돼요.</Text>
            ) : upgrade && sub.status === 'canceled' ? (
              // 위 상자가 "더 결제되지 않아요"라고 한 사람 — 올리면 그 말이 더는 맞지 않는다(12/25 검수)
              <Text style={s.trialEnds}>올리면 취소가 풀리고 MAX 결제가 시작돼요.</Text>
            ) : null}
            {/* 카드를 꺼내기 전에 나가는 문부터(12/29) : 처음 시작하는 사람에게만 */}
            {upgrade || period ? null : <CancelPeek kind={storeTrial ? 'free' : 'paid'} />}
            {/* 이미 PREMIUM 을 쓰는 사람에게 MAX 는 권하는 버튼이 아니다(12/25 대표) : 채우지 않는다 */}
            <BuyBtn
              label={period
                ? t(pickedProduct.yearly ? '연간으로 바꾸기 · 연 {price}' : '월간으로 바꾸기 · 월 {price}', { price: pickedProduct.price })
                : deal
                ? t(deal.months === 1 ? 'MAX로 올리기 · 첫 달 {price}' : 'MAX로 올리기 · {n}개월간 월 {price}', { n: deal.months, price: deal.price })
                : upgrade
                // 월 · 연만 낱말로 끼우면 사전이 월요일(Mon · 一)로 옮긴다 — 문장째로 둔다(12/25 검수)
                ? t(pickedProduct.yearly ? 'MAX로 올리기 · 연 {price}' : 'MAX로 올리기 · 월 {price}', { price: pickedProduct.price })
                : storeTrial ? t('{name} {storeTrial} 무료로 시작하기', { name: pickedName, storeTrial })
                : t(pickedProduct.yearly ? '{name} 연 {price}으로 시작하기' : '{name} 월 {price}으로 시작하기', { name: pickedName, price: pickedProduct.price })}
              loading={busy === 'buy'}
              disabled={!!busy || asked === picked || !canPurchase() || !!pickedProduct.unavailable || (upgrade && !period && !isMaxProduct(pickedProduct.id))}
              onPress={() => askSignupFirst(() => keepFreeFirst(() => coachFirst(() => run('buy',
                () => purchase(picked, { ...(upgrade || period ? { upgradeFrom: isStoreSub(sub) ? sub.productId : null, deal, sub } : {}), onAttached: () => { attached.current = true; } }).then((r) => { if (r && period) setAsked(picked); return r; }, (e) => { setDealTry((n) => n + 1); throw e; }),
                (next) => (attached.current ? '이미 구독 중인 스토어 계정이라 그 구독을 이 계정으로 불러왔어요.' : period ? t(pickedProduct.yearly ? '{date}부터 연간으로 바뀌어요. 그때까지는 지금 구독 그대로예요.' : '{date}부터 월간으로 바뀌어요. 그때까지는 지금 구독 그대로예요.', { date: endDate })
                  : upgrade ? 'MAX로 바뀌었습니다.' : storeTrial && next.status === 'trial' ? t('{storeTrial} 무료 체험이 시작됐어요. 오늘 결제된 돈은 없어요. 쓰다가 불편하시면 설정 › 구독 화면의 [취소하기] 버튼을 바로 누르시면 돼요.', { storeTrial }) : '구독이 시작되었습니다.')))))}
              style={{ marginTop: 14 }}
            />
            {/* 카드를 꺼내기 전에 걱정부터 덜어 준다 — 오늘은 0원, 불편하면 바로 취소(12/25 대표). 스토어가 무료라고 한 사람에게만 */}
            {storeTrial ? <Text style={s.ease}>{t('오늘은 0원이에요. 안 맞으시면\n구독 화면에 대문짝만한 [취소하기] 버튼을 누르시면 돼요.')}</Text> : null}
            <Text style={s.trialNote}>
              {period
                ? t(pickedProduct.yearly ? '지금 구독은 {date}까지 그대로 쓰시고, 그날부터 1년마다 {price} 자동 결제' : '지금 구독은 {date}까지 그대로 쓰시고, 그날부터 매월 {price} 자동 결제', { date: endDate, price: pickedProduct.price })
                : deal
                ? t('지금 구독이 바로 MAX로 바뀌어요. {n}개월 뒤부터 매월 {price} 자동 결제 · 언제든 해지할 수 있어요', { n: deal.months, price: deal.after })
                : upgrade
                ? (pickedProduct.yearly
                  ? t('지금 구독이 바로 MAX로 바뀌고, 1년마다 {price} 자동 결제 · 남은 기간 요금은 스토어가 계산합니다', { price: pickedProduct.price })
                  : t('지금 구독이 바로 MAX로 바뀌고, 매월 {price} 자동 결제 · 남은 기간 요금은 스토어가 계산합니다', { price: pickedProduct.price }))
                : pickedProduct.yearly
                ? (storeTrial
                  ? t('{storeTrial} 무료 뒤 1년마다 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { storeTrial, price: pickedProduct.price })
                  : t(priced ? '오늘 결제되고, 그 뒤 1년마다 {price} 자동 결제예요.\n언제든 해지할 수 있고, 해지해도 남은 기간은 쓸 수 있어요.' : '1년마다 {price} 자동 결제 · 언제든 해지할 수 있고, 해지해도 남은 기간은 쓸 수 있습니다', { price: pickedProduct.price }))
                : storeTrial
                ? t('{storeTrial} 무료 뒤 매월 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { storeTrial, price: pickedProduct.price })
                : t(priced ? '오늘 결제되고, 그 뒤 매월 {price} 자동 결제예요.\n언제든 해지할 수 있어요.' : '매월 {price} 자동 결제 · 언제든 해지할 수 있습니다', { price: pickedProduct.price })}
            </Text>
            {trialPremium ? (
              <PressableScale style={[s.phoneLink, { alignSelf: 'center' }]} onPress={() => { setTier('premium'); setYearlyPick(!!trialPremium.yearly); }} accessibilityRole="button">
                <Text style={s.phoneLinkTxt}>{t('{storeTrial} 무료 체험은 PREMIUM에만 있어요', { storeTrial: trialPremium.trial })}</Text>
              </PressableScale>
            ) : null}
          </>
        )}

        {/* 인스타에서 코드를 보고 온 사람이 14일 버튼 바로 아래에서 찾게(1/1 저녁 대표). 전에는 맨 아래에 있었다 */}
        {!pro && !offer ? codeArea(true) : null}

        {pro && !max && !isAdmin && elsewhere && storeReady ? (
          <Text style={s.trialNote}>다른 스토어에서 시작한 구독이에요. MAX로는 구독을 시작한 휴대폰에서 올리거나, 해지하고 기간이 끝난 뒤 여기서 시작할 수 있어요.</Text>
        ) : null}

        {!pro && trialAvailable && (
          <PressableScale dimDisabled={false}
            style={[s.trialBtn, !storeReady && s.trialBtnPrimary]}
            disabled={!!busy}
            onPress={() => run('trial', startTrial, t('{TRIAL_DAYS}일 무료 체험이 시작되었습니다.', { TRIAL_DAYS }))}
            accessibilityRole="button"
          >
            {busy === 'trial'
              ? <ActivityIndicator color={storeReady ? colors.ink : colors.bg} />
              : <Text style={[s.trialTxt, !storeReady && s.trialTxtPrimary]}>{chosen ? t('{TRIAL_DAYS}일 무료로 프로젝트 시작하기', { TRIAL_DAYS }) : t('{TRIAL_DAYS}일 무료로 먼저 써보기', { TRIAL_DAYS })}</Text>}
          </PressableScale>
        )}

        {pro || isAdmin ? null : <FreeChoice onPress={() => { void goFree(); }} first={!!chosen || !user?.onboardingDone} busy={leaving} />}

        {!pro && !wl && !storeReady && (
          <Text style={s.comingSoon}>
            {Platform.OS === 'web'
              ? '구독 결제는 iOS·Android 앱에서 진행할 수 있습니다.'
              : '유료 구독은 곧 열립니다.'}
          </Text>
        )}

        {/* 웹의 코드 칸 — 대기자 휴대폰 번호도 받는다. 앱은 위 codeArea */}
        {codeOpen && !storeReady && (
          <View style={{ marginTop: 26 }}>
            <SectionLabel>{pro || offer ? '이벤트 코드' : Platform.OS === 'web' ? '코드 · 대기자 명단 휴대폰 번호' : '코드'}</SectionLabel>
            <Text style={s.codeHint}>{pro || offer
              ? '이벤트 코드를 받으셨다면 넣어 주세요. 쓰고 계신 기간에 1개월이 더해져요.'
              : Platform.OS === 'web'
              ? (codeCard
                ? '초대 코드 또는 대기자 신청 때 쓴 휴대폰 번호를 넣어 주세요. 확인되면 앱에서 결제 수단을 등록하고 무료로 시작해요. 언제든 취소할 수 있어요.'
                : '휴대폰 번호로 대기자 명단을 신청하셨다면 그 번호를 넣어 주세요. 확인되면 앱에서 결제 수단을 등록하시고 무료 기간을 받으실 수 있습니다.')
              : codeCard
              ? '이벤트나 초대 코드를 받으셨다면 넣어 주세요. 결제 수단을 등록하면 무료로 시작되고, 언제든 취소할 수 있어요.'
              : '초대 코드를 받으셨다면 넣어 주세요. 결제 수단 등록 없이 바로 시작돼요.'}</Text>
            <View style={s.codeRow}>
              <TextInput
                style={s.codeInput}
                placeholder={Platform.OS === 'web' && !pro && !offer ? t('코드 또는 010-0000-0000') : t('코드')}
                placeholderTextColor={colors.placeholder}
                value={code}
                onChangeText={setCode}
                autoCapitalize="characters"
                autoCorrect={false}
                accessibilityLabel={t('프로모션 코드 또는 휴대폰 번호')}
              />
              <PressableScale dimDisabled={false}
                style={[s.codeBtn, !code.trim() && s.codeBtnOff]}
                disabled={!!busy || !code.trim()}
                onPress={() => { if (linkCode(code)) void askSignupFirst(() => { void onCode(code); }, code); else void onCode(code); }}
                accessibilityRole="button"
                accessibilityState={{ disabled: !!busy || !code.trim() }}
              >
                {busy === 'promo'
                  ? <ActivityIndicator color={colors.bg} />
                  : <Text style={s.codeBtnTxt}>등록</Text>}
              </PressableScale>
            </View>
          </View>
        )}

        {storeReady && (
          <PressableScale dimDisabled={false}
            style={s.restoreBtn}
            disabled={!!busy}
            onPress={() => run('restore', restore, '구독 정보를 불러왔습니다.', '복원할 구독이 없거나 연결에 실패했습니다.')}
            accessibilityRole="button"
          >
            <Text style={s.restoreTxt}>구매 복원</Text>
          </PressableScale>
        )}

        <Text style={s.notice}>
          {Platform.OS === 'web'
            ? '웹에서는 미리보기만 제공합니다. 구독은 앱에서 진행해주세요.'
            : inTrial && !isAdmin && playAsks
            // 위 상자는 '답하지 않으면 결제 없이 끝나요'인데 여기서 '해지하지 않으면 자동 갱신'이라고 해 서로 반대로 읽혔다(12/31)
            ? '무료가 끝나기 전에 스토어가 계속 쓸지 물어봐요. 답하지 않으면 결제 없이 끝나요. 계속하신 뒤에는 기간 만료 24시간 전까지 해지하지 않으면 자동으로 갱신됩니다. 해지는 기기의 구독 관리 화면에서 언제든 할 수 있습니다.'
            : '구독은 기간 만료 24시간 전까지 해지하지 않으면 자동으로 갱신됩니다. 해지는 기기의 구독 관리 화면에서 언제든 할 수 있습니다.'}
        </Text>
        <View style={s.legalRow}>
          <PressableScale onPress={() => Linking.openURL(LEGAL.terms)} hitSlop={LEGAL_SLOP} accessibilityRole="link">
            <Text style={s.legalLink}>이용약관</Text>
          </PressableScale>
          <Text style={s.legalDot}>·</Text>
          <PressableScale onPress={() => Linking.openURL(LEGAL.privacy)} hitSlop={LEGAL_SLOP} accessibilityRole="link">
            <Text style={s.legalLink}>개인정보처리방침</Text>
          </PressableScale>
        </View>
      </Body>
      {leaveSheet}
      <WaitlistPhoneSheet open={phoneOpen} onClose={() => setPhoneOpen(false)} onFound={(next) => patchUser({ sub: next })}
        onNext={() => {
          setPhoneOpen(false);
          const c = pendingCode.current;
          pendingCode.current = null;
          // 1개월 대기자는 넣으려던 이벤트 코드까지 이어서(끝나면 무료 시작 창이 뜬다). 3개월 대기자는 대상이 아니다
          if (c && waitlistOffer(sub) === 'm1') { setTimeout(() => { void onCode(c); }, 400); return; }
          if (c) dropCode();
          if (storeReady) setTimeout(() => askWaitlist(), 400); /* 창이 닫힌 뒤에 코치 장면. '무료 받기' 버튼은 맨 위라 아래에서 찾은 사람은 못 본다 */
        }} />
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  chosen: { marginTop: 4, marginBottom: 6 },
  chosenLabel: { ...TYPE.label, color: colors.muted, marginBottom: 8 },
  lead: { fontSize: 14, color: colors.ink, lineHeight: 22, marginTop: 4, marginBottom: 4 },

  activeBox: {
    backgroundColor: colors.panel, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginTop: 18,
  },
  activeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  activeLabel: { fontSize: 12, fontWeight: '700', color: colors.mid },
  pair: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 4 },
  headline: { fontSize: 24, fontWeight: '800', color: colors.ink, marginTop: 14, letterSpacing: -0.4 },
  headSub: { fontSize: 14, color: colors.mid, marginTop: 6, lineHeight: 20 },
  pitch: { marginTop: 22, borderTopWidth: 1, borderTopColor: colors.line },
  pitchRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  pitchTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  pitchSub: { fontSize: 13, color: colors.mid, marginTop: 4, lineHeight: 19 },
  freeLine: { fontSize: 12.5, color: colors.muted, marginTop: 14, lineHeight: 18 },
  activeTxt: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 6 },
  activeLine: { fontSize: 13, color: colors.mid, marginTop: 6, lineHeight: 19 },

  row: {
    flexDirection: 'row', gap: 12, alignItems: 'flex-start',
    backgroundColor: colors.panel, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  rowFocus: { borderColor: colors.line2, backgroundColor: colors.panel2 },
  dot: {
    width: 7, height: 7, borderRadius: 4, marginTop: 5,
    backgroundColor: colors.muted, flexShrink: 0,
  },
  dotFocus: { backgroundColor: colors.ink },
  rowTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  rowSub: { fontSize: 11.5, color: colors.muted, marginTop: 4, lineHeight: 18 },

  freeBox: {
    backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, gap: 6,
  },
  freeTxt: { fontSize: 12.5, color: colors.mid, lineHeight: 19 },

  guide: { marginTop: 30 },
  guideTitle: { fontSize: 19, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  guideTxt: { fontSize: 13.5, color: colors.mid, marginTop: 6, lineHeight: 20 },
  table: { marginTop: 22, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },
  periodRow: { flexDirection: 'row', gap: 6, marginTop: 22, padding: 4, borderRadius: 26, backgroundColor: colors.panel2 },
  periodBtn: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  periodOn: { backgroundColor: colors.ink },
  periodTxt: { fontSize: 14.5, fontWeight: '700', color: colors.mid },
  periodTxtOn: { color: colors.bg },
  periodSave: { fontSize: 11.5, fontWeight: '600', color: colors.muted, marginTop: 1 },
  yearBox: { marginTop: 12, alignItems: 'center', gap: 6 },
  // 알약 상자는 쓰지 않는다(대표 규칙) — 글만 진하게
  dayTxt: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  yearSub: { fontSize: 12.5, color: colors.muted, textAlign: 'center' },
  tRow: { flexDirection: 'row', alignItems: 'stretch' },
  tLabelCell: { flex: 1.25, justifyContent: 'center', paddingVertical: 10, paddingRight: 6, borderBottomWidth: 1, borderBottomColor: colors.line },
  tLabel: { fontSize: 12.5, color: colors.mid, lineHeight: 17 },
  // 좌우 3 — 좁은 폰 · 큰 글자에서 '₩6,583'과 '₩13,250', '하루 10회'와 '하루 30회'가 한 글자처럼 붙었다(12/24)
  tHead: { flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 8, paddingHorizontal: 3, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  tColOn: { backgroundColor: colors.panel2 },
  // 상자 없이 글자만(알약 칩은 쓰지 않는다)
  tBest: { fontSize: 12, lineHeight: 16, fontWeight: '800', color: colors.redText, marginBottom: 3 },
  tMark: { height: 24, marginBottom: 2, justifyContent: 'center' },
  tName: { fontSize: 13, fontWeight: '800', color: colors.mid },
  tNameOn: { color: colors.ink },
  tPrice: { fontSize: 15, fontWeight: '800', color: colors.mid, marginTop: 4, letterSpacing: -0.3 },
  tPer: { fontSize: 10.5, color: colors.muted, marginTop: 1, textAlign: 'center' },
  tNow: { fontSize: 10, fontWeight: '800', color: colors.mid, marginTop: 4 },
  tCell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 3, borderBottomWidth: 1, borderBottomColor: colors.line },
  tYes: { fontSize: 15, fontWeight: '800', color: colors.mid },
  tNo: { fontSize: 14, color: colors.muted },
  tVal: { fontSize: 11.5, fontWeight: '700', color: colors.mid, textAlign: 'center' },
  tFoot: { fontSize: 11, color: colors.muted, marginTop: 10, lineHeight: 16 },
  plan: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  planOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planLabel: { fontSize: 15, fontWeight: '700', color: colors.mid },
  planLabelOn: { color: colors.ink },
  planNote: { fontSize: 11, color: colors.muted, marginTop: 4 },
  planPrice: { fontSize: 17, fontWeight: '800', color: colors.mid, letterSpacing: -0.3 },
  planPriceOn: { color: colors.ink },
  planPeriod: { fontSize: 11, fontWeight: '600', color: colors.muted },

  trialBtn: {
    borderWidth: 1, borderColor: colors.line2, borderRadius: 14,
    paddingVertical: 14, alignItems: 'center', marginTop: 10,
  },
  trialTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  trialBtnPrimary: { backgroundColor: colors.red, borderColor: colors.red },
  trialTxtPrimary: { color: colors.onRed },
  comingSoon: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 12, lineHeight: 18 },

  codeRow: { flexDirection: 'row', gap: 8 },
  trialNote: { fontSize: 12, color: colors.mid, lineHeight: 18, textAlign: 'center', marginTop: 8 },
  ease: { fontSize: 13.5, color: colors.ink, lineHeight: 20, textAlign: 'center', marginTop: 12 },
  trialEnds: { fontSize: 13, color: colors.ink, lineHeight: 19, textAlign: 'center', marginTop: 16 },
  freeBtn: {
    minHeight: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center', marginTop: 18,
  },
  freeBtnTxt: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cancelSub: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 8 },
  manageTxt: { fontSize: 13, color: colors.ink, fontWeight: '600', textDecorationLine: 'underline', marginTop: 10 },
  wlBox: {
    backgroundColor: colors.panel, borderRadius: 18, padding: 18, marginTop: 18,
    borderWidth: 1, borderColor: colors.line,
  },
  wlTxt: { fontSize: 14, color: colors.mid, lineHeight: 21, marginTop: 8 },
  wlSub: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 10 },
  phoneLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 6 },
  phoneLinkTxt: { fontSize: 13, color: colors.ink, fontWeight: '600', textDecorationLine: 'underline' },
  codeHint: { fontSize: 12, color: colors.mid, lineHeight: 18, marginBottom: 8 },
  codeInput: {
    minWidth: 0,
    flex: 1, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: colors.ink,
  },
  codeBtn: {
    backgroundColor: colors.ink, borderRadius: 12, paddingHorizontal: 20,
    alignItems: 'center', justifyContent: 'center', minWidth: 72,
  },
  codeBtnOff: { opacity: 0.4 },
  codeBtnTxt: { fontSize: 14, fontWeight: '700', color: colors.bg },

  restoreBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  restoreTxt: { fontSize: 12.5, color: colors.mid, fontWeight: '600' },

  notice: { fontSize: 11, color: colors.muted, lineHeight: 17, textAlign: 'center', marginTop: 14 },
  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 10, minHeight: 32 },
  legalLink: { fontSize: 12, color: colors.mid, textDecorationLine: 'underline' },
  legalDot: { color: colors.muted },
}));
