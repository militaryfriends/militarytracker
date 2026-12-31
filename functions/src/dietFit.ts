/**
 * AI 가 쓴 끼니를 우리 음식표로 다시 재고, 목표에 맞게 양을 고친다(12/31).
 * 전에는 끼니 옆에 목표를 나눈 값을 '약 430kcal'라고 적기만 했다. 그대로 먹고 '이대로 먹었어요'를 누르면
 * 하루 1,730 목표에 2,369kcal, 2,960 목표에 2,066kcal 가 기록됐다(10명 시뮬레이션). 이제 적힌 값 = 기록될 값이다.
 *  · AI 를 더 부르지 않는다. 숫자가 하나뿐인 항목("현미밥 150g", "달걀 2개")의 양만 바꾸고, 포장 제품("우유 200ml 1팩")은 그대로 둔다.
 *  · 음식표에 없는 항목은 뺀다(한국어). 전부 없거나 다른 말이면 잰 값을 말할 수 없으니 '목표'라고 적는다.
 */
import { textMeal, type PhotoItem } from './photoMeal';
import type { MealTarget } from './bodyProject';

interface Part { text: string; sep: string; base: number | null; unit: string }

const NUM = /(\d+(?:\.\d+)?)\s*(g|개|줄|장|조각|공기)(?![a-z가-힣])/i;
/** 한 끼에 하나면 되는 것 — 모자라다고 도시락 두 개를 권하지 않는다 */
const WHOLE = /도시락|컵밥|덮밥|버거|샌드위치|김밥 \d+줄|국밥|bento|弁当|便当|burger|sandwich/i;
/** 한 그릇 · 한 상 — 양을 못 줄이니 다른 그릇으로 바꾼다 */
export const DISH = /\d+(?:그릇|인분)$|도시락 \d+개$|샌드위치 \d+개$|^초밥 /;
/** 한 번에 바꾸는 폭 · 가장 적게 · 가장 많이 */
function range(unit: string, base: number, text = ''): { step: number; lo: number; hi: number } {
  if (unit === 'g') return { step: 10, lo: Math.max(30, Math.min(base, 50), Math.round(base * 0.05) * 10), hi: Math.max(base, Math.min(400, base * 2)) };
  if (unit === '공기') return { step: 0.5, lo: Math.min(base, 0.5), hi: Math.max(base, 2) };
  // 과일은 한 끼에 두 개까지(저녁에 '사과 3개'가 나왔다)
  return { step: 1, lo: Math.min(base, 1), hi: Math.max(base, Math.min(/바나나|사과|배 |오렌지|복숭아|감 /.test(text) ? 2 : 4, base + 2)) };
}

function split(menu: string): Part[] {
  const out: Part[] = [];
  let cur = '';
  let depth = 0;
  const push = (sep: string) => {
    if (cur.trim()) {
      const text = cur.trim();
      const m = NUM.exec(text);
      const one = (text.match(/\d+(?:\.\d+)?/g) ?? []).length === 1;
      out.push({ text, sep, base: m && one && !(WHOLE.test(text) && m[2].toLowerCase() !== 'g') ? Number(m[1]) : null, unit: m ? m[2].toLowerCase() : '' });
    }
    cur = '';
  };
  for (let i = 0; i < menu.length; i += 1) {
    const c = menu[i];
    if ('([（'.includes(c)) depth += 1;
    else if (')]）'.includes(c)) depth = Math.max(0, depth - 1);
    const inNumber = c === ',' && /\d/.test(menu[i - 1] ?? '') && /\d{3}/.test(menu.slice(i + 1, i + 4));
    if (!depth && !inNumber && /[,，、·+\n]/.test(c)) push(c); else cur += c;
  }
  push('');
  return out;
}

/** 한국어 끼니에서 설명을 걷어 낸다: '닭가슴살 도시락 1개(닭가슴살 200g 기준)' → '닭가슴살 도시락 1개', '셰이크 1병 또는 치즈 2개' → '셰이크 1병' */
export function plainItem(text: string): string {
  const out = text
    .replace(/[(（[][^)）\]]*[)）\]]/g, (x) => (/^[(（[]\s*\d+(?:\.\d+)?\s*(?:g|ml)\s*[)）\]]$/i.test(x) ? x : ' '))
    .replace(/\s(?:또는|혹은|이나|아니면)\s.*$/, '')
    .replace(/\s+/g, ' ').trim();
  return out || text;
}

const withQty = (p: Part, q: number): string => p.text.replace(NUM, (all, n: string) => all.replace(n, String(q)));
const total = (items: readonly PhotoItem[]) => ({ k: items.reduce((a, b) => a + b.kcal, 0), p: items.reduce((a, b) => a + b.p, 0) });

/** 모자라면 하나씩 더하는 것 — 조리 없이 어디서나 사는 것부터. 표에 있는 이름만 */
const FILL_STORE = ['삼각김밥 1개', '바나나 1개', '구운 달걀 2개', '아몬드 20g'];
const FILL_HOME = ['현미밥 100g', '바나나 1개', '고구마 100g', '아몬드 20g'];

export interface FitMeal { m: string; k: string; kcal: number | null; protein: number | null }

export function fitMeal(menu: string, target: MealTarget, o: { store?: boolean; fill?: boolean; avoid?: RegExp | null; dishes?: readonly string[] } = {}): FitMeal {
  const goal = `목표 ${target.kcal}kcal · 단백질 ${target.protein}g`;
  const cache = new Map<string, { k: number; p: number; miss: boolean }>();
  const read = (text: string) => {
    let v = cache.get(text);
    if (!v) {
      const items = textMeal([text]);
      v = { ...total(items), miss: !items.length || items.some((x) => !!x.miss) };
      cache.set(text, v);
    }
    return v;
  };
  let parts = split(o.fill === false ? menu : split(menu).map((p) => plainItem(p.text) + (/[·+、]/.test(p.sep) ? ` ${p.sep} ` : ', ')).join('').replace(/[\s,·+、]+$/, ''));
  // 재지 못하는 음식은 빼고 남은 것으로 맞춘다(한국어만) — 남겨 두면 적힌 값과 기록될 값이 다르다. 다 모르면 글 그대로
  if (o.fill !== false && parts.some((p) => !read(p.text).miss)) parts = parts.filter((p) => !read(p.text).miss);
  let qty = parts.map((p) => p.base);
  if (!parts.length || parts.some((p) => read(p.text).miss)) return { m: menu, k: goal, kcal: null, protein: null };

  const textAt = (ps: Part[], qs: (number | null)[]) => ps.map((p, i) => (qs[i] == null || qs[i] === p.base ? p.text : withQty(p, qs[i] as number)));
  const sum = (ps: Part[], qs: (number | null)[]) => textAt(ps, qs).map(read).reduce((a, b) => ({ k: a.k + b.k, p: a.p + b.p }), { k: 0, p: 0 });
  const cost = (ps: Part[], qs: (number | null)[]) => {
    const s = sum(ps, qs);
    const moved = ps.reduce((a, p, i) => a + (p.base ? Math.abs((qs[i] as number) - p.base) / p.base : 0), 0);
    return (Math.abs(s.k - target.kcal) / target.kcal) * 10
      + Math.max(0, (target.protein - s.p) / target.protein) * 5
      + Math.max(0, (s.p - target.protein * 1.5) / target.protein) * 1.5 + moved * 0.25;
  };
  /** 한 칸씩, 가장 나아지는 쪽으로. 두 칸을 함께 바꾸는 것도 본다(밥을 줄이고 달걀을 늘리기) */
  const settle = (ps: Part[], start: (number | null)[]) => {
    let qs = start;
    for (let n = 0; n < 60; n += 1) {
      const moves: (number | null)[][] = [];
      const one = (from: (number | null)[]) => ps.flatMap((p, i) => {
        if (p.base == null) return [];
        const r = range(p.unit, p.base, p.text);
        return [-r.step, r.step].map((d) => Math.round(((from[i] as number) + d) * 10) / 10)
          .filter((v) => v >= r.lo && v <= r.hi).map((v) => from.map((x, j) => (j === i ? v : x)));
      });
      moves.push(...one(qs));
      moves.push(...moves.slice().flatMap(one));
      const now = cost(ps, qs);
      const best = moves.map((m) => ({ m, c: cost(ps, m) })).sort((a, b) => a.c - b.c)[0];
      if (!best || best.c >= now - 1e-6) break;
      qs = best.m;
    }
    return qs;
  };
  qty = settle(parts, qty);
  // 양을 바꿔도 모자라면 하나씩 더한다
  const names = () => parts.map((p) => p.text).join(' ');
  for (const f of (o.fill === false ? [] : o.store ? FILL_STORE : FILL_HOME)) {
    if (sum(parts, qty).k >= target.kcal * 0.93) break;
    const head = f.split(' ')[0];
    if (o.avoid?.test(f) || names().includes(head) || (head.endsWith('밥') && /밥/.test(names())) || read(f).miss) continue;
    const sep = parts.length > 1 ? parts[0].sep : ',';
    const m = NUM.exec(f)!;
    const ps = [...parts.map((p, i) => (i === parts.length - 1 ? { ...p, sep } : p)), { text: f, sep: '', base: Number(m[1]), unit: m[2] }];
    const qs = settle(ps, [...qty, Number(m[1])]);
    if (cost(ps, qs) < cost(parts, qty)) { parts = ps; qty = qs; }
  }
  // 줄여도 넘치면 하나를 뺀다(두 가지는 남기되, 20% 넘게 넘치면 하나까지)
  while (parts.length > (sum(parts, qty).k > target.kcal * 1.2 ? 1 : 2) && sum(parts, qty).k > target.kcal * 1.08) {
    const tries = parts.map((_, i) => {
      const ps = parts.filter((__, j) => j !== i);
      const qs = settle(ps, qty.filter((__, j) => j !== i));
      return { ps, qs, c: cost(ps, qs) };
    }).sort((a, b) => a.c - b.c);
    if (tries[0].c >= cost(parts, qty)) break;
    parts = tries[0].ps; qty = tries[0].qs;
  }
  // 한 그릇이 통째로 크거나 작으면(목표 510 에 회덮밥 691) 목표에 맞는 그릇으로 바꾼다
  const off = (ps: Part[], qs: (number | null)[]) => Math.abs(sum(ps, qs).k / target.kcal - 1);
  if (o.dishes?.length && off(parts, qty) > 0.1) {
    const at = parts.findIndex((p) => DISH.test(p.text));
    if (at >= 0) {
      const best = o.dishes.filter((d) => d !== parts[at].text && !o.avoid?.test(d) && !read(d).miss).map((d) => {
        const ps = parts.map((p, i) => (i === at ? { text: d, sep: p.sep, base: null, unit: '' } : p));
        const qs = settle(ps, qty.map((q, i) => (i === at ? null : q)));
        return { ps, qs, c: cost(ps, qs) };
      }).sort((a, b) => a.c - b.c)[0];
      if (best && best.c < cost(parts, qty)) { parts = best.ps; qty = best.qs; }
    }
  }
  const texts = textAt(parts, qty);
  const m = texts.map((x, i) => x + (i === texts.length - 1 ? '' : /[·+]/.test(parts[i].sep || ',') ? ` ${parts[i].sep} ` : `${parts[i].sep || ','} `)).join('');
  // 화면의 '이대로 먹었어요'가 재는 것과 같은 길로 한 번 더 — 적힌 값과 기록될 값이 같아야 한다
  const done = total(textMeal(texts));
  const kcal = Math.round(done.k); const protein = Math.round(done.p);
  return { m, k: `약 ${kcal}kcal · 단백질 ${protein}g`, kcal, protein };
}
