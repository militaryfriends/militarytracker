/**
 * 사진 줄이기 — 긴 변 1280px JPEG, data URL 이 700KB(FEEDBACK_PHOTO_MAX) 아래가 될 때까지 크기 · 화질을 낮춘다.
 * 웹은 이 함수를 그대로, 앱은 웹뷰 안에서 같은 코드(SHRINK_SRC)를 돌린다 — 앱에 사진 고르기 네이티브 모듈이 없어서(1.1.x 빌드).
 * 브라우저가 EXIF 방향대로 그리고, 아이폰 HEIC 는 사진 고르기에서 JPEG 로 바뀌어 온다.
 *
 * 못 줄였을 때는 까닭(why)을 같이 돌려준다(12/21) — 예전엔 null 만 돌려줘 고른 쪽 화면이 아무 반응 없이 끝났다
 * (예: 윈도우 웹에서 아이폰 HEIC 파일을 고르면 브라우저가 그 파일을 못 열어 img.onerror).
 *   heic   : 브라우저가 파일을 못 열었고, 파일 이름 · 종류가 HEIC/HEIF 다
 *   decode : 브라우저가 파일을 못 열었다(그 밖의 형식 · 깨진 파일 · 사진이 아닌 파일)
 *   big    : 다섯 번 줄여도 limit 보다 크다
 *   draw   : 그리기 · JPEG 로 바꾸기에서 오류
 */
import { t } from '../../i18n';

export const SHRINK_SRC = `async function mtShrinkR(file, limit) {
  var url = null;
  var heic = /hei[cf]/i.test(String((file && file.type) || '')) || /[.]hei[cf]$/i.test(String((file && file.name) || ''));
  try {
    url = URL.createObjectURL(file);
    var img = new Image();
    try {
      await new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = url; });
    } catch (e) { return { d: null, why: heic ? 'heic' : 'decode' }; }
    if (!img.naturalWidth || !img.naturalHeight) return { d: null, why: heic ? 'heic' : 'decode' };
    var max = 1280, q = 0.72;
    for (var i = 0; i < 5; i++) {
      var w = img.naturalWidth, h = img.naturalHeight;
      var sc = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
      var g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      var d = c.toDataURL('image/jpeg', q);
      if (d.indexOf('data:image/jpeg') !== 0) return { d: null, why: 'draw' };
      if (d.length <= limit) return { d: d, why: null };
      max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.08);
    }
    return { d: null, why: 'big' };
  } catch (e) { return { d: null, why: 'draw' }; } finally { if (url) URL.revokeObjectURL(url); }
}`;

/** 사진을 못 읽은 까닭 */
export type PickFail = 'heic' | 'decode' | 'big' | 'draw';
export const isPickFail = (v: unknown): v is PickFail => v === 'heic' || v === 'decode' || v === 'big' || v === 'draw';
/** d = 줄인 사진(data URL), 못 줄였으면 null 과 까닭 */
export interface ShrinkResult { d: string | null; why: PickFail | null }
/** 사진 고르기 결과 — photos 는 쓸 수 있는 사진, failed 는 고르긴 했는데 못 읽은 사진마다 까닭(취소하면 둘 다 빈다) */
export interface PickReport { photos: string[]; failed: PickFail[] }

/** 못 읽은 까닭 → 화면에 보일 한 줄(무엇이 안 됐고 어떻게 하면 되는지). 코드가 확인한 것까지만 말한다 */
export function pickFailText(why: PickFail): string {
  if (why === 'heic') return t('사진(HEIC 형식)을 열지 못했어요. JPG · PNG로 바꾼 사진으로 다시 골라 주세요.');
  if (why === 'decode') return t('사진 파일을 열지 못했어요. JPG · PNG 사진으로 다시 골라 주세요.');
  if (why === 'big') return t('사진을 줄여도 용량이 커서 쓸 수 없어요. 다른 사진으로 다시 골라 주세요.');
  return t('사진을 줄이다가 문제가 생겼어요. 다른 사진으로 다시 골라 주세요.');
}

type ShrinkFn = (file: Blob, limit: number) => Promise<ShrinkResult>;
let fn: ShrinkFn | null = null;
/** 웹에서만 — 같은 코드를 함수로 만든다 */
export function shrinkPhoto(file: Blob, limit: number): Promise<ShrinkResult> {
  if (!fn) fn = new Function(`${SHRINK_SRC}; return mtShrinkR;`)() as ShrinkFn;
  return fn(file, limit);
}
