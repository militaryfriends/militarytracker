/** 의견 보내기 사진 고르기 — 웹: 파일 고르기 창을 바로 연다 */
import { FEEDBACK_PHOTO_MAX } from '../../services/feedback';
import { shrinkPhoto, type PickFail, type PickReport, type ShrinkResult } from './shrink';

/** 고르기 화면 글자 — 웹은 창을 바로 열어 쓰지 않는다(앱 웹뷰와 같은 모양) */
export interface PickOpts { label?: string; hint?: string }

export function usePhotoPicker() {
  const available = typeof document !== 'undefined';
  /** 고른 사진 + 못 읽은 사진의 까닭 — 고르긴 했는데 줄이지 못한 사진이 있으면 failed 에 담긴다(취소는 둘 다 빈다) */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function pickReport(max: number, _o?: PickOpts): Promise<PickReport> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = max > 1;
      input.style.display = 'none';
      let done = false;
      const finish = async (files: File[]) => {
        if (done) return;
        done = true;
        input.remove();
        const photos: string[] = [];
        const failed: PickFail[] = [];
        for (const f of files.slice(0, max)) {
          const r = await shrinkPhoto(f, FEEDBACK_PHOTO_MAX).catch((): ShrinkResult => ({ d: null, why: 'draw' }));
          if (r.d) photos.push(r.d);
          else failed.push(r.why ?? 'draw');
        }
        resolve({ photos, failed });
      };
      input.addEventListener('change', () => { void finish(Array.from(input.files ?? [])); });
      input.addEventListener('cancel', () => { void finish([]); });
      document.body.appendChild(input);
      input.click();
    });
  }
  /** 쓸 수 있는 사진만 — 못 읽은 사진을 알려야 하는 화면은 pickReport 를 쓴다 */
  const pick = (max: number, o?: PickOpts): Promise<string[]> => pickReport(max, o).then((r) => r.photos);
  return { available, pick, pickReport, element: null };
}
