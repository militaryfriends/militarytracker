import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Text } from './Text';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../theme';
import { Feature, FEATURE_LABEL, FEATURE_DESC } from '../config/entitlements';
import { PressableScale } from '../ui';
import { t as tx } from '../i18n';

/** 목록·헤더 옆에 붙이는 작은 구독 표식 — 화면 글자는 한국어(11/27 대표 규칙)라 'PRO' 대신 '구독' */
export function ProBadge({ style, label = '구독' }: { style?: StyleProp<ViewStyle>; label?: string }) {
  useThemeMode();
  return (
    <View style={[s.badge, style]} accessibilityLabel={tx('구독 기능')}>
      <Text style={s.badgeTxt}>{label}</Text>
    </View>
  );
}

/**
 * 잠금 카드에 보여 줄 '열리면 되는 것' — 기능 설명 한 줄로는 무엇을 얻는지 안 보였다(11/29 프로 잠금 화면).
 * 숫자는 서버 한도(quota.ts) · 화면에 실제로 있는 것만 적는다.
 */
const POINTS: Partial<Record<Feature, string[]>> = {
  ai_coach: ['내 운동 기록 · 오늘 할 운동을 보고 답해요', '먹은 것을 물으면 칼로리 카드로 답해요', '프리미엄 하루 10번 · 맥스 하루 30번 물어볼 수 있어요'],
  photo_meal: ['먹은 음식을 찍으면 칼로리 · 단백질을 추정해요', '한 번 눌러 메뉴 · 양을 고치고 오늘 기록에 넣어요', '맥스 요금제는 하루 10장까지(이번 달 AI 사용량이 많으면 하루 3장)'],
  ai_diet: ['끼니마다 음식과 g 단위 양까지', '못 먹는 음식은 빼고 구성해요', '하루 3번까지 다시 짤 수 있어요'],
  ai_plan: ['내 몸 · 장소 · 가진 기구에 맞춘 분할과 세트', '없는 기구가 필요한 종목은 넣지 않아요'],
  nutrition: ['칼슘 · 철 · 칼륨 · 비타민 A · B1 · B2 · C · D 등 10가지', '누르면 어느 음식에서 왔는지 보여요', '7일 평균에서 적은 성분과 그 성분이 많은 음식까지'],
  health_sync: ['워치로 한 러닝 · 걷기 · 자전거 기록을 가져와요', '체중계로 잰 체중이 하루 한 번 들어와요', '운동을 끝내면 평균 · 최고 심박이 같이 나와요'],
  body_project: ['목표 몸까지 단계별 칼로리 · 단백질', '4주마다 하는 체크인에서 체중을 넣으면 지금 몸이 바뀌어요'],
};

/** 코치 잠금 화면에만 — 어떤 걸 물어볼 수 있는지 예시(실제 답이 아니라 질문 예시) */
const COACH_EXAMPLES = ['오늘 회식인데 뭘 먹으면 좋을까?', '헬스장을 못 가면 등 운동은 뭘로 대신해?', '체중이 2주째 그대로인데 괜찮아?'];

/**
 * 유료 기능 자리를 대신 채우는 카드.
 * 기능을 숨기지 않고 무엇이 잠겨 있는지 보여 준 뒤 구독 화면으로 보낸다.
 */
export function ProLock({
  feature, title, desc, cta = '구독하고 열기', points, style,
}: {
  feature: Feature;
  title?: string;
  desc?: string;
  cta?: string;
  /** 열리면 되는 것 — 주지 않으면 기능별 기본 목록 */
  points?: string[];
  style?: StyleProp<ViewStyle>;
}) {
  useThemeMode();
  const router = useRouter();
  const list = points ?? POINTS[feature] ?? [];
  return (
    <View style={[s.card, style]}>
      <View style={s.head}>
        <Ionicons name="lock-closed-outline" size={15} color={colors.mid} />
        <Text style={s.title}>{title ?? FEATURE_LABEL[feature]}</Text>
        <ProBadge />
      </View>
      <Text style={s.desc}>{desc ?? FEATURE_DESC[feature]}</Text>
      {list.length ? (
        <View style={s.points}>
          {list.map((t) => (
            <View key={t} style={s.pointRow}>
              <Ionicons name="checkmark" size={14} color={colors.mid} style={{ marginTop: 2 }} />
              <Text style={s.pointTxt}>{t}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {feature === 'ai_coach' ? (
        <View style={s.examples}>
          <Text style={s.exLabel}>이런 걸 물어볼 수 있어요</Text>
          {COACH_EXAMPLES.map((q) => (
            <View key={q} style={s.exBubble}><Text style={s.exTxt}>{q}</Text></View>
          ))}
        </View>
      ) : null}
      <PressableScale style={s.btn} onPress={() => router.push(`/subscribe?f=${feature}`)} accessibilityRole="button">
        <Text style={s.btnTxt}>{cta}</Text>
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  badge: {
    backgroundColor: colors.panel3, borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 0.5, borderColor: colors.line2,
  },
  badgeTxt: { fontSize: 10, fontWeight: '800', color: colors.mid },

  card: {
    backgroundColor: colors.panel, borderRadius: 16, padding: 18,
    borderWidth: 1, borderColor: colors.line, marginBottom: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lock: { fontSize: 13 },
  title: { fontSize: 14.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  desc: { fontSize: 12.5, color: colors.muted, lineHeight: 19, marginTop: 8 },
  points: { marginTop: 12, gap: 6 },
  pointRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  pointTxt: { fontSize: 13, color: colors.ink, lineHeight: 19, flexShrink: 1 },
  examples: { marginTop: 16, gap: 6, alignItems: 'flex-end' },
  exLabel: { fontSize: 11.5, color: colors.muted, alignSelf: 'flex-start', marginBottom: 2 },
  exBubble: { backgroundColor: colors.panel2, borderRadius: 16, borderBottomRightRadius: 6, paddingVertical: 8, paddingHorizontal: 12, maxWidth: '88%' },
  exTxt: { fontSize: 13, color: colors.mid, lineHeight: 18 },
  btn: {
    backgroundColor: colors.red, borderRadius: 26,
    paddingVertical: 12, alignItems: 'center', marginTop: 14,
  },
  btnTxt: { fontSize: 13.5, fontWeight: '700', color: colors.onRed },
}));

export default ProLock;
