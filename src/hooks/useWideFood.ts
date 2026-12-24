/**
 * 골라 담기(app/eat.tsx)의 표에 없는 음식을 글로 적기가 쓰는 서버 음식표에서 이어 찾는다(12/25).
 * 실제로 쳐 볼 만한 말 230개 가운데 54개('햇반' · '신라면' · '감자탕' …)가 0건이었는데, 그 가운데 대부분은 서버 표에 있다.
 * AI 를 쓰지 않고 한도도 없다(services/mealService.lookupTextResult). 다 치기를 잠깐 기다렸다가 한 번만 묻는다.
 * 거기에도 없으면 빈 목록 — 화면은 지금처럼 직접 입력을 권한다. 연결이 끊겨 못 물어본 것(failed)은 '없어요'와 다르게 말한다.
 */
import { useEffect, useState } from 'react';
import { lookupTextResult, splitFoods } from '../services/mealService';
import type { MealEntryItem } from '../types';

const WAIT_MS = 500;
const NONE: MealEntryItem[] = [];

/** query 가 빈 글자면 묻지 않는다. busy 는 아직 답을 기다리는 중 — '없어요'를 먼저 보이지 않게 */
export function useWideFood(query: string): { rows: MealEntryItem[]; busy: boolean; failed: boolean } {
  const key = query.trim().replace(/\s+/g, ' ');
  const [got, setGot] = useState<{ key: string; rows: MealEntryItem[]; failed: boolean }>({ key: '', rows: NONE, failed: false });
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const h = setTimeout(() => {
      void lookupTextResult(splitFoods(key)).then(({ items, failed }) => {
        if (live) setGot({ key, rows: items.filter((x) => x.kcal > 0 && x.q > 0), failed });
      });
    }, WAIT_MS);
    return () => { live = false; clearTimeout(h); };
  }, [key]);
  if (!key) return { rows: NONE, busy: false, failed: false };
  return got.key === key ? { rows: got.rows, busy: false, failed: got.failed } : { rows: NONE, busy: true, failed: false };
}
