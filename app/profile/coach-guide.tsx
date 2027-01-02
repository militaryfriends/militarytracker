/**
 * AI 코치 활용법(12/15 클라이언트 요청) — 코치 탭 오른쪽 위 '활용법'에서 연다(구독 전에도 보인다).
 * 코치가 실제로 보는 것(functions/src/coach/context.ts) · 잘 답하는 질문 · 하지 않는 것을 있는 그대로 적는다.
 * 예시 질문을 누르면 코치 탭 입력칸에 채워진다(보내지는 않는다).
 * 코치가 읽는 자료를 바꾸면(context.ts) 이 화면의 '코치가 보는 것'도 같이 고친다.
 */
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, PRESS_SCALE } from '../../src/ui';
import { Screen, TopBar, SectionLabel, useSafeBack } from '../../src/components/ui';
import { COACH_PER_DAY } from '../../src/config/entitlements';
import { t } from '../../src/i18n';
import { useAuthStore } from '../../src/stores/authStore';
import { dietDays, useDietPref } from '../../src/services/coachDiet';

const SEES = [
  '내 정보: 키 · 체중 · 목표 · 운동 장소 · 가진 기구 · 신경 쓰이는 부위',
  '내 루틴: 날마다 할 운동과 내가 정한 세트 수 · 무게 · 횟수',
  '운동 기록: 최근 8주의 세트 · 무게 · 횟수. 종목을 물으면 그 종목은 처음 기록부터',
  '체중 기록과 추세, 인바디 · 허리둘레(넣은 경우)',
  '내 변화 프로젝트 · 4주 체크인 결과',
  '코치가 기억한 것: 대화에서 말한 아픈 곳 · 못 먹는 음식 · 운동할 수 있는 시간',
];

/** '코치가 식단 기록 보기'를 켠 회원에게만(12/25) */
const SEES_WEEK = '먹은 것 기록: 오늘과 지난 7일의 칼로리 · 단백질 · 나트륨 합계(음식 이름은 빼고)';
const SEES_DIET = '먹은 것 기록: 오늘과 지난 4주의 칼로리 · 단백질 · 나트륨 합계(음식 이름은 빼고)';

const ASK: { title: string; qs: string[] }[] = [
  { title: '루틴 바꾸기', qs: ['벤치프레스 5세트로 늘려 줘', '다음 주 일요일까지는 집에서 푸시업 · 스쿼트만 할게', '주 4일로 루틴 새로 짜 줘'] },
  { title: '운동', qs: ['벤치프레스 무게 언제 올려요?', '오늘 하체 루틴 대신 할 만한 거 있어?', '무릎이 안 좋은데 스쿼트 대신 뭐 해요?'] },
  { title: '식단', qs: ['점심에 김치찌개 백반 먹었어요. 저녁은 뭐 먹을까요?', '편의점에서 단백질 30g 채우려면?', '운동 후에 뭐 먹을까?'] },
  { title: '진행 · 의욕', qs: ['이번 달 잘하고 있어요?', '체중이 2주째 그대로예요', '운동하기 너무 싫은 날은 어떻게 해요?'] },
];

const TIPS = [
  '"많이 먹었어요"보다 "치킨 반 마리 먹었어요"처럼 구체적으로 말하면 정확한 카드를 받아요.',
  '루틴을 바꿔 달라고 하면 답 아래에 바뀌는 것이 보여요. 누르기 전에는 아무것도 바뀌지 않고, 누른 뒤에도 되돌릴 수 있어요.',
  '아픈 곳 · 못 먹는 음식 · 운동 가능한 시간은 한 번 말하면 기억해요. 코치 탭 오른쪽 위 ⋯ 에서 보고 지울 수 있어요.',
  '먹은 것을 말하면 칼로리 카드로 답해요. 카드 숫자는 식품표로 계산한 어림값이에요.',
];

export default function CoachGuideScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/tabs/coach');
  const uid = useAuthStore((x) => x.user?.uid);
  const sees = useDietPref(uid) === 'yes' ? [...SEES, dietDays(uid) > 7 ? SEES_DIET : SEES_WEEK] : SEES;

  const ask = (q: string) => router.navigate({ pathname: '/tabs/coach', params: { ask: q } } as never);

  return (
    <Screen>
      <TopBar title="AI 코치 활용법" onBack={goBack} />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <Text style={s.lead}>
          코치는 내 기록을 읽고 답해요. 하루 칼로리 · 목표 같은 숫자는 앱이 계산한 값을 그대로 쓰고, 코치가 지어내지 않아요.
        </Text>

        <SectionLabel style={s.sec}>코치가 보는 것</SectionLabel>
        <View style={s.card}>
          {sees.map((x) => (
            <View key={x} style={s.li}>
              <View style={s.dot} />
              <Text style={s.liTxt}>{x}</Text>
            </View>
          ))}
          <Text style={s.small}>{Platform.OS === 'ios' ? t('이메일 · 닉네임, Apple 건강에서 가져온 기록은 보내지 않아요.') : Platform.OS === 'android' ? t('이메일 · 닉네임, Health Connect에서 가져온 기록은 보내지 않아요.') : t('이메일 · 닉네임, 건강 앱(Apple 건강 · Health Connect)에서 가져온 기록은 보내지 않아요.')}</Text>
        </View>

        <SectionLabel style={s.sec}>이렇게 물어보세요</SectionLabel>
        <Text style={s.hint}>누르면 코치 입력칸에 채워져요.</Text>
        {ASK.map((g) => (
          <View key={g.title} style={s.group}>
            <Text style={s.groupTitle}>{g.title}</Text>
            {g.qs.map((q) => (
              <PressableScale key={q} scaleTo={PRESS_SCALE.card} style={s.q} onPress={() => ask(q)} accessibilityRole="button">
                <Text style={s.qTxt}>{q}</Text>
                <Ionicons name="arrow-forward" size={14} color={colors.muted} />
              </PressableScale>
            ))}
          </View>
        ))}

        <SectionLabel style={s.sec}>더 잘 쓰는 법</SectionLabel>
        <View style={s.card}>
          {TIPS.map((x) => (
            <View key={x} style={s.li}>
              <View style={s.dot} />
              <Text style={s.liTxt}>{x}</Text>
            </View>
          ))}
        </View>

        <SectionLabel style={s.sec}>코치가 하지 않는 것</SectionLabel>
        <View style={s.card}>
          <Text style={s.liTxt}>병이 무엇인지 가려 주거나 약을 정해 주지 않아요. 통증이 계속되면 병원에 가 보세요. 가슴 통증 · 호흡 곤란 같은 응급 상황이면 바로 119에 연락하세요.</Text>
        </View>

        <Text style={s.quota}>
          {t('PREMIUM은 하루 {a}번 물어볼 수 있어요. 매일 자정(한국 시간)에 다시 채워져요.', { a: COACH_PER_DAY.premium })}
        </Text>
      </ScrollView>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 48 },
  lead: { fontSize: 14, color: colors.mid, lineHeight: 22, marginTop: 4 },
  sec: { marginTop: 26 },
  hint: { fontSize: 12, color: colors.muted, marginTop: -4, marginBottom: 4 },
  card: { borderRadius: 20, padding: 16, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, gap: 10 },
  li: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.mid, marginTop: 8 },
  liTxt: { flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 21 },
  small: { fontSize: 11.5, color: colors.muted, lineHeight: 18 },
  group: { marginTop: 12 },
  groupTitle: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 8 },
  q: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingVertical: 13, paddingHorizontal: 14,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  qTxt: { flex: 1, fontSize: 14, color: colors.ink },
  quota: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 24 },
}));
