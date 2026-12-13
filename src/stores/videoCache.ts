/**
 * 운동 영상 기기 저장 — 상세 화면에서 영상이 1.3~1.8초 썸네일로 멈춰 있다 움직이던 것(12/11 화면 녹화).
 *
 * 영상은 한 편 0.4~1MB 인데, 화면을 열 때마다 버킷에서 받기 시작하면 첫 응답 + 내려받기만큼 늦다.
 *  · 내 플랜에 든 종목 영상은 앱을 켜고 조금 뒤 하나씩 받아 기기에 저장해 둔다(보통 15종목 안팎 · 10MB 남짓).
 *  · 그 밖의 종목은 한 번 재생되면 받아 두어 다음부터 바로 뜬다.
 *  · 저장된 파일이 있으면 그 파일로 재생한다(네트워크를 기다리지 않는다). 없으면 지금처럼 주소로.
 * 파일 이름에 버전이 들어가므로 영상이 교체되면 새로 받고, 옛 버전 파일은 지운다.
 *
 * 기기 저장소는 캐시 폴더(Paths.cache) — 공간이 부족하면 OS 가 비울 수 있고, 그때는 다시 받는다.
 * 웹 · 파일 모듈이 없는 옛 빌드에서는 아무것도 하지 않는다(지금처럼 주소로 재생).
 */
import { Platform } from 'react-native';
import type { VideoSource } from 'expo-video';
import { videoSource, videoUrl } from '../data/media';
import { useMediaStore } from './mediaStore';
import { useAppStore } from './appStore';

type FS = typeof import('expo-file-system');
let fs: FS | null = null;
let dir: InstanceType<FS['Directory']> | null = null;

function init(): boolean {
  if (dir) return true;
  if (Platform.OS === 'web') return false;
  try {
    fs = require('expo-file-system') as FS;
    const d = new fs.Directory(fs.Paths.cache, 'exvideo');
    if (!d.exists) d.create({ intermediates: true });
    dir = d;
    return true;
  } catch {
    fs = null;
    return false;
  }
}

const fileName = (id: string, rev: string) => `${id}@${rev}.mp4`;

/** 저장된 파일 주소 — 없으면 null */
function localUri(id: string, rev: string): string | null {
  if (!init() || !fs || !dir) return null;
  try {
    const f = new fs.File(dir, fileName(id, rev));
    return f.exists && (f.size ?? 0) > 0 ? f.uri : null;
  } catch {
    return null;
  }
}

const localSources = new Map<string, VideoSource>();

/** 재생할 소스 — 기기에 있으면 파일, 없으면 버킷 주소 */
export function playableVideoSource(id: string, rev: string): VideoSource {
  const uri = localUri(id, rev);
  if (!uri) return videoSource(id, rev);
  const key = `${id}@${rev}`;
  let src = localSources.get(key);
  if (!src) {
    src = { uri };
    localSources.set(key, src);
  }
  return src;
}

// ─── 내려받기 — 한 번에 하나씩(지금 보는 영상의 네트워크를 뺏지 않게) ─────────────
const queue: { id: string; rev: string }[] = [];
const queued = new Set<string>();
let running = false;

async function downloadOne(id: string, rev: string) {
  if (!fs || !dir) return;
  const final = new fs.File(dir, fileName(id, rev));
  if (final.exists) return;
  const tmp = new fs.File(dir, `${fileName(id, rev)}.part`);
  try {
    if (tmp.exists) tmp.delete();
    await fs.File.downloadFileAsync(videoUrl(id, rev), tmp);
    tmp.move(final);
    // 같은 종목의 옛 버전 파일은 지운다
    for (const it of dir.list()) {
      if (it instanceof fs.File && it.name.startsWith(`${id}@`) && it.name !== final.name) {
        try { it.delete(); } catch { /* 다음에 */ }
      }
    }
  } catch {
    try { if (tmp.exists) tmp.delete(); } catch { /* 무시 */ }
  }
}

async function pump() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const { id, rev } = queue.shift()!;
      await downloadOne(id, rev);
      queued.delete(`${id}@${rev}`);
    }
  } finally {
    running = false;
  }
}

/** 기기에 받아 둔다(이미 있거나 대기 중이면 그냥 둔다) */
export function saveVideo(id: string, rev: string) {
  if (!init()) return;
  const key = `${id}@${rev}`;
  if (queued.has(key) || localUri(id, rev)) return;
  queued.add(key);
  queue.push({ id, rev });
  void pump();
}

// ─── 곧 볼 것 같은 종목 미리 받기(12/13) ─────────────────────────────────────
/**
 * 루틴 상세 · 운동 중 종목 바꾸기 · 관련 종목처럼 '누를 것 같은' 썸네일이 보이면 그 영상도 받아 둔다.
 * 종목 목록 전체를 넘겨보는 화면(종목과 자세)에서는 부르지 않는다 — 셀룰러에서 수십 MB 를 받지 않게.
 * 한 번 실행에 최대 HINT_CAP 편(한 편 평균 0.7MB).
 */
const HINT_CAP = 60;
let hinted = 0;
export function hintVideo(id: string) {
  if (hinted >= HINT_CAP || !init()) return;
  const rev = useMediaStore.getState().manifest.items[id]?.video;
  if (!rev || queued.has(`${id}@${rev}`) || localUri(id, rev)) return;
  hinted++;
  saveVideo(id, rev);
}

// ─── 내 플랜 종목 미리 받기 ───────────────────────────────────────────────
/** 앱 켜는 일 · 썸네일 미리 받기(1.5초 뒤)가 먼저 지나가게 */
const PLAN_DELAY_MS = 5000;

function savePlanVideos() {
  const plan = useAppStore.getState().plan;
  const items = useMediaStore.getState().manifest.items;
  if (!plan) return;
  const ids = new Set<string>();
  for (const d of plan.days) for (const id of d.ids) ids.add(id);
  for (const id of ids) {
    const rev = items[id]?.video;
    if (rev) saveVideo(id, rev);
  }
}

let started = false;
export function startVideoCache() {
  if (started || !init()) return;
  started = true;
  setTimeout(() => {
    savePlanVideos();
    // 플랜이 바뀌거나 영상이 교체되면 새로 든 것만 이어서 받는다
    useAppStore.subscribe((s, prev) => { if (s.plan !== prev.plan) savePlanVideos(); });
    useMediaStore.subscribe((s, prev) => { if (s.manifest !== prev.manifest) savePlanVideos(); });
  }, PLAN_DELAY_MS);
}
