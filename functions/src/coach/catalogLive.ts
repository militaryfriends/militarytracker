/**
 * 코치가 권할 종목 목록 — 영상이 버킷에 올라오면 서버를 다시 올리지 않아도 그때부터 권한다(2027-01-01 대표).
 * 앱이 읽는 것과 같은 목록(exercise/manifest.json)을 30분에 한 번만 읽는다. 못 읽으면 지난번 것, 그것도 없으면 배포 때의 목록으로 답한다 — 코치가 늦어지지 않게.
 * 목록에서는 id 와 영상이 있는지만 본다. 이름은 우리 종목표(catalog.ts)의 것만 쓴다.
 */
import { CATALOG, CATALOG_WAIT } from './catalog';

const URL = 'https://media.militaryfriends.co.kr/exercise/manifest.json';
const KEEP_MS = 30 * 60_000;
const WAIT_MS = 1_500;
const COLUMN = ['맨몸: ', '집(덤벨 · 밴드): ', '헬스장: '] as const;

/** 영상이 있는 종목을 제 부위 · 제 칸 끝에 더한다. 영상이 내려간 종목은 더하지 않는다 */
export function catalogWith(has: (id: string) => boolean): string {
  return CATALOG.split('\n').map((line) => {
    const part = /^\[(.+?)\]/.exec(line)?.[1];
    const cols = line.slice(line.indexOf(']') + 2).split(' / ');
    if (cols.length !== COLUMN.length) return line;
    const out = cols.map((c, i) => {
      const own = c.slice(COLUMN[i].length);
      const add = CATALOG_WAIT.filter(([p, col, id]) => p === part && col === i && has(id)).map(([, , , name]) => name);
      return COLUMN[i] + [...(own === '-' ? [] : [own]), ...new Set(add)].join(', ') + (own === '-' && !add.length ? '-' : '');
    });
    return `[${part}] ${out.join(' / ')}`;
  }).join('\n');
}

/** 목록에서 영상이 있는 id 만. 꼴이 다르면 null */
export function videosIn(raw: unknown): Set<string> | null {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!items || typeof items !== 'object') return null;
  return new Set(Object.entries(items).filter(([, e]) => typeof (e as { video?: unknown } | null)?.video === 'string').map(([id]) => id));
}

let text = CATALOG;
let next = 0;
let busy: Promise<void> | null = null;

async function load(): Promise<void> {
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(WAIT_MS) });
    const has = res.ok ? videosIn(await res.json()) : null;
    if (has) text = catalogWith((id) => has.has(id));
    next = Date.now() + (has ? KEEP_MS : 60_000);
  } catch {
    next = Date.now() + 60_000;
  }
}

/** 지금 권할 목록 */
export async function liveCatalog(now = Date.now()): Promise<string> {
  if (now >= next) await (busy ??= load().finally(() => { busy = null; }));
  return text;
}
