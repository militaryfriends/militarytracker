/**
 * 나의 2027(12/29 대표 승인) : 내 몸 탭의 열두 칸과 회원이 적은 다짐 한 줄.
 *  · 오늘 탭 맨 위는 1월에도 목표 몸까지 % 다. 1월 내내 그 자리를 대신하던 카드는 뺐다(1/1 대표)
 *  · 닿는 달은 프로젝트가 있는 사람에게만. 15~17세와 위기 · 먹는 문제를 말한 지 얼마 안 된 사람에게는 적지 않는다
 */
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { useAuthStore } from '../../stores/authStore';
import { carefulNow } from '../../services/nudgeLedger';
import { askVow, useYear, vowText } from '../../services/year';
import { useToday } from '../../hooks/useToday';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale } from '../../ui';
import { t } from '../../i18n';
import { monthIn } from '../../utils/yearMonths';
import { reachMonth, YEAR } from '../../utils/year2027';
import { useMonths } from './useMonths';
import { useYearBody } from './useYearPlan';
import { YearCells } from './YearCells';

/** 이 계획이 목표 몸에 닿는 때. 프로젝트가 있는 사람만 */
function useReach(uid: string | undefined): { year: number; month: number } | null {
  const { plan, running, young } = useYearBody(uid, true);
  return running && plan && !young && !carefulNow() ? reachMonth(plan) : null;
}

/** 다짐 한 줄. 누르면 고쳐 쓴다. 아직 묻지 않은 사람에게는 조용히 적을 자리만 */
function VowLine({ uid }: { uid: string | undefined }) {
  useThemeMode();
  const v = useYear(uid);
  if (!v || carefulNow() || (!v.vow && v.skip)) return null;
  return v.vow ? (
    <PressableScale style={s.vow} onPress={() => askVow()} accessibilityRole="button" accessibilityLabel={t('내 다짐, {vow}, 고쳐 쓰기', { vow: vowText(v.vow) })}>
      <Text noTr style={s.vowTxt} maxFontSizeMultiplier={1.3}>{vowText(v.vow)}</Text>
    </PressableScale>
  ) : (
    <PressableScale style={s.add} onPress={() => askVow()} accessibilityRole="button">
      <Text style={s.addTxt} maxFontSizeMultiplier={1.3}>{t('올해 이루고 싶은 한 가지 적기')}</Text>
      <Ionicons name="chevron-forward" size={15} color={colors.muted} />
    </PressableScale>
  );
}

/** 내 몸 탭에 연말까지. 운동도 다짐도 없으면 자리를 차지하지 않는다. 1월에는 아직 안 적은 사람이 적을 자리까지 둔다 */
export function YearStrip() {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const saved = useYear(uid);
  const months = useMonths(uid);
  const now = monthIn(useToday());
  const reach = useReach(uid);
  if (!saved || !now) return null;
  const canWrite = now === 1 && !saved.vow && !saved.skip && !carefulNow();
  if (!saved.vow && !canWrite && !Object.values(months).some((d) => d && d.n > 0)) return null;
  return (
    <View style={s.strip}>
      <Text style={s.kicker}>{t('나의 2027')}</Text>
      <YearCells months={months} now={now} reach={reach?.year === YEAR ? reach.month : null} />
      {saved.vow || canWrite ? <VowLine uid={uid} /> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  kicker: { fontSize: 13, fontWeight: '600', color: colors.mid },
  vow: { minHeight: 44, justifyContent: 'center', paddingLeft: 13, borderLeftWidth: 3, borderLeftColor: colors.ink },
  vowTxt: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.ink },
  add: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addTxt: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.mid },
  strip: { backgroundColor: colors.panel, borderRadius: 24, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 14, marginBottom: 14 },
}));
