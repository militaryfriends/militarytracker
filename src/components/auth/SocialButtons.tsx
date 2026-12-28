/**
 * 'Apple로 계속하기' · 'Google로 계속하기' 버튼 묶음(12/16) — 기능 슬라이드 · 로그인 · 가입 화면이 같이 쓴다.
 * 12/25 '카카오 로그인' · '네이버 로그인'을 더했다(스위치 SOCIAL.kakao · naver, 기본 꺼짐). 한국에서 가장 많이 쓰는 순서로 카카오가 맨 위.
 * 이 기기 · 빌드에서 안 되는 버튼은 숨는다(socialSupport). 아무것도 안 되면 아무것도 그리지 않는다.
 * 누르면: 이 기기에서 처음이거나 로그아웃 뒤면 약관 동의 시트 → 소셜 로그인. 화면 이동은 세션 · 라우팅 가드가 한다.
 * 항상 다크(로그인 화면 팔레트). 애플 · 구글 버튼 모양은 두 회사 지침대로다(12/28, 아래 GOOGLE · AppleButton).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { D } from './palette';
import { PressableScale, haptic } from '../../ui';
import { t } from '../../i18n';
import { LEGAL } from '../../config/entitlements';
import { showAlert } from '../../utils/alert';
import { askSupport } from '../../utils/contact';
import { hasSocialConsent, saveSocialConsent } from '../../services/socialConsent';
import { lastLoginWays } from '../../services/socialWays';
import { NO_SOCIAL, anySocial, appleMod, signInWithSocial, socialMessage, socialSupport, SocialCancel, type SocialKind } from '../../services/socialAuth';
import { finishKrWebReturn } from '../../services/socialKr';
import { SOCIAL } from '../../config/social';

/** 동의 시트가 닫히는 시간보다 조금 길게 — 닫혔다는 신호(onDismiss)가 안 와도 이만큼 뒤에는 로그인을 시작한다 */
const SHEET_CLOSE_MS = 900;
/** 로그인이 끝난 뒤 화면이 바뀔 때까지 버튼을 잠가 두는 시간의 끝 — 세션이 서버를 기다리는 시간(8초)보다 길게 */
const DONE_HOLD_MS = 12_000;

/** 이 기기 · 빌드에서 보일 소셜 버튼 — 화면이 '또는' 줄 같은 것을 함께 숨길 때 */
export function useSocialSupport(): Record<SocialKind, boolean> | null {
  const [sup, setSup] = useState<Record<SocialKind, boolean> | null>(null);
  useEffect(() => {
    let alive = true;
    socialSupport().then((v) => { if (alive) setSup(v); }).catch(() => { if (alive) setSup(NO_SOCIAL); });
    return () => { alive = false; };
  }, []);
  return sup;
}

interface Props {
  sup: Record<SocialKind, boolean> | null;
  /** 로그인하는 동안 — 화면이 이메일 로그인 · 가입 버튼을 같이 잠근다(두 로그인이 겹치지 않게) */
  onBusy?: (busy: boolean) => void;
  /** 화면이 이메일로 로그인 · 가입하는 중 */
  disabled?: boolean;
}

export function SocialButtons({ sup, onBusy, disabled = false }: Props) {
  const [busy, setBusy] = useState<SocialKind | null>(null);
  const [ask, setAsk] = useState<SocialKind | null>(null);
  // 로그아웃한 사람에게 그 계정이 어떻게 로그인하는지 — 다른 버튼을 누르면 빈 새 계정이 만들어진다
  const [ways, setWays] = useState<string[]>([]);
  useEffect(() => { lastLoginWays().then(setWays); }, []);
  // 누르는 순간 잠근다 — busy 는 다음 그림부터라 빠르게 두 번 누르면 로그인이 두 번 시작됐다
  const lock = useRef(false);
  // 동의를 마친 로그인 — 시트가 다 닫힌 뒤에 시작한다
  const next = useRef<SocialKind | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { next.current = null; clearTimeout(timer.current); }, []);
  // 웹 — 카카오 · 네이버에 다녀와 이 화면으로 돌아왔으면(주소에 표가 붙어 있다) 로그인을 마무리한다
  useEffect(() => {
    if (!SOCIAL.krOnWeb) return;
    finishKrWebReturn().then((r) => { if (r === 'done') haptic.success(); }).catch((e) => {
      showAlert('로그인 실패', socialMessage(e), [{ text: '확인' }]);
    });
  }, []);
  if (!sup || !anySocial(sup)) return null;

  const free = () => {
    lock.current = false;
    setBusy(null);
    onBusy?.(false);
  };

  const go = async (kind: SocialKind) => {
    lock.current = true;
    setBusy(kind);
    onBusy?.(true);
    try {
      await signInWithSocial(kind);
      haptic.success();
      // 화면이 바뀔 때까지(계정 정보를 받는 1~3초) 도는 표시를 그대로 둔다 — 바로 풀면 안 된 줄 알고 또 누른다
      timer.current = setTimeout(free, DONE_HOLD_MS);
    } catch (e) {
      free();
      if (e instanceof SocialCancel) return;
      haptic.error();
      showAlert('로그인 실패', socialMessage(e), [
        { text: '문의하기', onPress: () => askSupport('밀리터리트래커 로그인 문의') },
        { text: '확인' },
      ]);
    }
  };

  const press = async (kind: SocialKind) => {
    if (lock.current || disabled) return;
    lock.current = true;
    haptic.tap();
    // 동의 기록은 로그아웃 · 탈퇴 때 지운다(온10) — 다른 사람이 같은 폰으로 가입하면 시트를 다시 본다
    const agreed = await hasSocialConsent();
    if (agreed) go(kind);
    else setAsk(kind);
  };

  /** 동의를 마친 로그인을 시작한다 — 두 번 불려도 한 번만 */
  const start = () => {
    const kind = next.current;
    next.current = null;
    if (kind) go(kind);
  };

  const off = !!busy || disabled;
  return (
    <View style={s.wrap}>
      {ways.length ? <Text style={s.ways}>{t('이 기기에서 쓰던 계정은 {ways}로 로그인해요.', { ways: ways.map((w) => t(w)).join(' · ') })}</Text> : null}
      {sup.kakao ? (
        <PressableScale style={[s.btn, s.kakao]} onPress={() => press('kakao')} disabled={off}
          accessibilityRole="button" accessibilityLabel={t('카카오 로그인')}>
          {busy === 'kakao' ? <ActivityIndicator color={KAKAO.ink} /> : (
            <>
              <Ionicons name="chatbubble-sharp" size={18} color={KAKAO.symbol} />
              <Text style={[s.txt, { color: KAKAO.ink }]}>카카오 로그인</Text>
            </>
          )}
        </PressableScale>
      ) : null}
      {sup.naver ? (
        <PressableScale style={[s.btn, s.naver]} onPress={() => press('naver')} disabled={off}
          accessibilityRole="button" accessibilityLabel={t('네이버 로그인')}>
          {busy === 'naver' ? <ActivityIndicator color={NAVER.ink} /> : (
            <>
              <Text style={s.naverN} allowFontScaling={false}>N</Text>
              <Text style={[s.txt, { color: NAVER.ink }]}>네이버 로그인</Text>
            </>
          )}
        </PressableScale>
      ) : null}
      {sup.apple ? (busy === 'apple' ? (
        <View style={[s.btn, s.appleBusy]} accessibilityLabel={t('Apple로 계속하기')} accessibilityState={{ busy: true }}>
          <ActivityIndicator color={GOOGLE.ink} />
        </View>
      ) : <AppleButton onPress={() => press('apple')} off={off} />) : null}
      {sup.google ? (
        <PressableScale style={[s.btn, s.google]} onPress={() => press('google')} disabled={off} dimDisabled={busy !== 'google'}
          accessibilityRole="button" accessibilityLabel={t('Google로 계속하기')}>
          {busy === 'google' ? <ActivityIndicator color={GOOGLE.ink} /> : (
            <>
              <Image source={GOOGLE_G} style={s.googleG} accessible={false} />
              <Text style={s.googleTxt} allowFontScaling={false}>Google로 계속하기</Text>
            </>
          )}
        </PressableScale>
      ) : null}
      <ConsentSheet
        open={ask !== null}
        onClose={() => { lock.current = false; setAsk(null); }}
        onAgree={() => {
          next.current = ask;
          setAsk(null);
          saveSocialConsent();
          // 아이폰은 시트가 닫히는 중에 로그인 창을 띄우면 창이 시트와 함께 사라진다 — 다 닫힌 뒤(onDismiss)에 시작한다
          if (Platform.OS === 'ios') timer.current = setTimeout(start, SHEET_CLOSE_MS);
          else start();
        }}
        onDismiss={start}
      />
    </View>
  );
}

/** 애플이 주는 버튼을 그대로 쓴다 — 로고 · 글자 크기 · 번역을 아이폰이 맡아 애플 지침과 어긋날 일이 없다(HIG 'Sign in with Apple') */
function AppleButton({ onPress, off }: { onPress: () => void; off: boolean }) {
  const A = appleMod();
  return (
    <View style={off && s.off}>
      <A.AppleAuthenticationButton
        buttonType={A.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={A.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={H / 2}
        style={s.apple}
        onPress={onPress}
      />
    </View>
  );
}

/** 소셜 로그인 전 약관 동의 — 이메일 가입 화면과 같은 세 항목(모두 필수) */
function ConsentSheet({ open, onClose, onAgree, onDismiss }: { open: boolean; onClose: () => void; onAgree: () => void; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  const [a, setA] = useState({ terms: false, privacy: false, health: false });
  const all = a.terms && a.privacy && a.health;
  // 한 번만 — 시트가 닫히는 동안 다시 눌러도 로그인이 두 번 시작되지 않게
  const sent = useRef(false);
  useEffect(() => {
    if (!open) return;
    sent.current = false;
    setA({ terms: false, privacy: false, health: false });
  }, [open]);
  const close = () => { if (!sent.current) onClose(); };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close} onDismiss={onDismiss} statusBarTranslucent>
      <Pressable style={s.dim} onPress={close} accessibilityLabel={t('닫기')} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={s.grab} />
        <Text style={s.title}>시작하기 전에 확인해 주세요</Text>
        <Text style={s.sub}>처음이면 새로 가입돼요. 이미 가입하셨다면 처음 가입한 방법으로 로그인해 주세요.</Text>
        <Pressable style={s.allRow} onPress={() => { haptic.select(); const v = !all; setA({ terms: v, privacy: v, health: v }); }}
          accessibilityRole="checkbox" accessibilityState={{ checked: all }}>
          <Text style={[s.box, all && s.boxOn]}>{all ? '✓' : ''}</Text>
          <Text style={s.allTxt}>모두 동의합니다</Text>
        </Pressable>
        <Row on={a.terms} onToggle={() => setA((x) => ({ ...x, terms: !x.terms }))} label="[필수] 만 14세 이상 · 이용약관 동의" url={LEGAL.terms} />
        <Row on={a.privacy} onToggle={() => setA((x) => ({ ...x, privacy: !x.privacy }))} label="[필수] 개인정보 수집·이용 동의" url={LEGAL.privacy} />
        <Row on={a.health} onToggle={() => setA((x) => ({ ...x, health: !x.health }))} label="[필수] 건강정보(신체·운동 기록) 수집·이용 동의" url={LEGAL.privacy} />
        <PressableScale style={[s.go, !all && { opacity: 0.4 }]} disabled={!all} dimDisabled={false}
          onPress={() => {
            if (sent.current) return;
            sent.current = true;
            onAgree();
          }}
          accessibilityRole="button" accessibilityLabel={t('동의하고 계속하기')}>
          <Text style={s.goTxt}>동의하고 계속하기</Text>
        </PressableScale>
      </View>
    </Modal>
  );
}

function Row({ on, onToggle, label, url }: { on: boolean; onToggle: () => void; label: string; url: string }) {
  return (
    <View style={s.row}>
      <Pressable style={s.rowMain} onPress={() => { haptic.select(); onToggle(); }} accessibilityRole="checkbox"
        accessibilityState={{ checked: on }} accessibilityLabel={t(label)}>
        <Text style={[s.box, on && s.boxOn]}>{on ? '✓' : ''}</Text>
        <Text style={s.rowTxt}>{label}</Text>
      </Pressable>
      <Pressable onPress={() => Linking.openURL(url)} hitSlop={10} accessibilityRole="link">
        <Text style={s.link}>보기</Text>
      </Pressable>
    </View>
  );
}

/**
 * 카카오 · 네이버 버튼 색 — 두 회사의 디자인 가이드 값(12/25 확인). 바꾸지 않는다.
 *  · 카카오: 바탕 #FEE500, 심볼 #000000, 글자 #000000 85%, 글자는 '카카오 로그인' (developers.kakao.com/docs/latest/ko/kakaologin/design-guide)
 *  · 네이버: 바탕 #03A94D, 로고 · 글자 #FFFFFF (developers.naver.com/docs/login/bi/bi.md)
 * 심볼(말풍선) · N 로고는 지금 비슷한 모양의 임시 그림이다 — 켜기 전에 두 회사가 주는 공식 파일로 바꾼다(docs/social-kr.md).
 */
const KAKAO = { bg: '#FEE500', symbol: '#000000', ink: 'rgba(0,0,0,0.85)' } as const;
const NAVER = { bg: '#03A94D', ink: '#FFFFFF' } as const;
/**
 * 구글 버튼 — 구글 지침의 밝은 판 값(12/28 확인, developers.google.com/identity/branding-guidelines). 바꾸지 않는다.
 * 한 색 G 는 지침 위반이라 구글이 주는 공식 그림(signin-assets.zip 의 4배 PNG)에서 G 만 잘라 쓴다. 흰 바탕 위에만 놓는다.
 * 크기는 공식 비율(높이 40 · 로고 20 · 글자 14)을 우리 높이에 맞춘 값이고, 애플 버튼처럼 폰의 글자 크기 설정을 따르지 않는다.
 */
const GOOGLE = { bg: '#FFFFFF', line: '#747775', ink: '#1F1F1F' } as const;
const GOOGLE_G = require('../../../assets/brand/google-g.png');
/** 버튼 높이 — 이메일 로그인 · 가입 버튼과 같다. 애플 지침: 애플 버튼은 다른 로그인 버튼보다 작으면 안 된다 */
const H = 54;

const s = StyleSheet.create({
  wrap: { gap: 10 },
  ways: { fontSize: 13, lineHeight: 18, color: D.mid, textAlign: 'center' },
  btn: { height: H, borderRadius: H / 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  apple: { height: H, width: '100%' },
  appleBusy: { backgroundColor: GOOGLE.bg },
  off: { opacity: 0.4, pointerEvents: 'none' },
  google: { backgroundColor: GOOGLE.bg, borderWidth: 1, borderColor: GOOGLE.line, gap: 13 },
  googleG: { width: 27, height: 27 },
  googleTxt: { fontSize: 19, fontWeight: '600', color: GOOGLE.ink },
  kakao: { backgroundColor: KAKAO.bg },
  naver: { backgroundColor: NAVER.bg },
  naverN: { fontSize: 17, fontWeight: '900', color: NAVER.ink },
  txt: { fontSize: 16, fontWeight: '700' },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: D.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 10 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: D.line2, marginBottom: 14 },
  title: { fontSize: 19, fontWeight: '800', color: D.ink },
  sub: { marginTop: 6, fontSize: 13.5, color: D.muted, lineHeight: 19 },
  allRow: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderBottomWidth: 1, borderBottomColor: D.line },
  allTxt: { fontSize: 15, fontWeight: '700', color: D.ink },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  rowTxt: { fontSize: 13.5, color: D.mid, flexShrink: 1 },
  link: { fontSize: 12, color: D.muted, textDecorationLine: 'underline', paddingHorizontal: 4 },
  box: {
    width: 22, height: 22, flexShrink: 0, borderRadius: 6, borderWidth: 1, borderColor: D.line2,
    color: D.bg, fontSize: 14, fontWeight: '800', textAlign: 'center', lineHeight: 21, overflow: 'hidden',
  },
  boxOn: { backgroundColor: D.ink, borderColor: D.ink },
  go: { marginTop: 16, height: 54, borderRadius: 27, backgroundColor: D.red, alignItems: 'center', justifyContent: 'center' },
  goTxt: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
