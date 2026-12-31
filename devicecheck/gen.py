"""시험 흐름을 짧게 적고 Maestro yaml 로 만든다. 앱의 한국어 글에는 줄이 낱말 중간에서 끊기지 않게 U+2060 이 끼어 있어 글자 사이에 넣어 찾는다."""
import re, os, json
def rx(t, part=True):
    b='\u2060?'.join('[ \u00a0]' if c==' ' else re.escape(c) if c in r'.^$*+?()[]{}|\/' else c for c in t)
    return f'(?s).*{b}.*' if part else b
q=lambda s: json.dumps(s, ensure_ascii=False)
class F:
    def __init__(s): s.o=[]; s.n=0; s.fast=False
    def raw(s,x): s.o.append(x); return s
    def tap(s,t,opt=False,part=False,idx=None):
        s.o.append(f'- tapOn:\n    text: {q(rx(t,part))}\n    optional: {str(opt).lower()}'+(f'\n    index: {idx}' if idx is not None else '')+('\n    waitToSettleTimeoutMs: 400' if s.fast else '')); return s
    def has(s,t,ms=20000,opt=False):
        s.o.append(f'- extendedWaitUntil:\n    visible:\n      text: {q(rx(t))}\n    timeout: {ms}'+('\n    optional: true' if opt else '')); return s
    def shot(s,n): s.n+=1; s.o.append(f'- takeScreenshot: {q(f"{s.n:02d}-{n}")}'); return s
    def type(s,t): s.o.append(f'- inputText: {q(t)}'); return s
    def field(s,label,t):
        s.tap(label); s.o.append('- eraseText: 30'); s.type(t); s.o.append('- hideKeyboard'); return s
    def wait(s,ms): s.o.append(f'- waitForAnimationToEnd:\n    timeout: {ms}'); return s
    def scroll(s,t,opt=False):
        s.o.append(f'- scrollUntilVisible:\n    element:\n      text: {q(rx(t))}\n    direction: DOWN\n    timeout: 25000\n    speed: 45'+('\n    optional: true' if opt else '')); return s
    def help(s,p): s.o.append('- evalScript: ${output.r = http.get("http://localhost:8199/%s").body}' % p.replace('${EMAIL}','" + EMAIL + "')); return s
    def back(s): s.o.append('- back'); return s
    def key(s,k): s.o.append(f'- pressKey: {k}'); return s
    def when(s,t,g):
        body='\n'.join('    '+l for l in '\n'.join(g.o).split('\n')); s.o.append(f'- runFlow:\n    when:\n      visible: {q(rx(t))}\n    commands:\n{body}'); return s
    def save(s,name): open(os.path.join(D,name+'.yaml'),'w').write('appId: com.militaryfriends.militarytracker\n---\n'+'\n'.join(s.o)+'\n')
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'flows')
os.makedirs(D,exist_ok=True)
for f in os.listdir(D): os.remove(os.path.join(D,f))
E='${EMAIL}'; PW='Qk7!mzp2x'

# 1. 처음 깔고 → 언어 → 인트로 → 이메일 가입 → 질문 → 계산 → 목표 몸
f=F(); f.raw('- launchApp:\n    clearState: true\n    permissions: { all: allow }')
f.has('한국어',60000).shot('language').tap('한국어').tap('계속').has('성별을 골라',30000).shot('intro').tap('남성')
f.has('이번엔 제대로',30000).shot('intro2').tap('이번엔 제대로 바꿀게요').has('이메일로 시작하기',30000).shot('welcome').tap('이메일로 시작하기')
f.has('계정을 만들고',20000).field('닉네임','tester').field('이메일',E).field('비밀번호',PW).field('비밀번호 확인',PW).shot('signup')
f.scroll('이미 계정이 있으신가요').tap('모두 동의합니다').shot('agree').tap('가입하기')
f.has('기본 정보부터',40000).shot('q1').field('나이','21').field('키 (cm)','175').field('몸무게 (kg)','78').shot('q1b').tap('맞아요')
f.has('지금 몸을 어떻게',20000).tap('줄자가 없어요',part=True).shot('q2').tap('다음').has('운동 경력',20000).shot('q3').tap('다음').has('어디서 운동',20000).tap('다음')
f.has('가진 기구',20000).tap('다음').has('일주일에 며칠',20000).shot('q6').tap('다음').has('아픈 곳이',20000).tap('없어요').has('평소 어떻게',20000).shot('q8').tap('다음')
f.has('신경 쓰이는',20000).tap('다음').has('제가 어떻게 말하면',20000).shot('q10').tap('내 몸 계산하기').has('목표 몸 4가지 보기',90000).wait(4000).shot('mybody')
f.tap('목표 몸 4가지 보기').has('시작하기',40000).wait(5000).shot('goals'); f.save('01-join')

# 2. 메일 인증하고 돌아오면 혜택 창 → 결제한 셈 → 프로젝트 시작 → 오늘 탭
f=F(); f.help(f'verify?e={E}').key('Home').wait(1500).raw('- launchApp:\n    stopApp: false').has('대기자 명단에',30000).shot('found').tap('3개월 무료 받기').wait(3000).shot('subscribe')
f.help(f'pay?e={E}').wait(4000).shot('paid').back().has('바로 시작하기',20000).tap('바로 시작하기',part=True)
f.has('동의',30000).shot('ai-consent').tap('동의').wait(3000).has('먼저 둘러볼게요',90000).shot('year').tap('먼저 둘러볼게요').wait(2500).shot('tour').has('알겠어요',120000).tap('알겠어요').wait(2500).shot('home'); f.save('02-start')

# 3. 탭 전부 · 식단 글 기록 · 코치
f=F(); f.raw('- launchApp:\n    stopApp: true').wait(6000).shot('open')
for t,n in (('운동','plan'),('코치','coach'),('식단','diet'),('내 몸','my'),('오늘','home')): f.tap(t,opt=True).wait(3000).shot(n)
f.tap('코치').wait(2000).raw('- tapOn:\n    text: ".*(질.*문|물어).*"\n    optional: true').type('What should I do today?').shot('coach-typed').raw('- hideKeyboard').tap('보내기',opt=True).wait(9000).shot('coach-answer')
f.tap('식단').wait(2000).scroll('적',opt=True).shot('diet2'); f.save('x3-tabs')

# 4. 설정 · 위젯 안내 · 의견 · 인터넷 끊김
f=F(); f.raw('- launchApp:\n    stopApp: true').wait(6000).raw('- openLink: "militarytracker://profile/settings"').wait(3000).shot('settings').scroll('홈 화면 위젯').shot('settings2').tap('홈 화면 위젯').wait(2500).shot('widget-guide').back().wait(1500).shot('back1').back().wait(1500).shot('back2')
f.raw('- openLink: "militarytracker://tabs/home"').wait(2500).tap('의견',opt=True).wait(4000).shot('feedback').back().wait(1500).shot('feedback-back')
f.help('net?on=0').wait(4000).tap('식단',opt=True).wait(2500).shot('off-diet').tap('코치',opt=True).wait(2500).shot('off-coach').raw('- launchApp:\n    stopApp: true').wait(8000).shot('off-open').help('net?on=1').wait(6000).shot('on-again'); f.save('x4-more')

# 5. 로그아웃 → 시작 화면 → 로그인 화면 → 다시 로그인
f=F(); f.raw('- launchApp:\n    stopApp: true').wait(6000).raw('- openLink: "militarytracker://profile/settings"').wait(3000).scroll('로그아웃').tap('로그아웃',opt=True).wait(6000).shot('out').tap('이미 계정이 있어요 · 로그인',part=True).wait(3500).shot('login')
f.field('이메일',E).field('비밀번호',PW).shot('login-typed').tap('로그인').wait(9000).shot('in-again'); f.save('x7-login')

# 6. 운동: 시작 → 무게 굴리기 → 세트 완료 → 휴식 → 알림창 → 앱이 꺼졌다 켜져도 이어지나 → 끝내기 → 오늘 탭 맨 아래 위젯 안내
f=F(); f.fast=True; f.raw('- launchApp:\n    stopApp: true').has('오늘 할 일',40000).tap('시작',opt=True).has('1세트 시작',30000).tap('1세트 시작',part=True).has('1세트 기록하기',20000).tap('1세트 기록하기',part=True).has('1세트 무게',20000)
f.raw('- swipe:\n    start: 80%,88%\n    end: 25%,88%\n    duration: 600').shot('weight').tap('다음').wait(1500).shot('reps').tap('세트 완료').has('켜러 가기',20000,opt=True).tap('켜러 가기',opt=True).wait(3000).shot('alarm-setting').back().has('건너뛰기',20000).shot('rest').key('Home').help('adb?c=cmd%20statusbar%20expand-notifications').wait(2500).shot('shade').help('adb?c=cmd%20statusbar%20collapse')
f.help('adb?c=am%20kill%20com.militaryfriends.militarytracker').raw('- launchApp:\n    stopApp: true').has('끝내기',60000).shot('resumed').tap('끝내기').wait(2000).shot('finish')
f.tap('저장하고 끝내기',opt=True).tap('끝내기',opt=True,idx=1).wait(4000).shot('finish2').wait(3000).shot('finish3').raw('- launchApp:\n    stopApp: true').has('오늘 할 일|완료',40000,opt=True).wait(3000).shot('home-after').scroll('홈 화면에서 바로 보기',opt=True).shot('widget-row').tap('홈 화면에서 바로 보기',opt=True,part=True).wait(2500).shot('widget-guide'); f.save('03-workout')
