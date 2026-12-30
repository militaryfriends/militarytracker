/**
 * 오늘의 팁 목록 — 앱에 묶인 편(src/data/guides.ts)에 서버가 인스타에서 읽어 둔 새 편을 이어 붙인다.
 *
 * 켤 때 · 앱으로 돌아올 때 목록 파일을 새로 읽는다(app/_layout.tsx). 받은 목록은 기기에 저장해 다음 실행에서 바로 쓴다.
 * 못 읽으면 가진 것으로 계속한다 — 한 번도 못 받았으면 묶인 편만 보인다.
 * 이 기기에서 홈에 나온 날 · 열어 본 편도 여기 적는다 — 같은 편을 되풀이해 권하지 않게(src/utils/guidePick.ts).
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GUIDES, type Guide } from '../data/guides';
import { GUIDE_FEED_URL, guideCoverUrl, mergeGuides, parseGuideFeed, type FeedGuide, type GuideFeed } from '../utils/guideFeed';
import { tr, useLangStore } from '../i18n';
import { dayNumber, type TipMemory } from '../utils/guidePick';

/** 앱을 자주 오가도 이 간격보다 자주 묻지 않는다 */
const MIN_GAP_MS = 60_000;
let askedAt = 0;

interface GuideFeedState extends TipMemory {
  feed: GuideFeed | null;
  /** 기기 저장본을 다 읽었다(못 읽었어도) — 그 전에 고르면 오늘 이미 나온 편을 모르고 다른 편을 띄운다 */
  ready: boolean;
  refresh: () => Promise<void>;
  markShown: (ig: string) => void;
  markOpened: (ig: string) => void;
}

export const useGuideFeedStore = create<GuideFeedState>()(
  persist(
    (set, get) => ({
      feed: null,
      shown: {},
      opened: {},
      ready: false,
      markShown: (ig) => {
        const today = dayNumber(new Date());
        if (get().shown[ig] !== today) set((s) => ({ shown: { ...s.shown, [ig]: today } }));
      },
      markOpened: (ig) => {
        if (!get().opened[ig]) set((s) => ({ opened: { ...s.opened, [ig]: true } }));
      },
      refresh: async () => {
        if (Date.now() - askedAt < MIN_GAP_MS) return;
        askedAt = Date.now();
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          const res = await fetch(GUIDE_FEED_URL, { cache: 'no-store', signal: ctrl.signal });
          // 목록 파일이 없다 = 연동이 꺼져 있다. 받아 둔 목록도 버린다
          if (res.status === 404) { if (get().feed) set({ feed: null }); return; }
          if (!res.ok) return;
          const next = parseGuideFeed(await res.json());
          if (next && next.updatedAt !== get().feed?.updatedAt) set({ feed: next });
        } catch {
          // 오프라인 · 타임아웃 — 가진 목록으로 계속
        } finally {
          clearTimeout(timer);
        }
      },
    }),
    {
      name: 'mt-guide-feed',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ feed: s.feed, shown: s.shown, opened: s.opened }),
      // 저장본을 읽기 전에 새 목록이 먼저 왔으면 새 목록을 쓴다
      merge: (saved, current) => {
        const old = (saved ?? {}) as Partial<TipMemory> & { feed?: unknown };
        return {
          ...current, feed: current.feed ?? parseGuideFeed(old.feed),
          shown: { ...old.shown, ...current.shown }, opened: { ...old.opened, ...current.opened },
        };
      },
      // 웹 화면을 미리 그리는 단계(node)에는 기기 저장소가 없다 — 거기서 저장하면 'window is not defined' 로 웹 묶음이 통째로 멈춘다(12/25)
      onRehydrateStorage: () => () => { if (typeof window !== 'undefined') useGuideFeedStore.setState({ ready: true }); },
    }
  )
);

const fromFeed = (g: FeedGuide): Guide => ({
  id: g.ig, title: g.title, hook: g.hook, tags: g.tags, keys: g.keys, ig: g.ig, at: g.at, poster: { uri: guideCoverUrl(g) },
});

/** 보여 줄 편 전부(최신 먼저) */
export function useGuides(): Guide[] {
  const feed = useGuideFeedStore((s) => s.feed);
  const lang = useLangStore((s) => s.lang);
  // 다른 언어로 쓰는 회원에게는 제목이 번역된 편만 — 영어 홈에 한국어 카드가 떴다(12/31)
  return useMemo(() => mergeGuides(GUIDES, feed, fromFeed).filter((g) => lang === 'ko' || !/[가-힣]/.test(tr(g.title))), [feed, lang]);
}
