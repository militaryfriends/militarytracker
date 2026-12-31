/**
 * 사전 신청(대기자) 확인 — 이메일 인증이 안 되거나 다른 이메일로 가입한 사람이 신청 때 적은 휴대폰 번호로 확인한다.
 * 12/30: 인증 전인 사람에게는 이메일과 번호 중 무엇으로 신청했는지 먼저 묻는다. 번호만 물어서, 이메일로만 신청한 사람이 14일 무료로 빠졌다.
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
import { auth } from '../services/firebase';
import { refreshIdToken, resendVerification } from '../services/authService';
import { useAuthStore } from '../stores/authStore';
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
  /** pick: 무엇으로 신청했는지 · mail: 인증 메일을 기다린다 · phone: 번호를 넣는다 */
  const [step, setStep] = useState<'pick' | 'mail' | 'phone'>('phone');
  const [again, setAgain] = useState(false);
  const sub = useAuthStore((st) => st.user?.sub);
  useEffect(() => {
    if (!open) return;
    setErr('');
    setFound(null);
    setHelp(null);
    setAgain(false);
    setStep(auth.currentUser?.email && auth.currentUser.emailVerified === false ? 'pick' : 'phone');
    // 열려 있는 동안 확인되면 이 창이 말한다. session.ts 의 창이 위에 겹치지 않게
    setOfferPage(true);
    return () => setOfferPage(false);
  }, [open]);
  // 메일의 링크를 누르고 돌아오면 session.ts recheckVerified 가 명단을 본다. 그 답을 여기서 받는다
  useEffect(() => {
    if (!open || found) return;
    const w = waitlistOffer(sub);
    if (w) { haptic.success(); setErr(''); setHelp(null); setFound(w); }
    else if (step === 'mail' && sub?.waitlist === 'none') { setErr('이 이메일은 명단에 없어요.'); setHelp('missing'); }
  }, [open, step, found, sub]);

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
  // 가입할 때 보낸 메일이 있어서, 지금 못 보내도(잦으면 막힌다) 메일함을 보라는 안내는 그대로 맞다
  async function sendMail(resend = false) {
    if (busy) return;
    setStep('mail');
    setBusy(true);
    setErr('');
    setHelp(null);
    setAgain(false);
    try {
      await resendVerification();
      setAgain(resend);
    } catch {
      setErr('지금은 메일을 다시 보내지 못했어요. 가입할 때 보낸 메일이 있는지 봐 주세요.');
    } finally {
      setBusy(false);
    }
  }
  /** 다른 기기에서 링크를 눌렀거나 돌아왔는데 아직 답이 없는 사람. 여기서 바로 묻는다 */
  async function checkMail() {
    if (busy) return;
    setBusy(true);
    setErr('');
    setHelp(null);
    setAgain(false);
    try {
      if (!(await refreshIdToken())) { setErr('아직 인증되지 않았어요. 메일의 링크를 먼저 눌러 주세요.'); return; }
      const next = await refreshSub({ claim: true });
      if (!next) { setErr('확인하지 못했어요. 잠시 후 다시 시도해 주세요.'); return; }
      onFound(next);
      if (!waitlistOffer(next)) { setErr('이 이메일은 명단에 없어요.'); setHelp('missing'); }
    } finally {
      setBusy(false);
    }
  }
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
        : '사전 신청 때 적은 이메일로 가입하고 인증하시면 저절로 확인돼요. 그래도 안 되시면 저희가 찾아 드릴게요.'}</Text>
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
          ) : step === 'pick' ? (
            <>
              <Text style={s.title}>무엇으로 신청하셨나요?</Text>
              <PressableScale style={s.pick} onPress={() => void sendMail()} accessibilityRole="button">
                <Text style={s.pickTxt}>이메일</Text>
              </PressableScale>
              <PressableScale style={s.pick} onPress={() => setStep('phone')} accessibilityRole="button">
                <Text style={s.pickTxt}>휴대폰 번호</Text>
              </PressableScale>
            </>
          ) : step === 'mail' ? (
            <>
              <Text style={s.title}>메일함을 확인해 주세요</Text>
              <Text style={s.sub}>{t('{mail} 메일함에서 인증 링크를 누르고 돌아오시면 저절로 확인돼요. 안 보이면 스팸함도 봐 주세요.', { mail })}</Text>
              {err ? <Text style={s.err} accessibilityLiveRegion="polite">{err}</Text>
                : again ? <Text style={s.sub} accessibilityLiveRegion="polite">다시 보냈어요.</Text> : null}
              <PressableScale style={s.main} onPress={checkMail} disabled={busy} dimDisabled={false} accessibilityRole="button" accessibilityState={{ disabled: busy, busy }}>
                {busy ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.mainTxt}>메일 확인했어요</Text>}
              </PressableScale>
              {help ? helpBox : (
                <View style={s.links}>
                  <PressableScale style={s.link} onPress={() => void sendMail(true)} accessibilityRole="button">
                    <Text style={s.linkTxt}>메일 다시 보내기</Text>
                  </PressableScale>
                  <PressableScale style={s.link} onPress={() => { setErr(''); setHelp('missing'); }} accessibilityRole="button">
                    <Text style={s.linkTxt}>다른 이메일로 신청했어요</Text>
                  </PressableScale>
                </View>
              )}
            </>
          ) : (
            <>
              <Text style={s.title}>휴대폰 번호로 확인하기</Text>
              <Text style={s.sub}>사전 신청할 때 적은 번호를 넣어 주세요. 명단에 있으면 무료 혜택이 바로 확인돼요.</Text>
              <TextInput
                style={[s.input, err ? s.inputErr : null]}
                value={phone}
                onChangeText={(v) => { setPhone(phoneDashes(v)); setErr(''); setHelp(null); }}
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
              {help ? helpBox : (
                <View style={s.links}>
                  {mail && auth.currentUser?.emailVerified === false ? (
                    <PressableScale style={s.link} onPress={() => void sendMail()} accessibilityRole="button">
                      <Text style={s.linkTxt}>이메일 인증으로 확인하기</Text>
                    </PressableScale>
                  ) : null}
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
  pick: { marginTop: 12, height: 54, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center' },
  pickTxt: { fontSize: 16, fontWeight: '700', color: colors.ink },
  mainTxt: { fontSize: 16, fontWeight: '700', color: colors.onRed },
}));
