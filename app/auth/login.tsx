/**
 * 로그인 — 브랜드 인트로 모션 (디자인 캔버스 "밀리터리트래커 로그인 모션").
 *
 * 화면 전체가 시계 하나(clock, ms)로 움직인다 — 시간표는 src/components/brand/intro.ts.
 *   · 앱을 막 켰으면 스플래시를 이어받는다(HANDOFF): 스플래시와 같은 자리 · 크기의 로고로 첫 장면을 그리고
 *     스플래시를 걷은 뒤, 질감 M 이 켜지고 → 빛이 고리를 지나고 → 위로 올라가며 입력칸이 나온다.
 *   · 웹 첫 화면 · 로고를 눌러 다시 볼 때는 빈 화면에서 고리부터 그린다(INTRO).
 *   · 인트로 중 화면을 누르면 건너뛴다. 동작 줄이기면 처음부터 완성된 화면.
 *     두 번째부터(로그아웃 뒤)는 로고가 다 켜진 데서 시작한다.
 * 로그인 중에는 로고의 고리가 진행 표시가 되고, 성공하면 고리가 한 바퀴 완성된다.
 * 화면 이동은 세션(session.ts)이 사용자 문서를 받으면 라우팅 가드가 한다 — 여기서 기다리지 않는다.
 *
 * 테마와 상관없이 항상 다크(src/components/auth/palette.ts).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View,
  type LayoutChangeEvent, type ScrollViewInstance, type StyleProp, type TextInput, type ViewStyle,
} from 'react-native';
import { Text } from '../../src/components/Text';
import type { TextInputInstance } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSequence, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { signInWithEmail, resetPassword } from '../../src/services/authService';
import { showAlert } from '../../src/utils/alert';
import { askSupport, kakaoCsNow } from '../../src/utils/contact';
import { BrandMark, type BrandPhase } from '../../src/components/brand/BrandMark';
import { HANDOFF, INTRO, easeInOutQuart, easeOutQuart, seg, type Timeline } from '../../src/components/brand/intro';
import { SPLASH_DY, SPLASH_FRAME } from '../../src/components/brand/geometry';
import { hideSplash, splashUp } from '../../src/components/brand/splash';
import { AuthField } from '../../src/components/auth/AuthField';
import { SocialButtons, useSocialSupport } from '../../src/components/auth/SocialButtons';
import { NO_SOCIAL, anySocial } from '../../src/services/socialAuth';
import { bioElse, companiesShown } from '../../src/utils/socialLogin';
import { D } from '../../src/components/auth/palette';
import { FONT, PressableScale, haptic } from '../../src/ui';
import { BioError, bioLogin, bioName, bioOwner, bioSupport, markLogin, maskEmail, type BioKind } from '../../src/services/biometric';
import { euRoOf } from '../../src/utils/josa';
import { t, useLang, LANG_NAME } from '../../src/i18n';
import { useKeyboardInset } from '../../src/hooks/useKeyboardInset';

/** 이 실행에서 인트로를 이미 봤는지 — 두 번째부터는 짧게 */
let introSeen = false;

const LOGO = 132;   // 완성 후 로고 크기
const BIG = SPLASH_FRAME.size;   // 인트로 중 로고 크기 = 스플래시 로고 크기 (크게 그려 두고 줄인다 — 줄이는 쪽이 선명하다)
const TOP_GAP = 36;
const WORD = 25;    // 워드마크 글자 크기

type RiseProps = { clock: SharedValue<number>; T: Timeline; i: number; style?: StyleProp<ViewStyle>; children: ReactNode };

function Rise({ clock, T, i, style, children }: RiseProps) {
  const a = useAnimatedStyle(() => {
    const p = easeOutQuart(seg(clock.value, T.up.d + i * T.up.step, T.up.dur));
    return { opacity: p, transform: [{ translateY: 18 * (1 - p) }] };
  }, [T, i]);
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** 키보드가 다 내려가는 시간보다 조금 길게 — 그 전에 내리면 덜 내려간 자리에서 멈춘다 */
const KEYBOARD_AWAY_MS = 350;

const wrongPassword = (code: string) =>
  code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential';

const errorMessage = (code: string) =>
  wrongPassword(code)
    ? '이메일 또는 비밀번호가 올바르지 않습니다.'
    : code === 'auth/invalid-email'
    ? '올바른 이메일 형식이 아닙니다.'
    : code === 'auth/too-many-requests'
    ? '시도가 너무 많습니다. 잠시 후 다시 시도해주세요.'
    : code === 'auth/network-request-failed'
    ? '네트워크 연결을 확인해주세요.'
    : code === 'auth/user-disabled'
    ? '사용이 중지된 계정입니다.'
    : '로그인에 실패했습니다. 다시 시도해주세요.';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // 안드로이드 키보드 높이(내비게이션 바 포함) — 창이 줄지 않으니 그만큼 아래 여백을 줘 버튼까지 밀어 올릴 수 있게(가입 화면과 같은 문제, r01pre S3-6)
  const kb = useKeyboardInset();
  const lang = useLang();
  const frame = useSafeAreaFrame();
  const reduce = useReducedMotion();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phase, setPhase] = useState<BrandPhase>('idle');
  const [msg, setMsg] = useState('');
  // 로그인이 한 번 막혔거나 재설정 메일을 부른 뒤에만 '문의하기'를 보인다(12/25) — 앱 안 의견 보내기는 로그인해야 쓸 수 있다
  const [stuck, setStuck] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [run, setRun] = useState(0);
  // 어디서 시작할지 — 앱을 막 켰으면 스플래시를 이어받고, 웹 첫 화면은 처음부터 그리고, 그 뒤로는 로고가 켜진 데서
  const [init] = useState(() => {
    if (reduce) return { T: HANDOFF, at: HANDOFF.end };
    if (splashUp()) return { T: HANDOFF, at: 0 };
    if (Platform.OS === 'web' && !introSeen) return { T: INTRO, at: 0 };
    return { T: HANDOFF, at: HANDOFF.short };
  });
  const [T, setT] = useState<Timeline>(init.T);
  const startAt = init.at;
  const [ready, setReady] = useState(startAt >= init.T.up.d);
  const pwRef = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  // 이 기기에 생체 로그인을 켜 둔 계정이 있으면 버튼을 보인다(1.1.1 빌드부터 — 모듈이 없으면 안 보인다)
  const [bio, setBio] = useState<{ kind: BioKind; email: string } | null>(null);
  const social = useSocialSupport() ?? NO_SOCIAL;
  // 구글 · 애플로 로그인하는 중 — 이메일 로그인과 겹치지 않게 다른 버튼을 잠근다
  const [socialBusy, setSocialBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([bioSupport(), bioOwner()]).then(([sup, owner]) => {
      if (alive && sup.login && owner) setBio({ kind: sup.kind, email: owner.email });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const clock = useSharedValue(startAt);
  const shake = useSharedValue(0);
  const out = useSharedValue(0);

  const play = useCallback((from: number, tl: Timeline) => {
    cancelAnimation(clock);
    clock.value = from;
    clock.value = withTiming(tl.end, { duration: tl.end - from, easing: Easing.linear });
  }, [clock]);

  useEffect(() => {
    introSeen = true;
    if (init.at < init.T.end) play(init.at, init.T);
  }, [play, init]);

  // 입력칸이 올라오기 시작하면 만질 수 있게
  useAnimatedReaction(
    () => clock.value >= T.up.d,
    (now, prev) => {
      if (now !== prev) runOnJS(setReady)(now);
    },
    [T]
  );

  const skip = () => {
    cancelAnimation(clock);
    clock.value = withTiming(T.end, { duration: 260, easing: Easing.out(Easing.cubic) });
  };
  const replay = () => {
    if (phase !== 'idle') return;
    haptic.select();
    setMsg('');
    setT(INTRO);
    setRun((r) => r + 1);
    play(0, INTRO);
  };

  // 로고 · 워드마크: 스플래시 로고 자리(화면 가운데)에서 시작해 위로 올라간다.
  // 높이는 첫 렌더부터 맞아야 스플래시와 겹친다 — 세이프에리어 프레임(= 화면)으로 시작하고 레이아웃으로 확인한다.
  const [rootH, setRootH] = useState(frame.height);
  const onRootLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (Math.abs(h - rootH) > 0.5) setRootH(h);
    // 같은 장면이 그려진 다음에 스플래시를 걷는다 (이미 걷혔으면 아무 일 없음)
    requestAnimationFrame(() => requestAnimationFrame(hideSplash));
  };
  const headerTop = insets.top + TOP_GAP;
  const startCenter = rootH / 2 + SPLASH_DY;
  const dyLogo = startCenter - (headerTop + LOGO / 2);
  const dyWord = startCenter + BIG / 2 + 22 - (headerTop + LOGO + 16);

  const logoStyle = useAnimatedStyle(() => {
    const p = easeInOutQuart(seg(clock.value, T.rise.d, T.rise.dur));
    const z = out.value;
    return {
      opacity: 1 - z,
      transform: [{ translateY: dyLogo * (1 - p) }, { scale: (LOGO / BIG + (1 - LOGO / BIG) * (1 - p)) * (1 + 5 * z) }],
    };
  }, [dyLogo, T]);
  const wordStyle = useAnimatedStyle(() => {
    const p = easeInOutQuart(seg(clock.value, T.rise.d, T.rise.dur));
    return { opacity: 1 - out.value, transform: [{ translateY: dyWord * (1 - p) }] };
  }, [dyWord, T]);
  // 넓게 벌어진 자간이 좁혀지며 나타난다 (가운데 정렬이 흔들리지 않게 왼쪽에도 같은 만큼)
  const trackStyle = useAnimatedStyle(() => {
    const p = easeOutQuart(seg(clock.value, T.track.d, T.track.dur));
    const ls = WORD * (0.24 + 0.48 * (1 - p));
    return { opacity: p, letterSpacing: ls, paddingLeft: ls };
  }, [T]);
  const formStyle = useAnimatedStyle(() => ({
    opacity: 1 - out.value,
    transform: [{ translateX: shake.value }, { translateY: 16 * out.value }],
  }));

  const fail = (text: string) => {
    setMsg(text);
    haptic.error();
    shake.value = withSequence(
      withTiming(-9, { duration: 70 }), withTiming(8, { duration: 70 }), withTiming(-5, { duration: 70 }),
      withTiming(3, { duration: 70 }), withTiming(0, { duration: 70 })
    );
  };

  async function handleLogin() {
    if (busy) return;
    if (!email.trim() || !password) {
      fail('이메일과 비밀번호를 모두 입력해주세요.');
      return;
    }
    setMsg('');
    setPhase('loading');
    try {
      await signInWithEmail(email.trim(), password);
      markLogin(true);
      // 고리가 한 바퀴 완성되고 화면이 걷힌다 — 이동은 라우팅 가드가 한다
      setPhase('success');
      haptic.success();
      out.value = withDelay(420, withTiming(1, { duration: 520, easing: Easing.in(Easing.cubic) }));
    } catch (e: any) {
      setPhase('idle');
      setStuck(true);
      const code = e?.code ?? '';
      // 비밀번호가 없는 계정(구글 · 애플로 가입했거나, 그쪽으로 들어온 뒤 비밀번호가 지워진 사람)도 같은 오류로 온다 — 버튼이 있을 때만 알려 준다
      const names = companiesShown(social);
      if (names && wrongPassword(code)) {
        fail(t('이메일 또는 비밀번호가 맞지 않아요. {names}로 로그인한 적이 있으면 아래 {names} 버튼을 눌러 주세요.', { names }));
        showSocial();
      } else fail(errorMessage(code));
    }
  }

  /** 구글 · 애플 버튼은 맨 아래라 작은 폰에서는 화면 밖이다 — 그 버튼을 누르라고 했으면 보이는 데까지 내려 준다(키보드가 내려간 뒤에) */
  function showSocial() {
    Keyboard.dismiss();
    setTimeout(() => scroll.current?.scrollToEnd({ animated: !reduce }), KEYBOARD_AWAY_MS);
  }

  async function handleBio() {
    if (busy) return;
    setMsg('');
    setPhase('loading');
    try {
      await bioLogin(anySocial(social));
      markLogin(false);
      setPhase('success');
      haptic.success();
      out.value = withDelay(420, withTiming(1, { duration: 520, easing: Easing.in(Easing.cubic) }));
    } catch (e) {
      setPhase('idle');
      setStuck(true);
      // 등록이 무효가 됐으면 버튼을 내린다
      if (e instanceof BioError && e.code === 'changed') setBio(null);
      fail(e instanceof BioError ? e.message : bioElse('fail', anySocial(social)));
    }
  }

  async function handleReset() {
    const target = email.trim();
    if (!target) {
      showAlert('이메일 입력', '가입하신 이메일을 먼저 입력해주세요.');
      return;
    }
    if (resetting) return; // 연타로 메일이 여러 통 나가지 않게
    setResetting(true);
    try {
      await resetPassword(target);
      showAlert('메일 발송', t('{target}으로 비밀번호 재설정 링크를 보냈습니다.\n메일함을 확인해주세요.', { target }));
    } catch (e: any) {
      showAlert(
        '발송 실패',
        e?.code === 'auth/invalid-email' ? '올바른 이메일 형식이 아닙니다.' : '메일 발송에 실패했습니다. 잠시 후 다시 시도해주세요.'
      );
    } finally {
      setResetting(false);
      setStuck(true);
    }
  }

  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (msg) setMsg('');
  };
  const busy = phase !== 'idle' || socialBusy;

  return (
    <View style={styles.root} onLayout={onRootLayout}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={[styles.scroll, { paddingTop: headerTop, paddingBottom: (kb || insets.bottom) + 16 }]}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={ready}
          showsVerticalScrollIndicator={false}
        >
          {/* 언어 — 처음 켤 때 고른 언어(app/language.tsx)를 여기서 다시 고른다. 지금 언어 이름을 그 언어로 보인다(12/9: 토글 → 언어 화면).
              스크롤 안에 둔다 — 밖에 두면 작은 폰에서 아래 버튼까지 내릴 때 로고 글자와 겹쳤다(12/28) */}
          <Pressable
            style={[styles.langBtn, { top: insets.top + 10 }]}
            hitSlop={12}
            onPress={() => router.push('/language?back=%2Fauth%2Flogin' as never)}
            accessibilityRole="button"
            accessibilityLabel={`${LANG_NAME[lang]} · Language`} // i18n-skip — 언어 이름은 그 언어로
          >
            <Ionicons name="globe-outline" size={13} color={D.mid} />
            <Text noTr style={styles.langTxt}>{LANG_NAME[lang]}</Text>
          </Pressable>
          <View style={styles.header}>
            <View style={styles.logoSlot}>
              <Animated.View style={[styles.logoBig, logoStyle]}>
                <Pressable onPress={replay} accessibilityRole="button" accessibilityLabel={t('인트로 다시 보기')}>
                  <BrandMark
                    key={run}
                    size={BIG}
                    clock={clock}
                    timeline={T}
                    phase={phase}
                    still={reduce}
                    glintDelay={Math.max(0, T.glint - (run ? 0 : startAt))}
                  />
                </Pressable>
              </Animated.View>
            </View>
            <Animated.View style={[styles.wordWrap, wordStyle]}>
              <Animated.Text style={[styles.word, trackStyle]} numberOfLines={1} allowFontScaling={false}>MILITARY TRACKER</Animated.Text>
            </Animated.View>
            <Rise clock={clock} T={T} i={0}>
              <Text style={styles.sub}>{t('자세 가이드를 보며 기록하는\n가장 단순한 트레이닝 앱')}</Text>
            </Rise>
          </View>

          <Animated.View style={[styles.form, formStyle]}>
            <Rise clock={clock} T={T} i={1}>
              <AuthField
                label="이메일"
                value={email}
                onChangeText={edit(setEmail)}
                error={!!msg}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={() => pwRef.current?.focus()}
                editable={!busy}
              />
            </Rise>
            <Rise clock={clock} T={T} i={2} style={styles.gap}>
              <AuthField
                ref={pwRef}
                label="비밀번호"
                value={password}
                onChangeText={edit(setPassword)}
                error={!!msg}
                secure
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={handleLogin}
                editable={!busy}
              />
            </Rise>
            <Text style={styles.msg} accessibilityRole="alert" accessibilityLiveRegion="polite">{msg}</Text>
            <Rise clock={clock} T={T} i={3}>
              <PressableScale
                style={[styles.btn, phase === 'loading' && styles.btnBusy]}
                onPress={handleLogin}
                disabled={phase === 'success' || socialBusy}
                accessibilityLabel={t('로그인')}
                accessibilityState={{ busy }}
              >
                {phase === 'loading' ? (
                  <>
                    <ActivityIndicator color={D.bg} size="small" />
                    <Text style={styles.btnTxt}>확인 중</Text>
                  </>
                ) : phase === 'success' ? (
                  <Ionicons name="checkmark" size={22} color={D.bg} />
                ) : (
                  <Text style={styles.btnTxt}>로그인</Text>
                )}
              </PressableScale>
            </Rise>
            {bio ? (
              <Rise clock={clock} T={T} i={4}>
                <PressableScale style={styles.bioBtn} onPress={handleBio} disabled={busy}
                  accessibilityLabel={t('{bioName}{v} 로그인, {email}', { bioName: bioName(bio.kind), v: euRoOf(bioName(bio.kind)), email: bio.email })}>
                  <Ionicons name={bio.kind === 'face' ? 'scan-outline' : 'finger-print-outline'} size={19} color={D.ink} />
                  <Text style={styles.bioTxt} numberOfLines={1}>{t('{bioName}{v} 로그인 · {maskEmail}', { bioName: bioName(bio.kind), v: euRoOf(bioName(bio.kind)), maskEmail: maskEmail(bio.email) })}</Text>
                </PressableScale>
              </Rise>
            ) : null}
            <Rise clock={clock} T={T} i={4} style={styles.center}>
              <PressableScale haptic={false} scaleTo={0.97} onPress={handleReset} style={styles.textBtn}>
                <Text style={styles.resetTxt}>비밀번호를 잊으셨나요?</Text>
              </PressableScale>
              {stuck ? (
                <PressableScale haptic={false} scaleTo={0.97} onPress={() => askSupport('밀리터리트래커 로그인 문의')} style={styles.textBtn} accessibilityRole="link">
                  <Text style={styles.resetTxt}>{kakaoCsNow() ? t('계속 안 되면 문의하기') : t('계속 안 되면 메일로 문의하기')}</Text>
                </PressableScale>
              ) : null}
            </Rise>
            {/* 구글 · 애플(1.1.3 빌드부터 · 설정이 있을 때만) */}
            {anySocial(social) ? (
              <Rise clock={clock} T={T} i={4}>
                <View style={styles.orRow}><View style={styles.orLine} /><Text style={styles.orTxt}>또는</Text><View style={styles.orLine} /></View>
                <SocialButtons sup={social} onBusy={setSocialBusy} disabled={phase !== 'idle'} />
              </Rise>
            ) : null}
          </Animated.View>

          <View style={styles.fill} />

          <Rise clock={clock} T={T} i={5} style={styles.footer}>
            <Text style={styles.footerTxt}>계정이 없으신가요?</Text>
            <PressableScale haptic="select" scaleTo={0.97} onPress={() => router.push('/auth/signup?from=login' as never)} style={styles.textBtn} disabled={busy}>
              <Text style={styles.link}>회원가입</Text>
            </PressableScale>
          </Rise>
          {/* 가입 없이 둘러보기 — 운동 루틴 · 종목과 자세 · 계산 근거(Apple 5.1.1(v), 12/7) */}
          <Rise clock={clock} T={T} i={5}>
            <PressableScale haptic="select" scaleTo={0.97} onPress={() => router.push('/browse' as never)} style={styles.browseBtn} disabled={busy}
              accessibilityRole="button">
              <Text style={styles.browseTxt}>가입 없이 둘러보기</Text>
            </PressableScale>
          </Rise>
        </ScrollView>
      </KeyboardAvoidingView>

      {!ready ? (
        <Pressable style={StyleSheet.absoluteFill} onPress={skip} accessibilityRole="button" accessibilityLabel={t('인트로 건너뛰기')} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg, overflow: 'hidden' },
  langBtn: { position: 'absolute', right: 18, zIndex: 5, flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(244,244,245,0.18)' },
  langTxt: { color: D.mid, fontSize: 12.5, fontWeight: '600' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, marginBottom: 12 },
  orLine: { flex: 1, height: 1, backgroundColor: D.line },
  orTxt: { fontSize: 12.5, color: D.muted },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 24 },
  header: { alignItems: 'center' },
  logoSlot: { width: LOGO, height: LOGO },
  logoBig: { position: 'absolute', left: (LOGO - BIG) / 2, top: (LOGO - BIG) / 2, width: BIG, height: BIG },
  wordWrap: { marginTop: 16, alignSelf: 'stretch', alignItems: 'center', pointerEvents: 'none' },
  word: { fontFamily: FONT.numSemi, fontSize: WORD, lineHeight: 30, color: D.ink, letterSpacing: WORD * 0.24 },
  sub: { marginTop: 10, fontSize: 13, lineHeight: 19, color: D.muted, textAlign: 'center' },
  form: { marginTop: 32 },
  gap: { marginTop: 12 },
  msg: { minHeight: 20, marginTop: 10, fontSize: 12.5, lineHeight: 18, color: D.wrong },
  btn: {
    marginTop: 12, height: 54, borderRadius: 12, backgroundColor: D.ink,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  btnBusy: { opacity: 0.85 },
  bioBtn: {
    marginTop: 10, height: 50, borderRadius: 12, borderWidth: 1, borderColor: D.line, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  bioTxt: { color: D.ink, fontSize: 14.5, fontWeight: '600', flexShrink: 1 },
  btnTxt: { color: D.bg, fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  center: { alignItems: 'center', marginTop: 4 },
  textBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  resetTxt: { color: D.muted, fontSize: 13 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 24 },
  footerTxt: { color: D.muted, fontSize: 13.5 },
  link: { color: D.ink, fontWeight: '700', fontSize: 13.5 },
  browseBtn: {
    marginTop: 8, height: 48, borderRadius: 24, borderWidth: 1, borderColor: D.line,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18,
  },
  browseTxt: { color: D.ink, fontSize: 14.5, fontWeight: '600' },
});
