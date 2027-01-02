import { prescription, repsText } from '../../../src/utils/prescription';
import { dayMinutes } from '../../../src/utils/todayFit';
import { View, StyleSheet } from 'react-native';
import { Text } from '../../../src/components/Text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../../src/theme';
import { Screen, TopBar, Body, SectionLabel, PrimaryBtn, EmptyState, Notice, StatFigure, useSafeBack } from '../../../src/components/ui';
import ExerciseMedia from '../../../src/components/ExerciseMedia';
import { TodayTune } from '../../../src/components/TodaySheet';
import { routineById, routineDay, routineExercises } from '../../../src/data/routines';
import { EQUIP_LABEL, LEVEL_LABEL, PART_LABEL } from '../../../src/data/exercises';
import { dayIdsNow, daySetsNow } from '../../../src/hooks/useTodayDay';
import { useAppStore, useRestPrefs } from '../../../src/stores/appStore';
import { undockSession } from '../../../src/stores/sessionDock';
import { showAlert } from '../../../src/utils/alert';
import { FONT, PressableScale, PRESS_SCALE } from '../../../src/ui';
import { t } from '../../../src/i18n';

export default function RoutineDayScreen() {
  useThemeMode();
  const { routineId, dayId } = useLocalSearchParams<{ routineId: string; dayId: string }>();
  const router = useRouter();
  const goBack = useSafeBack();
  const plan = useAppStore((s) => s.plan);
  const session = useAppStore((s) => s.session);
  const lv = (useAppStore((s) => s.profile)?.level ?? 2) as 1 | 2 | 3;
  const startSession = useAppStore((s) => s.startSession);
  // '예상 시간' — 운동 화면 휴식 타이머와 같은 휴식(내가 맞춰 둔 값)으로 센다(12/22)
  const restPrefs = useRestPrefs();

  const routine = routineById(String(routineId));
  const day = routineDay(String(routineId), String(dayId));
  const list = routineExercises(String(routineId), String(dayId));

  if (!routine || !day) {
    return (
      <Screen>
        <TopBar title="데이" onBack={goBack} />
        <EmptyState text="데이를 찾을 수 없습니다." />
      </Screen>
    );
  }

  // 현재 플랜이 이 루틴이면 해당 데이로 바로 세션을 시작할 수 있다
  const planDayIdx = plan?.routineId === routine.id
    ? plan.days.findIndex((d) => d.id === day.id)
    : -1;

  const totalSets = list.reduce((a, e) => a + prescription(e, lv).sets, 0);
  // 세트당 수행 ~40초 + 종목 휴식(내가 맞춰 둔 값) — 카드 · 홈 · 운동 탭과 같은 함수, 같은 5분 단위(12/22: 여기만 22분 · 카드는 20분이었다)
  const estMin = dayMinutes(day.exIds, lv, restPrefs);

  return (
    <Screen>
      <TopBar title={day.name} onBack={goBack} />
      <Body>
        <Text style={s.focus}>{day.focus}</Text>
        <Text style={s.desc}>{day.desc}</Text>

        <View style={s.statRow}>
          <Stat value={`${list.length}`} label="종목" />
          <Stat value={`${totalSets}`} label="총 세트" />
          <Stat value={t('{estMin}분', { estMin })} label="예상 시간" />
        </View>

        {plan && planDayIdx >= 0 ? (
          <View style={s.go}>
            <PrimaryBtn
              label="이 데이 운동 시작"
              onPress={() => {
                if (session) {
                  // 진행 중인 세션을 덮어쓰면 입력하던 세트가 전부 사라진다
                  showAlert('진행 중인 운동이 있습니다', '하던 운동을 끝낸 뒤 시작할 수 있어요.', [
                    { text: '닫기', style: 'cancel' },
                    { text: '하던 운동으로 가기', onPress: () => { undockSession(); router.replace('/tabs/home'); } },
                  ]);
                  return;
                }
                if (startSession(planDayIdx)) router.replace('/tabs/home');
              }}
            />
            {/* 아픈 곳 · 시간이 걸려 있으면 아래 목록과 다르게 시작한다 — 무엇이 걸려 있는지 버튼 밑에(없으면 안 보인다) */}
            {session ? null : <TodayTune quiet ids={dayIdsNow(planDayIdx)} own={daySetsNow(planDayIdx)} />}
          </View>
        ) : null}

        <SectionLabel>운동 종목</SectionLabel>
        {list.map((e, i) => (
          <PressableScale scaleTo={PRESS_SCALE.card}
            key={e.id}
            style={s.exCard}
            onPress={() => router.push(`/exercise/${e.id}`)}
          >
            <ExerciseMedia exId={e.id} rounded={12} style={s.exThumb} dim={0.3} prefetch />
            <View style={s.exInfo}>
              <Text style={s.exOrder}>{String(i + 1).padStart(2, '0')}</Text>
              <Text style={s.exName}>{e.n}</Text>
              <Text style={s.exMeta}>
                {PART_LABEL[e.part]} · {e.g}
              </Text>
              <View style={s.tagRow}>
                {e.eq.map((q) => (
                  <View key={q} style={s.tag}><Text style={s.tagTxt}>{EQUIP_LABEL[q]}</Text></View>
                ))}
                <View style={s.tag}><Text style={s.tagTxt}>{LEVEL_LABEL[e.lv]}</Text></View>
              </View>
            </View>
            <View style={s.exSets}>
              <Text style={s.exSetsNum}>{prescription(e, lv).sets}</Text>
              <Text style={s.exSetsSub}>세트</Text>
              <Text style={s.exRep}>{repsText(e.r)}</Text>
            </View>
          </PressableScale>
        ))}

        <Notice>일반적인 운동 가이드입니다. 통증이나 질환이 있다면 전문가와 상담하세요.</Notice>
      </Body>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  useThemeMode();
  return (
    <View style={s.stat}>
      <StatFigure value={value} />
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  focus: { fontSize: 14, color: colors.ink, fontWeight: '600', marginTop: 4 },
  desc: { fontSize: 13, color: colors.muted, lineHeight: 21, marginTop: 8 },
  statRow: { flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 14 },
  stat: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.tileLine,
  },
  statLabel: { fontSize: 10, color: colors.muted, marginTop: 4 },

  go: { gap: 8, marginBottom: 14 },
  exCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 16, padding: 12,
    borderWidth: 1, borderColor: colors.line, marginBottom: 10,
  },
  exThumb: { width: 64, height: 64 },
  exInfo: { flex: 1 },
  exOrder: { fontSize: 10, fontWeight: '800', color: colors.muted, letterSpacing: 1 },
  exName: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 2 },
  exMeta: { fontSize: 11, color: colors.muted, marginTop: 2 },
  tagRow: { flexDirection: 'row', gap: 4, marginTop: 6, flexWrap: 'wrap' },
  tag: { backgroundColor: colors.panel3, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  tagTxt: { fontSize: 10, color: colors.muted, fontWeight: '600' },
  exSets: { alignItems: 'center', minWidth: 44 },
  exSetsNum: { fontFamily: FONT.num, fontSize: 24, lineHeight: 26, color: colors.ink },
  exSetsSub: { fontSize: 11, color: colors.muted },
  exRep: { fontSize: 11, color: colors.mid, marginTop: 2 },
}));
