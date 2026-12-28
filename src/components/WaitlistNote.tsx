/**
 * 사전 신청(대기자) · 초대 코드(2027-01-01부터) 무료 자격이 확인됐는데 아직 시작 전이면 홈에서 한 줄로 알려 준다(2026-11-28 대표 결정 · 문구).
 * 무료 기간은 결제 수단을 등록해야 시작된다 — 누르면 구독 화면. 시작하면(스토어 구독이 생기면) 저절로 사라진다.
 *
 * 12/25: 이메일 인증 전이면 '사전 신청하셨나요?'를 보인다. 인증해야 명단이 확인되는데, 가입할 때 인증 메일을 보낸다는 말이
 * 앱 어디에도 없어 모르고 지나갔다. 사전 신청을 안 한 사람은 닫으면 다시 안 뜬다.
 * 12/29: 신청한 이메일과 다른 이메일로 로그인한 사람에게도 묻는다(askSignup). 누르면 바로 번호 확인 창이 열린다.
 */
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { useEntitlement } from '../hooks/useEntitlement';
import { auth } from '../services/firebase';
import { useAuthStore } from '../stores/authStore';
import { useFreeOffer } from '../services/offerUsed';
import { OFFER_LABEL, askSignup, byInviteCode, noSignupKey, waitlistOffer } from '../utils/waitlistOffer';
import { WaitlistPhoneSheet } from './WaitlistPhone';
import { t } from '../i18n';

/** 서버가 명단을 확인할 시간. 이만큼 지나도 답이 없으면 물어본다 */
const ANSWER_WAIT_MS = 6000;

export function WaitlistNote() {
  const router = useRouter();
  const patchUser = useAuthStore((st) => st.patchUser);
  const [phone, setPhone] = useState(false);
  // 창은 여기에 둔다. 자격이 확인되는 순간 안내가 바뀌어도 확인됐다는 글이 남는다
  return (
    <>
      <Note onPhone={() => setPhone(true)} />
      <WaitlistPhoneSheet open={phone} onClose={() => setPhone(false)} onFound={(next) => patchUser({ sub: next })}
        onNext={() => { setPhone(false); if (Platform.OS !== 'web') router.push('/subscribe'); }}
        onVerify={() => { setPhone(false); router.push('/subscribe'); }} />
    </>
  );
}

function Note({ onPhone }: { onPhone: () => void }) {
  useThemeMode();
  const router = useRouter();
  const { sub, pro } = useEntitlement();
  const offer = useFreeOffer(sub, pro);
  // 자격은 있는데 이 App Store 계정으로 못 쓰는 사람에게는 아무 말도 하지 않는다(까닭은 구독 화면에 있다)
  if (!offer) return !pro && !waitlistOffer(sub) && sub.waitlist !== 'claimed' ? <AskNote waitlist={sub.waitlist} onPhone={onPhone} /> : null;
  const label = OFFER_LABEL[offer];
  const code = byInviteCode(sub);
  return (
    <PressableScale onPress={() => router.push('/subscribe')} style={s.box} accessibilityRole="button"
      accessibilityLabel={code ? t('초대 코드 {label} 무료 받기', { label }) : t('대기자 명단 혜택 {label} 무료 받기', { label })}>
      <Text style={s.title}>{code
        ? t('초대 코드가 확인됐어요! {label} 무료 혜택이 있어요', { label })
        : t('대기자 명단에 있으시네요! {label} 무료 혜택이 있어요', { label })}</Text>
      <Text style={s.sub}>결제 수단만 등록하시면 돼요 · 오늘은 0원, 바로 취소하실 수 있어요 ›</Text>
    </PressableScale>
  );
}

function AskNote({ waitlist, onPhone }: { waitlist?: string; onPhone: () => void }) {
  const uid = auth.currentUser?.uid ?? null;
  const [hidden, setHidden] = useState(true);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), ANSWER_WAIT_MS);
    return () => clearTimeout(id);
  }, [uid]);
  useEffect(() => {
    let live = true;
    if (!uid) return;
    AsyncStorage.getItem(noSignupKey(uid)).then((v) => { if (live) setHidden(!!v); }).catch(() => { if (live) setHidden(false); });
    return () => { live = false; };
  }, [uid]);
  const fu = auth.currentUser;
  if (!uid || hidden || !askSignup({ waitlist, verified: fu?.emailVerified !== false, email: fu?.email, waited })) return null;
  return (
    <View style={[s.box, s.row]}>
      <PressableScale style={{ flex: 1 }} onPress={onPhone} accessibilityRole="button">
        <Text style={s.title}>사전 신청하셨나요?</Text>
        <Text style={s.sub}>휴대폰 번호로 무료 혜택을 확인하세요 ›</Text>
      </PressableScale>
      <PressableScale hitSlop={12} onPress={() => { setHidden(true); AsyncStorage.setItem(noSignupKey(uid), '1').catch(() => {}); }}
        accessibilityRole="button" accessibilityLabel={t('닫기')}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.line2, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12, color: colors.mid, marginTop: 4, lineHeight: 17 },
}));
