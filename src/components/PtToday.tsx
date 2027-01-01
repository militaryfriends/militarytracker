/**
 * 오늘 탭 › 오늘 할 일의 PT 칸(2027-01-01). PT 받는 날이면 개인운동 대신 이 칸이 먼저 나오고, 끝나면 부위만 눌러 적는다.
 * 적고 나면 한 부위와 '고치기'. 개인운동은 아래 '개인운동도 하기'로 편다(그날 둘 다 하는 사람).
 */
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import type { PtInfo } from '../types';
import { PT_HARD } from '../utils/pt';
import { hourLabel } from '../utils/nudge';
import { ptParts } from './PtWords';
import { t, tr } from '../i18n';

export function PtToday({ hour, done, mine }: {
  /** PT 시각. 정해 둔 날이 아닌데 적은 날이면 null */
  hour: number | null;
  done?: PtInfo;
  /** 개인운동 칸을 접어 두었으면 펴는 길. 없으면 안 보인다 */
  mine?: () => void;
}) {
  useThemeMode();
  const router = useRouter();
  const open = () => router.push('/pt' as never);
  const hard = done ? PT_HARD.find((x) => x.value === done.hard)?.label : undefined;
  return (
    <View style={s.box}>
      <View style={s.row}>
        <View style={[s.icon, !!done && s.iconOn]}>
          <Ionicons name={done ? 'checkmark' : 'people-outline'} size={done ? 22 : 24} color={done ? colors.bg : colors.ink} />
        </View>
        <View style={s.txt}>
          <Text style={s.name}>{done ? 'PT 완료' : 'PT 받는 날'}</Text>
          <Text style={s.sub} numberOfLines={3}>
            {done ? [ptParts(done.parts), hard ? tr(hard) : ''].filter(Boolean).join(' · ')
              : hour !== null ? t('{h} · 끝나면 운동한 부위만 눌러 주세요', { h: tr(hourLabel(hour)) }) : '끝나면 운동한 부위만 눌러 주세요'}
          </Text>
        </View>
        <PressableScale style={[s.go, !!done && s.goDone]} onPress={open} accessibilityRole="button" accessibilityLabel={t(done ? 'PT 기록 고치기' : 'PT 기록하기')}>
          <Text style={[s.goTxt, !!done && s.goDoneTxt]}>{done ? '고치기' : '기록하기'}</Text>
        </PressableScale>
      </View>
      {mine ? (
        <PressableScale haptic="select" style={s.mine} onPress={mine} accessibilityRole="button">
          <Text style={s.mineTxt}>개인운동도 하기</Text>
          <Ionicons name="chevron-down" size={13} color={colors.ink} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: {
    paddingHorizontal: 12, paddingVertical: 12, marginBottom: 8,
    borderRadius: 20, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.tileLine,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  icon: { width: 52, height: 52, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel3 },
  iconOn: { backgroundColor: colors.ink },
  txt: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12.5, lineHeight: 18, color: colors.mid, marginTop: 3 },
  go: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.red },
  goTxt: { fontSize: 14.5, fontWeight: '700', color: colors.onRed },
  goDone: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line2 },
  goDoneTxt: { color: colors.ink },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 40, marginTop: 4, paddingHorizontal: 2 },
  mineTxt: { fontSize: 13, fontWeight: '600', color: colors.ink },
}));
