/**
 * 세트 수 · 무게 · 횟수 · 기간까지 말한 부탁("벤치프레스 5세트로", "다음 주 일요일까지는 집에서") — 앱이 혼자 받으면 그 숫자와 날짜를 빠뜨린다.
 * 코치가 읽고 루틴 카드로 답한다(2027-01-03, utils/coachEdit.ts).
 */
const DETAIL = /\d\s*(?:세트|셋트|회|번씩|개씩|kg|키로|킬로|sets?\b|reps?\b|セット|回|キロ|组|次|公斤)|(?:한|두|세|네|다섯)\s?세트|무게|중량|횟수|까지|동안|(?:이번|다음|담)\s?(?:주|달)|주\s?\d\s?[일회]|\b(?:until|for \d|weight|this week|next week)\b|まで|重量|今週|来週|直到|到.{1,6}为止|本周|下周/i;
export const hasDetail = (text: string): boolean => DETAIL.test(text.replace(/자유\s?중량|맨몸\s?무게/g, ''));
