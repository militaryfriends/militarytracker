/**
 * 'Apple로 계속하기' · 'Google로 계속하기' 버튼 묶음(12/16) — 기능 슬라이드 · 로그인 · 가입 화면이 같이 쓴다.
 * 12/25 '카카오 로그인' · '네이버 로그인'을 더했다(스위치 SOCIAL.kakao · naver, 기본 꺼짐). 한국에서 가장 많이 쓰는 순서로 카카오가 맨 위.
 * 이 기기 · 빌드에서 안 되는 버튼은 숨는다(socialSupport). 아무것도 안 되면 아무것도 그리지 않는다.
 * 누르면: 이 기기에서 처음이거나 로그아웃 뒤면 약관 동의 시트 → 소셜 로그인. 화면 이동은 세션 · 라우팅 가드가 한다.
 * 항상 다크(로그인 화면 팔레트).
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { D } from './palette';
import { PressableScale, haptic } from '../../ui';
import { t } from '../../i18n';
import { LEGAL } from '../../config/entitlements';
import { showAlert } from '../../utils/alert';
import { mailSupport } from '../../utils/contact';
import { hasSocialConsent, saveSocialConsent } from '../../services/socialConsent';
import { NO_SOCIAL, anySocial, signInWithSocial, socialMessage, socialSupport, SocialCancel, type SocialKind } from '../../services/socialAuth';
import { finishKrWebReturn } from '../../services/socialKr';
import { SOCIAL } from '../../config/social';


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

export function SocialButtons({ sup, onBusy }: { sup: Record<SocialKind, boolean> | null; onBusy?: (busy: boolean) => void }) {
  const [busy, setBusy] = useState<SocialKind | null>(null);
  const [ask, setAsk] = useState<SocialKind | null>(null);
  // 웹 — 카카오 · 네이버에 다녀와 이 화면으로 돌아왔으면(주소에 표가 붙어 있다) 로그인을 마무리한다
  useEffect(() => {
    if (!SOCIAL.krOnWeb) return;
    finishKrWebReturn().then((r) => { if (r === 'done') haptic.success(); }).catch((e) => {
      showAlert('로그인 실패', socialMessage(e), [{ text: '확인' }]);
    });
  }, []);
  if (!sup || !anySocial(sup)) return null;

  const go = async (kind: SocialKind) => {
    setBusy(kind);
    onBusy?.(true);
    try {
      await signInWithSocial(kind);
      haptic.success();
    } catch (e) {
      if (!(e instanceof SocialCancel)) {
        haptic.error();
        showAlert('로그인 실패', socialMessage(e), [
          { text: '문의하기', onPress: () => mailSupport('밀리터리트래커 로그인 문의') },
          { text: '확인' },
        ]);
      }
    } finally {
      setBusy(null);
      onBusy?.(false);
    }
  };

  const press = async (kind: SocialKind) => {
    if (busy) return;
    haptic.tap();
    // 동의 기록은 로그아웃 · 탈퇴 때 지운다(온10) — 다른 사람이 같은 폰으로 가입하면 시트를 다시 본다
    const agreed = await hasSocialConsent();
    if (agreed) go(kind);
    else setAsk(kind);
  };

  return (
    <View style={s.wrap}>
      {sup.kakao ? (
        <PressableScale style={[s.btn, s.kakao]} onPress={() => press('kakao')} disabled={!!busy}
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
        <PressableScale style={[s.btn, s.naver]} onPress={() => press('naver')} disabled={!!busy}
          accessibilityRole="button" accessibilityLabel={t('네이버 로그인')}>
          {busy === 'naver' ? <ActivityIndicator color={NAVER.ink} /> : (
            <>
              <Text style={s.naverN} allowFontScaling={false}>N</Text>
              <Text style={[s.txt, { color: NAVER.ink }]}>네이버 로그인</Text>
            </>
          )}
        </PressableScale>
      ) : null}
      {sup.apple ? (
        <PressableScale style={[s.btn, s.apple]} onPress={() => press('apple')} disabled={!!busy}
          accessibilityRole="button" accessibilityLabel={t('Apple로 계속하기')}>
          {busy === 'apple' ? <ActivityIndicator color={D.bg} /> : (
            <>
              <Ionicons name="logo-apple" size={20} color={D.bg} />
              <Text style={[s.txt, { color: D.bg }]}>Apple로 계속하기</Text>
            </>
          )}
        </PressableScale>
      ) : null}
      {sup.google ? (
        <PressableScale style={[s.btn, s.google]} onPress={() => press('google')} disabled={!!busy}
          accessibilityRole="button" accessibilityLabel={t('Google로 계속하기')}>
          {busy === 'google' ? <ActivityIndicator color={D.ink} /> : (
            <>
              <Ionicons name="logo-google" size={18} color={D.ink} />
              <Text style={[s.txt, { color: D.ink }]}>Google로 계속하기</Text>
            </>
          )}
        </PressableScale>
      ) : null}
      <ConsentSheet
        open={ask !== null}
        onClose={() => setAsk(null)}
        onAgree={() => {
          const kind = ask;
          setAsk(null);
          saveSocialConsent();
          if (kind) go(kind);
        }}
      />
    </View>
  );
}

/** 소셜 로그인 전 약관 동의 — 이메일 가입 화면과 같은 세 항목(모두 필수) */
function ConsentSheet({ open, onClose, onAgree }: { open: boolean; onClose: () => void; onAgree: () => void }) {
  const insets = useSafeAreaInsets();
  const [a, setA] = useState({ terms: false, privacy: false, health: false });
  const all = a.terms && a.privacy && a.health;
  useEffect(() => { if (open) setA({ terms: false, privacy: false, health: false }); }, [open]);
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.dim} onPress={onClose} accessibilityLabel={t('닫기')} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={s.grab} />
        <Text style={s.title}>시작하기 전에 확인해 주세요</Text>
        <Text style={s.sub}>처음이면 가입되고, 이미 계정이 있으면 로그인돼요.</Text>
        <Pressable style={s.allRow} onPress={() => { haptic.select(); const v = !all; setA({ terms: v, privacy: v, health: v }); }}
          accessibilityRole="checkbox" accessibilityState={{ checked: all }}>
          <Text style={[s.box, all && s.boxOn]}>{all ? '✓' : ''}</Text>
          <Text style={s.allTxt}>모두 동의합니다</Text>
        </Pressable>
        <Row on={a.terms} onToggle={() => setA((x) => ({ ...x, terms: !x.terms }))} label="[필수] 만 14세 이상 · 이용약관 동의" url={LEGAL.terms} />
        <Row on={a.privacy} onToggle={() => setA((x) => ({ ...x, privacy: !x.privacy }))} label="[필수] 개인정보 수집·이용 동의" url={LEGAL.privacy} />
        <Row on={a.health} onToggle={() => setA((x) => ({ ...x, health: !x.health }))} label="[필수] 건강정보(신체·운동 기록) 수집·이용 동의" url={LEGAL.privacy} />
        <PressableScale style={[s.go, !all && { opacity: 0.4 }]} onPress={onAgree} disabled={!all} dimDisabled={false}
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

const s = StyleSheet.create({
  wrap: { gap: 10 },
  btn: { height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  apple: { backgroundColor: D.ink },
  google: { backgroundColor: D.panel2, borderWidth: 1, borderColor: D.line2 },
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
    width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: D.line2,
    color: D.bg, fontSize: 14, fontWeight: '800', textAlign: 'center', lineHeight: 21, overflow: 'hidden',
  },
  boxOn: { backgroundColor: D.ink, borderColor: D.ink },
  go: { marginTop: 16, height: 54, borderRadius: 27, backgroundColor: D.red, alignItems: 'center', justifyContent: 'center' },
  goTxt: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
