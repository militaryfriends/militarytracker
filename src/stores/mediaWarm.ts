/**
 * 운동 썸네일 미리 받기 — 종목 목록 · 검색 결과가 빈칸으로 1~2초 있다가 뜨던 것(12/10 화면 녹화).
 *
 * 썸네일은 한 장 10KB 남짓인데 버킷 첫 응답이 0.6~0.8초라, 화면에 나올 때 받기 시작하면 늦다.
 * 앱을 켜고 첫 화면이 자리 잡은 뒤 매니페스트의 썸네일을 몇 장씩 차례로 받아 기기 이미지 캐시에 넣는다
 * (전부 약 2MB). URL 에 버전이 들어가므로 이미 받은 것은 캐시에서 바로 끝나고, 교체된 것만 새로 받는다.
 *
 * ExerciseMedia 가 이 파일을 불러오면 한 번 시작된다 — 따로 부를 곳은 없다.
 */
import { Image } from 'react-native';
import { posterUrl, EX_IMAGE } from '../data/media';
import { useMediaStore, type MediaManifest } from './mediaStore';

/** 한 번에 받는 장 수 — 기기 네트워크를 붙잡지 않을 만큼 */
const PARALLEL = 4;
/** 첫 화면이 그려진 다음에 — 앱 켜는 데 드는 네트워크 · JS 와 다투지 않게 */
const START_DELAY_MS = 1500;

const done = new Set<string>();
let running: MediaManifest | null = null;

async function warm(manifest: MediaManifest) {
  if (running === manifest) return;
  running = manifest;
  const urls = Object.entries(manifest.items)
    .filter(([id, e]) => e.poster && !EX_IMAGE[id])
    .map(([id, e]) => posterUrl(id, e.poster!))
    .filter((u) => !done.has(u));
  let i = 0;
  const worker = async () => {
    while (i < urls.length && running === manifest) {
      const u = urls[i++];
      try {
        if (await Image.prefetch(u)) done.add(u);
      } catch {
        // 오프라인 · 실패 — 화면에 나올 때 다시 받는다
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

let started = false;
export function startPosterWarm() {
  if (started) return;
  started = true;
  setTimeout(() => {
    void warm(useMediaStore.getState().manifest);
    // 버킷에서 새 매니페스트가 오면(교체 · 추가) 바뀐 것만 이어서 받는다
    useMediaStore.subscribe((s, prev) => {
      if (s.manifest !== prev.manifest) void warm(s.manifest);
    });
  }, START_DELAY_MS);
}
