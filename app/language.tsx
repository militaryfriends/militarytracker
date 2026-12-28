/**
 * 언어 고르기 — 이 기기에서 처음 켰을 때, 로그인 · 온보딩보다 먼저(2026-12-09 대표 요청 "애초에 온보딩 시작 전에").
 *
 * · 언제 뜨나: 이 기기에 고른 언어(`mt-lang`)가 없고, 로그아웃 상태이거나 온보딩을 아직 안 끝냈을 때 — 라우팅 가드(app/_layout.tsx).
 *   이미 쓰고 있는 사람(온보딩 끝남)에게는 띄우지 않는다. 설정 › 화면 · 로그인 화면 오른쪽 위에서 고르면 다시 묻지 않는다.
 * · 기기 언어를 미리 골라 둔다. 고르는 동안 이 화면 글자만 그 언어로 바뀌고(앱 전체는 '계속'을 누를 때),
 *   그래서 글자는 사전을 거치지 않는다(Text noTr — 두 언어를 여기 직접 적는다).
 * · 누르면 chooseLang → 언어가 바뀌면 루트가 화면을 새로 만든다. 가드는 이 화면을 그대로 두므로(언어 버튼으로 일부러 연 화면),
 *   다음 화면을 returnTo 로 넘기고 루트(app/_layout.tsx)가 다시 만든 뒤 데려간다 — 열어 준 화면이 있으면 뒤로, 없으면(첫 실행) 다음 화면으로 교체.
 *   예전엔 returnTo 없이 가드만 믿어서 '계속'을 두 번 눌러야 넘어갔다(12/22 실기기 r01pre S2-1).
 * · 로그인 화면처럼 테마와 상관없이 항상 다크(D). 앱을 막 켰으면 스플래시를 이 화면이 걷는다.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { D } from '../src/components/auth/palette';
import { BrandMark } from '../src/components/brand/BrandMark';
import { hideSplash } from '../src/components/brand/splash';
import { PressableScale } from '../src/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { chooseLang, deviceLang, getLang, LANG_NAME, LANGS, useLangStore, type Lang } from '../src/i18n';
import { useAuthStore } from '../src/stores/authStore';
import { useIntroStore } from '../src/stores/introStore';

// 이 화면 글자 — 고른 언어로 바로 보인다(번역 사전 대신 여기 네 벌)
const COPY: Record<Lang, { title: string; sub: string; device: string; go: string }> = {
  ko: { title: '언어를 선택하세요', sub: '나중에 설정 › 화면에서 바꿀 수 있습니다.', device: '휴대폰 언어', go: '계속' }, // i18n-skip — 이 화면은 사전을 거치지 않는다(noTr)
  en: { title: 'Choose your language', sub: 'You can change this later in Settings › Display.', device: 'Phone language', go: 'Continue' },
  ja: { title: '言語を選んでください', sub: 'あとから「設定 › 画面」で変更できます。', device: 'スマホの言語', go: '続ける' },
  zh: { title: '请选择语言', sub: '之后可以在“设置 › 显示”中更改。', device: '手机语言', go: '继续' },
};

export default function LanguageScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const user = useAuthStore((st) => st.user);
  const { back } = useLocalSearchParams<{ back?: string }>();
  const [device] = useState(deviceLang);
  // 이미 고른 적이 있으면(로그인 화면 언어 버튼으로 다시 연 것) 지금 언어에서 시작
  const [sel, setSel] = useState<Lang>(() => (useLangStore.getState().chosen ? getLang() : device));
  const c = COPY[sel];

  return (
    <View
      style={[s.root, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 20 }]}
      // 같은 바탕이 그려진 다음에 스플래시를 걷는다(이미 걷혔으면 아무 일 없음)
      onLayout={() => requestAnimationFrame(() => requestAnimationFrame(hideSplash))}
    >
      <StatusBar style="light" />
      <View style={s.head}>
        <BrandMark size={72} still />
        <Text noTr style={s.title} accessibilityRole="header">{c.title}</Text>
        <Text noTr style={s.sub}>{c.sub}</Text>
      </View>

      <View style={s.list} accessibilityRole="radiogroup">
        {LANGS.map((l) => {
          const on = l === sel;
          return (
            <PressableScale
              key={l}
              haptic="select"
              scaleTo={0.98}
              onPress={() => setSel(l)}
              style={[s.row, on && s.rowOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={LANG_NAME[l]}
            >
              <View style={s.rowText}>
                <Text noTr style={s.name}>{LANG_NAME[l]}</Text>
                {l === device ? <Text noTr style={s.tag}>{c.device}</Text> : null}
              </View>
              <View style={[s.dot, on && s.dotOn]}>
                {on ? <Ionicons name="checkmark" size={16} color={D.bg} /> : null}
              </View>
            </PressableScale>
          );
        })}
      </View>

      <View style={s.fill} />

      <PressableScale
        style={s.btn}
        onPress={() => {
          const same = sel === getLang();
          // 기능 슬라이드 · 로그인에서 열었으면(back) 그 화면으로 돌아간다 — 예전엔 같은 언어를 고르면 기능 슬라이드를 하나 더 쌓았다(12/16)
          const ret = typeof back === 'string' && back.startsWith('/') ? back : null;
          const next = user ? '/onboard' : useIntroStore.getState().seen === false ? '/intro' : '/welcome';
          // 언어가 바뀌면 루트가 화면을 새로 만든 뒤 returnTo 로 데려간다(열어 준 화면이 있으면 뒤로). 같은 언어면 여기서 바로
          chooseLang(sel, ret ?? next);
          if (same) {
            if (back && router.canGoBack()) router.back();
            else router.replace((ret ?? next) as never); // 인트로에서 뒤로 온 사람은 인트로로(12/28)
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={c.go}
      >
        <Text noTr style={s.btnTxt}>{c.go}</Text>
      </PressableScale>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg, paddingHorizontal: 24 },
  fill: { flex: 1 },
  head: { alignItems: 'center' },
  title: { marginTop: 28, fontSize: 24, lineHeight: 31, fontWeight: '800', color: D.ink, textAlign: 'center' },
  sub: { marginTop: 8, fontSize: 13.5, lineHeight: 20, color: D.muted, textAlign: 'center' },
  list: { marginTop: 36, gap: 10 },
  row: {
    minHeight: 64, borderRadius: 20, borderWidth: 1, borderColor: D.line, backgroundColor: D.panel,
    paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center',
  },
  rowOn: { borderColor: D.ink },
  rowText: { flex: 1 },
  name: { fontSize: 17, fontWeight: '700', color: D.ink },
  tag: { marginTop: 3, fontSize: 12.5, color: D.muted },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: D.line2, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: D.ink, borderColor: D.ink },
  btn: { height: 56, borderRadius: 28, backgroundColor: D.red, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: D.onRed, fontSize: 16.5, fontWeight: '700' },
});
