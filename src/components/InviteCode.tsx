/**
 * 지인 초대 코드(12/16) — 카톡으로 받은 코드를 앱에서 넣으면 서버(subRedeemPromo, promoCodes)가 맥스 3개월을 준다.
 * 2027-01-01 부터는 코드로 무료 자격만 확인되고, 결제 수단을 등록해야 시작된다(대기자와 같은 길, utils/waitlistOffer.ts codeNeedsCard).
 *  · InviteCard: 홈 — 아직 무료인 사람에게 '초대 코드가 있나요?'(INVITE_CODE_IN_APP 일 때만)
 *  · InviteSheet: 코드 넣기 → 바로 시작됐으면 '마음껏 의견 남겨 주세요' 화면, 자격만 확인됐으면 '무료 받기'(구독 화면)로 이어진다
 *  · TesterCard: 홈 — 코드 · 관리자 지급으로 맥스를 받은 테스터에게 의견 보내기를 늘 눈에 띄게(3일 숨기기)
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, haptic, celebrate } from '../ui';
import { t } from '../i18n';
import { useEntitlement } from '../hooks/useEntitlement';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { useAuthStore } from '../stores/authStore';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import { INVITE_CODE_IN_APP } from '../config/entitlements';
import { PromoError, redeemPromo } from '../services/billingService';
import { openWithShot } from '../services/feedbackShot';
import { isMaxSub, isProSub } from '../utils/subscription';
import { OFFER_LABEL, byInviteCode, codeNeedsCard, waitlistOffer } from '../utils/waitlistOffer';
import type { Subscription } from '../types';

const TESTER_HIDE_KEY = 'mt-tester-card-hide';
const HIDE_DAYS = 3;

export function InviteCard() {
  useThemeMode();
  const { pro, sub } = useEntitlement();
  const [open, setOpen] = useState(false);
  const card = codeNeedsCard();
  // 이미 무료 자격이 있거나 다 쓴 사람은 코드를 더 넣을 수 없다 — 자격이 있으면 위의 WaitlistNote 가 '무료 받기'를 알려 준다
  const used = card && (sub.waitlist === 'eligible' || sub.waitlist === 'claimed');
  // 코드를 넣어 구독이 열려도 시트가 닫히기 전에는 사라지지 않는다(12/21 — 완료 안내가 보이기 전에 통째로 없어졌다)
  if (!INVITE_CODE_IN_APP || ((pro || used) && !open)) return null;
  return (
    <>
      <PressableScale onPress={() => setOpen(true)} style={s.card} accessibilityRole="button"
        accessibilityLabel={t('초대 코드 넣기')}>
        <View style={s.cardIcon}><Ionicons name="gift-outline" size={20} color={colors.ink} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle}>초대 코드가 있나요?</Text>
          <Text style={s.cardSub}>{card ? '결제 수단을 등록하면 PREMIUM 3개월 무료 · 언제든 취소' : '받은 코드를 넣으면 MAX 3개월을 무료로 써요'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </PressableScale>
      <InviteSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  useThemeMode();
  usePopup(open);
  const locked = useAppLocked();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const patchUser = useAuthStore((st) => st.patchUser);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<Subscription | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr('');
    setDone(null);
  }, [open]);

  async function submit() {
    if (!code.trim() || busy) return;
    setBusy(true);
    setErr('');
    try {
      const sub = await redeemPromo(code);
      patchUser({ sub });
      haptic.success();
      // 바로 시작된 코드만 축하한다 — 결제 수단을 등록해야 시작되는 코드는 아직 자격만 확인된 것이다
      if (isProSub(sub)) celebrate();
      setCode('');
      setDone(sub);
    } catch (e) {
      haptic.error();
      setErr(e instanceof PromoError ? e.message : '코드를 확인하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  const until = done?.expiresAt ? new Date(done.expiresAt) : null;
  const offer = done && !isProSub(done) ? waitlistOffer(done) : null;
  const wlLabel = offer ? OFFER_LABEL[offer] : '';
  return (
    <Modal visible={open && !locked} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {/* 창이 키보드를 피하지 않아 입력칸 · 버튼이 가려진다 — iOS 는 KeyboardAvoidingView, 안드로이드는 키보드 높이만큼 */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={s.dim} onPress={onClose} accessibilityLabel={t('닫기')} />
      <View style={[s.sheet, { paddingBottom: kb > 0 ? kb + 18 : insets.bottom + 18 }]}>
        <View style={s.grab} />
        {done && offer ? (
          <>
            <Text style={s.title}>{byInviteCode(done) ? '초대 코드가 확인됐어요' : '대기자 명단에 있으시네요!'}</Text>
            <Text style={s.sub}>{t('결제 수단만 등록하시면 PREMIUM {wlLabel}이 무료예요. 오늘은 0원이고, 쓰다가 불편하시면 구독 화면의 [취소하기] 버튼을 바로 누르시면 돼요.', { wlLabel })}</Text>
            <PressableScale style={s.main} onPress={() => { onClose(); router.push('/subscribe'); }} accessibilityRole="button">
              <Text style={s.mainTxt}>{t('{wlLabel} 무료 받기', { wlLabel })}</Text>
            </PressableScale>
            <PressableScale style={s.ghost} onPress={onClose} accessibilityRole="button">
              <Text style={s.ghostTxt}>나중에</Text>
            </PressableScale>
          </>
        ) : done ? (
          <>
            <Text style={s.title}>{isMaxSub(done) ? 'MAX가 시작됐어요' : '코드가 적용됐어요'}</Text>
            {until ? (
              <Text style={s.sub}>{t('{m}월 {d}일까지 모든 기능을 무료로 써요. 끝나도 자동 결제는 없어요.', { m: until.getMonth() + 1, d: until.getDate() })}</Text>
            ) : null}
            <View style={s.thanks}>
              <Text style={s.thanksTitle}>함께해 주셔서 고마워요</Text>
              <Text style={s.thanksTxt}>쓰다가 불편한 점 · 오류 · 바라는 점이 있으면 마음껏 남겨 주세요. 사진도 붙일 수 있고, 하나하나 다 읽어요.</Text>
            </View>
            <PressableScale style={s.main} onPress={() => { onClose(); router.push('/profile/feedback?from=invite' as never); }} accessibilityRole="button">
              <Text style={s.mainTxt}>의견 보내는 곳 보기</Text>
            </PressableScale>
            <PressableScale style={s.ghost} onPress={onClose} accessibilityRole="button">
              <Text style={s.ghostTxt}>바로 시작하기</Text>
            </PressableScale>
          </>
        ) : (
          <>
            <Text style={s.title}>초대 코드 넣기</Text>
            <Text style={s.sub}>{codeNeedsCard()
              ? '카톡 · 메시지로 받은 코드를 넣어 주세요. 결제 수단을 등록하면 무료로 시작되고, 언제든 취소할 수 있어요.'
              : '카톡 · 메시지로 받은 코드를 넣어 주세요. 결제 수단 등록 없이 바로 시작돼요.'}</Text>
            <TextInput
              style={[s.input, err ? s.inputErr : null]}
              value={code}
              onChangeText={(v) => { setCode(v); setErr(''); }}
              placeholder={t('예: ABCD1234')}
              placeholderTextColor={colors.placeholder}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={submit}
              accessibilityLabel={t('초대 코드')}
            />
            {err ? <Text style={s.err}>{err}</Text> : null}
            <PressableScale style={[s.main, !code.trim() && { opacity: 0.4 }]} onPress={submit} disabled={!code.trim() || busy} dimDisabled={false}
              accessibilityRole="button">
              {busy ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.mainTxt}>코드 넣기</Text>}
            </PressableScale>
          </>
        )}
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * 코드 · 관리자 지급으로 맥스를 받은 테스터 — 의견 보내기를 홈에서 늘 보이게(닫으면 3일 숨김).
 * '테스트 · 테스터 · 베타'라는 말은 쓰지 않는다(12/31): 심사 계정도 관리자 지급이라 이 카드를 보고, 애플은 시험판으로 보이는 앱을 돌려보낸다(2.2)
 */
export function TesterCard() {
  useThemeMode();
  const router = useRouter();
  const { sub, pro } = useEntitlement();
  const tester = pro && (sub.source === 'promo' || sub.source === 'admin');
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(TESTER_HIDE_KEY)
      .then((v) => setHidden(!!v && Date.now() - Number(v) < HIDE_DAYS * 86_400_000))
      .catch(() => setHidden(false));
  }, []);
  if (!tester || hidden !== false) return null;
  return (
    <View style={s.tester}>
      <View style={{ flex: 1 }}>
        <Text style={s.testerTitle}>함께해 주셔서 고마워요</Text>
        <Text style={s.testerSub}>불편한 점 · 오류 · 바라는 점, 사소한 것도 마음껏 남겨 주세요.</Text>
        <PressableScale style={s.testerBtn} onPress={() => { void openWithShot(() => router.push('/profile/feedback?from=home' as never)); }} accessibilityRole="button">
          <Ionicons name="chatbox-ellipses-outline" size={16} color={colors.bg} />
          <Text style={s.testerBtnTxt}>의견 보내기</Text>
        </PressableScale>
      </View>
      <PressableScale hitSlop={15} haptic="select" onPress={() => {
        setHidden(true);
        AsyncStorage.setItem(TESTER_HIDE_KEY, String(Date.now())).catch(() => {});
      }} accessibilityRole="button" accessibilityLabel={t('3일 동안 숨기기')}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.panel, borderRadius: 20,
    borderWidth: 1, borderColor: colors.line, padding: 16, marginBottom: 12,
  },
  cardIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15.5, fontWeight: '700', color: colors.ink },
  cardSub: { marginTop: 2, fontSize: 13, color: colors.muted },
  dim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 10 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line2, marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  sub: { marginTop: 6, fontSize: 13.5, lineHeight: 19, color: colors.muted },
  input: {
    marginTop: 16, height: 56, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2,
    paddingHorizontal: 16, fontSize: 20, fontWeight: '700', letterSpacing: 2, color: colors.ink, minWidth: 0,
  },
  inputErr: { borderColor: colors.wrongLine },
  err: { marginTop: 6, fontSize: 12.5, color: colors.wrong },
  main: { marginTop: 16, height: 54, borderRadius: 27, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  mainTxt: { fontSize: 16, fontWeight: '700', color: colors.onRed },
  ghost: { marginTop: 8, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  ghostTxt: { fontSize: 14.5, fontWeight: '600', color: colors.mid },
  thanks: { marginTop: 16, backgroundColor: colors.panel2, borderRadius: 18, padding: 16 },
  thanksTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  thanksTxt: { marginTop: 4, fontSize: 13.5, lineHeight: 19, color: colors.mid },
  tester: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: colors.panel, borderRadius: 20,
    borderWidth: 1, borderColor: colors.line, padding: 16, marginBottom: 12,
  },
  testerTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  testerSub: { marginTop: 3, fontSize: 13, lineHeight: 18, color: colors.muted },
  testerBtn: {
    marginTop: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6,
    height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.ink,
  },
  testerBtnTxt: { fontSize: 14, fontWeight: '700', color: colors.bg },
}));
