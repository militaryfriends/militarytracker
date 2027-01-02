/**
 * 온보딩 — '밀프 코치'와 대화하듯 묻는다(12/16 채팅 온보딩, 필라이즈 벤치마크 2절). 세 곳이 같은 흐름을 쓴다.
 *  first   = 처음 가입
 *  redo    = 홈 "내 몸 계산하기" — 저장된 프로필로 채움
 *  restart = 마이 "온보딩 처음부터 다시 하기" — 거절해도 처음 가입처럼 루틴을 새로 정한다(draft.restart)
 *
 *  (건강 앱 연결 — 앱 · 처음 가입 · 아직 안 켰을 때만) → 기본 정보(성별 · 나이 · 키 · 체중 한 장, 인트로에서 고른 성별은 다시 안 묻고 한 줄로만) → 지금 몸(카드 3장) → 운동 경력
 *  → 장소 → 가진 기구 → 주 운동 일수(처음 가입이면 한 번에 쓸 수 있는 시간도) → (아픈 곳 — 처음 가입만) → 식사 환경 → 신경 쓰이는 부위
 *  → 계산 중(/project/analysis) → 지금 내 몸 → 프로젝트 카드
 *
 *  · 아픈 곳 · 시간(12/25)은 프로필이 아니라 운동 조절이 쓰는 자리(appStore.care, 기기에만)로 간다 — 마지막 질문을 넘길 때 옮긴다(flowPath.ts).
 *
 *  · 묻는 것 · 입력 범위 · 검증 · 이어 하기 · 엔진은 예전(질문 하나에 화면 하나)과 같고 껍데기만 대화다. 각 질문의 입력 칸은 예전 Step* 를 그대로 쓴다(ChatMode 로 머리글만 숨김).
 *  · 코치 말은 미리 쓴 문장을 답에 따라 고른다 — AI 호출 0회(온보딩 원칙 그대로).
 *  · 위 가운데 진행 고리(답한 질문 ÷ 전체). 답 말풍선의 연필을 누르면 그 질문으로 돌아가고, 고친 뒤에는 하던 질문으로 돌아온다.
 *  · 코치가 말하기 전 '…' 를 0.6초(동작 줄이기면 바로).
 *  '원하는 체형' 고르기는 없다 — 목표는 결과를 본 뒤 카드에서 고른다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { showAlert } from '../../utils/alert';
import { useAuthStore } from '../../stores/authStore';
import { useAppStore } from '../../stores/appStore';
import { useOnboardDraft, DEFAULT_PROFILE, fillDraft, type BodyWay, type StepKey } from '../../stores/onboardDraft';
import { takeIntroSex } from '../../stores/introStore';
import { askScrollY, onboardBack } from '../../utils/firstRunBack';
import { nativeRev, NATIVE_REV_SOCIAL } from '../../utils/nativeBuild';
import { effectiveWeight, validateField, validateProfile } from '../../utils/body';
import { projectNow } from '../body/progress';
import { carryOf, draftAccuracy, prevKept, staleSeedWaist, validateBodyDraft, waistWarn } from './draftInput';
import { ChatMode, StepBasic, StepFood } from './basicSteps';
import { StepDays, StepEquip, StepFocus, StepLevel, StepPain, StepPlace } from './questionSteps';
import { asksTime, flowPath, type FlowMode } from './flowPath';
import { jointWords } from '../../data/joints';
import { StepBody, type BodyErrors } from './StepBody';
import { o } from './styles';
import { equipFits } from './EquipPicker';
import { preload3D } from '../body/avatar3d/Avatar3D';
import { PressableScale, ProgressRing, haptic } from '../../ui';
import { t as tx } from '../../i18n';
import { kitSummary } from '../../data/equipment';
import { WEEK_LABEL, WEEK_ORDER } from '../../utils/nudge';
import { connectHealth, healthAllowed, healthKind, healthOn, healthProfile } from '../../services/health';
import { logoutUser } from '../../services/session';
import { googleWithoutApple } from '../../services/socialAuth';
import type { UserProfile } from '../../types';
import { TonePicker } from '../TonePicker';
import { coachTone, setCoachTone, type CoachTone } from '../../stores/coachTone';

/** 이보다 오래된 답은 이어 쓰지 않는다 — 체중이 달라졌을 수 있다 */
const SAVE_TTL_MS = 7 * 86_400_000;
const MARK = require('../../../assets/brand/m-mark.png');
const TYPING_MS = 600;

export type { FlowMode };

/** 코치가 묻는 말 — 예전 각 단계의 질문 · 설명과 같은 문장 */
const ASK: Partial<Record<StepKey, { q: string; desc?: string }>> = {
  // 키 · 성별 · 생일은 1.1.3(nativeRev 5) 권한부터 — 1.1.2 는 체중만 읽는다(약속한 걸 못 채우지 않게)
  health: { q: nativeRev() >= NATIVE_REV_SOCIAL ? '건강 앱을 연결하면 키 · 체중을 대신 채워 드려요.' : '건강 앱을 연결하면 체중을 대신 채워 드려요.', desc: '연결하지 않아도 직접 넣으면 돼요.' },
  basic: { q: '기본 정보부터 확인할게요.', desc: '지금 몸과 하루에 먹을 양을 계산하는 데 써요.' },
  body: { q: '지금 몸을 어떻게 알려주실래요?', desc: '하나를 골라 주세요. 나중에 내 정보에서 언제든 바꿀 수 있어요.' },
  level: { q: '운동 경력이 어느 정도인가요?', desc: '경력에 맞춰 세트 수와 강도가 달라져요.' },
  place: { q: '어디서 운동하나요?', desc: '있는 기구에 맞춰 운동을 골라 드려요.' },
  equip: { q: '가진 기구를 알려 주세요.', desc: '없는 기구가 필요한 운동은 루틴에 넣지 않아요.' },
  days: { q: '일주일에 며칠 운동할 수 있나요?', desc: '무리 없이 지킬 수 있는 날짜로 골라 주세요.' },
  pain: { q: '아픈 곳이 있나요?', desc: '없으면 그대로 넘어가세요. 있으면 그곳에 부담이 큰 종목을 피해서 짜요.' },
  food: { q: '평소 어떻게 드세요?', desc: '먹는 환경에 맞춰 식단을 짜요.' },
  focus: { q: '특히 신경 쓰이는 부위가 있나요?', desc: '선택 사항이에요. 루틴에 그 부위 보조 종목을 하나씩 더해요.' },
  tone: { q: '마지막으로, 제가 어떻게 말하면 편하세요?' },
};

/** 처음 가입한 사람에게 맨 먼저: 무엇을 왜 묻고, 끝나면 무엇을 받는지(12/29 대표 "처음은 좀 더 친절하게 설명해주자") */
const HELLO = { q: '반가워요. 몇 가지만 여쭤볼게요.', desc: '답해 주시면 지금 몸과 목표 몸을 3D로 보여 드리고, 맞는 운동과 먹을 양을 알려 드려요.' };

const LEVEL = ['입문', '중급', '상급'];
const FOOD: Record<UserProfile['food'], string> = { convenience: '편의점 위주', self: '자취 · 직접 요리', family: '집밥', out: '외식이 잦음', mess: '부대 급식' };
const FOCUS_LABEL: Record<string, string> = { chest: '가슴', back: '등', shoulders: '어깨', arms: '팔', abs: '복근 · 뱃살', legs: '하체 · 엉덩이' };

type DraftView = ReturnType<typeof useOnboardDraft.getState>;

/** 답 말풍선의 PT 요일 — 'PT 화 · 금' */
const ptDayNames = (w: (number | null)[]): string[] => {
  const on = WEEK_ORDER.filter((x) => w[x] != null).map((x) => tx(WEEK_LABEL[x]));
  return [`PT ${on[0]}`, ...on.slice(1)];
};

/** 처음 가입이면 며칠과 함께 한 번에 얼마나 할 수 있는지도 묻는다 */
/** PT 를 받는 사람에게는 혼자 하는 날만 묻는다 — 루틴은 그 수만큼 짠다(1/1) */
const ASK_DAYS_PT = { q: 'PT 빼고 혼자 운동하는 날은 일주일에 며칠인가요?', desc: '그 날 수만큼 루틴을 나눠 드려요.' };
const ASK_DAYS_TIME = { q: '일주일에 며칠, 한 번에 얼마나 운동할 수 있나요?', desc: '무리 없이 지킬 수 있는 만큼 골라 주세요.' };

/** 답 말풍선 — 고른 것을 한 줄로 */
function answerOf(key: StepKey, d: DraftView, healthNote: string | null): string {
  const p = d.profile;
  switch (key) {
    case 'health': return healthNote ? '연결했어요' : '직접 입력할게요';
    case 'basic': return tx('{sex} · {age}세 · {height}cm · {weight}kg', { sex: tx(p.sex === 'male' ? '남성' : '여성'), age: p.age, height: p.height, weight: p.weight });
    case 'body': {
      if (d.bodyWay === 'keep') return '지난 체크인에서 이어서 할게요';
      if (d.bodyWay === 'inbody' || (!d.bodyWay && d.inbody.on)) {
        return d.inbody.bf ? tx('인바디 · 체지방 {bf}%', { bf: d.inbody.bf }) : '인바디 결과가 있어요';
      }
      if (d.waist.trim()) return tx('허리 {waist}cm', { waist: d.waist.trim() });
      return '줄자가 없어요';
    }
    case 'level': return LEVEL[(p.level || 1) - 1] ?? '입문';
    case 'place': {
      const place = p.env === 'gym' ? '헬스장' : '홈트레이닝';
      return d.ptWeek ? [tx(place), ...ptDayNames(d.ptWeek)].join(' · ') : place;
    }
    case 'equip': return kitSummary(p);
    case 'days': return d.mins != null ? tx('주 {d}일 · 한 번에 {n}분', { d: p.days, n: d.mins }) : tx('주 {d}일', { d: p.days });
    case 'pain': return d.pain.length ? jointWords(d.pain) : '없어요';
    case 'food': return p.allergy?.trim() ? tx('{food} · 빼고 싶은 것 {allergy}', { food: tx(FOOD[p.food]), allergy: p.allergy.trim() }) : FOOD[p.food];
    case 'focus': return p.focus?.length ? p.focus.map((f) => tx(FOCUS_LABEL[f] ?? f)).join(' · ') : '없어요';
    case 'tone': {
      const tn = coachTone();
      return tx('{form} · {len}', { form: tx(tn.form === 'casual' ? '반말' : '존댓말'), len: tx(tn.len === 'short' ? '짧게' : '자세히') });
    }
    default: return '';
  }
}

/** 답한 뒤 코치 한 줄 — 앱이 실제로 하는 일만 말한다 */
function reactOf(key: StepKey, d: DraftView, healthNote: string | null): string | null {
  const p = d.profile;
  switch (key) {
    case 'health': return healthNote ?? '좋아요, 직접 넣어 주세요.';
    case 'basic': return '좋아요. 이 숫자로 지금 몸을 계산할게요.';
    case 'body':
      if (d.bodyWay === 'keep') return '좋아요. 지금까지 만든 몸에서 이어서 계산할게요.';
      if (d.bodyWay === 'inbody' || (!d.bodyWay && d.inbody.on)) return '인바디 숫자로 계산하면 가장 정확해요.';
      if (d.waist.trim()) return '허리가 있으면 체지방을 더 정확히 계산해요.';
      return '괜찮아요. 결과 화면에서 3D 몸을 보고 직접 맞출 수 있어요.';
    case 'level': return '경력에 맞춰 세트 수와 강도를 정할게요.';
    case 'place': return d.ptWeek ? '혼자 하는 날의 루틴을 짤게요. PT 받은 날은 운동한 부위만 알려 주세요.' : p.env === 'gym' ? '헬스장 기구로 루틴을 짤게요.' : '집에서 할 수 있는 종목으로 짤게요.';
    case 'days': return d.mins != null ? tx('주 {d}일로 나누고, 한 번에 {n}분 안에 끝나게 맞출게요.', { d: p.days, n: d.mins }) : tx('주 {d}일에 맞춰 루틴을 나눌게요.', { d: p.days });
    // 실제 규칙 그대로(todayFit) — 같은 부위의 다른 종목으로 바꾸고, 없으면 뺀다. 어디서 끄는지도 한 번 말한다
    case 'pain': return d.pain.length
      ? tx('{j}에 부담이 큰 종목은 다른 종목으로 바꾸고, 바꿀 종목이 없으면 뺄게요. 운동 조절에서 언제든 끌 수 있어요.', { j: jointWords(d.pain) })
      : '좋아요. 나중에 아픈 곳이 생기면 운동 조절에서 고르면 돼요.';
    case 'food': return '먹는 환경에 맞는 메뉴로 식단을 짤게요.';
    case 'focus': return '좋아요. 거의 다 왔어요.';
    default: return null;
  }
}

export function OnboardFlow({ mode }: { mode: FlowMode }) {
  useThemeMode();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const user = useAuthStore((st) => st.user);
  const savedProfile = useAppStore((s) => s.profile);
  const d = useOnboardDraft();
  // 건강 앱 연결 질문 — 앱 · 처음 가입 · 아직 안 켰을 때만(켜져 있으면 바로 채운다). 연동은 프리미엄부터라 무료 회원에게는 묻지 않는다(12/25)
  const [askHealth] = useState(() => mode === 'first' && !!healthKind && healthAllowed() && !healthOn(user?.uid));
  // 처음 가입이면 마지막에 코치 말투를 묻는다(12/16) — 다시 계산 · 처음부터 다시 하기에서는 묻지 않는다(코치 탭 › 말투)
  const path = useMemo<StepKey[]>(() => flowPath(mode, askHealth), [askHealth, mode]);
  const withTime = asksTime(mode);
  const [tone, setTone] = useState<CoachTone>(() => coachTone());
  const [idx, setIdx] = useState(0);
  /** 연필로 돌아갔을 때 돌아올 자리 */
  const [far, setFar] = useState(0);
  const [bodyErr, setBodyErr] = useState<BodyErrors>({});
  const [numErr, setNumErr] = useState<string | null>(null);
  const [typing, setTyping] = useState(!reduce);
  const [healthNote, setHealthNote] = useState<string | null>(null);
  const [healthBusy, setHealthBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const pushedAt = useRef(0);

  // 처음 열 때 한 번 채운다 — 다시 분석이면 저장된 프로필에서. O7 에서 돌아온 거면(resume) 입력 그대로
  useEffect(() => {
    const st = useOnboardDraft.getState();
    if (st.resume && st.seeded) return;
    const resume = st.resume;
    // 첫 질문에서 뒤로 가 성별을 다시 골랐다(12/29) — 적어 둔 답은 두고 성별만 바꾼다
    const takeRepick = () => {
      const again = takeIntroSex();
      if (again) { st.setProfile('sex', again); st.patch({ sexKnown: true }); }
    };
    if (mode === 'first' && st.seeded) {
      takeRepick();
      // 뒤로 가기로 화면이 다시 열렸으면(답은 초안에 그대로) 하던 질문 자리로 — 1번부터 다시 넘기지 않게(12/21 온보딩 검수 S3-1)
      const saved = useAppStore.getState().onboardSave;
      const at = saved?.key ? path.indexOf(saved.key as StepKey) : -1;
      if (at > 0) {
        setIdx(at);
        setFar(at);
      }
      return;
    }
    if (mode !== 'first' && savedProfile) {
      const waist0 = savedProfile.waistCm ? String(savedProfile.waistCm) : '';
      // 체중은 저장된 프로필 값(가입 · 지난 계산 때)이 아니라 지금 계산에 쓰는 체중(최근 기록)으로 채운다 —
      // 9개월 동안 64 → 52.5kg 로 뺀 사람이 '다음 몸 시작하기'를 누르면 64kg 이 채워져, 그대로 넘기면 시작 때 몸으로
      // 같은 프로젝트를 다시 시작하고 체중 기록도 64kg 으로 되돌아갔다(12/23 실사용 검수).
      // prev.weight 는 예전 값 그대로 — 2kg 이상 달라졌으면 미리 채운 허리를 비우고 예전 값을 알려 준다(staleSeedWaist)
      const st0 = useAppStore.getState();
      const mine = user ? st0.weights.filter((x) => x.userId === user.uid) : [];
      const nowKg = effectiveWeight(savedProfile, mine);
      const weight0 = nowKg?.src === 'trend' ? String(Math.round(nowKg.kg * 10) / 10) : savedProfile.weight;
      // 체크인한 적이 있으면 홈에 보이는 지금 몸에서 이어 간다. 허리 · 인바디를 다시 넣으러 온 길(resume)이면 미리 고르지 않는다
      const pj = st0.project;
      const at = pj && user && pj.userId === user.uid ? projectNow(pj, st0.checkins, st0.weights) : null;
      const carry = pj && at?.latest
        ? { sex: pj.input.sex, heightCm: pj.input.heightCm, bfPct: at.nowComp.bfPct, weightKg: at.nowComp.fmKg + at.nowComp.ffmKg, accuracy: at.nowComp.accuracy } : null;
      st.reset({
        carry,
        ...(carry && !resume ? { bodyWay: 'keep' as const } : {}),
        profile: { ...DEFAULT_PROFILE, ...savedProfile, weight: weight0, goal: savedProfile.goal === 'habit' ? 'muscle' : savedProfile.goal },
        waist: waist0,
        pick: null,
        restart: mode === 'restart',
        resume,
        ptWeek: st0.ptWeek,
        // 미리 채운 값 — 허리는 체중 · 성별이 바뀌면 비우고, 기구 · 빼고 싶은 음식은 '지난번 값'이라고 알린다(12/22 실기기 S2)
        prev: {
          sex: savedProfile.sex, weight: savedProfile.weight ?? '', waist: waist0,
          equip: Array.isArray(savedProfile.equip) ? [...savedProfile.equip] : null, allergy: savedProfile.allergy ?? '',
        },
      });
    } else {
      // 답하다가 앱이 꺼졌으면 그 질문부터 이어서
      const saved = mode === 'first' ? useAppStore.getState().onboardSave : null;
      if (saved && Date.now() - saved.at < SAVE_TTL_MS) {
        fillDraft(saved, resume);
        takeRepick();
        const was = saved.key ? path.indexOf(saved.key as StepKey) : -1;
        // 시간 · 아픈 곳을 묻기 전에 저장한 답(pain 칸이 없다)이 그 뒤 질문에서 멈춰 있으면 '며칠'부터 다시 — 두 질문을 건너뛰지 않게
        const days = path.indexOf('days');
        const at = saved.pain === undefined && was > days ? days : was;
        const i = at >= 0 ? at : Math.min(path.length - 1, path.indexOf('basic'));
        setIdx(i);
        setFar(i);
        return;
      }
      // 첫 실행 인트로 끝에서 고른 몸(성별)은 이어받고 다시 묻지 않는다(12/14 · 12/26, app/intro.tsx)
      const introSex = mode === 'first' ? takeIntroSex() : null;
      st.reset({ restart: mode === 'restart', resume, ...(introSex ? { profile: { ...DEFAULT_PROFILE, sex: introSex }, sexKnown: true } : {}) });
      // 이미 켜 둔 건강 앱이 있으면 묻지 않고 채운다
      if (mode === 'first' && healthOn(user?.uid)) fillFromHealth(false).catch(() => {});
    }
    // 화면이 열릴 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = path[Math.min(idx, path.length - 1)];

  // 지금 몸 질문에 오면 — 다시 하기로 미리 채운 허리가 바뀐 체중 · 성별과 안 맞을 수 있으면 비우고 예전 값을 알린다(12/22 실기기 S2)
  useEffect(() => {
    if (key !== 'body') return;
    const st = useOnboardDraft.getState();
    if (staleSeedWaist(st)) st.patch({ waist: '', oldWaist: st.prev?.waist ?? null });
    // 앞 질문에서 키 · 성별 · 체중을 크게 고쳤으면 이어 갈 수 없다 — 다시 고르게 한다
    if (st.bodyWay === 'keep' && !carryOf(st)) st.patch({ bodyWay: null });
  }, [key]);

  // 처음 가입이면 답할 때마다 기기에 남긴다
  const saving = mode === 'first' && d.seeded && !user?.onboardingDone;
  useEffect(() => {
    if (!saving) return;
    useAppStore.getState().setOnboardSave({ at: Date.now(), idx, key, profile: d.profile, waist: d.waist, inbody: d.inbody, bodyWay: d.bodyWay === 'keep' ? null : d.bodyWay ?? null, pain: d.pain, mins: d.mins, ptWeek: d.ptWeek, sexKnown: d.sexKnown });
  }, [saving, idx, key, d.profile, d.waist, d.inbody, d.bodyWay, d.pain, d.mins, d.ptWeek, d.sexKnown]);

  // O7 "허리둘레를 넣으면 더 정확해져요" → 지금 몸 질문으로 돌아온다
  useEffect(() => {
    if (!d.resume) return;
    const r = d.resume === 'sex' || d.resume === 'age' || d.resume === 'height' || d.resume === 'weight' ? 'basic' : d.resume;
    const i = path.indexOf(r);
    if (i >= 0) {
      setIdx(i);
      setFar((f) => Math.max(f, i));
    }
    d.patch({ resume: null });
  }, [d.resume, path, d]);

  // 코치가 말하기 전 '…' — 질문이 바뀔 때마다
  useEffect(() => {
    if (reduce) return;
    setTyping(true);
    const tm = setTimeout(() => setTyping(false), TYPING_MS);
    return () => clearTimeout(tm);
  }, [idx, reduce]);

  // 새 질문이 보이게 — 보통은 맨 아래로. 지금 질문(말풍선 + 입력)이 화면보다 길면 질문 말풍선이 맨 위에 오게 멈춘다
  // (끝까지 내리면 질문이 위로 잘려 위아래로 스크롤해야 했다, 12/17)
  const block = useRef({ y: 0, h: 0 });
  const viewH = useRef(0);
  const reveal = (animated: boolean) => {
    // 처음 들어온 화면은 인사부터 — 작은 폰에서 맨 아래로 내리면 인사가 위로 잘린다
    if (mode === 'first' && idx === 0 && far === 0) { scroll.current?.scrollTo({ y: 0, animated: false }); return; }
    const { y, h } = block.current;
    const top = askScrollY({ y, h, view: viewH.current, later: far - idx - 1 });
    if (top !== null) scroll.current?.scrollTo({ y: top, animated });
    else scroll.current?.scrollToEnd({ animated });
  };
  useEffect(() => {
    const tm = setTimeout(() => reveal(!reduce), typing ? 60 : 160);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, typing, reduce]);

  // 3D 모델을 미리 읽어 둔다 — 기본 정보가 끝난 '지금 몸' 질문부터, 화면 전환이 끝난 뒤
  const sex = d.profile.sex;
  const warm = idx >= path.indexOf('body');
  useEffect(() => {
    if (!warm || !sex) return;
    const tm = setTimeout(() => preload3D(sex), 450);
    return () => clearTimeout(tm);
  }, [warm, sex]);

  const accuracy = useMemo(() => draftAccuracy(d), [d]);
  const way: BodyWay | null = d.bodyWay ?? (d.inbody.on ? 'inbody' : d.waist.trim() ? 'waist' : null);
  function pickWay(w: BodyWay) {
    setBodyErr({});
    if (w === 'inbody') d.patch({ bodyWay: w, inbody: { ...d.inbody, on: true } });
    else if (w === 'keep') d.patch({ bodyWay: w, inbody: { ...d.inbody, on: false } });
    else if (w === 'waist') d.patch({ bodyWay: w, inbody: { ...d.inbody, on: false } });
    else d.patch({ bodyWay: w, waist: '', inbody: { ...d.inbody, on: false } });
  }

  /** 건강 앱 값으로 기본 정보를 미리 채운다 — 화면에서 확인해야 넘어간다 */
  async function fillFromHealth(say: boolean): Promise<void> {
    const hp = await healthProfile(useAuthStore.getState().user?.uid);
    if (!hp) {
      if (say) setHealthNote('가져올 기록이 없었어요. 직접 넣어 주세요.');
      return;
    }
    const st = useOnboardDraft.getState();
    const got: string[] = [];
    if (hp.sex && !st.sexKnown) st.setProfile('sex', hp.sex); // 인트로에서 직접 고른 성별이 먼저다
    if (hp.birthYear) {
      const age = new Date().getFullYear() - hp.birthYear;
      if (age >= 14 && age <= 90) st.setProfile('age', String(age));
    }
    if (hp.heightCm) {
      const h = Math.round(hp.heightCm * 10) / 10;
      st.setProfile('height', String(h));
      got.push(tx('키 {h}cm', { h }));
    }
    // 1년 안의 체중만 — 오래된 값은 지금 몸과 다를 수 있다
    if (hp.weight && Date.now() - Date.parse(hp.weight.at) < 365 * 86_400_000) {
      const w = Math.round(hp.weight.kg * 10) / 10;
      st.setProfile('weight', String(w));
      got.push(tx('체중 {w}kg', { w }));
    }
    if (say) {
      setHealthNote(got.length
        ? tx('{got}을 가져왔어요. 다음 칸에서 맞는지 확인해 주세요.', { got: got.join(' · ') })
        : '연결했어요. 키 · 체중 기록은 없어서 직접 넣어 주세요.');
    }
  }

  async function onHealth(connect: boolean) {
    if (healthBusy) return;
    if (!connect) {
      setHealthNote(null);
      advance();
      return;
    }
    const uid = user?.uid;
    if (!uid) return advance();
    setHealthBusy(true);
    try {
      const r = await connectHealth(uid);
      if (r === 'ok') {
        haptic.success();
        await fillFromHealth(true);
      } else {
        setHealthNote(r === 'install' || r === 'update'
          ? 'Health Connect를 먼저 설치하거나 업데이트해야 해요. 지금은 직접 넣어 주세요.'
          : '연결하지 않았어요. 직접 넣어 주세요. 나중에 설정 › 연결에서 켤 수 있어요.');
      }
    } finally {
      setHealthBusy(false);
      advance();
    }
  }

  function advance() {
    setBodyErr({});
    setNumErr(null);
    // 연필로 돌아왔으면 하던 질문으로. 장소를 고쳤으면 기구는 다시 묻는다
    let n = far > idx ? far : idx + 1;
    if (key === 'place' && far > idx) n = path.indexOf('equip');
    n = Math.min(path.length - 1, n);
    setFar((f) => Math.max(f, n));
    setIdx(n);
  }

  // 안드로이드 뒤로 가기 = 이전 질문(12/21) — 화면 밖(기능 슬라이드)으로 나갔다가 1번 질문부터 다시 시작됐다
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    const to = onboardBack(mode === 'first', idx);
    if (to === 'prev') edit(idx - 1);
    // 처음 가입의 첫 질문 — 성별 고르기로(12/29). 답은 기기에 남아 있어(onboardSave) 다시 고르고 오면 그대로 이어진다
    if (to === 'intro') router.replace('/intro' as never);
    return to !== 'pop';
  };
  // 이 화면이 앞에 있을 때만 — 위에 계산 · 결과 화면이 쌓여 있으면 그 화면의 뒤로 가기를 가로채지 않는다
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []));

  function edit(i: number) {
    haptic.select();
    setBodyErr({});
    setNumErr(null);
    setFar((f) => Math.max(f, idx));
    setIdx(i);
  }

  function next() {
    if (key === 'basic') {
      // 빈 값만 보면 '1.75', '800', '-5' 가 통과해 BMI 235102 같은 값이 화면에 나간다
      for (const k of ['age', 'height', 'weight'] as const) {
        const err = validateField(k, d.profile[k]);
        if (err) {
          setNumErr(err);
          haptic.warn();
          return;
        }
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
    if (key === 'tone') setCoachTone(tone);
    if (idx === path.length - 1) {
      const err = validateProfile(d.profile);
      if (err) {
        showAlert('입력 확인', err);
        return;
      }
      // 빠르게 두 번 누르면 계산 화면이 두 장 쌓이고 분석이 두 건 저장됐다(12/21) — 잠깐 막는다
      if (Date.now() - pushedAt.current < 1500) return;
      pushedAt.current = Date.now();
      // 아픈 곳 · 시간은 운동 조절이 쓰는 자리로 — 계산 화면부터 홈 · 운동 탭 · 운동 화면이 같은 값을 읽는다. 돌아와 고치면 다시 옮긴다
      if (path.includes('pain')) useAppStore.getState().applyOnboard({ pain: d.pain, mins: withTime ? d.mins : null });
      // PT 요일은 다시 하기에서도 묻는다(장소와 같은 화면) — 지금 값으로 채워 두었다가 고친 대로 옮긴다
      useAppStore.getState().setPtWeek(d.ptWeek);
      // 가입한 사용자(redo · restart)는 redo=1 — 뒤로 가기 · 빈 화면 처리가 홈 기준이 된다
      router.push(mode === 'first' ? '/project/analysis' : '/project/analysis?redo=1');
      return;
    }
    haptic.tap();
    advance();
  }

  const canNext = key === 'basic' ? !!(d.profile.age.trim() && d.profile.height.trim() && d.profile.weight.trim())
    : key === 'equip' ? d.profile.env === 'gym' || equipFits('home', d.profile.equip)
    : key === 'body' ? way !== null
    : true;
  // 못 넘어가는 까닭은 버튼이 직접 말한다 — 흐려지기만 하면 무엇이 빠졌는지 알 수 없었다(12/25)
  const need = canNext ? null
    : key === 'basic' ? (!d.profile.age.trim() ? '나이를 적어 주세요' : !d.profile.height.trim() ? '키를 적어 주세요' : '몸무게를 적어 주세요')
    : key === 'equip' ? '있는 기구를 골라 주세요'
    : '하나를 골라 주세요';
  const isLast = idx === path.length - 1;
  // 진행 = 답한 질문 ÷ (질문 + 계산 · 결과 두 장면)
  const total = path.length + 2;
  const pct = Math.round((idx / total) * 100);
  const num = idx + 1;

  const sheet = (k: StepKey) => {
    switch (k) {
      case 'health':
        return (
          <View style={{ gap: 10 }}>
            <PressableScale style={c.choiceMain} onPress={() => onHealth(true)} disabled={healthBusy} accessibilityRole="button">
              <Ionicons name="heart-outline" size={18} color={colors.bg} />
              <Text style={c.choiceMainTxt}>{healthBusy ? '연결하는 중…' : '건강 앱 연결하기'}</Text>
            </PressableScale>
            <PressableScale style={c.choice} onPress={() => onHealth(false)} disabled={healthBusy} accessibilityRole="button">
              <Text style={c.choiceTxt}>직접 입력할게요</Text>
            </PressableScale>
          </View>
        );
      case 'basic':
        return (
          <>
            <StepBasic p={d.profile} update={(kk, v) => { d.setProfile(kk, v); setNumErr(null); }} num={num} total={total} sexKnown={d.sexKnown} />
            {numErr ? <Text style={o.err}>{numErr}</Text> : null}
          </>
        );
      case 'body':
        return (
          <StepBody num={num} total={total} waist={d.waist} oldWaist={d.oldWaist} inbody={d.inbody} accuracy={accuracy} errors={bodyErr} mismatch={waistWarn(d)}
            onWaist={(v) => { d.patch({ waist: v }); setBodyErr({}); }} onInbody={(v) => { d.patch({ inbody: v }); setBodyErr({}); }}
            way={way} onWay={pickWay} carry={carryOf(d)} />
        );
      case 'level': return <StepLevel p={d.profile} update={d.setProfile} num={num} total={total} />;
      case 'place': return <StepPlace p={d.profile} update={d.setProfile} num={num} total={total} ptWeek={d.ptWeek} onPtWeek={(w) => d.patch({ ptWeek: w })} />;
      case 'equip':
        return (
          <>
            <StepEquip p={d.profile} update={d.setProfile} num={num} total={total} onNext={next} />
            {prevKept(d, 'equip') ? <Text style={o.warn}>지난번에 고른 기구가 그대로 골라져 있어요. 지금과 다르면 바꿔 주세요.</Text> : null}
          </>
        );
      case 'days': return <StepDays p={d.profile} update={d.setProfile} num={num} total={total} {...(withTime ? { mins: d.mins, onMins: (m: number | null) => d.patch({ mins: m }) } : {})} />;
      case 'pain': return <StepPain pain={d.pain} onChange={(v) => d.patch({ pain: v })} num={num} total={total} />;
      case 'food':
        return (
          <>
            <StepFood p={d.profile} update={d.setProfile} num={num} total={total} />
            {prevKept(d, 'allergy') ? <Text style={o.warn}>빼고 싶은 음식은 지난번에 적은 값이에요. 지금도 맞는지 확인해 주세요.</Text> : null}
          </>
        );
      case 'focus': return <StepFocus p={d.profile} update={d.setProfile} num={num} total={total} />;
      case 'tone': return <TonePicker value={tone} onChange={setTone} />;
      default: return null;
    }
  };

  // 버튼을 잘못 눌러 빈 새 계정으로 들어온 사람이 나가는 길(12/28) — 로그아웃은 설정에만 있어서, 온보딩을 끝내기 전에는 갇혔다.
  // 첫 화면으로 간다: 로그아웃하면 라우팅 가드도 첫 화면을 여는데, 다른 곳으로 보내면 두 화면이 번갈아 열린다
  // 아이폰에서 Apple로 가입한 사람이 애플 버튼이 없는 기기에서 구글을 눌렀을 수도 있다 — 그 계정을 여는 길을 여기서 말해 준다
  const otherAccount = () => showAlert('다른 계정으로 로그인할까요?', [
    tx('지금 계정에서는 로그아웃돼요.'),
    googleWithoutApple() ? tx('아이폰에서 Apple로 가입하셨다면, 그 아이폰의 내 몸 › 설정에서 비밀번호를 만든 뒤 이메일로 로그인해 주세요.') : '',
  ].filter(Boolean).join('\n\n'), [
    { text: '취소', style: 'cancel' },
    {
      text: '로그아웃',
      onPress: () => {
        logoutUser()
          .then(() => { useAppStore.getState().resetAll(); router.replace('/welcome' as never); })
          .catch(() => showAlert('오류', '로그아웃에 실패했습니다. 네트워크를 확인해주세요.'));
      },
    },
  ]);

  const askOf = (k: StepKey) => (k === 'days' && d.ptWeek ? ASK_DAYS_PT : k === 'days' && withTime ? ASK_DAYS_TIME : ASK[k]);
  const ask = askOf(key);
  const done = path.slice(0, idx);
  // 연필로 돌아간 동안에도 뒤의 답은 그대로 보인다(고치는 질문만 아래에 열린다)
  const later = far > idx ? path.slice(idx + 1, far) : [];

  return (
    <SafeAreaView style={o.root} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={c.head}>
          <PressableScale style={c.close} hitSlop={10} accessibilityRole="button" accessibilityLabel={tx(idx > 0 ? '이전 질문' : mode === 'first' ? '뒤로' : '닫기')}
            onPress={() => { if (!backRef.current()) router.back(); }}>
            <Ionicons name={idx > 0 || mode === 'first' ? 'chevron-back' : 'close'} size={22} color={colors.mid} />
          </PressableScale>
          <View style={c.ringBox} accessibilityRole="progressbar" accessibilityLabel={tx('{pct}% 진행', { pct })}
            accessibilityValue={{ min: 0, max: 100, now: pct }}>
            <ProgressRing size={52} stroke={4} progress={idx / total} color={colors.red} />
            {/* 가운데는 로고(12/23 대표 — 줄임말 글자 대신). 흰 M 그림에 모드 글자색을 입힌다 */}
            <View style={c.ringIn}><Image source={MARK} style={[c.coachMark, { tintColor: colors.ink }]} resizeMode="contain" accessible={false} /></View>
          </View>
          <Text style={c.pct}>{pct}%</Text>
        </View>

        <ScrollView ref={scroll} style={o.scroll} contentContainerStyle={c.chat} keyboardShouldPersistTaps="handled"
          onLayout={(e) => { viewH.current = e.nativeEvent.layout.height; }}>
          {mode === 'first' ? <CoachBubble text={HELLO.q} sub={HELLO.desc} /> : null}
          {done.map((k, i) => (
            <View key={k}>
              <CoachBubble text={askOf(k)?.q ?? ''} />
              <AnswerBubble text={answerOf(k, d, healthNote)} onEdit={k === 'health' ? undefined : () => edit(i)} />
              {reactOf(k, d, healthNote) ? <CoachBubble text={reactOf(k, d, healthNote)!} small /> : null}
            </View>
          ))}

          <View key={`ask-${key}`} onLayout={(e) => {
            const { y, height } = e.nativeEvent.layout;
            const grew = height > block.current.h + 4;
            block.current = { y, h: height };
            // 고른 답으로 입력이 펼쳐지면(허리 칸 · 작은 헬스장 기구) 그만큼 따라 내린다
            if (grew && !typing) reveal(!reduce);
          }}>
            {typing ? <Typing /> : (
              <Animated.View entering={reduce ? undefined : FadeInDown.duration(260)}>
                <CoachBubble text={ask?.q ?? ''} sub={ask?.desc} />
                <View style={c.sheet}>
                  <ChatMode.Provider value>{sheet(key)}</ChatMode.Provider>
                </View>
              </Animated.View>
            )}
          </View>

          {later.map((k) => (
            <View key={`later-${k}`} style={{ opacity: 0.45 }}>
              <CoachBubble text={askOf(k)?.q ?? ''} />
              <AnswerBubble text={answerOf(k, d, healthNote)} />
            </View>
          ))}

          {mode === 'first' && idx === 0 && !typing ? (
            <PressableScale style={c.other} haptic="select" onPress={otherAccount} accessibilityRole="button">
              <Text style={c.otherTxt}>다른 계정으로 로그인</Text>
            </PressableScale>
          ) : null}
        </ScrollView>

        {key === 'health' ? null : (
          <View style={[o.foot, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <PressableScale dimDisabled={false} style={[o.nextBtn, c.next, need && c.nextNeed]} disabled={!!need || typing} onPress={next}
              accessibilityRole="button" accessibilityState={{ disabled: !!need }}>
              <Text style={[o.nextTxt, need && c.nextNeedTxt]}>
                {need && !typing ? need
                  : isLast ? '내 몸 계산하기'
                  : far > idx ? '고쳤어요'
                  : key === 'basic' ? '맞아요'
                  : key === 'body' && way === 'waist' && !d.waist.trim() ? '건너뛰기'
                  : key === 'pain' && !d.pain.length ? '없어요'
                  : '다음'}
              </Text>
            </PressableScale>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function CoachBubble({ text, sub, small }: { text: string; sub?: string; small?: boolean }) {
  useThemeMode();
  return (
    <View style={c.coachRow}>
      <View style={[c.coachBubble, small && c.coachSmall]}>
        <Text style={c.coachTxt}>{text}</Text>
        {sub ? <Text style={c.coachSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function AnswerBubble({ text, onEdit }: { text: string; onEdit?: () => void }) {
  useThemeMode();
  return (
    <View style={c.answerRow}>
      {onEdit ? (
        <PressableScale onPress={onEdit} hitSlop={10} style={c.pencil} accessibilityRole="button" accessibilityLabel={tx('{text} 고치기', { text: tx(text) })}>
          <Ionicons name="pencil" size={14} color={colors.muted} />
        </PressableScale>
      ) : null}
      <View style={c.answer}><Text style={c.answerTxt}>{text}</Text></View>
    </View>
  );
}

function Typing() {
  useThemeMode();
  return (
    <Animated.View entering={FadeIn.duration(120)} style={c.coachRow} accessibilityLabel={tx('코치가 입력 중')}>
      <View style={[c.coachBubble, c.typing]}>
        <Text style={c.dots}>• • •</Text>
      </View>
    </Animated.View>
  );
}

const c = themed(() => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringBox: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  ringIn: { position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center' },
  coachMark: { width: 34, height: 34 },
  pct: { width: 40, textAlign: 'right', fontSize: 12.5, fontWeight: '700', color: colors.muted },
  chat: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 24, gap: 2 },
  coachRow: { flexDirection: 'row', marginTop: 8 },
  coachBubble: {
    maxWidth: '88%', backgroundColor: colors.panel2, borderRadius: 18, borderTopLeftRadius: 6,
    paddingHorizontal: 14, paddingVertical: 11,
  },
  coachSmall: { paddingVertical: 9 },
  coachTxt: { fontSize: 15.5, lineHeight: 22, color: colors.ink, fontWeight: '600' },
  coachSub: { marginTop: 4, fontSize: 13, lineHeight: 18, color: colors.muted },
  typing: { paddingVertical: 9 },
  dots: { fontSize: 14, letterSpacing: 2, color: colors.muted },
  answerRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 8 },
  answer: { maxWidth: '78%', backgroundColor: colors.ink, borderRadius: 18, borderTopRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  answerTxt: { fontSize: 14.5, lineHeight: 20, color: colors.bg, fontWeight: '600' },
  pencil: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  sheet: { marginTop: 10, backgroundColor: colors.panel, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: 12 },
  next: { borderRadius: 27, height: 54, paddingVertical: 0, justifyContent: 'center' },
  nextNeed: { backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2 },
  nextNeedTxt: { color: colors.mid },
  choiceMain: { height: 52, borderRadius: 26, backgroundColor: colors.ink, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  choiceMainTxt: { fontSize: 15.5, fontWeight: '700', color: colors.bg },
  choice: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  choiceTxt: { fontSize: 14.5, fontWeight: '600', color: colors.mid },
  other: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, marginTop: 14 },
  otherTxt: { fontSize: 13, color: colors.muted, textDecorationLine: 'underline' },
}));
