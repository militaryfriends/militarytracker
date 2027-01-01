/**
 * 사전 신청(대기자) 확인 — 다른 이메일로 가입한 사람이 신청 때 적은 휴대폰 번호로 확인한다.
 * 1/1: 로그인한 이메일은 서버가 저절로 확인한다(인증 메일을 누르지 않아도). 창이 열릴 때 아직 답이 없으면 여기서도 한 번 묻고,
 * 명단에 없으면 그 이메일이 없다고 먼저 말한다. 전에는 메일을 보고 오라고 해서 출시 첫날 62명이 거기서 멈췄다.
 * (12/25 클라이언트 "인증이 안되시나요? 팝업 띄우고 본인 전화번호 입력하게")
 *
 * 번호로는 '무료 자격'만 확인한다 — 여기서 구독이 열리지 않는다. 무료 기간은 스토어 결제창에서 결제 수단을 등록해야 시작된다
 * (앱 안의 자체 잠금 해제가 아니라 스토어 혜택을 고르는 단계 — Apple 3.1.1). 서버는 예전부터 번호를 받는다(subRedeemPromo → claimByPhone,
 * 하루 시도 횟수 제한 · 한 신청에 계정 하나).
 * 번호로도 못 찾거나 번호를 안 적은 사람에게는 다음에 할 일과 문의하는 길을 보인다. 전에는 "찾지 못했습니다"에서 끝났다(12/29).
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
import { PromoError, redeemPromo, refreshSub } from '../services/billingService';
import { setOfferPage } from '../services/session';
import { OFFER_LABEL, phoneDashes, phoneFail, waitlistOffer, waitlistPhone, type WaitlistOffer } from '../utils/waitlistOffer';
import { askSupport } from '../utils/contact';
import { hiddenMail } from '../utils/socialLogin';
import { auth } from '../services/firebase';
import { useAuthStore } from '../stores/authStore';
import { useWaitBlock, waitBlockOf } from '../stores/waitBlock';
import type { Subscription } from '../types';
import { useAppLocked } from '../stores/lockStore';
import { usePopup } from '../stores/popupStore';

/** 창이 닫힌 뒤에 문의 길을 연다. 창 위에 다른 창을 겹치면 아이폰에서 안 뜬다 */
const AFTER_CLOSE_MS = 400;

export function WaitlistPhoneSheet({ open, onClose, onFound, onNext }: {
  open: boolean;
  onClose: () => void;
  /** 확인된 새 구독 값 — 화면이 바로 '무료 받기'를 보이게 */
  onFound: (sub: Subscription) => void;
  /** 확인된 뒤 [확인]을 누르면 — 결제 수단을 등록하는 다음 화면으로 */
  onNext: () => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const locked = useAppLocked();
  usePopup(open); // 홈에서 열린 동안 둘러보기 · 구독 안내가 뒤에서 뜨지 않게
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [found, setFound] = useState<WaitlistOffer | null>(null);
  /** 다음에 할 일 안내 — missing: 못 찾음 · 번호를 안 적음, taken: 다른 계정에서 확인됨, spent: 무료를 시작했던 신청 */
  const [help, setHelp] = useState<'missing' | 'taken' | 'spent' | null>(null);
  const sub = useAuthStore((st) => st.user?.sub);
  useEffect(() => {
    if (!open) return;
    setErr('');
    setFound(null);
    // 이 이메일의 신청을 이미 다른 계정이 받았으면 그 말부터 한다. 다른 번호로 또 신청했을 수 있어 번호 칸은 그대로 둔다
    const why = waitBlockOf(auth.currentUser?.uid);
    setHelp(why === 'other' ? 'taken' : why);
    // 켤 때 못 물었으면(인터넷 끊김 등) 로그인한 이메일부터 확인한다. 답은 아래 효과가 받는다
    if (auth.currentUser?.email && !useAuthStore.getState().user?.sub?.waitlist) {
      refreshSub({ claim: true }).then((next) => { if (next) onFound(next); }).catch(() => {});
    }
    // 열려 있는 동안 확인되면 이 창이 말한다. session.ts 의 창이 위에 겹치지 않게
    setOfferPage(true);
    return () => setOfferPage(false);
  }, [open]);
  // 이메일로 확인된 답을 여기서 받는다
  useEffect(() => {
    if (!open || found) return;
    const w = waitlistOffer(sub);
    if (w) { haptic.success(); setErr(''); setHelp(null); setFound(w); }
  }, [open, found, sub]);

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
      const why = e instanceof PromoError ? phoneFail(e.message) : null;
      setErr(why === 'missing' ? '명단에서 이 번호를 찾지 못했어요.'
        : why === 'taken' ? '이미 다른 계정에서 확인된 번호예요.'
        : why === 'spent' ? '이미 무료 혜택을 시작한 사전 신청이에요.'
        : e instanceof PromoError ? e.message : '확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
      setHelp(why);
    } finally {
      setBusy(false);
    }
  }

  const mail = auth.currentUser?.email ?? '';
  const block = useWaitBlock((st) => (st.uid && st.uid === auth.currentUser?.uid ? st.why : null));
  const ask = () => {
    onClose();
    setTimeout(() => askSupport('사전 신청 혜택 확인', t('사전 신청 때 적은 이메일이나 번호: \n로그인한 이메일: {mail}', { mail: mail || '-' })), AFTER_CLOSE_MS);
  };

  const label = found ? OFFER_LABEL[found] : '';
  const helpBox = (
    <View style={s.help}>
      <Text style={s.helpTxt}>{help === 'taken'
        ? '전에 이 앱에 가입한 계정이 있으면 그 계정으로 로그인해 주세요. 무료 혜택이 거기 있어요.'
        : help === 'spent'
        ? '쓰시던 구독이 남아 있으면 구독 화면의 [구매 복원]으로 이어서 쓰실 수 있어요. 시작한 기억이 없으시면 저희가 확인해 드릴게요.'
        : '사전 신청 때 적은 이메일로 가입하시면 저절로 확인돼요. 그래도 안 되시면 저희가 찾아 드릴게요.'}</Text>
      <PressableScale style={s.link} onPress={ask} accessibilityRole="button">
        <Text style={s.linkTxt}>문의하기</Text>
      </PressableScale>
    </View>
  );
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
              <PressableScale style={s.main} onPress={onNext} accessibilityRole="button">
                <Text style={s.mainTxt}>확인</Text>
              </PressableScale>
            </>
          ) : (
            <>
              <Text style={s.title}>휴대폰 번호로 확인하기</Text>
              <Text style={s.sub}>{block === 'other' ? '로그인한 이메일의 사전 신청은 이미 다른 계정에서 확인됐어요.'
                : block === 'spent' ? '로그인한 이메일의 사전 신청은 이미 무료 혜택을 시작했어요.'
                : mail && !hiddenMail(mail) && sub?.waitlist === 'none'
                ? t('{mail}은 명단에 없어요. 사전 신청할 때 적은 번호를 넣어 주세요.', { mail })
                : '사전 신청할 때 적은 번호를 넣어 주세요. 명단에 있으면 무료 혜택이 바로 확인돼요.'}</Text>
              <TextInput
                style={[s.input, err ? s.inputErr : null]}
                value={phone}
                onChangeText={(v) => { setPhone(phoneDashes(v)); setErr(''); setHelp(null); }}
                placeholder="010-0000-0000"
                placeholderTextColor={colors.placeholder}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                autoFocus={!block}
                {...doneKey()}
                onSubmitEditing={submit}
                accessibilityLabel={t('휴대폰 번호')}
              />
              {err ? <Text style={s.err} accessibilityLiveRegion="polite">{err}</Text> : null}
              <PressableScale style={[s.main, !ready && { opacity: 0.4 }]} onPress={submit} disabled={!ready || busy} dimDisabled={false}
                accessibilityRole="button" accessibilityState={{ disabled: !ready || busy }}>
                {busy ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.mainTxt}>확인하기</Text>}
              </PressableScale>
              {help ? helpBox : (
                <View style={s.links}>
                  <PressableScale style={s.link} onPress={() => setHelp('missing')} accessibilityRole="button">
                    <Text style={s.linkTxt}>번호를 안 적으셨나요?</Text>
                  </PressableScale>
                </View>
              )}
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
  help: { marginTop: 12 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20 },
  helpTxt: { fontSize: 13, lineHeight: 19, color: colors.mid },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 4 },
  linkTxt: { fontSize: 13, color: colors.ink, fontWeight: '600', textDecorationLine: 'underline' },
  main: { marginTop: 16, height: 54, borderRadius: 27, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  mainTxt: { fontSize: 16, fontWeight: '700', color: colors.onRed },
}));
