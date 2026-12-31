/**
 * 구독 안내 창을 언제 띄우나(12/26 대표 "제일 소비유혹에 잘 넘어갈 것 시점에 구독 알림팝업을 띄워주는 로직 구현하자").
 * 순수 함수(시험: __tests__/subNudge1226.test.ts). 띄우는 일은 components/SubNudge.tsx 가 한다.
 *
 * 무료로 쓰는 사람이 '이거 어떻게 하지'를 막 느낀 네 순간에만, 그것을 풀어 주는 기능 하나를 보여 준다.
 *  · pick     같은 부위 자세를 한자리에서 네 개째 보고 종목 목록으로 돌아왔다
 *  · stuck    같은 종목 자세를 7일 안에 세 번째 보고 나왔다
 *  · record   전에도 하던 종목에서 최고 기록을 세운 운동을 마쳤다
 *  · protein  저녁까지 적었는데 오늘 단백질이 모자라다. 저녁을 적기 전에는 누구나 모자라니 묻지 않는다
 *
 * 닫은 사람을 조르지 않는다(전자상거래법의 반복간섭) : 7일에 한 번까지, 세 번 닫으면 30일을 쉰다. 해지해서 끝난 사람도 7일을 쉰다.
 * 쉬는 날수와 '오늘 다른 것이 떴나'는 장부(utils/nudgeLedger.ts)가 정한다.
 * 모르는 것(구독 상태 · 가입한 때 · 스토어 값)이 하나라도 있으면 띄우지 않는다.
 */
import { onSale, PRODUCTS, type Feature, type SubProduct } from '../config/entitlements';
import type { MealRecord, Subscription } from '../types';
import { offerResting, REST_DAYS } from './nudgeLedger';
import { waitlistOffer } from './waitlistOffer';

const DAY_MS = 86_400_000;

export type NudgeKind = 'pick' | 'stuck' | 'record' | 'protein';

/** 순간마다 여는 기능. 창에 쓰는 말은 이 기능이 정말 하는 일(entitlements.ts FEATURE_DESC)만 말한다 */
export const NUDGE_FEATURE: Record<NudgeKind, Feature> = {
  pick: 'routine_reco',
  stuck: 'ai_coach',
  record: 'body_project',
  protein: 'ai_diet',
};

/** 이만큼은 봐야 '자세를 봤다'. 잘못 누르고 바로 나온 것은 세지 않는다 */
export const VIEW_MIN_MS = 3_000;
/** 이보다 오래 쉬었으면 다른 자리. 같은 종목을 이 안에 다시 연 것은 한 번으로 친다 */
export const SIT_GAP_MS = 10 * 60_000;
export const PICK_VIEWS = 4;
export const STUCK_VIEWS = 3;
export const STUCK_DAYS = 7;
export const PROTEIN_HOUR = 17;
export const PROTEIN_DAYS = 3;
export const PROTEIN_SHORT_G = 20;
/** 단백질이 0 으로 적힌 음식이 합쳐서 이만큼이면 정말 0 인지 안 적은 것인지 모른다 */
export const NO_PROTEIN_KCAL = 100;
export const JOINED_DAYS = 1;
export const TROUBLE_QUIET_MS = 10 * 60_000;
const VIEW_MAX = 60;

/** 이 기기에만 적어 둔다(서버로 보내지 않는다) */
export interface NudgeSaved {
  /** 자세를 본 때 */
  views: { id: string; at: number }[];
  /** 마지막으로 띄우거나 닫은 때. 없으면 0 */
  last: number;
  /** 닫은 수 */
  closes: number;
  /** 구독 화면을 본 때. 가입 첫날 것은 적지 않는다(온보딩 끝에 저절로 한 번 뜬다) */
  paywall: number;
}

export function normNudge(raw: unknown, now: number): NudgeSaved {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof NudgeSaved, unknown>>;
  // 폰 시계를 앞으로 돌렸다 되돌리면 앞날에 적은 것이 남는다. 지금으로 당겨 쉬는 날이 끝없이 늘지 않게 한다
  const time = (x: unknown): number => (typeof x === 'number' && x > 0 ? Math.min(x, now) : 0);
  const views = (Array.isArray(v.views) ? (v.views as { id?: unknown; at?: unknown }[]) : [])
    .filter((x) => !!x && typeof x.id === 'string' && time(x.at) > now - STUCK_DAYS * DAY_MS)
    .map((x) => ({ id: x.id as string, at: time(x.at) }));
  return { views, last: time(v.last), closes: typeof v.closes === 'number' && v.closes > 0 ? Math.floor(v.closes) : 0, paywall: time(v.paywall) };
}

export function addView(views: NudgeSaved['views'], id: string, at: number): NudgeSaved['views'] {
  return [...views.filter((v) => !(v.id === id && at - v.at < SIT_GAP_MS)), { id, at }].slice(-VIEW_MAX);
}

export const stuckOn = (views: NudgeSaved['views'], id: string, now: number): boolean =>
  views.filter((v) => v.id === id && now - v.at < STUCK_DAYS * DAY_MS).length >= STUCK_VIEWS;

/** 한자리에서 같은 부위 자세를 네 개째 봤으면 그 부위. 마지막에 본 종목의 부위로 센다 */
export function pickingPart<P extends string>(views: NudgeSaved['views'], partOf: (id: string) => P | undefined, now: number): P | null {
  const part = views.length ? partOf(views[views.length - 1].id) : undefined;
  if (!part) return null;
  const seen = new Set<string>();
  let next = now;
  for (let i = views.length - 1; i >= 0 && next - views[i].at < SIT_GAP_MS; i--) {
    if (partOf(views[i].id) === part) seen.add(views[i].id);
    next = views[i].at;
  }
  return seen.size >= PICK_VIEWS ? part : null;
}

/** 저녁까지 적은 오늘, 목표에서 모자란 단백질(g). 물을 때가 아니면 null */
export function proteinShort(
  meals: readonly MealRecord[],
  o: { uid: string; target: number; today: string; hour: number },
): number | null {
  const mine = meals.filter((m) => m.userId === o.uid);
  const eaten = mine.filter((m) => m.date === o.today);
  const has = (...slots: string[]) => eaten.some((m) => slots.includes(m.t));
  // 아침도 점심도 없으면 모자란 게 아니라 안 적은 것이다. 간식은 한 끼로 치지 않는다
  if (o.hour < PROTEIN_HOUR || !has('저녁') || !has('아침', '점심')) return null; // i18n-skip
  if (new Set(mine.filter((m) => m.src === 'manual').map((m) => m.date)).size < PROTEIN_DAYS) return null;
  // 모르는 것이 섞이면 합계를 믿을 수 없다 : 값을 못 찾아 0kcal 로 남은 음식, 단백질을 비워 두고 적은 음식
  const foods = eaten.flatMap((m): { kcal: number; p: number }[] => (m.items?.length ? m.items : [m]));
  if (foods.some((x) => !(x.kcal > 0))) return null;
  if (foods.reduce((a, x) => a + (x.p > 0 ? 0 : x.kcal), 0) >= NO_PROTEIN_KCAL) return null;
  const short = Math.round(o.target - eaten.reduce((a, m) => a + m.p, 0));
  return short >= PROTEIN_SHORT_G ? short : null;
}

/**
 * 대기자 · 초대 코드로 무료를 받을 사람인가. 명단을 아직 확인하지 못했으면 null(이메일 인증 전 · 확인 실패).
 * 모르고 14일 무료로 시작하면 3개월을 놓친다. 홈의 '사전 신청하셨나요?'를 닫은 사람은 신청하지 않은 것으로 본다.
 */
export const freeWaiting = (sub: Subscription, saidNo: boolean): boolean | null =>
  (waitlistOffer(sub) ? true : sub.waitlist || saidNo ? false : null);

export interface NudgeGate {
  now: number;
  kind: NudgeKind;
  /** 지금 화면(usePathname) */
  path: string;
  /** 서버가 준 내 문서를 이번에 받았나. 받기 전에는 구독했는지 모른다 */
  known: boolean;
  /** 프리미엄 · 맥스 · 무료 이용 중 · 관리자 */
  pro: boolean;
  /** 기간이 지났는데 갱신됐는지 아직 모르거나, 결제는 했는데 아직 안 열린 계정 */
  checking: boolean;
  /** 대기자 · 초대 코드로 무료를 받을 수 있는 사람. 그 안내가 따로 있다. 아직 모르면 null */
  offer: boolean | null;
  /** 쓰기 시작한 지 며칠(rateMoment.ts daysSinceFirst). 모르면 NaN */
  joinedDays: number;
  inWorkout: boolean;
  /** 며칠 쉬어 가는 중인가(12/30). 쉬겠다는 사람에게 권하지 않는다. 결제 안내는 이 문을 지나지 않아 그대로 나온다 */
  away: boolean;
  /** 다른 창이나 화면 둘러보기가 떠 있나 */
  busy: boolean;
  /** 서버에 못 올린 기록이 남아 있나 */
  unsaved: boolean;
  /** 오류 화면을 본 지 몇 ms(services/rating.ts). 본 적 없으면 null */
  troubleMs: number | null;
  /** 해지해서 구독(무료 포함)이 끝난 때. 없으면 0. 끊은 것도 한 번 거절한 것이다 */
  endedAt: number;
  /** 오늘 별점 창을 불렀나. 별점은 한 기기에 한 번뿐이라 그쪽이 먼저다 */
  ratedToday: boolean;
  saved: NudgeSaved;
}

/** 띄워도 되는 화면. 첫 실행 · 결제 · 목표 몸 고르기에는 없다 */
const PLACE: Record<NudgeKind, RegExp> = {
  pick: /^\/tabs\/form$/,
  stuck: /^\/(tabs|routine|history|library)(\/|$)/,
  record: /^\/tabs(\/|$)/,
  protein: /^\/tabs(\/|$)/,
};

export type NudgeStop = 'unknown' | 'pro' | 'offer' | 'firstDay' | 'workout' | 'away' | 'place' | 'busy' | 'trouble' | 'rated' | 'paywall' | 'rest';

const resting = (now: number, at: number, days: number): boolean => at > 0 && now - at < days * DAY_MS;

/** 지금 띄우면 안 되는 까닭. 띄워도 되면 null */
export function nudgeStop(g: NudgeGate): NudgeStop | null {
  if (!g.known || g.checking) return 'unknown';
  if (g.pro) return 'pro';
  if (g.offer !== false) return g.offer ? 'offer' : 'unknown';
  if (!(g.joinedDays >= JOINED_DAYS)) return 'firstDay';
  if (g.inWorkout) return 'workout';
  if (g.away) return 'away';
  if (!PLACE[g.kind].test(g.path)) return 'place';
  if (g.busy) return 'busy';
  if (g.unsaved || (g.troubleMs !== null && g.troubleMs < TROUBLE_QUIET_MS)) return 'trouble';
  if (g.ratedToday) return 'rated';
  if (resting(g.now, g.saved.paywall, REST_DAYS)) return 'paywall';
  if (offerResting(g.now, { ...g.saved, endedAt: g.endedAt })) return 'rest';
  return null;
}

export interface NudgePrice { price: string; /** 이 사람이 받을 무료 기간. 이미 썼으면 null */ trial: string | null }

/** 스토어가 지금 준 프리미엄 월간 값과 무료 기간. 스토어가 답하지 않았으면 null(창을 띄우지 않는다) */
export function nudgePrice(list: readonly SubProduct[]): NudgePrice | null {
  const m = list.find((p) => p.id === PRODUCTS[0].id);
  return !m || m === PRODUCTS[0] || !onSale(m) ? null : { price: m.price, trial: m.trial ?? null };
}

/** 끄는 스위치. 콘솔에서 손으로 적는 값이라 글자("false" · "off")로 적어도 꺼진다. 적은 것이 없으면 켜짐 */
export const switchedOff = (v: unknown): boolean => /^(false|off|0)$/i.test(String(v).trim());

/** 한국어 글에서는 ₩9,900 을 9,900원으로. 다른 돈은 스토어가 준 글자 그대로 */
export const wonText = (price: string): string => (/^₩[\d,]+$/.test(price) ? `${price.slice(1)}원` : price); // i18n-skip
