/**
 * 골라 담기(식사 가이드, 2026-12-21 · 한 칸 검색으로 개편 12/25) — 식단 탭에서 들어온다.
 *
 * 12/25 대표: "그 많은 분류를 언제 선택해. 그냥 검색하면 바로 브랜드명이나 그 안의 메뉴들이 쭉 나오고, 스크롤해서 찾아 선택되게.
 *             중복 추가하면서 세부조정이 가능해야" — 탭 7개(집밥 · 자취 · 편의점 · 프랜차이즈 · 식당 · 찾기)와 브랜드 분류 · 메뉴 종류 고르기를 없앴다.
 *  · 맨 위 검색 칸 하나. 브랜드 이름을 치면 그 브랜드 메뉴 전체, 이어 적으면 그 안에서 좁힌다. 음식 이름이면 음식 · 재료 → 모든 브랜드 메뉴(src/utils/eatSearch.ts).
 *  · 담은 줄은 그 자리에서 − 양 + 로 바뀐다. 양을 누르면 숫자를 직접 적는다. 아래 담은 목록에서도 같다.
 *  · 검색 전 화면: 부대 식단(serverConfig/mess 가 켜졌을 때만, src/services/mess.ts) → 최근 먹은 것 → 내 음식(만들어 둔 음식 · 레시피, app/my-food.tsx) → 브랜드 → 추천(집밥 · 자취 · 편의점 · 식당 · 재료, 접혀 있음) → 직접 입력(접혀 있음).
 * 숫자는 전부 번들 표(src/data/eatGuide.json · eatMore.json, 읽는 곳은 src/services/eatTable.ts) 값 — 식약처 식품영양성분 DB · 브랜드 공식 영양성분표 · 앱 음식표.
 * 브랜드는 업종으로 고른다(12/26, 수백 곳이 되어 '전체 보기' 한 덩어리로는 못 찾는다) — 업종 이름과 차례는 src/data/eatKinds.json.
 * 계산은 src/utils/eatGuide.ts(순수 함수). 서버를 쓰지 않아 요금제와 무관하게 열린다.
 * 지난 기록 다시 담기는 기록에 적힌 값 그대로다(src/utils/mealReuse.ts). '/eat?tab=recent' 로 들어오면 최근 먹은 것을 펼쳐 연다.
 */
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScrollView, SectionList, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../src/components/Text';
import { colors, themed, useThemeMode } from '../src/theme';
import { FONT, PressableScale, haptic } from '../src/ui';
import { Screen, TopBar, PrimaryBtn, useSafeBack } from '../src/components/ui';
import { showAlert } from '../src/utils/alert';
import { sorryMeal, saySorry } from '../src/utils/sorry';
import { useAuthStore } from '../src/stores/authStore';
import { useAppStore } from '../src/stores/appStore';
import { avoidOf, hasAvoid } from '../src/utils/myPlan';
import { calcBodyStats } from '../src/utils/body';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { EAT_GUIDE_LOG_FEATURE } from '../src/config/entitlements';
import { localDate } from '../src/services/workoutService';
import { fmtDateKo } from '../src/utils/stats';
import { saveMeal, mealOfNow, sumItems, MEAL_SLOTS } from '../src/services/mealService';
import { flushPendingMeals, queueMealSave } from '../src/services/mealSync';
import {
  eatTabOf, goalOf, guideBrand, guideSets, isBrandEstimate, mealBudget, rankDishes, reusedQty, toItem, toMealItems, toStaple,
  type Combo, type EatItem, type Part, type Reused, type Slot, type Staple,
} from '../src/utils/eatGuide';
import {
  frequentItems, recentItems, reuseAddMult, reuseName, reuseRowId, reuseStep, sameSlotYesterday, toReused, REUSE_MAX, type ReuseRow,
} from '../src/utils/mealReuse';
import { findKey, stapleKeys } from '../src/utils/foodFind';
import { fmtQty, switchUnit, unitChoices } from '../src/utils/mealUnit';
import { moreRows, whyText } from '../src/utils/moreItem';
import { bareOfQty, BRAND_FIRST, brandKeys, kindOfWord, orderAsked, orderBrands, searchEat, type EatIndexRow } from '../src/utils/eatSearch';
import { brandKinds, eatTable, NO_TABLE } from '../src/services/eatTable';
import { useWideFood } from '../src/hooks/useWideFood';
import { wholeBird } from '../src/utils/eatGuide';
import { foodItem, type MyFood } from '../src/utils/myFoods';
import { MEAL_KCAL_MAX, MEAL_P_MAX, readNum } from '../src/utils/mealText';
import { useLeaveGuard } from '../src/hooks/useLeaveGuard';
import { openMyFoods, setRecipeSeed, useMyFoods } from '../src/services/myFoods';
import { MESS_SLOT, messSum, type MessDay, type MessUnit } from '../src/utils/mess';
import { messDay, messUnits, saveMessUnit, savedMessUnit } from '../src/services/mess';
import { getLang, t, tr } from '../src/i18n';
import { doneKey, useFieldChain } from '../src/hooks/useFieldChain';
import { SourcesLink } from '../src/components/SourcesLink';

interface TrayRow { id: string; it: EatItem; q: number; step: number; prefix: string }

/** 추천(접혀 있음) — 뭘 먹을지 못 정했을 때만 편다 */
type Idea = 'home' | 'solo' | 'cvs' | 'dish' | 'staple';
const IDEAS: [Idea, string][] = [['home', '집밥'], ['solo', '자취'], ['cvs', '편의점'], ['dish', '식당 메뉴'], ['staple', '재료 전체']];
const LEAD: Record<Idea, string> = {
  home: '반찬은 그대로 두고 밥 양으로 맞추는 게 가장 쉬워요.',
  solo: '즉석밥 · 계란 · 닭가슴살처럼 오래 두는 재료로만 짰어요.',
  cvs: '편의점 값은 제품마다 달라요. 포장 뒷면 영양성분표가 있으면 그 숫자가 우선이에요.',
  dish: '이번 끼니 기준에 맞는 순서예요. 식당 1인분 값이라 가게마다 양이 달라요.',
  staple: '재료 값은 사진 기록과 같은 앱 음식표예요. 조리법 · 제품에 따라 달라질 수 있어요.',
};
const STAPLE_GROUPS: [string, string][] = [
  ['r', '밥 · 탄수화물'], ['p', '단백질'], ['u', '국 · 찌개'], ['v', '채소 · 반찬'], ['f', '과일 · 유제품 · 간식'], ['q', '간편식'], ['d', '마실 것'],
];
const KINDS: [string, string][] = [['m', '메인'], ['e', '세트'], ['s', '사이드'], ['d', '음료'], ['t', '디저트'], ['x', '소스 · 추가']];
const kindOf = (k: string) => ('abcx'.includes(k) ? 'x' : k);
/** 종류 이름 — '세트'는 운동 세트와 같은 글자라 외국어에서는 따로 옮긴다(중국어로 组 이 나오던 것, 12/25) */
const kindName = ([k, label]: [string, string]): [string, string] => [k, k === 'e' && getLang() !== 'ko' ? t('세트(메뉴)') : label];
/** 업종을 고르기 전에 보이는 브랜드 — 자주 찾는 곳 */
const FIRST_SHOW = 14;
/** 업종 하나에 브랜드가 많을 때 먼저 보이는 수 — 업종을 골랐을 때 · '치킨'처럼 쳤을 때(음식 줄이 바로 아래 보이게 적게) */
const BRAND_SHOW = 18;
const ASKED_SHOW = 8;
/** 이름으로 찾은 줄은 이만큼까지 — 넘으면 이름을 더 적게 한다 */
const FOUND_LIMIT = { foods: 60, menus: 200 };
/** 식당 메뉴 추천은 기준에 맞는 순서로 이만큼만 — 나머지는 이름으로 찾는다 */
const DISH_SHOW = 25;
/** 내 음식은 이만큼 먼저 */
const MINE_SHOW = 5;

const TAG: Record<Combo['tag'], string> = {
  dense: '열량 대비 단백질 많음', protein: '단백질 가장 많음', light: '가장 가볍게', fit: '기준 안', set: '',
};
/** 브랜드 표를 읽을 때 알아야 하는 것 — 공식 표의 각주 그대로 */
const BRAND_NOTE: Record<string, string> = {
  서브웨이: '15cm 샌드위치 값은 위트 빵 + 채소 + 고기 기준이에요. 치즈 · 소스는 빠져 있어 조합에 따로 더했어요. 랩은 치즈 · 소스가 든 값이에요.',
  샐러디: '공식 표에 드레싱이 포함됐는지 적혀 있지 않아요.',
  파이브가이즈: '버거 값에는 소스와 채소가 빠져 있어요. 넣은 소스는 같이 담아 주세요.',
  배떡: '떡볶이는 한 통 전체 값이에요. 나눠 먹은 만큼 양을 맞춰 주세요.',
  김가네: '돈까스는 고기튀김만의 값이에요. 같이 나온 밥은 따로 담아 주세요.',
  역전우동: '돈까스는 고기튀김만의 값이에요. 같이 나온 밥은 따로 담아 주세요.',
  바르다김선생: '돈까스는 고기튀김만의 값이에요. 같이 나온 밥은 따로 담아 주세요.',
};
/** 영양성분을 공개하지 않는 브랜드에 왜 추정치인지 — 브랜드마다 다르면 여기, 나머지는 EST_WHY */
const EST_WHY = '이 브랜드는 영양성분을 공개하지 않아 모두 추정치예요. 식약처 표에 있는 같은 종류 음식의 값에 보통 1인분 무게를 곱했어요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.';
const EST_NOTE: Record<string, string> = {
  신전떡볶이: '100g당 열량만 공개하는 브랜드예요. 1인분 무게와 나머지 성분은 식약처 표의 비슷한 음식으로 추정했어요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.',
  명랑핫도그: '매장 메뉴의 영양성분을 공개하지 않아 모두 추정치예요. 핫도그는 같은 회사가 만드는 포장 핫도그의 표시값을 썼어요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.',
  홍콩반점: '매장 메뉴의 영양성분을 공개하지 않아 모두 추정치예요. 같은 이름으로 파는 포장 제품의 표시값을 썼어요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.',
  쉐이크쉑: '한국 매장은 영양성분을 공개하지 않아요. 미국 본사가 공개한 표에서 같은 메뉴의 값을 옮긴 추정치라 한국 매장과 다를 수 있어요.',
  김밥천국: '같은 이름을 쓰는 회사가 여럿이라 가게마다 메뉴와 양이 달라요. 메뉴는 정다믄김밥천국 메뉴판이고, 값은 식약처 표에 있는 같은 종류 음식으로 추정했어요. 돈까스는 고기튀김만의 값이에요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.',
  탕화쿵푸마라탕: '재료를 골라 담는 곳이라 값이 사람마다 크게 달라요. 마라탕 한 그릇은 식약처 표의 마라탕 값으로 추정했어요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.',
  명륜진사갈비: '무한리필이라 고기는 구운 것 100g 값이에요. 영양성분을 공개하지 않아 식약처 표에 있는 같은 종류 음식으로 추정했어요. 먹은 만큼 양을 눌러 고쳐 주세요.',
  아웃백: '영양성분을 공개하지 않아 모두 추정치예요. 스테이크는 메뉴판에 적힌 조리 전 무게로 계산했고, 소스와 곁들이는 빠져 있어요. 실제로 먹은 양이 다르면 양을 눌러 고쳐 주세요.',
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
const qtyText = (q: number, u: string) => (u === 'g' || u === 'ml' ? `${num(q)}${u}` : `${fmtQty(q)}${tr(u)}`);

/** 화면에 보이는 이름 — '최근' 목록 · 트레이 · 담기 버튼이 같은 규칙을 쓴다. 재료표 이름 · 다시 담은 것은 사전에 있으면 고른 언어로 */
const shownName = (it: EatItem) => (isReused(it) ? reuseName(it.rec) : isStaple(it) ? tr(it.n) : it.n);

// 다시 담은 것은 단위당 값 · 추정 표시까지 같아야 같은 줄이다(reuseRowId) — 값이 다른 기록을 한 줄로 합치면 더한 몫이 앞 기록의 값으로 저장된다
const rowId = (it: EatItem, prefix: string) => (isReused(it) ? reuseRowId(it.rec) : `${prefix}|${it.n}|${isStaple(it) ? it.key : it.u ? `${it.u}${it.kcal}` : ''}`);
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
  return it.g > 0 ? (it.ke ? t('약 {n}{u}', { n: num(it.g), u: unitOf(it) }) : `${num(it.g)}${unitOf(it)}`) : '';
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
const protein = (p: number | null, pe?: number) => (p != null ? t('단백질 {p}g', { p: Math.round(p) })
  : pe != null ? t('단백질 약 {p}g(추정)', { p: Math.round(pe) }) : t('단백질 정보 없음'));

/** 열량 — 추정치면 '약'을 붙인다 */
const kcalText = (n: number, est?: boolean) => (est ? t('약 {n}kcal', { n: num(n) }) : `${num(n)}kcal`);
/** 음식 한 줄의 숫자 — "700g · 430kcal · 단백질 16g". 열량까지 추정이면 "약 700g · 약 430kcal · 단백질 약 16g · 추정치" */
const itemFacts = (it: EatItem) => (it.ke
  ? [amount(it), kcalText(it.kcal, true), it.pe != null ? t('단백질 약 {p}g', { p: Math.round(it.pe) }) : '', tr('추정치')]
  : [amount(it), kcalText(it.kcal), protein(it.p, it.pe)]).filter(Boolean).join(' · ');
/** 한 판 · 한 마리를 나눈 몫 — 8등분. 딱 떨어지지 않으면(무게를 직접 적었을 때) 빈 글 */
const EIGHTHS = ['', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'];
const wholePart = (q: number) => { const n = q * 8; return Math.abs(n - Math.round(n)) > 1e-6 ? '' : n < 7.5 ? EIGHTHS[Math.round(n)] : Math.round(n) === 8 ? tr('전체') : ''; };

/** 다시 담은 것의 지금 양 — 안 고쳤으면 기록 그대로(단위를 바꾼 4.9조각이 5조각으로 보이지 않게) */
const nowQty = (rec: Reused['rec'], q: number) => (q === 1 ? Number(rec.q.toFixed(1)) : reusedQty(rec, q));

/** 이 줄의 양을 숫자로 적을 때의 단위와 지금 값 — 무게로 재는 것은 g(ml), 메뉴 하나는 '개', 다시 담은 것은 기록의 단위 */
function typed(it: EatItem, q: number): { v: number; u: string } {
  if (isReused(it)) return { v: nowQty(it.rec, q), u: tr(it.rec.u) };
  if (byWeight(it) && it.g > 0) return { v: Math.round(it.g * q), u: unitOf(it) };
  return { v: q, u: tr(it.u ?? '개') };
}
/** 적은 숫자 → 담은 배수. 무게를 모르는 메뉴(g 0)는 기록이 반 개 단위라 거기에 맞춘다. 쓸 수 없는 값이면 null */
function fromTyped(it: EatItem, text: string): number | null {
  const v = readNum(text);
  if (!v || !Number.isFinite(v)) return null;
  const q = isReused(it) ? (it.rec.q > 0 ? v / it.rec.q : v) : byWeight(it) && it.g > 0 ? v / it.g : it.g > 0 ? v : Math.max(0.5, Math.round(v * 2) / 2);
  // 한 줄은 100인분까지 — 잘못 누른 큰 숫자로 합계가 깨지지 않게
  return q > 0 && q <= 100 ? Math.round(q * 10000) / 10000 : null;
}
/** 담은 양 표기 — 재료는 '3/4공기 · 158g', 무게는 '150g', 메뉴는 '1.5개' */
function qtyLabel(it: EatItem, q: number): string {
  if (isReused(it)) return qtyText(nowQty(it.rec, q), it.rec.u);
  if (isStaple(it)) return stapleQty(it, q);
  if (byWeight(it)) return [it.whole ? wholePart(q) : '', `${num(it.g * q)}${unitOf(it)}`].filter(Boolean).join(' · ');
  return it.u ? qtyText(q, it.u) : t('{n}개', { n: Number(q.toFixed(2)) });
}

/** − 양 + — 찾은 줄과 담은 목록이 같이 쓴다. 양을 누르면 숫자를 직접 적는다(적는 대로 바로 맞춰진다) */
function QtyCtl({ it, q, onBump, onSet }: { it: EatItem; q: number; onBump: (d: 1 | -1) => void; onSet: (q: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const now = typed(it, q);
  return (
    <View style={s.ctl}>
      <PressableScale haptic="select" onPress={() => { setText(null); onBump(-1); }} style={s.stepBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('줄이기')}>
        <Ionicons name="remove" size={16} color={colors.ink} />
      </PressableScale>
      {text === null ? (
        <PressableScale haptic="select" onPress={() => setText(String(now.v))} style={s.qtyTap} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('양 직접 적기')}>
          <Text style={s.qtyTxt} numberOfLines={2}>{qtyLabel(it, q)}</Text>
        </PressableScale>
      ) : (
        <View style={s.qtyEdit}>
          <TextInput {...doneKey()} value={text} autoFocus selectTextOnFocus keyboardType="decimal-pad" maxLength={5} style={s.qtyIn}
            accessibilityLabel={t('양 직접 적기')}
            onChangeText={(v) => { const x = v.replace(/[^0-9.,]/g, ''); setText(x); const n = fromTyped(it, x); if (n != null) onSet(n); }}
            onBlur={() => setText(null)} onSubmitEditing={() => setText(null)} />
          <Text style={s.qtyUnit}>{now.u}</Text>
        </View>
      )}
      <PressableScale haptic="select" onPress={() => { setText(null); onBump(1); }} style={s.stepBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('늘리기')}>
        <Ionicons name="add" size={16} color={colors.ink} />
      </PressableScale>
    </View>
  );
}

interface FoodRowProps {
  it: EatItem;
  prefix: string;
  /** 담겨 있으면 그 배수 — 없으면 + 버튼 */
  inTray?: number;
  /** + 를 누를 때 담는 양 */
  first?: number;
  title?: string;
  hint?: string;
  /** 이름을 누르면 여는 것(내 음식 고치기) — 없으면 눌리지 않는다 */
  onOpen?: () => void;
  onAdd: (it: EatItem, qty: number, prefix: string) => void;
  onBump: (id: string, d: 1 | -1) => void;
  onSet: (id: string, q: number) => void;
}
/** 음식 한 줄 — 담기 전에는 +, 담은 뒤에는 그 자리에서 양을 고친다. 목록이 길어 바뀐 줄만 다시 그린다(memo) */
const FoodRow = memo(function FoodRow({ it, prefix, inTray, first = 1, title, hint, onOpen, onAdd, onBump, onSet }: FoodRowProps) {
  useThemeMode();
  const id = rowId(it, prefix);
  const name = title ?? (isStaple(it) ? `${tr(it.n)} ${tr(it.label)}` : shownName(it));
  const main = (
    <>
      <Text style={s.itemName}>{name}</Text>
      <Text style={s.itemSub}>
        {itemFacts(it)}
      </Text>
      {hint ? <Text style={onOpen ? s.itemOpen : s.itemHint}>{hint}</Text> : null}
    </>
  );
  return (
    <View style={s.item}>
      {onOpen
        ? <PressableScale haptic="select" onPress={onOpen} style={s.itemMain} accessibilityRole="button" accessibilityLabel={t('{n} 고치기', { n: name })}>{main}</PressableScale>
        : <View style={s.itemMain}>{main}</View>}
      {inTray != null ? (
        <QtyCtl it={it} q={inTray} onBump={(d) => onBump(id, d)} onSet={(v) => onSet(id, v)} />
      ) : (
        <PressableScale haptic={false} onPress={() => onAdd(it, first, prefix)} style={[s.plus, first < 1 && s.plusPart]} hitSlop={8}
          accessibilityRole="button" accessibilityLabel={t('{n} 담기', { n: shownName(it) })}>
          {first < 1
            ? <Text style={s.plusPartTxt}>{first <= 0.25 ? '+ ¼' : first <= 0.5 ? '+ ½' : '+ ¾'}</Text>
            : <Ionicons name="add" size={20} color={colors.ink} />}
        </PressableScale>
      )}
    </View>
  );
});

type FoundRow = EatIndexRow<EatItem>;
interface FoundSection { key: string; title: string; data: FoundRow[] }

export default function EatScreen() {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const goBack = useSafeBack('/tabs/diet');
  const router = useRouter();
  const { can } = useEntitlement();
  const user = useAuthStore((st) => st.user);
  const profile = useAppStore((st) => st.profile);
  const weights = useAppStore((st) => st.weights);
  const bodyProject = useAppStore((st) => st.project);
  const meals = useAppStore((st) => st.meals);
  const addMeal = useAppStore((st) => st.addMeal);

  // 끼니 · 날짜 · 처음 펼칠 것은 주소로 받는다 — 식단 탭 기록 칸에서 고른 끼니 · 보고 있는 날에 담는다('/eat?tab=recent&slot=저녁&date=2026-12-22')
  const { tab, slot: slotParam, date: dateParam } = useLocalSearchParams<{ tab?: string; slot?: string; date?: string }>();
  const from = eatTabOf(tab);
  // 내 음식 · 레시피(12/25) — 표에 없어 직접 만들어 둔 것. 찾기에도 같이 나온다
  const myFoods = useMyFoods(user?.uid);
  useEffect(() => { void openMyFoods(user?.uid); }, [user?.uid]);
  const [slot, setSlot] = useState<Slot>(() => ((MEAL_SLOTS as readonly string[]).includes(slotParam ?? '') ? slotParam : mealOfNow()) as Slot);
  const [q, setQ] = useState('');
  const [moreRecent, setMoreRecent] = useState(from === 'recent');
  const [moreMine, setMoreMine] = useState(from === 'mine');
  // 브랜드 — 고른 업종(없으면 자주 찾는 곳) · 끝까지 펼친 업종
  const [brandKind, setBrandKind] = useState<string | null>(null);
  const [wholeKind, setWholeKind] = useState<string | null>(null);
  const [idea, setIdea] = useState<Idea | null>(from === 'recent' || from === 'mine' ? null : from);
  const [custom, setCustom] = useState(false);
  // 브랜드를 펼쳤을 때 — 종류로 거르기(안 골라도 전부 보인다) · 추천 조합 펼치기. 다른 브랜드로 가면 저절로 풀린다
  const [kindSel, setKindSel] = useState<{ brand: string; k: string } | null>(null);
  const [guideFor, setGuideFor] = useState<string | null>(null);
  const [tray, setTray] = useState<TrayRow[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const leave = useLeaveGuard(tray.length > 0, {
    title: '담은 것을 버리고 나갈까요?', message: '아직 기록하지 않았어요. 나가면 담은 것이 사라져요.', stay: '계속 담기',
  });
  // 직접 입력(표에 없는 음식)
  const chain = useFieldChain(); // 직접 적기 — 이름 · 칼로리 · 단백질
  const [cName, setCName] = useState('');
  const [cKcal, setCKcal] = useState('');
  const [cP, setCP] = useState('');
  const input = useRef<TextInputInstance>(null);
  // 부대 식단(12/25) — 서버가 꺼져 있으면 빈 목록이라 칸이 없다
  const [units, setUnits] = useState<MessUnit[]>([]);
  const [unit, setUnit] = useState<string | null>(null);
  const [pickUnit, setPickUnit] = useState(false);
  const [mess, setMess] = useState<{ key: string; day: MessDay | null; failed?: boolean } | null>(null);
  const [messTry, setMessTry] = useState(0);

  const st = useMemo(() => (profile ? calcBodyStats(profile, weights, bodyProject) : null), [profile, weights, bodyProject]);
  // 신체 정보가 없으면 영양성분표의 1일 기준치(2,000kcal · 단백질 55g)로 보여 준다
  const dayKcal = st ? Number(st.kcal) : 2000;
  const dayP = st ? Number(st.protein) : 55;
  const goal = st ? goalOf(dayKcal, Number(st.tdee)) : 'keep';
  const today = localDate();
  // 담을 날 — 지난 날만(앞날은 오늘로). 그날 먹은 양으로 이번 끼니 기준을 잡는다
  const logDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && dateParam <= today ? dateParam : today;
  useEffect(() => {
    let live = true;
    void Promise.all([messUnits(), savedMessUnit()]).then(([list, id]) => {
      if (!live) return;
      setUnits(list);
      setUnit(list.some((x) => x.id === id) ? id : null);
    });
    return () => { live = false; };
  }, []);
  const messKey = unit ? `${unit}|${logDate}` : '';
  useEffect(() => {
    if (!unit) return undefined;
    let live = true;
    messDay(unit, logDate).then(
      (day) => { if (live) setMess({ key: `${unit}|${logDate}`, day }); },
      () => { if (live) setMess({ key: `${unit}|${logDate}`, day: null, failed: true }); },
    );
    return () => { live = false; };
  }, [unit, logDate, messTry]);
  const messNow = mess?.key === messKey ? mess : null;
  const messItems = messNow?.day?.meals[MESS_SLOT[slot]] ?? [];
  const eaten = meals.filter((m) => m.date === logDate && m.userId === user?.uid).reduce((a, m) => a + m.kcal, 0);
  const budget = useMemo(() => mealBudget(dayKcal, dayP, slot, eaten, goal), [dayKcal, dayP, slot, eaten, goal]);

  // 지난 기록에서 다시 담기 — 스토어에 이미 있는 내 기록만 본다(서버를 새로 읽지 않는다)
  const uid = user?.uid;
  const mine = useMemo(() => meals.filter((m) => m.userId === uid), [meals, uid]);
  const recent = useMemo(() => recentItems(mine, 20), [mine]);
  const frequent = useMemo(() => frequentItems(mine, 2, 8), [mine]);
  // 담을 날의 하루 전 — 지난 날을 채우는 중이면 그 전날이다(전에는 늘 '어제'라 어제 기록을 채울 때 이미 적은 그 기록을 또 담게 했다, 12/25)
  const yesterday = useMemo(() => sameSlotYesterday(mine, slot, logDate), [mine, slot, logDate]);
  // 접었을 때는 자주 먹은 것부터 네 줄
  const recentShort = useMemo(() => {
    const seen = new Set<string>();
    return [...frequent.map((x) => ({ x, n: true })), ...recent.map((x) => ({ x, n: false }))]
      .filter(({ x }) => !seen.has(x.key) && !!seen.add(x.key)).slice(0, 4);
  }, [frequent, recent]);

  // ── 한 칸 검색 ── 큰 표와 찾기 표(2만 줄 안팎)는 화면이 뜬 뒤 한가할 때 읽고 만든다. 먼저 치거나 추천을 펼치면 그때 한다.
  // 화면을 처음 그릴 때 필요한 것은 브랜드 이름뿐이다(12/26)
  const kindList = useMemo(brandKinds, []);
  const brandCount = useMemo(() => kindList.reduce((a, [, v]) => a + v.length, 0), [kindList]);
  const typing = q.trim().length > 0;
  const [warm, setWarm] = useState(false);
  useEffect(() => { const h = setTimeout(() => setWarm(true), 400); return () => clearTimeout(h); }, []);
  const build = warm || typing;
  const data = useMemo(() => (build || idea ? eatTable() : NO_TABLE), [build, idea]);
  const brands = useMemo(() => orderBrands(data.brands), [data]);
  // 한 판 · 한 마리는 통째로 담기지 않게 — 피자는 1/4(두 조각), 치킨 · 떡볶이 한 통은 절반부터
  const pizza = useMemo(() => new Set(data.brands.filter((b) => b.c === 'pizza').map((b) => b.n)), [data]);
  // 100g당 값뿐인 치킨은 반 마리(440g)부터 — 글로 적은 '치킨'과 같게(12/25 대표 결정)
  const birds = useMemo(() => new Set(data.brands.filter((b) => b.c === 'chicken').map((b) => b.n)), [data]);
  const firstOf = (r: FoundRow) => (r.it.per100 && wholeBird(r.it, birds.has(r.prefix)) ? 4.4 : !r.it.whole ? 1 : pizza.has(r.prefix) || /피자/.test(r.it.n) ? 0.25 : 0.5); // i18n-skip — 메뉴 이름에서 찾는 말
  const bKeys = useMemo(() => brandKeys(brands.map((b) => b.n)), [brands]);
  const staples = useMemo(() => Object.entries(data.staples).map(([k, r]) => toStaple(k, r)), [data]);
  // 못 먹는 음식 — 권하는 자리(조합 · 식당 메뉴 · 재료 · 브랜드 추천)에서는 빼고, 직접 찾아 담은 것에는 한 줄로 알린다.
  // 땅콩 알레르기 회원에게 '견과류 25g' 이 든 조합을 [담기]와 함께 권했다(12/31, 10명 시뮬레이션)
  const avoid = useMemo(() => avoidOf(profile?.allergy), [profile?.allergy]);
  const index = useMemo<FoundRow[]>(() => {
    if (!build) return [];
    const out: FoundRow[] = [];
    for (const f of myFoods) out.push({ prefix: '', it: toReused(foodItem(f)), nk: findKey(f.n), name: findKey(f.n) });
    // 재료는 화면에 번역된 이름(Egg)으로 보인다 — 보이는 이름으로도 찾는다(12/24)
    for (const x of staples) out.push({ prefix: '', it: x, ...stapleKeys(x.n, tr(x.n)) });
    for (const d of data.dishes) out.push({ prefix: '', it: toItem(d), nk: findKey(d[0]), name: findKey(d[0]) });
    // 표에 없는 음식 — 믹스커피 · 박카스 · 하이볼 · 군대리아(12/25). 공식 값이 없는 것은 추정치와 까닭이 같이 보인다
    out.push(...moreRows(new Set(out.map((r) => r.name))));
    for (const b of brands) for (const r of b.i) out.push({ prefix: b.n, it: toItem(r), nk: findKey(b.n + r[0]), name: findKey(r[0]), low: kindOf(r[4]) === 'x' });
    return out;
  }, [build, data, staples, brands, myFoods]);
  const late = useDeferredValue(q); // 치는 글자가 목록 계산을 기다리지 않게
  const found = useMemo(() => searchEat(index, bKeys, late, FOUND_LIMIT), [index, bKeys, late]);
  // 이 표에 없거나('신라면') 양을 같이 적었으면('닭가슴살 200g') 글로 적기의 음식표에서도 찾는다(12/25)
  const short = findKey(late).length < 2;
  const nothing = found.brandMenus.length + found.foods.length + found.menus.length === 0;
  // '치킨'처럼 브랜드 메뉴만 나오는 말도 음식표의 일반 값(치킨 반 마리)을 맨 위에 같이 보인다(12/25)
  const lateKey = findKey(late);
  const loose = !nothing && bareOfQty(late) == null;
  const plainName = loose && !bKeys.some((b) => b.keys.includes(lateKey)) && !found.foods.some((r) => `${r.nk}|${r.alt ?? ''}`.split('|').includes(lateKey));
  const wide = useWideFood(index.length > 0 && !short && (!loose || plainName) ? late : '');
  const wideRows = useMemo(() => (loose ? wide.rows.filter((x) => findKey(x.n) === lateKey) : wide.rows), [loose, wide.rows, lateKey]);
  const brand = useMemo(() => {
    const b = found.brand ? data.brands.find((x) => x.n === found.brand) : null;
    return b ? { ...b, items: b.i.map(toItem) } : null;
  }, [data, found.brand]);
  // '술집' · '고깃집'처럼 업종을 치면 그 업종의 브랜드를 위에
  const askedKind = useMemo<[string, string[]] | null>(() => {
    const kind = kindOfWord(late);
    const list = kind ? kindList.find(([n]) => n === kind) : null;
    return list ? [list[0], orderAsked(late, list[1], (n) => data.brands.find((x) => x.n === n)?.i.map((r) => r[0]) ?? [])] : null;
  }, [late, kindList, data]);
  const kindOn = brand && kindSel?.brand === brand.n ? kindSel.k : null;
  // 카페 · 베이커리는 많이 파는 종류부터(설빙 = 빙수, 스타벅스 = 음료) — 나머지는 메인부터(12/25)
  const kinds = useMemo(() => {
    const count = (k: string) => found.brandMenus.reduce((a, r) => a + (kindOf(r.it.k) === k ? 1 : 0), 0);
    const has = KINDS.map((x) => [x, count(x[0])] as const).filter(([, n]) => n > 0);
    return (brand?.c === 'cafe' || brand?.c === 'bakery' ? has.sort((a, b) => b[1] - a[1]) : has).map(([x]) => kindName(x));
  }, [found, brand?.c]);
  const guide = useMemo(() => (brand && guideFor === brand.n
    ? guideBrand(avoid ? { ...brand, items: brand.items.filter((it) => !hasAvoid(it.n, avoid)) } : brand, budget, goal) : null), [brand, guideFor, budget, goal, avoid]);
  const sections = useMemo<FoundSection[]>(() => {
    const out: FoundSection[] = [];
    for (const [k, label] of kinds) {
      if (kindOn && kindOn !== k) continue;
      out.push({ key: `b${k}`, title: `${found.brand} · ${tr(label)}`, data: found.brandMenus.filter((r) => kindOf(r.it.k) === k) });
    }
    // 내가 만들어 둔 것은 맨 위에 — 이름을 직접 지어 둔 음식이라 찾는 것이 이것일 때가 많다(12/25)
    const isMine = (r: FoundRow) => isReused(r.it) && !r.it.more;
    const mineRows = found.foods.filter(isMine);
    if (wideRows.length) out.unshift({ key: 'wide', title: tr('음식표에서 찾은 것'), data: wideRows.map((x) => ({ prefix: '', it: { ...toReused(x), ...(whyText(x) ? { ke: true as const, pe: x.p } : {}) }, nk: '', name: '' })) });
    if (mineRows.length) out.unshift({ key: 'mine', title: tr('내 음식'), data: mineRows });
    const rest = found.foods.filter((r) => !isMine(r));
    if (rest.length) out.push({ key: 'foods', title: tr('음식 · 재료'), data: rest });
    if (found.menus.length) out.push({ key: 'menus', title: found.brand ? tr('다른 브랜드 메뉴') : tr('브랜드 메뉴'), data: found.menus });
    return out;
  }, [found, kinds, kindOn, wideRows]);

  const sets = useMemo(
    () => (idea === 'home' || idea === 'solo' || idea === 'cvs' ? guideSets(data.sets[idea], data.staples, budget, goal)
      .filter((c) => !hasAvoid([c.title ?? '', ...c.parts.map((x) => x.it.n)].join(' · '), avoid)) : []),
    [data, idea, budget, goal, avoid],
  );
  const dishes = useMemo(
    () => (idea === 'dish' ? rankDishes(data.dishes.filter((d) => d[4] !== 'drink' && !hasAvoid(d[0], avoid)).map(toItem), budget, goal).slice(0, DISH_SHOW) : []),
    [data, idea, budget, goal, avoid],
  );

  // ── 담은 것 ──
  const trayQ = useMemo(() => new Map(tray.map((r) => [r.id, r.q])), [tray]);
  const total = tray.reduce((a, r) => ({ kcal: a.kcal + r.it.kcal * r.q, p: a.p + (r.it.p ?? r.it.pe ?? 0) * r.q }), { kcal: 0, p: 0 });
  const guessed = tray.some((r) => r.it.ke);
  const over = goal !== 'gain' && total.kcal > budget.kcal;

  const add = useCallback((it: EatItem, qty: number, prefix = '') => {
    haptic.select();
    setTray((cur) => {
      const next = put(cur, it, qty, prefix);
      if (next) return next;
      showAlert('한 끼에 12가지까지 담아요', '담은 것을 먼저 기록하고 이어서 담아 주세요.');
      return cur;
    });
  }, []);
  const bump = useCallback((id: string, d: 1 | -1) => setTray((cur) => cur.flatMap((r) => {
    if (r.id !== id) return [r];
    // 다시 담은 것은 기록의 단위로 오르내린다(g 는 기록 양의 10%씩 5g 단위, 개 · 조각은 반 개씩 — 걸음이 고정이라 누른 만큼 되돌아온다)
    const next = isReused(r.it) ? reuseStep(r.it.rec, r.q, d) : Math.round((r.q + d * r.step) * 1000) / 1000;
    return next > 0 ? [{ ...r, q: next }] : [];
  })), []);
  const setQty = useCallback((id: string, v: number) => setTray((cur) => cur.map((r) => (r.id === id ? { ...r, q: v } : r))), []);
  /** 조각 ↔ 마리 ↔ g — 담은 양(배수)은 그대로 두고 세는 단위만 바꾼다(12/25) */
  const setUnitOf = (id: string, u: string) => setTray((cur) => cur.map((r) => (r.id === id && isReused(r.it)
    ? { ...r, it: { ...r.it, ...toReused(switchUnit(r.it.rec, u)) } } : r)));
  /** 어제 같은 끼니 · 부대 식단 그대로 — 한 번에 담고, 자리가 모자라면 못 담은 수를 한 번만 알린다 */
  function addAll(items: EatItem[]) {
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
    setCName(''); setCKcal(''); setCP(''); setCustom(false);
  }
  // 조합을 담으면 담은 것을 바로 펼친다(12/23) — 실제 먹은 양 · 가짓수에 맞게 고치라고(0 이 되면 빠진다)
  const addCombo = (c: Combo, prefix = '') => { c.parts.forEach((x) => add(x.it, x.q, prefix)); setOpen(true); };

  async function record() {
    if (!user || saving || lock.current || !tray.length) return;
    // 기록을 요금제에 묶었을 때만(지금은 누구나) — 보기 · 담기는 그대로 된다
    if (EAT_GUIDE_LOG_FEATURE && !can(EAT_GUIDE_LOG_FEATURE)) {
      router.push(`/subscribe?f=${EAT_GUIDE_LOG_FEATURE}` as never);
      return;
    }
    const items = tray.flatMap((r) => toMealItems([{ it: r.it, q: r.q }], r.prefix, eatTable().micro)).slice(0, 12);
    // 서버가 받는 한 끼 범위(칼로리 2만 · 단백질 2천 미만)를 넘으면 저장 전에 이유를 말한다(7차 새10) — 예전엔 '형식' 오류만 떴다
    const sum = sumItems(items);
    if (sum.kcal >= MEAL_KCAL_MAX || sum.p >= MEAL_P_MAX) {
      showAlert('한 끼로 기록하기엔 너무 커요', t('지금 담은 것은 {kcal}kcal예요. 양을 줄이거나 여러 끼로 나눠 기록해 주세요.', { kcal: Math.round(sum.kcal).toLocaleString() }));
      return;
    }
    lock.current = true;
    setSaving(true);
    try {
      const { record: rec, queued } = await saveMeal(user.uid, slot, items, 'manual', logDate);
      addMeal(rec);
      haptic.success();
      if (queued) {
        queueMealSave(rec);
        saySorry('mealHold');
      } else {
        void flushPendingMeals(user.uid).catch(() => {});
      }
      leave();
      goBack();
    } catch (e) {
      haptic.error();
      sorryMeal(e);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  // ── 그리기 도구 ──
  /** 브랜드를 누르면 그 이름을 검색 칸에 넣는다 — 이어서 메뉴 이름을 적으면 바로 좁혀진다 */
  const openBrand = (n: string) => { haptic.select(); setQ(`${n} `); };
  const row = (it: EatItem, key: string, prefix: string, first = 1, hint?: string, title?: string) => (
    <FoodRow key={key} it={it} prefix={prefix} inTray={trayQ.get(rowId(it, prefix))} first={first} hint={hint} title={title}
      onAdd={add} onBump={bump} onSet={setQty} />
  );
  /** 다시 담는 줄 — 몇 번 기록했는지(자주 먹은 것), 기록에 추정 표시가 있으면 그대로 알린다 */
  const reuseRow = (x: ReuseRow, key: string, showCount: boolean) => row(
    x.it, key, '', 1,
    [showCount ? t('{n}번 기록했어요', { n: x.count }) : '', whyText(x.it.rec) ? whyText(x.it.rec) : isBrandEstimate(x.it.rec) ? t('브랜드가 영양성분을 공개하지 않아 추정한 값이에요.') : x.it.rec.approx ? t('식품표에 없어 AI 어림값으로 계산했어요') : ''].filter(Boolean).join(' · ') || undefined,
  );
  const brandChip = (n: string) => (
    <PressableScale key={n} haptic={false} onPress={() => openBrand(n)} style={s.chip} accessibilityRole="button">
      <Text style={s.chipTxt}>{n}</Text>
    </PressableScale>
  );
  /** 접었다 펴는 한 줄 */
  const fold = (label: string, on: boolean, onPress: () => void) => (
    <PressableScale haptic="select" onPress={onPress} style={s.fold} accessibilityRole="button" accessibilityState={{ expanded: on }}>
      <Text style={s.foldTxt}>{label}</Text>
      <Ionicons name={on ? 'chevron-up' : 'chevron-down'} size={16} color={colors.mid} />
    </PressableScale>
  );
  /** 업종 하나의 브랜드들 — 많으면 앞의 몇 곳만 보이고 이어서 펼친다 */
  const kindBrands = ([k, names]: [string, string[]], show: number) => (
    <>
      <View style={s.chipsWrap}>{(wholeKind === k ? names : names.slice(0, show)).map(brandChip)}</View>
      {names.length > show ? fold(wholeKind === k ? '접기' : t('{k} {n}곳 전체 보기', { k: tr(k), n: names.length }), wholeKind === k, () => setWholeKind((v) => (v === k ? null : k))) : null}
    </>
  );
  const card = (c: Combo, key: string, prefix: string) => (
    <View key={key} style={s.card}>
      {c.title ? <Text style={s.cardTitle}>{c.title}</Text> : TAG[c.tag] ? <Text style={s.tag}>{TAG[c.tag]}</Text> : null}
      {c.parts.map((x, i) => <Text key={i} style={s.part}>{partText(x)}</Text>)}
      <View style={s.cardFoot}>
        <Text style={s.cardNum}>
          {num(c.kcal)}<Text style={s.cardUnit}>kcal</Text>
          <Text style={s.cardUnit}>{`  ${protein(c.p, c.pe)}`}</Text>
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

  /** 만들기로 갔다 오면 담은 것 · 찾던 말이 그대로 있다(화면이 위에 쌓인다) */
  const makeFood = (recipe: boolean) => {
    const name = typing && none ? `name=${encodeURIComponent(q.trim().slice(0, 40))}` : '';
    router.push(`/my-food${recipe || name ? '?' : ''}${recipe ? 'mode=recipe' : ''}${recipe && name ? '&' : ''}${name}` as never);
  };
  const mineRow = (f: MyFood) => (
    <FoodRow key={f.id} it={toReused(foodItem(f))} prefix="" inTray={trayQ.get(rowId(toReused(foodItem(f)), ''))}
      hint={f.src === 'recipe' ? t('레시피 · 재료 {n}가지 · 눌러서 고치기', { n: f.parts?.length ?? 0 }) : t('눌러서 고치기')}
      onOpen={() => router.push(`/my-food?id=${f.id}` as never)} onAdd={add} onBump={bump} onSet={setQty} />
  );
  const makeBtns = (
    <View style={s.makeRow}>
      {([[false, '음식 만들기', 'create-outline'], [true, '레시피 만들기', 'restaurant-outline']] as [boolean, string, 'create-outline' | 'restaurant-outline'][]).map(([r, label, icon]) => (
        <PressableScale key={label} haptic="select" onPress={() => makeFood(r)} style={s.makeBtn} accessibilityRole="button">
          <Ionicons name={icon} size={16} color={colors.ink} />
          <Text style={s.makeTxt}>{label}</Text>
        </PressableScale>
      ))}
    </View>
  );
  const customForm: ReactNode = (
    <>
      {fold('표에 없는 음식 직접 입력', custom, () => { if (!custom && !cName && typing) setCName(q.trim().slice(0, 30)); setCustom((v) => !v); })}
      {custom ? (
        <>
          <TextInput {...chain(0)} value={cName} onChangeText={setCName} placeholder={t('음식 이름')} placeholderTextColor={colors.placeholder}
            style={s.field} maxLength={30} />
          <View style={s.customRow}>
            <TextInput {...chain(1)} value={cKcal} onChangeText={(v) => setCKcal(v.replace(/[^0-9]/g, '').slice(0, 4))} placeholder="kcal"
              placeholderTextColor={colors.placeholder} keyboardType="number-pad" style={[s.field, s.customIn]} />
            <TextInput {...chain(2, true)} value={cP} onChangeText={(v) => setCP(v.replace(/[^0-9]/g, '').slice(0, 3))} placeholder={t('단백질 g')}
              placeholderTextColor={colors.placeholder} keyboardType="number-pad" style={[s.field, s.customIn]} />
            <PressableScale haptic={false} onPress={addCustom} style={[s.addBtn, { minHeight: 46 }]} accessibilityRole="button">
              <Text style={s.addBtnTxt}>담기</Text>
            </PressableScale>
          </View>
          <Text style={s.note}>{t('포장 뒷면 영양성분표의 숫자를 그대로 넣으면 가장 정확해요. 단백질은 비워 둬도 돼요.')}</Text>
        </>
      ) : null}
    </>
  );

  /** 브랜드 하나의 추천 · 알고 고르기 — 펼쳤을 때만 */
  const guideView = brand && guide ? (
    <View style={s.guide}>
      {guide.noProtein ? (
        <Text style={s.fact}>
          {goal === 'cut' && guide.picks.some((c) => c.over > 0) ? t('이번 끼니 기준에 드는 메뉴가 없어요.')
            : brand.items.some((it) => it.pe != null)
            ? (goal === 'gain' ? t('단백질이 추정치라 열량만 보고 골랐어요. 기준 안에서 열량이 넉넉한 순이에요.') : t('단백질이 추정치라 열량만 보고 골랐어요. 기준 안에서 열량이 낮은 순이에요.'))
            : goal === 'gain' ? t('이 브랜드는 단백질 정보가 없어서, 기준 안에서 열량이 넉넉한 순으로 보여 드려요.')
              : t('이 브랜드는 단백질 정보가 없어서, 기준 안에서 열량이 낮은 순으로 보여 드려요.')}
        </Text>
      ) : null}
      {guide.picks.map((c, i) => card(c, `pick${i}`, brand.n))}
      {guide.shares.length > 0 && (
        <>
          <Text style={s.h}>나눠 먹는 메뉴 · 이번 끼니 양</Text>
          {guide.shares.map((x) => row(
            x.it, `sh${x.it.n}`, brand.n, x.it.whole ? (x.eighths ?? 1) / 8 : x.grams / x.it.g,
            [
              x.eighths && brand.c === 'pizza'
                ? t('8조각 중 {e}조각({g}g)이면 {n}kcal · {p}', { e: x.eighths, g: num(x.grams), n: num(x.kcal), p: protein(x.p, x.pe) })
                : x.eighths && x.eighths < 8
                  ? t('전체의 {f}({g}g)이면 {n}kcal · {p}', { f: EIGHTHS[x.eighths], g: num(x.grams), n: num(x.kcal), p: protein(x.p, x.pe) })
                  : t('{g}g이면 {n}kcal · {p}', { g: num(x.grams), n: num(x.kcal), p: protein(x.p, x.pe) }),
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
            <Text style={s.fact}>{t('{k} 가벼운 순: {v}', { k, v: x.light.map((it) => `${it.n} ${num(it.kcal)}`).join(' · ') })}</Text>
            <Text style={s.fact}>{t('{k} 무거운 순: {v}', { k, v: x.heavy.map((it) => `${it.n} ${num(it.kcal)}`).join(' · ') })}</Text>
          </View>
        );
      })}
      {guide.heavy.length > 0 && (
        <>
          <Text style={s.h}>여기서 가장 무거운 메뉴</Text>
          {guide.heavy.map((it) => (
            <Text key={it.n} style={s.fact}>{`${it.n} · ${num(it.kcal)}kcal · ${protein(it.p, it.pe)}`}</Text>
          ))}
        </>
      )}
    </View>
  ) : null;

  const brandNote = brand ? (goal === 'cut' && BRAND_NOTE_CUT[brand.n]) || BRAND_NOTE[brand.n] : null;
  const foundHead: ReactNode = (
    <>
      {found.set ? <Text style={s.source}>{t('세트 값은 따로 없어요. 버거 · 사이드 · 음료처럼 든 것을 하나씩 담아 주세요.')}</Text> : null}
      {askedKind ? kindBrands(askedKind, ASKED_SHOW) : found.brands.length > 0 ? <View style={s.chipsWrap}>{found.brands.slice(0, 12).map(brandChip)}</View> : null}
      {brand ? (
        <>
          <Text style={s.brandTitle}>{brand.n}</Text>
          <Text style={s.source}>
            {brand.s === 'o'
              ? t('{b} 공식 영양성분표 · {d} 확인', { b: brand.n, d: brand.r ?? data.v })
              : brand.s === 'e' ? t('메뉴 이름은 {b} 공식 메뉴판 · {d} 확인', { b: brand.n, d: brand.r ?? data.v })
              : brand.c === 'pack' ? t('포장에 적힌 값(식품의약품안전처 식품영양성분 데이터베이스) · {d} 확인', { d: brand.r ?? data.v })
              : t('식품의약품안전처 식품영양성분 데이터베이스(외식 프랜차이즈)')}
            {brand.s === 'o' && brand.items.some((it) => it.mfds) ? ' · ' : ''}
            {brand.s === 'o' && brand.items.some((it) => it.mfds) ? t('공식 표에 없는 메뉴는 식약처 값') : ''}
          </Text>
          {brand.s === 'e' ? <Text style={s.estWhy}>{EST_NOTE[brand.n] ?? EST_WHY}</Text> : null}
          {brand.items.some((it) => it.pe != null && !it.ke)
            ? <Text style={s.source}>{t('이 브랜드는 열량만 공개해요. 단백질 · 탄수화물 · 지방 · 나트륨은 식약처 표에 있는 비슷한 상품의 비율로 추정한 값이에요.')}</Text> : null}
          {brand.c === 'pack' ? <Text style={s.source}>{t('제품이 자주 바뀌어요. 포장 뒷면 숫자가 다르면 그 숫자가 맞아요.')}</Text> : null}
          {brandNote ? <Text style={s.source}>{brandNote}</Text> : null}
          {fold('이번 끼니에 맞는 조합 보기', guideFor === brand.n, () => setGuideFor((v) => (v === brand.n ? null : brand.n)))}
          {guideView}
          {kinds.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
              {([[null, '전체'], ...kinds] as [string | null, string][]).map(([k, label]) => (
                <PressableScale key={label} haptic="select" onPress={() => setKindSel(k ? { brand: brand.n, k } : null)} style={[s.chipSm, kindOn === k && s.chipOn]}
                  accessibilityRole="button" accessibilityState={{ selected: kindOn === k }}>
                  <Text style={[s.chipSmTxt, kindOn === k && s.chipTxtOn]}>{label}</Text>
                </PressableScale>
              ))}
            </ScrollView>
          ) : null}
        </>
      ) : null}
    </>
  );
  const none = sections.length === 0 && found.brands.length === 0 && !askedKind;
  const foundFoot: ReactNode = (
    <>
      {none && late.trim() ? <Text style={s.empty}>{short ? t('두 글자 이상 적어 주세요.') : wide.busy ? t('더 큰 음식표에서 찾는 중이에요…') : wide.failed ? t('인터넷에 연결되면 더 많은 음식을 찾을 수 있어요. 지금은 아래에 숫자를 직접 넣어 주세요.') : t('찾는 음식이 없어요. 아래에 숫자를 직접 넣거나, 만들어 두면 다음부터 찾아져요.')}</Text> : null}
      {none && !short && !wide.busy ? makeBtns : null}
      <View style={s.foot}>{customForm}</View>
      {found.menus.length >= FOUND_LIMIT.menus ? <Text style={s.note}>{t('200개까지 보여 드려요. 이름을 더 길게 적으면 좁혀져요.')}</Text> : null}
      {brand?.items.some((it) => it.per100) ? <Text style={s.note}>{t('100g당으로 적힌 메뉴는 1회 제공량이 표에 없는 메뉴예요.')}</Text> : null}
      <Text style={s.note}>{t('매장 · 조리 · 토핑에 따라 달라질 수 있어요.')}</Text>
      <SourcesLink />
    </>
  );
  const pad = { paddingBottom: 140 + insets.bottom };

  return (
    <Screen>
      <TopBar title="골라 담기" onBack={goBack} />
      <View style={s.searchWrap}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput ref={input} value={q} onChangeText={setQ} placeholder={t('브랜드 · 메뉴 · 음식 이름')} placeholderTextColor={colors.placeholder}
          style={s.search} returnKeyType="search" autoCorrect={false} autoCapitalize="none" accessibilityLabel={t('브랜드 · 메뉴 · 음식 이름')} />
        {q ? (
          <PressableScale haptic="select" onPress={() => { setQ(''); input.current?.focus(); }} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('검색어 지우기')}>
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </PressableScale>
        ) : null}
      </View>

      {typing ? (
        <SectionList
          sections={sections}
          keyExtractor={(r, i) => `${rowId(r.it, r.prefix)}#${i}`}
          renderItem={({ item: r, section }) => row(r.it, '', r.prefix, firstOf(r), isReused(r.it) ? whyText(r.it.rec) : undefined, r.prefix && section.key === 'menus' ? `${r.prefix} ${r.it.n}` : undefined)}
          renderSectionHeader={({ section }) => (
            <View style={s.secHead}><Text style={s.secTxt}>{section.title}</Text><Text style={s.secCnt}>{`${num(section.data.length)}${section.key === 'menus' && section.data.length >= FOUND_LIMIT.menus ? '+' : ''}`}</Text></View>
          )}
          ListHeaderComponent={<>{foundHead}</>}
          ListFooterComponent={<>{foundFoot}</>}
          extraData={trayQ}
          stickySectionHeadersEnabled
          initialNumToRender={14}
          windowSize={9}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.body, pad]}
        />
      ) : (
        <ScrollView contentContainerStyle={[s.body, pad]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          {/* 어느 끼니에 담나 · 이번 끼니 기준 */}
          {logDate !== today ? <Text style={s.pastNote}>{t('{d} 기록에 담아요', { d: fmtDateKo(logDate) })}</Text> : null}
          <View style={s.slots}>
            {MEAL_SLOTS.map((m) => (
              <PressableScale key={m} haptic="select" onPress={() => setSlot(m)} style={[s.slot, slot === m && s.slotOn]}
                accessibilityRole="button" accessibilityState={{ selected: slot === m }}>
                <Text style={[s.slotTxt, slot === m && s.slotTxtOn]}>{m}</Text>
              </PressableScale>
            ))}
          </View>
          <Text style={s.budget}>{t('이번 끼니 기준 {n}kcal · 단백질 {p}g', { n: num(budget.kcal), p: budget.p })}</Text>
          <Text style={s.budgetSub}>
            {!st ? t('신체 정보가 없어 영양성분표 1일 기준(2,000kcal)으로 보여 드려요.')
              : budget.full ? t('오늘 기준을 이미 채웠어요. 가볍게 고르는 쪽으로 보여 드려요.')
                : budget.capped ? t('오늘 남은 {n}kcal에 맞춰 줄였어요.', { n: num(dayKcal - eaten) })
                  : goal === 'cut' ? t('감량 중이라 기준 안에서 단백질이 많은 순으로 보여 드려요.')
                    : goal === 'gain' ? t('증량 중이라 단백질 합이 많은 순으로 보여 드리고, 기준은 넉넉히 잡았어요.')
                      : t('유지 중이라 기준 안에서 단백질이 많은 순으로 보여 드려요.')}
          </Text>

          {/* 부대 식단 — 국방부 공개 식단이 있는 부대만(서버 functions/src/mess.ts). 한 번에 담고 안 먹은 것은 뺀다 */}
          {units.length > 0 ? (
            <>
              <Text style={s.h}>부대 식단</Text>
              {unit ? (
                <View style={s.card}>
                  <Text style={s.cardTitle}>{t('{u} {m}', { u: units.find((x) => x.id === unit)?.n ?? '', m: tr(slot) })}</Text>
                  {messItems.length > 0 ? (
                    <>
                      {messItems.map((it, i) => row(it, `ms${i}${it.n}`, ''))}
                      <View style={s.cardFoot}>
                        <Text style={s.cardNum}>
                          {num(messSum(messItems).kcal)}<Text style={s.cardUnit}>kcal</Text>
                          <Text style={s.cardUnit}>{`  ${protein(null, messSum(messItems).p)}`}</Text>
                        </Text>
                        <PressableScale haptic={false} onPress={() => { addAll(messItems.filter((it) => !trayQ.has(rowId(it, '')))); setOpen(true); }}
                          style={[s.addBtn, s.addBtnTall]} accessibilityRole="button">
                          <Text style={s.addBtnTxt}>한 번에 담기</Text>
                        </PressableScale>
                      </View>
                    </>
                  ) : (
                    <Text style={s.part}>
                      {!messNow ? t('식단을 불러오는 중이에요.') : messNow.failed ? t('식단을 받지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
                        : t('이 끼니의 식단이 올라와 있지 않아요.')}
                    </Text>
                  )}
                  {messNow?.failed ? fold('다시 시도', false, () => { setMess(null); setMessTry((v) => v + 1); }) : null}
                </View>
              ) : <Text style={s.lead}>부대를 고르면 그날 식단이 나오고, 먹은 것만 남겨 한 번에 담을 수 있어요.</Text>}
              {fold(pickUnit ? '접기' : unit ? '부대 바꾸기' : '부대 고르기', pickUnit, () => setPickUnit((v) => !v))}
              {pickUnit ? (
                <>
                  <View style={s.chipsWrap}>
                    {units.map((x) => (
                      <PressableScale key={x.id} haptic="select" onPress={() => { const id = unit === x.id ? null : x.id; setUnit(id); void saveMessUnit(id); setPickUnit(false); }}
                        style={[s.chip, unit === x.id && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: unit === x.id }}>
                        <Text style={[s.chipTxt, unit === x.id && s.chipTxtOn]}>{x.n}</Text>
                      </PressableScale>
                    ))}
                  </View>
                  <Text style={s.note}>{t('국방부가 식단을 자유롭게 쓰도록 공개한 부대만 나와요. 고른 부대는 이 기기에만 남아요.')}</Text>
                </>
              ) : null}
              {messItems.length > 0 ? <Text style={s.note}>{t('국방부 공개 식단의 1인분 열량이에요. 단백질 등은 같은 음식의 비율로 추정했어요. 실제 배식량에 맞춰 양을 고쳐 주세요.')}</Text> : null}
            </>
          ) : null}

          {/* 최근 먹은 것 — 지난 기록에서 다시 담기. 기록이 없으면 통째로 없다 */}
          {recent.length > 0 ? (
            <>
              <Text style={s.h}>최근 먹은 것</Text>
              {yesterday ? (
                <View style={s.card}>
                  <Text style={s.cardTitle}>{logDate === today ? t('어제 {m}에 먹은 것', { m: tr(slot) }) : t('전날 {m}에 먹은 것', { m: tr(slot) })}</Text>
                  {yesterday.items.map((it, i) => <Text key={i} style={s.part}>{`${reuseName(it.rec)} ${qtyText(it.rec.q, it.rec.u)}`}</Text>)}
                  {yesterday.more > 0 ? <Text style={s.cardMore}>{t('한 끼에 12가지까지 담아요. 나머지 {n}가지는 빠져요.', { n: yesterday.more })}</Text> : null}
                  <View style={s.cardFoot}>
                    <Text style={s.cardNum}>
                      {num(yesterday.kcal)}<Text style={s.cardUnit}>kcal</Text>
                      <Text style={s.cardUnit}>{`  ${protein(yesterday.p)}`}</Text>
                    </Text>
                    <PressableScale haptic={false} onPress={() => addAll(yesterday.items)} style={[s.addBtn, s.addBtnTall]} accessibilityRole="button"
                      accessibilityLabel={logDate === today ? t('어제 {m}에 먹은 것 그대로 담기', { m: tr(slot) }) : t('전날 {m}에 먹은 것 그대로 담기', { m: tr(slot) })}>
                      <Text style={s.addBtnTxt}>그대로 담기</Text>
                    </PressableScale>
                  </View>
                </View>
              ) : null}
              {moreRecent ? (
                <>
                  {frequent.length > 0 ? <Text style={s.sub}>자주 먹은 것</Text> : null}
                  {frequent.map((x) => reuseRow(x, `fq${x.key}`, true))}
                  {frequent.length > 0 ? <Text style={s.sub}>최근에 먹은 것</Text> : null}
                  {recent.map((x) => reuseRow(x, `rc${x.key}`, false))}
                  <Text style={s.note}>{t('이 기기에 남아 있는 최근 기록에서 가져와요. 양과 숫자는 기록할 때 값 그대로예요.')}</Text>
                </>
              ) : recentShort.map(({ x, n }) => reuseRow(x, `rs${x.key}`, n))}
              {moreRecent || recent.length + frequent.length > recentShort.length
                ? fold(moreRecent ? '접기' : '더 보기', moreRecent, () => setMoreRecent((v) => !v)) : null}
            </>
          ) : null}

          {/* 내 음식 · 레시피 — 표에 없는 음식을 한 번 만들어 두고 다시 담는다(12/25) */}
          <Text style={s.h}>내 음식</Text>
          {myFoods.length ? (moreMine ? myFoods : myFoods.slice(0, MINE_SHOW)).map(mineRow)
            : <Text style={s.lead}>집밥이나 자주 먹는 제품을 한 번 만들어 두면 다음부터 이름만 치면 나와요.</Text>}
          {myFoods.length > MINE_SHOW ? fold(moreMine ? '접기' : t('내 음식 {n}개 전체 보기', { n: myFoods.length }), moreMine, () => setMoreMine((v) => !v)) : null}
          {makeBtns}

          {/* 브랜드 — 업종을 고르면 그 업종만. 이름을 누르면 메뉴 전체가 열린다 */}
          <Text style={s.h}>{t('브랜드 {n}곳', { n: brandCount })}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
            {[null, ...kindList.map(([k]) => k)].map((k) => (
              <PressableScale key={k ?? ''} haptic="select" onPress={() => setBrandKind(k)} style={[s.chipSm, brandKind === k && s.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: brandKind === k }}>
                <Text style={[s.chipSmTxt, brandKind === k && s.chipTxtOn]}>{k ?? '자주 찾는 곳'}</Text>
              </PressableScale>
            ))}
          </ScrollView>
          {brandKind ? kindBrands(kindList.find(([k]) => k === brandKind) ?? [brandKind, []], BRAND_SHOW) : <View style={s.chipsWrap}>{BRAND_FIRST.slice(0, FIRST_SHOW).map(brandChip)}</View>}

          {/* 추천 — 고른 것만 펼친다. 다시 누르면 접힌다 */}
          <Text style={s.h}>뭘 먹을지 고민이라면</Text>
          <View style={s.chipsWrap}>
            {IDEAS.map(([k, label]) => (
              <PressableScale key={k} haptic="select" onPress={() => setIdea((v) => (v === k ? null : k))} style={[s.chip, idea === k && s.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: idea === k }}>
                <Text style={[s.chipTxt, idea === k && s.chipTxtOn]}>{label}</Text>
              </PressableScale>
            ))}
          </View>
          {idea ? <Text style={s.lead}>{LEAD[idea]}</Text> : null}
          {sets.map((c, i) => card(c, `set${i}`, ''))}
          {(idea === 'home' || idea === 'solo' || idea === 'cvs') && sets.length === 0
            ? <Text style={s.empty}>{t('이 끼니에 맞는 조합이 없어요. 위 검색 칸에서 음식을 찾아 담아 주세요.')}</Text> : null}
          {idea === 'dish' ? (
            <>
              {dishes.map((d) => row(
                d.it, d.it.n, '', d.quarters ? d.quarters / 4 : 1,
                d.quarters === 2 ? t('절반만 먹으면 {n}kcal · {p}', { n: num(d.kcal), p: protein(d.p) })
                  : d.quarters ? t('4분의 {q}만 먹으면 {n}kcal · {p}', { q: d.quarters, n: num(d.kcal), p: protein(d.p) }) : undefined,
              ))}
              <Text style={s.note}>{t('찌개 · 탕 · 구이 값에는 공깃밥이 들어 있지 않아요. 밥은 검색해서 같이 담아 주세요.')}</Text>
              <Text style={s.note}>{t('식품의약품안전처 식품영양성분 데이터베이스(외식 1인분) 값이에요.')}</Text>
            </>
          ) : null}
          {idea === 'staple' ? STAPLE_GROUPS.map(([g, label]) => (
            <View key={g}>
              <Text style={s.sub}>{label}</Text>
              {staples.filter((x) => x.grp === g && !hasAvoid(`${x.n} · ${x.label}`, avoid)).map((x) => row(x, x.key, ''))}
            </View>
          )) : null}

          <View style={s.foot}>{customForm}</View>
        </ScrollView>
      )}

      {/* 담은 것 */}
      {tray.length > 0 && (
        <View style={[s.tray, { paddingBottom: 12 + insets.bottom }]}>
          {open && (
            <ScrollView style={s.trayList} keyboardShouldPersistTaps="handled">
              {tray.map((r) => (
                <View key={r.id} style={s.trayRow}>
                  <View style={s.itemMain}>
                    <Text style={s.trayName} numberOfLines={2}>{r.prefix ? `${r.prefix} ${r.it.n}` : shownName(r.it)}</Text>
                    <Text style={s.traySub}>{kcalText(r.it.kcal * r.q, r.it.ke)}</Text>
                    {hasAvoid(r.it.n, avoid) ? <Text style={s.traySub}>못 먹는 음식이 들어 있을 수 있어요</Text> : null}
                    {isReused(r.it) && unitChoices(r.it.rec).length > 1 ? (
                      <View style={s.units} accessibilityRole="radiogroup" accessibilityLabel={t('단위')}>
                        {unitChoices(r.it.rec).map((u) => {
                          const on = isReused(r.it) && u === r.it.rec.u;
                          return (
                            <PressableScale key={u} haptic="select" hitSlop={4} onPress={() => setUnitOf(r.id, u)} style={[s.unit, on && s.unitOn]}
                              accessibilityRole="radio" accessibilityState={{ selected: on }}>
                              <Text style={[s.unitTxt, on && s.unitTxtOn]}>{tr(u).trim()}</Text>
                            </PressableScale>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                  <QtyCtl it={r.it} q={r.q} onBump={(d) => bump(r.id, d)} onSet={(v) => setQty(r.id, v)} />
                </View>
              ))}
              <Text style={s.trayHint}>{t('양을 누르면 숫자를 직접 적을 수 있어요. 0까지 줄이면 빠져요.')}</Text>
              <View style={s.trayActs}>
                <PressableScale haptic="select" onPress={() => { setTray([]); setOpen(false); }} style={s.clear} accessibilityRole="button">
                  <Text style={s.clearTxt}>모두 빼기</Text>
                </PressableScale>
                {tray.length > 1 ? (
                  <PressableScale haptic="select" style={s.clear} accessibilityRole="button"
                    onPress={() => { setRecipeSeed({ parts: tray.flatMap((r) => toMealItems([{ it: r.it, q: r.q }], r.prefix, eatTable().micro)) }); router.push('/my-food?mode=recipe' as never); }}>
                    <Text style={s.clearTxt}>이대로 레시피로 저장</Text>
                  </PressableScale>
                ) : null}
              </View>
            </ScrollView>
          )}
          <View style={s.trayBar}>
            <PressableScale haptic="select" onPress={() => setOpen((v) => !v)} style={{ flex: 1 }} accessibilityRole="button"
              accessibilityLabel={t('담은 것 {n}가지 보기', { n: tray.length })}>
              <Text style={[s.trayNum, over && { color: colors.redText }]}>
                {guessed ? t('약 {n}', { n: num(total.kcal) }) : num(total.kcal)}<Text style={s.trayOf}>{t(' / {n}kcal', { n: num(budget.kcal) })}</Text>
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
  // 검색 칸 — 목록이 움직여도 늘 맨 위에 있다
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginBottom: 10, paddingHorizontal: 14, borderRadius: 14,
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel,
  },
  search: { flex: 1, minWidth: 0, fontSize: 16, color: colors.ink, paddingVertical: 13 },
  slots: { flexDirection: 'row', gap: 8, marginTop: 2, marginBottom: 12 },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  slotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  slotTxtOn: { color: colors.onAccent },
  budget: { fontSize: 14, fontWeight: '700', color: colors.ink },
  budgetSub: { fontSize: 12.5, color: colors.mid, lineHeight: 19, marginTop: 3 },
  chips: { gap: 8, paddingBottom: 10, paddingRight: 8 },
  // 브랜드 · 추천 칩 — 옆으로 밀지 않아도 전부 보이게 줄바꿈
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 8 },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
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
  sub: { fontSize: 13, fontWeight: '700', color: colors.mid, marginTop: 14, marginBottom: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  itemMain: { flex: 1, minWidth: 0 },
  units: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  unit: { minHeight: 30, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  unitOn: { borderBottomColor: colors.ink },
  unitTxt: { fontSize: 12.5, color: colors.muted },
  unitTxtOn: { color: colors.ink, fontWeight: '700' },
  itemName: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  itemSub: { fontSize: 12.5, color: colors.mid, marginTop: 2 },
  itemHint: { fontSize: 12.5, color: colors.ink, marginTop: 4 },
  itemOpen: { fontSize: 12, color: colors.muted, marginTop: 3 },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  // 일부만 담는 + — 담기는 양(¼ · ½ · ¾)을 버튼에 적는다
  plusPart: { width: 58 },
  plusPartTxt: { fontSize: 14, fontWeight: '800', color: colors.ink },
  // 담은 줄의 − 양 + — 양은 눌러서 숫자로 적을 수 있다(밑줄로 알린다)
  ctl: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line2 },
  qtyTap: { minWidth: 56, maxWidth: 96, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  qtyTxt: { fontFamily: FONT.num, fontSize: 13.5, color: colors.ink, textAlign: 'center', textDecorationLine: 'underline', textDecorationColor: colors.muted },
  qtyEdit: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  qtyIn: {
    width: 58, minHeight: 38, paddingVertical: 6, paddingHorizontal: 6, textAlign: 'center', fontSize: 15, color: colors.ink,
    borderRadius: 10, borderWidth: 1, borderColor: colors.accent,
  },
  qtyUnit: { fontSize: 12, color: colors.mid },
  // 검색 결과 묶음 제목 — 스크롤해도 위에 붙어 있다
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 14, paddingBottom: 8, backgroundColor: colors.bg },
  secTxt: { flexShrink: 1, fontSize: 14, fontWeight: '800', color: colors.ink },
  secCnt: { fontFamily: FONT.num, fontSize: 12.5, color: colors.muted },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  foldTxt: { fontSize: 13.5, fontWeight: '700', color: colors.mid },
  guide: { marginBottom: 8 },
  source: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginBottom: 2 },
  // 왜 추정치인지 — 출처 줄보다 눈에 띄게(숫자를 읽기 전에 알아야 한다)
  estWhy: { fontSize: 12.5, color: colors.mid, lineHeight: 19, marginTop: 4, marginBottom: 2 },
  foot: { marginTop: 18 },
  field: {
    fontSize: 15, color: colors.ink, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14,
    borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, marginBottom: 10,
  },
  brandTitle: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, marginTop: 6, marginBottom: 4 },
  fact: { fontSize: 13.5, color: colors.ink, lineHeight: 22, marginBottom: 4 },
  note: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 12 },
  empty: { fontSize: 13, color: colors.muted, paddingVertical: 20, textAlign: 'center' },
  tray: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: 20,
    backgroundColor: colors.panel2, borderTopWidth: 1, borderTopColor: colors.line,
  },
  trayList: { maxHeight: 300, marginBottom: 8 },
  trayRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  trayHint: { fontSize: 11.5, color: colors.muted, marginTop: 6 },
  pastNote: { fontSize: 12, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  trayName: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  clear: { alignSelf: 'flex-start', paddingVertical: 8 },
  trayActs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  makeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  makeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, paddingHorizontal: 14, borderRadius: 21, borderWidth: 1, borderColor: colors.line2 },
  makeTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  clearTxt: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customIn: { flex: 1, minWidth: 0, marginBottom: 0 }, // minWidth 0: 웹에서 입력칸이 기본 너비(약 200) 밑으로 안 줄어 담기 버튼이 화면 밖으로 밀렸다(12/25)
  trayBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trayNum: { fontFamily: FONT.numSemi, fontSize: 20, color: colors.ink },
  trayOf: { fontFamily: undefined, fontSize: 12.5, fontWeight: '600', color: colors.mid },
  traySub: { fontSize: 12, color: colors.mid, marginTop: 2 },
  recBtn: { paddingHorizontal: 22 },
}));
