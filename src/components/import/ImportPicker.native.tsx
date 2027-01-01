/**
 * 다른 앱 기록 가져오기의 영상 · 캡처 · 파일 고르기 — 앱. 사진 · 영상을 고르는 네이티브 부품이 없어 웹뷰의 <input type="file"> 을 쓴다
 * (의견 사진 고르기 PhotoPicker.native 와 같은 방식). 영상에서 화면을 골라내는 일도 웹뷰 안에서 한다 — 영상은 폰 밖으로 나가지 않는다.
 */
import { useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import type { WebView as WebViewType } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed, useThemeMode } from '../../theme';
import { nativeRev, NATIVE_REV_BIO } from '../../utils/nativeBuild';
import { t } from '../../i18n';
import { SCREEN_LIMIT, SCREENS_SRC } from './screensSrc';
import { FILE_ACCEPT, FILE_LIMIT, type PickDone, type ScreensAsk } from './types';

let WebView: typeof WebViewType | null = null;
if (nativeRev() >= NATIVE_REV_BIO) {
  try { WebView = (require('react-native-webview') as { WebView: typeof WebViewType }).WebView; } catch { WebView = null; }
}
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function html(o: { accept: string; multiple: boolean; dark: boolean; pick: string; hint: string; cancel: string; busy: string; found: string; kind: 'screens' | 'file' }) {
  const bg = o.dark ? '#0B0B0C' : '#F6F6F4', ink = o.dark ? '#F4F4F2' : '#141414', mid = o.dark ? '#A6A6A2' : '#5C5C58';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
html,body{margin:0;height:100%;background:${bg};color:${ink};font-family:-apple-system,system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box}
label,button{display:block;width:100%;max-width:340px;box-sizing:border-box;text-align:center;font-size:16px;font-weight:700;border-radius:999px;padding:16px}
label{background:#D13848;color:#fff}
button{background:transparent;color:${mid};border:1px solid ${mid}55}
p{color:${mid};font-size:14px;line-height:1.55;margin:0;text-align:center;max-width:340px;white-space:pre-line}
#busy{display:none;width:100%;max-width:340px;text-align:center}
#busy b{display:block;font-size:17px;margin-bottom:14px}
#bar{height:6px;border-radius:3px;background:${mid}33;overflow:hidden}
#fill{height:6px;width:0;background:${ink};border-radius:3px}
#n{font-size:13px;color:${mid};margin-top:12px;min-height:18px}
input{display:none}
</style></head><body>
<p id="msg">${esc(o.hint)}</p>
<label id="pick">${esc(o.pick)}<input id="f" type="file" accept="${o.accept}" ${o.multiple ? 'multiple' : ''}></label>
<div id="busy"><b>${esc(o.busy)}</b><div id="bar"><div id="fill"></div></div><div id="n"></div></div>
<button id="cancel">${esc(o.cancel)}</button>
<script>
${o.kind === 'screens' ? SCREENS_SRC : ''}
var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
var $ = function (i) { return document.getElementById(i); };
$('cancel').onclick = function () { post({ type: 'cancel' }); };
$('f').onchange = async function (e) {
  var files = Array.prototype.slice.call(e.target.files || []);
  if (!files.length) return;
  $('pick').style.display = 'none'; $('msg').style.display = 'none'; $('busy').style.display = 'block';
  ${o.kind === 'file' ? `
  var f = files[0];
  if (f.size > ${FILE_LIMIT}) { post({ type: 'text', text: '' }); return; }
  var b = await new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsArrayBuffer(f); }).catch(function () { return null; });
  if (!b) { post({ type: 'text', text: '' }); return; }
  var s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (x) { s = new TextDecoder('euc-kr').decode(b); }
  post({ type: 'text', text: s });` : `
  var i = 0, of = files.length, n = 0, last = 0;
  var show = function (p) { $('fill').style.width = Math.round(Math.max(last, p) * 100) + '%'; last = Math.max(last, p); };
  var r = await mtScreens(files, {}, function (m) {
    if (m.type === 'screen') { n++; $('n').textContent = ${JSON.stringify(o.found)}.replace('#', n); post({ type: 'screen', data: m.data }); }
    else if (m.type === 'file') { i = m.i; of = m.of; show(i / of); }
    else show((i + m.p) / of);
  });
  post({ type: 'done', r: r });`}
};
</script></body></html>`;
}

type Ask = { kind: 'screens'; o: ScreensAsk } | { kind: 'file' };

export function useImportPicker() {
  const mode = useThemeMode();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Ask | null>(null);
  const resolver = useRef<((v: unknown) => void) | null>(null);
  const n = useRef(0);

  function close(v: unknown) {
    const r = resolver.current;
    resolver.current = null;
    setOpen(null);
    r?.(v);
  }
  const ask = <T,>(a: Ask): Promise<T | null> => {
    n.current = 0;
    return new Promise((ok) => { resolver.current = ok as (v: unknown) => void; setOpen(a); });
  };
  /** 고르다 그만두면 null. 골라낸 화면이 이미 있으면 거기까지의 결과 */
  const quit = () => close(open?.kind === 'screens' && n.current ? { n: n.current, cut: false, failed: 0 } : null);

  const element = WebView && open ? (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={quit}>
      <View style={[s.fill, { backgroundColor: colors.bg, paddingBottom: insets.bottom }]}>
        <WebView
          source={{ html: open.kind === 'file' ? html({
            kind: 'file', accept: FILE_ACCEPT, multiple: false, dark: mode === 'dark', cancel: t('취소'),
            pick: t('파일 고르기'), hint: t('내보낸 CSV 파일을 골라 주세요.'), busy: t('파일을 읽는 중…'), found: '',
          }) : html({
            kind: 'screens', accept: open.o.video ? 'image/*,video/*' : 'image/*', multiple: true, dark: mode === 'dark', cancel: t('취소'),
            pick: open.o.video ? t('영상 · 캡처 고르기') : t('캡처 고르기'),
            hint: open.o.video ? (Platform.OS === 'ios' ? t("'사진 보관함'에서 방금 녹화한 영상을 골라 주세요.\n캡처라면 여러 장을 한 번에 골라도 돼요.") : t('방금 녹화한 영상을 골라 주세요.\n캡처라면 여러 장을 한 번에 골라도 돼요.')) : t('기록 화면을 찍은 캡처를 여러 장 한 번에 골라 주세요.'),
            busy: t('겹치지 않는 화면을 고르는 중…'), found: t('화면 {n}장', { n: '#' }),
          }) }}
          originWhitelist={['about:blank', 'about:srcdoc']}
          onShouldStartLoadWithRequest={(req) => req.url === 'about:blank' || req.url.startsWith('about:') || req.url.startsWith('data:')}
          onMessage={(e) => {
            try {
              const m = JSON.parse(e.nativeEvent.data) as { type: string; data?: unknown; text?: unknown; r?: PickDone };
              if (m.type === 'screen' && open.kind === 'screens') {
                if (typeof m.data === 'string' && m.data.startsWith('data:image/jpeg') && m.data.length <= SCREEN_LIMIT) { n.current++; open.o.onScreen(m.data); }
              } else if (m.type === 'done') close(m.r ?? null);
              else if (m.type === 'text') close(typeof m.text === 'string' ? m.text : '');
              else if (m.type === 'cancel') quit();
            } catch { /* 모르는 메시지 */ }
          }}
          // 영상이 너무 커서 웹뷰가 내려가면 거기까지 고른 것으로 이어 간다
          onRenderProcessGone={() => close(open.kind === 'file' ? '' : { n: n.current, cut: n.current > 0, failed: n.current ? 0 : 1 })}
          onContentProcessDidTerminate={() => close(open.kind === 'file' ? '' : { n: n.current, cut: n.current > 0, failed: n.current ? 0 : 1 })}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          style={[s.fill, { backgroundColor: colors.bg }]}
        />
      </View>
    </Modal>
  ) : null;

  return {
    available: WebView !== null,
    /** 앱은 웹뷰가 진행을 직접 보여 준다 */
    at: null as number | null,
    screens: (o: ScreensAsk) => ask<PickDone>({ kind: 'screens', o }),
    /** 글 파일 하나. 못 읽었으면 '' */
    file: () => ask<string>({ kind: 'file' }),
    element,
  };
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
}));
