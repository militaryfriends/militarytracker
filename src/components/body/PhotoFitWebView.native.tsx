/**
 * 앱에서 사진으로 내 몸 맞추기 — 웹과 **같은 코드**를 앱 안 웹뷰로 돌린다(1.1.1 빌드부터).
 * 사람 윤곽을 따는 모델(MediaPipe)이 브라우저용이라, 앱용으로 따로 만들지 않고 웹 화면을 그대로 쓴다.
 * 사진은 웹뷰 안에서만 처리되고 밖(앱 · 서버)으로 나오지 않는다 — 앱이 받는 것은 체형 축 값과 허리 어림뿐(photoFitHost.ts).
 * 웹뷰는 우리 웹 주소 밖으로 나가지 못한다(onShouldStartLoadWithRequest).
 */
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { WebView as WebViewType } from 'react-native-webview';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { GhostBtn } from '../ui';
import { nativeRev, NATIVE_REV_BIO } from '../../utils/nativeBuild';
import { PHOTO_FIT_URL, parsePhotoFitMessage, type PhotoFitHostProps } from './photoFitHost';
import { t } from '../../i18n';

/**
 * 웹뷰 모듈이 든 빌드인가. **모듈은 든 빌드에서만 불러온다** — react-native-webview 는 불러오는 순간 네이티브 모듈을 찾아서,
 * 옛 빌드(1.1.0 — 같은 코드를 코드 푸시로 받는다)에서 파일 맨 위 import 로 두면 앱이 켜지다 죽는다.
 */
let WebView: typeof WebViewType | null = null;
if (nativeRev() >= NATIVE_REV_BIO) {
  try { WebView = (require('react-native-webview') as { WebView: typeof WebViewType }).WebView; } catch { WebView = null; }
}
export const photoFitNative = WebView !== null;

const ORIGIN = PHOTO_FIT_URL.split('/').slice(0, 3).join('/');

export function PhotoFitWebView({ params, onMessage }: PhotoFitHostProps) {
  useThemeMode();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [round, setRound] = useState(0);
  if (!WebView) return null;
  return (
    <View style={s.fill}>
      {state !== 'error' ? (
        <WebView
          key={round}
          source={{ uri: PHOTO_FIT_URL }}
          style={[s.fill, { backgroundColor: colors.bg }]}
          injectedJavaScriptBeforeContentLoaded={`window.__MT_PF=${JSON.stringify(params)};true;`}
          onMessage={(e) => {
            const m = parsePhotoFitMessage(e.nativeEvent.data);
            if (m) onMessage(m);
          }}
          onLoadEnd={() => setState((st) => (st === 'error' ? st : 'ready'))}
          onError={() => setState('error')}
          onHttpError={(e) => { if (e.nativeEvent.statusCode >= 400) setState('error'); }}
          originWhitelist={[ORIGIN]}
          onShouldStartLoadWithRequest={(req) => req.url.startsWith(ORIGIN) || req.url === 'about:blank'}
          setSupportMultipleWindows={false}
          javaScriptEnabled
          domStorageEnabled
          bounces={false}
          overScrollMode="never"
          allowsBackForwardNavigationGestures={false}
          automaticallyAdjustContentInsets={false}
          decelerationRate="normal"
        />
      ) : null}
      {state === 'loading' ? (
        <View style={[s.cover, { backgroundColor: colors.bg }]} pointerEvents="none">
          <ActivityIndicator color={colors.mid} />
          <Text style={s.txt}>화면을 불러오는 중</Text>
        </View>
      ) : null}
      {state === 'error' ? (
        <View style={[s.cover, { backgroundColor: colors.bg }]}>
          <Text style={s.txt}>{t('화면을 불러오지 못했어요.\n연결을 확인하고 다시 해 주세요.')}</Text>
          <GhostBtn label="다시 불러오기" onPress={() => { setState('loading'); setRound((r) => r + 1); }} style={{ marginTop: 16, alignSelf: 'center', paddingHorizontal: 28 }} />
          <GhostBtn label="돌아가기" onPress={() => onMessage({ type: 'back' })} style={{ marginTop: 10, alignSelf: 'center', paddingHorizontal: 28 }} />
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
  cover: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  txt: { fontSize: 13.5, color: colors.muted, lineHeight: 20, textAlign: 'center', marginTop: 10 },
}));
