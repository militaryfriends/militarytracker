/** CSV 파일 고르기(웹) — 파일은 이 브라우저에서만 읽는다. 엑셀이 저장한 한국어 CSV(CP949)도 읽는다 */
import { decodeCsv } from './csvText';

export const canPickCsv = true;
export function pickCsv(onText: (text: string) => void, onFail: () => void): void {
  const box = document.createElement('input');
  box.type = 'file';
  box.accept = '.csv,.tsv,.txt,text/csv';
  box.onchange = () => {
    const f = box.files?.[0];
    if (f) f.arrayBuffer().then((b) => onText(decodeCsv(b))).catch(onFail);
  };
  box.click();
}
