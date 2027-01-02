/**
 * 온보딩에서 예전 그대로 쓰는 단계 — O1 기본 정보 · O4 환경·경력 · O5 식사 환경 · (습관 경로) 루틴 선택.
 * 화면 문구 · 검증은 예전 app/onboard.tsx 와 같다. 단계 번호만 바깥에서 받는다.
 */
import { createContext, useContext, useState } from 'react';
import {
  ActivityIndicator, StyleSheet, TextInput, View,
} from 'react-native';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import type { UserProfile } from '../../types';
import { PlanLock } from '../PlanMark';
import { SPLIT_ROUTINES, routineExCount } from '../../data/routines';
import { o } from './styles';
import { DaysPicker } from './DaysPicker';
import { PressableScale, PRESS_SCALE } from '../../ui';
import { getLang, isKoreaMarket, t } from '../../i18n';
import { useFieldChain } from '../../hooks/useFieldChain';

export type Update = <K extends keyof UserProfile>(k: K, v: UserProfile[K]) => void;

/** 채팅 온보딩(12/16) — 질문은 코치 말풍선이 말하니 단계 머리글(번호 · 질문)을 숨긴다 */
export const ChatMode = createContext(false);

export function StepHead({ num, total, q, desc }: { num: number; total: number; q: string; desc?: string }) {
  useThemeMode();
  const chat = useContext(ChatMode);
  if (chat) return null;
  return (
    <>
      {/* 화면 글자는 한국어만(브랜드 · WARNING 예외) — 'STEP' 영어 라벨을 뺐다(11/27 밤 점검, DAY → 일차와 같은 이유) */}
      <Text style={o.stepNum} accessibilityLabel={t('{total}단계 중 {num}단계', { total, num })}>{num} / {total}</Text>
      <Text style={o.q} accessibilityRole="header">{q}</Text>
      {desc ? <Text style={o.desc}>{desc}</Text> : null}
    </>
  );
}

export function Opt({ label, sub, on, onPress }: { label: string; sub?: string; on: boolean; onPress: () => void }) {
  useThemeMode();
  const chat = useContext(ChatMode);
  return (
    <PressableScale haptic="select" style={[o.opt, chat && o.optChat, on && o.optOn]} onPress={onPress}
      accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <View style={{ flex: 1 }}>
        <Text style={[o.optTxt, on && o.optTxtOn]}>{label}</Text>
        {sub ? <Text style={o.optSub}>{sub}</Text> : null}
      </View>
      <Text style={[o.optDot, on && o.optDotOn]}>{on ? '●' : '○'}</Text>
    </PressableScale>
  );
}

// ─── O1 기본 정보 ──────────────────────────────────────────────────────────
/**
 * 입력 다듬기(12/21) — 서버 규칙이 나이 4자 · 키 · 체중 6자까지만 받아, '175.555' 같은 긴 소수는 마지막 저장이
 * 거절되고 "연결을 확인" 안내만 반복됐다. 나이는 정수 3자리, 키 · 체중은 정수 3자리 + 소수 한 자리까지.
 */
const intOnly = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 3);
function oneDecimal(v: string): string {
  const [i = '', ...rest] = v.replace(',', '.').replace(/[^0-9.]/g, '').split('.');
  const head = i.slice(0, 3);
  return rest.length ? `${head}.${rest.join('').slice(0, 1)}` : head;
}

/** sexKnown = 첫 실행 인트로에서 이미 고른 성별 — 다시 묻지 않고 한 줄로만 보여 준다. 그림을 눌러도 골라지는 화면이라 잘못 눌렀으면 '바꾸기'로 연다(12/26 테스터) */
export function StepBasic({ p, update, num, total, sexKnown }: { p: UserProfile; update: Update; num: number; total: number; sexKnown?: boolean }) {
  useThemeMode();
  const chain = useFieldChain();
  const [askSex, setAskSex] = useState(!sexKnown);
  return (
    <View>
      <StepHead num={num} total={total} q={'기본 신체 정보를\n알려주세요'} desc="지금 몸을 계산하는 기준이 됩니다." />
      {askSex ? (
        <View style={o.grid2}>
          <Opt label="남성" on={p.sex === 'male'} onPress={() => update('sex', 'male')} />
          <Opt label="여성" on={p.sex === 'female'} onPress={() => update('sex', 'female')} />
        </View>
      ) : (
        <View style={o.known}>
          <Text style={o.knownLabel}>성별</Text>
          <Text style={o.knownVal}>{p.sex === 'male' ? '남성' : '여성'}</Text>
          <PressableScale haptic="select" style={o.knownBtn} hitSlop={{ left: 12, right: 12 }} onPress={() => setAskSex(true)}
            accessibilityRole="button" accessibilityLabel={t('성별 바꾸기')}>
            <Text style={o.textBtnTxt}>바꾸기</Text>
          </PressableScale>
        </View>
      )}

      <Text style={[o.label, !askSex && o.labelTight]}>나이</Text>
      <TextInput {...chain(0)} style={o.input} placeholder="25" placeholderTextColor={colors.muted} keyboardType="numeric" value={p.age}
        onChangeText={(v) => update('age', intOnly(v))} accessibilityLabel={t('나이')} />

      <View style={o.grid2}>
        <View style={{ flex: 1 }}>
          <Text style={o.label}>키 (cm)</Text>
          <TextInput {...chain(1)} style={o.input} placeholder="175" placeholderTextColor={colors.muted} keyboardType="decimal-pad" value={p.height}
            onChangeText={(v) => update('height', oneDecimal(v))} accessibilityLabel={t('키 (cm)')} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={o.label}>몸무게 (kg)</Text>
          <TextInput {...chain(2, true)} style={o.input} placeholder="72" placeholderTextColor={colors.muted} keyboardType="decimal-pad" value={p.weight}
            onChangeText={(v) => update('weight', oneDecimal(v))} accessibilityLabel={t('몸무게 (kg)')} />
        </View>
      </View>
      {/* 파운드로 적은 듯한 몸무게 — 154(파운드)를 치면 154kg 으로 넘어가 첫 계획이 통째로 틀렸다(12/31). 영어 화면에서만 */}
      {getLang() === 'en' && Number(p.height) >= 120 && Number(p.weight) / (Number(p.height) / 100) ** 2 >= 38
        ? <Text noTr style={o.warn} accessibilityLiveRegion="polite">{`Weight is in kg. If you meant ${p.weight} lb, that's ${Math.round((Number(p.weight) / 2.20462) * 10) / 10} kg.`}</Text> : null}
    </View>
  );
}

// ─── O4 환경 · 경력 ────────────────────────────────────────────────────────
export function StepEnv({ p, update, num, total }: { p: UserProfile; update: Update; num: number; total: number }) {
  useThemeMode();
  return (
    <View>
      <StepHead num={num} total={total} q={'어디서, 얼마나\n운동하나요?'} />
      <View style={o.grid2}>
        <Opt label="헬스장" on={p.env === 'gym'} onPress={() => update('env', 'gym')} />
        <Opt label="홈트레이닝" on={p.env === 'home'} onPress={() => update('env', 'home')} />
      </View>

      <Text style={o.label}>주당 운동 일수</Text>
      <DaysPicker value={p.days} onChange={(d) => update('days', d)} />

      <Text style={o.label}>운동 경력</Text>
      <Opt label="입문" sub="3개월 미만 · 머신과 기본 동작 위주" on={p.level === 1} onPress={() => update('level', 1)} />
      <Opt label="중급" sub="분할 운동 경험 있음" on={p.level === 2} onPress={() => update('level', 2)} />
      <Opt label="상급" sub="프리웨이트 메인" on={p.level === 3} onPress={() => update('level', 3)} />
    </View>
  );
}

// ─── O5 식사 환경 ──────────────────────────────────────────────────────────
export function StepFood({ p, update, num, total }: { p: UserProfile; update: Update; num: number; total: number }) {
  useThemeMode();
  return (
    <View>
      <StepHead num={num} total={total} q={'식사 환경을\n알려주세요'} desc="먹는 환경에 맞춰 식단을 짜요." />
      <Opt label="편의점 위주" on={p.food === 'convenience'} onPress={() => update('food', 'convenience')} />
      <Opt label="자취 · 직접 요리" on={p.food === 'self'} onPress={() => update('food', 'self')} />
      <Opt label="집밥" on={p.food === 'family'} onPress={() => update('food', 'family')} />
      <Opt label="외식이 잦음" on={p.food === 'out'} onPress={() => update('food', 'out')} />
      {/* 메뉴를 고를 수 없는 군인(1/2 회원 의견) — 한국어 화면에서만. 이미 고른 사람에게는 늘 보인다 */}
      {isKoreaMarket() || p.food === 'mess' ? <Opt label="부대 급식" sub="메뉴는 그대로, 밥 양과 PX로 맞춰요" on={p.food === 'mess'} onPress={() => update('food', 'mess')} /> : null}
      <Text style={o.label}>알레르기 · 제외할 음식 (선택)</Text>
      <TextInput style={o.input} placeholder={t('예: 유제품, 갑각류')} placeholderTextColor={colors.muted} value={p.allergy}
        onChangeText={(v) => update('allergy', v)} accessibilityLabel={t('알레르기 · 제외할 음식')} />
    </View>
  );
}

// ─── (습관 경로) 루틴 선택 — 예전 Step 5 ────────────────────────────────────
export function StepRoutine({
  num, total, recommendedId, canAI, place, loading, onPreset, onAI, onReco,
}: {
  num: number;
  total: number;
  /** null 이면 추천이 잠겨 있다 — 배지도 정렬도 걸지 않는다 */
  recommendedId: string | null;
  canAI: boolean;
  place: UserProfile['env'];
  loading: string | null;
  onPreset: (id: string) => void;
  onAI: () => void;
  onReco: () => void;
}) {
  useThemeMode();
  const list = [...SPLIT_ROUTINES].sort((a, b) => {
    if (recommendedId) {
      if (a.id === recommendedId) return -1;
      if (b.id === recommendedId) return 1;
    }
    return (a.place.includes(place) ? 0 : 1) - (b.place.includes(place) ? 0 : 1);
  });

  return (
    <View>
      <StepHead num={num} total={total} q="루틴을 선택하세요" desc="선택한 루틴이 내 플랜이 됩니다. 나중에 언제든 바꿀 수 있어요." />

      {/* 구독 전엔 잠긴 카드가 화면에서 가장 눈에 띄는 요소가 되지 않도록 고스트 스타일로 낮춘다 */}
      <PressableScale scaleTo={PRESS_SCALE.card} dimDisabled={false}
        style={[canAI ? r.aiCard : r.aiCardLocked, loading === 'ai' && o.btnOff]}
        onPress={onAI}
        disabled={!!loading}
        accessibilityRole="button"
        accessibilityLabel={canAI ? t('AI 맞춤 구성') : t('AI 맞춤 구성, PREMIUM · MAX 전용')}
      >
        {loading === 'ai' ? (
          <ActivityIndicator color={canAI ? colors.bg : colors.ink} />
        ) : (
          <>
            <View style={r.aiHead}>
              <Text style={canAI ? r.aiTitle : r.aiTitleLocked}>AI 맞춤 구성</Text>
              {!canAI && <PlanLock />}
            </View>
            <Text style={canAI ? r.aiSub : r.aiSubLocked}>
              {canAI ? '입력한 정보로 종목까지 직접 골라 드립니다' : '구독 기능입니다. 아래 루틴은 지금 바로 무료로 쓸 수 있어요'}
            </Text>
          </>
        )}
      </PressableScale>

      {!recommendedId && (
        <PressableScale dimDisabled={false} style={r.recoLock} onPress={onReco} disabled={!!loading}>
          <Text style={r.recoLockTxt}>내 조건에 맞는 루틴 추천받기</Text>
          <PlanLock />
        </PressableScale>
      )}

      <Text style={o.label}>루틴 라이브러리</Text>
      {list.map((x) => (
        <PressableScale scaleTo={PRESS_SCALE.card} dimDisabled={false}
          key={x.id}
          style={[r.rCard, !!recommendedId && x.id === recommendedId && r.rCardRec, loading === x.id && o.btnOff]}
          onPress={() => onPreset(x.id)}
          disabled={!!loading}
        >
          <View style={r.rHead}>
            <Text style={r.rName}>{x.name}</Text>
            {!!recommendedId && x.id === recommendedId && (
              <View style={r.recBadge}><Text style={r.recBadgeTxt}>추천</Text></View>
            )}
          </View>
          <Text style={r.rSub}>{x.subtitle}</Text>
          <View style={r.rMetaRow}>
            <Text style={r.rMeta}>{t('{length}개 데이', { length: x.days.length })}</Text>
            <Text style={r.rDot}>·</Text>
            <Text style={r.rMeta}>{t('{routineExCount}종목', { routineExCount: routineExCount(x) })}</Text>
            <Text style={r.rDot}>·</Text>
            <Text style={r.rMeta}>{x.place.includes('home') ? '홈트 가능' : '헬스장'}</Text>
          </View>
          {loading === x.id && <ActivityIndicator color={colors.mid} style={{ marginTop: 8 }} />}
        </PressableScale>
      ))}
    </View>
  );
}

const r = themed(() => StyleSheet.create({
  aiCard: {
    backgroundColor: colors.ink, borderRadius: 16, padding: 18,
    alignItems: 'center', marginTop: 4, minHeight: 78, justifyContent: 'center',
  },
  aiCardLocked: {
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2, borderRadius: 16,
    padding: 18, alignItems: 'center', marginTop: 4, minHeight: 78, justifyContent: 'center',
  },
  aiTitleLocked: { fontSize: 15, fontWeight: '700', color: colors.mid },
  aiSubLocked: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 18 },
  aiHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  aiTitle: { fontSize: 16, fontWeight: '800', color: colors.bg },
  aiSub: { fontSize: 12, color: colors.onAccentSub, marginTop: 4, lineHeight: 18 },
  recoLock: {
    gap: 6,
    backgroundColor: colors.panel2, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14,
    borderWidth: 1, borderColor: colors.line2, marginTop: 10,
  },
  recoLockTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
  rCard: {
    backgroundColor: colors.panel, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 10,
  },
  rCardRec: { borderColor: colors.line2, backgroundColor: colors.panel2 },
  rHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  recBadge: { backgroundColor: colors.panel3, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  recBadgeTxt: { fontSize: 10, fontWeight: '800', color: colors.ink, letterSpacing: 0.5 },
  rSub: { fontSize: 12, color: colors.muted, marginTop: 4 },
  rMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  rMeta: { fontSize: 11, color: colors.mid },
  rDot: { fontSize: 11, color: colors.muted },
}));
