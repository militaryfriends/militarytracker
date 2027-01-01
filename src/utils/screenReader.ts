/**
 * 골라낸 화면을 몇 장씩 묶어 서버에 보내고, 돌아온 것을 보낸 차례대로 모은다(2027-01-02).
 * 영상에서 화면을 고르는 동안 먼저 온 것부터 읽는다. 한 묶음이 실패해도 나머지는 이어 간다.
 */
import type { PhotoDay } from './importLog';

export const PER_CALL = 4;
const AT_ONCE = 3, TRIES = 3;

export interface ReaderState { /** 받은 화면 */ total: number; /** 다 읽은 화면 */ done: number; /** 끝내 못 읽은 화면 */ failed: number; days: number }

export function screenReader(o: {
  read: (photos: readonly string[]) => Promise<PhotoDay[]>;
  /** 이 오류면 더 보내지 않는다(오늘 한도) */
  isFull: (e: unknown) => boolean;
  onChange?: (s: ReaderState) => void;
  wait?: (ms: number) => Promise<void>;
  /** 한 번에 보내는 수(글은 한 덩이씩) */
  per?: number;
}) {
  const wait = o.wait ?? ((ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); }));
  const jobs: { photos: string[]; days: PhotoDay[] | null }[] = [];
  let buf: string[] = [], next = 0, running = 0, stopped = false, full: unknown = null, ended = false;
  const st: ReaderState = { total: 0, done: 0, failed: 0, days: 0 };
  let finish: (() => void) | null = null;
  const tell = () => o.onChange?.({ ...st });
  const check = () => { if (ended && !running && (next >= jobs.length || stopped)) finish?.(); };

  async function run(i: number) {
    const job = jobs[i];
    running++;
    for (let k = 1; !stopped; k++) {
      try { job.days = await o.read(job.photos); break; } catch (e) {
        if (o.isFull(e)) { full = e; stopped = true; break; }
        if (k >= TRIES) break;
        await wait(1_200 * k);
      }
    }
    const n = job.photos.length;
    job.photos = [];
    if (job.days) { st.done += n; st.days += job.days.filter((d) => d.d || d.when).length; } else st.failed += n;
    running--;
    tell(); pump(); check();
  }
  function pump() { while (!stopped && running < AT_ONCE && next < jobs.length) void run(next++); }
  const send = () => { if (buf.length) { jobs.push({ photos: buf, days: null }); buf = []; pump(); } };

  return {
    add(photo: string) { if (stopped) return; st.total++; buf.push(photo); tell(); if (buf.length >= (o.per ?? PER_CALL)) send(); },
    stop() { stopped = true; finish?.(); },
    /** 더 올 화면이 없다 — 다 읽을 때까지 기다린다 */
    async end(): Promise<{ /** 보낸 차례대로. 못 읽은 묶음은 null */ screens: (PhotoDay[] | null)[]; failed: number; full: unknown }> {
      send();
      ended = true;
      await new Promise<void>((ok) => { finish = ok; check(); });
      const left = jobs.filter((j) => !j.days).length;
      return { screens: jobs.map((j) => j.days), failed: left ? st.total - st.done : 0, full };
    },
  };
}
