/** 의견 보내기 사진 고르기 — 웹: 파일 고르기 창을 바로 연다 */
import { FEEDBACK_PHOTO_MAX } from '../../services/feedback';
import { shrinkPhoto } from './shrink';

/** 고르기 화면 글자 — 웹은 창을 바로 열어 쓰지 않는다(앱 웹뷰와 같은 모양) */
export interface PickOpts { label?: string; hint?: string }

export function usePhotoPicker() {
  const available = typeof document !== 'undefined';
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function pick(max: number, _o?: PickOpts): Promise<string[]> {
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
        const out: string[] = [];
        for (const f of files.slice(0, max)) {
          const d = await shrinkPhoto(f, FEEDBACK_PHOTO_MAX);
          if (d) out.push(d);
        }
        resolve(out);
      };
      input.addEventListener('change', () => { void finish(Array.from(input.files ?? [])); });
      input.addEventListener('cancel', () => { void finish([]); });
      document.body.appendChild(input);
      input.click();
    });
  }
  return { available, pick, element: null };
}
