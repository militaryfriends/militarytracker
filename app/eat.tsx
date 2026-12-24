/**
 * 식사 가이드(2026-12-21) — 식단 탭 '어디서 먹어요?'에서 들어온다.
 * 집밥 · 자취 · 편의점 · 프랜차이즈 · 식당 다섯 상황에서 "이번 끼니에 뭘 얼마나"를 보여 주고, 고른 조합을 그대로 기록한다.
 * 숫자는 전부 번들 표(src/data/eatGuide.json) 값 — 식약처 식품영양성분 DB · 브랜드 공식 영양성분표 · 앱 음식표.
 * 계산은 src/utils/eatGuide.ts(순수 함수). 서버를 쓰지 않아 요금제와 무관하게 열린다.
 * '최근' 탭(12/21) — 지난 기록이 있을 때만 맨 앞에. 어제 같은 끼니 · 자주 먹은 것 · 최근에 먹은 것을 기록에 적힌 값 그대로 다시 담는다(src/utils/mealReuse.ts).
 * 처음 열 탭은 주소로 받는다 — '/eat?tab=recent'(식단 탭의 '최근 먹은 것 다시 담기'). 값이 없으면 집밥.
 */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../src/components/Text';
import { colors, themed, useThemeMode } from '../src/theme';
import { FONT, PressableScale, haptic } from '../src/ui';
import { Screen, TopBar, PrimaryBtn, useSafeBack } from '../src/components/ui';
import { showAlert } from '../src/utils/alert';
import { useAuthStore } from '../src/stores/authStore';
import { useAppStore } from '../src/stores/appStore';
import { calcBodyStats } from '../src/utils/body';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { EAT_GUIDE_LOG_FEATURE } from '../src/config/entitlements';
import { localDate } from '../src/services/workoutService';
import { fmtDateKo } from '../src/utils/stats';
import { saveMeal, mealOfNow, sumItems, MEAL_SLOTS } from '../src/services/mealService';
import { flushPendingMeals, queueMealSave } from '../src/services/mealSync';
import {
  eatTabOf, goalOf, guideBrand, guideSets, mealBudget, rankDishes, reusedQty, searchItems, toItem, toMealItems, toStaple,
  type BrandCat, type Combo, type EatData, type EatItem, type EatTab, type Part, type Reused, type Slot, type Staple,
} from '../src/utils/eatGuide';
import {
  frequentItems, recentItems, reuseAddMult, reuseName, reuseRowId, reuseStep, sameSlotYesterday, REUSE_MAX, type ReuseRow,
} from '../src/utils/mealReuse';
import { t, tr } from '../src/i18n';

type Where = EatTab;
interface TrayRow { id: string; it: EatItem; q: number; step: number; prefix: string }

/** 찾기에서 견주는 글자 — 띄어쓰기 · 대소문자를 없애고, 흔히 다르게 적는 말은 표의 표기로('돈까스' → '돈가스': 찾기 칸 예시가 0건이었다, 12/24) */
const findKey = (x: string) => x.replace(/\s+/g, '').toLowerCase().replace(/까스/g, '가스'); // i18n-skip
const WHERE: [Where, string][] = [['home', '집밥'], ['solo', '자취'], ['cvs', '편의점'], ['brand', '프랜차이즈'], ['dish', '식당'], ['find', '찾기 · 직접 입력']];
const CATS: [BrandCat | 'all', string][] = [
  ['all', '전체'], ['burger', '버거'], ['sandwich', '샌드위치'], ['salad', '샐러드'], ['dosirak', '도시락'],
  ['chicken', '치킨'], ['pizza', '피자'], ['cafe', '카페'], ['bakery', '베이커리'],
];
const DISH_GROUPS: [string, string][] = [
  ['ksoup', '국 · 찌개 · 탕'], ['krice', '밥 · 덮밥'], ['kmeat', '고기 · 구이'], ['noodle', '면'], ['bunsik', '분식'],
  ['china', '중식'], ['japan', '일식'], ['west', '양식'], ['chicken', '치킨'], ['drink', '술'],
];
const STAPLE_GROUPS: [string, string][] = [
  ['r', '밥 · 탄수화물'], ['p', '단백질'], ['u', '국 · 찌개'], ['v', '채소 · 반찬'], ['f', '과일 · 유제품 · 간식'], ['q', '간편식'], ['d', '마실 것'],
];
const KINDS: [string, string][] = [['m', '메인'], ['s', '사이드'], ['d', '음료'], ['t', '디저트'], ['x', '소스 · 추가'], ['e', '세트']];
const kindOf = (k: string) => ('abcx'.includes(k) ? 'x' : k);

const LEAD: Record<Where, string> = {
  recent: '전에 기록한 음식을 그때 양과 숫자 그대로 다시 담아요.',
  home: '반찬은 그대로 두고 밥 양으로 맞추는 게 가장 쉬워요.',
  solo: '즉석밥 · 계란 · 닭가슴살처럼 오래 두는 재료로만 짰어요.',
  cvs: '편의점 값은 제품마다 달라요. 포장 뒷면 영양성분표가 있으면 그 숫자가 우선이에요.',
  brand: '브랜드를 고르면 이번 끼니 기준에 맞는 조합부터 보여 드려요.',
  dish: '식당 1인분 값이에요. 가게마다 양이 달라 어림으로 봐 주세요.',
  find: '브랜드 · 메뉴 · 재료 이름으로 찾아요. 표에 없는 음식은 숫자를 직접 넣을 수 있어요.',
};
const TAG: Record<Combo['tag'], string> = {
  dense: '열량 대비 단백질 많음', protein: '단백질 가장 많음', light: '가장 가볍게', fit: '기준 안', set: '',
};
/** 브랜드 표를 읽을 때 알아야 하는 것 — 공식 표의 각주 그대로 */
const BRAND_NOTE: Record<string, string> = {
  서브웨이: '15cm 샌드위치 값은 위트 빵 + 채소 + 고기 기준이에요. 치즈 · 소스는 빠져 있어 조합에 따로 더했어요. 랩은 치즈 · 소스가 든 값이에요.',
  샐러디: '공식 표에 드레싱이 포함됐는지 적혀 있지 않아요.',
  한솥도시락: '공식 표에 열량만 있어요. 단백질을 알 수 없어 열량으로만 골랐어요.',
};
/** 감량 중 서브웨이는 조합에 치즈를 넣지 않는다(eatGuide withExtras) — 안내도 그 동작대로(12/21 7회차 B2) */
const BRAND_NOTE_CUT: Record<string, string> = {
  서브웨이: '15cm 샌드위치 값은 위트 빵 + 채소 + 고기 기준이에요. 치즈 · 소스는 빠져 있어요. 감량 중이라 조합에는 소스만 더하고 치즈는 넣지 않았어요. 랩은 치즈 · 소스가 든 값이에요.',
};
// i18n-skip — 양 표기(반 공기 · 3/4개)는 한국어 재료 이름에 붙는 말이라 번역하지 않는다
const FRAC: Record<string, string> = { '0.25': '1/4', '0.5': '1/2', '0.75': '3/4', '1': '1', '1.25': '1과 1/4', '1.5': '1과 1/2', '2': '2' }; // i18n-skip

const num = (n: number) => Math.round(n).toLocaleString();
const unitOf = (it: EatItem) => (it.ml ? 'ml' : 'g');
const isStaple = (it: EatItem): it is Staple => (it as Partial<Staple>).key != null;
/** 지난 기록에서 다시 담는 줄('최근' 탭) — 양 · 단위 · 숫자가 기록에 적힌 그대로다 */
const isReused = (it: EatItem): it is Reused => (it as Partial<Reused>).rec != null;
const byWeight = (it: EatItem) => it.per100 || it.whole || isStaple(it);
const stepOf = (it: EatItem) => (isStaple(it) ? 0.25 : it.whole ? 0.125 : 0.5);
/** 기록의 양 표기 — "210g" · "1.5개" · "2조각"(식단 탭 기록 목록과 같은 모양) */
const qtyText = (q: number, u: string) => (u === 'g' || u === 'ml' ? `${num(q)}${u}` : `${Number.isInteger(q) ? q : q.toFixed(1)}${tr(u)}`);

/** 화면에 보이는 이름 — '최근' 목록 · 트레이 · 담기 버튼이 같은 규칙을 쓴다. 재료표 이름 · 다시 담은 것은 사전에 있으면 고른 언어로 */
const shownName = (it: EatItem) => (isReused(it) ? reuseName(it.rec) : isStaple(it) ? tr(it.n) : it.n);

// 다시 담은 것은 단위당 값 · 추정 표시까지 같아야 같은 줄이다(reuseRowId) — 값이 다른 기록을 한 줄로 합치면 더한 몫이 앞 기록의 값으로 저장된다
const rowId = (it: EatItem, prefix: string) => (isReused(it) ? reuseRowId(it.rec) : `${prefix}|${it.n}|${isStaple(it) ? it.key : ''}`);
/** 트레이에 한 줄 담기 — 이미 있으면 양을 더한다. 가짓수(12)가 찼으면 null */
function put(cur: TrayRow[], it: EatItem, qty: number, prefix: string): TrayRow[] | null {
  const id = rowId(it, prefix);
  const i = cur.findIndex((r) => r.id === id);
  if (i >= 0) {
    const had = cur[i].it;
    // 다시 담은 것끼리는 양으로 더한다(어제 150g 에 최근 210g 을 더하면 360g) — 배수만 더하면 앞 기록의 양이 한 번 더 들어간다
    const inc = isReused(it) && isReused(had) ? reuseAddMult(had.rec, it.rec, qty) : qty;
    return cur.map((r, j) => (j === i ? { ...r, q: r.q + inc } : r));
  }
  if (cur.length >= REUSE_MAX) return null;
  return [...cur, { id, it, q: qty, step: stepOf(it), prefix }];
}

function amount(it: EatItem): string {
  if (isReused(it)) return qtyText(it.rec.q, it.rec.u);
  if (it.per100) return it.ml ? t('100ml당') : t('100g당');
  if (it.whole) return t('전체 {g}g', { g: num(it.g) });
  return it.g > 0 ? `${num(it.g)}${unitOf(it)}` : '';
}
/** 담은 것의 재료 양 — 세는 말이 있으면 그 말로("3/4공기 · 158g"), 없으면 무게만 */
function stapleQty(it: Staple, q: number): string {
  const full = partText({ it, q });
  const name = `${tr(it.n)} `;
  return full.startsWith(name) ? full.slice(name.length) : full;
}
/** 조합 안의 한 줄 — "현미밥 3/4공기 158g" · "티렉스버거" · "교촌오리지날 150g" */
function partText({ it, q }: Part): string {
  if (isStaple(it)) {
    // 표기가 '1공기' · '2개'처럼 세는 말이면 그 말로(반 공기 · 3개), 'g'면 무게만
    const m = /^(\d+)([^\d\s]+)$/.exec(it.label);
    const grams = `${num(it.g * q)}${unitOf(it)}`;
    if (!m || /^(g|ml)$/i.test(m[2])) return `${tr(it.n)} ${grams}`;
    const n = Number(m[1]) * q;
    const count = Number.isInteger(n) ? String(n) : FRAC[String(n)];
    return count ? `${tr(it.n)} ${count}${m[2]} · ${grams}` : `${tr(it.n)} ${grams}`;
  }
  if (byWeight(it)) return `${it.n} ${num(it.g * q)}${unitOf(it)}`;
  return q === 1 ? it.n : `${it.n} ×${q}`;
}
const protein = (p: number | null) => (p == null ? t('단백질 정보 없음') : t('단백질 {p}g', { p: Math.round(p) }));

export default function EatScreen() {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const goBack = useSafeBack('/tabs/diet');
  const router = useRouter();
  const { can } = useEntitlement();
  const user = useAuthStore((s) => s.user);
  const profile = useAppStore((s) => s.profile);
  const weights = useAppStore((s) => s.weights);
  const bodyProject = useAppStore((s) => s.project);
  const meals = useAppStore((s) => s.meals);
  const addMeal = useAppStore((s) => s.addMeal);

  // 표는 화면을 열 때 읽는다(앱 시작을 무겁게 하지 않게)
  const data = useMemo(() => require('../src/data/eatGuide.json') as EatData, []);
  // 처음 열 탭 — 주소로 받는다('/eat?tab=recent' · 식단 탭의 '최근 먹은 것'). 없으면 집밥.
  // 끼니 · 날짜도 주소로 받는다(12/23) — 식단 탭 기록 칸에서 고른 끼니 · 보고 있는 날에 담는다('/eat?slot=저녁&date=2026-12-22')
  const { tab, slot: slotParam, date: dateParam } = useLocalSearchParams<{ tab?: string; slot?: string; date?: string }>();
  const [slot, setSlot] = useState<Slot>(() => ((MEAL_SLOTS as readonly string[]).includes(slotParam ?? '') ? slotParam : mealOfNow()) as Slot);
  const [where, setWhere] = useState<Where>(() => eatTabOf(tab));
  const [cat, setCat] = useState<BrandCat | 'all'>('all');
  const [brandName, setBrandName] = useState<string | null>(null);
  const [kind, setKind] = useState('m');
  const [group, setGroup] = useState('ksoup');
  const [sGroup, setSGroup] = useState('p');
  const [q, setQ] = useState('');
  // 재료 찾기(집밥 · 자취 · 편의점) · 식당 메뉴 순서(12/23) — 종류 칸을 넘기며 찾지 않게
  const [sq, setSq] = useState('');
  const [abc, setAbc] = useState(false);
  const [tray, setTray] = useState<TrayRow[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // 직접 입력(표에 없는 음식)
  const [cName, setCName] = useState('');
  const [cKcal, setCKcal] = useState('');
  const [cP, setCP] = useState('');

  const st = useMemo(() => (profile ? calcBodyStats(profile, weights, bodyProject) : null), [profile, weights, bodyProject]);
  // 신체 정보가 없으면 영양성분표의 1일 기준치(2,000kcal · 단백질 55g)로 보여 준다
  const dayKcal = st ? Number(st.kcal) : 2000;
  const dayP = st ? Number(st.protein) : 55;
  const goal = st ? goalOf(dayKcal, Number(st.tdee)) : 'keep';
  const today = localDate();
  // 담을 날 — 지난 날만(앞날은 오늘로). 그날 먹은 양으로 이번 끼니 기준을 잡는다
  const logDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && dateParam <= today ? dateParam : today;
  const eaten = meals.filter((m) => m.date === logDate && m.userId === user?.uid).reduce((a, m) => a + m.kcal, 0);
  const budget = useMemo(() => mealBudget(dayKcal, dayP, slot, eaten, goal), [dayKcal, dayP, slot, eaten, goal]);

  // 지난 기록에서 다시 담기 — 스토어에 이미 있는 내 기록만 본다(서버를 새로 읽지 않는다)
  const uid = user?.uid;
  const mine = useMemo(() => meals.filter((m) => m.userId === uid), [meals, uid]);
  const recent = useMemo(() => recentItems(mine, 20), [mine]);
  const frequent = useMemo(() => frequentItems(mine, 2, 8), [mine]);
  const yesterday = useMemo(() => sameSlotYesterday(mine, slot, today), [mine, slot, today]);
  const hasRecent = recent.length > 0;
  // 기록이 없으면 '최근' 탭 자체가 없다
  const view: Where = where === 'recent' && !hasRecent ? 'home' : where;
  const tabs = useMemo<[Where, string][]>(() => (hasRecent ? [['recent', '최근'], ...WHERE] : WHERE), [hasRecent]);

  const brand = useMemo(() => {
    const b = brandName ? data.brands.find((x) => x.n === brandName) : null;
    return b ? { ...b, items: b.i.map(toItem) } : null;
  }, [data, brandName]);
  const guide = useMemo(() => (brand ? guideBrand(brand, budget, goal) : null), [brand, budget, goal]);
  const sets = useMemo(
    () => (view === 'home' || view === 'solo' || view === 'cvs' ? guideSets(data.sets[view], data.staples, budget, goal) : []),
    [data, view, budget, goal],
  );
  const staples = useMemo(() => Object.entries(data.staples).map(([k, r]) => toStaple(k, r)), [data]);
  const riceStaple = useMemo(() => staples.find((x) => x.key === 'rice'), [staples]);
  const dishes = useMemo(() => {
    // 찾는 글자가 있으면 종류(국 · 면 …)를 가리지 않고 식당 메뉴 전체에서 찾는다
    const k = findKey(q);
    const pool = where === 'dish' && k ? data.dishes.filter((d) => findKey(d[0]).includes(k)) : data.dishes.filter((d) => d[4] === group);
    const ranked = rankDishes(pool.map(toItem), budget, goal);
    return abc ? [...ranked].sort((a, b) => a.it.n.localeCompare(b.it.n, 'ko')) : ranked;
  }, [data, group, budget, goal, q, where, abc]);
  const stapleList = useMemo(() => {
    const k = sq.replace(/\s+/g, '').toLowerCase();
    if (!k) return staples.filter((x) => x.grp === sGroup);
    return staples.filter((x) => tr(x.n).replace(/\s+/g, '').toLowerCase().includes(k) || x.n.replace(/\s+/g, '').toLowerCase().includes(k))
      .sort((a, b) => a.n.localeCompare(b.n, 'ko'));
  }, [staples, sGroup, sq]);

  // 전체 찾기 — 재료 · 식당 메뉴 · 브랜드 메뉴를 한 번에(찾기 탭을 열 때 한 번 만든다)
  const index = useMemo(() => {
    if (where !== 'find') return [];
    const out: { prefix: string; it: EatItem; nk: string }[] = [];
    for (const x of staples) out.push({ prefix: '', it: x, nk: findKey(x.n) });
    for (const d of data.dishes) out.push({ prefix: '', it: toItem(d), nk: findKey(d[0]) });
    for (const b of data.brands) for (const r of b.i) out.push({ prefix: b.n, it: toItem(r), nk: findKey(b.n + r[0]) });
    return out;
  }, [data, staples, where]);
  const found = useMemo(() => {
    const words = q.trim().split(/\s+/).map(findKey).filter(Boolean);
    const k = words.join('');
    if (where !== 'find' || k.length < 2) return [];
    // 붙여 쓴 글자가 통째로 들어 있거나, 띄어 쓴 낱말이 각각 들어 있으면 찾는다
    // ('스타벅스 아메리카노'는 표 이름이 '스타벅스 카페 아메리카노'라 통째로는 0건이었다, 12/24)
    const out: typeof index = [];
    for (const x of index) {
      if (x.nk.includes(k) || (words.length > 1 && words.every((w) => x.nk.includes(w)))) { out.push(x); if (out.length >= 60) break; }
    }
    return out;
  }, [index, q, where]);

  const total = tray.reduce((a, r) => ({ kcal: a.kcal + r.it.kcal * r.q, p: a.p + (r.it.p ?? 0) * r.q }), { kcal: 0, p: 0 });
  const over = goal !== 'gain' && total.kcal > budget.kcal;

  function add(it: EatItem, qty: number, prefix = '') {
    haptic.select();
    setTray((cur) => {
      const next = put(cur, it, qty, prefix);
      if (next) return next;
      showAlert('한 끼에 12가지까지 담아요', '담은 것을 먼저 기록하고 이어서 담아 주세요.');
      return cur;
    });
  }
  /** 어제 같은 끼니 그대로 — 한 번에 담고, 자리가 모자라면 못 담은 수를 한 번만 알린다 */
  function addAll(items: Reused[]) {
    haptic.select();
    let next = tray;
    let left = 0;
    for (const it of items) {
      const r = put(next, it, 1, '');
      if (r) next = r;
      else left += 1;
    }
    setTray(next);
    if (left > 0) showAlert('한 끼에 12가지까지 담아요', t('{n}가지는 담지 못했어요. 담은 것을 먼저 기록하고 이어서 담아 주세요.', { n: left }));
  }
  function addCustom() {
    const name = cName.trim();
    const kcal = Number(cKcal);
    if (!name || !(kcal > 0)) {
      showAlert('이름과 칼로리를 넣어 주세요', '칼로리는 포장 뒷면 영양성분표나 메뉴판에서 볼 수 있어요.');
      return;
    }
    add({ n: name.slice(0, 30), kcal, p: cP === '' ? null : Number(cP), g: 0, k: 'm', per100: false, whole: false, ml: false, mfds: false }, 1);
    setCName(''); setCKcal(''); setCP('');
  }
  // 조합을 담으면 담은 것을 바로 펼친다(12/23) — 실제 먹은 양 · 가짓수에 맞게 − + 로 고치라고(0 이 되면 빠진다)
  const addCombo = (c: Combo, prefix = '') => { c.parts.forEach((x) => add(x.it, x.q, prefix)); setOpen(true); };
  const bump = (id: string, d: number) => setTray((cur) => cur.flatMap((r) => {
    if (r.id !== id) return [r];
    // 다시 담은 것은 기록의 단위로 오르내린다(g 는 기록 양의 10%씩 5g 단위, 개 · 조각은 반 개씩 — 걸음이 고정이라 누른 만큼 되돌아온다)
    const next = isReused(r.it) ? reuseStep(r.it.rec, r.q, d > 0 ? 1 : -1) : Math.round((r.q + d * r.step) * 1000) / 1000;
    return next > 0 ? [{ ...r, q: next }] : [];
  }));

  async function record() {
    if (!user || saving || !tray.length) return;
    // 기록을 요금제에 묶었을 때만(지금은 누구나) — 보기 · 담기는 그대로 된다
    if (EAT_GUIDE_LOG_FEATURE && !can(EAT_GUIDE_LOG_FEATURE)) {
      router.push(`/subscribe?f=${EAT_GUIDE_LOG_FEATURE}` as never);
      return;
    }
    const items = tray.flatMap((r) => toMealItems([{ it: r.it, q: r.q }], r.prefix)).slice(0, 12);
    // 서버가 받는 한 끼 범위(칼로리 2만 · 단백질 2천 미만)를 넘으면 저장 전에 이유를 말한다(7차 새10) — 예전엔 '형식' 오류만 떴다
    const sum = sumItems(items);
    if (sum.kcal >= 20000 || sum.p >= 2000) {
      showAlert('한 끼로 기록하기엔 너무 커요', t('지금 담은 것은 {kcal}kcal예요. 양을 줄이거나 여러 끼로 나눠 기록해 주세요.', { kcal: Math.round(sum.kcal).toLocaleString() }));
      return;
    }
    setSaving(true);
    try {
      const { record: rec, queued } = await saveMeal(user.uid, slot, items, 'manual', logDate);
      addMeal(rec);
      haptic.success();
      if (queued) {
        queueMealSave(rec);
        showAlert('기록했어요', '이 기기에 먼저 기록했어요. 연결된 상태로 식단 탭을 열면 서버에도 올려요.');
      } else {
        void flushPendingMeals(user.uid).catch(() => {});
      }
      goBack();
    } catch (e) {
      haptic.error();
      if ((e as { code?: string })?.code === 'permission-denied') showAlert('저장하지 못했어요', '기록 내용을 저장할 수 없는 형식이에요. 음식 수와 칼로리를 확인해 주세요.');
      else showAlert('저장하지 못했어요', '연결을 확인하고 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  const pick = (w: Where) => { setWhere(w); setBrandName(null); setQ(''); setSq(''); };
  const brandList = useMemo(() => {
    const xs = data.brands.filter((b) => cat === 'all' || b.c === cat);
    return searchItems(xs, q, 200);
  }, [data, cat, q]);
  const kinds = brand ? KINDS.filter(([k]) => brand.items.some((it) => kindOf(it.k) === k)) : [];
  // 메인이 없는 브랜드(카페 · 디저트 23곳 — 메가커피 · 컴포즈 · 배스킨라빈스 …)는 처음 고른 '메인'에 메뉴가 없어
  // 열자마자 "찾는 메뉴가 없어요"가 떴다(12/24) — 그 브랜드에 있는 첫 종류를 보여 준다
  const kindOn = kinds.some(([k]) => k === kind) ? kind : kinds[0]?.[0] ?? kind;
  const menuPool = brand ? brand.items.filter((it) => (q ? true : kindOf(it.k) === kindOn)) : [];
  const menu = searchItems(menuPool, q, 120);
  // 메뉴가 많은 브랜드(12/24 — 120개로 자르던 것을 풀었다): 목록은 120개까지, 나머지는 이름으로 찾는다
  const menuMore = Math.max(0, searchItems(menuPool, q, 100000).length - menu.length);

  const row = (it: EatItem, key: string, prefix: string, qty = 1, hint?: string, title?: string) => (
    <View key={key} style={s.item}>
      <View style={{ flex: 1 }}>
        <Text style={s.itemName}>{title ?? (isStaple(it) ? `${tr(it.n)} ${it.label}` : shownName(it))}</Text>
        <Text style={s.itemSub}>
          {[amount(it), `${num(it.kcal)}kcal`, protein(it.p)].filter(Boolean).join(' · ')}
        </Text>
        {hint ? <Text style={s.itemHint}>{hint}</Text> : null}
      </View>
      <PressableScale haptic={false} onPress={() => add(it, qty, prefix)} style={[s.plus, qty < 1 && s.plusPart]} hitSlop={8}
        accessibilityRole="button" accessibilityLabel={t('{n} 담기', { n: shownName(it) })}>
        {qty < 1
          ? <Text style={s.plusPartTxt}>{qty <= 0.25 ? '+ ¼' : qty <= 0.5 ? '+ ½' : '+ ¾'}</Text>
          : <Ionicons name="add" size={20} color={colors.ink} />}
      </PressableScale>
    </View>
  );
  /** 다시 담는 줄 — 몇 번 기록했는지(자주 먹은 것), 기록에 추정 표시가 있으면 그대로 알린다 */
  const reuseRow = (x: ReuseRow, key: string, showCount: boolean) => row(
    x.it, key, '', 1,
    [showCount ? t('{n}번 기록했어요', { n: x.count }) : '', x.it.rec.approx ? t('식품표에 없어 AI 어림값으로 계산했어요') : ''].filter(Boolean).join(' · ') || undefined,
  );
  const card = (c: Combo, key: string, prefix: string) => (
    <View key={key} style={s.card}>
      {c.title ? <Text style={s.cardTitle}>{c.title}</Text> : TAG[c.tag] ? <Text style={s.tag}>{TAG[c.tag]}</Text> : null}
      {c.parts.map((x, i) => <Text key={i} style={s.part}>{partText(x)}</Text>)}
      <View style={s.cardFoot}>
        <Text style={s.cardNum}>
          {num(c.kcal)}<Text style={s.cardUnit}>kcal</Text>
          <Text style={s.cardUnit}>{`  ${protein(c.p)}`}</Text>
        </Text>
        <PressableScale haptic={false} onPress={() => addCombo(c, prefix)} style={s.addBtn} accessibilityRole="button">
          <Text style={s.addBtnTxt}>담기</Text>
        </PressableScale>
      </View>
      {c.over > 0 ? (
        <Text style={s.overTxt}>
          {goal === 'cut' ? t('기준보다 {n}kcal 많아요 · 다른 끼니에서 그만큼 줄여 맞춰요', { n: num(c.over) }) : t('기준보다 {n}kcal 많아요', { n: num(c.over) })}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen>
      <TopBar title="어디서 먹어요?" onBack={goBack} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 140 + insets.bottom }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* 이번 끼니 기준 */}
        <View style={s.budget}>
          {logDate !== today ? <Text style={s.pastNote}>{t('{d} 기록에 담아요', { d: fmtDateKo(logDate) })}</Text> : null}
          <View style={s.slots}>
            {MEAL_SLOTS.map((m) => (
              <PressableScale key={m} haptic="select" onPress={() => setSlot(m)} style={[s.slot, slot === m && s.slotOn]}
                accessibilityRole="button" accessibilityState={{ selected: slot === m }}>
                <Text style={[s.slotTxt, slot === m && s.slotTxtOn]}>{m}</Text>
              </PressableScale>
            ))}
          </View>
          <Text style={s.budgetLabel}>이번 끼니 기준</Text>
          <Text style={s.budgetNum}>
            {num(budget.kcal)}<Text style={s.budgetUnit}>kcal</Text>
            <Text style={s.budgetUnit}>{'  '}{t('단백질 {p}g', { p: budget.p })}</Text>
          </Text>
          <Text style={s.budgetSub}>
            {!st ? t('신체 정보가 없어 영양성분표 1일 기준(2,000kcal)으로 보여 드려요.')
              : budget.full ? t('오늘 기준을 이미 채웠어요. 가볍게 고르는 쪽으로 보여 드려요.')
                : budget.capped ? t('오늘 남은 {n}kcal에 맞춰 줄였어요.', { n: num(dayKcal - eaten) })
                  // 단백질이 없는 브랜드(한솥)는 실제로 열량 순으로 고른다(rankMains) — 위 문구도 그대로(12/21 7회차 B2)
                  : guide?.noProtein ? (goal === 'gain' ? t('이 브랜드는 단백질 정보가 없어요 — 기준 안에서 열량이 넉넉한 순으로 보여 드려요.')
                    : t('이 브랜드는 단백질 정보가 없어요 — 기준 안에서 열량이 낮은 순으로 보여 드려요.'))
                  : goal === 'cut' ? t('감량 중 — 기준 안에서 단백질이 많은 순으로 보여 드려요.')
                    : goal === 'gain' ? t('증량 중 — 단백질 합이 많은 순으로, 기준은 넉넉히 잡았어요.')
                      : t('유지 — 기준 안에서 단백질이 많은 순으로 보여 드려요.')}
          </Text>
        </View>

        <View style={s.whereWrap}>
          {tabs.map(([w, label]) => (
            <PressableScale key={w} haptic="select" onPress={() => pick(w)} style={[s.chip, view === w && s.chipOn]}
              accessibilityRole="button" accessibilityState={{ selected: view === w }}>
              <Text style={[s.chipTxt, view === w && s.chipTxtOn]}>{label}</Text>
            </PressableScale>
          ))}
        </View>
        {!brand ? <Text style={s.lead}>{LEAD[view]}</Text> : null}

        {/* 최근 — 지난 기록에서 다시 담기 */}
        {view === 'recent' && (
          <>
            {yesterday ? (
              <View style={s.card}>
                <Text style={s.cardTitle}>{t('어제 {m}에 먹은 것', { m: tr(slot) })}</Text>
                {yesterday.items.map((it, i) => <Text key={i} style={s.part}>{`${reuseName(it.rec)} ${qtyText(it.rec.q, it.rec.u)}`}</Text>)}
                {yesterday.more > 0 ? <Text style={s.cardMore}>{t('한 끼에 12가지까지 담아요. 나머지 {n}가지는 빠져요.', { n: yesterday.more })}</Text> : null}
                <View style={s.cardFoot}>
                  <Text style={s.cardNum}>
                    {num(yesterday.kcal)}<Text style={s.cardUnit}>kcal</Text>
                    <Text style={s.cardUnit}>{`  ${protein(yesterday.p)}`}</Text>
                  </Text>
                  <PressableScale haptic={false} onPress={() => addAll(yesterday.items)} style={[s.addBtn, s.addBtnTall]} accessibilityRole="button"
                    accessibilityLabel={t('어제 {m}에 먹은 것 그대로 담기', { m: tr(slot) })}>
                    <Text style={s.addBtnTxt}>그대로 담기</Text>
                  </PressableScale>
                </View>
              </View>
            ) : null}
            {frequent.length > 0 ? <Text style={s.h}>자주 먹은 것</Text> : null}
            {frequent.map((x) => reuseRow(x, `fq${x.key}`, true))}
            <Text style={s.h}>최근에 먹은 것</Text>
            {recent.map((x) => reuseRow(x, `rc${x.key}`, false))}
            <Text style={s.note}>{t('이 기기에 남아 있는 최근 기록에서 가져와요. 양과 숫자는 기록할 때 값 그대로예요.')}</Text>
          </>
        )}

        {/* 집밥 · 자취 · 편의점 */}
        {(view === 'home' || view === 'solo' || view === 'cvs') && (
          <>
            {sets.map((c, i) => card(c, `set${i}`, ''))}
            {sets.length === 0 ? <Text style={s.empty}>{t('이 끼니에 맞는 조합이 없어요. 아래 재료에서 골라 담아 주세요.')}</Text> : null}
            <Text style={s.h}>재료를 직접 고르기</Text>
            <TextInput value={sq} onChangeText={setSq} placeholder={t('재료 찾기 — 밥, 계란, 김치')} placeholderTextColor={colors.placeholder}
              style={[s.search, { marginBottom: 10 }]} returnKeyType="search" autoCorrect={false} />
            {sq.trim() ? null : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                {STAPLE_GROUPS.map(([g, label]) => (
                  <PressableScale key={g} haptic="select" onPress={() => setSGroup(g)} style={[s.chipSm, sGroup === g && s.chipOn]} accessibilityRole="button">
                    <Text style={[s.chipSmTxt, sGroup === g && s.chipTxtOn]}>{label}</Text>
                  </PressableScale>
                ))}
              </ScrollView>
            )}
            {stapleList.map((x) => row(x, x.key, ''))}
            {sq.trim() && stapleList.length === 0 ? <Text style={s.empty}>{t("재료표에 없어요. 위 '찾기 · 직접 입력'에서 찾거나 칼로리를 직접 넣어 주세요.")}</Text> : null}
            <Text style={s.note}>{t('재료 값은 사진 기록과 같은 앱 음식표예요. 조리법 · 제품에 따라 달라질 수 있어요.')}</Text>
          </>
        )}

        {/* 프랜차이즈 — 브랜드 고르기 */}
        {where === 'brand' && !brand && (
          <>
            <TextInput value={q} onChangeText={setQ} placeholder={t('브랜드 찾기')} placeholderTextColor={colors.placeholder}
              style={s.search} returnKeyType="search" autoCorrect={false} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
              {CATS.map(([c, label]) => (
                <PressableScale key={c} haptic="select" onPress={() => setCat(c)} style={[s.chipSm, cat === c && s.chipOn]} accessibilityRole="button">
                  <Text style={[s.chipSmTxt, cat === c && s.chipTxtOn]}>{label}</Text>
                </PressableScale>
              ))}
            </ScrollView>
            {brandList.map((b) => (
              <PressableScale key={b.n} haptic="select" onPress={() => { setBrandName(b.n); setQ(''); setKind('m'); }} style={s.brandRow} accessibilityRole="button">
                <Text style={s.itemName}>{b.n}</Text>
                <Text style={s.itemSub}>{t('메뉴 {n}개', { n: b.i.length })}</Text>
                <Text style={s.chev}>›</Text>
              </PressableScale>
            ))}
            {brandList.length === 0 ? <Text style={s.empty}>{t('찾는 브랜드가 없어요. 식당 탭에서 비슷한 메뉴를 골라 보세요.')}</Text> : null}
          </>
        )}

        {/* 프랜차이즈 — 브랜드 하나 */}
        {where === 'brand' && brand && guide && (
          <>
            <PressableScale haptic="select" onPress={() => { setBrandName(null); setQ(''); }} style={s.back} accessibilityRole="button">
              <Ionicons name="chevron-back" size={16} color={colors.mid} />
              <Text style={s.backTxt}>브랜드 목록</Text>
            </PressableScale>
            <Text style={s.brandTitle}>{brand.n}</Text>
            {(goal === 'cut' && BRAND_NOTE_CUT[brand.n]) || BRAND_NOTE[brand.n]
              ? <Text style={s.note}>{(goal === 'cut' && BRAND_NOTE_CUT[brand.n]) || BRAND_NOTE[brand.n]}</Text> : null}

            {guide.picks.length > 0 && <Text style={s.h}>이번 끼니엔 이렇게</Text>}
            {guide.picks.map((c, i) => card(c, `pick${i}`, brand.n))}

            {guide.shares.length > 0 && (
              <>
                <Text style={s.h}>나눠 먹는 메뉴 — 이번 끼니 양</Text>
                {guide.shares.map((x) => row(
                  x.it, `sh${x.it.n}`, brand.n, x.it.whole ? (x.eighths ?? 1) / 8 : x.grams / x.it.g,
                  [
                    x.eighths
                      ? t('8조각 중 {e}조각({g}g)이면 {n}kcal · {p}', { e: x.eighths, g: num(x.grams), n: num(x.kcal), p: protein(x.p) })
                      : t('{g}g이면 {n}kcal · {p}', { g: num(x.grams), n: num(x.kcal), p: protein(x.p) }),
                    // 가장 작은 양도 기준을 넘을 때 — 남긴 하나에만 붙는다(eatGuide shares.over)
                    x.over ? t('기준보다 {n}kcal 많아요', { n: num(x.over) }) : '',
                  ].filter(Boolean).join(' · '),
                ))}
              </>
            )}

            {(guide.addOn || guide.zeroSwap || guide.breads.length > 0 || guide.sauceLight.length > 0 || guide.extremes.length > 0) && <Text style={s.h}>알고 고르기</Text>}
            {guide.addOn ? (
              <Text style={s.fact}>
                {guide.addOn.drink
                  ? t('{a} + {b} 더하면 +{n}kcal', { a: guide.addOn.side.n, b: guide.addOn.drink.n, n: num(guide.addOn.kcal) })
                  : t('{a} 더하면 +{n}kcal', { a: guide.addOn.side.n, n: num(guide.addOn.kcal) })}
              </Text>
            ) : null}
            {guide.zeroSwap ? (
              <Text style={s.fact}>{t('{a} → {b} 바꾸면 −{n}kcal', { a: guide.zeroSwap.from.n, b: guide.zeroSwap.to.n, n: num(guide.zeroSwap.save) })}</Text>
            ) : null}
            {guide.breads.length > 0 ? (
              <Text style={s.fact}>
                {t('빵을 바꾸면(위트 대비) {v}', { v: guide.breads.map((x) => `${x.it.n} ${x.delta >= 0 ? '+' : '−'}${Math.abs(x.delta)}`).join(' · ') })}
              </Text>
            ) : null}
            {guide.sauceLight.length > 0 ? (
              <>
                <Text style={s.fact}>{t('가벼운 소스 {v}', { v: guide.sauceLight.map((x) => `${x.n} ${num(x.kcal)}`).join(' · ') })}</Text>
                {guide.sauceHeavy.length > 0 ? (
                  <Text style={s.fact}>{t('무거운 소스 {v}', { v: guide.sauceHeavy.map((x) => `${x.n} ${num(x.kcal)}`).join(' · ') })}</Text>
                ) : null}
              </>
            ) : null}

            {guide.extremes.map((x) => {
              const k = x.k === 's' ? tr('사이드') : x.k === 'd' ? tr('음료') : brand.c === 'bakery' ? tr('빵 · 디저트') : tr('디저트');
              return (
                <View key={x.k}>
                  <Text style={s.fact}>{t('{k} 가벼운 순 — {v}', { k, v: x.light.map((it) => `${it.n} ${num(it.kcal)}`).join(' · ') })}</Text>
                  <Text style={s.fact}>{t('{k} 무거운 순 — {v}', { k, v: x.heavy.map((it) => `${it.n} ${num(it.kcal)}`).join(' · ') })}</Text>
                </View>
              );
            })}

            {guide.heavy.length > 0 && (
              <>
                <Text style={s.h}>여기서 가장 무거운 메뉴</Text>
                {guide.heavy.map((it) => (
                  <Text key={it.n} style={s.fact}>{`${it.n} · ${num(it.kcal)}kcal · ${protein(it.p)}`}</Text>
                ))}
              </>
            )}

            <Text style={s.h}>메뉴 전체</Text>
            <TextInput value={q} onChangeText={setQ} placeholder={t('메뉴 찾기')} placeholderTextColor={colors.placeholder}
              style={s.search} returnKeyType="search" autoCorrect={false} />
            {!q && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                {kinds.map(([k, label]) => (
                  <PressableScale key={k} haptic="select" onPress={() => setKind(k)} style={[s.chipSm, kindOn === k && s.chipOn]} accessibilityRole="button">
                    <Text style={[s.chipSmTxt, kindOn === k && s.chipTxtOn]}>{label}</Text>
                  </PressableScale>
                ))}
              </ScrollView>
            )}
            {menu.map((it, i) => row(it, `m${i}`, brand.n))}
            {menuMore > 0 ? <Text style={s.fact}>{t('{n}개 더 있어요 — 위 칸에 메뉴 이름을 적어 찾아 보세요.', { n: menuMore })}</Text> : null}
            {menu.length === 0 ? <Text style={s.empty}>{t('찾는 메뉴가 없어요.')}</Text> : null}
            <Text style={s.note}>
              {brand.s === 'o'
                ? t('{b} 공식 영양성분표 · {d} 확인', { b: brand.n, d: brand.r ?? data.v })
                : t('식품의약품안전처 식품영양성분 데이터베이스(외식 프랜차이즈)')}
              {brand.s === 'o' && brand.items.some((it) => it.mfds) ? ' · ' : ''}
              {brand.s === 'o' && brand.items.some((it) => it.mfds) ? t('공식 표에 없는 메뉴는 식약처 값') : ''}
              {brand.items.some((it) => it.per100) ? '\n' : ''}
              {brand.items.some((it) => it.per100) ? t('100g당으로 적힌 메뉴는 1회 제공량이 표에 없는 메뉴예요.') : ''}
              {'\n'}{t('매장 · 조리 · 토핑에 따라 달라질 수 있어요.')}
            </Text>
          </>
        )}

        {/* 일반 식당 */}
        {where === 'dish' && (
          <>
            {/* 메뉴 찾기 · 순서(12/23) — 종류 칸을 넘기며 찾지 않게. 글자를 넣으면 식당 메뉴 전체에서 찾는다 */}
            <TextInput value={q} onChangeText={setQ} placeholder={t('식당 메뉴 찾기 — 김치찌개, 돈까스')} placeholderTextColor={colors.placeholder}
              style={[s.search, { marginBottom: 10 }]} returnKeyType="search" autoCorrect={false} />
            {q.trim() ? null : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
                {DISH_GROUPS.map(([g, label]) => (
                  <PressableScale key={g} haptic="select" onPress={() => setGroup(g)} style={[s.chipSm, group === g && s.chipOn]} accessibilityRole="button">
                    <Text style={[s.chipSmTxt, group === g && s.chipTxtOn]}>{label}</Text>
                  </PressableScale>
                ))}
              </ScrollView>
            )}
            <View style={s.sortRow}>
              {([[false, '기준에 맞는 순'], [true, '가나다순']] as [boolean, string][]).map(([v, label]) => (
                <PressableScale key={label} haptic="select" onPress={() => setAbc(v)} style={[s.sortBtn, abc === v && s.sortOn]}
                  accessibilityRole="button" accessibilityState={{ selected: abc === v }}>
                  <Text style={[s.sortTxt, abc === v && s.sortTxtOn]}>{label}</Text>
                </PressableScale>
              ))}
            </View>
            {/* 찌개 · 구이는 메뉴만의 값 — 같이 먹는 밥을 바로 더하게 */}
            {(q.trim() || group === 'ksoup' || group === 'kmeat') && riceStaple ? (
              <>
                <Text style={s.note}>{t('찌개 · 탕 · 구이 값에는 공깃밥이 들어 있지 않아요. 같이 먹는 밥은 여기서 더해 주세요.')}</Text>
                {row(riceStaple, 'dish-rice', '', 1, t('반 공기면 {n}kcal', { n: num(Math.round(riceStaple.kcal / 2)) }))}
              </>
            ) : null}
            {dishes.map((d) => row(
              d.it, d.it.n, '', d.quarters ? d.quarters / 4 : 1,
              d.quarters === 2 ? t('절반만 먹으면 {n}kcal · {p}', { n: num(d.kcal), p: protein(d.p) })
                : d.quarters ? t('4분의 {q}만 먹으면 {n}kcal · {p}', { q: d.quarters, n: num(d.kcal), p: protein(d.p) }) : undefined,
            ))}
            {q.trim() && dishes.length === 0 ? <Text style={s.empty}>{t("식당 메뉴 표에 없어요. '찾기 · 직접 입력'에서 브랜드 메뉴까지 찾아볼 수 있어요.")}</Text> : null}
            <Text style={s.note}>{t('식품의약품안전처 식품영양성분 데이터베이스(외식 1인분) 값이에요.')}</Text>
          </>
        )}

        {/* 찾기 · 직접 입력 */}
        {where === 'find' && (
          <>
            <TextInput value={q} onChangeText={setQ} placeholder={t('음식 · 브랜드 이름')} placeholderTextColor={colors.placeholder}
              style={s.search} returnKeyType="search" autoCorrect={false} />
            {found.map((x, i) => row(x.it, `f${i}`, x.prefix, 1, undefined, x.prefix ? `${x.prefix} ${x.it.n}` : undefined))}
            {q.replace(/\s+/g, '').length === 1 ? <Text style={s.empty}>{t('두 글자 이상 적어 주세요.')}</Text> : null}
            {q.replace(/\s+/g, '').length >= 2 && found.length === 0
              ? <Text style={s.empty}>{t('찾는 음식이 없어요. 아래에 숫자를 직접 넣을 수 있어요.')}</Text> : null}
            {found.length >= 60 ? <Text style={s.note}>{t('60개까지 보여 드려요. 이름을 더 길게 넣어 보세요.')}</Text> : null}

            <Text style={s.h}>표에 없는 음식 직접 입력</Text>
            <TextInput value={cName} onChangeText={setCName} placeholder={t('음식 이름')} placeholderTextColor={colors.placeholder}
              style={s.search} maxLength={30} />
            <View style={s.customRow}>
              <TextInput value={cKcal} onChangeText={(v) => setCKcal(v.replace(/[^0-9]/g, '').slice(0, 4))} placeholder="kcal"
                placeholderTextColor={colors.placeholder} keyboardType="number-pad" style={[s.search, s.customIn]} />
              <TextInput value={cP} onChangeText={(v) => setCP(v.replace(/[^0-9]/g, '').slice(0, 3))} placeholder={t('단백질 g')}
                placeholderTextColor={colors.placeholder} keyboardType="number-pad" style={[s.search, s.customIn]} />
              <PressableScale haptic={false} onPress={addCustom} style={[s.addBtn, { minHeight: 46 }]} accessibilityRole="button">
                <Text style={s.addBtnTxt}>담기</Text>
              </PressableScale>
            </View>
            <Text style={s.note}>{t('포장 뒷면 영양성분표의 숫자를 그대로 넣으면 가장 정확해요. 단백질은 비워 둬도 돼요.')}</Text>
          </>
        )}
      </ScrollView>

      {/* 담은 것 */}
      {tray.length > 0 && (
        <View style={[s.tray, { paddingBottom: 12 + insets.bottom }]}>
          {open && (
            <ScrollView style={s.trayList} keyboardShouldPersistTaps="handled">
              {tray.map((r) => (
                <View key={r.id} style={s.trayRow}>
                  <Text style={s.trayName} numberOfLines={1}>{shownName(r.it)}</Text>
                  <PressableScale haptic="select" onPress={() => bump(r.id, -1)} style={s.stepBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('줄이기')}>
                    <Ionicons name="remove" size={16} color={colors.ink} />
                  </PressableScale>
                  <Text style={s.trayQty}>
                    {isReused(r.it) ? qtyText(reusedQty(r.it.rec, r.q), r.it.rec.u) : isStaple(r.it) ? stapleQty(r.it, r.q) : byWeight(r.it) ? `${num(r.it.g * r.q)}${unitOf(r.it)}` : `×${r.q}`}
                  </Text>
                  <PressableScale haptic="select" onPress={() => bump(r.id, 1)} style={s.stepBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('늘리기')}>
                    <Ionicons name="add" size={16} color={colors.ink} />
                  </PressableScale>
                </View>
              ))}
              <Text style={s.trayHint}>{t('먹은 만큼 − + 로 맞춰 주세요. 0까지 줄이면 빠져요.')}</Text>
              <PressableScale haptic="select" onPress={() => { setTray([]); setOpen(false); }} style={s.clear} accessibilityRole="button">
                <Text style={s.clearTxt}>모두 빼기</Text>
              </PressableScale>
            </ScrollView>
          )}
          <View style={s.trayBar}>
            <PressableScale haptic="select" onPress={() => setOpen((v) => !v)} style={{ flex: 1 }} accessibilityRole="button"
              accessibilityLabel={t('담은 것 {n}가지 보기', { n: tray.length })}>
              <Text style={[s.trayNum, over && { color: colors.redText }]}>
                {num(total.kcal)}<Text style={s.trayOf}>{t(' / {n}kcal', { n: num(budget.kcal) })}</Text>
              </Text>
              <Text style={s.traySub}>
                {t('{n}가지 · 단백질 {p}g', { n: tray.length, p: Math.round(total.p) })}
                {over ? ' · ' : ''}{over ? t('기준보다 {n}kcal 많아요', { n: num(total.kcal - budget.kcal) }) : ''}
                {`  ${open ? '▾' : '▴'}`}
              </Text>
            </PressableScale>
            <PrimaryBtn label={t('{m}으로 기록', { m: tr(slot) })} onPress={record} loading={saving} style={s.recBtn} />
          </View>
        </View>
      )}
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  body: { paddingHorizontal: 20 },
  budget: { borderRadius: 22, padding: 16, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginTop: 4, marginBottom: 14 },
  slots: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  slotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  slotTxtOn: { color: colors.onAccent },
  budgetLabel: { fontSize: 12, color: colors.muted, marginBottom: 2 },
  budgetNum: { fontFamily: FONT.numSemi, fontSize: 30, color: colors.ink, letterSpacing: -0.5 },
  budgetUnit: { fontFamily: undefined, fontSize: 13, fontWeight: '600', color: colors.mid, letterSpacing: 0 },
  budgetSub: { fontSize: 12.5, color: colors.mid, lineHeight: 19, marginTop: 6 },
  chips: { gap: 8, paddingBottom: 10, paddingRight: 8 },
  // '어디서 먹어요?' 고르는 칩 — 전부 한눈에 보이게 줄바꿈(넓은 화면에서는 한 줄)
  whereWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 10 },
  chip: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipTxt: { fontSize: 14, fontWeight: '700', color: colors.mid },
  chipTxtOn: { color: colors.onAccent },
  chipSm: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  chipSmTxt: { fontSize: 12.5, fontWeight: '600', color: colors.mid },
  lead: { fontSize: 13, color: colors.mid, lineHeight: 20, marginBottom: 12 },
  h: { fontSize: 15, fontWeight: '800', color: colors.ink, letterSpacing: -0.3, marginTop: 18, marginBottom: 10 },
  card: { borderRadius: 20, padding: 16, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, marginBottom: 8 },
  tag: { fontSize: 11.5, fontWeight: '700', color: colors.muted, marginBottom: 6 },
  part: { fontSize: 14, color: colors.ink, lineHeight: 22 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  cardNum: { fontFamily: FONT.numSemi, fontSize: 20, color: colors.ink },
  cardUnit: { fontFamily: undefined, fontSize: 12.5, fontWeight: '600', color: colors.mid },
  addBtn: { minHeight: 40, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line2 },
  addBtnTall: { minHeight: 44 },
  cardMore: { fontSize: 12, color: colors.muted, marginTop: 6 },
  addBtnTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  overTxt: { fontSize: 12, color: colors.redText, marginTop: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  itemName: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  itemSub: { fontSize: 12.5, color: colors.mid, marginTop: 2 },
  itemHint: { fontSize: 12.5, color: colors.ink, marginTop: 4 },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  // 일부만 담는 + — 담기는 양(¼ · ½ · ¾)을 버튼에 적는다
  plusPart: { width: 58 },
  plusPartTxt: { fontSize: 14, fontWeight: '800', color: colors.ink },
  search: {
    fontSize: 15, color: colors.ink, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14,
    borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, marginBottom: 10,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  chev: { marginLeft: 'auto', fontSize: 18, color: colors.muted },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 8, alignSelf: 'flex-start' },
  backTxt: { fontSize: 13, color: colors.mid, fontWeight: '600' },
  brandTitle: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, marginBottom: 6 },
  fact: { fontSize: 13.5, color: colors.ink, lineHeight: 22, marginBottom: 4 },
  note: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 12 },
  empty: { fontSize: 13, color: colors.muted, paddingVertical: 20, textAlign: 'center' },
  tray: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: 20,
    backgroundColor: colors.panel2, borderTopWidth: 1, borderTopColor: colors.line,
  },
  trayList: { maxHeight: 260, marginBottom: 8 },
  trayRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  trayHint: { fontSize: 11.5, color: colors.muted, marginTop: 6 },
  sortRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  sortBtn: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  sortOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  sortTxt: { fontSize: 12, fontWeight: '700', color: colors.mid },
  sortTxtOn: { color: colors.bg },
  pastNote: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  trayName: { flex: 1, fontSize: 13.5, color: colors.ink },
  trayQty: { fontFamily: FONT.num, fontSize: 13.5, color: colors.ink, minWidth: 104, textAlign: 'center' },
  stepBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  clear: { alignSelf: 'flex-start', paddingVertical: 8 },
  clearTxt: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customIn: { flex: 1, marginBottom: 0 },
  trayBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trayNum: { fontFamily: FONT.numSemi, fontSize: 20, color: colors.ink },
  trayOf: { fontFamily: undefined, fontSize: 12.5, fontWeight: '600', color: colors.mid },
  traySub: { fontSize: 12, color: colors.mid, marginTop: 2 },
  recBtn: { paddingHorizontal: 22 },
}));
