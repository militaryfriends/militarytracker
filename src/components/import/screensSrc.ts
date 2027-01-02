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
  // 두 장면에서 눈에 띄게 달라진 칸 : 압축 찌꺼기는 빼고. 몇 칸인지와 맨 위 · 맨 아래 줄(동떨어진 한두 칸은 찌꺼기다 : 여섯 줄 안에 셋은 있어야 줄로 친다)
  function changed(a, b) {
    var c = 0, n = [], y0 = -1, y1 = -1;
    for (var y = TOP; y < BOT; y++) { var k = 0; for (var x = 0; x < SW; x++) if (Math.abs(a[y * SW + x] - b[y * SW + x]) > 12) k++; n.push(k); c += k; }
    var six = function (i) { var s = 0; for (var j = i; j < i + 6; j++) s += n[j] || 0; return s >= 3; };
    for (var i = 0; i < n.length && y0 < 0; i++) if (n[i] && six(i)) y0 = TOP + i;
    for (var e = n.length - 1; e >= 0 && y1 < 0; e--) if (n[e] && six(Math.max(0, e - 5))) y1 = TOP + e + 1;
    return { c: y0 < 0 ? 0 : c, y0: y0, y1: y1 };
  }
  // y0 ~ y1 줄에서 b 를 by 줄 밀었을 때의 차이(0~255)
  function diff(a, b, by, y0, y1) {
    var f = Math.max(y0, y0 - by), t = Math.min(y1, y1 - by), s = 0, c = 0;
    for (var y = f; y < t; y++) { var ra = (y + by) * SW, rb = y * SW; for (var x = 0; x < SW; x++) { s += Math.abs(a[ra + x] - b[rb + x]); c++; } }
    return c ? s / c : 255;
  }
  // 반 줄 더 밀었을 때 : 밀린 만큼이 줄 높이로 딱 떨어지지 않으면 글자 가장자리가 어긋나 다른 화면으로 보인다
  function half(a, b, by, y0, y1) {
    var f = Math.max(y0, y0 - by), t = Math.min(y1, y1 - by) - 1, s = 0, c = 0;
    for (var y = f; y < t; y++) { var ra = (y + by) * SW, rb = y * SW; for (var x = 0; x < SW; x++) { s += Math.abs((a[ra + x] + a[ra + SW + x]) / 2 - b[rb + x]); c++; } }
    return c ? s / c : 255;
  }
  // 얼굴 없는 빈 화면끼리는 어디로 밀어도 맞는다 : 글자가 있는 줄의 세기로 견준다
  function busy(a, y0, y1) { var s = 0, c = 0; for (var y = y0 + 1; y < y1; y++) for (var x = 0; x < SW; x++) { s += Math.abs(a[y * SW + x] - a[(y - 1) * SW + x]); c++; } return c ? s / c : 0; }
  // a 에서 b 로 얼마나 밀렸나. at null 이면 다른 화면이다(넘겼거나, 그 자리에서 내용이 바뀌었다). room: 움직이는 곳의 높이
  //  : 달력이나 종목 이름이 위에 붙어 있고 아래 목록만 움직이는 앱이 많다 : 달라진 줄 사이에서만 견준다
  //  : 달력에서 날을 바꾸면 숫자 몇 개만 달라진다 : 달라진 칸이 몇 개뿐이면(흐르는 초시계) 같은 화면으로 본다
  function moved(a, b) {
    var d = changed(a, b), h = d.y1 - d.y0;
    if (d.c < 14) return { at: 0, same: true, room: BOT - TOP };
    if (h < 24) return { at: null, same: false, room: BOT - TOP };
    var still = diff(a, b, 0, d.y0, d.y1), best = still, at = 0, far = Math.round(h * 0.72), lim = Math.max(1.2, Math.min(busy(a, d.y0, d.y1), busy(b, d.y0, d.y1)) * 0.55);
    var all = [];
    for (var k = 1; k <= far; k++) { var u = diff(a, b, k, d.y0, d.y1), v = diff(a, b, -k, d.y0, d.y1); all.push([k, u], [-k, v]); if (u < best) { best = u; at = k; } if (v < best) { best = v; at = -k; } }
    if (at) best = Math.min(best, half(a, b, at, d.y0, d.y1), half(a, b, at - 1, d.y0, d.y1));
    if (!at || best > lim) return { at: null, same: false, room: h };
    // 종목마다 세트 줄의 모양이 같아 엉뚱한 자리에도 거의 맞는다 : 맞는 자리가 둘이면 얼마나 밀렸는지 모른다(twin)
    var twin = all.some(function (x) { return Math.abs(x[0] - at) > 8 && x[1] <= lim && x[1] <= best * 3.5; });
    return { at: at, same: false, room: h, twin: twin };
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
      var step = Math.max(0.25, len / 1500), kept = null, keptT = 0, near = 0, far = 0, was = 0, prev = null, wait = 0;
      var keep = function (a, t) { give(jpeg(v, 0, 0, W, H), t); kept = a; keptT = near = t; far = was = 0; wait = 0; };
      for (var t = 0; t <= len + 0.001 && !cut; t += step) {
        if (o.stop && o.stop()) return;
        var cur = await shot(v, Math.min(t, Math.max(0, len - 0.05)));
        on({ type: 'at', p: Math.min(1, t / len) });
        if (blank(cur)) continue;
        if (!kept) { keep(cur, t); prev = cur; continue; }
        var m = moved(kept, cur);
        // 고른 장면에서 잰 것과 바로 앞 장면에서 이어 잰 것이 다르면 엉뚱한 자리에 맞은 것이다 : 마지막으로 맞았던 장면부터 다시 잇는다
        if (m.at !== null && prev && near > keptT) {
          var g1 = moved(prev, cur);
          if (g1.at !== null && Math.abs(was + g1.at - m.at) > 12) {
            if (far >= 0.12) { var n1 = await shot(v, near); t = near; keep(n1, t); prev = n1; t -= step * 0.5; } else { keep(cur, t); prev = cur; }
            continue;
          }
        }
        if (m.at === null) {
          // 휙 넘긴 곳 : 그 사이 시각으로 돌아가 아직 겹치는 장면을 찾는다(줄이 빠지지 않게)
          var lo = near, hi = t, hit = null;
          for (var i = 0; i < 6 && hi - lo > 0.015; i++) {
            var mid = (lo + hi) / 2, f = await shot(v, mid), g = moved(kept, f);
            if (g.at === null) hi = mid; else { lo = mid; hit = { t: mid, a: f, at: Math.abs(g.at), room: g.room }; if (hit.at >= g.room * 0.5) break; }
          }
          // 사이에 맞는 장면이 없으면 마지막으로 맞았던 장면이라도 : 거기까지는 이어진다
          if (!hit && near > keptT && far >= 0.12) { var w = await shot(v, near); hit = { t: near, a: w, at: 1, room: 1 }; }
          if (hit && hit.at >= hit.room * 0.12) { await shot(v, hit.t); keep(hit.a, hit.t); prev = hit.a; t = hit.t - step * 0.5; continue; }
          cur = await shot(v, Math.min(t, Math.max(0, len - 0.05)));
          // 다른 화면으로 넘어가는 중이면 멈출 때까지 0.75초만 기다린다
          if (prev && changed(prev, cur).c >= 40 && wait < 3 && t + step < len) wait++; else keep(cur, t);
        } else {
          near = t; far = Math.abs(m.at) / m.room; was = m.at; wait = 0;
          // 얼마나 밀렸는지 모르면(twin) 움직이는 동안은 본 장면마다 고른다 : 몇 장 더 보내는 것이 세트를 빠뜨리는 것보다 낫다
          if (Math.abs(m.at) >= m.room * 0.5 || (m.twin && prev && changed(prev, cur).c >= 40)) keep(cur, t);
        }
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
  return { n: n, cut: cut, failed: failed, files: files.slice(0, 60).map(function (f) { return { name: String(f.name || '').slice(0, 120), mod: Number(f.lastModified) || 0 }; }) };
}`;
