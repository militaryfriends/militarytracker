"""홈 화면에 우리 위젯을 진짜로 올려 본다(런처의 위젯 목록 → 추가 → 누르면 앱). 화면 글자는 uiautomator 로 찾는다."""
import subprocess, re, sys, time, os
O = sys.argv[1]; W, H = map(int, sys.argv[2].split('x')); n = 0
def sh(c, b=False):
    r = subprocess.run(['adb', *c], capture_output=True, timeout=120); return r.stdout if b else r.stdout.decode('utf8', 'ignore')
def shot(name):
    global n; n += 1; open(f'{O}/{n:02d}-{name}.png', 'wb').write(sh(['exec-out', 'screencap', '-p'], True))
def nodes():
    for _ in range(3):
        sh(['shell', 'uiautomator', 'dump', '/sdcard/w.xml']); x = sh(['exec-out', 'cat', '/sdcard/w.xml'])
        if '<node' in x: break
        time.sleep(1)
    out = []
    for m in re.finditer(r'<node [^>]*>', x):
        s = m.group(0); g = lambda k: (re.search(k + r'="([^"]*)"', s) or [None, ''])[1]
        b = list(map(int, re.findall(r'\d+', g('bounds')))) if g('bounds') else [0] * 4
        out.append((g('text') or g('content-desc'), b, g('class')))
    return out
def find(rx, last=False):
    hit = [((b[0] + b[2]) // 2, (b[1] + b[3]) // 2, t, b) for t, b, c in nodes() if t and re.search(rx, t.replace('\u2060', ''))]
    return (hit[-1] if last else hit[0]) if hit else None
def tap(p): sh(['shell', 'input', 'tap', str(p[0]), str(p[1])])
def log(*a): print(*a, flush=True)
sh(['shell', 'input', 'keyevent', 'KEYCODE_HOME']); time.sleep(3); shot('home')
sh(['shell', 'input', 'swipe', str(W // 2), str(int(H * .35)), str(W // 2), str(int(H * .35)), '1500']); time.sleep(2); shot('menu')
p = find(r'^Widgets$|^위젯$'); log('menu', p)
if p: tap(p); time.sleep(4); shot('list')
RX = r'밀리터리|Military ?Tracker|militarytracker'
p = None
for k in range(14):
    p = find(RX)
    if p: break
    sh(['shell', 'input', 'swipe', str(W // 2), str(int(H * .8)), str(W // 2), str(int(H * .4)), '500']); time.sleep(1.5)
log('app', p); shot('app')
if p and p[1] > H * .75:
    sh(['shell', 'input', 'swipe', str(W // 2), str(int(H * .8)), str(W // 2), str(int(H * .45)), '700']); time.sleep(1.5); p = find(RX) or p
if p:
    tap(p); time.sleep(3)
    if p[1] > H * .5: sh(['shell', 'input', 'swipe', str(W // 2), str(int(H * .75)), str(W // 2), str(int(H * .3)), '900']); time.sleep(2)
    shot('open')
log([t for t, b, c in nodes() if t][:60])
w = find(r'^오늘 운동과 식단$|^Workout and calories$') or find(r'Workout and|식단|Today.s workout', last=True); sdk = int(sh(['shell', 'getprop', 'ro.build.version.sdk']).strip() or 30); log('widget', w)
if w:
    y = max(w[1] - 150, 200) if sdk >= 31 else w[1] + 200
    tap((w[0], y)); time.sleep(2); shot('tap')
    a = find(r'^Add$|^추가$|^\+? ?Add'); log('add', a)
    if a: tap(a)
    else: log(sh(['shell', 'input', 'draganddrop', str(w[0]), str(y), str(W // 2), str(int(H * .35)), '2500']))
    time.sleep(6); shot('added')
sh(['shell', 'input', 'keyevent', 'KEYCODE_HOME']); time.sleep(8); shot('on-home')
open(f'{O}/appwidget.txt', 'w').write(sh(['shell', 'dumpsys', 'appwidget']))
log('widget nodes', [(t, b) for t, b, c in nodes() if t][:40])
v = find(r'kcal|세트|종목|남은|단백질|칼로리'); log('on', v)
if v: tap(v); time.sleep(10); shot('tapped')
