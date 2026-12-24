/**
 * 영양 상세(12/25) — 식단 탭 목표 카드에서 들어온다('/nutrition?d=2026-12-25').
 * 기록한 음식의 성분을 2025 한국인 영양소 섭취기준(kdri.ts)과 견준다. 하루 · 최근 7일 평균.
 *
 *  · 누구나: 탄단지 · 식이섬유, 넘지 않게 볼 것(나트륨 · 당류 · 포화지방 · 콜레스테롤)
 *  · 구독('nutrition'): 비타민 · 무기질, 7일 평균에서 적게 기록된 성분과 그 성분이 많은 음식
 *
 * 말의 규칙: '결핍 · 진단 · 치료' 를 쓰지 않고 '기준의 62%'처럼 사실만. 영양제를 권하지 않는다. 값이 없는 음식을 0 으로 치지 않고
 * '정보 없음'으로 센다 — 값이 있는 열량이 절반이 안 되는 성분은 적다 · 많다를 말하지 않는다(nutrition.ts COV_MIN).
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../src/components/Text';
import { Body, Card, EmptyState, Screen, SectionLabel, TopBar, useSafeBack } from '../src/components/ui';
import { ProLock } from '../src/components/ProLock';
import { SourcesLink } from '../src/components/SourcesLink';
import { FONT, PressableScale, PRESS_SCALE, Segmented } from '../src/ui';
import { colors, themed, useThemeMode } from '../src/theme';
import { useAppStore } from '../src/stores/appStore';
import { useAuthStore } from '../src/stores/authStore';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { calcBodyStats } from '../src/utils/body';
import { allergyRegex } from '../src/utils/allergy';
import { fmtDateKo } from '../src/utils/stats';
import { localDate } from '../src/services/workoutService';
import { fmtNut, NUT_META } from '../src/utils/mealNut';
import { ageBand, isCap, refOf, REF_NAME } from '../src/utils/kdri';
import { CAP_KEYS, lowRows, MICRO_KEYS, nutRows, richFoods, shareOf, weekOf, windowOf, type NutRow, type Share } from '../src/utils/nutrition';
import { toStaple, type EatData } from '../src/utils/eatGuide';
import { t, tr } from '../src/i18n';
import type { MealEntryItem } from '../src/types';

type Mode = 'day' | 'week';
const DAYS = 7;
/** 7일 평균에서 '적게 기록된 성분'을 말하려면 기록한 날이 이만큼은 있어야 한다 */
const MIN_DAYS = 3;

/** 막대 하나 — 이름 · 값 / 기준 · % . 누르면 기준 이름과 어느 음식에서 왔는지 */
function Row({ name, unit, v, ref_, pct, est, ok = true, cap, detail }: {
  name: string; unit: string;
  v: string;
  /** 기준 숫자(글자) — 없으면 값만 */
  ref_?: string | null;
  pct: number | null;
  est?: boolean; ok?: boolean; cap?: boolean;
  detail: React.ReactNode;
}) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const over = !!cap && ok && pct != null && pct > 100;
  return (
    <View style={s.row}>
      <PressableScale scaleTo={PRESS_SCALE.card} onPress={() => setOpen((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={pct == null ? `${t(name)} ${v}${unit}` : t('{name} {v}{unit}, 기준의 {pct}%', { name: t(name), v, unit, pct })}>
        <View style={s.rowTop}>
          <Text style={s.name}>{t(name)}</Text>
          <Text style={s.val}>
            {est ? <Text style={s.about}>약</Text> : null}
            <Text style={[s.valNum, over && s.over]}>{est ? ' ' : ''}{v}</Text>
            <Text style={s.valRef}>{ref_ ? ` / ${ref_}` : ''}{unit}</Text>
          </Text>
          <Text style={[s.pct, over && s.over, !ok && s.pctOff]}>{pct == null ? '' : ok ? `${pct}%` : '–'}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={colors.muted} />
        </View>
        {pct != null ? (
          <View style={s.bar}>
            <View style={[s.fill, { width: `${Math.min(100, pct)}%` }, over && s.fillOver, !ok && s.fillOff]} />
          </View>
        ) : null}
      </PressableScale>
      {open ? detail : null}
    </View>
  );
}

/** 어느 음식에서 왔나 — 하루는 양과 몫, 7일은 몫만 */
function FromList({ from, unit, fmt, amount }: { from: Share[]; unit: string; fmt: (v: number) => string; amount: boolean }) {
  useThemeMode();
  if (!from.length) return <Text style={s.dNote}>기록한 음식에는 이 성분이 거의 없어요.</Text>;
  return (
    <>
      {from.map((f) => (
        <View key={f.n} style={s.dRow}>
          <Text style={s.dName} numberOfLines={1}>{f.n}</Text>
          <Text style={s.dVal}>
            {amount && f.est ? <Text style={s.about}>약</Text> : null}
            {amount ? `${f.est ? ' ' : ''}${fmt(f.v)}${unit} · ` : ''}{f.pct}%
          </Text>
        </View>
      ))}
    </>
  );
}

export default function NutritionScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/tabs/diet');
  const { d } = useLocalSearchParams<{ d?: string }>();
  const user = useAuthStore((x) => x.user);
  const profile = useAppStore((x) => x.profile);
  const weights = useAppStore((x) => x.weights);
  const project = useAppStore((x) => x.project);
  const meals = useAppStore((x) => x.meals);
  const { can } = useEntitlement();
  const pro = can('nutrition');
  const today = localDate();
  const day = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : today;
  const [mode, setMode] = useState<Mode>('day');

  const st = useMemo(() => (profile ? calcBodyStats(profile, weights, project) : null), [profile, weights, project]);
  const kcal = st ? Number(st.kcal) : 2000;
  const age = Number(profile?.age);
  const sex = profile?.sex === 'female' ? 'female' as const : 'male' as const;
  const who = useMemo(() => ({ sex, age }), [sex, age]);
  const known = !!profile && ageBand(age) != null;

  const { items, logged, upToYesterday } = useMemo(
    () => (mode === 'week' ? weekOf(meals, user?.uid, day, today, DAYS) : { ...windowOf(meals, user?.uid, day, 1), upToYesterday: false }),
    [meals, user?.uid, day, today, mode],
  );
  const days = mode === 'week' ? Math.max(1, logged) : 1;
  const sum = (f: (i: MealEntryItem) => number) => items.reduce((a, i) => a + f(i), 0) / days;
  const eaten = Math.round(sum((i) => i.kcal));
  const protein = Math.round(sum((i) => i.p));
  const macro = nutRows(items, ['c', 'f', 'fb'], who, kcal, days);
  const caps = nutRows(items, CAP_KEYS, who, kcal, days);
  const micro = nutRows(items, MICRO_KEYS, who, kcal, days);
  // 비타민 · 무기질 정보가 통째로 없는 음식(이름) — 줄마다 같은 말을 열 번 하지 않고 위에 한 번만 적는다
  const blank = useMemo(() => [...new Set(items.filter((i) => i.kcal >= 15 && MICRO_KEYS.every((k) => i.x?.[k] == null)).map((i) => i.n))], [items]);
  const low = pro && mode === 'week' && logged >= MIN_DAYS ? lowRows(micro) : [];
  const foods = useMemo(() => {
    if (!low.length) return [];
    // 표는 필요할 때만 읽는다. 못 먹는다고 적은 음식은 권하지 않는다
    const data = require('../src/data/eatGuide.json') as EatData;
    const no = allergyRegex(profile?.allergy);
    return Object.entries(data.staples).map(([k, r]) => toStaple(k, r)).filter((f) => f.grp !== 'q' && !no?.test(f.n)); // 라면 · 김밥 같은 간편식은 빼고 재료 · 반찬만
  }, [low.length, profile?.allergy]);

  const detail = (r: NutRow) => {
    const u = NUT_META[r.k].unit;
    // 비율로 정해진 기준은 몇 %인지 같이 적는다(당류 20% · 포화지방 7%, 19세 아래 8%)
    const ofKcal = r.k === 'su' ? 20 : r.k === 'sf' ? (age >= 19 ? 7 : 8) : 0;
    return (
      <View style={s.detail}>
        {r.ref ? (
          <Text style={s.dRef}>
            {ofKcal ? t('{kind} {v}{unit} · 하루 열량의 {p}%', { kind: t(REF_NAME[r.ref.kind]), v: fmtNut(r.k, r.ref.v), unit: u, p: ofKcal })
              : t('{kind} {v}{unit}', { kind: t(REF_NAME[r.ref.kind]), v: fmtNut(r.k, r.ref.v), unit: u })}
          </Text>
        ) : null}
        {r.ref?.ul && r.v > r.ref.ul ? <Text style={s.dUl}>{t('상한섭취량({v}{unit})보다 많아요. 오래 이만큼 먹는 것은 권하지 않는 양이에요.', { v: fmtNut(r.k, r.ref.ul), unit: u })}</Text> : null}
        {!r.ok ? <Text style={s.dNote}>{t('이 성분 정보가 있는 음식이 기록한 열량의 {p}%뿐이라 많고 적음을 말하기 어려워요.', { p: Math.round(r.cov * 100) })}</Text> : null}
        <FromList from={shareOf(items.map((i) => ({ n: i.n, v: (i.x?.[r.k] ?? 0) * i.q, est: !!i.xe?.includes(r.k) })))} unit={u} fmt={(v) => fmtNut(r.k, v)} amount={mode === 'day'} />
        {r.miss > 0 && r.ok ? <Text style={s.dNote}>{t('정보가 없는 음식 {n}개는 빠져 있어요.', { n: r.miss })}</Text> : null}
      </View>
    );
  };
  const nutRow = (r: NutRow) => (
    <Row key={r.k} name={NUT_META[r.k].name} unit={NUT_META[r.k].unit} v={fmtNut(r.k, r.v)} ref_={r.ref ? fmtNut(r.k, r.ref.v) : null}
      pct={r.pct} est={r.est} ok={r.ok} cap={!!r.ref && isCap(r.ref.kind)} detail={detail(r)} />
  );

  const span = mode === 'week'
    ? t(upToYesterday ? '어제까지 7일 가운데 기록한 {n}일의 하루 평균 · {kcal}kcal' : '최근 7일 가운데 기록한 {n}일의 하루 평균 · {kcal}kcal', { n: logged, kcal: eaten.toLocaleString() })
    : t('{d} · 음식 {n}개 · {kcal}kcal', { d: day === today ? t('오늘') : fmtDateKo(day), n: items.length, kcal: eaten.toLocaleString() });

  return (
    <Screen>
      <TopBar title="영양 상세" onBack={goBack} />
      <Body>
        <Segmented label={t('기간')} value={mode} onChange={setMode}
          options={[{ value: 'day', label: day === today ? '오늘' : fmtDateKo(day) }, { value: 'week', label: '7일 평균' }]} />
        {items.length ? <Text style={s.span}>{span}</Text> : null}
        {!items.length ? (
          <EmptyState text={mode === 'day' ? '이 날은 기록이 없어요. 먹은 것을 적으면 성분을 하루 기준과 견줘 보여 줘요.' : '최근 7일 기록이 없어요. 먹은 것을 적으면 하루 평균을 보여 줘요.'} cta="식단 기록하기" onCta={goBack} />
        ) : (
          <>
            {!known ? (
              <PressableScale style={s.tip} onPress={() => router.push('/profile/edit')} accessibilityRole="button">
                <Text style={s.tipTxt}>내 정보에 나이를 넣으면 성별 · 나이 기준과 견줘 보여 줘요 ›</Text>
              </PressableScale>
            ) : null}

            <SectionLabel>기본 성분</SectionLabel>
            <Card>
              {st ? (
                <>
                  <Row name="단백질" unit="g" v={String(protein)} ref_={String(st.protein)} pct={Math.round((protein / Math.max(1, st.protein)) * 100)}
                    detail={<View style={s.detail}><FromList from={shareOf(items.map((i) => ({ n: i.n, v: i.p, est: !!i.approx })))} unit="g" fmt={(v) => String(Math.round(v))} amount={mode === 'day'} /></View>} />
                  {macro.slice(0, 2).map((r) => {
                    const goal = r.k === 'c' ? st.carb : st.fat;
                    return <Row key={r.k} name={NUT_META[r.k].name} unit="g" v={fmtNut(r.k, r.v)} ref_={String(goal)} pct={Math.round((r.v / Math.max(1, goal)) * 100)} est={r.est} ok={r.ok} detail={detail(r)} />;
                  })}
                </>
              ) : null}
              {nutRow(macro[2])}
            </Card>

            <SectionLabel>넘지 않게 볼 것</SectionLabel>
            <Card>{caps.map(nutRow)}</Card>

            <SectionLabel>비타민 · 무기질</SectionLabel>
            {pro ? (
              <>
                <Card>
                  {micro.map(nutRow)}
                  {blank.length ? (
                    <Text style={s.blank}>
                      {t('비타민 · 무기질 정보가 없어 빠진 음식 {n}개 — {names}', { n: blank.length, names: blank.slice(0, 3).map((n) => tr(n)).join(', ') + (blank.length > 3 ? ' …' : '') })}
                    </Text>
                  ) : null}
                </Card>
                {mode === 'week' ? (
                  <>
                    <SectionLabel>적게 기록된 성분</SectionLabel>
                    <Card>
                      {logged < MIN_DAYS ? <Text style={s.dNote}>{t('{n}일 이상 기록하면 적게 먹은 성분과 그 성분이 많은 음식을 보여 줘요.', { n: MIN_DAYS })}</Text>
                        : !low.length ? <Text style={s.dNote}>기준의 80%보다 적게 기록된 성분이 없어요.</Text>
                        : low.map((r) => {
                          const rich = richFoods(r.k, foods, refOf(r.k, who, kcal)!);
                          return (
                            <View key={r.k} style={s.low}>
                              <Text style={s.lowName}>{t('{name} — 하루 평균이 기준의 {pct}%', { name: t(NUT_META[r.k].name), pct: r.pct! })}</Text>
                              {rich.length ? (
                                <Text style={s.lowFood}>
                                  {rich.map((f) => `${tr(f.n)} ${tr(f.label)}(${f.pct}%)`).join(' · ')}
                                </Text>
                              ) : <Text style={s.lowFood}>{r.k === 'vd' ? '햇볕을 쬐면 몸에서도 만들어져요. 음식으로는 연어 · 고등어 같은 기름진 생선 · 달걀에 있어요.' : '집밥 재료 표에는 한 번에 많이 들어 있는 음식이 없어요.'}</Text>}
                            </View>
                          );
                        })}
                      {low.length ? <Text style={s.blank}>괄호는 그만큼 먹었을 때 하루 기준에서 차지하는 몫이에요.</Text> : null}
                    </Card>
                  </>
                ) : null}
              </>
            ) : <ProLock feature="nutrition" />}

            <Text style={s.foot}>
              기준은 2025 한국인 영양소 섭취기준(보건복지부)의 성별 · 나이 값이에요. '약'이 붙은 값은 같은 종류 음식의 공식 값으로 어림한 것이 섞였어요 — 브랜드 메뉴는 비타민 · 무기질을 표시하지 않아요. 임신 · 수유 중이거나 질환이 있으면 기준이 다르니 의료 전문가와 상의하세요.
            </Text>
            <SourcesLink />
          </>
        )}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  span: { fontSize: 12.5, color: colors.muted, marginTop: 12, marginBottom: 4, lineHeight: 18 },
  tip: { backgroundColor: colors.panel2, borderRadius: 14, padding: 14, marginTop: 10 },
  tipTxt: { fontSize: 13, color: colors.ink, lineHeight: 19 },

  row: { paddingVertical: 9 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  name: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.ink },
  val: { fontSize: 12, color: colors.muted, flexShrink: 0 },
  about: { fontSize: 11, color: colors.muted },
  valNum: { fontFamily: FONT.num, fontSize: 16, color: colors.ink },
  valRef: { fontSize: 12, color: colors.muted },
  pct: { fontFamily: FONT.num, fontSize: 15, color: colors.mid, minWidth: 38, textAlign: 'right' },
  pctOff: { color: colors.muted },
  over: { color: colors.red },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.panel3, marginTop: 7, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  fillOver: { backgroundColor: colors.red },
  fillOff: { backgroundColor: colors.line2 },

  detail: { backgroundColor: colors.panel2, borderRadius: 12, padding: 12, marginTop: 10, gap: 6 },
  dRef: { fontSize: 11.5, color: colors.muted, lineHeight: 17 },
  dUl: { fontSize: 12, color: colors.red, lineHeight: 18 },
  dRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  dName: { flex: 1, fontSize: 13, color: colors.ink },
  dVal: { fontSize: 12.5, color: colors.mid, fontVariant: ['tabular-nums'] },
  dNote: { fontSize: 12, color: colors.muted, lineHeight: 18 },

  blank: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 8 },
  low: { paddingVertical: 8 },
  lowName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  lowFood: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 4 },
  foot: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 16, marginBottom: 6 },
}));
