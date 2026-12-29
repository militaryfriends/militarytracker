/**
 * O7 결과 — "계산이 끝났어요" · 지금 내 몸(대표 피드백 10/31 1절 12단계).
 * 지금 몸 하나를 크게(손으로 돌리는 3D) 보여 주고, 숫자 4칸 + 추천 프로젝트 한 줄 → 목표 몸 4가지(/project).
 * 목표 몸 비교는 다음 화면 카드 4장이 맡는다(여기서 목표 몸을 하나로 못 박지 않는다).
 */
import { SourcesLink } from '../../src/components/SourcesLink';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, TYPE } from '../../src/ui';
import { Slider } from '../../src/ui/Slider';
import { shapeAt } from '../../src/components/body/avatar3d/morph';
import { SHAPE_GROUPS, SHAPE_STEP, fullShape, shapeName } from '../../src/components/body/shapeAxes';
import type { BodyShape } from '../../src/types';
import { useAppStore } from '../../src/stores/appStore';
import { cutOnlyReady } from '../../src/services/aiService';
import { useOnboardDraft } from '../../src/stores/onboardDraft';
import { AvatarView } from '../../src/components/body/AvatarView';
import { has3D } from '../../src/components/body/avatar3d/Avatar3D';
import { AccuracyMeter } from '../../src/components/onboard/StepBody';
import { kg, muscleAmountOf, pct0 } from '../../src/components/body/format';
import { EmptyState, useSafeBack } from '../../src/components/ui';
import { analyzeBody } from '../../src/utils/bodyAnalysis';
import { useScreenSize } from '../../src/ui/screenSize';
import { t } from '../../src/i18n';
import { useAuthStore } from '../../src/stores/authStore';
import { resultFallback } from '../../src/utils/firstRunBack';

export default function CompareScreen() {
  useThemeMode();
  const router = useRouter();
  // 빠르게 두 번 누르면 같은 화면이 두 번 쌓였다 — 1.5초 안의 두 번째는 무시(온7, 온보딩 '내 몸 계산하기'와 같은 방식)
  const pushedAt = useRef(0);
  const insets = useSafeAreaInsets();
  // 답한 질문으로 돌아가는 길 — 밀어서 뒤로가 꺼져 있어 아이폰에서는 못 돌아갔다(12/28)
  const goBack = useSafeBack(resultFallback('compare', useAuthStore((st) => !!st.user?.onboardingDone)));
  const { redo } = useLocalSearchParams<{ redo?: string }>();
  const { width, height } = useScreenSize();
  const a = useAppStore((st) => st.analysis);
  // 다음 화면(목표 몸 4가지)의 기간 고르기가 늦게 튀어나오지 않게 여기서 미리 묻는다
  useEffect(() => { void cutOnlyReady(); }, []);
  // 현재 체형에서 '줄자가 없어요'를 골랐으면 내 몸 맞추기를 여기서 바로 펼친다(12/15). 고른 값은 초안 프로필에 —
  // 프로젝트를 시작하거나 거절할 때 profileFromAnalysis 가 bodyShape 를 그대로 저장한다. 그림 전용, 숫자는 그대로.
  const draftWay = useOnboardDraft((st) => (st.seeded ? st.bodyWay : null));
  const draftShape = useOnboardDraft((st) => st.profile.bodyShape);
  const [fitOpen, setFitOpen] = useState(draftWay === 'none');
  const [sh, setSh] = useState<BodyShape>(draftShape ?? {});
  const [sliding, setSliding] = useState(false);
  const setAxis = (k: keyof BodyShape, v: number) => {
    setSh((prev) => {
      const next = { ...prev, [k]: v };
      const d = useOnboardDraft.getState();
      d.patch({ profile: { ...d.profile, bodyShape: fullShape(next) } });
      return next;
    });
  };
  // 카드 4장은 저장된 입력으로 다시 계산(엔진 결정론적) — 옛 분석 문서에도 같은 추천이 나온다
  const rec = useMemo(() => {
    if (!a) return null;
    const cards = analyzeBody(a.input).projects;
    return cards.find((c) => c.recommended) ?? cards[0];
  }, [a]);

  if (!a || !rec) {
    return (
      <SafeAreaView style={s.root}>
        <EmptyState text="계산 결과가 없어요." cta="내 몸 계산하기" onCta={() => router.replace('/project/new')} />
      </SafeAreaView>
    );
  }

  const sex = a.input.sex;
  // 화면 높이의 절반 정도 — 작은 폰에서도 숫자 칸과 버튼이 한 화면에 들어오게
  const avW = Math.round(Math.min(280, Math.min(width, 480) * 0.66, (height - 420) / 1.5));
  const fromInbody = a.comp.src === 'inbody';
  const leanKg = a.input.weightKg * (1 - a.comp.bfPct / 100);

  // 허리둘레를 넣으러 O3 로 — 입력 흐름이 스택에 있으면 그리로 돌아가고, 없으면 새로 연다
  const addWaist = () => {
    useOnboardDraft.getState().patch({ resume: 'body', bodyWay: 'waist' });
    if (useOnboardDraft.getState().seeded && router.canGoBack()) router.back();
    else router.replace(!redo ? '/onboard' : useOnboardDraft.getState().restart ? '/project/new?restart=1' : '/project/new');
  };

  const stats: [string, string][] = [
    ['체중', `${kg(a.input.weightKg)}kg`],
    [fromInbody ? '체지방률 (인바디)' : '체지방률 (추정)', `${pct0(a.comp.bfPct)}%`],
    ['제지방량', `${kg(leanKg)}kg`],
    ['근육량', muscleAmountOf(a.cell)],
  ];

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView contentContainerStyle={s.inner} showsVerticalScrollIndicator={false}>
        <PressableScale onPress={goBack} hitSlop={12} style={s.back} accessibilityRole="button" accessibilityLabel={t('뒤로')}>
          <Text style={s.backTxt}>←</Text>
        </PressableScale>
        <Text style={s.title} accessibilityRole="header">계산이 끝났어요</Text>
        <Text style={s.sub}>지금 내 몸이에요</Text>

        <Animated.View entering={FadeInDown.duration(320)} style={s.hero}>
          <AvatarView sex={sex} cell={a.cell} coord={a.coord} own bfPct={a.comp.bfPct} width={Math.max(150, avW)} badge="지금" live intro
            shape={draftWay ? shapeAt(sex, sh, a.coord, a.comp.bfPct) ?? undefined : undefined} morphMs={sliding ? 60 : 260}
            label={t('지금 내 몸, {kg}kg, 체지방 {pct0}%', { kg: kg(a.input.weightKg), pct0: pct0(a.comp.bfPct) })} />
          {has3D(sex) ? <Text style={s.spin}>좌우로 밀어 돌려 보세요</Text> : null}
        </Animated.View>

        {draftWay && has3D(sex) ? (
          <View style={s.fit}>
            <PressableScale onPress={() => setFitOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: fitOpen }}>
              <Text style={s.fitTitle}>{fitOpen ? '내 몸 맞추기' : '내 몸과 다른가요? 맞추기 ›'}</Text>
            </PressableScale>
            {fitOpen ? (
              <>
                <Text style={s.fitLead}>거울 속 내 몸과 비슷해질 때까지 막대를 끌어 보세요. 그림만 바뀌고 숫자는 그대로예요.</Text>
                {SHAPE_GROUPS.map((g) => {
                  const v = sh[g.key] ?? 0;
                  return (
                    <View key={g.key} style={s.fitGroup}>
                      <View style={s.fitHead}>
                        <Text style={s.fitName}>{g.title}</Text>
                        <Text style={s.fitNow} numberOfLines={1}>{shapeName(g, v)}</Text>
                      </View>
                      <Slider value={v} min={g.options[0].v} max={g.options[g.options.length - 1].v} step={SHAPE_STEP} marks={g.options}
                        label={g.title} valueText={shapeName(g, v)}
                        onSlideStart={() => setSliding(true)} onSlideEnd={() => setSliding(false)}
                        onChange={(nv) => setAxis(g.key, nv)} />
                    </View>
                  );
                })}
              </>
            ) : null}
          </View>
        ) : null}

        <Animated.View entering={FadeInDown.delay(120).duration(320)} style={s.grid}>
          {stats.map(([k, v]) => (
            <View key={k} style={s.cell}>
              <Text style={s.cellK}>{k}</Text>
              <Text style={s.cellV}>{v}</Text>
            </View>
          ))}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(220).duration(320)} style={s.rec}>
          <Text style={s.recLabel}>추천 프로젝트</Text>
          <Text style={s.recName}>{t('{name} · {months}개월', { name: rec.name, months: rec.months })}</Text>
          <Text style={s.recHow}>{rec.how}</Text>
          <Text style={s.recSub}>다음 화면에서 목표 몸 4가지를 비교하고 고를 수 있어요.</Text>
        </Animated.View>

        <View style={s.accRow}>
          <AccuracyMeter accuracy={a.comp.accuracy} compact carried={!!a.input.from && a.comp.src === 'weight'} />
          {a.comp.accuracy === 'basic' ? (
            <PressableScale onPress={addWaist} hitSlop={8} accessibilityRole="button">
              <Text style={s.link}>{draftWay === 'none' || a.input.from ? '줄자가 생기면 허리를 넣어 숫자를 더 정확하게 ›' : '허리둘레가 없어서 오차가 커요. 허리를 넣으면 더 정확해져요 ›'}</Text>
            </PressableScale>
          ) : null}
        </View>
        <SourcesLink style={{ alignSelf: 'center', marginTop: 10 }} />
      </ScrollView>

      <View style={[s.foot, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <PressableScale style={s.cta} onPress={() => { if (Date.now() - pushedAt.current < 1500) return; pushedAt.current = Date.now(); router.push(redo ? '/project?redo=1' : '/project'); }} accessibilityLabel={t('목표 몸 4가지 보기')}>
          <Text style={s.ctaTxt}>목표 몸 4가지 보기</Text>
        </PressableScale>
      </View>
    </SafeAreaView>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
  back: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  backTxt: { fontSize: 20, color: colors.ink, fontWeight: '600' },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  sub: { fontSize: 14, color: colors.muted, marginTop: 6 },
  hero: { alignItems: 'center', marginTop: 18 },
  spin: { fontSize: 11.5, color: colors.muted, textAlign: 'center', marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 },
  fit: { marginTop: 16, backgroundColor: colors.panel, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line },
  fitTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  fitLead: { fontSize: 12.5, color: colors.mid, lineHeight: 19, marginTop: 6 },
  fitGroup: { marginTop: 14 },
  fitHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  fitName: { fontSize: 13.5, fontWeight: '800', color: colors.ink },
  fitNow: { fontSize: 12.5, fontWeight: '700', color: colors.mid, flexShrink: 1, marginLeft: 12 },
  cell: {
    flexBasis: '48%', flexGrow: 1, backgroundColor: colors.panel, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.line,
  },
  cellK: { fontSize: 11.5, color: colors.muted, fontWeight: '700' },
  cellV: { fontSize: 18, color: colors.ink, fontWeight: '800', marginTop: 4 },
  rec: { marginTop: 14, backgroundColor: colors.panel, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line },
  recLabel: { ...TYPE.label, color: colors.muted },
  recName: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 6 },
  recHow: { fontSize: 13, color: colors.mid, marginTop: 6, lineHeight: 19 },
  recSub: { fontSize: 12, color: colors.muted, marginTop: 8, lineHeight: 17 },
  accRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 16, flexWrap: 'wrap' },
  link: { fontSize: 12.5, color: colors.mid, fontWeight: '700', textDecorationLine: 'underline' },
  foot: { paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
  cta: { backgroundColor: colors.red, borderRadius: 26, paddingVertical: 16, alignItems: 'center' },
  ctaTxt: { color: colors.onRed, fontSize: 15.5, fontWeight: '800' },
}));
