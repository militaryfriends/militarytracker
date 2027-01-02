/**
 * 구독 경계선 — 무엇이 유료인지는 전부 이 파일에서 정한다.
 *
 * 여기는 "화면에 자물쇠를 어디에 그릴지"만 정하는 곳이고,
 * 실제 차단은 서버(functions/src/entitlement.ts)가 한다.
 * 클라이언트 게이트는 우회할 수 있으므로 절대 이것만 믿으면 안 된다.
 * 두 파일의 Feature 키는 항상 같은 값을 유지할 것.
 */

export type Feature =
  /** 온보딩·플랜 탭의 AI 개인화 플랜 생성 */
  | 'ai_plan'
  /** 내 정보 탭의 AI 코치 대화 */
  | 'ai_coach'
  /** 식단 탭의 하루 식단 구성 */
  | 'ai_diet'
  /** 내 조건에 맞는 루틴 자동 추천 */
  | 'routine_reco'
  /** 내 변화 프로젝트 — 목표 체형까지의 맞춤 루틴·단계별 식단·4주 체크인 리포트 */
  | 'body_project'
  /** 사진으로 기록 — 음식 사진으로 칼로리 추정(12/15 에는 맥스 전용이었다) */
  | 'photo_meal'
  /** 영양 상세의 비타민 · 무기질 · 7일 평균에서 적은 성분(12/25). 탄단지 · 나트륨 · 당류 등 기본 성분은 누구나 */
  | 'nutrition'
  /** 워치 · 건강 앱 연동(Apple 건강 · Health Connect) — 프리미엄부터(12/25 대표 '연동은 프리미엄부터 가자'). 기기 안에서만 도는 기능이라 서버가 막을 것은 없다 */
  | 'health_sync';

/**
 * 유료 기능 목록. 여기서 빼면 즉시 무료가 된다(서버도 같이 고칠 것).
 *
 * 무료로 남겨 둔 것: 루틴 라이브러리 직접 선택, 자동 구성 플랜(buildLocalPlan),
 * 운동 세션·기록·개인 기록, 종목별 자세 체크와 영상, 체중 기록,
 * 기본 신체 지표(BMI·TDEE·매크로).
 * → 구독하지 않아도 앱으로 운동을 시작하고 끝까지 기록할 수 있어야 한다.
 */
export const PRO_FEATURES: readonly Feature[] = [
  'ai_plan',
  'ai_coach',
  'ai_diet',
  'routine_reco',
  'body_project',
  'photo_meal',
  'nutrition',
  'health_sync',
];

/**
 * 요금제는 PREMIUM 하나(2027-01-03 대표: "맥스 줄이고 9900 고정") — 맥스에만 있던 사진 기록과 코치 하루 30회를 모두 PREMIUM 에 넣었다.
 * 맥스는 더 팔지 않는다(MAX_ON_SALE). 이미 쓰는 사람은 그대로 쓰고, PREMIUM 으로 바꾸면 같은 것을 9,900원에 쓴다고 구독 화면이 알린다.
 * 스토어의 맥스 상품을 내리지 말 것 — 애플은 쓰던 사람의 갱신까지 멈춘다(https://www.revenuecat.com/docs/subscription-guidance/price-changes).
 * 서버 entitlement.ts MAX_FEATURES 와 같게.
 */
export const MAX_FEATURES: readonly Feature[] = [];
export const MAX_ON_SALE: boolean = false;
export const isMaxFeature = (f: Feature): boolean => MAX_FEATURES.includes(f);

export const isProFeature = (f: Feature): boolean => PRO_FEATURES.includes(f);

/** 코치 하루 한도 — 서버 quota.ts 와 같은 값 */
export const COACH_PER_DAY = { premium: 30, max: 30 } as const;
/** 사진으로 기록 하루 한도 */
export const PHOTO_PER_DAY = 10;
/** 이번 달 AI 원가 상한(계정당)에 닿으면 줄어드는 하루 한도 — 서버 quota.ts COACH_OVER_BUDGET 과 같은 값(식13) */
export const PHOTO_PER_DAY_OVER_BUDGET = 3;

export const FEATURE_LABEL: Record<Feature, string> = {
  ai_plan: 'AI 개인화 플랜',
  ai_coach: 'AI 코치',
  ai_diet: 'AI 식단',
  routine_reco: '루틴 추천',
  body_project: '내 변화 프로젝트',
  photo_meal: '사진으로 기록',
  nutrition: '비타민 · 무기질',
  health_sync: '워치 · 건강 앱 연동',
};

export const FEATURE_DESC: Record<Feature, string> = {
  ai_plan: '신체 정보·목표·환경을 반영해 분할과 종목을 직접 구성합니다.',
  ai_coach: '내 기록을 읽고 답하는 코치에게 물어봅니다(하루 30회).',
  ai_diet: '목표 칼로리와 식사 환경에 맞춘 하루 식단을 구성합니다.',
  routine_reco: '정석 루틴 중 지금 조건에 가장 맞는 것을 고르고, 내 루틴에 모자란 부위의 종목을 추천합니다.',
  body_project: '목표 몸까지의 맞춤 루틴·단계별 식단·4주 체크인을 진행합니다.',
  photo_meal: '먹은 음식을 찍으면 칼로리 · 단백질을 추정해 오늘 기록에 넣습니다.',
  nutrition: '기록한 음식의 비타민 · 무기질을 성별 · 나이 기준과 견줘 봅니다.',
  health_sync: '워치 · 체중계가 건강 앱에 남긴 기록을 가져오고, 끝낸 운동을 건강 앱에 남깁니다.',
};

/** 잠금 화면에서 "무료로도 됩니다" 를 보여 주기 위한 목록 */
export const FREE_HIGHLIGHTS: readonly string[] = [
  '루틴 라이브러리 전체 사용',
  '운동 세션·세트 기록·개인 기록(PR)',
  '종목별 자세 영상 · 실수/교정 포인트',
  '체중 기록과 추세, 기본 신체 지표',
];

// ─── 스토어 상품 ───────────────────────────────────────────────────────────
// ⚠️ 여기 id·가격은 App Store Connect / Play Console 에 등록한 값과
//    반드시 글자 그대로 일치해야 한다. 가격은 스토어에서 받아온 값이 있으면
//    그쪽이 우선이고, 이 값은 로딩 전에 잠깐 보여 주는 기본값이다.
export interface SubProduct {
  id: string;
  label: string;
  price: string;
  period: string;
  note?: string;
  /** 우리가 권하는 요금제 — 표에 '강력 추천'이 붙는다. 프리미엄이다(12/25 대표: 맥스를 떠밀지 않는다) */
  best?: boolean;
  /** 스토어 무료 체험 기간(예: '1개월') — 스토어에서 받아온 값, 없으면 체험 없음 */
  trial?: string;
  /** 스토어에 아직 없는 상품(콘솔에 올리기 전) — 사지 못하게 '준비 중' */
  unavailable?: boolean;
  /** 숫자 가격 — 월 환산 · 하루 환산 계산용(원화일 때만 화면에 쓴다) */
  amount?: number;
  /** 통화(스토어 값) — 'KRW' 가 아니면 환산 문구를 숨긴다 */
  currency?: string;
  /** 연간 상품 */
  yearly?: boolean;
}

export const PRODUCTS: readonly SubProduct[] = [
  { id: 'mt_pro_monthly', label: 'PREMIUM', price: '₩9,900', period: '/월', best: true, amount: 9900, currency: 'KRW' },
  { id: 'mt_max_monthly', label: 'MAX', price: '₩19,900', period: '/월', amount: 19900, currency: 'KRW' },
];
/**
 * 연간 상품(12/16, 필라이즈 벤치마크 4절 — 대표 OK). 스토어(App Store 같은 구독 그룹 · Play 새 구독)와 RevenueCat
 * offering 'yearly' 에 연간 패키지로 올리고(revenuecat.ts) 아래 YEARLY_ON_SALE 에 있으면 결제 화면에서 [연간 · 월간]을 고를 수 있다.
 */
export const YEARLY_PRODUCTS: readonly SubProduct[] = [
  { id: 'mt_pro_yearly', label: 'PREMIUM', price: '₩59,900', period: '/년', best: true, amount: 59900, currency: 'KRW', yearly: true },
  { id: 'mt_max_yearly', label: 'MAX', price: '₩159,000', period: '/년', amount: 159000, currency: 'KRW', yearly: true },
];
/**
 * 지금 파는 연간 — PREMIUM 연 59,900원(월 4,992원꼴, 2027-01-03 대표). 스토어에 상품이 올라간 뒤에만 보인다(없으면 unavailable).
 * 여기 없으면 스토어에 있어도 앱은 팔지 않는다. 이미 쓰는 사람의 연간은 그대로 읽고 보여 준다.
 */
export const YEARLY_ON_SALE: readonly string[] = ['mt_pro_yearly'];
/** 지금 살 수 있는 상품 — 스토어에 있고, 파는 요금제이고, 연간이면 파는 것만 */
export const onSale = (p: SubProduct): boolean => !p.unavailable && (MAX_ON_SALE || !isMaxProduct(p.id)) && (!p.yearly || YEARLY_ON_SALE.includes(p.id));
/** 팔지 않는 요금제를 목록에서 살 수 없는 것으로 — 스토어에는 쓰던 사람의 갱신을 위해 남아 있다 */
export const listed = (all: readonly SubProduct[]): SubProduct[] => all.map((p) => (!MAX_ON_SALE && isMaxProduct(p.id) ? { ...p, unavailable: true } : p));

/** 맥스 상품 id — 서버 entitlement.ts MAX_PRODUCT */
export const MAX_PRODUCT = 'mt_max_monthly';
/** 맥스 상품(월간 · 연간) — 서버 entitlement.ts MAX_PRODUCTS 와 같게 */
export const MAX_PRODUCTS: readonly string[] = ['mt_max_monthly', 'mt_max_yearly'];
/** 'mt_max_yearly' · 'mt_max_monthly:p1m'(Play 기본 요금제) 모두 맥스 */
export const isMaxProduct = (id?: string | null): boolean => !!id && MAX_PRODUCTS.includes(id.split(':')[0]);
/** 스토어가 답하기 전의 목록 — 월간은 기본값으로 보이고, 연간은 스토어가 '있다'고 답한 뒤에만 연다 */
export const DEFAULT_PRODUCTS: readonly SubProduct[] = listed([...PRODUCTS, ...YEARLY_PRODUCTS.map((p) => ({ ...p, unavailable: true }))]);
/**
 * 맥스를 고른 사람에게 알려 줄, 무료 체험이 달린 프리미엄 상품(같은 결제 주기 먼저). 체험은 프리미엄에만 단다(12/25 대표).
 * 이 사람에게 스토어가 체험을 주지 않으면(이미 씀) undefined — 없는 무료를 말하지 않는다.
 * 콘솔에 맥스 체험이 남아 있어도 알려 준다 — 앱은 맥스에 무료라고 쓰지 않으므로, 이 줄이 없으면 체험이 있다는 말이 통째로 사라진다.
 */
export function premiumTrialOf(products: readonly SubProduct[], picked: SubProduct): SubProduct | undefined {
  if (!isMaxProduct(picked.id)) return undefined;
  const has = products.filter((p) => !!p.trial && onSale(p) && !isMaxProduct(p.id));
  return has.find((p) => !!p.yearly === !!picked.yearly) ?? has[0];
}
/**
 * 목표 몸 화면의 'PREMIUM N일 무료 체험 후 월 …' — 스토어가 준 기간이 먼저다. 콘솔에 달린 기간과 다른 날짜를 말하지 않는다(12/25).
 * 목록을 아직 못 받았으면(기본값 그대로) undefined — 화면이 TRIAL_DAYS 를 쓴다. 이 사람에게 스토어가 체험을 주지 않으면 null — 체험 말을 뺀다.
 */
export function monthlyTrialOf(list: readonly SubProduct[]): string | null | undefined {
  const m = list.find((p) => p.id === PRODUCTS[0].id);
  return !m || m === PRODUCTS[0] ? undefined : m.trial ?? null;
}
export const isYearlyProduct = (id?: string | null): boolean => !!id && YEARLY_PRODUCTS.some((p) => p.id === id.split(':')[0]);
/**
 * 요금제 갈아타기(12/25 대표 — "9900쓰다가 갑자기 연간으로 끊거나, 연간 쓰다가 갑자기 맥스로가거나"). 규칙은 둘이고, 낸 돈은 어느 쪽이든 버려지지 않는다.
 *  · up 맥스로 올리기: 바로 바뀐다. 남은 값은 애플이 돌려주고, 구글은 새 요금에서 빼거나 날짜로 잇는다(playChangeMode)
 *  · period 월간 ↔ 연간 · down 맥스에서 내리기: 낸 기간을 다 쓰고 다음 결제일부터
 * 애플은 구독 그룹의 단계로 이렇게 한다 — 맥스 상품은 모두 1단계, 프리미엄 상품(대기자용 둘까지)은 모두 2단계여야 한다.
 * 같은 단계에 두면 연간을 쓰다 맥스 월간을 산 사람이 1년이 끝난 뒤에야 맥스가 된다(https://developer.apple.com/app-store/subscriptions/).
 * down 은 앱에서 팔지 않는다: 아이폰은 App Store 구독 화면에서, 안드로이드는 해지하고 끝난 뒤 시작한다(구독 화면이 그렇게 안내한다).
 */
export type SwitchKind = 'same' | 'up' | 'period' | 'down';
export function switchKind(from: string | null | undefined, to: string): SwitchKind {
  if (isMaxProduct(from) !== isMaxProduct(to)) return isMaxProduct(to) ? 'up' : 'down';
  return isYearlyProduct(from) === isYearlyProduct(to) ? 'same' : 'period';
}
/**
 * 구글에서 요금제를 바꿀 때 돈을 계산하는 방식.
 *  · 주기만 바꾸면 결제일은 그대로고 그날부터 새 값을 낸다. 차액 방식은 한 달 값이 비싸질 때만 되는데, 월간 → 연간은 싸진다
 *  · 올릴 때는 결제일을 그대로 두고 남은 기간의 차액만 낸다
 *  · 1년 구독 → 월 구독은 새 가격(한 달 치)만 내고 남은 값은 날짜로 이어진다. 결제일을 그대로 두면 1년치에 가까운
 *    차액이 한 번에 나가 버튼에 적힌 월 가격과 달라진다
 *  · 무료가 한 달 넘게 남은 사람(대기자 · 초대 코드 3개월)이 맥스 월간으로 올릴 때도 새 가격만 낸다(12/31). 차액 방식은 남은 무료 기간
 *    전체의 차액을 오늘 한 번에 받아, 버튼에 적힌 월 가격보다 많이 나간다(freeLeftMs)
 * https://developer.android.com/google/play/billing/subscriptions
 */
const MONTH_MS = 30 * 86_400_000;
export const playChangeMode = (from: string, to: string, freeLeftMs = 0): 'CHARGE_PRORATED_PRICE' | 'CHARGE_FULL_PRICE' | 'WITHOUT_PRORATION' =>
  (switchKind(from, to) !== 'up' ? 'WITHOUT_PRORATION'
    : !isYearlyProduct(to) && (isYearlyProduct(from) || freeLeftMs > MONTH_MS) ? 'CHARGE_FULL_PRICE' : 'CHARGE_PRORATED_PRICE');

/**
 * 앱 안 초대 코드 칸(12/16 지인 배포) — 지인에게 카톡으로 보낸 코드(서버 promoCodes, 맥스 3개월)를 앱에서 넣는다.
 * 홈 '초대 코드가 있나요?' 카드 · 구독 화면 코드 칸 · 설정 › 구독. 애플 3.1.1(앱 안 코드로 기능 열기) 때문에
 * 1.1.3 심사 전에 false 로 두고 코드 푸시하면 앱 안 칸이 모두 숨는다(웹 구독 화면 칸은 그대로).
 * 2027-01-01(한국 시각)부터 코드는 무료 자격까지만 준다 — 결제 수단을 등록해야 시작된다(utils/waitlistOffer.ts codeNeedsCard, 판정은 서버 시계).
 */
export const INVITE_CODE_IN_APP = false; // 1.1.3 심사용(12/22) — 앱 안 칸은 숨고, 링크 페이지 · 웹 구독 화면 코드는 그대로

/**
 * 식사 가이드('어디서 먹어요?')에서 고른 조합을 **기록**하는 것을 어느 요금제에 둘지(12/21, 대표 결정 대기).
 * null = 누구나. 가이드는 앱에 든 표만 쓰고 서버를 부르지 않아 비용이 없다 — 그래서 우선 열어 뒀다.
 * 묶으려면 Feature 를 적는다(예: 'photo_meal' = 맥스). 보기는 언제나 누구나다.
 */
export const EAT_GUIDE_LOG_FEATURE: Feature | null = null;
/** 지인 초대 코드 — 링크 페이지(/app?code=…)와 안내 문구에 쓴다. 서버 promoCodes/{코드} 가 실제 혜택을 정한다 */
export const FRIEND_CODE = 'MTFRIENDS';

/**
 * 무료 체험 일수(12/25 대표: 대기자가 아닌 사람도 14일, 결제 수단 등록 뒤). 0 이면 체험 없음.
 * **프리미엄(mt_pro_monthly · mt_pro_yearly)에만 있고 맥스에는 없다**(12/25 대표). 글로 적을 때는 '프리미엄'을 꼭 붙인다.
 * 실제 기간은 스토어 설정이 정한다 — App Store 도입 혜택 2주 · Play 체험 혜택 14일. 바꿀 때 셋을 같이 바꾼다.
 * 구독 화면과 목표 몸 화면은 스토어가 준 값(storeTrial · monthlyTrialOf)을 쓰고, 이 숫자는 스토어 값을 받기 전에만 쓴다.
 */
export const TRIAL_DAYS = 14;

/**
 * 카드 없는 서버 체험(웹 · 결제 키 전) — 2026-11-28 대표 결정으로 닫았다: 무료 기간도 결제 수단을 등록해야 시작한다.
 * 무료 체험은 앱의 스토어 결제창(등록 → 끝나면 자동 결제, 그 전에 언제든 해지)으로만 준다. 서버 subscription.ts 와 같은 값.
 */
export const NO_CARD_TRIAL = false;

export const PRO_NAME = '구독';

// ─── 법적 고지 링크 ─────────────────────────────────────────────────────────
// 자동갱신 구독은 심사에서 이용약관(EULA)·개인정보처리방침 링크가 필수다(Apple 3.1.2).
// 회원가입의 동의 절차도 같은 페이지를 가리킨다. 페이지는 public/ 의 정적 HTML 로
// Firebase Hosting 에 함께 배포된다.
export const LEGAL = {
  terms: 'https://military-tracker-96bdd.web.app/terms',
  privacy: 'https://military-tracker-96bdd.web.app/privacy',
  /** 문의·지원 — 스토어 양식의 지원 URL/이메일과 같은 값으로 둘 것 */
  support: 'mailto:militaryfriends.official@gmail.com',
} as const;

/** 약관 1.2 · 방침 1.6 의 시행일(공고 2026-12-25) — 그 전까지 설정 맨 아래에 '바뀐다'고 알린다. 다음에 바꿀 때 이 날짜를 고친다 */
export const LEGAL_NEXT_FROM = Date.parse('2027-01-01T00:00:00+09:00');
/** 방침 1.7 의 시행일(공고 2027-01-02) — 다른 앱 기록 가져오기. 그 전까지 설정 맨 아래에서 알린다 */
export const PRIVACY_NEXT_FROM = Date.parse('2027-01-09T00:00:00+09:00');
