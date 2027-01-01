/** 다른 앱 기록 가져오기의 영상 · 캡처 · 파일 고르기 — 웹. 앱은 ImportPicker.native.tsx */
import { useRef, useState } from 'react';
import { decodeCsv } from '../../utils/csvText';
import { SCREENS_SRC } from './screensSrc';
import { FILE_ACCEPT, FILE_LIMIT, type PickDone, type ScreensAsk } from './types';

type Msg = { type: 'screen'; data: string } | { type: 'at'; p: number } | { type: 'file'; i: number; of: number };
type Run = (files: File[], o: { stop?: () => boolean }, on: (m: Msg) => void) => Promise<PickDone>;
let run: Run | null = null;

function choose(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const box = document.createElement('input');
    box.type = 'file'; box.accept = accept; box.multiple = multiple; box.style.display = 'none';
    const end = (l: File[]) => { box.remove(); resolve(l); };
    box.onchange = () => end(Array.from(box.files ?? []));
    box.addEventListener('cancel', () => end([]));
    document.body.appendChild(box);
    box.click();
  });
}

export function useImportPicker() {
  /** 영상에서 화면을 고르는 중 0~1. 안 하고 있으면 null */
  const [at, setAt] = useState<number | null>(null);
  const stop = useRef(false);

  async function screens(o: ScreensAsk): Promise<PickDone | null> {
    const files = await choose(o.video ? 'image/*,video/*' : 'image/*', true);
    if (!files.length) return null;
    run ??= new Function(`return ${SCREENS_SRC}`)() as Run;
    stop.current = false;
    let i = 0, of = files.length;
    setAt(0);
    try {
      return await run(files, { stop: () => stop.current }, (m) => {
        if (m.type === 'screen') o.onScreen(m.data);
        else if (m.type === 'file') { i = m.i; of = m.of; setAt(i / of); } else setAt((i + m.p) / of);
      });
    } finally { setAt(null); }
  }
  async function file(): Promise<string | null> {
    const [f] = await choose(`.csv,.tsv,.txt,${FILE_ACCEPT}`, false);
    if (!f) return null;
    if (f.size > FILE_LIMIT) return '';
    return decodeCsv(await f.arrayBuffer());
  }
  return { available: typeof document !== 'undefined', at, screens, file, element: null };
}
