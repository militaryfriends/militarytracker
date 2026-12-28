/**
 * 사전 신청(대기자) 확인 — 이메일 인증이 안 되거나 다른 이메일로 가입한 사람이 신청 때 적은 휴대폰 번호로 확인한다.
 * (12/25 클라이언트 "인증이 안되시나요? 팝업 띄우고 본인 전화번호 입력하게")
 *
 * 번호로는 '무료 자격'만 확인한다 — 여기서 구독이 열리지 않는다. 무료 기간은 스토어 결제창에서 결제 수단을 등록해야 시작된다
 * (앱 안의 자체 잠금 해제가 아니라 스토어 혜택을 고르는 단계 — Apple 3.1.1). 서버는 예전부터 번호를 받는다(subRedeemPromo → claimByPhone,
 * 하루 시도 횟수 제한 · 한 신청에 계정 하나).
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, haptic } from '../ui';
import { t } from '../i18n';
import { doneKey } from '../hooks/useFieldChain';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { PromoError, redeemPromo } from '../services/billingService';
import { OFFER_LABEL, phoneDashes, waitlistOffer, waitlistPhone, type WaitlistOffer } from '../utils/waitlistOffer';
import type { Subscription } from '../types';
import { useAppLocked } from '../stores/lockStore';

export function WaitlistPhoneSheet({ open, onClose, onFound }: {
  open: boolean;
  onClose: () => void;
  /** 확인된 새 구독 값 — 화면이 바로 '무료 받기'를 보이게 */
  onFound: (sub: Subscription) => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const locked = useAppLocked();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [found, setFound] = useState<WaitlistOffer | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr('');
    setFound(null);
  }, [open]);

  const ready = !!waitlistPhone(phone);

  async function submit() {
    if (busy) return;
    const p = waitlistPhone(phone);
    if (!p) {
      setErr('휴대폰 번호를 끝까지 넣어 주세요.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const sub = await redeemPromo(p);
      haptic.success();
      onFound(sub);
      setPhone('');
      setFound(waitlistOffer(sub) ?? 'm3');
    } catch (e) {
      haptic.error();
      setErr(e instanceof PromoError ? e.message : '확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const label = found ? OFFER_LABEL[found] : '';
  return (
    <Modal visible={open && !locked} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={s.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={s.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('닫기')} />
        <View style={[s.sheet, { paddingBottom: kb > 0 ? kb + 18 : insets.bottom + 18 }]}>
          <View style={s.grab} />
          {found ? (
            <>
              <Text style={s.title}>대기자 명단에 있으시네요!</Text>
              <Text style={s.sub}>{Platform.OS === 'web'
                ? t('{label} 무료 혜택이 확인됐어요. iOS·Android 앱의 구독 화면에서 결제 수단을 등록하면 시작되고, 무료가 끝나기 하루 전까지 취소하시면 결제되지 않아요.', { label })
                : t('PREMIUM {label} 무료 혜택이 확인됐어요. 다음 화면에서 결제 수단만 등록하시면 시작돼요. 오늘은 0원이고, 불편하시면 바로 취소하실 수 있어요.', { label })}</Text>
              <PressableScale style={s.main} onPress={onClose} accessibilityRole="button">
                <Text style={s.mainTxt}>확인</Text>
              </PressableScale>
            </>
          ) : (
            <>
              <Text style={s.title}>휴대폰 번호로 확인하기</Text>
              <Text style={s.sub}>사전 신청할 때 적은 번호를 넣어 주세요. 명단에 있으면 무료 혜택이 바로 확인돼요.</Text>
              <TextInput
                style={[s.input, err ? s.inputErr : null]}
                value={phone}
                onChangeText={(v) => { setPhone(phoneDashes(v)); setErr(''); }}
                placeholder="010-0000-0000"
                placeholderTextColor={colors.placeholder}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                autoFocus
                {...doneKey()}
                onSubmitEditing={submit}
                accessibilityLabel={t('휴대폰 번호')}
              />
              {err ? <Text style={s.err} accessibilityLiveRegion="polite">{err}</Text> : null}
              <PressableScale style={[s.main, !ready && { opacity: 0.4 }]} onPress={submit} disabled={!ready || busy} dimDisabled={false}
                accessibilityRole="button" accessibilityState={{ disabled: !ready || busy }}>
                {busy ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.mainTxt}>확인하기</Text>}
              </PressableScale>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { flex: 1 },
  dim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 10 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line2, marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  sub: { marginTop: 6, fontSize: 13.5, lineHeight: 20, color: colors.mid },
  input: {
    marginTop: 16, height: 56, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2,
    paddingHorizontal: 16, fontSize: 20, fontWeight: '700', letterSpacing: 1, color: colors.ink, minWidth: 0,
  },
  inputErr: { borderColor: colors.wrongLine },
  err: { marginTop: 6, fontSize: 12.5, lineHeight: 18, color: colors.wrong },
  main: { marginTop: 16, height: 54, borderRadius: 27, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  mainTxt: { fontSize: 16, fontWeight: '700', color: colors.onRed },
}));
