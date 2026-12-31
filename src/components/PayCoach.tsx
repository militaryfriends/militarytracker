/**
 * 결제 수단을 넣기 바로 앞에 화면 가득 나오는 2D 코치(12/31 대표 "결제 수단 입력 전에 2D 코치로 대문짝, 귀엽게 최대한 장벽 완화").
 * [무료로 시작하기] · [무료 받기]를 누르면 언제나 이 장면이 먼저고, 여기서 한 번 더 눌러야 스토어 결제창이 열린다.
 * 오늘 0원이라고 말하므로 스토어가 무료 기간을 주는 사람에게만 띄운다. 무료 뒤 가격과 자동 결제도 여기 같이 적는다(스토어 심사).
 */
import { Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import TourCoach from './TourCoach';
import { COACH_ART, COACH_PAD, THUMB, coachBox } from '../utils/tourCoach';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { t } from '../i18n';

export interface PayAsk {
  /** 대기자 · 초대 코드로 온 사람에게 먼저 건네는 말 */
  hello?: string;
  /** '14일' · '3개월' — 스토어가 준 기간 */
  free: string;
  /** 무료 뒤 얼마가 언제 나가는지(이미 옮긴 글) */
  fine: string;
  /** 스토어 결제창 열기 */
  go: () => void;
}

const W = COACH_ART.body.w + COACH_PAD * 2;
const H = THUMB + COACH_PAD;
/** coachBox 가 왼쪽 끝을 0 에 두는 오른쪽 자리 */
const RIGHT = -coachBox(THUMB, 0, 0).x;

export function PayCoach({ ask, onClose }: { ask: PayAsk | null; onClose: () => void }) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = !!useReducedMotion();
  const locked = useAppLocked();
  usePopup(!!ask);
  if (!ask) return null;
  // 작은 폰(아이폰 SE 첫 판 크기)은 코치를 줄여 세 줄이 다 보이게
  const k = height < 640 ? 0.8 : Math.min(2.1, (height * 0.32) / H, (width - 48) / W);
  const row = (n: string, txt: string) => (
    <View style={s.row}><Text noTr style={s.num}>{n}</Text><Text style={s.rowTxt}>{txt}</Text></View>
  );
  return (
    <Modal visible={!locked} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[s.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]} accessibilityViewIsModal>
        <ScrollView style={s.fill} contentContainerStyle={s.body} bounces={false} showsVerticalScrollIndicator={false}>
          <View style={{ width: W * k, height: H * k }}>
            <View style={{ width: W, height: H, transformOrigin: '0px 0px', transform: [{ scale: k }] }}>
              <TourCoach stand={{ pose: 'thumb', h: THUMB }} right={RIGHT} bottom={H} reduce={reduce} />
            </View>
          </View>
          <View style={s.floor} />
          {ask.hello ? <Text style={s.hello}>{ask.hello}</Text> : null}
          <Text style={s.title} accessibilityRole="header">오늘은 0원이에요!</Text>
          <View style={s.rows}>
            {row('1', t('{free} 동안 PREMIUM을 무료로 다 써 보세요.', { free: ask.free }))}
            {row('2', '결제 수단은 등록만 해 두시는 거예요.')}
            {row('3', '안 맞으시면 구독 화면의 큰 [취소하기] 버튼을 누르시면 돼요.')}
          </View>
        </ScrollView>
        <Text noTr style={s.fine}>{ask.fine}</Text>
        <PressableScale style={[s.btn, s.go]} onPress={() => { onClose(); setTimeout(ask.go, 400); /* 이 창이 닫힌 뒤에 결제창(아이폰은 겹치면 안 열린다) */ }} accessibilityRole="button">
          <Text style={s.goTxt}>{t('좋아요, {free} 무료로 시작할게요', { free: ask.free })}</Text>
        </PressableScale>
        <PressableScale style={s.btn} onPress={onClose} accessibilityRole="button"><Text style={s.noTxt}>조금 더 볼게요</Text></PressableScale>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24 },
  fill: { flex: 1 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 12 },
  floor: { alignSelf: 'stretch', height: 1, backgroundColor: colors.line2 },
  hello: { fontSize: 15.5, lineHeight: 22, fontWeight: '700', color: colors.mid, textAlign: 'center', marginTop: 20, marginBottom: -12 },
  title: { fontSize: 32, lineHeight: 42, fontWeight: '800', color: colors.ink, textAlign: 'center', letterSpacing: -0.6, marginTop: 20 },
  rows: { alignSelf: 'stretch', maxWidth: 420, marginTop: 18, gap: 12 },
  row: { flexDirection: 'row', gap: 12 },
  num: { width: 14, fontSize: 16, lineHeight: 24, fontWeight: '800', color: colors.red },
  rowTxt: { flex: 1, fontSize: 16, lineHeight: 24, color: colors.ink },
  fine: { fontSize: 13, lineHeight: 19, color: colors.mid, textAlign: 'center', marginTop: 8 },
  btn: { minHeight: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  go: { minHeight: 58, backgroundColor: colors.red, marginTop: 12, marginBottom: 4 },
  goTxt: { fontSize: 17, fontWeight: '800', color: colors.onRed, textAlign: 'center' },
  noTxt: { fontSize: 15, fontWeight: '700', color: colors.mid },
}));
