/**
 * 의견 보내기 사진 고르기 — 앱. 1.1.x 빌드에는 사진 고르기 네이티브 모듈이 없어서, 웹뷰(1.1.1 · nativeRev 3 부터 들어 있다) 안의
 * <input type="file"> 로 기기의 사진 고르기 창을 열고, 웹뷰 안에서 줄인 JPEG(data URL)를 한 장씩 메시지로 받는다.
 * 웹뷰는 이 화면이 직접 만든 HTML 만 띄우고 밖으로 나가지 않는다. 옛 빌드(1.1.0)는 available = false — 글만 보낸다.
 */
import { useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import type { WebView as WebViewType } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed, useThemeMode } from '../../theme';
import { nativeRev, NATIVE_REV_BIO } from '../../utils/nativeBuild';
import { FEEDBACK_PHOTO_MAX } from '../../services/feedback';
import { t } from '../../i18n';
import { SHRINK_SRC } from './shrink';

let WebView: typeof WebViewType | null = null;
if (nativeRev() >= NATIVE_REV_BIO) {
  try { WebView = (require('react-native-webview') as { WebView: typeof WebViewType }).WebView; } catch { WebView = null; }
}

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function html(o: { max: number; dark: boolean; pick: string; cancel: string; busy: string; hint: string }) {
  const bg = o.dark ? '#0B0B0C' : '#F6F6F4';
  const ink = o.dark ? '#F4F4F2' : '#141414';
  const mid = o.dark ? '#A6A6A2' : '#5C5C58';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
html,body{margin:0;height:100%;background:${bg};color:${ink};font-family:-apple-system,system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box}
label,button{display:block;width:100%;max-width:340px;box-sizing:border-box;text-align:center;font-size:16px;font-weight:700;border-radius:999px;padding:16px}
label{background:#D13848;color:#fff}
button{background:transparent;color:${mid};border:1px solid ${mid}55}
p{color:${mid};font-size:13px;margin:0;text-align:center}
input{display:none}
</style></head><body>
<label id="pick">${esc(o.pick)}<input id="f" type="file" accept="image/*" ${o.max > 1 ? 'multiple' : ''}></label>
<p id="msg">${esc(o.hint)}</p>
<button id="cancel">${esc(o.cancel)}</button>
<script>
${SHRINK_SRC}
var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
document.getElementById('cancel').onclick = function () { post({ type: 'done' }); };
document.getElementById('f').onchange = async function (e) {
  var files = Array.prototype.slice.call(e.target.files || [], 0, ${o.max});
  if (!files.length) return;
  document.getElementById('pick').style.opacity = 0.4;
  document.getElementById('msg').textContent = ${JSON.stringify(o.busy)};
  for (var i = 0; i < files.length; i++) {
    var d = await mtShrink(files[i], ${FEEDBACK_PHOTO_MAX});
    if (d) post({ type: 'photo', data: d });
  }
  post({ type: 'done' });
};
</script></body></html>`;
}

/** 고르기 화면 글자(사진으로 기록 등 다른 곳에서 쓸 때) — 렌더 중에 t() 로 만든 값 */
export interface PickOpts { label?: string; hint?: string }

export function usePhotoPicker() {
  const mode = useThemeMode();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<{ max: number; o?: PickOpts } | null>(null);
  const got = useRef<string[]>([]);
  const resolver = useRef<((v: string[]) => void) | null>(null);

  function close() {
    const r = resolver.current;
    resolver.current = null;
    setOpen(null);
    r?.(got.current);
  }

  function pick(max: number, o?: PickOpts): Promise<string[]> {
    got.current = [];
    return new Promise((resolve) => {
      resolver.current = resolve;
      setOpen({ max, o });
    });
  }

  const element = WebView && open ? (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={[s.fill, { backgroundColor: colors.bg, paddingBottom: insets.bottom }]}>
        <WebView
          source={{ html: html({
            max: open.max,
            dark: mode === 'dark',
            pick: open.o?.label ?? t('사진 고르기 (최대 {n}장)', { n: open.max }),
            cancel: t('취소'),
            busy: t('사진을 줄이는 중…'),
            hint: open.o?.hint ?? t('화면을 찍은 사진(스크린샷)이 가장 도움이 돼요.'),
          }) }}
          originWhitelist={['about:blank', 'about:srcdoc']}
          onShouldStartLoadWithRequest={(req) => req.url === 'about:blank' || req.url.startsWith('about:') || req.url.startsWith('data:')}
          onMessage={(e) => {
            try {
              const m = JSON.parse(e.nativeEvent.data) as { type: string; data?: string };
              if (m.type === 'photo' && typeof m.data === 'string' && m.data.startsWith('data:image/') && m.data.length <= FEEDBACK_PHOTO_MAX) {
                got.current = [...got.current, m.data];
              } else if (m.type === 'done') {
                close();
              }
            } catch { /* 모르는 메시지 */ }
          }}
          javaScriptEnabled
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          style={[s.fill, { backgroundColor: colors.bg }]}
        />
      </View>
    </Modal>
  ) : null;

  return { available: WebView !== null, pick, element };
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
}));
