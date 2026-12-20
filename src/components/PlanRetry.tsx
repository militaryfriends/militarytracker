/**
 * 플랜을 서버에서 읽지 못했을 때(12/21 시스템 검수) — 자리 표시(스켈레톤)만 끝없이 보이는 대신 무슨 일인지 말하고 다시 읽게 한다.
 * 자동 재시도(session.ts schedulePlanRetry)는 그대로 돈다. 홈 · 운동 탭이 같이 쓴다.
 */
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { colors, themed } from '../theme';
import { PressableScale } from '../ui';
import { refreshData } from '../services/session';

export function PlanRetry({ uid }: { uid?: string }) {
  return (
    <View style={s.box}>
      <Text style={s.title}>플랜을 불러오지 못했어요</Text>
      <Text style={s.body}>연결을 확인해 주세요. 자동으로 다시 불러오는 중이에요.</Text>
      {uid ? (
        <PressableScale onPress={() => { void refreshData(uid, { force: true }); }} style={s.btn} accessibilityRole="button">
          <Text style={s.btnTxt}>다시 시도</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  body: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { marginTop: 8, minHeight: 48, paddingHorizontal: 24, borderRadius: 24, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: colors.ink, fontSize: 14.5, fontWeight: '700' },
}));
