/**
 * 다운로드 링크 페이지 /app (12/16 지인 배포) — 지인에게 보내는 주소: https://military-tracker-96bdd.web.app/app
 *  · 휴대폰이면 그 기기의 스토어(App Store · Google Play)로 바로 보낸다.
 *  · ?code=초대코드 가 붙어 있으면 바로 보내지 않고 코드를 먼저 보여 준다(복사 → 앱에서 '초대 코드가 있나요?'에 붙여 넣기).
 *  · 인스타 10만 이벤트 코드(utils/eventBonus.ts EVENT_CODE)면 [앱에서 1개월 받기]로 앱을 열며 코드를 넘긴다. 아이폰 앱에는 코드 칸이 없어 이 길로만 받는다.
 *  · 컴퓨터에서 열면 두 스토어 버튼.
 * 웹 전용 — 앱 안에서 이 주소가 열리면 첫 화면으로 보낸다(다른 스토어 이름 · 앱 밖 코드 안내를 앱에 두지 않는다, Apple 2.3.10 · 3.1.1).
 * 로그인과 상관없이 열린다(라우팅 가드가 그대로 둔다). 서버를 읽거나 쓰지 않는다. 항상 다크.
 */
import { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { D } from '../src/components/auth/palette';
import { hideSplash } from '../src/components/brand/splash';
import { PressableScale } from '../src/ui';
import { STORE_LINKS } from '../src/config/storeLinks';
import { codeNeedsCard } from '../src/utils/waitlistOffer';
import { EVENT_CODE } from '../src/utils/eventBonus';
import { t } from '../src/i18n';

type Os = 'ios' | 'android' | 'other';

function osOf(): Os {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in globalThis)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

const go = (url: string) => {
  if (Platform.OS === 'web') window.location.href = url;
  else Linking.openURL(url).catch(() => {});
};

/** 앱을 열며 코드를 넘기는 주소. 안드로이드는 앱이 없으면 스토어로 간다(인스타 안 브라우저는 앱 주소를 바로 못 여는 일이 많다) */
const openApp = (os: Os, code: string) => (os === 'android'
  ? `intent://subscribe?code=${code}#Intent;scheme=militarytracker;package=com.militaryfriends.militarytracker;S.browser_fallback_url=${encodeURIComponent(STORE_LINKS.android)};end`
  : `militarytracker://subscribe?code=${code}`);

export default function AppLinkScreen() {
  const { code: raw } = useLocalSearchParams<{ code?: string }>();
  const code = String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  const [os, setOs] = useState<Os>('other');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    hideSplash();
    const o = osOf();
    setOs(o);
    // 코드가 없으면 휴대폰은 바로 스토어로
    if (!code && o !== 'other') {
      const tm = setTimeout(() => go(STORE_LINKS[o]), 400);
      return () => clearTimeout(tm);
    }
  }, [code]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* 복사가 막힌 브라우저 — 코드는 화면에 크게 보인다 */
    }
  };

  if (Platform.OS !== 'web') return <Redirect href="/" />;

  const btn = (which: 'ios' | 'android', main: boolean) => (
    <PressableScale key={which} style={[s.btn, main ? s.btnMain : s.btnSub]} onPress={() => go(STORE_LINKS[which])} accessibilityRole="link">
      <Ionicons name={which === 'ios' ? 'logo-apple' : 'logo-google-playstore'} size={20} color={main ? D.bg : D.ink} />
      <Text noTr style={[s.btnTxt, { color: main ? D.bg : D.ink }]}>{which === 'ios' ? 'App Store' : 'Google Play'}</Text>
    </PressableScale>
  );
  const order: ('ios' | 'android')[] = os === 'android' ? ['android', 'ios'] : ['ios', 'android'];

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      <View style={s.inner}>
        <Text noTr style={s.brand}>MILITARY TRACKER</Text>
        <Text style={s.title}>밀리터리트래커 받기</Text>
        <Text style={s.sub}>지금 몸에서 목표 몸까지 3D로 보고, 루틴 · 식단 · AI 코치로 만들어 가는 앱이에요.</Text>

        {code === EVENT_CODE ? (
          <View style={s.codeBox}>
            <Text style={s.codeLabel}>인스타 10만 이벤트 · PREMIUM 1개월 무료</Text>
            <Text noTr selectable style={s.code}>{code}</Text>
            <PressableScale style={s.copy} onPress={copy} accessibilityRole="button">
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={D.ink} />
              <Text style={s.copyTxt}>{copied ? '복사했어요' : '코드 복사'}</Text>
            </PressableScale>
            <Text style={s.steps}>{'1. 앱을 받아 가입해요\n2. 이 화면으로 돌아와 [앱에서 1개월 받기]를 눌러요\n3. 새로 오신 분은 결제 수단을 등록하면 1개월이 무료로 시작돼요. 이미 무료나 PREMIUM을 쓰고 계신 분은 1개월이 더해져요'}</Text>
            {os === 'other' ? null : (
              <>
                <PressableScale style={[s.btn, s.btnMain, { marginTop: 16 }]} onPress={() => go(openApp(os, code))} accessibilityRole="link">
                  <Text style={[s.btnTxt, { color: D.bg }]}>앱에서 1개월 받기</Text>
                </PressableScale>
                <Text style={s.fine}>{os === 'ios'
                  ? '앱이 안 열리면 오른쪽 위 ⋯ 에서 Safari로 연 뒤 다시 눌러 주세요.'
                  : '앱이 안 열리면 앱의 구독 화면 아래 코드 칸에 넣어 주세요.'}</Text>
              </>
            )}
            <Text style={s.fine}>무료가 끝나면 매월 자동 결제되고, 끝나기 하루 전까지 취소하시면 결제되지 않아요. 3개월 무료를 받으신 분과 MAX는 대상이 아니에요.</Text>
          </View>
        ) : code ? (
          <View style={s.codeBox}>
            <Text style={s.codeLabel}>{codeNeedsCard() ? '초대 코드 · PREMIUM 3개월 무료' : '초대 코드 · MAX 3개월 무료'}</Text>
            <Text noTr selectable style={s.code}>{code}</Text>
            {Platform.OS === 'web' ? (
              <PressableScale style={s.copy} onPress={copy} accessibilityRole="button">
                <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={D.ink} />
                <Text style={s.copyTxt}>{copied ? '복사했어요' : '코드 복사'}</Text>
              </PressableScale>
            ) : null}
            <Text style={s.steps}>1. 아래에서 앱을 받아 가입해요{'\n'}2. 오늘 탭의 '초대 코드가 있나요?'를 눌러요{'\n'}{codeNeedsCard()
              ? '3. 이 코드를 넣고 결제 수단을 등록하면 PREMIUM 3개월이 무료로 시작돼요. 언제든 취소할 수 있어요'
              : '3. 이 코드를 붙여 넣으면 MAX 3개월이 바로 시작돼요'}</Text>
          </View>
        ) : null}

        <View style={s.btns}>{order.map((o, i) => btn(o, i === 0 && (code !== EVENT_CODE || os === 'other')))}</View>
        {!code && os !== 'other' ? <Text style={s.note}>{t('잠시 뒤 {store}로 이동해요', { store: os === 'ios' ? 'App Store' : 'Google Play' })}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg, alignItems: 'center', justifyContent: 'center', padding: 24 },
  inner: { width: '100%', maxWidth: 420 },
  brand: { fontSize: 11, letterSpacing: 3, color: D.muted, fontWeight: '700' },
  title: { marginTop: 12, fontSize: 30, lineHeight: 38, fontWeight: '800', color: D.ink, letterSpacing: -0.5 },
  sub: { marginTop: 10, fontSize: 14.5, lineHeight: 21, color: D.mid },
  codeBox: { marginTop: 24, backgroundColor: D.panel, borderRadius: 22, borderWidth: 1, borderColor: D.line, padding: 18 },
  codeLabel: { fontSize: 13, fontWeight: '700', color: D.redText },
  code: { marginTop: 8, fontSize: 30, fontWeight: '800', letterSpacing: 3, color: D.ink },
  copy: { marginTop: 10, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: D.line2 },
  copyTxt: { fontSize: 13.5, fontWeight: '600', color: D.ink },
  steps: { marginTop: 14, fontSize: 13.5, lineHeight: 21, color: D.mid },
  fine: { marginTop: 10, fontSize: 12, lineHeight: 18, color: D.muted },
  btns: { marginTop: 24, gap: 10 },
  btn: { height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnMain: { backgroundColor: D.ink },
  btnSub: { borderWidth: 1, borderColor: D.line2 },
  btnTxt: { fontSize: 16, fontWeight: '700' },
  note: { marginTop: 12, fontSize: 12.5, color: D.muted, textAlign: 'center' },
});
