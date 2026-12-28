import { avatar3DError, avatar3DTiming } from '../../src/components/body/avatar3d/Avatar3D';
import { ScreenTip } from '../../src/components/ScreenTip';
import { useGuideScroll, useGuideSpots } from '../../src/stores/guideStore';
import { videoTiming } from '../../src/components/ExerciseMedia';
import { RemeasureNote } from '../../src/components/body/RemeasureNote';
import { useEffect, useRef, useState } from 'react';
import { SourcesLink } from '../../src/components/SourcesLink';
import { MyPlan, PlanTags } from '../../src/components/PlanMark';
import { TabFade } from '../../src/components/TabBar';
import { MyBodyCard } from '../../src/components/body/MyBodyCard';
import {
  View, ScrollView, StyleSheet,
  TextInput, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Text } from '../../src/components/Text';
import type { ScrollViewInstance, TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, PRESS_SCALE, TYPE, FONT } from '../../src/ui';
import { showAlert } from '../../src/utils/alert';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { PART_LABEL } from '../../src/data/exercises';
import { deleteWeight, saveWeight, updateWeight } from '../../src/services/workoutService';
import { applyWeightEdit } from '../../src/utils/weightEdit';
import type { WeightRecord } from '../../src/types';
import { saveProfile } from '../../src/services/authService';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { doneKey } from '../../src/hooks/useFieldChain';
import { useToday } from '../../src/hooks/useToday';
import { calcBodyStats, effectiveWeight, validateField, weightJump } from '../../src/utils/body';
import { weekDates, weekStreak, setsByPart, shownParts, partToAdd, totalSets, totalVolume, currentStreakDays, fmtDuration, fmtVolume } from '../../src/utils/stats';
import { plural, t as tx } from '../../src/i18n';

export default function MyScreen() {
  useThemeMode();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const patchUser = useAuthStore((s) => s.patchUser);
  const profile = useAppStore((s) => s.profile);
  const logs = useAppStore((s) => s.logs);
  const weights = useAppStore((s) => s.weights);
  // 진행 중인 내 변화 프로젝트가 있으면 칼로리 · 단백질은 지금 단계 값(엔진)
  const bodyProject = useAppStore((s) => s.project);
  const pendingCount = useAppStore((s) => s.pendingLogs.filter((l) => l.userId === user?.uid).length);
  const addWeight = useAppStore((s) => s.addWeight);
  const setProfile = useAppStore((s) => s.setProfile);
  const { pro } = useEntitlement();
  const [weightInput, setWeightInput] = useState('');
  // MY 맨 위 '체중 기록' 버튼 → 아래 체중 칸으로
  const scrollRef = useRef<ScrollViewInstance>(null);
  useGuideScroll('my', scrollRef);
  const guideSpot = useGuideSpots();
  const weightY = useRef(0);
  const weightRef = useRef<TextInputInstance>(null);
  const goWeigh = () => {
    scrollRef.current?.scrollTo({ y: Math.max(0, weightY.current - 12), animated: true });
    setTimeout(() => weightRef.current?.focus(), 350);
  };
  // 홈 '오늘 할 일 › 체중 기록'(/tabs/my?weigh=1)으로 들어오면 바로 체중 칸으로
  const { weigh } = useLocalSearchParams<{ weigh?: string }>();
  useEffect(() => {
    if (!weigh) return;
    const t = setTimeout(() => { goWeigh(); router.setParams({ weigh: undefined }); }, 400);
    return () => clearTimeout(t);
  }, [weigh]);
  const [saving, setSaving] = useState(false);
  /** 고치는 중인 체중 기록(몸8) — 기록 칸을 누르면 고치기 · 지우기를 고른다 */
  const [editing, setEditing] = useState<WeightRecord | null>(null);
  const setWeights = useAppStore((s) => s.setWeights);

  // 이번 주 세트 · 연속 · 체중 평균은 그릴 때 날짜로 센다 — 켜 둔 채 월요일이 되면 지난주 것이 '이번 주'로 남았다(12/28)
  useToday();
  const st = calcBodyStats(profile, weights, bodyProject);
  const eff = effectiveWeight(profile, weights);
  const vol = setsByPart(logs, { weekOnly: true });
  const maxVol = Math.max(4, ...Object.values(vol));
  // 이번 주 운동을 다 마친 뒤에만 말하고, 아픈 곳이 있는 동안에는 안 한다 — 앱이 빼 준 부위를 더 하라고 했다(12/25)
  const planDays = useAppStore((s) => s.plan?.days.length ?? 0);
  const hurt = useAppStore((s) => s.care.pain.length > 0);
  const weakest = hurt ? null : partToAdd(logs, planDays);
  const weekSets = totalSets(logs, { weekOnly: true });
  const weekVolume = totalVolume(logs, { weekOnly: true });
  // 주간 리포트 — 지난주 대비(10/31 피드백 6절 ⑧)
  const lastSets = totalSets(logs, { lastWeek: true });
  const lastVolume = totalVolume(logs, { lastWeek: true });
  const lastVol = setsByPart(logs, { lastWeek: true });
  const volParts = shownParts(vol, lastVol);
  const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');
  const volPct = lastVolume > 0 ? Math.round(((weekVolume - lastVolume) / lastVolume) * 100) : null;
  // 체중 — 이번 주 평균 vs 지난주 평균(광고 UI ⑧)
  const thisWk = new Set(weekDates());
  const lastWk = new Set(weekDates(new Date(Date.now() - 7 * 86_400_000)));
  const avg = (set: Set<string>) => {
    const xs = weights.filter((w) => set.has(w.date)).map((w) => w.kg);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const wNow = avg(thisWk);
  const wLast = avg(lastWk);
  const wDelta = wNow != null && wLast != null ? Math.round((wNow - wLast) * 10) / 10 : null;
  const streakDays = currentStreakDays(logs);
  // 연속이 2일 미만이면 '연속 0일' 대신 이번 주 운동한 날 — 끊긴 연속을 보여 주면 다음 참여가 준다(12/21 UX 3-2, JCR 2023)
  const weekDays = weekStreak(logs).filter(Boolean).length;
  const avgDuration = logs.length
    ? Math.round(logs.reduce((a, l) => a + l.durationSec, 0) / logs.length)
    : 0;

  // 같은 순간 두 번 눌린 '기록' — saving(상태)은 같은 틱의 두 번째 호출을 못 막아 1ms 차이로 2건이 저장됐다(12/21 전수 테스트 S2-8)
  const savingRef = useRef(false);
  async function handleSaveWeight(confirmed = false) {
    if (!user || saving || savingRef.current) return;
    // 온보딩·내 정보와 같은 범위 규칙을 쓴다
    const err = validateField('weight', weightInput);
    if (err) {
      showAlert('입력 확인', tx('{err} (예: 72.5)', { err }));
      return;
    }
    const kg = Math.round(parseFloat(weightInput.replace(',', '.')) * 10) / 10;
    if (editing) { await saveEdit(editing, kg); return; }
    // 직전 기록과 너무 다르면 한 번 되묻는다 — 45 ↔ 54 오타가 확인 없이 추세 · 아바타 · 칼로리를 끌고 갔다(12/21 검수 S2-2)
    const jump = confirmed ? null : weightJump(kg, weights);
    if (jump) {
      showAlert(tx('{kg}kg이 맞나요?', { kg }), tx('직전 기록({date})은 {kg}kg이에요.', { date: jump.lastDate.slice(5).replace('-', '/'), kg: jump.lastKg }), [
        { text: '다시 입력', style: 'cancel' },
        { text: '맞아요', onPress: () => { handleSaveWeight(true); } },
      ]);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const { record, queued } = await saveWeight(user.uid, kg);
      addWeight(record);
      setWeightInput('');
      if (queued) {
        // 오프라인 — 기기에 기록해 두고 연결되면 올라간다(앱을 끄기 전까지)
        showAlert('오프라인', '체중을 기록해 두었습니다. 인터넷에 연결되면 자동으로 저장됩니다.');
      }
    } catch {
      showAlert('오류', '체중 저장에 실패했습니다.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // ── 체중 기록 고치기 · 지우기(몸8, 12/21 7회차 B2) ──
  const chipLabel = (w: WeightRecord) => `${w.date.slice(5).replace('-', '/')} ${w.kg}kg`;
  function openWeight(w: WeightRecord) {
    if (saving) return;
    showAlert(chipLabel(w), tx('이 체중 기록을 고치거나 지울 수 있어요.'), [
      { text: '취소', style: 'cancel' },
      { text: '고치기', onPress: () => { setEditing(w); setWeightInput(String(w.kg)); setTimeout(() => weightRef.current?.focus(), 200); } },
      { text: '지우기', style: 'destructive', onPress: () => confirmDelete(w) },
    ]);
  }
  function confirmDelete(w: WeightRecord) {
    showAlert(tx('이 체중 기록을 지울까요?'), tx('{label} 기록을 지우면 되돌릴 수 없어요. 추세 · 칼로리 계산도 이 기록 없이 다시 계산돼요.', { label: chipLabel(w) }), [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => { void doDelete(w); } },
    ]);
  }
  async function doDelete(w: WeightRecord) {
    if (!user) return;
    setSaving(true);
    try {
      const { queued } = await deleteWeight(user.uid, w);
      setWeights(applyWeightEdit(useAppStore.getState().weights, w, null));
      if (editing) { setEditing(null); setWeightInput(''); }
      if (queued && !(w.id ?? '').startsWith('local-')) showAlert('오프라인', tx('기기에서 지웠어요. 인터넷에 연결되면 서버에서도 지워져요.'));
    } catch {
      showAlert('오류', tx('체중 기록을 지우지 못했어요. 잠시 뒤 다시 해 주세요.'));
    } finally {
      setSaving(false);
    }
  }
  async function saveEdit(w: WeightRecord, kg: number) {
    if (!user) return;
    if (kg === w.kg) { setEditing(null); setWeightInput(''); return; }
    setSaving(true);
    try {
      const { queued } = await updateWeight(user.uid, w, kg);
      setWeights(applyWeightEdit(useAppStore.getState().weights, w, kg));
      setEditing(null);
      setWeightInput('');
      if (queued && !(w.id ?? '').startsWith('local-')) showAlert('오프라인', tx('기기에서 고쳤어요. 인터넷에 연결되면 서버에도 반영돼요.'));
    } catch {
      showAlert('오류', tx('체중 기록을 고치지 못했어요. 잠시 뒤 다시 해 주세요.'));
    } finally {
      setSaving(false);
    }
  }
  function cancelEdit() {
    setEditing(null);
    setWeightInput('');
  }

  async function applyTrendWeight() {
    if (!user || !profile || !eff?.trend) return;
    const next = { ...profile, weight: String(eff.trend) };
    try {
      await saveProfile(user.uid, next);
      setProfile(next);
      patchUser({ profile: next });
      showAlert('기준 체중 갱신', tx('{trend}kg으로 갱신했습니다.', { trend: eff.trend }));
    } catch {
      showAlert('오류', '저장에 실패했습니다.');
    }
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.topbar}>
        <Text style={[s.title, { flexShrink: 0 }]} numberOfLines={1} accessibilityRole="header">내 몸</Text>
        {/* 설정(구독 · 알림 · 화면 · 계정)은 별도 화면 — 이 탭에는 몸 · 기록만 남긴다(11/27 배치 점검) */}
        {/* 의견 · 오류 보내기는 홈 위 · 설정에 둔다(12/23) — 이 탭 위의 말풍선 버튼은 뺐다. 관리자 글자도 뺐다(아래 탭에 '관리자'가 있다) */}
        <MyPlan onPress={() => router.push('/subscribe')} />
        <PressableScale hitSlop={8} style={s.gear} onPress={() => router.push('/profile/settings')}
          accessibilityRole="button" accessibilityLabel={tx('설정')}>
          <Ionicons name="settings-outline" size={20} color={colors.mid} />
          <Text style={s.gearTxt}>설정</Text>
        </PressableScale>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scrollRef} style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <ScreenTip k="my" text="3D 몸이 내 몸과 다르면 아래 '내 몸 맞추기'를 눌러 고쳐요." />
        <RemeasureNote />
        <MyBodyCard onWeigh={goWeigh} />

        {/* 이번 주 숫자 — 한 세트라도 기록이 있을 때만. 월요일 아침마다 0 · 0kg · −100% 가 뜨던 줄(12/25 빼기 점검) */}
        {weekSets > 0 ? (
        <View style={s.summaryRow}>
          <Summary value={`${weekSets}`} label="이번 주 세트" delta={lastSets || weekSets ? tx('지난주 {signed}', { signed: signed(weekSets - lastSets) }) : undefined} />
          <Summary value={fmtVolume(weekVolume)} label="주간 볼륨" delta={volPct != null ? tx('지난주 {signed}%', { signed: signed(volPct) }) : undefined} />
          {streakDays >= 2
            ? <Summary value={plural('{n}일', '{n} day', '{n} days', streakDays)} label="연속 기록" />
            : <Summary value={plural('{n}일', '{n} day', '{n} days', weekDays)} label="이번 주 운동한 날" />}
        </View>
        ) : null}

        {/* 빠른 진입 */}
        <View style={s.menuRow}>
          <PressableScale style={s.menuBtn} onPress={() => router.push('/history')} accessibilityRole="button">
            <Text style={s.menuTitle}>운동 기록</Text>
            <Text style={s.menuSub}>{tx('{v}회 누적{v2}', { v: Math.max(user?.stats?.totalLogs ?? 0, logs.length), v2: pendingCount ? tx(' · 대기 {pendingCount}', { pendingCount }) : '' })}</Text>
          </PressableScale>
          <PressableScale style={s.menuBtn} onPress={() => router.push('/history/records')}>
            <Text style={s.menuTitle}>개인 기록</Text>
            <Text style={s.menuSub}>종목별 최고</Text>
          </PressableScale>
          <PressableScale style={s.menuBtn} onPress={() => router.push('/profile/edit')}>
            <Text style={s.menuTitle}>내 정보</Text>
            <Text style={s.menuSub}>
              {profile ? `${profile.height}cm · ${profile.weight}kg` : '설정 필요'}
            </Text>
          </PressableScale>
        </View>

        {/* 부위별 세트 수 — 기록이 생기면 나온다(빈 상자 + 안내 문장을 뺐다, 12/25) */}
        {weekSets > 0 ? (
          <>
            <Text style={s.sectionLabel}>주간 부위별 세트 수</Text>
            <View style={s.card}>
              <View style={[s.barsRow, volParts.length > 7 && s.barsMany]}>
                {volParts.map((p) => {
                  const val = vol[p];
                  const heightPct = Math.max(Math.round((val / maxVol) * 100), 3);
                  const isTop = val === maxVol && val > 0;
                  return (
                    <View key={p} style={s.barCol}>
                      {val > 0 && <Text style={s.barValTxt}>{val}</Text>}
                      {lastVol[p] !== val ? <Text style={s.barDelta}>{signed(val - lastVol[p])}</Text> : null}
                      <View style={s.barTrack}>
                        <View style={[s.barFill, { height: `${heightPct}%` }, isTop && s.barFillHi]} />
                      </View>
                      {/* 앱에서는 좁은 칸의 'Shoulders'가 한 글자씩 꺾인다 — 한 줄로 줄여 넣는다 */}
                      <Text style={s.barLabel} {...(Platform.OS === 'web' ? null : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 })}>{PART_LABEL[p]}</Text>
                    </View>
                  );
                })}
              </View>
              {wDelta != null ? (
                <Text style={s.subMeta}>{tx('체중 지난주 평균 대비 {v}kg (이번 주 {v2}kg)', { v: wDelta > 0 ? `+${wDelta}` : wDelta < 0 ? `−${Math.abs(wDelta)}` : '±0', v2: Math.round(wNow! * 10) / 10 })}</Text>
              ) : null}
              {weakest && (
                <PressableScale haptic="select" style={s.weakRow} onPress={() => router.navigate(`/tabs/plan?add=${weakest}`)} accessibilityRole="button">
                  <Text style={s.weakTxt}>{tx('{part} 세트가 가장 적어요', { part: PART_LABEL[weakest] })}</Text>
                  <Text style={s.weakGo}>종목 넣기 ›</Text>
                </PressableScale>
              )}
              {avgDuration > 0 && (
                <Text style={s.subMeta}>{tx('평균 운동 시간 {fmtDuration}', { fmtDuration: fmtDuration(avgDuration) })}</Text>
              )}
            </View>
          </>
        ) : null}

        {/* Weight */}
        <Text style={s.sectionLabel} onLayout={(e) => { weightY.current = e.nativeEvent.layout.y; }}>체중 기록</Text>
        <View ref={guideSpot('my-weight')} style={s.card} collapsable={false}>
          {weights.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.weightHistory}>
              {/* 최신이 왼쪽(첫 화면)에 오게 — reverse 하면 최신값이 화면 밖으로 밀린다 */}
              {weights.slice(0, 10).map((w, i) => (
                <PressableScale key={w.id ?? w.createdAt ?? i} haptic="select" onPress={() => openWeight(w)}
                  style={[s.weightChip, editing && editing === w && s.weightChipOn]}
                  accessibilityRole="button" accessibilityLabel={tx('{label} 체중 기록, 눌러서 고치기 · 지우기', { label: chipLabel(w) })}>
                  <Text style={s.weightChipDate}>{w.date.slice(5)}</Text>
                  <Text style={s.weightChipVal}>{w.kg}<Text style={s.weightChipUnit}> kg</Text></Text>
                </PressableScale>
              ))}
            </ScrollView>
          ) : (
            <Text style={s.emptyTxt}>아직 기록이 없습니다.</Text>
          )}
          {eff?.trend != null && (
            <View style={s.trendRow}>
              <Text style={s.trendTxt}>
                {/* 2주 넘게 안 재면 마지막 기록(12/21 검수 S1-4 — 예전엔 이 줄이 사라지고 칼로리가 옛 프로필 체중으로 돌아갔다) */}
                {eff.fromLast ? '마지막 기록' : '최근 추세'} <Text style={s.trendHi}>{eff.trend}kg</Text>
                {'  ·  '}기준 {eff.baseline}kg
                {eff.drift !== 0 ? `  (${eff.drift > 0 ? '+' : ''}${eff.drift})` : ''}
              </Text>
              {/* 프로젝트 중엔 칼로리가 이번 달 예상 체중으로 계산돼 기준을 바꿔도 숫자가 그대로다 — 버튼을 숨긴다(12/21 검수 S3-5) */}
              {eff.shouldUpdate && bodyProject?.status !== 'active' && (
                <PressableScale style={s.trendBtn} onPress={applyTrendWeight} hitSlop={10} accessibilityRole="button">
                  <Text style={s.trendBtnTxt}>기준 갱신</Text>
                </PressableScale>
              )}
            </View>
          )}
          {editing ? (
            <View style={s.editRow}>
              <Text style={s.editTxt}>{tx('{label} 기록을 고치는 중이에요', { label: chipLabel(editing) })}</Text>
              <PressableScale onPress={cancelEdit} hitSlop={10} accessibilityRole="button">
                <Text style={s.trendBtnTxt}>취소</Text>
              </PressableScale>
            </View>
          ) : null}
          <View style={s.weightRow}>
            <TextInput
              ref={weightRef}
              style={s.weightInput}
              placeholder={editing ? tx('고칠 체중 (kg)') : tx('오늘 체중 (kg)')}
              placeholderTextColor={colors.placeholder}
              keyboardType="decimal-pad"
              value={weightInput}
              onChangeText={setWeightInput}
              onSubmitEditing={() => handleSaveWeight()}
              {...doneKey()}
              accessibilityLabel={tx('오늘 체중')}
            />
            <PressableScale dimDisabled={false}
              style={[s.weightBtn, (!weightInput.trim() || saving) && s.weightBtnOff]}
              onPress={() => handleSaveWeight()}
              disabled={!weightInput.trim() || saving}
              accessibilityRole="button"
              accessibilityState={{ disabled: !weightInput.trim() || saving }}
            >
              <Text style={s.weightBtnTxt}>{editing ? '고치기' : '기록'}</Text>
            </PressableScale>
          </View>
        </View>

        {/* 무료일 때만 구독 안내 한 줄 — 구독 중이면 설정 › 구독에서 본다 */}
        {!pro ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={[s.subRow, s.gapTop]} onPress={() => router.push('/subscribe')} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.subTitle}>무료 플랜</Text>
              <Text style={s.subSub}>운동 · 식단 기록은 무료, AI 추천은 구독이에요</Text>
              <PlanTags style={{ marginTop: 7 }} />
            </View>
            <Text style={s.subChev}>›</Text>
          </PressableScale>
        ) : null}

        <Text style={s.notice}>통증·부상·질환 관련 판단은 의료 전문가와 상의하세요.</Text>
        <SourcesLink style={{ alignSelf: 'center', marginTop: -8, marginBottom: 12 }} />
        {avatar3DError() ? <Text style={s.notice} selectable>{tx('3D 표시 꺼짐 · {avatar3DError}', { avatar3DError: avatar3DError() })}</Text> : null}
        {user?.role === 'admin' && avatar3DTiming() ? <Text style={s.notice} selectable>{tx('3D 준비 · {avatar3DTiming}', { avatar3DTiming: avatar3DTiming() })}</Text> : null}
        {user?.role === 'admin' && videoTiming() ? <Text style={s.notice} selectable>{`영상 첫 화면 · ${videoTiming()}`}</Text> : null} {/* i18n-skip — 관리자 진단 */}

      </ScrollView>
      </KeyboardAvoidingView>
      <TabFade />
    </SafeAreaView>
  );
}

function Summary({ value, label, delta }: { value: string; label: string; delta?: string }) {
  useThemeMode();
  return (
    <View style={s.summary}>
      <Text style={s.summaryVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
      <Text style={s.summaryLabel}>{label}</Text>
      {delta ? <Text style={s.summaryDelta}>{delta}</Text> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  meta: { ...TYPE.meta, color: colors.muted },
  fb: { minHeight: 44, minWidth: 40, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' },
  // 오늘 탭 '의견' 버튼과 같은 모양 — 톱니만으로는 못 찾을 수 있어 글자를 붙이고, 맨 아래 설정 카드는 뺐다(12/25)
  gear: { minHeight: 40, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.line2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  gearTxt: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  scroll: { flex: 1 },
  scrollInner: { paddingHorizontal: 16, paddingBottom: 132 },

  summaryRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  menuRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  menuBtn: {
    flex: 1, backgroundColor: colors.panel, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 11,
    borderWidth: 1, borderColor: colors.line,
  },
  menuTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  menuSub: { fontSize: 11, color: colors.muted, marginTop: 4 },
  summary: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.tileLine,
  },
  // 숫자는 숫자 글꼴로(오늘 · 운동 탭과 같게, 12/26) — 폭이 좁은 글꼴이라 크기를 올린다
  summaryVal: { fontFamily: FONT.num, fontSize: 24, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  summaryLabel: { fontSize: 10, color: colors.muted, marginTop: 4 },
  summaryDelta: { fontSize: 10, color: colors.mid, marginTop: 3, fontWeight: '700' },

  sectionLabel: { ...TYPE.label, color: colors.muted, marginBottom: 10, marginTop: 18 },
  card: {
    backgroundColor: colors.panel, borderRadius: 22, padding: 18,
    borderWidth: 1, borderColor: colors.line, marginBottom: 4,
  },
  emptyTxt: { color: colors.muted, fontSize: 13, lineHeight: 20 },

  // 높이를 104 로 못 박았더니 숫자 두 줄이 카드 위로 삐져나왔다(12/25) — 내용만큼 자란다
  barsRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-end', marginBottom: 14 },
  // 전완 · 전신까지 아홉 칸이면 사이를 좁혀 이름 칸을 넓힌다('Shoulders' · 'Forearms')
  barsMany: { gap: 3 },
  barCol: { flex: 1, alignItems: 'center' },
  barValTxt: { fontSize: 10, color: colors.muted, marginBottom: 3 },
  barDelta: { fontSize: 9, color: colors.muted, marginBottom: 2, fontVariant: ['tabular-nums'] },
  barTrack: { width: '100%', height: 80, justifyContent: 'flex-end' },
  barFill: { width: '100%', backgroundColor: colors.panel3, borderRadius: 4 },
  barFillHi: { backgroundColor: colors.mid },
  barLabel: { fontSize: 10, color: colors.muted, marginTop: 5, textAlign: 'center' },
  weakRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 12, paddingTop: 6 },
  weakTxt: { flex: 1, fontSize: 13, color: colors.mid, lineHeight: 18 },
  weakGo: { fontSize: 13, fontWeight: '700', color: colors.ink },
  subMeta: { fontSize: 11, color: colors.muted, marginTop: 10 },

  weightHistory: { flexGrow: 0, flexShrink: 0, marginBottom: 14 },
  weightChip: {
    backgroundColor: colors.panel2, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10,
    marginRight: 8, alignItems: 'center',
    borderWidth: 1, borderColor: colors.line,
  },
  weightChipDate: { fontSize: 10, color: colors.muted, marginBottom: 3 },
  weightChipVal: { fontFamily: FONT.num, fontSize: 20, lineHeight: 22, color: colors.ink, fontVariant: ['tabular-nums'] },
  weightChipUnit: { fontSize: 12, color: colors.mid },
  weightRow: { flexDirection: 'row', gap: 8 },
  weightChipOn: { borderColor: colors.ink },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  editTxt: { fontSize: 12, color: colors.mid, flex: 1 },
  trendRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 10, marginBottom: 12,
  },
  trendTxt: { fontSize: 11.5, color: colors.muted, flex: 1 },
  trendHi: { color: colors.ink, fontWeight: '700' },
  trendBtn: {
    backgroundColor: colors.panel3, borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 6,
    borderWidth: 1, borderColor: colors.line2,
  },
  trendBtnTxt: { fontSize: 11, color: colors.ink, fontWeight: '700' },
  weightInput: {
    flex: 1, minWidth: 0, backgroundColor: colors.panel2,
    borderWidth: 1, borderColor: colors.line2,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11,
    fontSize: 14, color: colors.ink,
  },
  weightBtn: {
    backgroundColor: colors.red, borderRadius: 26,
    paddingHorizontal: 18, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', minHeight: 44,
  },
  weightBtnOff: { opacity: 0.4 },
  weightBtnTxt: { color: colors.onRed, fontSize: 13, fontWeight: '700' },

  subRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.panel, borderRadius: 20, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 12,
  },
  subTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  subSub: { fontSize: 11.5, color: colors.muted, marginTop: 4, lineHeight: 18 },
  subChev: { fontSize: 20, color: colors.muted },
  gapTop: { marginTop: 18 },


  notice: { fontSize: 11, color: colors.muted, lineHeight: 16, textAlign: 'center', marginTop: 18, marginBottom: 16 },
}));
