/**
 * 한국어 단어 안에서 줄이 안 바뀌게 — 글자 사이에 보이지 않는 '단어 잇기' 문자(U+2060 WORD JOINER)를 넣는다.
 * 네이티브 Text 전용(src/components/Text.tsx). 웹은 CSS word-break: keep-all 로 같은 일을 한다.
 * 한 단어가 한 줄보다 길면 OS 가 그때만 단어 안에서 자른다.
 */
export const WJ = '⁠';

// 한글 바로 뒤에 한글 · 숫자 · 영문 · % 가 오거나, 숫자 · 영문 · % 바로 뒤에 한글이 오는 자리
const GLUE = /([가-힣])(?=[가-힣0-9A-Za-z%])|([0-9A-Za-z%])(?=[가-힣])/g;

export function keepWords(s: string): string {
  return s.replace(GLUE, (m) => m + WJ);
}

/**
 * 끊기면 안 되는 띄어쓰기 — '줄 안 바뀌는 빈칸'(U+00A0)으로 바꾼다. 화면에서는 보통 빈칸과 똑같이 보인다.
 * 12/24 대표 폰: "…5종목 19세트 · 약 / 45분", "…5세트 / × 6-10회", 마지막 줄에 "시작하세요."만 남았다.
 * 웹 · 네이티브 둘 다 쓴다(src/components/Text.tsx). 한글 단어 안을 잇는 keepWords 와는 별개다.
 */
export const NBSP = '\u00A0';

const TIE: [RegExp, string][] = [
  // 기호가 줄 맨 앞에 오지 않게 — "플라이 / · 5종목", "5세트 / × 6-10회", "기록 보기 / ›"
  [/ (?=[·×—–›→~/](?: |$))/g, NBSP],
  // 곱하기 · 나누기 · 물결은 뒤도 붙인다 — "5 × 6-10회", "0 / 5일"
  [/([×/~]) (?=\S)/g, `$1${NBSP}`],
  // "약 45분" · "총 12세트"
  [/(^|[\s(])(약|총) (?=\d)/g, `$1$2${NBSP}`],
  // "월 12,900원" · "연 ₩79,000" — 좁은 폰의 구독 화면이 "4월 1일부터 월 / 12,900원이에요."로 끊겼다(12/25)
  [/(^|[\s(])(월|연|매월) (?=₩?\d)/g, `$1$2${NBSP}`],
  // 세는 말은 갈라지지 않게 — 시작 화면 코치 말풍선이 "…단위로 한 / 단계 올려 보세요."로 끊겼다(12/25 가상 폰). 뒤가 세는 단위일 때만
  [/(^|[\s(])(한|두|세|네|몇|첫|매|각) (?=(?:번|단계|세트|종목|가지|개|끼|주|달|시간|분|초|회|일|날|장|줄|칸|곳|쪽|손|발|팔|다리|판|쌍|잔|컵|그릇|공기|인분|사람|명|운동|화면|걸음)(?![가-힣]{3}))/g, `$1$2${NBSP}`],
  // 부정은 뒤 말과 함께 — "안 / 해요", "못 / 찾았어요"
  [/(^|[\s(])(안|못) (?=[가-힣])/g, `$1$2${NBSP}`],
  // "볼 / 수 있어요" — '수'는 앞말에 붙는다
  [/([가-힣]) (?=수 (?:있|없))/g, `$1${NBSP}`],
  // "70 kg" · "15 %"
  [/(\d) (?=(?:kg|g|kcal|cm|%|분|초|회|세트|일|주|개월)(?![가-힣A-Za-z]))/g, `$1${NBSP}`],
];

/**
 * 마지막 줄에 짧은 한 단어만 남지 않게 끝 단어들을 붙인다 — "…남는 무게로 / 시작하세요." → "…남는 / 무게로 시작하세요."
 * 네 단어 이상인 문장만, 묶음이 12자를 넘지 않는 데까지(많아야 세 단어: "세트마다 3회 여유"). 앞에 두 단어는 남긴다.
 */
const QUOTED = /'([^'\n]{2,12})'/g;
const SEP_END = /[·×—–›→~/]$/;
function tieTail(line: string): string {
  const words = line.split(' ');
  if (words.length < 4) return line;
  let tail = words[words.length - 1];
  if (!tail || tail.length > 6) return line;
  let n = 1;
  while (n < 3 && words.length - n > 2) {
    const prev = words[words.length - n - 1];
    // 구분 기호(·)로 끝난 단어는 넘지 않는다 — 거기는 끊겨도 되는 자리다. 넘으면 앞쪽 말("인클라인 걷기")이 대신 끊긴다
    if (!prev || SEP_END.test(prev) || prev.length + 1 + tail.length > 12) break;
    tail = `${prev}${NBSP}${tail}`;
    n += 1;
  }
  return n === 1 ? line : `${words.slice(0, -n).join(' ')} ${tail}`;
}

/** whole: 글 전체(문장 끝까지)일 때만 끝 두 단어를 붙인다 — 다른 글자와 이어지는 조각이면 false */
export function tieWords(s: string, whole = true): string {
  if (s.indexOf(' ') < 0) return tieInside(s);
  let out = s;
  for (const [re, to] of TIE) out = out.replace(re, to);
  // 따옴표로 부른 버튼 · 메뉴 이름은 한 덩어리로 — "아래 '내 몸 / 맞추기'를 눌러"(12/24 내 몸 말풍선). 한글이 든 12자 이하만
  out = out.replace(QUOTED, (m, name: string) => (/[가-힣]/.test(name) && name.indexOf(' ') >= 0 ? `'${name.split(' ').join(NBSP)}'` : m));
  return tieInside(whole ? out.split('\n').map(tieTail).join('\n') : out);
}

// "8-12회" · "6-10회" — 숫자 사이 붙임표 뒤에서 줄이 바뀌지 않게 단어 잇기 문자를 넣는다("8- / 12회", 12/24 독립 검수).
// 끝 단어 길이를 재는 tieTail 뒤에 한다(글자 수에 끼지 않게)
const HYPHEN = /(\d)-(?=\d)/g;
// 띄어쓰기 없이 가운뎃점으로 이은 말도 한 덩어리로 — 가입 화면이 "수집· / 이용 동의"로 끊겼다(12/25). 여덟 자까지만(길면 좁은 칸에서 밖으로 나간다)
const DOTTED = /[^\s·]+(?:·[^\s·]+)+/g;
function tieInside(s: string): string {
  // "가는 길의 96% / 예요" : % 뒤 토씨는 붙어 다닌다. 웹의 keep-all 은 여기서 끊는다(12/30)
  let out = s.indexOf('%') < 0 ? s : s.replace(/%(?=[가-힣])/g, `%${WJ}`);
  if (out.indexOf('·') >= 0) out = out.replace(DOTTED, (m) => (m.length <= 8 ? m.split('·').join(`${WJ}·${WJ}`) : m));
  return out.indexOf('-') < 0 ? out : out.replace(HYPHEN, `$1-${WJ}`);
}
