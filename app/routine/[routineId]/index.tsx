import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from '../../../src/components/Text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../../src/theme';
import { showAlert } from '../../../src/utils/alert';
import { saySorry } from '../../../src/utils/sorry';
import { Screen, TopBar, Body, SectionLabel, PrimaryBtn, EmptyState, StatFigure, useSafeBack } from '../../../src/components/ui';
import ExerciseMedia from '../../../src/components/ExerciseMedia';
import { LEVEL_LABEL, addonSource, isFocus, routineById, routineExCount } from '../../../src/data/routines';
import { carryAddons } from '../../../src/utils/planAddons';
import { addonSkip } from '../../../src/utils/addonFilter';
import { careDay, dayMinutes, todayOf } from '../../../src/utils/todayFit';
import { fitRoutine } from '../../../src/utils/noGear';
import { FocusActions } from '../../../src/components/FocusActions';
import { Segmented } from '../../../src/ui';
import { PART_LABEL } from '../../../src/data/exercises';
import { exByIds } from '../../../src/data/exercises';
import { planFromRoutine } from '../../../src/utils/planner';
import { replacePlan } from '../../../src/services/sync';
import { planKnown, readPlanAgain } from '../../../src/services/planKnown';
import { useAppStore, useRestPrefs } from '../../../src/stores/appStore';
import { useAuthStore } from '../../../src/stores/authStore';
import { PressableScale, PRESS_SCALE } from '../../../src/ui';
import { t, tr } from '../../../src/i18n';

export default function RoutineDetailScreen() {
  useThemeMode();
  const { routineId, onboard } = useLocalSearchParams<{ routineId: string; onboard?: string }>();
  const router = useRouter();
  const goBack = useSafeBack();
  const user = useAuthStore((st) => st.user);
  const plan = useAppStore((st) => st.plan);
  // '약 n분'에 쓰는 레벨 — 화면에 그리는 값이라 구독한다(스토어를 통째로 받던 때는 우연히 최신이었다, 12/21 독립 검수)
  const level = useAppStore((st) => st.profile?.level ?? 2);
  // '약 N분' — 운동 화면 휴식 타이머와 같은 휴식(내가 맞춰 둔 값)으로 센다(12/22)
  const restPrefs = useRestPrefs();
  const [applying, setApplying] = useState(false);
  const [dayPick, setDayPick] = useState(0);

  const routine = routineById(String(routineId));
  const isOnboard = onboard === '1';
  const isCurrent = plan?.routineId === routine?.id;

  if (!routine) {
    return (
      <Screen>
        <TopBar title="루틴" onBack={goBack} />
        <EmptyState text="루틴을 찾을 수 없습니다." />
      </Screen>
    );
  }

  /** 분할 루틴은 플랜 전체를 바꾼다 — 한 번 묻는다 */
  function confirmApply() {
    if (!routine) return;
    // 화면이 그려질 때가 아니라 지금 플랜 — 다시 읽기로 방금 받은 플랜이 있으면 묻는다
    const cur = useAppStore.getState().plan;
    if (!cur) { void apply(); return; }
    const hasAddons = cur.days.some((d) => (d.addons ?? []).length > 0);
    showAlert('플랜을 바꿀까요?', t('지금 플랜이 {name}(주 {daysPerWeek}일)으로 바뀌어요.{v}', { name: routine.name, daysPerWeek: routine.daysPerWeek, v: hasAddons ? ' 붙여 둔 부위 집중 묶음은 새 플랜의 맞는 요일로 옮겨 드려요.' : '' }), [
      { text: '취소', style: 'cancel' },
      { text: '바꾸기', onPress: () => { void apply(); } },
    ]);
  }

  async function apply() {
    if (!user || !routine) return;
    setApplying(true);
    try {
      const made = planFromRoutine(routine.id);
      if (!made) throw new Error('invalid');
      // 기구를 골라 둔 사람에게는 못 하는 종목을 바꿔서 넣는다(1/2 회원 의견 "추천 루틴에 못 하는 것이 많다")
      const { care, profile: me } = useAppStore.getState();
      const mine = fitRoutine(made, me, routine.place, todayOf(care, careDay()).pain);
      const fresh = mine.plan;
      let cur = useAppStore.getState().plan;
      // 12/21 통합 검수 2 S2-3 — 서버 플랜을 아직 못 읽었으면(읽기 실패 · 확인 전) 기존 플랜이 있는지 모른다.
      // 그 상태로 저장하면 읽지 못했을 뿐인 서버 플랜을 묻지도 않고 덮는다 — 먼저 다시 읽어 보고, 그래도 모르면 저장하지 않는다.
      if (!cur && !planKnown()) {
        // 오프라인이면 다시 읽기가 끝나지 않을 수 있다 — 10초까지만 기다린다(12/21 7회차 A · 운3). 못 읽으면 아래에서 '불러오지 못했어요'
        await readPlanAgain(user.uid);
        cur = useAppStore.getState().plan;
        if (cur) {
          // 서버에 플랜이 있었다 — 바꿀지 묻는다
          setApplying(false);
          confirmApply();
          return;
        }
        if (!planKnown()) {
          showAlert('플랜을 불러오지 못했어요', '지금 플랜을 확인하지 못해 바꾸지 않았어요. 연결을 확인하고 다시 해 주세요.');
          return;
        }
      }
      // 붙여 둔 부위 집중 묶음은 새 플랜으로 옮긴다
      const { plan: next, moved } = carryAddons(cur, fresh, addonSource, addonSkip(useAppStore.getState().profile));
      // 12/21 화면 먼저 · 서버는 뒤에서 — 오프라인이어도 기기에 남고 연결되면 올라간다.
      // 7회차: 저장(최대 8초)을 기다리지 않는다 · 기기에 플랜이 없던 계정도 같은 길(예전엔 오프라인이면 8초 뒤 '적용에 실패'만 떴다)
      void replacePlan(user.uid, next).then((r) => {
        if (r === 'rejected') saySorry('plan');
      }).catch(() => {});
      const fitted = [mine.swapped ? t('내 기구에 맞게 {n}개를 다른 종목으로 바꿨어요.', { n: mine.swapped }) : '', mine.dropped ? t('대신할 것이 없는 {n}개는 뺐어요.', { n: mine.dropped }) : ''].filter(Boolean).join(' ');
      showAlert('적용 완료', (fitted ? `${fitted}\n\n` : '') + t('{name} 루틴이 내 플랜으로 설정되었습니다.{v}', { name: routine.name, v: moved.length ? t(' 붙여 둔 {join}도 옮겼어요.', { join: moved.join(' · ') }) : '' }));
    } catch {
      saySorry('planApply');
    } finally {
      setApplying(false);
    }
  }

  if (isFocus(routine)) {
    const day = routine.days[Math.min(dayPick, routine.days.length - 1)];
    const list = exByIds(day.exIds);
    return (
      <Screen>
        <TopBar title={routine.name} onBack={() => router.back()} />
        <Body>
          <Text style={s.kicker}>{t('부위 집중 · {group}', { group: routine.group })}</Text>
          <Text style={s.subtitle}>{t('{length}동작 · 약 {sessionMinutes}분 · {LEVEL_LABEL} · 주 1~2회', { length: list.length, sessionMinutes: dayMinutes(day.exIds, level as 1 | 2 | 3, restPrefs), LEVEL_LABEL: LEVEL_LABEL[routine.level] })}</Text>
          <Text style={s.desc}>{routine.desc}</Text>
          {routine.days.length > 1 ? (
            <View style={{ marginTop: 14 }}>
              <Segmented<string> label="세션" options={routine.days.map((d, i) => ({ value: String(i), label: d.name }))}
                value={String(dayPick)} onChange={(v) => setDayPick(Number(v))} />
            </View>
          ) : null}
          <SectionLabel>{t('{length}동작', { length: list.length })}</SectionLabel>
          {list.map((e, i) => (
            <PressableScale key={e.id} scaleTo={PRESS_SCALE.card} style={s.exRow} onPress={() => router.push(`/exercise/${e.id}`)}
              accessibilityRole="button" accessibilityLabel={t('{v}번째, {n}', { v: i + 1, n: tr(e.n) })}>
              <Text style={s.exNum}>{i + 1}</Text>
              <ExerciseMedia exId={e.id} rounded={10} style={s.exThumb} dim={0.3} prefetch />
              <View style={{ flex: 1 }}>
                <Text style={s.exName}>{e.n}</Text>
                <Text style={s.exMeta}>{e.g.startsWith(PART_LABEL[e.part]) ? e.g : `${PART_LABEL[e.part]} · ${e.g}`}</Text>
              </View>
              <Text style={s.chev}>›</Text>
            </PressableScale>
          ))}
          {user ? <FocusActions routine={routine} day={day} /> : <GuestJoin />}
        </Body>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        title={routine.name}
        onBack={isOnboard ? undefined : () => router.back()}
      />
      <Body>
        <Text style={s.subtitle}>{routine.subtitle}</Text>
        <Text style={s.desc}>{routine.desc}</Text>

        <View style={s.statRow}>
          <Stat value={t('주 {daysPerWeek}일', { daysPerWeek: routine.daysPerWeek })} label="빈도" />
          <Stat value={t('{length}개', { length: routine.days.length })} label="데이" />
          <Stat value={t('{routineExCount}종목', { routineExCount: routineExCount(routine) })} label="총 종목" />
        </View>

        <SectionLabel>데이 구성</SectionLabel>
        {routine.days.map((d, i) => {
          const list = exByIds(d.exIds);
          return (
            <PressableScale haptic="select" scaleTo={PRESS_SCALE.card}
              key={d.id}
              style={s.dayCard}
              onPress={() => router.push(`/routine/${routine.id}/${d.id}`)}
            >
              <View style={s.dayHead}>
                <View style={s.dayNumBox}><Text style={s.dayNum}>{i + 1}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.dayName}>{d.name}</Text>
                  <Text style={s.dayFocus}>{t('{focus} · {length}종목', { focus: d.focus, length: list.length })}</Text>
                </View>
                <Text style={s.chev}>›</Text>
              </View>

              <View style={s.thumbRow}>
                {list.slice(0, 4).map((e) => (
                  <ExerciseMedia key={e.id} exId={e.id} rounded={10} style={s.thumb} dim={0.3} prefetch />
                ))}
                {list.length > 4 && (
                  <View style={[s.thumb, s.more]}>
                    <Text style={s.moreTxt}>+{list.length - 4}</Text>
                  </View>
                )}
              </View>
            </PressableScale>
          );
        })}

        {!user ? (
          <GuestJoin />
        ) : isOnboard ? (
          <PrimaryBtn label="이 루틴으로 시작하기" onPress={() => router.replace('/tabs/home')} style={{ marginTop: 8 }} />
        ) : (
          <PrimaryBtn
            label={isCurrent ? '현재 사용 중인 루틴' : '내 플랜으로 바꾸기'}
            onPress={confirmApply}
            loading={applying}
            disabled={isCurrent}
            style={{ marginTop: 8 }}
          />
        )}
      </Body>
    </Screen>
  );
}

/** 가입 없이 둘러보는 중 — 루틴을 내 플랜으로 쓰려면 계정이 필요하다(Apple 5.1.1(v): 둘러보기는 자유, 저장은 가입 뒤) */
function GuestJoin() {
  const router = useRouter();
  return (
    <View style={{ marginTop: 8 }}>
      <PrimaryBtn label="가입하고 이 루틴으로 시작" onPress={() => router.push('/auth/signup')} />
      <Text style={{ fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8 }}>내 플랜에 넣고 기록을 저장하려면 계정이 필요해요.</Text>
    </View>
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
  subtitle: { fontSize: 13, color: colors.mid, marginTop: 4 },
  kicker: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 4 },
  exRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.panel, borderRadius: 14,
    padding: 10, borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  exNum: { width: 18, textAlign: 'center', fontSize: 13, fontWeight: '800', color: colors.muted },
  exThumb: { width: 52, height: 52 },
  exName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  exMeta: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
  desc: { fontSize: 13, color: colors.muted, lineHeight: 21, marginTop: 8 },
  statRow: { flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 4 },
  stat: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.tileLine,
  },
  statLabel: { fontSize: 10, color: colors.muted, marginTop: 4 },

  dayCard: {
    backgroundColor: colors.panel, borderRadius: 18, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 10,
  },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayNumBox: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: colors.panel3,
    alignItems: 'center', justifyContent: 'center',
  },
  dayNum: { fontSize: 14, fontWeight: '800', color: colors.mid },
  dayName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  dayFocus: { fontSize: 11.5, color: colors.muted, marginTop: 3 },
  chev: { fontSize: 22, color: colors.muted },
  thumbRow: { flexDirection: 'row', gap: 6, marginTop: 14 },
  thumb: { flex: 1, aspectRatio: 1 },
  more: {
    backgroundColor: colors.panel3, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  moreTxt: { fontSize: 12, fontWeight: '700', color: colors.muted },
}));
