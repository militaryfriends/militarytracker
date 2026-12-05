/**
 * 앱 안 웹뷰가 여는 '사진으로 내 몸 맞추기'(웹 전용 주소 /embed/photo-fit, 로그인 없이 열린다).
 * 몸 정보는 앱이 `window.__MT_PF` 로 넣어 주고, 결과는 메시지로 돌려보낸다(src/components/body/photoFitHost.ts).
 * 이 화면은 서버에서 아무것도 읽거나 쓰지 않는다 — 저장은 앱이 한다. 브라우저로 직접 열면 안내만 보인다.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { chooseTheme } from '../../src/theme';
import { Screen, EmptyState } from '../../src/components/ui';
import { PhotoFitFlow } from '../../src/components/body/PhotoFitFlow';
import { photoFit } from '../../src/services/photoFit';
import type { PhotoFitMessage, PhotoFitParams } from '../../src/components/body/photoFitHost';
import { useLangStore } from '../../src/i18n';

type Host = { __MT_PF?: PhotoFitParams; ReactNativeWebView?: { postMessage: (s: string) => void } };
const host = (): Host => (typeof window === 'undefined' ? {} : (window as unknown as Host));
const send = (m: PhotoFitMessage) => host().ReactNativeWebView?.postMessage(JSON.stringify(m));

export default function PhotoFitEmbed() {
  // 정적 HTML 과 첫 그림이 같아야 한다 — 앱이 넣어 준 값은 뜬 뒤에 읽는다
  const [p, setP] = useState<PhotoFitParams | null>(null);
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    const got = host().__MT_PF ?? null;
    if (got) chooseTheme(got.theme === 'light' ? 'light' : 'dark');
    // 앱이 고른 언어로 — 저장하지 않고 이 화면에만
    if (got?.lang === 'en' || got?.lang === 'ko') useLangStore.setState({ lang: got.lang });
    setP(got);
    setLooked(true);
  }, []);
  if (!looked) return <Screen><></></Screen>;
  if (Platform.OS !== 'web' || !p || !photoFit.available) {
    return <Screen><EmptyState text={'밀리터리트래커 앱 안에서 여는 화면이에요.'} /></Screen>;
  }
  return (
    <PhotoFitFlow
      now={{ sex: p.sex, cell: p.cell, coord: p.coord, bfPct: p.bfPct }}
      heightCm={p.heightCm}
      stored={p.stored}
      waistSaved={p.waistSaved}
      onBack={() => send({ type: 'back' })}
      onSave={async (shape) => { send({ type: 'save', shape }); }}
      onRecalc={(waistCm) => send({ type: 'recalc', waistCm })}
    />
  );
}
