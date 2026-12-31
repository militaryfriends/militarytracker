/**
 * 앱 안 대화상자 — 웹(2026-11-25 검수 4: window.confirm 은 브라우저가 막으면 영원히 답을 못 한다)과
 * 안드로이드(12/24 대표: "알림창이 우리 ui가 아니야" — 회색 시스템 창에 청록 글자였다). showAlert 가 여기로 보낸다.
 * iOS 는 시스템 창 그대로: RN Modal 은 이미 다른 창(시트 · 모달 화면)을 띄운 화면 위에는 못 올라가, 그 위에서 부른 확인 창이
 * 안 뜰 수 있다(안드로이드의 Modal 은 Dialog 라 늘 맨 위에 뜬다). 실기기에서 확인한 뒤에 바꾼다.
 */
import { useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import type { AlertButton } from '../utils/alert';
import { mainIndex, stackButtons } from '../utils/alertLayout';

interface Req { title: string; message?: string; buttons: AlertButton[] }

/** 앱 안 대화상자를 쓰는 곳 — 웹 · 안드로이드 */
export const HOSTED = Platform.OS === 'web' || Platform.OS === 'android';

let push: ((r: Req) => void) | null = null;

/** 호스트가 떠 있으면 거기에 띄우고 true. 없으면 false(호출한 쪽이 window.* 로) */
export function hostAlert(r: Req): boolean {
  if (!push) return false;
  push(r);
  return true;
}

export function AlertHost() {
  useThemeMode();
  const [queue, setQueue] = useState<Req[]>([]);
  useEffect(() => {
    if (!HOSTED) return;
    push = (r) => setQueue((q) => [...q, r]);
    return () => { push = null; };
  }, []);
  usePopup(queue.length > 0);
  const locked = useAppLocked();
  if (!HOSTED) return null;
  const cur = queue[0];
  const close = (b?: AlertButton) => {
    setQueue((q) => q.slice(1));
    b?.onPress?.();
  };
  const buttons: AlertButton[] = cur?.buttons.length ? cur.buttons : [{ text: '확인' }];
  const cancel = buttons.find((b) => b.style === 'cancel');
  // 웹의 Modal 은 만들어진 순서대로 쌓인다 — 앱이 켜질 때 만들어 두면 나중에 연 시트(기록 고치기 …) 아래에 깔려
  // 확인 창이 안 보이고 눌러도 아무 일이 없었다(12/25). 띄울 때 새로 만들어 늘 맨 위에 둔다
  if (Platform.OS === 'web' && !cur) return null;
  const stack = stackButtons(buttons);
  const mainAt = mainIndex(buttons);
  const even = buttons.some((b) => b.even);
  return (
    // 안드로이드: 상태바 · 내비게이션 바 아래까지 어둡게 덮는다. 뒤로 가기는 '취소'와 같다(취소가 없으면 닫기만)
    <Modal visible={!!cur && !locked} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent
      onRequestClose={() => close(cancel)}>
      <View style={s.scrim}>
        {cur ? (
          <View style={s.card} accessibilityRole="alert">
            <Text style={s.title}>{cur.title}</Text>
            {cur.message ? (
              <ScrollView style={{ maxHeight: 360 }}>
                <Text style={s.msg}>{cur.message}</Text>
              </ScrollView>
            ) : null}
            <View style={[s.row, stack && { flexDirection: 'column' }]}>
              {buttons.map((b, i) => {
                const main = i === mainAt;
                return (
                  <PressableScale key={`${b.text}-${i}`} style={[s.btn, stack ? s.btnCol : s.btnRow, main && s.btnMain, even && s.btnEven]}
                    onPress={() => close(b)} accessibilityRole="button">
                    <Text style={[s.btnTxt, main && s.btnMainTxt, even && s.btnEvenTxt, b.style === 'destructive' && { color: colors.redText }]} numberOfLines={1}>
                      {b.text ?? '확인'}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 400, backgroundColor: colors.panel, borderRadius: 24, padding: 22, borderWidth: 1, borderColor: colors.line2 },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  msg: { fontSize: 13.5, color: colors.mid, lineHeight: 20, marginTop: 10 },
  row: { flexDirection: 'row', gap: 8, marginTop: 20 },
  btn: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line2 },
  // 가로 줄(버튼 둘): 폭을 반씩
  btnRow: { flex: 1 },
  // 세로로 쌓을 때(셋 이상 · 긴 글자)는 flex 를 아예 주지 않는다 — 높이는 height 48 그대로.
  // 폰의 배치 엔진(Yoga)은 flex:1 이 한 번이라도 걸리면 flexBasis:'auto' 를 덧써도 기준 높이를 0 으로 잡아,
  // 버튼이 테두리 줄만 남았다(12/24 에뮬레이터: '운동 나가기'의 버튼 셋이 줄 셋으로 — 웹은 flex-basis:auto 가 height 를 따라 멀쩡했다).
  btnCol: { alignSelf: 'stretch' },
  btnMain: { backgroundColor: colors.ink, borderColor: colors.ink },
  btnTxt: { fontSize: 14.5, fontWeight: '700', color: colors.mid },
  btnMainTxt: { color: colors.bg },
  btnEven: { borderColor: colors.ink },
  btnEvenTxt: { color: colors.ink },
}));
