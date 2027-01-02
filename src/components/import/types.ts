import type { PickedFile } from '../../utils/shotAt';

/** 영상 · 캡처 · 파일 고르기의 결과 — 앱(ImportPicker.native)과 웹(ImportPicker)이 같이 쓴다 */
export interface PickDone { /** 골라낸 화면 수 */ n: number; /** 너무 길어서 뒤를 잘랐다 */ cut: boolean; /** 못 연 파일 수 */ failed: number; /** 고른 파일의 이름과 때 — 찍은 날을 안다(utils/shotAt.ts) */ files?: PickedFile[] }
export interface ScreensAsk {
  /** 영상도 고르게 할까. 끄면 사진만 */
  video: boolean;
  /** 화면 한 장이 골라질 때마다(JPEG data URL) */
  onScreen: (dataUrl: string) => void;
}
/** 읽을 글 파일의 가장 큰 크기 — 10년 치 CSV 가 3MB 안팎이다 */
export const FILE_LIMIT = 8_000_000;
/** 아이폰은 영상 · 사진 종류가 없으면 메뉴 없이 파일 앱을 바로 연다 */
export const FILE_ACCEPT = 'text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain,text/tab-separated-values';
