/**
 * 월 결산(12/29 대표 승인) : 오늘 탭의 한 줄, 누르면 한 장. 언제 · 무엇인지는 utils/monthCard.ts.
 * 저절로 창이 뜨지 않는다. 한 번 보면 그달에는 사라진다. 다음 결제일을 같이 적어 돈이 나가는 날을 먼저 알린다.
 */
import { useEffect, useMemo, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { CoachHead } from './CoachHead';
import { PART_LABEL } from '../data/exercises';
import { carefulNow, wroteNow } from '../services/nudgeLedger';
import { loadOnce, markOnce } from '../services/onceNote';
import { LOGS_KEEP } from '../services/session';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useCoachHello } from '../stores/coachHello';
import { useAppLocked } from '../stores/lockStore';
import { usePopup } from '../stores/popupStore';
import { useToday } from '../hooks/useToday';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, PRESS_SCALE } from '../ui';
import { monthCard, type MonthCard as Card } from '../utils/monthCard';
import { normalizeSub } from '../utils/subscription';
import { fmtDate, t } from '../i18n';

export function MonthRow() {
  useThemeMode();
  const user = useAuthStore((s) => s.user);
  const { logs, project, checkins, weights, chat, coachBook } = useAppStore();
  const hello = useCoachHello();
  const today = useToday();
  const uid = user?.uid;
  // 못 읽으면 이미 봤는지 모른다 : 보이지 않는다
  const [seen, setSeen] = useState<string | undefined | null>(null);
  const [open, setOpen] = useState<Card | null>(null);
  useEffect(() => {
    let live = true;
    setSeen(null);
    if (uid) void loadOnce(uid).then((v) => { if (live && v) setSeen(v.month); });
    return () => { live = false; };
  }, [uid]);
  const card = useMemo(() => {
    if (!user || seen === null || !hello || carefulNow()) return null;
    return monthCard({ now: Date.now(), uid: user.uid, sub: normalizeSub(user.sub), keep: LOGS_KEEP, logs, pr: user.stats?.pr, project, checkins, weights, seen });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, seen, hello, logs, project, checkins, weights, chat, coachBook, today]);
  if (open) return <MonthSheet card={open} onClose={() => { setOpen(null); setSeen(open.tag); }} />;
  if (!card || !uid) return null;
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.line} accessibilityRole="button"
      onPress={() => { void markOnce(uid, { month: card.tag }); wroteNow('money', true); setOpen(card); }}>
      <Text style={s.lineTxt}>이번 달 결산이 나왔어요</Text>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </PressableScale>
  );
}

function MonthSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  useThemeMode();
  const locked = useAppLocked();
  usePopup(true);
  const day = (ms: number) => fmtDate(new Date(ms), { month: 'long', day: 'numeric' });
  const rows: [string, string][] = [[t('운동'), t('{n}번', { n: card.workouts })]];
  if (card.part) rows.push([t('가장 많이 한 부위'), t(PART_LABEL[card.part])]);
  if (card.records > 0) rows.push([t('새 기록'), t('{length}종목', { length: card.records })]);
  if (card.gain > 0) rows.push([t('목표 몸에 가까워진 만큼'), `${card.gain}%p`]);
  return (
    <Modal visible={!locked} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.scrim}>
        <View style={s.dim} />
        <View style={s.wrap} accessibilityViewIsModal>
          <CoachHead title="한 달 동안 이만큼 하셨어요" />
          <View style={s.card}>
            {rows.map(([k, v]) => (
              <View key={k} style={s.row}><Text noTr style={s.k}>{k}</Text><Text noTr style={s.v}>{v}</Text></View>
            ))}
            <Text noTr style={s.pay}>{t('{a}부터 오늘까지예요. 다음 결제일은 {b}이에요.', { a: day(card.from), b: day(card.payAt) })}</Text>
            <PressableScale style={s.btn} onPress={onClose} accessibilityRole="button"><Text style={s.btnTxt}>닫기</Text></PressableScale>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, paddingHorizontal: 18, marginBottom: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  lineTxt: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg, opacity: 0.92 },
  wrap: { width: '100%', maxWidth: 400 },
  card: { backgroundColor: colors.panel, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: colors.line2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingVertical: 9 },
  k: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.mid },
  v: { fontSize: 21, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  pay: { fontSize: 13, lineHeight: 20, color: colors.mid, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 8, paddingTop: 12 },
  btn: { minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  btnTxt: { fontSize: 15, fontWeight: '800', color: colors.ink },
}));
