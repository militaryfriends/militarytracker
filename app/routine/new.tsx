/**
 * 루틴 직접 만들기(2027-01-01, 회원 의견) : 날 수를 고르고 날마다 할 종목을 넣는다. 누구나 쓴다.
 * 쓰던 것은 기기에 남는다(services/ownDraft.ts). 다 채우면 부위별 세트가 어떤지 한 줄로 알려 준다(utils/planCheck.ts).
 * 순서 바꾸기는 여기 없다. 저장한 뒤 운동 탭의 '편집'에서 한다.
 */
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { Body, Card, EmptyState, GhostBtn, PrimaryBtn, Screen, SectionLabel, TopBar, useSafeBack } from '../../src/components/ui';
import ExerciseMedia from '../../src/components/ExerciseMedia';
import { ExercisePicker } from '../../src/components/SessionPlayer';
import { SetStepper } from '../../src/components/SetStepper';
import { FONT, PressableScale, haptic } from '../../src/ui';
import { colors, themed, useThemeMode } from '../../src/theme';
import { exById } from '../../src/data/exercises';
import { useAppStore, useRestPrefs } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { useAppLocked } from '../../src/stores/lockStore';
import { usePopup } from '../../src/stores/popupStore';
import { loadOwnDraft, saveOwnDraft } from '../../src/services/ownDraft';
import { planKnown, readPlanAgain } from '../../src/services/planKnown';
import { replacePlan } from '../../src/services/sync';
import { showAlert } from '../../src/utils/alert';
import { saySorry } from '../../src/utils/sorry';
import { MAX_DAY_EX } from '../../src/utils/planAddons';
import { addEx, autoName, dropEx, emptyDays, emptyDraft, hasAny, MAX_DAYS, ownPlan, setCount, setName, setSets, type OwnDraft } from '../../src/utils/ownRoutine';
import { routineFrom } from '../../src/utils/routineFrom';
import { checkPlan, checkWords, reachOf } from '../../src/utils/planCheck';
import { fitCtx } from '../../src/utils/todayFit';
import { prescription, repsText, sessionMinutes } from '../../src/utils/prescription';
import { t, tr } from '../../src/i18n';

export default function NewRoutineScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/tabs/plan');
  const insets = useSafeAreaInsets();
  const uid = useAuthStore((x) => x.user?.uid);
  const profile = useAppStore((x) => x.profile);
  const prefs = useRestPrefs();
  const lv = (profile?.level ?? 2) as 1 | 2 | 3;
  const [d, setD] = useState<OwnDraft | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useAppLocked();
  usePopup(adding !== null && !locked);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    void loadOwnDraft(uid).then((x) => { if (live) setD(x ?? emptyDraft(useAppStore.getState().profile?.days ?? 3)); });
    return () => { live = false; };
  }, [uid]);

  const change = (fn: (x: OwnDraft) => OwnDraft) => setD((x) => {
    if (!x) return x;
    const next = fn(x);
    if (uid) void saveOwnDraft(uid, next);
    return next;
  });

  // 다른 앱에서 가져왔거나 직접 적은 운동이 있으면 그것으로 채울 수 있다(우리 루틴으로 한 기록은 이미 그 루틴이 있다)
  const logs = useAppStore((x) => x.logs);
  const done = useMemo(() => (logs.some((l) => l.src) ? routineFrom(logs.filter((l) => l.src)) : null), [logs]);
  const plan = useMemo(() => (d ? ownPlan(d) : null), [d]);
  const reach = useMemo(() => reachOf(fitCtx(profile)), [profile]);
  const words = useMemo(() => (plan ? checkWords(checkPlan(plan, lv, prefs, reach)) : null), [plan, lv, prefs, reach]);

  if (!uid) {
    return (
      <Screen>
        <TopBar title="루틴 직접 만들기" onBack={back} />
        <Body><EmptyState text="가입하면 내 루틴을 직접 만들 수 있어요." cta="가입하기" onCta={() => router.push('/auth/signup')} /></Body>
      </Screen>
    );
  }
  if (!d) return <Screen><TopBar title="루틴 직접 만들기" onBack={back} /></Screen>;

  const left = emptyDays(d);

  async function use() {
    if (!uid || !plan) return;
    if (useAppStore.getState().session) { showAlert('진행 중인 운동이 있습니다', '운동을 마치거나 종료한 뒤 플랜을 바꿔주세요.'); return; }
    // 서버 플랜을 아직 못 읽었으면 있는지 모르는 플랜을 덮지 않는다(app/routine/[routineId] 와 같은 규칙)
    if (!useAppStore.getState().plan && !planKnown()) {
      setBusy(true);
      await readPlanAgain(uid);
      setBusy(false);
      if (!useAppStore.getState().plan && !planKnown()) {
        showAlert('플랜을 불러오지 못했어요', '지금 플랜을 확인하지 못해 바꾸지 않았어요. 연결을 확인하고 다시 해 주세요.');
        return;
      }
    }
    if (!useAppStore.getState().plan) { apply(); return; }
    showAlert('플랜을 바꿀까요?', t('지금 플랜이 직접 만든 루틴(주 {n}일)으로 바뀌어요. 지금 플랜은 되돌릴 수 없어요.', { n: plan.days.length }), [
      { text: '취소', style: 'cancel' },
      { text: '바꾸기', onPress: apply },
    ]);
  }
  function apply() {
    if (!uid || !plan) return;
    void replacePlan(uid, plan).then((r) => { if (r === 'rejected') saySorry('plan'); }).catch(() => {});
    useAppStore.getState().pickDay(null);
    void saveOwnDraft(uid, null);
    haptic.success();
    router.dismissTo('/tabs/plan');
  }

  const day = adding !== null ? d.days[adding] : null;
  const shownName = (i: number) => d.days[i].name.trim() || autoName(d.days[i], i);

  return (
    <Screen>
      <TopBar title="루틴 직접 만들기" onBack={back}
        right={hasAny(d) ? (
          <PressableScale hitSlop={10} accessibilityRole="button" onPress={() => showAlert('비울까요?', '넣어 둔 종목이 모두 지워져요.', [
            { text: '취소', style: 'cancel' },
            { text: '비우기', style: 'destructive', onPress: () => change((x) => emptyDraft(x.n)) },
          ])}>
            <Text style={s.clear}>비우기</Text>
          </PressableScale>
        ) : undefined} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Body>
          <SectionLabel style={{ marginTop: 4 }}>일주일에 며칠 하세요?</SectionLabel>
          <View style={s.counts}>
            {Array.from({ length: MAX_DAYS }, (_, i) => i + 1).map((n) => (
              <PressableScale key={n} haptic="select" style={[s.count, d.n === n && s.countOn]} onPress={() => change((x) => setCount(x, n))}
                accessibilityRole="radio" accessibilityState={{ selected: d.n === n }} accessibilityLabel={t('주 {n}일', { n })}>
                <Text noTr style={[s.countTxt, d.n === n && s.countTxtOn]}>{n}</Text>
              </PressableScale>
            ))}
          </View>

          {done && !hasAny(d) ? <GhostBtn label="가져온 운동으로 채우기" onPress={() => { haptic.success(); change(() => done); }} style={{ marginTop: 14 }} /> : null}

          {d.days.slice(0, d.n).map((x, i) => {
            const exs = x.ids.flatMap((id) => exById(id) ?? []);
            return (
              <Card key={i} style={s.day}>
                <View style={s.head}>
                  <Text style={s.kicker}>{t('{n}일차', { n: i + 1 })}</Text>
                  {exs.length ? <Text style={s.meta}>{t('{n}종목 · 약 {m}분', { n: exs.length, m: sessionMinutes(exs, lv, prefs, x.sets) })}</Text> : null}
                </View>
                <TextInput value={x.name} onChangeText={(v) => change((y) => setName(y, i, v))} placeholder={exs.length ? autoName(x, i) : t('이름 (안 적어도 돼요)')}
                  placeholderTextColor={colors.placeholder} style={s.name} maxLength={24} returnKeyType="done" accessibilityLabel={t('{n}일차 이름', { n: i + 1 })} />
                {exs.map((e) => (
                  <View key={e.id} style={s.ex}>
                    <ExerciseMedia exId={e.id} rounded={10} style={s.thumb} dim={0.3} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.exName} numberOfLines={2}>{e.n}</Text>
                      <View style={s.sets}>
                        <SetStepper n={prescription(e, lv, x.sets).sets} name={tr(e.n)} onChange={(n) => change((y) => setSets(y, i, e.id, n, prescription(e, lv).sets))} />
                        <Text noTr style={s.exSub} numberOfLines={1}>× {repsText(e.r)}</Text>
                      </View>
                    </View>
                    <PressableScale hitSlop={2} style={s.drop} onPress={() => { haptic.tap(); change((y) => dropEx(y, i, e.id)); }} accessibilityRole="button" accessibilityLabel={t('{n} 빼기', { n: tr(e.n) })}>
                      <Ionicons name="remove-circle-outline" size={19} color={colors.mid} />
                    </PressableScale>
                  </View>
                ))}
                <PressableScale style={s.add} onPress={() => setAdding(i)} accessibilityRole="button" accessibilityLabel={[t('{n}일차', { n: i + 1 }), t('종목 추가')].join(', ')}>
                  <Ionicons name="add" size={18} color={colors.ink} />
                  <Text style={s.addTxt}>종목 추가</Text>
                </PressableScale>
              </Card>
            );
          })}

          {words ? (
            <View style={s.check}>
              <Text style={s.checkLabel}>내 루틴 점검</Text>
              <Text noTr style={s.checkTitle}>{words.title}</Text>
              <Text noTr style={s.checkSub}>{words.sub}</Text>
            </View>
          ) : null}
        </Body>
        <View style={[s.foot, { paddingBottom: insets.bottom + 12 }]}>
          {left.length ? <Text style={s.hint}>{t('{n}일차에 종목을 넣으면 시작할 수 있어요.', { n: left[0] + 1 })}</Text> : null}
          <PrimaryBtn label="이 루틴 쓰기" onPress={() => { void use(); }} disabled={!plan} loading={busy} />
        </View>
      </KeyboardAvoidingView>

      {/* 고를 때마다 닫히지 않는다. 하루에 대여섯 개를 이어서 담고 닫는다. 담은 것은 목록에서 빠진다 */}
      <Modal visible={adding !== null && !locked} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setAdding(null)}>
        {adding !== null && day ? (
          <ExercisePicker mode="add" currentId="" usedKey={day.ids.join(',')} place={profile?.env ?? 'gym'}
            sub={day.ids.length ? t('{name}에 {n}개 담았어요', { name: shownName(adding), n: day.ids.length }) : t('{n}일차에 넣을 종목을 고르세요. 이어서 여러 개 고를 수 있어요.', { n: adding + 1 })}
            onClose={() => setAdding(null)}
            onPick={(id) => {
              if (day.ids.length >= MAX_DAY_EX) { showAlert('종목 추가', t('하루 루틴에 종목은 {v}개까지 넣을 수 있어요.', { v: MAX_DAY_EX })); return; }
              haptic.success();
              change((x) => addEx(x, adding, id));
            }} />
        ) : null}
      </Modal>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  clear: { fontSize: 13, fontWeight: '600', color: colors.mid },
  counts: { flexDirection: 'row', gap: 6 },
  count: { flex: 1, height: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center' },
  countOn: { borderColor: colors.ink, borderWidth: 1.5, backgroundColor: colors.panel3 },
  countTxt: { fontFamily: FONT.num, fontSize: 20, color: colors.muted },
  countTxtOn: { color: colors.ink },
  day: { marginTop: 14 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.muted },
  meta: { fontSize: 12.5, color: colors.muted },
  name: { fontSize: 19, fontWeight: '800', color: colors.ink, paddingVertical: 8, minHeight: 44 },
  ex: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderTopWidth: 1, borderTopColor: colors.line },
  thumb: { width: 40, height: 40 },
  exName: { fontSize: 14.5, fontWeight: '600', color: colors.ink, marginTop: 8 },
  exSub: { fontSize: 12.5, color: colors.mid },
  sets: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, marginBottom: 8 },
  drop: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  add: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, marginTop: 8,
    borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line2,
  },
  addTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  check: { marginTop: 18, paddingHorizontal: 4 },
  checkLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  checkTitle: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: 4 },
  checkSub: { fontSize: 13, color: colors.mid, lineHeight: 19, marginTop: 3 },
  foot: { paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
  hint: { fontSize: 12.5, color: colors.muted, textAlign: 'center', marginBottom: 8 },
}));
