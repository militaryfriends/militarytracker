/* i18n-skip-file */
/**
 * 코치 글에 나온 화면 이름 → 누르면 그 화면(12/28 대표: "각 탭이 모두 유기적으로 연결").
 * "운동 탭 맨 위에서 '종목과 자세' 로 바꾸면" 이라고 알려 주고는 회원이 직접 찾아가야 했다.
 * 코치는 화면 이름을 앱에 적힌 그대로 따옴표로 묶어 말한다(functions/src/coach/prompt.ts 의 '지도', 다른 언어는 en · ja · zh.ts 의 이름표).
 * 그래서 따옴표 안이 아래 이름과 똑같을 때와 '식단 탭' 처럼 탭을 말할 때만 잇는다. 모르는 이름은 그냥 글자다.
 */

/** 앱에 적힌 이름 → 그 이름이 있는 화면. 이름을 바꾸면 코치 지도와 함께 여기도 바꾼다(시험이 화면 파일이 있는지 본다) */
export const PLACES: Readonly<Record<string, string>> = {
  '종목과 자세': '/tabs/form',
  '내 플랜': '/tabs/plan',
  '종목 추가': '/tabs/plan',
  '편집': '/tabs/plan',
  '루틴 바꾸기': '/tabs/plan',
  '운동 조절': '/tabs/plan',
  '다른 루틴 둘러보기': '/routine',
  '체중 감량 · 유산소': '/routine',
  '다른 날 하기': '/tabs/home',
  '초대 코드가 있나요?': '/tabs/home',
  '목표 몸 4가지 보기': '/project',
  '의견': '/profile/feedback',
  '의견 · 오류 보내기': '/profile/feedback',
  '코치 말투': '/profile/coach-tone',
  '코치가 기억하는 것': '/profile/coach-memory',
  '식단 기록': '/tabs/diet',
  '내 식단': '/tabs/diet',
  '목표 칼로리 직접 정하기': '/kcal',
  '바코드로 담기': '/tabs/diet',
  '내 몸 맞추기': '/project/fit',
  '체중 기록': '/tabs/my?weigh=1',
  '운동 기록': '/history',
  '개인 기록': '/history/records',
  '다른 앱 기록 가져오기': '/history/import',
  '지난 운동 적기': '/history/add',
  '내 정보': '/profile/edit',
  '설정': '/profile/settings',
  '알림': '/profile/settings',
  '휴식 알림이 늦게 올 수 있어요': '/profile/settings',
  '켜러 가기': '/profile/settings',
  '화면 사용법 다시 보기': '/profile/settings',
  '구독': '/subscribe',
  '구독 관리 · 해지': '/subscribe',
};

/** 앱 사전에는 없고 코치 이름표(en · ja · zh.ts)에만 있는 이름 */
const COACH_ONLY: Readonly<Record<string, string>> = { 'Food log': '/tabs/diet', '食事の記録': '/tabs/diet', '饮食记录': '/tabs/diet' };

/** 탭 이름 — 지금 있는 코치 탭은 뺀다 */
const TABS: Readonly<Record<string, string>> = {
  '오늘': '/tabs/home', '운동': '/tabs/plan', '식단': '/tabs/diet', '내 몸': '/tabs/my',
};

export interface Bit { t: string; to?: string }

const same = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\s·・,.]/g, '');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const cache = new Map<string, { names: Map<string, string>; re: RegExp; tabs: Map<string, string> }>();
/** show: 화면 언어의 이름(tr) */
function table(show: (ko: string) => string) {
  const key = show('종목과 자세');
  let v = cache.get(key);
  if (!v) {
    const names = new Map<string, string>();
    for (const [ko, to] of Object.entries(PLACES)) for (const n of [ko, show(ko)]) names.set(same(n), to);
    for (const [n, to] of Object.entries(COACH_ONLY)) names.set(same(n), to);
    const tabs = new Map<string, string>();
    for (const [ko, to] of Object.entries(TABS)) for (const n of [ko, show(ko)]) tabs.set(same(n), to);
    const words = [...new Set(Object.keys(TABS).flatMap((ko) => [ko, show(ko)]))].sort((a, b) => b.length - a.length).map(esc).join('|');
    // 1: 여는 따옴표 2: 안 3: 닫는 따옴표 / 4: 탭 이름 + 탭
    const re = new RegExp(`(['‘"“「『])([^'’"”」』]{1,40})(['’"”」』])|((?:${words})\\s?(?:탭|tab\\b|タブ|标签页?|页面?))`, 'gi');
    v = { names, re, tabs };
    cache.set(key, v);
  }
  return v;
}

/** 글을 조각으로 — to 가 있는 조각이 누를 수 있는 이름. 이을 것이 없으면 한 조각 */
export function placeBits(text: string, show: (ko: string) => string): Bit[] {
  const { names, re, tabs } = table(show);
  const out: Bit[] = [];
  let from = 0;
  const put = (t: string, to?: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (!to && last && !last.to) last.t += t; else out.push(to ? { t, to } : { t });
  };
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[4]) {
      // '운동 탭' 앞에 글자가 붙어 있으면('준비운동 탭') 다른 말이다
      const before = m.index > 0 ? text[m.index - 1] : ' ';
      const to = tabs.get(same(m[4].replace(/\s?(?:탭|tab|タブ|标签页?|页面?)$/i, '')));
      if (!to || /[a-z0-9가-힣]/i.test(before)) continue;
      put(text.slice(from, m.index));
      put(m[4], to);
    } else {
      const to = names.get(same(m[2]));
      if (!to) {
        // 따옴표 짝이 어긋났을 수 있다("회원님's") — 여는 따옴표 다음부터 다시 본다
        re.lastIndex = m.index + 1;
        continue;
      }
      put(text.slice(from, m.index) + m[1]);
      put(m[2], to);
      put(m[3]);
    }
    from = m.index + m[0].length;
  }
  put(text.slice(from));
  return out.length ? out : [{ t: text }];
}
