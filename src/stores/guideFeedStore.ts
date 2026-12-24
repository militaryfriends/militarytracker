/**
 * 오늘의 가이드 목록 — 앱에 묶인 편(src/data/guides.ts)에 서버가 인스타에서 읽어 둔 새 편을 이어 붙인다.
 *
 * 켤 때 · 앱으로 돌아올 때 목록 파일을 새로 읽는다(app/_layout.tsx). 받은 목록은 기기에 저장해 다음 실행에서 바로 쓴다.
 * 못 읽으면 가진 것으로 계속한다 — 한 번도 못 받았으면 묶인 편만 보인다.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GUIDES, type Guide } from '../data/guides';
import { GUIDE_FEED_URL, guideCoverUrl, mergeGuides, parseGuideFeed, type FeedGuide, type GuideFeed } from '../utils/guideFeed';

/** 앱을 자주 오가도 이 간격보다 자주 묻지 않는다 */
const MIN_GAP_MS = 60_000;
let askedAt = 0;

interface GuideFeedState {
  feed: GuideFeed | null;
  refresh: () => Promise<void>;
}

export const useGuideFeedStore = create<GuideFeedState>()(
  persist(
    (set, get) => ({
      feed: null,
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
      partialize: (s) => ({ feed: s.feed }),
      // 저장본을 읽기 전에 새 목록이 먼저 왔으면 새 목록을 쓴다
      merge: (saved, current) => ({
        ...current, feed: current.feed ?? parseGuideFeed((saved as { feed?: unknown } | undefined)?.feed),
      }),
    }
  )
);

const fromFeed = (g: FeedGuide): Guide => ({
  id: g.ig, title: g.title, hook: g.hook, tags: g.tags, ig: g.ig, at: g.at, poster: { uri: guideCoverUrl(g) },
});

/** 보여 줄 가이드 전부(최신 먼저) */
export function useGuides(): Guide[] {
  const feed = useGuideFeedStore((s) => s.feed);
  return useMemo(() => mergeGuides(GUIDES, feed, fromFeed), [feed]);
}
