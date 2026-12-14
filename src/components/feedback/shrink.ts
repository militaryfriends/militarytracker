/**
 * 사진 줄이기 — 긴 변 1280px JPEG, data URL 이 700KB(FEEDBACK_PHOTO_MAX) 아래가 될 때까지 크기 · 화질을 낮춘다.
 * 웹은 이 함수를 그대로, 앱은 웹뷰 안에서 같은 코드(SHRINK_SRC)를 돌린다 — 앱에 사진 고르기 네이티브 모듈이 없어서(1.1.x 빌드).
 * 브라우저가 EXIF 방향대로 그리고, 아이폰 HEIC 는 사진 고르기에서 JPEG 로 바뀌어 온다.
 */
export const SHRINK_SRC = `async function mtShrink(file, limit) {
  var url = URL.createObjectURL(file);
  try {
    var img = new Image();
    await new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = url; });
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
      if (d.length <= limit) return d;
      max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.08);
    }
    return null;
  } catch (e) { return null; } finally { URL.revokeObjectURL(url); }
}`;

type ShrinkFn = (file: Blob, limit: number) => Promise<string | null>;
let fn: ShrinkFn | null = null;
/** 웹에서만 — 같은 코드를 함수로 만든다 */
export function shrinkPhoto(file: Blob, limit: number): Promise<string | null> {
  if (!fn) fn = new Function(`${SHRINK_SRC}; return mtShrink;`)() as ShrinkFn;
  return fn(file, limit);
}
