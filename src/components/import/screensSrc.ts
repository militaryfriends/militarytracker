/* i18n-skip-file */
/**
 * 화면 녹화 · 캡처에서 '겹치지 않는 화면'만 골라낸다(2027-01-02) — 웹은 그대로, 앱은 웹뷰 안에서 같은 코드(SCREENS_SRC)를 돌린다.
 * 영상은 기기 밖으로 나가지 않는다. 골라낸 화면(JPEG)만 넘긴다.
 *
 * 영상: 0.25초마다 한 장면을 작게(폭 24 · 높이 320, 흑백) 떠서 마지막으로 고른 장면과 위아래로 얼마나 밀렸는지 잰다.
 *   · 반 화면 넘게 밀렸으면 고른다(겹치는 곳이 남아 이어 붙일 수 있다). 휙 넘겨서 겹치는 곳이 없으면 그 사이 시각으로 돌아가 찾는다
 *   · 어디로 밀어도 안 맞으면 다른 화면이다 — 넘어가는 중인 흐릿한 장면 대신 멈춘 장면을 고른다
 *   · 그대로면 건너뛴다. 맨 마지막 장면은 조금만 밀렸어도 고른다
 * 사진: 긴 변 1568px. 스크롤 캡처처럼 아주 긴 사진은 겹치게 잘라 여러 장으로 만든다.
 */
/** 가장 긴 변 — 더 커도 AI 가 줄여서 본다 */
export const SCREEN_EDGE = 1568;
/** 한 번에 옮기는 화면 수. 천천히 내린 5분 녹화가 100장 안팎이다 */
export const SCREENS_TOTAL = 240;
/** 한 장 data URL 글자 수 */
export const SCREEN_LIMIT = 900_000;

export const SCREENS_SRC = `async function mtScreens(files, o, on) {
  var EDGE = ${SCREEN_EDGE}, LIMIT = ${SCREEN_LIMIT}, MAXN = ${SCREENS_TOTAL}, SW = 24, SH = 320, TOP = 45, BOT = 285;
  var n = 0, cut = false, failed = 0;
  function cv(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function jpeg(src, sx, sy, sw, sh) {
    var k = Math.min(1, EDGE / Math.max(sw, sh)), q = 0.8;
    for (var i = 0; i < 5; i++) {
      var c = cv(sw * k, sh * k), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
      var d = c.toDataURL('image/jpeg', q);
      if (d.indexOf('data:image/jpeg') !== 0) return null;
      if (d.length <= LIMIT) return d;
      k *= 0.85; q = Math.max(0.55, q - 0.08);
    }
    return null;
  }
  function give(d, t) { if (!d) { failed++; return; } if (n >= MAXN) { cut = true; return; } n++; on({ type: 'screen', data: d, t: t }); }
  var small = cv(SW, SH), sg = small.getContext('2d', { willReadFrequently: true });
  function look(src) {
    sg.drawImage(src, 0, 0, SW, SH);
    var p = sg.getImageData(0, 0, SW, SH).data, a = new Float32Array(SW * SH);
    for (var i = 0; i < a.length; i++) a[i] = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.6 + p[i * 4 + 2] * 0.1;
    return a;
  }
  // 두 장면의 차이(0~255). b 를 by 줄 밀었을 때, 겹치는 줄만
  function diff(a, b, by) {
    var y0 = Math.max(TOP, TOP - by), y1 = Math.min(BOT, BOT - by), s = 0, c = 0;
    for (var y = y0; y < y1; y++) { var ra = (y + by) * SW, rb = y * SW; for (var x = 0; x < SW; x++) { s += Math.abs(a[ra + x] - b[rb + x]); c++; } }
    return c ? s / c : 255;
  }
  // 얼굴 없는 빈 화면끼리는 어디로 밀어도 맞는다 : 글자가 있는 줄의 세기로 견준다
  function busy(a) { var s = 0, c = 0; for (var y = TOP + 1; y < BOT; y++) for (var x = 0; x < SW; x++) { s += Math.abs(a[y * SW + x] - a[(y - 1) * SW + x]); c++; } return s / c; }
  function moved(a, b) {
    var still = diff(a, b, 0), best = still, at = 0, room = Math.round((BOT - TOP) * 0.72), lim = Math.max(1.2, Math.min(busy(a), busy(b)) * 0.55);
    if (still < 0.8) return { at: 0, same: true };
    for (var d = 1; d <= room; d++) { var u = diff(a, b, d), v = diff(a, b, -d); if (u < best) { best = u; at = d; } if (v < best) { best = v; at = -d; } }
    return best <= lim ? { at: at, same: false } : { at: null, same: false };
  }
  // 아무것도 안 그려진 장면(첫 장면이 늦게 그려지는 폰이 있다)
  function blank(a) { var lo = 255, hi = 0; for (var i = TOP * SW; i < BOT * SW; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return hi - lo < 6; }
  async function shot(v, t) {
    await seek(v, t);
    var a = look(v);
    for (var i = 0; i < 4 && blank(a); i++) { await new Promise(function (ok) { setTimeout(ok, 60); }); a = look(v); }
    return a;
  }
  async function video(file) {
    var url = URL.createObjectURL(file), v = document.createElement('video');
    try {
      v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto'; v.src = url;
      await new Promise(function (ok, no) { var t = setTimeout(no, 20000); v.onloadeddata = function () { clearTimeout(t); ok(); }; v.onerror = function () { clearTimeout(t); no(); }; v.load(); });
      // 아이폰은 한 번 재생해야 장면을 그려 준다
      try { await v.play(); } catch (e) {} v.pause();
      if (!isFinite(v.duration)) { await seek(v, 1e7); }
      var len = v.duration, W = v.videoWidth, H = v.videoHeight;
      if (!W || !H || !isFinite(len) || len <= 0) { failed++; return; }
      var step = Math.max(0.25, len / 1500), room = BOT - TOP, kept = null, keptT = 0, near = 0, prev = null, wait = 0;
      var keep = function (a, t) { give(jpeg(v, 0, 0, W, H), t); kept = a; keptT = near = t; wait = 0; };
      for (var t = 0; t <= len + 0.001 && !cut; t += step) {
        if (o.stop && o.stop()) return;
        var cur = await shot(v, Math.min(t, Math.max(0, len - 0.05)));
        on({ type: 'at', p: Math.min(1, t / len) });
        if (blank(cur)) continue;
        if (!kept) { keep(cur, t); prev = cur; continue; }
        var m = moved(kept, cur);
        if (m.at === null) {
          // 휙 넘긴 곳 : 그 사이 시각으로 돌아가 아직 겹치는 장면을 찾는다(줄이 빠지지 않게)
          var lo = near, hi = t, hit = null;
          for (var i = 0; i < 6 && hi - lo > 0.015; i++) {
            var mid = (lo + hi) / 2, f = await shot(v, mid), g = moved(kept, f);
            if (g.at === null) hi = mid; else { lo = mid; hit = { t: mid, a: f, at: Math.abs(g.at) }; if (hit.at >= room * 0.5) break; }
          }
          if (hit && hit.at >= room * 0.12) { await shot(v, hit.t); keep(hit.a, hit.t); prev = hit.a; t = hit.t - step * 0.5; continue; }
          cur = await shot(v, Math.min(t, Math.max(0, len - 0.05)));
          // 다른 화면으로 넘어가는 중이면 멈출 때까지 0.75초만 기다린다
          if (prev && diff(prev, cur, 0) >= 1.5 && wait < 3 && t + step < len) wait++; else keep(cur, t);
        } else { near = t; wait = 0; if (Math.abs(m.at) >= room * 0.5) keep(cur, t); }
        prev = cur;
      }
      if (kept && !cut) { var z = await shot(v, Math.max(0, len - 0.05)), e = moved(kept, z); if (!blank(z) && (e.at === null || Math.abs(e.at) >= 6)) give(jpeg(v, 0, 0, W, H), len); }
    } catch (e) { failed++; } finally { v.removeAttribute('src'); try { v.load(); } catch (e) {} URL.revokeObjectURL(url); }
  }
  function seek(v, t) {
    return new Promise(function (ok) {
      var done = false, fin = function () { if (done) return; done = true; clearTimeout(to); v.onseeked = null; requestAnimationFrame(function () { requestAnimationFrame(function () { ok(); }); }); };
      var to = setTimeout(fin, 3000);
      if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) { fin(); return; }
      v.onseeked = fin; v.currentTime = t;
    });
  }
  async function photo(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = new Image();
      await new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = url; });
      var W = img.naturalWidth, H = img.naturalHeight;
      if (!W || !H) { failed++; return; }
      if (H / W <= 2.7) { give(jpeg(img, 0, 0, W, H)); return; }
      var tall = W * 2, go = tall * 0.88;
      for (var y = 0; y < H - tall * 0.12 && !cut; y += go) give(jpeg(img, 0, Math.min(y, Math.max(0, H - tall)), W, Math.min(tall, H)));
    } catch (e) { failed++; } finally { URL.revokeObjectURL(url); }
  }
  // 고른 차례가 뒤죽박죽이어도 찍은 차례대로 : 캡처 파일 이름에는 시각이나 번호가 있다
  var names = files.map(function (f) { return String(f.name || ''); });
  var ok = names.every(function (x) { return /\\d/.test(x); }) && new Set(names).size === names.length;
  if (ok) files.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'en', { numeric: true }); });
  for (var i = 0; i < files.length && !cut; i++) {
    on({ type: 'file', i: i, of: files.length });
    if (/^video[/]/.test(files[i].type) || /[.](mp4|mov|m4v|webm)$/i.test(files[i].name || '')) await video(files[i]); else await photo(files[i]);
  }
  return { n: n, cut: cut, failed: failed };
}`;
