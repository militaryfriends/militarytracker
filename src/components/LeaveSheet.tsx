/**
 * 돈을 내는 회원이 [구독 관리 · 해지]를 누르면 평생 한 번 보는 한 장(12/29 대표 승인). 언제 보이는지는 services/manageSub.ts.
 * 붙잡지 않는다: 직접 한 것 한 줄, 사실 두 줄, 고르지 않아도 되는 까닭. [해지하러 가기]는 무엇을 골라도 같은 자리에 같은 크기로 있다.
 * 까닭은 그 자리에서 맞는 기능으로 잇는 데만 쓰고 어디에도 남기지 않는다(data/helps.ts).
 */
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Text } from './Text';
import { CoachHead } from './CoachHead';
import { HELPS, leaveHelps, type HelpKey } from '../data/helps';
import { openManageSubscription } from '../services/billingService';
import { openManage, type Leaving } from '../services/manageSub';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import type { Subscription } from '../types';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { goHelp } from '../utils/goHelp';
import { fmtDate, t } from '../i18n';

/** 부르는 화면이 창을 품는다 : 아이폰은 떠 있는 화면(구독) 위에 뿌리의 창을 올리지 못한다 */
export function useLeave() {
  const [at, setAt] = useState<Leaving | null>(null);
  return {
    leave: (url: string, sub: Subscription) => { void openManage(url, sub, setAt); },
    sheet: at ? <LeaveSheet at={at} onClose={() => setAt(null)} /> : null,
  };
}

function LeaveSheet({ at, onClose }: { at: Leaving; onClose: () => void }) {
  useThemeMode();
  const router = useRouter();
  const path = usePathname();
  const { height } = useWindowDimensions();
  const locked = useAppLocked();
  const [why, setWhy] = useState<HelpKey | null>(null);
  usePopup(true);
  const day = (x: string) => fmtDate(new Date(x), { month: 'long', day: 'numeric' });
  const { did, keep, until } = at;
  const help = why ? HELPS[why] : null;
  const made = !did ? '' : [
    t('운동 {n}번', { n: did.workouts }),
    did.records > 0 ? t('새 기록 {n}개', { n: did.records }) : '',
    did.pct > 0 ? t('목표 몸까지 {n}%', { n: did.pct }) : '',
  ].filter(Boolean).join(' · ');
  return (
    <Modal visible={!locked} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.scrim}>
        <View style={s.dim} />
        <View style={s.wrap} accessibilityViewIsModal>
          <CoachHead title="해지 전에 알려 드릴게요" />
          <View style={s.card}>
            <ScrollView style={{ maxHeight: Math.max(180, height - 268) }} showsVerticalScrollIndicator={false}>
              {made ? <><Text style={s.k}>직접 하신 것</Text><Text noTr style={s.made}>{made}</Text></> : null}
              {until ? <Text style={s.fact}>{t('해지해도 {date}까지는 그대로 쓰세요.', { date: day(until) })}</Text> : null}
              {keep ? (
                <Text style={s.fact}>
                  {/* 무료 기간의 취소 창(app/subscribe.tsx askCancel)과 같은 말로 : 여기는 '그때 가격', 저기는 금액이면 어긋난다 */}
                  {keep.raised
                    ? t('이어 쓰시는 동안은 월 {now}원 그대로고,\n지금 새로 시작하면 월 {price}원이에요.', { now: keep.now, price: keep.price })
                    : t('이어 쓰시는 동안은 월 {now}원 그대로고,\n{from}부터 새로 시작하면 월 {price}원이에요.', { now: keep.now, from: day(`${keep.from}T00:00:00`), price: keep.price })}
                </Text>
              ) : null}
              <View style={s.sep} />
              {help ? (
                <View accessibilityLiveRegion="polite">
                  <Text style={s.help}>{help.line}</Text>
                  <View style={s.helpRow}>
                    {help.go ? (
                      <PressableScale style={s.link} onPress={() => { onClose(); goHelp(router, help.go!.to, path); }} accessibilityRole="button"><Text style={s.linkTxt}>{help.go.label}</Text></PressableScale>
                    ) : null}
                    <PressableScale style={s.link} onPress={() => setWhy(null)} accessibilityRole="button"><Text style={s.backTxt}>다른 이유</Text></PressableScale>
                  </View>
                </View>
              ) : (
                <>
                  <Text style={s.ask}>어떤 점이 안 맞으셨어요?</Text>
                  <Text style={s.askSub}>안 고르셔도 돼요.</Text>
                  <View style={s.whys}>
                    {leaveHelps(at.running, at.reached).map((k) => (
                      <PressableScale key={k} style={s.why} onPress={() => setWhy(k)} accessibilityRole="button"><Text style={s.whyTxt}>{HELPS[k].label}</Text></PressableScale>
                    ))}
                  </View>
                </>
              )}
            </ScrollView>
            {/* 둘은 크기도 모양도 같다 : 한쪽을 돋보이게 하지 않는다 */}
            <View style={s.row}>
              <PressableScale style={s.btn} onPress={onClose} accessibilityRole="button"><Text style={s.btnTxt}>계속 쓰기</Text></PressableScale>
              <PressableScale style={s.btn} onPress={() => { onClose(); openManageSubscription(at.url); }} accessibilityRole="button"><Text style={s.btnTxt}>해지하러 가기</Text></PressableScale>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg, opacity: 0.92 },
  wrap: { width: '100%', maxWidth: 400 },
  card: { backgroundColor: colors.panel, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: colors.line2 },
  k: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  made: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: colors.ink, marginTop: 4, marginBottom: 12, fontVariant: ['tabular-nums'] },
  fact: { fontSize: 14, lineHeight: 21, color: colors.ink, marginBottom: 6 },
  sep: { height: 1, backgroundColor: colors.line, marginTop: 8, marginBottom: 14 },
  ask: { fontSize: 15, lineHeight: 22, fontWeight: '800', color: colors.ink },
  askSub: { fontSize: 12.5, lineHeight: 18, color: colors.mid, marginTop: 1 },
  whys: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  why: { minHeight: 44, borderRadius: 12, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, paddingHorizontal: 14, justifyContent: 'center' },
  whyTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  help: { fontSize: 15, lineHeight: 23, color: colors.ink },
  helpRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, marginTop: 6 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkTxt: { fontSize: 14.5, fontWeight: '800', color: colors.ink, textDecorationLine: 'underline' },
  backTxt: { fontSize: 14, fontWeight: '600', color: colors.mid },
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  btnTxt: { fontSize: 15, fontWeight: '800', color: colors.ink, textAlign: 'center' },
}));
