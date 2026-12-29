/* i18n-skip-file (이름을 고르는 규칙뿐) */
/**
 * 코치가 부르는 이름(12/30 케어 ③). 가입 때 적은 것 그대로, 설정에서 바꾼 것이 있으면 그것. 기기에만 적는다(careLog.name).
 * 글자로만 된 12자까지의 이름만 부른다 — 숫자 · @ · 그림 글자 · 'ㅇㅇ' 같은 것을 부르면 문자 광고 같다. 못 부를 이름이면 이름 없이 말한다.
 */
export const NAME_MAX = 12;
const OK = /^[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/u;
/** 부를 수 있게 다듬은 이름. 못 부르면 '' */
export function cleanName(raw: string | null | undefined): string {
  const n = (raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/(?<=.)\s?님$/, '');
  return n && [...n].length <= NAME_MAX && OK.test(n) && !/[ㄱ-ㅎㅏ-ㅣ]/.test(n) ? n : '';
}
/** set = 설정에서 정한 이름(null 이면 정한 적 없음 · 빈 글이면 부르지 않기로 한 것) */
export const callName = (set: string | null | undefined, signup: string | null | undefined): string => cleanName(set ?? signup);

const DAY = 86_400_000;
/** 첫 인사 · 오랜만에 온 날. 단계 축하는 말마다 붙은 표시(cheer)로 안다 */
const HELLOS = new Set(['amGo', 'amHi', 'noonHi', 'pmGo', 'eveGo', 'eveHi', 'newyear', 'eve']);
const BACKS = new Set(['gap7', 'gap21', 'restBack']);
/** 이 말에서 이름을 부를까. 하루 한 번까지, 인사는 그날 첫 말이고 사흘에 한 번만 */
export function callsNow(o: { id: string; cheer?: boolean; first: boolean; today: string; called: string | null }): boolean {
  if (o.called === o.today) return false;
  if (o.cheer || BACKS.has(o.id)) return true;
  return o.first && HELLOS.has(o.id) && Math.floor(Date.parse(o.today) / DAY) % 3 === 0;
}
