/**
 * 결제 버튼 바로 위의 한 줄 '취소는 어디서 해요?'(12/29 대표 승인). 누른 사람에게만 실제 취소 버튼을 그대로 보여 준다. 저절로 뜨지 않는다.
 * 권하는 말도 값도 여기에는 없다. 카드를 꺼내기 전에 나가는 문부터 보여 주는 자리다.
 */
import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { CancelButton, type CancelKind } from './CancelButton';
import { CoachHead } from './CoachHead';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';

/** nested = 구독 안내 창(SubNudge) 안에서 부른다. 그 창은 다른 창이 뜨면 물러나므로 창으로 세지 않는다 */
export function CancelPeek({ kind, nested }: { kind: CancelKind; nested?: boolean }) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const locked = useAppLocked();
  usePopup(open && !nested);
  const close = () => setOpen(false);
  return (
    <>
      <PressableScale style={s.row} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={s.ask}>취소는 어디서 해요?</Text>
        <Text style={s.see}>미리 보기</Text>
      </PressableScale>
      {open ? (
        <Modal visible={!locked} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
          <View style={s.scrim}>
            <View style={s.dim} />
            <View style={s.wrap} accessibilityViewIsModal>
              <CoachHead title="여기예요" />
              <View style={s.card}>
                <CancelButton kind={kind} />
                <Text style={s.txt}>{'설정 › 구독 화면에 이 크기 그대로 있어요.\n앱이 안 맞으시면 언제든 누르시면 돼요.'}</Text>
                <PressableScale style={s.ok} onPress={close} accessibilityRole="button"><Text style={s.okTxt}>확인</Text></PressableScale>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const s = themed(() => StyleSheet.create({
  row: { minHeight: 44, marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 8 },
  ask: { fontSize: 13.5, lineHeight: 20, color: colors.mid },
  see: { fontSize: 13.5, lineHeight: 20, fontWeight: '800', color: colors.ink, textDecorationLine: 'underline' },
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg, opacity: 0.92 },
  wrap: { width: '100%', maxWidth: 400 },
  card: { backgroundColor: colors.panel, borderRadius: 24, padding: 22, paddingTop: 8, borderWidth: 1, borderColor: colors.line2 },
  txt: { fontSize: 14.5, lineHeight: 22, color: colors.ink, textAlign: 'center', marginTop: 16 },
  ok: { minHeight: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, marginTop: 18 },
  okTxt: { fontSize: 15, fontWeight: '800', color: colors.bg },
}));
