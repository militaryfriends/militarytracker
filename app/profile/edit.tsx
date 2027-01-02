import { useEffect, useRef, useState } from 'react';
import {
  View, TextInput, StyleSheet, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../src/theme';
import { showAlert } from '../../src/utils/alert';
import { saySorry } from '../../src/utils/sorry';
import { Screen, TopBar, Body, SectionLabel, PrimaryBtn, EmptyState } from '../../src/components/ui';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { saveProfile } from '../../src/services/authService';
import { commitPlan } from '../../src/services/sync';
import { recordProfileWeight } from '../../src/services/profileWeight';
import { buildLocalPlan } from '../../src/utils/planner';
import { kitSummary, sameKit } from '../../src/data/equipment';
import { applyKit } from '../../src/utils/coachKit';
import { swapLines, swapsTo } from '../../src/utils/noGear';
import { careDay, todayOf } from '../../src/utils/todayFit';
import { EquipPicker, defaultEquip, equipFits } from '../../src/components/onboard/EquipPicker';
import { DaysPicker } from '../../src/components/onboard/DaysPicker';
import { calcBodyStats, effectiveWeight, normalizeProfileNums, parseNum, validateProfile } from '../../src/utils/body';
import { UserProfile } from '../../src/types';
import { STRATEGIES, STRATEGY, YOUTH_FAST_CUT_REASON, legacyGoalOf, strategyOfGoal, youngForFastCut } from '../../src/utils/projection';
import { PressableScale } from '../../src/ui';
import { carryAddons } from '../../src/utils/planAddons';
import { addonSkip } from '../../src/utils/addonFilter';
import { addonSource } from '../../src/data/routines';
import { useOnboardDraft } from '../../src/stores/onboardDraft';
import { useFieldChain } from '../../src/hooks/useFieldChain';
import { isKoreaMarket, t } from '../../src/i18n';
import { analyzeBody } from '../../src/utils/bodyAnalysis';
import { carryFits } from '../../src/utils/bodyComp';
import { saveAnalysis, toAnalysis } from '../../src/services/bodyService';

export default function ProfileEditScreen() {
  useThemeMode();
  const chain = useFieldChain();
  const router = useRouter();
  /** ?at=food : 못 먹는 음식을 적으러 온 사람(12/29) */
  const { at } = useLocalSearchParams<{ at?: string }>();
  /** ?at=equip : 기구를 고치러 온 사람(운동 탭 · 내 루틴 점검) */
  const [equipY, setEquipY] = useState<number | null>(null);
  const user = useAuthStore((s) => s.user);
  const patchUser = useAuthStore((s) => s.patchUser);
  const profile = useAppStore((s) => s.profile);
  const weights = useAppStore((s) => s.weights);
  // 진행 중인 내 변화 프로젝트가 있으면 칼로리 · 단백질은 지금 단계 값(엔진)
  const bodyProject = useAppStore((s) => s.project);
  const setProfile = useAppStore((s) => s.setProfile);
  const plan = useAppStore((s) => s.plan);
  const setPlan = useAppStore((s) => s.setPlan);
  const analysis = useAppStore((s) => s.analysis);
  const setAnalysis = useAppStore((s) => s.setAnalysis);
  const [p, setP] = useState<UserProfile | null>(profile);
  const [saving, setSaving] = useState(false);
  // 사용자가 손댄 뒤에만 '바뀜'으로 본다 — 화면을 연 뒤 서버 프로필이 늦게 도착하면 아무것도 안 건드렸는데
  // '변경사항 저장'이 켜지고 오류 문구가 뜨던 문제(11/27 화면 점검)
  const touched = useRef(false);
  // 이미 고른 칸을 다시 누른 것(값이 그대로)은 손댄 것으로 치지 않는다
  const editP = (fn: (prev: UserProfile | null) => UserProfile | null) => setP((prev) => {
    const next = fn(prev);
    if (next !== prev) touched.current = true;
    return next;
  });

  // 하이드레이션이 늦게 끝나면 마운트 시점에는 profile 이 없다. 손대기 전이면 늦게 온 프로필을 그대로 따라간다
  useEffect(() => {
    if (profile && (!p || !touched.current)) setP(profile);
  }, [profile]);

  if (!p) {
    return (
      <Screen>
        <TopBar title="내 정보" onBack={() => router.back()} />
        <EmptyState text={'신체 정보를 불러오지 못했습니다.\n잠시 후 다시 시도해주세요.'} />
      </Screen>
    );
  }

  // Firestore 는 undefined 값을 못 받는다 — 키 자체를 뺀다
  const withoutShape = ({ bodyShape: _drop, ...rest }: UserProfile): UserProfile => rest;
  const update = <K extends keyof UserProfile>(k: K, v: UserProfile[K]) =>
    editP((prev) => (prev && prev[k] !== v ? { ...prev, [k]: v } : prev));

  // 장소를 바꾸면 기구 목록도 새 장소 기본값으로
  const pickEnv = (env: 'gym' | 'home') => editP((prev) => {
    if (!prev || prev.env === env) return prev;
    return { ...prev, env, equip: defaultEquip(env) };
  });

  const st = calcBodyStats(p, weights, bodyProject);
  const eff = effectiveWeight(p, weights);
  const changed = JSON.stringify(p) !== JSON.stringify(profile);
  // 홈트로 바꿨는데 기구를 아직 안 골랐으면 저장하지 않는다(맨몸만도 하나의 선택)
  // 오류는 그 칸 바로 아래에 보인다 — 예전엔 기구 오류가 나이 · 키 칸 밑에 떠서 무엇을 고치라는지 알 수 없었다
  const fieldError = validateProfile(p);
  const equipError = p.env === 'home' && !equipFits('home', p.equip) ? '집에 있는 기구를 하나 이상 골라 주세요. 없으면 맨몸만을 고르면 돼요.' : null;
  const valid = !fieldError && !equipError;

  function handleBack() {
    if (!changed) { router.back(); return; }
    showAlert('변경사항이 있습니다', '저장하지 않고 나갈까요?', [
      { text: '계속 수정', style: 'cancel' },
      { text: '저장 없이 나가기', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  function remeasure() {
    const go = () => {
      useOnboardDraft.getState().patch({ resume: 'body' });
      router.push('/project/new');
    };
    if (!changed) { go(); return; }
    showAlert('변경사항이 있습니다', '저장하지 않고 허리 · 인바디를 다시 넣을까요?', [
      { text: '계속 수정', style: 'cancel' },
      { text: '저장 없이 이동', onPress: () => { touched.current = false; go(); } },
    ]);
  }

  /**
   * 몸 계산에 쓰는 값(성별 · 나이 · 키 · 체중 · 허리 · 경력 · 일수)이 바뀌면 저장된 계산도 새 값으로 다시 낸다(12/23).
   * 예전엔 여기서 키를 160 → 180 으로 고쳐도 '목표 몸 4가지'가 옛 키로 계산한 추천(감량)을 그대로 보여 줬다 — 카드는 저장된 계산의 입력으로 그린다.
   * 진행 중인 프로젝트가 있으면 건드리지 않는다(프로젝트는 시작할 때의 몸으로 서버가 따라간다) → 'project' 를 돌려 안내만 한다.
   * 돌려주는 값: 추천이 바뀌었으면 새 추천 이름, 진행 중 프로젝트면 'project', 아니면 null
   */
  function refreshAnalysis(prev: UserProfile, next: UserProfile): string | null {
    if (!user || !analysis) return null;
    const bodyKeys = ['sex', 'age', 'height', 'weight', 'waistCm'] as const;
    const bodyChanged = bodyKeys.some((k) => String(prev[k] ?? '') !== String(next[k] ?? ''));
    const anyChanged = bodyChanged || prev.level !== next.level || prev.days !== next.days || prev.env !== next.env || prev.food !== next.food;
    if (!anyChanged) return null;
    if (bodyProject && (bodyProject.status === 'active' || bodyProject.status === 'paused')) return bodyChanged ? 'project' : null;
    try {
      // 성별 · 키가 바뀌었으면 지난 체크인에서 이어 온 몸도 버린다
      const { waistCm: _w, from, ...rest } = analysis.input;
      const keep = from && prev.sex === next.sex && Number(prev.height) === Number(next.height) && carryFits(from.weightKg, Number(next.weight));
      const input = {
        ...rest, sex: next.sex, age: Number(next.age), heightCm: Number(next.height), weightKg: Number(next.weight),
        ...(next.waistCm ? { waistCm: Number(next.waistCm) } : {}),
        ...(keep ? { from } : {}),
        level: next.level, days: next.days, env: next.env, food: next.food,
      };
      const before = analyzeBody(analysis.input).projects.find((c) => c.recommended);
      const core = analyzeBody(input);
      const after = core.projects.find((c) => c.recommended);
      const a = { ...toAnalysis(user.uid, core), decision: analysis.decision };
      setAnalysis({ ...a, pending: true });
      saveAnalysis(a).then((ok) => {
        const cur = useAppStore.getState().analysis;
        if (ok && cur?.id === a.id) { const { pending: _p, ...clean } = cur; setAnalysis(clean); }
      }).catch(() => {});
      return bodyChanged && after && before?.strategy !== after.strategy ? after.name : null;
    } catch {
      return null;
    }
  }

  async function handleSave() {
    if (!user || !p) return;
    const problem = fieldError ?? equipError;
    if (problem) { showAlert('입력 확인', problem); return; }
    setSaving(true);
    // '72,5' 같은 쉼표 소수점은 '72.5' 로 저장한다(7차 새3)
    const np = normalizeProfileNums(p);
    try {
      await saveProfile(user.uid, np);
      setProfile(np);
      patchUser({ profile: np });
      // 체중을 고쳤으면 체중 기록에도 — 안 그러면 계산은 옛 기록 추세로 남는다
      if (profile && parseNum(profile.weight ?? '') !== parseNum(np.weight ?? '')) recordProfileWeight(user.uid, np);
      touched.current = false;
      const recNote = profile ? refreshAnalysis(profile, p) : null;
      // 다 끝나고 나갈 때 — 추천 목표가 바뀌었거나 진행 중 프로젝트가 옛 몸 기준이면 한 번 알린다
      const leave = () => {
        if (recNote === 'project') {
          showAlert('프로젝트는 시작할 때 몸 기준이에요', '진행 중인 프로젝트의 목표 · 식단은 시작할 때 넣은 몸으로 계속돼요. 새 정보로 다시 계산하려면 내 몸을 다시 계산해 주세요.', [
            { text: '확인', style: 'cancel', onPress: () => router.back() },
            { text: '다시 계산하기', onPress: () => router.replace('/project/new') },
          ]);
        } else if (recNote) {
          showAlert('추천 목표가 바뀌었어요', t("바뀐 몸 정보로 다시 계산했어요. 지금 몸에는 '{name}'을 추천해요.", { name: recNote }), [
            { text: '확인', style: 'cancel', onPress: () => router.back() },
            { text: '목표 몸 4가지 보기', onPress: () => router.replace('/project?redo=1') },
          ]);
        } else router.back();
      };
      // 장소 · 기구 · 주 운동 일수 · 경력이 바뀌었으면 지금 루틴을 새 값에 맞출지 묻는다(없는 기구 종목이 남거나, 주 5일로 바꿨는데 3일 루틴이 남지 않게)
      const kitChanged = profile && (profile.env !== p.env || !sameKit(profile, p));
      const splitChanged = profile && (profile.days !== p.days || profile.level !== p.level);
      if ((kitChanged || splitChanged) && plan) {
        const only = kitChanged && !splitChanged && profile.env === p.env ? swapsTo(plan, { ...np, equip: profile.equip }, np.equip, todayOf(useAppStore.getState().care, careDay()).pain).filter((x) => x.to) : [];
        const basis = kitChanged ? kitSummary(p) : t('주 {d}일', { d: p.days });
        showAlert('루틴도 바꿀까요?', (only.length ? `${t('지금 루틴에서 {n}개 종목을 못 하게 돼요.', { n: swapLines(only).length })}\n\n` : '') + t('{kitSummary} 기준으로 운동 루틴을 다시 짭니다. 지금 루틴은 되돌릴 수 없어요.{v}', { kitSummary: basis, v: plan.days.some((d) => (d.addons ?? []).length) ? ' 붙여 둔 부위 집중 묶음은 새 기구로 할 수 있는 것만 옮겨요.' : '' }), [
          { text: '나중에', style: 'cancel', onPress: leave },
          // 지금 루틴은 그대로 두고 못 하게 된 종목만(1/2) — 직접 만든 루틴까지 새로 짜는 길밖에 없었다
          ...(only.length ? [{
            text: '못 하는 종목만 바꾸기',
            main: true,
            onPress: () => {
              void commitPlan(user.uid, (q) => applyKit(q, only).plan).then((r) => { if (r === 'rejected') saySorry('plan'); });
              leave();
            },
          }] : []),
          {
            text: '다시 짜기',
            onPress: async () => {
              try {
                // 붙여 둔 부위 집중 묶음은 새 기구로 할 수 있는 것만 새 루틴으로 옮긴다
                const next = carryAddons(plan, buildLocalPlan(p, Date.now()), addonSource, addonSkip(p)).plan;
                if ((await commitPlan(user.uid, () => next)) === 'rejected') throw new Error('rejected');
              } catch {
                showAlert('오류', "루틴을 바꾸지 못했어요. 운동 탭 아래쪽 '루틴 바꾸기'에서 다시 구성해 주세요.");
              }
              leave();
            },
          },
        ]);
        return;
      }
      // 저장했으면 바로 돌아간다 — 확인 버튼을 한 번 더 누르게 하지 않는다(알릴 것이 있을 때만 한 번 묻는다)
      leave();
    } catch {
      saySorry('profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <TopBar title="내 정보" onBack={handleBack} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Body toEnd={at === 'food'} toY={at === 'equip' ? equipY : null}>
          <SectionLabel>신체 정보</SectionLabel>
          <View style={s.grid2}>
            {/* 성별을 바꾸면 맞춘 체형(어깨 · 골반 …)은 버린다 — 다른 성별 몸에 얹으면 어색해진다 */}
            <Opt label="남성" on={p.sex === 'male'} onPress={() => editP((prev) => (prev && prev.sex !== 'male' ? { ...withoutShape(prev), sex: 'male' } : prev))} />
            <Opt label="여성" on={p.sex === 'female'} onPress={() => editP((prev) => (prev && prev.sex !== 'female' ? { ...withoutShape(prev), sex: 'female' } : prev))} />
          </View>

          <View style={s.grid3}>
            <Field label="나이" value={p.age} onChange={(v) => update('age', v)} kb="numeric" placeholder="25" next={chain(0)} />
            <Field label="키 (cm)" value={p.height} onChange={(v) => update('height', v)} kb="decimal-pad" placeholder="175" next={chain(1)} />
            <Field label="몸무게 (kg)" value={p.weight} onChange={(v) => update('weight', v)} kb="decimal-pad" placeholder="70" next={chain(2, true)} />
          </View>
          {fieldError && changed ? <Text style={s.errTxt}>{fieldError}</Text> : null}

          {st && (
            <View style={s.calcBox}>
              <Text style={s.calcTxt}>{t('BMI {bmi} · {bodyType} · 목표 {n}kcal · 단백질 {protein}g', { bmi: st.bmi, bodyType: st.bodyType, n: Number(st.kcal).toLocaleString('ko-KR'), protein: st.protein })}</Text>
              <Text style={s.calcSub}>
                {eff?.src === 'trend'
                  ? t('최근 체중 기록의 추세값 {trend}kg 으로 계산했습니다. 위 몸무게는 기준값입니다.', { trend: eff.trend })
                  : '저장하면 식단 목표치가 이 값으로 갱신됩니다.'}
              </Text>
              {/* 숫자를 직접 정하고 싶은 사람(1/1 의견) — 고치던 것이 있으면 먼저 저장하게 숨긴다 */}
              {!changed ? (
                <PressableScale hitSlop={8} style={s.ownRow} onPress={() => { touched.current = false; router.push('/kcal' as never); }} accessibilityRole="button">
                  <Text style={s.ownTxt}>{st.kcalSet.own ? '직접 정한 목표예요 · 고치기' : '목표 칼로리 직접 정하기'} ›</Text>
                </PressableScale>
              ) : null}
            </View>
          )}

          <SectionLabel>목표 방식</SectionLabel>
          {/* 프로젝트 카드 4장과 같은 이름 · 같은 계산기(10/31 피드백 2절) — 진행 중인 프로젝트가 있으면 칼로리는 프로젝트 단계가 정한다 */}
          {STRATEGIES.map((sid) => {
            const cur = p.strategy ?? strategyOfGoal(p.goal);
            // 만 15~17세는 '최대 감량'을 고를 수 없다 — 숨기지 않고 흐림 + 이유(12/21 대표 결정). 예전에 저장된 값은 그대로 두고 계산만 근육 유지 감량으로
            const locked = sid === 'cut_fast' && youngForFastCut(parseNum(p.age));
            return (
              <Opt key={sid} label={STRATEGY[sid].name} sub={locked ? YOUTH_FAST_CUT_REASON : STRATEGY[sid].how}
                on={p.goal !== 'habit' && cur === sid && !locked} disabled={locked}
                onPress={() => editP((prev) => (prev ? { ...prev, strategy: sid, goal: legacyGoalOf(sid) } : prev))} />
            );
          })}
          <Opt label="운동 습관 만들기" sub="유지 칼로리 · 짧은 루틴 · 꾸준함 우선" on={p.goal === 'habit'}
            onPress={() => editP((prev) => {
              if (!prev) return prev;
              const { strategy: _s, ...rest } = prev;
              return { ...rest, goal: 'habit' };
            })} />
          {bodyProject?.status === 'active' ? (
            <Text style={s.projNote}>{t('진행 중인 프로젝트({name})가 있어 하루 칼로리는 프로젝트 단계 값을 씁니다.', { name: bodyProject.name })}</Text>
          ) : null}

          {/* 검수 1-2 — 허리 · 인바디는 몸 숫자 전체(지금 몸 · 목표 · 칼로리)를 바꾸므로 여기서 칸만 고치지 않고 '내 몸 다시 계산'의 그 단계로 */}
          <SectionLabel>허리둘레 · 인바디</SectionLabel>
          <PressableScale haptic="select" style={s.opt} onPress={remeasure} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.optTxt}>{p.waistCm ? t('허리 {waistCm}cm', { waistCm: p.waistCm }) : '허리둘레 없음'}</Text>
              <Text style={s.optSub}>다시 넣으면 지금 몸 · 목표 · 칼로리를 다시 계산해요</Text>
            </View>
            <Text style={s.optDot}>›</Text>
          </PressableScale>

          <View onLayout={(e) => { const y = e.nativeEvent.layout.y; setEquipY((v) => v ?? y); }}><SectionLabel>운동 환경</SectionLabel></View>
          <View style={s.grid2}>
            <Opt label="헬스장" on={p.env === 'gym'} onPress={() => pickEnv('gym')} />
            <Opt label="홈트레이닝" on={p.env === 'home'} onPress={() => pickEnv('home')} />
          </View>
          <Text style={s.label}>{p.env === 'gym' ? '헬스장 기구' : '집에 있는 기구'}</Text>
          <EquipPicker key={p.env} env={p.env} equip={p.equip} onChange={(v) => update('equip', v)} open={at === 'equip'} />
          {equipError && changed ? <Text style={s.errTxt}>{equipError}</Text> : null}

          <Text style={s.label}>주당 운동 일수</Text>
          <DaysPicker value={p.days} onChange={(d) => update('days', d)} />

          <Text style={s.label}>운동 경력</Text>
          <View style={s.chipRow}>
            {([1, 2, 3] as const).map((lv) => (
              <PressableScale haptic="select" key={lv} style={[s.chip, p.level === lv && s.chipOn]} onPress={() => update('level', lv)}>
                <Text style={[s.chipTxt, p.level === lv && s.chipOnTxt]}>
                  {{ 1: '입문', 2: '중급', 3: '상급' }[lv]}
                </Text>
              </PressableScale>
            ))}
          </View>

          <SectionLabel>식사 환경</SectionLabel>
          <View style={s.chipRow}>
            {([
              ['convenience', '편의점'], ['self', '자취 요리'],
              ['family', '집밥'], ['out', '외식'],
              ...(isKoreaMarket() || p.food === 'mess' ? [['mess', '부대 급식'] as const] : []),
            ] as const).map(([k, label]) => (
              <PressableScale haptic="select" key={k} style={[s.chip, p.food === k && s.chipOn]} onPress={() => update('food', k)}>
                <Text style={[s.chipTxt, p.food === k && s.chipOnTxt]}>{label}</Text>
              </PressableScale>
            ))}
          </View>

          <Text style={s.label}>알레르기 · 제외할 음식</Text>
          <TextInput
            style={s.input}
            placeholder={t('예: 유제품, 갑각류')}
            placeholderTextColor={colors.muted}
            value={p.allergy}
            onChangeText={(v) => update('allergy', v)}
          />

          <PrimaryBtn
            label={changed ? '변경사항 저장' : '변경사항 없음'}
            onPress={handleSave}
            loading={saving}
            disabled={!changed || !valid}
            style={{ marginTop: 22 }}
          />
        </Body>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Field({
  label, value, onChange, kb, placeholder, next,
}: {
  label: string; value: string; onChange: (v: string) => void; kb: 'numeric' | 'decimal-pad'; placeholder?: string;
  /** 키보드의 [다음] → 옆 칸 */
  next: ReturnType<ReturnType<typeof useFieldChain>>;
}) {
  useThemeMode();
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        {...next}
        style={s.input}
        value={value}
        onChangeText={onChange}
        keyboardType={kb}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        selectTextOnFocus
        accessibilityLabel={label}
      />
    </View>
  );
}

function Opt({ label, sub, on, onPress, disabled }: { label: string; sub?: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  useThemeMode();
  return (
    <PressableScale haptic="select" style={[s.opt, on && s.optOn]} onPress={onPress} disabled={disabled}
      accessibilityState={{ selected: on, disabled: !!disabled }}>
      <View style={{ flex: 1 }}>
        <Text style={[s.optTxt, on && s.optTxtOn]}>{label}</Text>
        {sub ? <Text style={s.optSub}>{sub}</Text> : null}
      </View>
      <Text style={[s.optDot, on && s.optDotOn]}>{on ? '●' : '○'}</Text>
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  errTxt: { color: colors.wrong, fontSize: 12, marginTop: 8 },
  projNote: { fontSize: 12, color: colors.muted, marginTop: 6, lineHeight: 18 },

  label: { fontSize: 12, color: colors.muted, marginTop: 14, marginBottom: 6 },
  input: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.ink,
  },
  grid2: { flexDirection: 'row', gap: 9 },
  grid3: { flexDirection: 'row', gap: 9 },
  opt: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line2,
    borderRadius: 10, padding: 14, marginBottom: 9, flex: 1,
  },
  optOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  optTxt: { fontSize: 14.5, color: colors.mid },
  optTxtOn: { color: colors.ink, fontWeight: '600' },
  optSub: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
  optDot: { fontSize: 14, color: colors.muted },
  optDotOn: { color: colors.ink },
  chipRow: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  chip: {
    borderWidth: 1, borderColor: colors.line2, borderRadius: 20,
    paddingVertical: 8, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 13, color: colors.mid },
  chipOnTxt: { color: colors.bg, fontWeight: '600' },
  calcBox: {
    backgroundColor: colors.panel2, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: colors.line2, marginTop: 14,
  },
  calcTxt: { fontSize: 13, color: colors.ink, fontWeight: '600' },
  ownRow: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 4 },
  ownTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  calcSub: { fontSize: 11, color: colors.muted, marginTop: 5 },
}));
