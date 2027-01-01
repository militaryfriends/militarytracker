/**
 * 회원가입 — 로그인과 같은 다크 브랜드 화면(인트로는 없이 작은 로고만). 항상 다크(src/components/auth/palette.ts).
 */
import { useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View,
  type TextInput,
} from 'react-native';
import { Text } from '../../src/components/Text';
import type { TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { signUpWithEmail } from '../../src/services/authService';
import { redeemPromo } from '../../src/services/billingService';
import { INVITE_CODE_IN_APP, LEGAL } from '../../src/config/entitlements';
import { isProSub } from '../../src/utils/subscription';
import { OFFER_LABEL, byInviteCode, waitlistOffer } from '../../src/utils/waitlistOffer';
import { useAuthStore } from '../../src/stores/authStore';
import { showAlert } from '../../src/utils/alert';
import { BrandMark } from '../../src/components/brand/BrandMark';
import { AuthField } from '../../src/components/auth/AuthField';
import { SocialButtons, useSocialSupport } from '../../src/components/auth/SocialButtons';
import { NO_SOCIAL, anySocial } from '../../src/services/socialAuth';
import { D } from '../../src/components/auth/palette';
import { FONT, PressableScale, haptic } from '../../src/ui';
import { t, tr } from '../../src/i18n';
import { useKeyboardInset } from '../../src/hooks/useKeyboardInset';
import { PW_HINT, PW_IOS_RULES, PW_OK, PW_SAME, emailIssue, passwordAgainIssue, passwordIssue } from '../../src/utils/password';

const enter = (i: number) => FadeInDown.duration(420).delay(60 * i);

export default function SignupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // 안드로이드는 edge-to-edge 라 키보드가 떠도 창이 줄지 않는다 — 키보드 높이(내비게이션 바 포함)만큼 아래 여백을 줘야
  // 키보드를 띄운 채로 동의 칸 · 가입 버튼까지 밀어 올릴 수 있다(12/22 실기기 r01pre S3-6). iOS 는 KeyboardAvoidingView 가 맡아 0
  const kb = useKeyboardInset();
  const reduce = useReducedMotion();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [loading, setLoading] = useState(false);
  // 초대 코드(지인 테스트 · INVITE_CODE_IN_APP) — 가입하면서 바로 적용한다. 지인 대부분이 코드를 받아 오니 칸을 처음부터 펼쳐 둔다
  const [codeOpen, setCodeOpen] = useState(true);
  const [code, setCode] = useState('');
  // 건강(신체) 정보는 민감정보라 별도 동의가 필요하다 — 셋 다 필수
  const [agree, setAgree] = useState({ terms: false, privacy: false, health: false });
  const allAgreed = agree.terms && agree.privacy && agree.health;
  // 어떤 버튼이 뜨는지 알기 전에는 아래 칸을 그리지 않는다(보통 눈 깜짝할 새). 칸이 들어오는 움직임 도중에 버튼이 끼어들면,
  // 안드로이드 11 · 14 · 16 에서 구글 버튼은 안 보이고 비밀번호와 비밀번호 확인 사이가 버튼 높이만큼 비었다(1/1)
  const sup = useSocialSupport();
  const social = sup ?? NO_SOCIAL;
  // 구글 · 애플로 가입하는 중 — 이메일 가입과 겹치지 않게 [가입하기]를 잠근다
  const [socialBusy, setSocialBusy] = useState(false);
  // 안 되는 까닭은 칸 아래 빨간 작은 글씨로(12/29 대표). 칸을 떠나거나 [가입하기]를 누른 뒤부터 보이고, 고치면 바로 사라진다
  const [seen, setSeen] = useState({ name: false, email: false, pw: false, again: false });
  const see = (k: 'name' | 'email' | 'pw' | 'again') => () => setSeen((s) => (s[k] ? s : { ...s, [k]: true }));
  /** 서버가 이 비밀번호를 거절했다. 고쳐 치면 지운다 */
  const [pwRefused, setPwRefused] = useState(false);
  const nameErr = displayName.trim() ? null : '닉네임을 적어 주세요.';
  const emailErr = emailIssue(email);
  const pwIssue = passwordIssue(password, { email, name: displayName });
  const pwErr = pwRefused ? '많이 쓰여서 쉽게 뚫리는 비밀번호예요. 다른 걸로 해 주세요.' : pwIssue && (pwIssue.now || seen.pw) ? pwIssue.msg : null;
  const againIssue = passwordAgainIssue(password, again);
  const againErr = againIssue && (againIssue.now || seen.again) ? againIssue.msg : null;
  const nameRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const pwRef = useRef<TextInputInstance>(null);
  const againRef = useRef<TextInputInstance>(null);

  // 빠르게 두 번 누르면 loading(state)이 다음 그림 전이라 두 번째도 지나갔다 — 바로 바뀌는 ref 로 막는다(온7, 12/21 7회차 B2)
  const busyRef = useRef(false);
  async function handleSignup() {
    if (busyRef.current) return;
    // 화면 위에서 아래 순서로, 처음 틀린 칸으로 데려간다. 까닭은 칸마다 아래에 보인다. 비밀번호 다음이 동의
    const wrong = nameErr ? nameRef : emailErr ? emailRef : pwIssue ? pwRef : againIssue ? againRef : null;
    if (wrong) {
      haptic.warn();
      setSeen({ name: true, email: true, pw: true, again: true });
      wrong.current?.focus();
      return;
    }
    if (!allAgreed) {
      haptic.warn();
      showAlert('동의 필요', '이용약관·개인정보·건강정보 수집에 모두 동의해야 가입할 수 있습니다.');
      return;
    }
    busyRef.current = true;
    setLoading(true);
    try {
      const u = await signUpWithEmail(email.trim(), password, displayName.trim());
      // 구독(session.ts)이 문서를 받기 전에 온보딩으로 확실히 넘긴다 — 같은 값이 곧 구독으로도 들어온다
      useAuthStore.getState().setUser(u);
      haptic.success();
      // 초대 코드 — 계정이 생긴 뒤에 서버가 확인한다. 틀려도 가입은 그대로(홈의 '초대 코드가 있나요?'에서 다시 넣을 수 있다)
      const c = code.trim();
      if (INVITE_CODE_IN_APP && c) {
        redeemPromo(c)
          .then((sub) => {
            useAuthStore.getState().patchUser({ sub });
            // 2027-01-01 부터는 자격만 확인된 상태 — 결제 수단을 등록해야 시작된다(온보딩 뒤 오늘 탭에 '무료 받기'가 뜬다)
            const w = isProSub(sub) ? null : waitlistOffer(sub);
            if (w) {
              showAlert(
                byInviteCode(sub) ? '초대 코드가 확인됐어요' : '대기자 명단에 있으시네요!',
                t('오늘 탭에서 결제 수단만 등록하시면 PREMIUM {label}이 무료예요. 지금 내시는 돈은 0원이고, 불편하시면 바로 취소하실 수 있어요.', { label: OFFER_LABEL[w] }),
              );
              return;
            }
            showAlert('초대 코드 적용', "MAX를 무료로 쓰실 수 있어요. 쓰다가 불편한 점은 설정의 '의견 · 오류 보내기'에 마음껏 남겨 주세요.");
          })
          .catch((e: unknown) => showAlert('초대 코드', t("{msg} 가입은 완료됐어요. 오늘 탭의 '초대 코드가 있나요?'에서 다시 넣을 수 있어요.", { msg: e instanceof Error ? e.message : t('코드를 확인하지 못했습니다.') })));
      }
    } catch (e: any) {
      haptic.error();
      // 구글 · 애플로 가입한 사람도 여기로 온다 — 막다른 안내 대신 로그인으로 보낸다(로그인 화면이 어떤 방법이었는지 알려 준다)
      if (e.code === 'auth/email-already-in-use') {
        showAlert('이미 가입한 이메일이에요', '처음 가입한 방법으로 로그인해 주세요.', [
          { text: '닫기', style: 'cancel' },
          { text: '로그인하기', onPress: toLogin },
        ]);
        return;
      }
      if (e.code === 'auth/weak-password' || e.code === 'auth/password-does-not-meet-requirements') {
        setPwRefused(true);
        pwRef.current?.focus();
        return;
      }
      const msg =
        e.code === 'auth/invalid-email'
          ? '올바른 이메일 형식이 아닙니다.'
          // 로그인 화면처럼 원인을 나눠 알린다(온8, 12/21 7회차 B2)
          : e.code === 'auth/network-request-failed'
          ? '네트워크 연결을 확인해주세요.'
          // 한 인터넷 주소에서 한 시간에 만들 수 있는 계정 수가 정해져 있다(Firebase). 부대 와이파이처럼 여럿이 함께 쓰는 곳에서 걸린다(1/1)
          : e.code === 'auth/too-many-requests' || e.code === 'auth/quota-exceeded'
          ? '같은 인터넷에서 가입이 몰려 잠시 막혔어요. 와이파이를 끄거나 켜서 다른 인터넷으로 다시 해 주세요.'
          : e.code === 'auth/operation-not-allowed'
          ? '이 가입 방법은 아직 준비 중이에요.'
          : '회원가입에 실패했습니다. 다시 시도해주세요.';
      showAlert('회원가입 실패', msg);
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }

  // 로그인 화면에서 왔으면 뒤로, 아니면(기능 슬라이드 · 둘러보기에서 옴) 로그인으로 바꾼다 — 예전엔 뒤로 가서 슬라이드로 돌아갔다(12/16)
  const { from } = useLocalSearchParams<{ from?: string }>();
  const toLogin = () => (from === 'login' && router.canGoBack() ? router.back() : router.replace('/auth/login'));

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16, paddingBottom: (kb || insets.bottom) + 8 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={enter(0)} style={styles.header}>
            <BrandMark size={56} still={reduce} glintDelay={900} />
            <Text style={styles.word}>MILITARY TRACKER</Text>
            <Text style={styles.sub}>계정을 만들고 시작하세요</Text>
          </Animated.View>

          {/* 구글 · 애플로 바로(1.1.3 빌드부터 · 설정이 있을 때만) — 입력칸 없이 끝난다 */}
          {sup === null ? null : <>
          {anySocial(social) ? (
            <Animated.View entering={enter(1)} style={styles.socialBox}>
              <SocialButtons sup={social} onBusy={setSocialBusy} disabled={loading} />
              <View style={styles.orRow}><View style={styles.orLine} /><Text style={styles.orTxt}>또는 이메일로 가입</Text><View style={styles.orLine} /></View>
            </Animated.View>
          ) : null}
          <View style={styles.form}>
            <Animated.View entering={enter(1)}>
              <AuthField ref={nameRef} label="닉네임" value={displayName} onChangeText={setDisplayName} maxLength={20}
                error={seen.name && !!nameErr} note={seen.name ? nameErr : null}
                returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} />
            </Animated.View>
            <Animated.View entering={enter(2)}>
              <AuthField ref={emailRef} label="이메일" value={email} onChangeText={setEmail}
                onBlur={() => { if (email.trim()) see('email')(); }} error={seen.email && !!emailErr} note={(seen.email ? emailErr : null) ?? '사전 신청하셨다면 그때 적은 이메일로 가입해 주세요.'}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email"
                textContentType="emailAddress" returnKeyType="next" onSubmitEditing={() => pwRef.current?.focus()} />
            </Animated.View>
            <Animated.View entering={enter(3)}>
              <AuthField ref={pwRef} label="비밀번호" value={password} onChangeText={(v) => { setPassword(v); setPwRefused(false); }} secure
                onBlur={() => { if (password) see('pw')(); }} error={!!pwErr} note={pwErr ?? (pwIssue ? PW_HINT : PW_OK)} passwordRules={PW_IOS_RULES}
                autoComplete="new-password" textContentType="newPassword" returnKeyType="next" onSubmitEditing={() => againRef.current?.focus()} />
            </Animated.View>
            {/* 12/24 에 뺐다가 12/31 대표 말로 다시 넣었다. 두 칸이 다르면 가입되지 않는다 */}
            <Animated.View entering={enter(3)}>
              <AuthField ref={againRef} label="비밀번호 확인" value={again} onChangeText={setAgain} secure
                onBlur={() => { if (again) see('again')(); }} error={!!againErr} note={againErr ?? (again && !againIssue ? PW_SAME : null)} passwordRules={PW_IOS_RULES}
                autoComplete="new-password" textContentType="newPassword" returnKeyType="done" />
            </Animated.View>

            {INVITE_CODE_IN_APP ? (
              codeOpen ? (
                <Animated.View entering={enter(0)}>
                  <AuthField label="초대 코드 (선택)" value={code} onChangeText={(v) => setCode(v.toUpperCase())}
                    autoCapitalize="characters" autoCorrect={false} maxLength={40} returnKeyType="done" />
                </Animated.View>
              ) : (
                <Pressable onPress={() => { haptic.select(); setCodeOpen(true); }} style={styles.codeLink} hitSlop={6} accessibilityRole="button">
                  <Text style={styles.codeLinkTxt}>초대 코드가 있어요</Text>
                </Pressable>
              )
            ) : null}

            <Animated.View entering={enter(4)} style={styles.agreeBox}>
              <Pressable
                style={styles.agreeAll}
                onPress={() => {
                  haptic.select();
                  setAgree(allAgreed ? { terms: false, privacy: false, health: false } : { terms: true, privacy: true, health: true });
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: allAgreed }}
              >
                <Text style={[styles.box, allAgreed && styles.boxOn]}>{allAgreed ? '✓' : ''}</Text>
                <Text style={styles.agreeAllTxt}>모두 동의합니다</Text>
              </Pressable>
              <Consent on={agree.terms} onToggle={() => setAgree((a) => ({ ...a, terms: !a.terms }))}
                label="[필수] 만 14세 이상 · 이용약관 동의" url={LEGAL.terms} />
              <Consent on={agree.privacy} onToggle={() => setAgree((a) => ({ ...a, privacy: !a.privacy }))}
                label="[필수] 개인정보 수집·이용 동의" url={LEGAL.privacy} />
              <Consent on={agree.health} onToggle={() => setAgree((a) => ({ ...a, health: !a.health }))}
                label="[필수] 건강정보(신체·운동 기록) 수집·이용 동의" url={LEGAL.privacy} />
            </Animated.View>

            {/* 동의 전에도 눌린다 — 잠가 두면 '왜 안 되지'로 끝났다. 누르면 무엇이 빠졌는지 말한다(12/25) */}
            <Animated.View entering={enter(5)}>
              <PressableScale
                style={[styles.btn, !allAgreed && styles.btnWait]}
                onPress={handleSignup}
                disabled={loading || socialBusy}
                accessibilityLabel={t('가입하기')}
                accessibilityState={{ disabled: loading, busy: loading }}
              >
                {loading ? <ActivityIndicator color={D.bg} /> : <Text style={styles.btnTxt}>가입하기</Text>}
              </PressableScale>
            </Animated.View>
          </View>
          </>}

          <View style={styles.fill} />

          <View style={styles.footer}>
            <Text style={styles.footerTxt}>이미 계정이 있으신가요?</Text>
            <PressableScale haptic="select" scaleTo={0.97} onPress={toLogin} style={styles.textBtn}>
              <Text style={styles.link}>로그인</Text>
            </PressableScale>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Consent({ on, onToggle, label, url }: { on: boolean; onToggle: () => void; label: string; url: string }) {
  return (
    <View style={styles.consentRow}>
      <Pressable
        style={styles.consentMain}
        onPress={() => { haptic.select(); onToggle(); }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={tr(label)}
      >
        <Text style={[styles.box, on && styles.boxOn]}>{on ? '✓' : ''}</Text>
        <Text style={styles.consentTxt}>{label}</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL(url)} hitSlop={10} accessibilityRole="link" accessibilityLabel={t('{label} 내용 보기', { label: tr(label) })}>
        <Text style={styles.consentLink}>보기</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg, overflow: 'hidden' },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 24 },
  header: { alignItems: 'center' },
  word: { marginTop: 8, fontFamily: FONT.numSemi, fontSize: 20, lineHeight: 24, color: D.ink, letterSpacing: 20 * 0.24, paddingLeft: 20 * 0.24 },
  sub: { marginTop: 4, fontSize: 13, color: D.muted },
  form: { marginTop: 20, gap: 10 },
  codeLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  codeLinkTxt: { fontSize: 13, color: D.mid, textDecorationLine: 'underline' },
  socialBox: { marginTop: 24 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, marginBottom: -12 },
  orLine: { flex: 1, height: 1, backgroundColor: D.line },
  orTxt: { fontSize: 12.5, color: D.muted },
  agreeBox: {
    marginTop: 2, backgroundColor: D.panel, borderRadius: 12,
    borderWidth: 1, borderColor: D.line, paddingHorizontal: 12, paddingVertical: 4, gap: 0,
  },
  agreeAll: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: D.line, marginBottom: 2, minHeight: 42 },
  agreeAllTxt: { fontSize: 14, fontWeight: '700', color: D.ink },
  consentRow: { flexDirection: 'row', alignItems: 'center', minHeight: 38 },
  consentMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  consentTxt: { fontSize: 13, color: D.mid, flexShrink: 1 },
  consentLink: { fontSize: 12, color: D.muted, textDecorationLine: 'underline', paddingHorizontal: 4 },
  box: {
    width: 22, height: 22, flexShrink: 0, borderRadius: 6, borderWidth: 1, borderColor: D.line2,
    color: D.bg, fontSize: 14, fontWeight: '800', textAlign: 'center', lineHeight: 21, overflow: 'hidden',
  },
  boxOn: { backgroundColor: D.ink, borderColor: D.ink },
  btn: { marginTop: 8, height: 54, borderRadius: 12, backgroundColor: D.ink, alignItems: 'center', justifyContent: 'center' },
  btnWait: { opacity: 0.4 },
  btnTxt: { color: D.bg, fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 12 },
  footerTxt: { color: D.muted, fontSize: 13.5 },
  textBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  link: { color: D.ink, fontWeight: '700', fontSize: 13.5 },
});
