/**
 * 종목 찾기 — 도감(FormLibrary)과 운동 중 종목 교체 · 추가 시트(ExercisePicker)가 같이 쓴다(12/24).
 * 전에는 시트가 별명을 몰라 '사레레' · '데드'가 도감에서는 나오고 운동 중에는 안 나왔고,
 * 외국어 화면에서는 보이는 이름(번역)으로 쳐도 한국어 이름만 뒤져서 아무것도 안 나왔다.
 */
import { aliasTargets } from '../data/exerciseAlias';
import { tr } from '../i18n';

const norm = (s: string) => s.replace(/[\s\-·]+/g, '').toLowerCase();

/** 찾는 말 → 종목이 맞는지. 빈 말이면 전부 맞다. show = 화면에 보이는 이름(번역) */
export function exMatcher(q: string, show: (s: string) => string = tr): (e: { n: string; g: string }) => boolean {
  const kw = norm(q);
  if (!kw) return () => true;
  const words = q.split(/\s+/).map(norm).filter(Boolean);
  const alias = aliasTargets(kw).map(norm);
  return (e) => {
    const names = [norm(e.n), norm(show(e.n))];
    if (names.some((n) => n.includes(kw) || words.every((w) => n.includes(w)) || alias.some((a) => n.includes(a)))) return true;
    return norm(e.g).includes(kw) || norm(show(e.g)).includes(kw);
  };
}
