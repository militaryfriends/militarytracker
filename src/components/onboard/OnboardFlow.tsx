/**
 * 온보딩 — 질문 하나에 화면 하나(2026-11-01, 대표 피드백 10/31 1절의 12단계). 세 곳이 같은 흐름을 쓴다.
 *  first   = 처음 가입
 *  redo    = 홈 "내 몸 계산하기" — 저장된 프로필로 채움
 *  restart = 마이 "온보딩 처음부터 다시 하기" — 거절해도 처음 가입처럼 루틴을 새로 정한다(draft.restart)
 *
 *  1 성별 → 2 나이 → 3 키 → 4 체중 → 5 허리 · 인바디(선택) → 6 운동 경력 → 7 운동 장소 → 8 가진 기구(11/25) → 9 주 운동 일수 → 10 식사 환경
 *  → 11 신경 쓰이는 부위(선택) → 12 계산 중(/project/analysis) → 13 지금 내 몸(3D) → 프로젝트 카드 4장(/project)
 *  '원하는 체형' 고르기는 없다 — 목표는 결과를 본 뒤 카드에서 고른다. 온보딩에서는 AI 를 부르지 않는다.
 *  예전 습관 경로(목표 단계의 "습관이 먼저")는 카드 화면의 "운동 자세만 볼래요"가 대신한다.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView, Platform, ScrollView, View,
} from 'react-native';
import { Text } from '../Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useThemeMode } from '../../theme';
import { showAlert } from '../../utils/alert';
import { useAuthStore } from '../../stores/authStore';
import { useAppStore } from '../../stores/appStore';
import { useOnboardDraft, DEFAULT_PROFILE, type BodyWay, type StepKey } from '../../stores/onboardDraft';
import { takeIntroSex } from '../../stores/introStore';
import { validateField, validateProfile } from '../../utils/body';
import { draftAccuracy, validateBodyDraft, waistWarn } from './draftInput';
import { StepFood } from './basicSteps';
import { StepDays, StepEquip, StepFocus, StepLevel, StepNumber, StepPlace, StepSex } from './questionSteps';
import { StepBody, type BodyErrors } from './StepBody';
import { o } from './styles';
import { equipFits } from './EquipPicker';
import { preload3D } from '../body/avatar3d/Avatar3D';
import { PressableScale } from '../../ui';
import { t as tx } from '../../i18n';

const BODY_PATH: StepKey[] = ['sex', 'age', 'height', 'weight', 'body', 'level', 'place', 'equip', 'days', 'food', 'focus'];
/** 계산 · 결과까지 합친 전체 단계 수(진행 막대 · STEP n / 13) */
const TOTAL_STEPS = 13;
/** 이보다 오래된 답은 이어 쓰지 않는다 — 체중이 달라졌을 수 있다 */
const SAVE_TTL_MS = 7 * 86_400_000;

export type FlowMode = 'first' | 'redo' | 'restart';

export function OnboardFlow({ mode }: { mode: FlowMode }) {
  useThemeMode();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, patchUser } = useAuthStore();
  const { setProfile, setPlan } = useAppStore();
  const savedProfile = useAppStore((s) => s.profile);
  const d = useOnboardDraft();
  const [idx, setIdx] = useState(0);
  const [bodyErr, setBodyErr] = useState<BodyErrors>({});
  const [loading, setLoading] = useState<string | null>(null);

  // 처음 열 때 한 번 채운다 — 다시 분석이면 저장된 프로필에서. O7 에서 돌아온 거면(resume) 입력 그대로
  useEffect(() => {
    const st = useOnboardDraft.getState();
    // O7 에서 돌아온 것(입력 중이던 초안)은 그대로. 홈 · MY 의 '허리 다시 재기'는 초안이 없으니 채우고 그 단계로
    if (st.resume && st.seeded) return;
    const resume = st.resume;
    if (mode === 'first' && st.seeded) return;
    if (mode !== 'first' && savedProfile) {
      st.reset({
        profile: { ...DEFAULT_PROFILE, ...savedProfile, goal: savedProfile.goal === 'habit' ? 'muscle' : savedProfile.goal },
        waist: savedProfile.waistCm ? String(savedProfile.waistCm) : '',
        // 처음부터 다시 하기는 목표를 새로 고른다
        pick: null,
        restart: mode === 'restart',
        resume,
      });
    } else {
      // 답하다가 앱이 꺼졌으면 그 질문부터 이어서
      const saved = mode === 'first' ? useAppStore.getState().onboardSave : null;
      if (saved && Date.now() - saved.at < SAVE_TTL_MS) {
        st.reset({ profile: { ...DEFAULT_PROFILE, ...saved.profile }, waist: saved.waist, resume });
        st.patch({ inbody: saved.inbody });
        setIdx(Math.max(0, Math.min(BODY_PATH.length - 1, saved.idx)));
        return;
      }
      // 첫 실행 인트로 끝에서 고른 몸(성별) — 첫 질문을 채우고 다음 질문(나이)부터(12/14, app/intro.tsx). 뒤로 가면 바꿀 수 있다
      const introSex = mode === 'first' ? takeIntroSex() : null;
      st.reset({ restart: mode === 'restart', resume, ...(introSex ? { profile: { ...DEFAULT_PROFILE, sex: introSex } } : {}) });
      if (introSex && !resume) setIdx(1);
    }
    // 화면이 열릴 때 한 번만 — 프로필이 바뀌었다고 입력 중인 값을 덮어쓰지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 처음 가입이면 답할 때마다 기기에 남긴다
  const saving = mode === 'first' && d.seeded && !user?.onboardingDone;
  useEffect(() => {
    if (!saving) return;
    useAppStore.getState().setOnboardSave({ at: Date.now(), idx, profile: d.profile, waist: d.waist, inbody: d.inbody });
  }, [saving, idx, d.profile, d.waist, d.inbody]);

  const path = BODY_PATH;
  const key = path[Math.min(idx, path.length - 1)];
  const total = TOTAL_STEPS;
  const [numErr, setNumErr] = useState<string | null>(null);

  // O7 "허리둘레를 넣으면 더 정확해져요" → O3 로 돌아온다
  useEffect(() => {
    if (!d.resume) return;
    const i = path.indexOf(d.resume);
    if (i >= 0) setIdx(i);
    d.patch({ resume: null });
  }, [d.resume, path, d]);

  // 3D 모델을 미리 읽어 둔다 — 숫자 입력(키패드)이 끝난 '현재 체형' 단계부터, 화면 전환이 끝난 뒤.
  // 첫 3D 표시(glb 파싱 · 텍스처)가 계산 화면에서 JS 를 몇 초 붙잡던 것(10/31 피드백 1절 "계산 21초")을 미리 치운다.
  const sex = d.profile.sex;
  const warm = idx >= path.indexOf('body');
  useEffect(() => {
    if (!warm || !sex) return;
    // RN 0.88 에서 InteractionManager 가 빠졌다 — 화면 전환 애니메이션(약 350ms)이 끝난 뒤에
    const t = setTimeout(() => preload3D(sex), 450);
    return () => clearTimeout(t);
  }, [warm, sex]);

  const accuracy = useMemo(() => draftAccuracy(d), [d]);
  // 현재 체형 카드 — 고른 적 없으면 넣어 둔 값(예전 초안 · 다시 계산)에서 짐작
  const way: BodyWay | null = d.bodyWay ?? (d.inbody.on ? 'inbody' : d.waist.trim() ? 'waist' : null);
  function pickWay(w: BodyWay) {
    setBodyErr({});
    if (w === 'inbody') d.patch({ bodyWay: w, inbody: { ...d.inbody, on: true } });
    else if (w === 'waist') d.patch({ bodyWay: w, inbody: { ...d.inbody, on: false } });
    else d.patch({ bodyWay: w, waist: '', inbody: { ...d.inbody, on: false } });
  }

  function go(delta: number) {
    setBodyErr({});
    setNumErr(null);
    setIdx((v) => Math.max(0, Math.min(path.length - 1, v + delta)));
  }

  function next() {
    // 빈 값만 보면 '1.75', '800', '-5' 가 통과해 BMI 235102 같은 값이 화면에 나간다
    if (key === 'age' || key === 'height' || key === 'weight') {
      const err = validateField(key, d.profile[key]);
      if (err) {
        setNumErr(err);
        return;
      }
    }
    if (key === 'body') {
      const e = validateBodyDraft(d);
      if (e.waist || e.bf || e.smm || e.date) {
        setBodyErr(e);
        return;
      }
      setBodyErr({});
      // 허리를 고르고 비워 둔 채 넘기면 '줄자가 없어요'와 같다 — 결과 화면에서 내 몸 맞추기를 펼친다
      if (way === 'waist' && !d.waist.trim()) d.patch({ bodyWay: 'none' });
    }
    if (key === 'focus') {
      const err = validateProfile(d.profile);
      if (err) {
        showAlert('입력 확인', err);
        return;
      }
      // 가입한 사용자(redo · restart)는 redo=1 — 뒤로 가기 · 빈 화면 처리가 홈 기준이 된다
      router.push(mode === 'first' ? '/project/analysis' : '/project/analysis?redo=1');
      return;
    }
    go(1);
  }

  const canNext = key === 'age' || key === 'height' || key === 'weight' ? !!String(d.profile[key]).trim()
    // 홈트는 기구를 하나라도(맨몸만 포함) 골라야 다음
    : key === 'equip' ? d.profile.env === 'gym' || equipFits('home', d.profile.equip)
    // 현재 체형은 카드 하나를 골라야 다음(세 번째 '줄자가 없어요'가 건너뛰기 역할)
    : key === 'body' ? way !== null
    : true;
  const isLastInput = key === 'focus';
  const num = idx + 1;
  const numStep = (k: 'age' | 'height' | 'weight', q: string, unit: string, ph: string, decimal: boolean, desc?: string) => (
    <StepNumber num={num} total={total} q={q} desc={desc} unit={unit} placeholder={ph} decimal={decimal}
      value={String(d.profile[k] ?? '')} error={numErr}
      onChange={(v) => { d.setProfile(k, v); setNumErr(null); }} onSubmit={next} />
  );

  return (
    <SafeAreaView style={o.root} edges={['top']}>
      {/* 안드로이드도 키패드만큼 줄인다 — 줄이지 않으면 키패드가 '다음' 버튼을 가린다(10/31 녹화 0:01) */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View
          style={o.progRow}
          accessibilityRole="progressbar"
          accessibilityLabel={tx('{num}단계, 전체 {total}단계', { num, total })}
          accessibilityValue={{ min: 1, max: total, now: num }}
        >
          {Array.from({ length: total }).map((_, i) => (
            <View key={i} style={[o.progBar, i <= idx && o.progOn]} />
          ))}
        </View>

        <ScrollView style={o.scroll} contentContainerStyle={o.scrollInner} keyboardShouldPersistTaps="handled">
          {key === 'sex' && <StepSex p={d.profile} update={d.setProfile} num={num} total={total} />}
          {key === 'age' && numStep('age', '나이를 알려주세요', '세', '25', false, '15세 이상부터 계산할 수 있어요.')}
          {key === 'height' && numStep('height', '키를 알려주세요', 'cm', '175', true)}
          {key === 'weight' && numStep('weight', '지금 체중을\n알려주세요', 'kg', '72', true, '아침 공복 체중이면 가장 정확해요.')}
          {key === 'body' && (
            <StepBody
              num={num}
              total={total}
              waist={d.waist}
              inbody={d.inbody}
              accuracy={accuracy}
              errors={bodyErr}
              mismatch={waistWarn(d)}
              onWaist={(v) => { d.patch({ waist: v }); setBodyErr({}); }}
              onInbody={(v) => { d.patch({ inbody: v }); setBodyErr({}); }}
              way={way}
              onWay={pickWay}
            />
          )}
          {key === 'level' && <StepLevel p={d.profile} update={d.setProfile} num={num} total={total} />}
          {key === 'place' && <StepPlace p={d.profile} update={d.setProfile} num={num} total={total} />}
          {key === 'equip' && <StepEquip p={d.profile} update={d.setProfile} num={num} total={total} onNext={next} />}
          {key === 'days' && <StepDays p={d.profile} update={d.setProfile} num={num} total={total} />}
          {key === 'food' && <StepFood p={d.profile} update={d.setProfile} num={num} total={total} />}
          {key === 'focus' && <StepFocus p={d.profile} update={d.setProfile} num={num} total={total} />}
        </ScrollView>

        <View style={[o.foot, { paddingBottom: Math.max(insets.bottom, 18) }]}>
          {idx > 0 || mode !== 'first' ? (
            <PressableScale style={o.backBtn} accessibilityRole="button"
              onPress={() => (idx > 0 ? go(-1) : router.back())}>
              <Text style={o.backTxt}>{idx > 0 ? '이전' : '닫기'}</Text>
            </PressableScale>
          ) : null}
          <PressableScale dimDisabled={false}
            style={[o.nextBtn, !canNext && o.btnOff]}
            disabled={!canNext}
            onPress={next}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canNext }}
          >
            <Text style={o.nextTxt}>{isLastInput ? '내 몸 계산하기' : key === 'body' && way === 'waist' && !d.waist.trim() ? '건너뛰기' : '다음'}</Text>
          </PressableScale>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
