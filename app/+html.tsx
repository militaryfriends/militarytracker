import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import PALETTE from '../src/theme/palette.json';

/* i18n-skip-file — 웹 HTML 셸(스타일 · 스크립트 글). 화면 글자가 없다 */
/**
 * 웹 전용 HTML 셸. 네이티브 빌드에는 포함되지 않는다.
 * 모바일 뷰포트 고정, 라이트 · 다크 바탕, 바운스 스크롤 차단.
 *
 * 정적 HTML 은 다크로 미리 그려진다(src/theme/tokens.ts). 고른 모드가 라이트면(고른 적 없으면 다크, src/theme/pref.ts)
 * 아래 스크립트가 첫 페인트 전에 바탕을 라이트로 칠하고 화면(#root)을 가려 둔다 → 앱이 라이트로 다시 그린 뒤
 * app/_layout.tsx 가 mt-wait 를 걷는다. 스크립트가 실패해도 3초 뒤에는 연다.
 */
export default function Root({ children }: PropsWithChildren) {
  // SDK 58: 번들 <script> · 폰트 · RN Web 스타일은 이 노드로 온다 — 빼면 빈 화면(2026-11-14)
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html {...htmlAttributes} lang="ko">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content={PALETTE.dark.bg} />
        <meta name="color-scheme" content="dark light" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />

        <title>밀리터리트래커</title>
        <meta name="description" content="자세 가이드를 보며 기록하는 트레이닝 앱" />
        <meta property="og:title" content="밀리터리트래커" />
        <meta property="og:description" content="자세 가이드를 보며 기록하는 트레이닝 앱" />
        <meta property="og:type" content="website" />

        {/* RN Web 의 스크롤 컨테이너 기본값 리셋 */}
        <ScrollViewStyleReset />

        <style dangerouslySetInnerHTML={{ __html: css }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}

// 'mt-theme' = src/theme/tokens.ts 의 THEME_STORAGE_KEY (AsyncStorage 웹 = localStorage 같은 키)
const themeScript = `(function(){try{
var p=localStorage.getItem('mt-theme');
var m=p==='light'||(p==='system'&&window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';
var d=document.documentElement;d.setAttribute('data-theme',m);
if(m!=='dark'){d.classList.add('mt-wait');setTimeout(function(){d.classList.remove('mt-wait')},3000);}
var t=document.querySelector('meta[name="theme-color"]');if(t)t.setAttribute('content',m==='light'?'${PALETTE.light.bg}':'${PALETTE.dark.bg}');
}catch(e){}})();`;

const css = `
html, body, #root {
  height: 100%;
  margin: 0;
  background-color: ${PALETTE.dark.bgDeep};
  color-scheme: dark;
}
html[data-theme="light"], html[data-theme="light"] body, html[data-theme="light"] #root {
  background-color: ${PALETTE.light.bgDeep};
  color-scheme: light;
}
html.mt-wait #root { visibility: hidden; }
body {
  overscroll-behavior: none;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard',
    'Noto Sans KR', 'Segoe UI', Roboto, sans-serif;
  /* 한국어 단어 중간에서 줄을 바꾸지 않는다("차례예 / 요" 금지). 한 단어가 한 줄보다 길 때만 자른다.
     네이티브는 src/components/Text.tsx 가 같은 일을 한다 */
  word-break: keep-all;
  overflow-wrap: break-word;
}
/* 일본어 · 중국어는 띄어쓰기가 없어 keep-all 이면 한 줄이 통째로 한 낱말이 된다. 좁은 칸에서 글이 밖으로 나갔다(12/26, 코치 잠금 카드).
   네이티브는 한글 낱말만 묶으니(keepWords) 원래 글자 단위로 바뀐다 */
html:lang(ja) body, html:lang(zh) body { word-break: normal; }
/* maximum-scale=1 로 핀치줌을 막지 않는다(접근성). 대신 입력창을 16px 이상으로 두어 iOS Safari 자동 줌을 피한다 */
input, textarea { font-size: max(16px, 1em); }
/* 프레임 안에서 스크롤바가 레이아웃을 흔들지 않도록 */
::-webkit-scrollbar { width: 0; height: 0; }
* { scrollbar-width: none; }
input, textarea { font-family: inherit; }
`;
