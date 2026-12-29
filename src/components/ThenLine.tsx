/** 종목을 다 끝낸 순간 '그때와 지금' 한 줄(12/30 케어) — 다 끝낸 종목에서만 얹는다. 하루 장부의 축하 자리를 쓴다 */
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Text } from './Text';
import { THEN_LINE } from '../data/careTalk';
import { t } from '../i18n';
import { noteThen } from '../services/careNow';
import { ledgerNow, wroteNow } from '../services/nudgeLedger';
import { LOGS_KEEP } from '../services/session';
import { useAppStore } from '../stores/appStore';
import { colors, themed, useThemeMode } from '../theme';
import { nameOf } from '../utils/careLine';
import { thenOf, thenOk } from '../utils/careThen';
import { eunNeunOf } from '../utils/josa';
import { careDay } from '../utils/todayFit';

/** tight = 작은 폰(320x568) — 두 줄이 되어도 아래 큰 버튼을 화면 밖으로 밀지 않게 촘촘히 */
export function ThenLine({ ex, sets, timed, tight }: { ex: string; sets: readonly { w: string; r: string; done: boolean }[]; timed: boolean; tight?: boolean }) {
  useThemeMode();
  const logs = useAppStore((s) => s.logs);
  const said = useAppStore((s) => s.careLog?.then);
  const today = careDay();
  // 숫자는 화면에 적힌 세트로 그때그때 셈한다 — 끝낸 뒤 세트를 고쳐도 어긋나지 않게
  const got = useMemo(() => thenOf(logs, ex, sets.filter((x) => x.done).map((x) => ({ w: parseFloat(x.w) || 0, r: parseFloat(x.r) || 0 })),
    { today, full: logs.length < LOGS_KEEP, timed }), [logs, ex, sets, timed, today]);
  const mine = !!said?.some((x) => x.ex === ex && x.on === today);
  const fresh = !!got && !mine;
  useEffect(() => {
    if (!fresh || !thenOk(useAppStore.getState().careLog?.then ?? [], ex, today) || ledgerNow('cheer') !== null) return;
    wroteNow('cheer');
    noteThen(ex);
  }, [fresh, ex, today]);
  if (!got || !mine) return null;
  const name = nameOf(ex);
  return (
    <Text noTr style={[s.txt, tight && s.tight]} maxFontSizeMultiplier={tight ? 1.1 : 1.5} accessibilityLiveRegion="polite">
      {t(THEN_LINE[got.kind][got.first ? 0 : 1], { n: got.weeks, ex: name, v: eunNeunOf(name), a: got.was, b: got.now })}
    </Text>
  );
}
const s = themed(() => StyleSheet.create({
  txt: { fontSize: 13.5, lineHeight: 20, color: colors.ink, textAlign: 'center', paddingVertical: 8, paddingHorizontal: 4 },
  tight: { fontSize: 12.5, lineHeight: 16, paddingVertical: 0 },
}));
