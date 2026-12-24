/**
 * 팁 카드 — 홈 '오늘의 팁' · 부위별 운동 정리 상세. 게시한 릴스 한 편(src/data/guides.ts).
 * 표지(9:16)를 왼쪽에 작게, 오른쪽에 제목 · 한 줄 · 길이. 누르면 인스타 릴스가 열린다.
 */
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, PRESS_SCALE } from '../ui';
import { secLabel, type Guide } from '../data/guides';
import { t } from '../i18n';

/** kicker: 머리글 — 홈에서는 '오늘 할 벤치프레스'처럼 고른 까닭(정보형은 빈 글자). 안 주면 '영상 · 길이'(길이를 모르면 비운다) */
export function GuideCard({ guide, onPress, kicker }: { guide: Guide; onPress: () => void; kicker?: string }) {
  useThemeMode();
  const head = kicker ?? (guide.sec ? t('영상 · {secLabel}', { secLabel: secLabel(guide.sec) }) : '');
  // 자동으로 들어온 편은 제목이 캡션 첫 줄이라 길다 — 뒤가 잘리지 않게 글자를 줄이고 줄을 늘린다
  const long = guide.title.length > 20;
  // 자동으로 들어온 편(길이가 없다)의 글은 캡션 그대로다 — 사전을 거치면 쉼표 앞뒤로 한쪽만 바뀌어 두 언어가 섞인다
  const raw = !guide.sec;
  const open = t('인스타그램에서 열기');
  const name = guide.sec
    ? t('{title}, {secLabel} 영상, 인스타그램에서 열기', { title: guide.title, secLabel: secLabel(guide.sec) })
    : `${guide.title}, ${open}`;
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.card} onPress={onPress} accessibilityRole="link"
      accessibilityLabel={kicker ? `${kicker}, ${name}` : name}>
      <View style={s.poster}>
        <Image source={guide.poster} style={s.posterImg} resizeMode="cover" accessibilityIgnoresInvertColors />
      </View>
      <View style={s.info}>
        {head ? <Text style={s.kicker}>{head}</Text> : null}
        <Text noTr={raw} style={[s.title, long && s.titleLong]} numberOfLines={long ? 4 : 2}>{guide.title}</Text>
        {guide.hook ? <Text noTr={raw} style={s.hook} numberOfLines={2}>{guide.hook}</Text> : null}
        <View style={{ flex: 1 }} />
        <View style={s.playRow}>
          <View style={s.play}>
            <Ionicons name="logo-instagram" size={16} color={colors.bg} />
          </View>
          <Text style={s.playTxt}>인스타에서 보기</Text>
        </View>
      </View>
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    flexDirection: 'row', gap: 14, backgroundColor: colors.panel, borderRadius: 22, padding: 12,
    borderWidth: 1, borderColor: colors.line, marginBottom: 12,
  },
  poster: { width: 104, height: 185, borderRadius: 14, backgroundColor: colors.panel2, overflow: 'hidden' },
  posterImg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  info: { flex: 1, minWidth: 0, paddingVertical: 4 },
  kicker: { fontSize: 12, fontWeight: '600', color: colors.muted },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink, lineHeight: 24, marginTop: 6 },
  titleLong: { fontSize: 16, lineHeight: 22 },
  hook: { fontSize: 13, color: colors.mid, lineHeight: 19, marginTop: 6 },
  playRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  play: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  playTxt: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.ink },
}));
