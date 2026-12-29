/**
 * 이 몸 유지하기(12/29 대표 승인) : 목표 몸에 닿은 뒤 '다음 몸' 말고 고를 수 있는 다른 하나.
 * 숫자는 utils/keepPlan.ts(엔진의 유지 단계). 고르면 이 기기에서 '다음 몸'을 권하던 자리만 바뀐다. 서버와 요금은 그대로다.
 */
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SourcesLink } from '../../src/components/SourcesLink';
import { Text } from '../../src/components/Text';
import { Body, EmptyState, PrimaryBtn, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { AvatarView } from '../../src/components/body/AvatarView';
import { coordOf } from '../../src/components/body/avatar3d/morph';
import { kg } from '../../src/components/body/format';
import { NEXT_BODY_ROUTE } from '../../src/components/body/NextBody';
import { projectNow } from '../../src/components/body/progress';
import { arrivedTag } from '../../src/services/onceNote';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { setKeepBody, useKeepBody } from '../../src/stores/keepBody';
import { colors, themed, useThemeMode } from '../../src/theme';
import { FONT, PressableScale } from '../../src/ui';
import { calcBodyStats } from '../../src/utils/body';
import { keepPlan, KEEP_DAYS } from '../../src/utils/keepPlan';
import { t } from '../../src/i18n';

export default function KeepScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/tabs/my');
  const uid = useAuthStore((s) => s.user?.uid);
  const { project, checkins, weights, profile } = useAppStore();
  const tag = project ? arrivedTag(project) : null;
  const on = useKeepBody(tag);
  if (!project || !uid || !tag) {
    return (
      <Screen>
        <TopBar title="이 몸 유지하기" onBack={back} />
        <EmptyState text="먼저 지금 몸을 계산해 주세요." cta="내 몸 계산하기" onCta={() => router.replace('/project/new')} />
      </Screen>
    );
  }
  const now = projectNow(project, checkins, weights);
  const w = now.nowComp.fmKg + now.nowComp.ffmKg;
  const st = calcBodyStats(profile, weights, project);
  const plan = keepPlan(project, { weightKg: w, nffmi: now.nowComp.nffmi }, st);
  const n = (x: number) => x.toLocaleString();
  return (
    <Screen>
      <TopBar title="이 몸 유지하기" onBack={back} />
      <Body>
        <View style={s.top}>
          <AvatarView sex={project.input.sex} cell={now.nowCell} coord={coordOf(project.input.sex, now.nowComp.bfPct, now.nowComp.nffmi)} own bfPct={now.nowComp.bfPct} width={132} label={t('지금 내 몸')} />
          <Text noTr style={s.kg}>{kg(w)}kg</Text>
          <Text style={s.lead}>{on ? '지금 몸을 지키는 중이에요' : '더 바꾸지 않고 지금 몸을 지키는 계획이에요'}</Text>
        </View>
        <View style={s.card}>
          <Line k="하루에" v={`${n(plan.kcal)}kcal`} sub={plan.same ? t('주 {n}번 운동 기준 · 식단 탭과 같은 숫자예요', { n: plan.days })
            : t('주 {n}번 운동 기준 · 식단 탭은 아직 계획대로 {k}kcal이에요', { n: plan.days, k: n(st?.kcal ?? plan.kcal) })} />
          <Line k="단백질" v={`${plan.proteinG}g`} sub={t('근육을 지키려면 이만큼은 그대로 드세요')} />
          <Line k="운동" v={plan.ease ? t('주 2~{n}번', { n: KEEP_DAYS }) : t('주 {n}번', { n: plan.days })} sub={!plan.ease ? t('지금 하시는 만큼 그대로 이어 가세요') : plan.less ? t('늘릴 때보다 적게 해도 돼요. {n}번으로 줄이면 하루 {k}kcal쯤 드시면 돼요', { n: KEEP_DAYS, k: n(plan.less) }) : t('늘릴 때보다 적게 해도 돼요')} />
          <Line k="체중" v={t('주 1번')} sub={t('일주일에 한 번만 재서 적어 두세요')} last />
        </View>
        {on ? (
          <PrimaryBtn label="체중 기록하기" onPress={() => router.push('/tabs/my?weigh=1')} style={{ marginTop: 18 }} />
        ) : now.reached ? (
          <PrimaryBtn label="이 몸 유지하기" onPress={() => { setKeepBody(uid, tag); router.dismissTo('/tabs/home'); }} style={{ marginTop: 18 }} />
        ) : null}
        {now.reached || now.ended ? (
          <PressableScale style={s.other} onPress={() => { if (on) setKeepBody(uid, null); router.push(NEXT_BODY_ROUTE); }} accessibilityRole="button">
            <Text style={s.otherTxt}>다음 몸 고르기</Text>
          </PressableScale>
        ) : null}
        <SourcesLink />
      </Body>
    </Screen>
  );
}

function Line({ k, v, sub, last }: { k: string; v: string; sub: string; last?: boolean }) {
  return (
    <View style={[s.line, last && s.lineLast]}>
      <View style={s.head}><Text style={s.k}>{k}</Text><Text noTr style={s.v}>{v}</Text></View>
      <Text noTr style={s.sub}>{sub}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  top: { alignItems: 'center', marginTop: 4, marginBottom: 18 },
  kg: { fontFamily: FONT.num, fontSize: 34, lineHeight: 40, color: colors.ink, marginTop: 8 },
  lead: { fontSize: 15, lineHeight: 22, color: colors.mid, textAlign: 'center', marginTop: 4 },
  card: { backgroundColor: colors.panel, borderRadius: 20, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 18 },
  line: { paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: colors.line },
  lineLast: { borderBottomWidth: 0 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  k: { fontSize: 14, fontWeight: '700', color: colors.mid },
  v: { fontSize: 19, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  sub: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 4 },
  other: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  otherTxt: { fontSize: 14.5, fontWeight: '700', color: colors.ink, textDecorationLine: 'underline' },
}));
