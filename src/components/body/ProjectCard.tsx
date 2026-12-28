/**
 * 프로젝트 카드 — O8 제안 · 홈 · 구독 화면 요약에서 같이 쓴다.
 * 예상 아바타(배지 '예상', 블러 없음) + 이름 · 기간 + 예상 체중 · 체지방률 · 허리(참고) + 목표 도달 표시 + 실천 조건.
 * 선택되면 지금 칸 → 예상 칸으로 0.6초 크로스페이드.
 */
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale } from '../../ui';
import type { Sex } from '../../utils/bodyComp';
import type { StoredProject } from '../../types';
import { AvatarView } from './AvatarView';
import { coordOf } from './avatar3d/morph';
import { kg, pct1, practiceLine, reachLine } from './format';
import { t } from '../../i18n';

export function ProjectCard({
  sex, project, fromCell, selected, onPress, days, compact = false,
}: {
  sex: Sex;
  project: StoredProject;
  /** 지금 칸 — 선택될 때 여기서 예상 칸으로 바뀐다 */
  fromCell: string;
  selected: boolean;
  onPress?: () => void;
  days: number;
  compact?: boolean;
}) {
  useThemeMode();
  const p = project;
  const body = (
    <>
      <AvatarView
        sex={sex}
        cell={p.end.cell}
        coord={coordOf(sex, p.end.bfPct, p.end.nffmi)}
        own
        bfPct={p.end.bfPct}
        width={compact ? 64 : 92}
        badge="예상"
        fadeFrom={selected && !compact ? fromCell : null}
        label={t('예상 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(p.end.weightKg), pct1: pct1(p.end.bfPct) })}
      />
      <View style={s.info}>
        <View style={s.head}>
          <Text style={s.name} numberOfLines={2}>{p.name}</Text>
        </View>
        <View style={s.monthPill}><Text style={s.monthTxt}>{t('{months}개월', { months: p.months })}</Text></View>
        <Text style={s.num}>{t('{kg}kg · 체지방 {pct1}%', { kg: kg(p.end.weightKg), pct1: pct1(p.end.bfPct) })}</Text>
        {p.end.waistCm ? <Text style={s.waist}>{t('허리 약 {waistCm}cm (참고)', { waistCm: Math.round(p.end.waistCm) })}</Text> : null}
        <Text style={[s.reach, p.reachesGoal && s.reachOn]}>{reachLine(p)}</Text>
        {!compact ? <Text style={s.practice}>{practiceLine(p.nutrition, days)}</Text> : null}
        {!compact && days <= 2 ? <Text style={s.faster}>주 3회 이상이면 더 빨라져요</Text> : null}
      </View>
      {p.recommended ? (
        <View style={s.rec}><Text style={s.recTxt}>추천</Text></View>
      ) : null}
    </>
  );
  if (!onPress) return <View style={[s.card, compact && s.cardCompact]}>{body}</View>;
  return (
    <PressableScale
      haptic="select"
      scaleTo={0.98}
      onPress={onPress}
      style={[s.card, selected && s.cardOn, compact && s.cardCompact]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={t('{name}, {months}개월, 예상 {kg}kg 체지방 {pct1}%, {reachLine}{v}', { name: p.name, months: p.months, kg: kg(p.end.weightKg), pct1: pct1(p.end.bfPct), reachLine: reachLine(p), v: p.recommended ? ', 추천' : '' })}
    >
      {body}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    flexDirection: 'row', gap: 14, backgroundColor: colors.panel, borderRadius: 18, padding: 14,
    borderWidth: 1.5, borderColor: colors.line, marginBottom: 12,
  },
  cardOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  cardCompact: { padding: 12, gap: 12, marginBottom: 0 },
  info: { flex: 1, paddingTop: 2 },
  head: { flexDirection: 'row', alignItems: 'center', paddingRight: 40 },
  name: { fontSize: 16.5, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  monthPill: {
    alignSelf: 'flex-start', marginTop: 6, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.line2,
  },
  monthTxt: { fontSize: 11.5, fontWeight: '700', color: colors.mid },
  num: { fontSize: 13.5, fontWeight: '700', color: colors.ink, marginTop: 9 },
  waist: { fontSize: 12, color: colors.muted, marginTop: 2 },
  reach: { fontSize: 12.5, fontWeight: '800', color: colors.mid, marginTop: 6 },
  reachOn: { color: colors.good },
  practice: { fontSize: 11.5, color: colors.muted, marginTop: 6, lineHeight: 16 },
  faster: { fontSize: 11.5, color: colors.mid, marginTop: 3 },
  rec: {
    position: 'absolute', top: 12, right: 12, backgroundColor: colors.ink, borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  recTxt: { fontSize: 10.5, fontWeight: '800', color: colors.bg, letterSpacing: 0.5 },
}));

/**
 * 카드 4장 그리드용(2026-11-01) — 예상 몸 3D 를 크게, 아래에 이름 · 기간 · 예상 체중 · 첫 달 하루 칼로리.
 * 지금 몸에 맞지 않는 카드는 숨기지 않고 흐리게 + 이유 한 줄(고를 수는 있다). 추천 배지는 한 장에만.
 */
export function ProjectGridCard({
  sex, project, selected, onPress, width, span, cutOnly, onSpan,
}: {
  sex: Sex;
  project: StoredProject;
  selected: boolean;
  onPress?: () => void;
  width: number;
  /** 고른 감량 카드의 기간 고르기(감량만 · 근육까지, 12/29) — 없으면 고르기가 없다(cutSpanOf) */
  span?: { only: number; full: number } | null;
  cutOnly?: boolean;
  onSpan?: (only: boolean) => void;
}) {
  useThemeMode();
  const p = project;
  const change = changeLine(p);
  const dim = p.fit ? !p.fit.ok : false;
  const avatarW = Math.round(Math.min(170, width * 0.74));
  return (
    // 기간 고르기는 카드 단추의 형제로 둔다 — 단추 안에 단추를 넣으면 화면 읽기가 안쪽을 못 찾는다. 자리는 카드 아래 여백에 겹친다
    <View style={{ width }}>
    <PressableScale
      haptic="select"
      scaleTo={0.97}
      onPress={onPress}
      disabled={!onPress}
      style={[g.card, selected && g.cardOn, !!span && g.cardSpan]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={t('{name}, {months}개월, 예상 {kg}kg, 하루 {n}킬로칼로리{v}{v2}{v3}', { name: p.name, months: p.months, kg: kg(p.end.weightKg), n: p.nutrition.kcal, v: p.recommended ? ', 추천' : '', v2: dim && p.fit?.reason ? `, ${p.fit.reason}` : '', v3: !dim && p.fit?.note ? `, ${p.fit.note}` : '' })}
    >
      <View style={[g.avatar, dim && g.dim]}>
        <AvatarView
          sex={sex}
          cell={p.end.cell}
          coord={coordOf(sex, p.end.bfPct, p.end.nffmi)}
          own
          bfPct={p.end.bfPct}
          width={avatarW}
          badge="예상"
          label={t('예상 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(p.end.weightKg), pct1: pct1(p.end.bfPct) })}
        />
        {/* 추천 배지는 몸 아래 가운데 — 카드 위쪽에 두면 영어처럼 긴 말에서 '예상' 배지와 겹쳤다(12/9) */}
        {p.recommended ? (
          <View style={g.recWrap} pointerEvents="none"><View style={g.rec}><Text style={g.recTxt}>추천</Text></View></View>
        ) : null}
      </View>
      <View style={dim ? g.dim : undefined}>
        <Text style={g.name} numberOfLines={2}>{p.name}</Text>
        <Text style={g.months}>{t('{months}개월 · {kg}kg', { months: p.months, kg: kg(p.end.weightKg) })}</Text>
        <Text style={g.kcal}>{t('하루 {n}kcal', { n: p.nutrition.kcal.toLocaleString('ko-KR') })}</Text>
        {p.how ? <Text style={g.how} numberOfLines={3}>{p.how}</Text> : null}
        {change ? <Text style={g.first} numberOfLines={1}>{change}</Text> : null}
      </View>
      {dim && p.fit?.reason ? <Text style={g.reason} numberOfLines={4}>{p.fit.reason}</Text> : null}
      {!dim && p.fit?.note ? <Text style={g.reason} numberOfLines={4}>{p.fit.note}</Text> : null}
    </PressableScale>
      {span ? (
        <View style={g.span} accessibilityRole="radiogroup" accessibilityLabel={t('기간')}>
          {([['감량만', span.only, true], ['근육까지', span.full, false]] as const).map(([name, m, only]) => {
            const on = !!cutOnly === only;
            return (
              <PressableScale key={name} haptic="select" style={[g.spanBtn, on && g.spanOn]} onPress={() => onSpan?.(only)}
                accessibilityRole="radio" accessibilityState={{ checked: on }}
                accessibilityLabel={t('{name}, {months}개월', { name, months: m })}>
                <Text style={[g.spanName, on && g.spanTxtOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{name}</Text>
                <Text style={[g.spanMonths, on && g.spanTxtOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('{months}개월', { months: m })}</Text>
              </PressableScale>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/**
 * 카드의 체중 변화 한 줄. 감량은 첫 달(당장 손에 잡히는 보상), 증량은 끝까지 늘어나는 양.
 * 증량을 첫 달로 적으면 한 달 0.1~0.6kg 이라 린매스업과 벌크업이 둘 다 '+0.2kg' 으로 보였다(12/29 대표).
 * 변화가 작다는 안내(fit.note)가 같은 숫자를 이미 말하면 또 적지 않는다.
 * 근육이 거의 안 붙는 몸(0.2kg 미만)은 적지 않는다 — 두 카드가 똑같이 '+0.1kg' 이 된다
 */
function changeLine(p: StoredProject): string | null {
  if (p.strategy?.startsWith('cut')) {
    return typeof p.firstMonthKg === 'number' && p.firstMonthKg <= -0.2 ? t('첫 달 {v}{n}kg', { v: '−', n: Math.abs(p.firstMonthKg).toFixed(1) }) : null;
  }
  return typeof p.totalKg === 'number' && p.totalKg >= 0.2 && !(p.fit?.ok && p.fit.note) ? t('지금보다 +{n}kg', { n: p.totalKg.toFixed(1) }) : null;
}

const g = themed(() => StyleSheet.create({
  card: {
    flexGrow: 1, backgroundColor: colors.panel, borderRadius: 18, padding: 12, paddingTop: 10,
    borderWidth: 1.5, borderColor: colors.line,
  },
  cardOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  cardSpan: { paddingBottom: 64 },
  span: { position: 'absolute', left: 8, right: 8, bottom: 8, height: 46, flexDirection: 'row', gap: 4 },
  spanBtn: {
    flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel,
  },
  spanOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  spanName: { fontSize: 11.5, fontWeight: '800', color: colors.mid },
  spanMonths: { fontSize: 11, fontWeight: '600', color: colors.muted, marginTop: 1 },
  spanTxtOn: { color: colors.bg },
  avatar: { alignItems: 'center', marginBottom: 6 },
  dim: { opacity: 0.45 },
  name: { fontSize: 15, fontWeight: '800', color: colors.ink },
  months: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 4 },
  kcal: { fontSize: 12.5, color: colors.mid, marginTop: 2, fontWeight: '600' },
  how: { fontSize: 11, color: colors.muted, marginTop: 2 },
  first: { fontSize: 11.5, color: colors.ink, marginTop: 3, fontWeight: '800' },
  reason: { fontSize: 11.5, color: colors.mid, marginTop: 6, lineHeight: 16, fontWeight: '600' },
  recWrap: { position: 'absolute', left: 0, right: 0, bottom: 2, alignItems: 'center' },
  rec: { backgroundColor: colors.ink, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  recTxt: { fontSize: 10.5, fontWeight: '800', color: colors.bg, letterSpacing: 0.5 },
}));
