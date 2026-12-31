/** 설정 › 알림의 '며칠 쉬어 가기' 한 줄(12/30 케어) — 쉬는 중이면 언제까지인지와 지금 끝내기 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { WhyLine } from './WhyLine';
import { PAUSE_ASK, PAUSE_SET } from '../data/careTalk';
import { useResting } from '../hooks/useResting';
import { t } from '../i18n';
import { restDone, pauseFor } from '../services/careNow';
import { setDone } from '../stores/coachAskStore';
import { colors, themed, useThemeMode } from '../theme';
import { haptic, PressableScale } from '../ui';
import { plusDays, shortDay } from '../utils/restDays';
import { RestPick } from './coach/RestPick';

/** 오늘 탭의 운동 칸 맨 위 한 줄 — 말로는 쉬라고 해 놓고 화면은 평소와 똑같지 않게. 시작 버튼은 그대로 둔다 */
export function RestNote() {
  const rest = useResting();
  if (!rest) return null;
  const end = () => { const undo = restDone(); haptic.success(); setDone({ text: t(PAUSE_SET.ended), undo }); };
  return <WhyLine text={t(PAUSE_SET.on, { d: shortDay(plusDays(rest.back, -1)) })} undo={end} act={PAUSE_SET.end} />;
}

export function RestSetting() {
  useThemeMode();
  const rest = useResting();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(3);
  const go = () => { pauseFor(days); haptic.success(); setOpen(false); };
  return (
    <View style={s.section}>
      <View style={s.row}>
        <View style={s.grow}>
          <Text style={s.title}>{PAUSE_SET.title}</Text>
          <Text noTr={!!rest} style={s.sub}>{rest ? t(PAUSE_SET.on, { d: shortDay(plusDays(rest.back, -1)) }) : PAUSE_SET.sub}</Text>
        </View>
        <PressableScale style={s.act} onPress={() => (rest ? restDone() : setOpen((v) => !v))} accessibilityRole="button" accessibilityState={rest ? undefined : { expanded: open }}>
          <Text style={s.actTxt}>{rest ? PAUSE_SET.end : open ? '접기' : '고르기'}</Text>
        </PressableScale>
      </View>
      {open && !rest ? (
        <>
          <RestPick days={days} onDays={setDays} />
          <PressableScale style={s.go} onPress={go} accessibilityRole="button"><Text style={s.goTxt}>{PAUSE_ASK.go}</Text></PressableScale>
        </>
      ) : null}
    </View>
  );
}
const s = themed(() => StyleSheet.create({
  section: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 4 },
  act: { minHeight: 44, justifyContent: 'center', paddingLeft: 8 },
  actTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  go: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, marginTop: 4 },
  goTxt: { fontSize: 14.5, fontWeight: '800', color: colors.bg },
}));
