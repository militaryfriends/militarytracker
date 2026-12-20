/**
 * 종목별 지난 기록(12/21) — 운동 화면의 '지난 기록' 줄을 누르면 그 아래에 펼쳐진다.
 * 위: 최근 6일의 가장 무거운 세트 막대(맨몸 종목은 가장 많이 한 횟수). 아래: 날짜 · 그 세트 · 그날 볼륨(맨몸은 횟수 합).
 * 무게 종목을 맨몸으로 한 날(중량 풀업 등)은 막대 자리를 비우고, 그 줄만 횟수 합으로 보인다(12/21 S3-4 — 예전엔 0kg 막대 · "볼륨 0kg").
 * 계산은 src/utils/exHistory.ts(순수 함수) — 여기는 그리기만 한다. 기기에 있는 기록만 쓰고, 서버를 읽지 않는다.
 */
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { FONT } from '../ui';
import { t } from '../i18n';
import { barScale, barValue, dayTotalKind, isWeighted, type HistoryDay } from '../utils/exHistory';
import { fmtDateKo, fmtSetDetail, fmtVolume } from '../utils/stats';

/** 막대가 가장 높을 때의 높이 */
const BAR_H = 44;
/** 아주 작은 값도 막대가 보이게(2.5kg 과 200kg 이 같이 있을 때). 값이 없는 날(무게 종목을 맨몸으로 한 날)은 막대를 그리지 않는다 */
const BAR_MIN = 2;

export default function ExHistoryPanel({ days }: { days: readonly HistoryDay[] }) {
  useThemeMode();
  const weighted = isWeighted(days);
  // 그래프는 옛날 → 최근(왼쪽 → 오른쪽), 아래 줄은 최근이 위
  const asc = [...days].reverse();
  const values = asc.map((d) => barValue(d, weighted));
  const heights = barScale(values);
  return (
    <View style={s.wrap}>
      <Text style={s.title}>{weighted ? '가장 무거운 세트' : '가장 많이 한 세트'}</Text>
      {/* 막대는 눈으로 보는 것 — 화면 낭독은 아래 줄(날짜 · 세트 · 볼륨)을 읽는다 */}
      <View style={s.chart} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {asc.map((d, i) => {
          const latest = i === asc.length - 1;
          const v = values[i];
          return (
            <View key={d.date} style={s.col}>
              {/* 무게 종목을 맨몸으로 한 날은 숫자 · 막대 없이 날짜만 — 0kg 을 든 것처럼 보이지 않게 */}
              {v !== null && (
                <>
                  <Text style={[s.val, latest && s.valNow]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{v}</Text>
                  <View style={[s.bar, latest && s.barNow, { height: Math.max(BAR_MIN, Math.round(BAR_H * heights[i])) }]} />
                </>
              )}
              <Text style={s.day} numberOfLines={1} maxFontSizeMultiplier={1.2}>{d.date.slice(5)}</Text>
            </View>
          );
        })}
      </View>
      {days.map((d) => (
        <View key={d.date} style={s.row}>
          <Text style={s.rowDate} numberOfLines={1}>{fmtDateKo(d.date)}</Text>
          <Text style={s.rowTop} numberOfLines={1}>{fmtSetDetail(d.top)}</Text>
          <Text style={s.rowVol} numberOfLines={1}>
            {dayTotalKind(d, weighted) === 'volume' ? t('볼륨 {fmtVolume}', { fmtVolume: fmtVolume(d.volume) }) : t('총 {n}회', { n: d.reps })}
          </Text>
        </View>
      ))}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: {
    backgroundColor: colors.panel2, borderRadius: 12, borderWidth: 1, borderColor: colors.line,
    paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6,
  },
  title: { fontSize: 10.5, fontWeight: '700', color: colors.muted, letterSpacing: 0.8 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 8, marginBottom: 6 },
  col: { flex: 1, minWidth: 0, alignItems: 'center' },
  val: { fontFamily: FONT.num, fontSize: 14, lineHeight: 16, color: colors.mid, fontVariant: ['tabular-nums'] },
  valNow: { color: colors.ink },
  // 막대는 0 을 바닥으로 한 비율 그대로(위쪽만 둥글게). 지난 막대는 회색, 가장 최근 막대만 밝게 — 빨강은 쓰지 않는다
  bar: { width: 18, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.muted, marginTop: 3 },
  barNow: { backgroundColor: colors.ink },
  day: { fontSize: 10, color: colors.muted, marginTop: 4, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, borderTopWidth: 1, borderTopColor: colors.line },
  rowDate: { flex: 1, minWidth: 0, fontSize: 12, color: colors.mid },
  rowTop: { fontSize: 12.5, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  rowVol: { width: 88, textAlign: 'right', fontSize: 12, color: colors.muted, fontVariant: ['tabular-nums'] },
}));
